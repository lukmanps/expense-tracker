import {
  classifyTransaction,
  extractPaymentMethod,
  normalizeSmsText,
} from '../services/sms/sms-classifier.service.js';

const KNOWN_BANKS = [
  { pattern: /hdfc\s*bank/i, name: 'HDFC Bank' },
  { pattern: /icici\s*bank/i, name: 'ICICI Bank' },
  { pattern: /state\s*bank|sbi\b/i, name: 'SBI' },
  { pattern: /axis\s*bank/i, name: 'Axis Bank' },
  { pattern: /kotak/i, name: 'Kotak Bank' },
];

function detectBankName(text, sender) {
  for (const b of KNOWN_BANKS) {
    if (b.pattern.test(text) || b.pattern.test(sender || '')) return b.name;
  }
  return sender ? String(sender).trim() : null;
}

/**
 * Fallback parser for unsupported or unrecognized bank SMS messages.
 * Marks unrecognized messages as pending_review rather than failing ingestion.
 */
export const genericBankParser = {
  name: 'Generic Bank',

  canParse() {
    return true;
  },

  parse(message, sender = null) {
    const text = normalizeSmsText(message);
    const bank = detectBankName(text, sender);
    const transactionType = classifyTransaction(text);
    const paymentMethod = extractPaymentMethod(text);

    return {
      bank,
      amount: null,
      currency: 'INR',
      transactionType,
      accountLast4: null,
      transactionDate: null,
      transactionDateObj: null,
      paymentMethod,
      recipient: null,
      merchant: null,
      reference: null,
      availableBalance: null,
      source: 'sms',
      status: 'pending_review',
      parsingError: bank
        ? `Unsupported bank format for ${bank}`
        : 'Unrecognized SMS transaction format',
    };
  },
};
