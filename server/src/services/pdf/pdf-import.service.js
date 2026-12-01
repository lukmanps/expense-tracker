import crypto from 'node:crypto';
import prisma from '../../db/prisma.js';
import { ingestSms } from '../sms/sms-ingestion.service.js';
import { extractPaymentMethod } from '../sms/sms-classifier.service.js';
import { extractPdfLines } from './pdf-text.js';
import { cleanDescription, parseStatementLines } from '../../parsers/statement.parser.js';
import { bankOfAccountName, detectBank, findAccountLast4, maskedCardSuffix, parsePaymentEmail } from '../../parsers/email-payment.parser.js';
import { zonedTime } from '../../utils/timezone.js';
import { openSecret, sealSecret } from '../../utils/secret-box.js';

const MIN_STATEMENT_ROWS = 2;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Entries that already exist for the same amount within a day — usually the SMS or email alert
 * for a transaction that also appears on the statement.
 */
async function loadExistingForDuplicateCheck(userId, rows, externalPrefix) {
  const times = rows.map((r) => r.when.getTime());
  const where = { userId, date: { gte: new Date(Math.min(...times) - DAY_MS), lte: new Date(Math.max(...times) + DAY_MS) } };
  const [expenses, incomes, events] = await Promise.all([
    prisma.expense.findMany({ where, select: { amount: true, date: true } }),
    prisma.income.findMany({ where, select: { amount: true, date: true } }),
    prisma.smsEvent.findMany({
      where: {
        userId,
        transactionDate: where.date,
        // SMS entries have no external id; NOT(LIKE) alone would drop them because NULL never matches
        OR: [{ externalId: null }, { NOT: { externalId: { startsWith: externalPrefix } } }],
        processingStatus: { not: 'accepted' }, // accepted ones are already covered by expenses/incomes
      },
      select: { amount: true, transactionDate: true },
    }),
  ]);
  return [
    ...expenses.map((e) => ({ amount: e.amount, time: e.date.getTime() })),
    ...incomes.map((e) => ({ amount: e.amount, time: e.date.getTime() })),
    ...events.filter((e) => e.amount != null).map((e) => ({ amount: e.amount, time: e.transactionDate.getTime() })),
  ];
}

/**
 * Saved statement passwords, most likely first: the chosen account, then accounts whose last 4 digits
 * or bank appear in the file name / sender.
 */
async function savedPasswords(userId, preferAccountId, hint) {
  const accounts = await prisma.account.findMany({
    where: { userId, statementPasswordEncrypted: { not: null } },
    select: { id: true, name: true, last4: true, statementPasswordEncrypted: true },
  });
  const hintBank = detectBank(hint);
  const suffix = maskedCardSuffix(hint);
  const score = (a) =>
    (a.id === preferAccountId ? 8 : 0) +
    (a.last4 && hint.includes(a.last4) ? 4 : 0) +
    (a.last4 && suffix && a.last4.endsWith(suffix) ? 2 : 0) +
    (hintBank && bankOfAccountName(a.name) === hintBank ? 1 : 0);
  return accounts
    .sort((a, b) => score(b) - score(a))
    .map((a) => ({ accountId: a.id, password: openSecret(a.statementPasswordEncrypted) }))
    .filter((c) => c.password);
}

/**
 * Opens the PDF with the given password, or with no password and then each saved account password.
 * @returns {Promise<{ lines: string[], passwordAccountId: string|null }>}
 */
async function openPdf(userId, buffer, password, preferAccountId, hint) {
  if (password) return { lines: await extractPdfLines(buffer, password), passwordAccountId: null };
  try {
    return { lines: await extractPdfLines(buffer), passwordAccountId: null };
  } catch (err) {
    if (err.name !== 'PasswordRequired') throw err;
    const candidates = await savedPasswords(userId, preferAccountId, hint);
    for (const c of candidates) {
      try {
        return { lines: await extractPdfLines(buffer, c.password), passwordAccountId: c.accountId };
      } catch (e) {
        if (e.name !== 'PasswordIncorrect') throw e;
      }
    }
    err.message = candidates.length
      ? 'None of the saved statement passwords opened this PDF. Enter its password.'
      : 'This PDF is password-protected. Enter its password, or save it on the account so it opens automatically.';
    throw err;
  }
}

/**
 * The user's account a PDF belongs to, from the strongest evidence available:
 * exact last 4 digits > masked card number ending > the only account of that bank and kind.
 * (The account whose saved password opened the file is only a fallback: people reuse passwords.)
 */
async function matchAccount(userId, { last4, cardSuffix, bank, isCard }) {
  const accounts = await prisma.account.findMany({ where: { userId }, select: { id: true, name: true, type: true, last4: true } });
  if (last4) {
    const exact = accounts.find((a) => a.last4 === last4);
    if (exact) return exact.id;
  }
  const kind = (a) => (isCard ? a.type === 'card' : a.type === 'bank' || a.type === 'savings');
  if (cardSuffix) {
    const bySuffix = accounts.filter((a) => a.last4?.endsWith(cardSuffix) && kind(a));
    if (bySuffix.length === 1) return bySuffix[0].id;
  }
  if (bank) {
    const sameBank = accounts.filter((a) => kind(a) && bankOfAccountName(a.name) === bank);
    if (sameBank.length === 1) return sameBank[0].id;
  }
  return null;
}

async function ownedAccountId(userId, accountId) {
  if (!accountId) return null;
  const account = await prisma.account.findFirst({ where: { id: accountId, userId }, select: { id: true } });
  if (!account) throw Object.assign(new Error('Account not found'), { statusCode: 404 });
  return account.id;
}

/**
 * Imports a PDF into the automated-entries review queue.
 * Statements become one entry per transaction row; anything else (an invoice/receipt) becomes a single entry.
 * Re-importing the same file is a no-op thanks to per-row external ids.
 *
 * @param {object} opts
 * @param {Buffer} opts.buffer
 * @param {string} [opts.password]
 * @param {string} [opts.fileName]
 * @param {string} [opts.source]          stored on the entry, e.g. 'pdf_upload' | 'gmail_pdf'
 * @param {string} [opts.externalPrefix]  defaults to a hash of the file
 * @param {string} [opts.sender]
 * @param {boolean} [opts.requireAmount]  skip single documents with no amount (used for Gmail)
 */
export async function importPdf({
  userId, buffer, password, fileName = 'document.pdf', source = 'pdf_upload', externalPrefix, sender = null,
  requireAmount = false, accountId = null, savePassword = false, passwordHint = '',
}) {
  const prefix = externalPrefix || `pdf:${crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 20)}`;
  const chosenAccountId = await ownedAccountId(userId, accountId);
  const { lines, passwordAccountId } = await openPdf(userId, buffer, password, chosenAccountId, `${fileName} ${sender || ''} ${passwordHint}`);
  if (!lines.length) {
    throw Object.assign(new Error('No text found in this PDF (scanned images are not supported)'), { name: 'NoText', statusCode: 422 });
  }

  const header = lines.slice(0, 80).join('\n');
  const bank = detectBank(fileName, header);
  const statementLast4 = findAccountLast4(header);
  const statement = parseStatementLines(lines);

  const targetAccountId = chosenAccountId || await matchAccount(userId, {
    last4: statementLast4,
    cardSuffix: maskedCardSuffix(`${fileName}\n${header}`),
    bank,
    isCard: statement.mode === 'card',
  }) || passwordAccountId || null;

  let passwordSaved = false;
  if (savePassword && password && targetAccountId) {
    await prisma.account.update({ where: { id: targetAccountId }, data: { statementPasswordEncrypted: sealSecret(password) } });
    passwordSaved = true;
  }

  if (statement.rows.length >= MIN_STATEMENT_ROWS) {
    const rows = statement.rows.map((r) => ({ ...r, when: zonedTime(r.date.y, r.date.m - 1, r.date.d, 12) }));
    const existing = await loadExistingForDuplicateCheck(userId, rows, prefix);
    const times = rows.map((r) => r.when.getTime());

    // The same statement can arrive by upload and by email (different files ids); treat a match on
    // account, period and row count as already imported instead of creating a second statement.
    const sameStatement = await prisma.statement.findFirst({
      where: {
        userId,
        externalPrefix: { not: prefix },
        accountLast4: statementLast4,
        periodStart: new Date(Math.min(...times)),
        periodEnd: new Date(Math.max(...times)),
        rowCount: rows.length,
      },
      select: { id: true },
    });
    if (sameStatement) {
      return { mode: 'statement', statementId: sameStatement.id, statementType: statement.mode, rows: rows.length, imported: 0, alreadyImported: rows.length, possibleDuplicates: 0, duplicateStatement: true };
    }

    // One Statement per file (re-importing the same file reuses it)
    const statementRecord = await prisma.statement.upsert({
      where: { userId_externalPrefix: { userId, externalPrefix: prefix } },
      create: {
        userId,
        externalPrefix: prefix,
        fileName: fileName.slice(0, 200),
        source,
        bank,
        accountId: targetAccountId,
        accountLast4: statementLast4,
        statementType: statement.mode,
        periodStart: new Date(Math.min(...times)),
        periodEnd: new Date(Math.max(...times)),
        rowCount: rows.length,
      },
      update: {},
      select: { id: true },
    });
    // A re-import may know the account when the first import didn't (but never overrides a manual choice)
    if (targetAccountId) {
      await prisma.statement.updateMany({ where: { id: statementRecord.id, accountId: null }, data: { accountId: targetAccountId } });
    }

    const summary = {
      mode: 'statement', statementId: statementRecord.id, statementType: statement.mode, accountId: targetAccountId,
      passwordSaved, rows: rows.length, imported: 0, alreadyImported: 0, possibleDuplicates: 0,
    };
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const possibleDuplicate = existing.some((e) => Math.abs(e.amount - row.amount) < 0.01 && Math.abs(e.time - row.when.getTime()) <= DAY_MS);
      const merchant = cleanDescription(row.description);
      const parsed = {
        bank,
        amount: row.amount,
        currency: 'INR',
        transactionType: row.type,
        accountLast4: statementLast4,
        transactionDate: row.when.toISOString(),
        transactionDateObj: row.when,
        paymentMethod: extractPaymentMethod(row.description),
        recipient: row.type === 'debit' ? merchant : null,
        merchant,
        reference: row.reference,
        availableBalance: row.balance,
        source: 'statement',
        status: possibleDuplicate ? 'pending_review' : 'parsed',
        parsingError: possibleDuplicate ? 'Possible duplicate: an entry with the same amount on the same day already exists' : null,
      };
      const result = await ingestSms({
        userId,
        source,
        sender: sender || bank || fileName,
        receivedAt: row.when,
        message: row.raw,
        parsed,
        externalId: `${prefix}:${i}`,
        statementId: statementRecord.id,
        accountId: targetAccountId,
        notes: row.description.slice(0, 500),
      });
      if (result.outcome === 'duplicate') summary.alreadyImported += 1;
      else {
        summary.imported += 1;
        if (possibleDuplicate) summary.possibleDuplicates += 1;
      }
    }
    return summary;
  }

  // Single document: reuse the payment-email parser on the PDF text
  const parsed = parsePaymentEmail({ subject: fileName.replace(/\.pdf$/i, ''), from: sender || '', text: lines.join('\n') });
  if (requireAmount && parsed.amount == null) return { mode: 'document', imported: 0, alreadyImported: 0, skipped: 'no_amount' };

  const result = await ingestSms({
    userId,
    source,
    sender: sender || parsed.merchant || fileName,
    receivedAt: parsed.transactionDateObj || new Date(),
    message: lines.join('\n').slice(0, 8000),
    parsed,
    externalId: `${prefix}:doc`,
    accountId: targetAccountId,
    notes: [parsed.merchant, parsed.reference ? `Ref ${parsed.reference}` : null, fileName].filter(Boolean).join(' • ').slice(0, 500),
  });
  return {
    mode: 'document',
    passwordSaved,
    imported: result.outcome === 'duplicate' ? 0 : 1,
    alreadyImported: result.outcome === 'duplicate' ? 1 : 0,
    status: parsed.status,
  };
}
