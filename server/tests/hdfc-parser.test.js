import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBankSms } from '../src/services/sms/sms-parser.service.js';

const parse = (m, sender) => {
  const { transactionDateObj, ...rest } = parseBankSms(m, sender);
  return rest;
};

test('HDFC: debit to another account number (the format from the user)', () => {
  const p = parse('HDFC Bank:Rs. 15000.00 debited from a/c *6762 on 02/11/26 to a/c **3454 (UPI Ref No. 630689681289). Not you? Call on 18002586161 to report');
  assert.equal(p.bank, 'HDFC Bank');
  assert.equal(p.amount, 15000);
  assert.equal(p.transactionType, 'debit');
  assert.equal(p.accountLast4, '6762');
  assert.equal(p.counterpartyLast4, '3454');
  assert.equal(p.transactionDate, '2026-11-02T00:00:00+05:30');
  assert.equal(p.reference, '630689681289');
  assert.equal(p.paymentMethod, 'UPI');
  assert.equal(p.recipient, null); // "to report" in the helpline tail is not a recipient
  assert.equal(p.status, 'parsed');
});

test('HDFC: debit to a VPA keeps the readable name', () => {
  const p = parse('HDFC Bank:Rs. 250.00 debited from a/c *6762 on 02/11/26 to VPA swiggy@icici SWIGGY (UPI Ref No. 630689681290). Not you? Call on 18002586161 to report');
  assert.equal(p.amount, 250);
  assert.equal(p.recipient, 'SWIGGY');
  assert.equal(p.counterpartyLast4, null);
});

test('HDFC: "Sent Rs" UPI format', () => {
  const p = parse('Sent Rs.500.00 From HDFC Bank A/C *6762 To RAHUL KUMAR On 02/11/26 Ref 630689681291 Not You? Call 18002586161/SMS BLOCK UPI to 7308080808');
  assert.deepEqual([p.amount, p.transactionType, p.accountLast4, p.recipient, p.reference], [500, 'debit', '6762', 'RAHUL KUMAR', '630689681291']);
});

test('HDFC: credit from a VPA and NEFT deposit with balance', () => {
  const upi = parse('Rs.500.00 credited to HDFC Bank A/c XX6762 on 02-11-26 from VPA abc@okaxis (UPI 630689681292)');
  assert.deepEqual([upi.amount, upi.transactionType, upi.accountLast4, upi.recipient, upi.reference], [500, 'credit', '6762', 'abc@okaxis', '630689681292']);

  const neft = parse('Update! INR 5,000.00 deposited in HDFC Bank A/c XX6762 on 01-DEC-26 for NEFT Cr-ACME CORP. Avl bal INR 12,345.00');
  assert.deepEqual([neft.amount, neft.transactionType, neft.availableBalance, neft.transactionDate], [5000, 'credit', 12345, '2026-12-01T00:00:00+05:30']);
});

test('HDFC: "Received!" IMPS credit with payer and unlabelled reference (the format from the user)', () => {
  const p = parse('Received!\nINR 32,140.00 in HDFC Bank A/c xx6762\nOn 03-10-26\nFor IMPS -SQING SOLUTIONS PRIVATE LIMIT- F62761582224\nAvl bal INR 32,215.62');
  assert.equal(p.amount, 32140);
  assert.equal(p.transactionType, 'credit');
  assert.equal(p.accountLast4, '6762');
  assert.equal(p.transactionDate, '2026-10-03T00:00:00+05:30');
  assert.equal(p.paymentMethod, 'IMPS');
  assert.equal(p.recipient, 'SQING SOLUTIONS PRIVATE LIMIT');
  assert.equal(p.reference, 'F62761582224');
  assert.equal(p.availableBalance, 32215.62);
  assert.equal(p.status, 'parsed');
});

test('HDFC: card spend with merchant and time', () => {
  const p = parse('Spent Rs.350 On HDFC Bank Card 1833 At SWIGGY On 2026-11-30:12:50:00 Not You? To Block+Reissue Call 18002586161');
  assert.deepEqual([p.amount, p.transactionType, p.accountLast4, p.merchant, p.paymentMethod, p.transactionDate],
    [350, 'debit', '1833', 'SWIGGY', 'CARD', '2026-11-30T12:50:00+05:30']);
});

test('HDFC: credit-card spend at a fuel station (the format from the user)', () => {
  const p = parse('Spent Rs.150 On HDFC Bank Card 1833 At KUMARA MADHAVAM PETRO On 2026-10-31:12:16:32.Not You? To Block+Reissue Call 18002586161/SMS BLOCK CC 1833 to 7308080808');
  assert.deepEqual(
    [p.amount, p.transactionType, p.accountLast4, p.merchant, p.paymentMethod, p.transactionDate, p.status],
    [150, 'debit', '1833', 'KUMARA MADHAVAM PETRO', 'CARD', '2026-10-31T12:16:32+05:30', 'parsed']
  );
});

test('Federal Bank messages still go to the Federal parser', () => {
  const p = parse('Debited Rs 65.00 from a/c X9526 on 15Nov26 00:01 via UPI to ALTHAF  M J. Ref 668573785859.Bal Rs 47.55. Not you?Call 18004251199 -Federal Bank');
  assert.deepEqual([p.bank, p.amount, p.recipient, p.availableBalance], ['Federal Bank', 65, 'ALTHAF M J', 47.55]);
});
