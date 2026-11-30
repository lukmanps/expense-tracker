import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBankSms } from '../src/services/sms/sms-parser.service.js';
import { classifyTransaction } from '../src/services/sms/sms-classifier.service.js';
import {
  computeDedupeKey,
  computeMessageFingerprint,
} from '../src/services/sms/sms-deduplication.service.js';

test('1. Federal Bank UPI debit parses all fields accurately in Asia/Kolkata timezone', () => {
  const sms =
    'Debited Rs 100.00 from a/c X3454 on 22Nov26 21:03 via UPI to ALTHAF  M J. Ref 632621380935.Bal Rs 88057.28. Not you?Call 18004251199 -Federal Bank';

  const parsed = parseBankSms(sms, 'Federal Bank');

  assert.equal(parsed.bank, 'Federal Bank');
  assert.equal(parsed.amount, 100);
  assert.equal(parsed.currency, 'INR');
  assert.equal(parsed.transactionType, 'debit');
  assert.equal(parsed.accountLast4, '3454');
  assert.equal(parsed.transactionDate, '2026-11-22T21:03:00+05:30');
  assert.equal(parsed.paymentMethod, 'UPI');
  assert.equal(parsed.recipient, 'ALTHAF M J');
  assert.equal(parsed.reference, '632621380935');
  assert.equal(parsed.availableBalance, 88057.28);
  assert.equal(parsed.source, 'sms');
  assert.equal(parsed.status, 'parsed');
});

test('2. Federal Bank credited transaction parses as credit', () => {
  const sms =
    'Credited Rs 25,000.00 to a/c XX3454 on 01Dec26 10:15 via NEFT from ACME CORP. Ref UTR99887766. Avl Bal Rs 1,13,057.28 -Federal Bank';

  const parsed = parseBankSms(sms, 'AD-FEDBNK');

  assert.equal(parsed.status, 'parsed');
  assert.equal(parsed.transactionType, 'credit');
  assert.equal(parsed.amount, 25000);
  assert.equal(parsed.accountLast4, '3454');
  assert.equal(parsed.paymentMethod, 'NEFT');
  assert.equal(parsed.reference, 'UTR99887766');
  assert.equal(parsed.availableBalance, 113057.28);
  assert.equal(parsed.transactionDate, '2026-12-01T10:15:00+05:30');
});

test('3. Handles different amounts, Indian thousands separators, and decimals', () => {
  const sms1 =
    'Debited INR 1,25,450.75 from a/c *9876 on 15-Jan-2026 08:05 via IMPS to LANDLORD. Ref 1122334455. Bal INR 5,000.00 -Federal Bank';
  const p1 = parseBankSms(sms1);
  assert.equal(p1.amount, 125450.75);
  assert.equal(p1.availableBalance, 5000);
  assert.equal(p1.transactionDate, '2026-01-15T08:05:00+05:30');

  const sms2 =
    'Debited ₹49 from a/c X1111 on 03/02/2026 14:30 via UPI to CAFE. Ref 55667788. Bal ₹951 -Federal Bank';
  const p2 = parseBankSms(sms2);
  assert.equal(p2.amount, 49);
  assert.equal(p2.availableBalance, 951);
  assert.equal(p2.transactionDate, '2026-02-03T14:30:00+05:30');
});

test('4. Handles irregular whitespace and mixed capitalization', () => {
  const sms =
    '  debited   rs.   250.50   from   A/C   xx3454   on   22nov26   09:05   via   upi   to   JOHN    DOE .  ref : ABC12345 .  bal   rs.  4000.00  -federal   bank  ';

  const parsed = parseBankSms(sms);

  assert.equal(parsed.status, 'parsed');
  assert.equal(parsed.bank, 'Federal Bank');
  assert.equal(parsed.amount, 250.5);
  assert.equal(parsed.accountLast4, '3454');
  assert.equal(parsed.paymentMethod, 'UPI');
  assert.equal(parsed.recipient, 'JOHN DOE');
  assert.equal(parsed.reference, 'ABC12345');
  assert.equal(parsed.availableBalance, 4000);
  assert.equal(parsed.transactionDate, '2026-11-22T09:05:00+05:30');
});

test('5. Unrecognized / non-transaction SMS marks as pending_review safely', () => {
  const otpSms = 'Your Federal Bank OTP for netbanking login is 482910. Do not share with anyone.';
  const parsedOtp = parseBankSms(otpSms, 'Federal Bank');
  assert.equal(parsedOtp.status, 'pending_review');
  assert.equal(parsedOtp.amount, null);

  const randomSms = 'Hey, are we meeting at 6pm today?';
  const parsedRandom = parseBankSms(randomSms);
  assert.equal(parsedRandom.status, 'pending_review');
  assert.equal(parsedRandom.transactionType, 'unknown');
});

test('6. Missing reference number still parses and creates deterministic fallback fingerprint', () => {
  const sms =
    'Debited Rs 320.00 from a/c X3454 on 24Nov26 12:10 via POS at SUPERMARKET. Bal Rs 12000.00 -Federal Bank';

  const parsed = parseBankSms(sms);
  assert.equal(parsed.status, 'parsed');
  assert.equal(parsed.reference, null);
  assert.equal(parsed.amount, 320);

  const fp1 = computeMessageFingerprint(sms);
  const fp2 = computeMessageFingerprint(`  ${sms.toLowerCase()}  `);
  assert.equal(fp1, fp2);

  const key1 = computeDedupeKey({ ...parsed, messageFingerprint: fp1 });
  const key2 = computeDedupeKey({ ...parsed, messageFingerprint: fp2 });
  assert.equal(key1, key2);
  assert.ok(key1.startsWith('fp:federal_bank:3454:debit:320:'));
});

test('7b. Dedupe key with a reference depends only on the reference', () => {
  const a = computeDedupeKey({ bank: 'Federal Bank', accountLast4: '3454', reference: 'abc123', amount: 10 });
  const b = computeDedupeKey({ bank: 'Other Bank', accountLast4: '9999', reference: ' ABC123 ', amount: 99 });
  assert.equal(a, 'ref:ABC123');
  assert.equal(a, b);
});

test('10. Incorrect or missing dates are handled safely without using receipt date', () => {
  const invalidDateSms =
    'Debited Rs 150.00 from a/c X3454 on 31Feb26 21:03 via UPI to TEST. Ref 99998888. Bal Rs 1000.00 -Federal Bank';
  const invalidParsed = parseBankSms(invalidDateSms);
  assert.equal(invalidParsed.status, 'pending_review');
  assert.equal(invalidParsed.transactionDate, null);
  assert.ok(invalidParsed.parsingError);

  const missingDateSms =
    'Debited Rs 150.00 from a/c X3454 via UPI to TEST. Ref 99998889. Bal Rs 1000.00 -Federal Bank';
  const missingParsed = parseBankSms(missingDateSms);
  assert.equal(missingParsed.status, 'parsed');
  assert.equal(missingParsed.transactionDate, null);
});

test('11. Refund, reversal, and internal transfer classification rules', () => {
  const refundSms =
    'Refund of Rs 499.00 credited to a/c X3454 on 25Nov26 11:00 via UPI. Ref RF123456. Bal Rs 9000.00 -Federal Bank';
  const reversalSms =
    'Reversal of Rs 100.00 processed for a/c X3454 on 25Nov26 11:05. Ref RV654321. Bal Rs 9100.00 -Federal Bank';
  const transferSms =
    'Self transfer of Rs 5000.00 from a/c X3454 on 25Nov26 11:10 via IMPS. Ref TR112233. Bal Rs 4100.00 -Federal Bank';

  assert.equal(classifyTransaction(refundSms), 'refund');
  assert.equal(parseBankSms(refundSms).transactionType, 'refund');

  assert.equal(classifyTransaction(reversalSms), 'reversal');
  assert.equal(parseBankSms(reversalSms).transactionType, 'reversal');

  assert.equal(classifyTransaction(transferSms), 'transfer');
  assert.equal(parseBankSms(transferSms).transactionType, 'transfer');
});

test('12. Available balance is extracted independently from transaction amount and helpline', () => {
  const sms =
    'Debited Rs 45.00 from a/c X3454 on 22Nov26 21:03 via UPI to TEA SHOP. Ref 123456789012.Bal Rs 88,057.28. Not you?Call 18004251199 -Federal Bank';
  const parsed = parseBankSms(sms);
  assert.equal(parsed.amount, 45);
  assert.equal(parsed.availableBalance, 88057.28);
});
