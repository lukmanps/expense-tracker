import prisma from '../../db/prisma.js';
import { ingestSms } from '../sms/sms-ingestion.service.js';
import { parsePaymentEmail } from '../../parsers/email-payment.parser.js';
import { extractEmail, isPaymentDocumentEmail, isPaymentEmail, PAYMENT_SEARCH_QUERY, STATEMENT_HINT } from './gmail-message.js';
import { importPdf } from '../pdf/pdf-import.service.js';
import {
  createGmailApi,
  decryptToken,
  encryptToken,
  exchangeCode,
  getGmailConfig,
  isAuthRevokedError,
  isGmailConfigured,
  isPushConfigured,
} from './gmail-client.js';

const WATCH_RENEW_MARGIN_MS = 24 * 60 * 60 * 1000;
const BACKFILL_MAX_MESSAGES = 300;
const FETCH_CONCURRENCY = 4;
const REAUTH_MESSAGE = 'Gmail access expired or was revoked. Reconnect Gmail to resume importing.';

const CONNECTION_PUBLIC_SELECT = {
  email: true,
  status: true,
  lastSyncedAt: true,
  lastError: true,
  importedCount: true,
  watchExpiration: true,
  createdAt: true,
};

// Coalesces concurrent syncs for the same user (push + "Sync now" + page open)
const inFlight = new Map();

export async function getGmailStatus(userId) {
  const connection = await prisma.gmailConnection.findUnique({ where: { userId }, select: CONNECTION_PUBLIC_SELECT });
  return {
    configured: isGmailConfigured(),
    pushEnabled: isPushConfigured(),
    syncing: inFlight.has(userId),
    connection,
  };
}

export async function connectGmail(userId, code) {
  const refreshToken = await exchangeCode(code);
  const profile = await createGmailApi(refreshToken).getProfile();
  const data = {
    email: profile.emailAddress,
    encryptedRefreshToken: encryptToken(refreshToken),
    status: 'active',
    lastError: null,
  };

  const existing = await prisma.gmailConnection.findUnique({ where: { userId }, select: { email: true } });
  // Switching to a different mailbox must not reuse the old mailbox's history cursor
  const resetCursor = !existing || existing.email !== profile.emailAddress;

  return prisma.gmailConnection.upsert({
    where: { userId },
    create: { userId, ...data },
    update: { ...data, ...(resetCursor ? { historyId: null, watchExpiration: null } : {}) },
    select: CONNECTION_PUBLIC_SELECT,
  });
}

export function syncGmail(userId, log = console) {
  if (inFlight.has(userId)) return inFlight.get(userId);
  const run = runSync(userId, log).finally(() => inFlight.delete(userId));
  inFlight.set(userId, run);
  return run;
}

function compareHistoryIds(a, b) {
  const x = BigInt(a || 0);
  const y = BigInt(b || 0);
  return x === y ? 0 : x > y ? 1 : -1;
}

async function collectHistory(api, startHistoryId) {
  const ids = new Set();
  let pageToken;
  let latest = startHistoryId;
  do {
    const res = await api.listHistory({
      startHistoryId,
      historyTypes: 'messageAdded',
      labelId: 'INBOX',
      maxResults: 500,
      pageToken,
    });
    for (const h of res.history || []) {
      for (const added of h.messagesAdded || []) ids.add(added.message.id);
    }
    if (res.historyId && compareHistoryIds(res.historyId, latest) > 0) latest = res.historyId;
    pageToken = res.nextPageToken;
  } while (pageToken);
  return { ids: [...ids], historyId: latest };
}

async function collectBackfill(api) {
  // Read the cursor first so mail arriving during the backfill is picked up by the next history sync
  const { historyId } = await api.getProfile();
  const q = `${PAYMENT_SEARCH_QUERY} newer_than:${getGmailConfig().backfillDays}d`;
  const ids = [];
  let pageToken;
  do {
    const res = await api.listMessages({ q, maxResults: 100, pageToken });
    ids.push(...(res.messages || []).map((m) => m.id));
    pageToken = res.nextPageToken;
  } while (pageToken && ids.length < BACKFILL_MAX_MESSAGES);
  return { ids: ids.slice(0, BACKFILL_MAX_MESSAGES), historyId };
}

function buildEmailNotes(email, parsed) {
  const parts = [parsed.merchant, parsed.paymentMethod, parsed.reference ? `Ref ${parsed.reference}` : null].filter(Boolean);
  return (parts.length ? parts.join(' • ') : email.subject || 'Gmail import').slice(0, 500);
}

/**
 * Imports the PDF attachments of one email. Password-protected statements can't be opened
 * automatically; they are counted so the user can be told to upload them by hand.
 */
async function importAttachments(api, userId, id, email, stats, log) {
  let imported = false;
  for (let n = 0; n < email.attachments.length; n++) {
    const att = email.attachments[n];
    try {
      const buffer = await api.getAttachment(id, att.attachmentId);
      const result = await importPdf({
        userId,
        buffer,
        fileName: att.filename,
        source: 'gmail_pdf',
        externalPrefix: `gmail:${id}:pdf${n}`,
        sender: email.from.slice(0, 200) || null,
        requireAmount: true,
      });
      if (result.imported > 0) imported = true;
    } catch (err) {
      if (err.name === 'PasswordRequired' || err.name === 'PasswordIncorrect') stats.lockedPdfs += 1;
      else if (err.statusCode && err.statusCode < 500) log.warn?.({ err: err.message, userId }, 'Skipped unreadable Gmail PDF');
      else throw err;
    }
  }
  return imported;
}

async function importMessage(api, userId, id, stats, log) {
  let message;
  try {
    message = await api.getMessage(id);
  } catch (err) {
    if (err?.response?.status === 404) return false; // deleted before we got to it
    throw err;
  }
  const email = extractEmail(message);
  const bodyIsPayment = isPaymentEmail(email);
  if (!bodyIsPayment && !isPaymentDocumentEmail(email)) return false;

  const parsed = parsePaymentEmail(email);
  const isStatement = STATEMENT_HINT.test(email.subject);

  // Statements and receipts whose body lacks the amount carry the details in the PDF
  if (email.attachments.length && (isStatement || parsed.amount == null)) {
    const fromPdf = await importAttachments(api, userId, id, email, stats, log);
    // A statement email's "total due" is not a spend, so never fall back to its body
    if (fromPdf || isStatement) return fromPdf;
  }
  if (!bodyIsPayment) return false;

  const result = await ingestSms({
    userId,
    source: 'gmail',
    sender: email.from.slice(0, 200) || null,
    receivedAt: email.date,
    message: `${email.subject}\n\n${email.text}`,
    parsed,
    externalId: `gmail:${id}`,
    notes: buildEmailNotes(email, parsed),
  });
  return result.outcome !== 'duplicate';
}

async function runSync(userId, log) {
  const conn = await prisma.gmailConnection.findUnique({ where: { userId } });
  if (!conn) return { skipped: 'not_connected' };
  if (conn.status === 'reauth_required') return { skipped: 'reauth_required' };

  const api = createGmailApi(decryptToken(conn.encryptedRefreshToken));

  try {
    let batch;
    if (conn.historyId) {
      try {
        batch = await collectHistory(api, conn.historyId);
      } catch (err) {
        // Gmail only keeps history for about a week; fall back to a search when the cursor is too old
        if (err?.response?.status !== 404) throw err;
        batch = await collectBackfill(api);
      }
    } else {
      batch = await collectBackfill(api);
    }

    const already = await prisma.smsEvent.findMany({
      where: { userId, externalId: { in: batch.ids.map((id) => `gmail:${id}`) } },
      select: { externalId: true },
    });
    const seen = new Set(already.map((e) => e.externalId));
    const pending = batch.ids.filter((id) => !seen.has(`gmail:${id}`));

    let imported = 0;
    const stats = { lockedPdfs: 0 };
    for (let i = 0; i < pending.length; i += FETCH_CONCURRENCY) {
      const results = await Promise.all(pending.slice(i, i + FETCH_CONCURRENCY).map((id) => importMessage(api, userId, id, stats, log)));
      imported += results.filter(Boolean).length;
    }

    const nextHistoryId =
      conn.historyId && compareHistoryIds(conn.historyId, batch.historyId) > 0 ? conn.historyId : batch.historyId;
    await prisma.gmailConnection.update({
      where: { userId },
      data: {
        historyId: nextHistoryId ? String(nextHistoryId) : conn.historyId,
        lastSyncedAt: new Date(),
        lastError: stats.lockedPdfs
          ? `${stats.lockedPdfs} password-protected PDF${stats.lockedPdfs === 1 ? ' was' : 's were'} skipped. Download ${stats.lockedPdfs === 1 ? 'it' : 'them'} from Gmail and use Import PDF with the password.`
          : null,
        importedCount: { increment: imported },
      },
    });

    await ensureWatch(userId, api, conn.watchExpiration, log);
    return { imported, scanned: pending.length, lockedPdfs: stats.lockedPdfs };
  } catch (err) {
    if (isAuthRevokedError(err)) {
      await prisma.gmailConnection.update({ where: { userId }, data: { status: 'reauth_required', lastError: REAUTH_MESSAGE } });
      return { reauthRequired: true };
    }
    await prisma.gmailConnection.update({ where: { userId }, data: { lastError: String(err.message || err).slice(0, 300) } });
    throw err;
  }
}

/**
 * (Re)registers the Gmail push watch when it is missing or expires within a day. Watches last 7 days.
 */
async function ensureWatch(userId, api, watchExpiration, log = console) {
  if (!isPushConfigured()) return;
  if (watchExpiration && watchExpiration.getTime() - Date.now() > WATCH_RENEW_MARGIN_MS) return;
  try {
    const res = await api.watch(getGmailConfig().pubsubTopic);
    await prisma.gmailConnection.update({
      where: { userId },
      data: { watchExpiration: new Date(Number(res.expiration)) },
    });
  } catch (err) {
    if (isAuthRevokedError(err)) throw err;
    // A broken push setup must not block imports; "Sync now" still works
    log.error?.({ err: err.message, userId }, 'Gmail watch registration failed');
    await prisma.gmailConnection.update({
      where: { userId },
      data: { lastError: `Push notifications not active: ${String(err.message || err).slice(0, 200)}` },
    });
  }
}

/**
 * Handles a Pub/Sub push from Gmail. Each mailbox may be linked to more than one app user.
 */
export async function handlePushNotification({ emailAddress }, log = console) {
  if (!emailAddress) return;
  const conns = await prisma.gmailConnection.findMany({
    where: { email: { equals: emailAddress, mode: 'insensitive' }, status: 'active' },
    select: { userId: true },
  });
  await Promise.all(
    conns.map((c) =>
      syncGmail(c.userId, log).catch((err) => log.error?.({ err: err.message, userId: c.userId }, 'Gmail push sync failed'))
    )
  );
}

export async function renewExpiringWatches(log = console) {
  if (!isGmailConfigured() || !isPushConfigured()) return;
  const soon = new Date(Date.now() + WATCH_RENEW_MARGIN_MS);
  const conns = await prisma.gmailConnection.findMany({
    where: { status: 'active', OR: [{ watchExpiration: null }, { watchExpiration: { lt: soon } }] },
  });
  for (const conn of conns) {
    try {
      await ensureWatch(conn.userId, createGmailApi(decryptToken(conn.encryptedRefreshToken)), conn.watchExpiration, log);
    } catch (err) {
      if (isAuthRevokedError(err)) {
        await prisma.gmailConnection.update({
          where: { userId: conn.userId },
          data: { status: 'reauth_required', lastError: REAUTH_MESSAGE },
        });
      } else {
        log.error?.({ err: err.message, userId: conn.userId }, 'Gmail watch renewal failed');
      }
    }
  }
}

export async function disconnectGmail(userId) {
  const conn = await prisma.gmailConnection.findUnique({ where: { userId } });
  if (!conn) return;
  try {
    const api = createGmailApi(decryptToken(conn.encryptedRefreshToken));
    if (isPushConfigured()) await api.stop().catch(() => {});
    await api.revoke().catch(() => {});
  } finally {
    // Imported entries are kept; only the link to the mailbox is removed
    await prisma.gmailConnection.delete({ where: { userId } });
  }
}
