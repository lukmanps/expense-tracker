import { selectBankParser } from '../../parsers/index.js';
import { normalizeSmsText } from './sms-classifier.service.js';

/**
 * Parses an incoming bank SMS using the matching bank parser.
 * Never throws on malformed or unrecognized messages.
 * @param {string} message
 * @param {string|null} sender
 */
export function parseBankSms(message, sender = null) {
  const normalized = normalizeSmsText(message);
  if (!normalized) {
    return {
      bank: sender ? String(sender).trim() : null,
      amount: null,
      currency: 'INR',
      transactionType: 'unknown',
      accountLast4: null,
      transactionDate: null,
      transactionDateObj: null,
      paymentMethod: null,
      recipient: null,
      merchant: null,
      reference: null,
      availableBalance: null,
      source: 'sms',
      status: 'pending_review',
      parsingError: 'Empty SMS message',
    };
  }

  const parser = selectBankParser(normalized, sender);
  return parser.parse(normalized, sender);
}
