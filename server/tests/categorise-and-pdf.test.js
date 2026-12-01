import test from 'node:test';
import assert from 'node:assert/strict';
import { learnCategory, merchantKeyFrom, suggestCategory } from '../src/services/sms/merchant-category.service.js';
import { cleanDescription, parseStatementLines } from '../src/parsers/statement.parser.js';
import { extractPdfLines } from '../src/services/pdf/pdf-text.js';
import { bankOfAccountName, maskedCardSuffix } from '../src/parsers/email-payment.parser.js';

// --- Minimal PDF writer for tests: one page, Helvetica, one text run per line ---
function buildPdf(lines) {
  const content = lines
    .map((l, i) => `BT /F1 10 Tf ${l.x ?? 40} ${780 - i * 16} Td (${l.text.replace(/[()\\]/g, '\\$&')}) Tj ET`)
    .join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

// --- Fake Prisma transaction for the categoriser ---
function fakeTx({ rules = {}, categories = [] } = {}) {
  const updates = [];
  return {
    rules,
    updates,
    merchantCategoryRule: {
      async findUnique({ where }) {
        const r = rules[where.userId_merchantKey.merchantKey];
        return r ? { categoryId: r.categoryId } : null;
      },
      async upsert({ where, create, update }) {
        const key = where.userId_merchantKey.merchantKey;
        rules[key] = rules[key] ? { ...rules[key], ...(update.categoryId ? { categoryId: update.categoryId } : {}) } : { categoryId: create.categoryId };
      },
    },
    category: {
      async findFirst({ where }) {
        return categories.find((c) => c.name === where.name && c.isDefault) || null;
      },
      async findUnique({ where }) {
        return categories.find((c) => c.id === where.id) || null;
      },
    },
    smsEvent: {
      async updateMany(args) {
        updates.push(args);
        return { count: 2 };
      },
    },
  };
}

const CATS = [
  { id: 'food', name: 'Food', isDefault: true },
  { id: 'transport', name: 'Transport', isDefault: true },
  { id: 'other', name: 'Other', isDefault: true },
  { id: 'my-snacks', name: 'Snacks', isDefault: false },
];

test('merchantKeyFrom normalises merchant spellings to the same key', () => {
  assert.equal(merchantKeyFrom('SWIGGY'), 'swiggy');
  assert.equal(merchantKeyFrom('swiggy@icici'), 'swiggy');
  assert.equal(merchantKeyFrom('Swiggy Limited'), 'swiggy');
  assert.equal(merchantKeyFrom('VPA swiggy@ybl SWIGGY'), 'swiggy');
  assert.equal(merchantKeyFrom('Rahul Kumar'), 'rahul kumar');
  assert.equal(merchantKeyFrom(null, 'Uber India Systems Pvt Ltd'), 'uber systems');
  assert.equal(merchantKeyFrom('', null), null);
});

test('suggestCategory uses a learned rule before keywords', async () => {
  const tx = fakeTx({ rules: { swiggy: { categoryId: 'my-snacks' } }, categories: CATS });
  const learned = await suggestCategory(tx, 'u1', { transactionType: 'debit', merchant: 'Swiggy' });
  assert.deepEqual(learned, { categoryId: 'my-snacks', categorySource: 'learned', merchantKey: 'swiggy' });

  const keyword = await suggestCategory(fakeTx({ categories: CATS }), 'u1', { transactionType: 'debit', recipient: 'UBER RIDES' });
  assert.equal(keyword.categoryId, 'transport');
  assert.equal(keyword.categorySource, 'keyword');

  // Card alerts truncate names ("PETRO"), which should still read as fuel
  const fuel = await suggestCategory(fakeTx({ categories: CATS }), 'u1', { transactionType: 'debit', merchant: 'KUMARA MADHAVAM PETRO' });
  assert.equal(fuel.categoryId, 'transport');

  const credit = await suggestCategory(fakeTx({ categories: CATS }), 'u1', { transactionType: 'credit', merchant: 'Swiggy' });
  assert.equal(credit.categoryId, null);
});

test('learnCategory stores the rule and re-categorises pending entries, but never learns "Other"', async () => {
  const tx = fakeTx({ categories: CATS });
  const count = await learnCategory(tx, 'u1', 'swiggy', 'my-snacks');
  assert.equal(count, 2);
  assert.equal(tx.rules.swiggy.categoryId, 'my-snacks');
  assert.equal(tx.updates[0].where.merchantKey, 'swiggy');
  assert.deepEqual(tx.updates[0].data, { categoryId: 'my-snacks', categorySource: 'learned' });

  const other = fakeTx({ categories: CATS });
  assert.equal(await learnCategory(other, 'u1', 'swiggy', 'other'), 0);
  assert.equal(other.rules.swiggy, undefined);
});

test('parseStatementLines reads a bank statement using running-balance changes', () => {
  const { mode, rows } = parseStatementLines([
    'Date  Narration  Withdrawal  Deposit  Balance',
    '01/10/2026  Opening Balance  50,000.00',
    '02/10/2026  UPI/DR/433512345678/SWIGGY/YESB/swiggy@ybl/Pay  450.00  49,550.00',
    '03/10/2026  NEFT CR-ACME CORP SALARY  52,000.00  1,01,550.00',
    '05/10/2026 05/10/2026  ATM WDL HDFC ATM  2,000.00  99,550.00',
  ]);
  assert.equal(mode, 'bank');
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((r) => [r.amount, r.type]), [[450, 'debit'], [52000, 'credit'], [2000, 'debit']]);
  assert.deepEqual(rows[0].date, { y: 2026, m: 10, d: 2 });
  assert.equal(rows[0].reference, '433512345678');
  assert.equal(cleanDescription(rows[0].description), 'SWIGGY');
});

test('parseStatementLines reads a Federal Bank statement whose amount columns have no paise', () => {
  // Rows rebuilt from a real statement: withdrawal and deposit print as whole numbers, only the balance has paise
  const { mode, rows } = parseStatementLines([
    'Date  Value Date  Particulars  Tran Type  Tran ID  Withdrawals  Deposits  Balance',
    '12-10-2026  Opening Balance  50792.03',
    '13-10-2026  13-10-2026  CHRG/MOB ALERT/AUG26  TFR  S6360849  1.42  0  50790.61',
    '16-10-2026  16-10-2026  NFT/GR0WW INVEST TE/  TFR  S67055601  0  5146.56  55937.17',
    '19-10-2026  19-10-2026  UPIOUT/629219474519/fa-  TFR  S14397765  500  0  55435.75',
    '19-10-2026  19-10-2026  UPIOUT/629220525456/Q1-  TFR  S15657328  620  0  54815.75',
    '02-11-2026  02-11-2026  UPI  TFR  S29427364  0  15000  59781.75',
    '04-11-2026  04-11-2026  MB FTB/263096843698/  TFR  S80744892  0  25500  77751.75',
    '05-11-2026  05-11-2026  ACHCR/IRFC LTD/  TFR  S82775565  0  3.45  82755.2',
  ]);
  assert.equal(mode, 'bank');
  assert.deepEqual(rows.map((r) => [r.amount, r.type, r.balance]), [
    [1.42, 'debit', 50790.61],
    [5146.56, 'credit', 55937.17],
    [500, 'debit', 55435.75],
    [620, 'debit', 54815.75],
    [15000, 'credit', 59781.75],
    [25500, 'credit', 77751.75],
    [3.45, 'credit', 82755.2],
  ]);
  assert.deepEqual(rows.map((r) => cleanDescription(r.description)), [
    'MOB ALERT', 'GR0WW INVEST TE', 'UPIOUT/629219474519/fa-', 'UPIOUT/629220525456/Q1-', 'UPI', 'MB FTB/263096843698/', 'IRFC LTD',
  ]);
  assert.equal(rows[2].reference, '629219474519');
});

test('parseStatementLines reads an HDFC credit-card statement with icon-font glyphs', () => {
  // ₹ is rendered as "C", each row ends with an icon glyph, credits carry a "+", and a time follows the date
  const { mode, rows } = parseStatementLines([
    'DATE & TIME  TRANSACTION DESCRIPTION  REWARDS  AMOUNT  PI',
    '19/10/2026| 21:19  UPI-SWIGGY LIMITED BANGALORE s  C 300.00 l',
    '31/10/2026| 12:16  KUMARA MADHAVAM PETRO  C 151.77 l',
    '02/11/2026| 11:09  BPPY CC PAYMENT DP216306M2XX8D87 (Ref# 957321010597071)  + C 7,392.00 l',
    '14/11/2026| 00:00  IGST-VPS,ASSESS NB:06,00000140850778 (Ref# 09999999981114013138341)  C 87.00  l',
    '140850778  25/05/2026  C30,000.00  6 Months  20%  C0.00  C0.00',
  ]);
  assert.equal(mode, 'card');
  assert.deepEqual(rows.map((r) => [r.amount, r.type]), [[300, 'debit'], [151.77, 'debit'], [7392, 'credit'], [87, 'debit']]);
  assert.equal(rows[1].description, 'KUMARA MADHAVAM PETRO');
  assert.deepEqual(rows[2].date, { y: 2026, m: 11, d: 2 });
});

test('parseStatementLines reads a credit-card statement with Cr markers', () => {
  const { mode, rows } = parseStatementLines([
    'Statement Date 15 Oct 2026   Total Amount Due 12,345.00',
    '02 Oct 2026  AMAZON PAY INDIA  1,299.00',
    '05-Oct-26  PAYMENT RECEIVED - THANK YOU  10,000.00 Cr',
    '07 Oct 2026  UBER INDIA  345.50',
    '09 Oct 2026  REFUND MYNTRA  999.00',
  ]);
  assert.equal(mode, 'card');
  assert.deepEqual(rows.map((r) => [r.description, r.amount, r.type]), [
    ['AMAZON PAY INDIA', 1299, 'debit'],
    ['PAYMENT RECEIVED - THANK YOU', 10000, 'credit'],
    ['UBER INDIA', 345.5, 'debit'],
    ['REFUND MYNTRA', 999, 'credit'],
  ]);
});

test('extractPdfLines reads text lines from a real PDF, keeping column gaps', async () => {
  const pdf = buildPdf([
    { text: 'HDFC Bank Credit Card Statement  Card No XXXX XXXX XXXX 4321' },
    { text: '02 Oct 2026      SWIGGY BANGALORE      440.00' },
    { text: '07 Oct 2026      UBER INDIA      345.50' },
  ]);
  const lines = await extractPdfLines(pdf);
  assert.equal(lines.length, 3);
  assert.match(lines[0], /4321/);
  const { rows } = parseStatementLines(lines);
  assert.deepEqual(rows.map((r) => [r.amount, r.type]), [[440, 'debit'], [345.5, 'debit']]);
});

test('extractPdfLines rejects files that are not PDFs', async () => {
  await assert.rejects(() => extractPdfLines(Buffer.from('not a pdf')), (err) => err.name === 'InvalidPdf' && err.statusCode === 400);
});

test('extractPdfLines opens a password-protected statement only with the right password', async () => {
  const { readFile } = await import('node:fs/promises');
  const pdf = await readFile(new URL('./fixtures/locked-card-statement.pdf', import.meta.url)); // password TEST0101 (AES-256)
  await assert.rejects(() => extractPdfLines(pdf), (err) => err.name === 'PasswordRequired' && err.statusCode === 422);
  await assert.rejects(() => extractPdfLines(pdf, 'wrong'), (err) => err.name === 'PasswordIncorrect');
  const lines = await extractPdfLines(pdf, 'TEST0101');
  const { mode, rows } = parseStatementLines(lines);
  assert.equal(mode, 'card');
  assert.deepEqual(rows.map((r) => [r.amount, r.type]), [[440, 'debit'], [1500, 'debit'], [5000, 'credit']]);
});

test('statement-to-account matching helpers', () => {
  assert.equal(maskedCardSuffix('6529XXXXXXXXXX33_14-11-2026_908.pdf'), '33');
  assert.equal(maskedCardSuffix('Card No 4321 XXXX XXXX 1833'), '1833');
  assert.equal(maskedCardSuffix('Statement of A/C 200501XXXX3454'), null); // account numbers mask fewer digits
  assert.equal(bankOfAccountName('HDFC Salary Account'), 'HDFC Bank');
  assert.equal(bankOfAccountName('Federal Wallet'), 'Federal Bank');
  assert.equal(bankOfAccountName('Cash'), null);
});
