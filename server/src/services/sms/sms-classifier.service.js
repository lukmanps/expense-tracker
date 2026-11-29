const REVERSAL_PATTERN = /\b(reversal|reversed|reverted|chargeback)\b/i;
const REFUND_PATTERN = /\b(refund|refunded|cashback)\b/i;
const TRANSFER_PATTERN = /\b(self\s+transfer|own\s+account\s+transfer|transferred\s+between\s+your\s+accounts|internal\s+transfer)\b/i;
const DEBIT_PATTERN = /\b(debited|spent|paid|withdrawn|purchase|charged|sent|dr\.?)\b/i;
const CREDIT_PATTERN = /\b(credited|received|deposited|cr\.?)\b/i;

const VIA_METHOD_PATTERN = /\bvia\s+(UPI|IMPS|NEFT|RTGS|ATM|POS|NET\s*BANKING|DEBIT\s*CARD|CREDIT\s*CARD|CARD|ACH|ECS)\b/i;
const STANDALONE_METHOD_PATTERN = /\b(UPI|IMPS|NEFT|RTGS|ATM|POS|NETBANKING|DEBIT\s+CARD|CREDIT\s+CARD)\b/i;

export function normalizeSmsText(message) {
  return String(message || '').replace(/\s+/g, ' ').trim();
}

/**
 * Classifies SMS transaction direction without confusing refunds/reversals with ordinary income
 * or internal transfers with ordinary expenses.
 * @param {string} message
 * @returns {'debit'|'credit'|'refund'|'reversal'|'transfer'|'unknown'}
 */
export function classifyTransaction(message) {
  const text = normalizeSmsText(message);
  if (!text) return 'unknown';

  if (REVERSAL_PATTERN.test(text)) return 'reversal';
  if (REFUND_PATTERN.test(text)) return 'refund';
  if (TRANSFER_PATTERN.test(text)) return 'transfer';
  if (DEBIT_PATTERN.test(text)) return 'debit';
  if (CREDIT_PATTERN.test(text)) return 'credit';

  return 'unknown';
}

/**
 * Extracts payment rail/method (kept separate from expense category).
 * @param {string} message
 * @returns {string|null}
 */
export function extractPaymentMethod(message) {
  const text = normalizeSmsText(message);
  if (!text) return null;

  const viaMatch = text.match(VIA_METHOD_PATTERN);
  if (viaMatch) {
    return viaMatch[1].replace(/\s+/g, ' ').toUpperCase();
  }

  const standaloneMatch = text.match(STANDALONE_METHOD_PATTERN);
  if (standaloneMatch) {
    return standaloneMatch[1].replace(/\s+/g, ' ').toUpperCase();
  }

  return null;
}
