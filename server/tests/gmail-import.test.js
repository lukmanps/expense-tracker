import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePaymentEmail, senderDisplayName } from '../src/parsers/email-payment.parser.js';
import { extractEmail, htmlToText, isPaymentEmail } from '../src/services/gmail/gmail-message.js';
import { buildApp } from '../src/app.js';

const b64 = (s) => Buffer.from(s).toString('base64url');

test('parses an HDFC debit alert email', () => {
  const parsed = parsePaymentEmail({
    from: 'HDFC Bank InstaAlerts <alerts@hdfcbank.net>',
    subject: 'You have done a UPI txn. Check details!',
    text: 'Dear Customer, Rs.1,250.00 has been debited from account **4321 to VPA swiggy@icici SWIGGY on 30-11-26. Your UPI transaction reference number is 433512345678.',
    date: new Date('2026-11-30T10:00:00Z'),
  });
  assert.equal(parsed.bank, 'HDFC Bank');
  assert.equal(parsed.amount, 1250);
  assert.equal(parsed.transactionType, 'debit');
  assert.equal(parsed.accountLast4, '4321');
  assert.equal(parsed.reference, '433512345678');
  assert.equal(parsed.paymentMethod, 'UPI');
  assert.equal(parsed.status, 'parsed');
});

test('parses a credit alert email', () => {
  const parsed = parsePaymentEmail({
    from: 'Federal Bank <alerts@federalbank.co.in>',
    subject: 'Credit alert',
    text: 'INR 52,000.00 credited to your A/c XX3454 on 01-12-2026 via NEFT. Ref No NEFT2611ABCD.',
  });
  assert.equal(parsed.amount, 52000);
  assert.equal(parsed.transactionType, 'credit');
  assert.equal(parsed.accountLast4, '3454');
  assert.equal(parsed.status, 'parsed');
});

test('parses a merchant receipt using the sender as merchant', () => {
  const parsed = parsePaymentEmail({
    from: 'Swiggy <noreply@swiggy.in>',
    subject: 'Your Swiggy order was delivered',
    text: 'Order ID: 1789234455 Item total ₹ 410 Delivery fee ₹ 30 Grand Total ₹ 440.00 Thanks for ordering. Read our refund policy.',
  });
  assert.equal(parsed.bank, null);
  assert.equal(parsed.merchant, 'Swiggy');
  assert.equal(parsed.amount, 440);
  assert.equal(parsed.transactionType, 'debit');
  assert.equal(parsed.reference, '1789234455');
  assert.equal(parsed.status, 'parsed');
});

test('drops a word glued onto a numeric reference', () => {
  const parsed = parsePaymentEmail({ subject: 'UPI txn', text: 'Rs. 350 debited. UPI Ref 670025648944IMPORTANT: never share your OTP' });
  assert.equal(parsed.reference, '670025648944');
});

test('marks emails without an amount for review', () => {
  const parsed = parsePaymentEmail({ from: 'x@bank.com', subject: 'Payment update', text: 'Your payment is being processed.' });
  assert.equal(parsed.amount, null);
  assert.equal(parsed.status, 'pending_review');
  assert.match(parsed.parsingError, /amount/);
});

test('senderDisplayName handles named and bare addresses', () => {
  assert.equal(senderDisplayName('"Amazon.in" <order-update@amazon.in>'), 'Amazon.in');
  assert.equal(senderDisplayName('no-reply@zomato.com'), 'Zomato');
});

test('htmlToText strips markup and decodes rupee entities', () => {
  assert.equal(htmlToText('<style>p{}</style><p>Total&nbsp;<b>&#8377;99</b></p>'), 'Total ₹99');
});

test('extractEmail prefers the richer HTML part and keeps headers', () => {
  const email = extractEmail({
    id: 'm1',
    internalDate: '1764583200000',
    labelIds: ['INBOX', 'CATEGORY_UPDATES'],
    payload: {
      headers: [{ name: 'From', value: 'Bank <a@b.com>' }, { name: 'Subject', value: 'Debit alert' }],
      parts: [
        { mimeType: 'text/plain', body: { data: b64('View in browser') } },
        { mimeType: 'text/html', body: { data: b64('<table><tr><td>Rs. 500 debited from A/c XX1111</td></tr></table>') } },
      ],
    },
  });
  assert.equal(email.subject, 'Debit alert');
  assert.match(email.text, /Rs\. 500 debited/);
  assert.equal(email.date.getTime(), 1764583200000);
  assert.equal(isPaymentEmail(email), true);
});

test('isPaymentEmail skips promotions, OTPs and amount-less mail', () => {
  const base = { from: 'a@b.com', subject: 'Payment received', text: 'Rs. 100 paid', labelIds: ['INBOX'] };
  assert.equal(isPaymentEmail(base), true);
  assert.equal(isPaymentEmail({ ...base, labelIds: ['CATEGORY_PROMOTIONS'] }), false);
  assert.equal(isPaymentEmail({ ...base, subject: 'Your OTP for payment' }), false);
  assert.equal(isPaymentEmail({ ...base, text: 'Thanks for your payment' }), false);
});

test('gmail callback rejects a forged state and push rejects unauthenticated calls', async () => {
  process.env.DASHBOARD_URL = 'http://dash.test';
  const app = await buildApp({ logger: false });

  const cb = await app.inject({ method: 'GET', url: '/api/gmail/callback?code=abc&state=forged.sig' });
  assert.equal(cb.statusCode, 302);
  assert.equal(cb.headers.location, 'http://dash.test/automated-entries?gmail=error&reason=invalid_state');

  const denied = await app.inject({ method: 'GET', url: '/api/gmail/callback?error=access_denied' });
  assert.equal(denied.headers.location, 'http://dash.test/automated-entries?gmail=denied');

  const push = await app.inject({ method: 'POST', url: '/api/gmail/push', payload: { message: { data: b64('{}') } } });
  assert.equal(push.statusCode, 401);

  const status = await app.inject({ method: 'GET', url: '/api/gmail/status' });
  assert.equal(status.statusCode, 401);

  await app.close();
});
