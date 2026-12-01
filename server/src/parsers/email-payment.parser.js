import {
  classifyTransaction,
  extractPaymentMethod,
  normalizeSmsText,
} from '../services/sms/sms-classifier.service.js';

const CUR = '(?:₹|\\brs\\.?|\\binr)';
const NUM = '([\\d,]+(?:\\.\\d{1,2})?)';

// Ordered by confidence: an amount tied to a transaction verb beats a bare "Total"
const AMOUNT_PATTERNS = [
  new RegExp(`\\b(?:debited|credited|paid|spent|charged|withdrawn|received|refunded|transferred|sent)\\b[^₹\\n]{0,40}?${CUR}\\s*${NUM}`, 'i'),
  new RegExp(`${CUR}\\s*${NUM}[^.\\n]{0,40}?\\b(?:has been |is |was )?(?:debited|credited|paid|spent|charged|withdrawn|received|refunded|transferred)\\b`, 'i'),
  new RegExp(`\\b(?:grand\\s+total|order\\s+total|bill\\s+total|total\\s+amount|amount\\s+paid|total\\s+paid|amount\\s+debited|amount\\s+credited|transaction\\s+amount|net\\s+amount|amount\\s+payable)\\b\\s*(?:\\([^)]*\\))?\\s*[:\\-]?\\s*${CUR}\\s*${NUM}`, 'i'),
  // A bare "Total", but not the "Item total" / "Sub total" lines that precede the real total on receipts
  new RegExp(`(?<!item\\s|sub\\s|sub-|sub)\\btotal\\b\\s*(?:\\([^)]*\\))?\\s*[:\\-]?\\s*${CUR}\\s*${NUM}`, 'i'),
  new RegExp(`${CUR}\\s*${NUM}`, 'i'),
];

const LAST4_PATTERNS = [
  /\b(?:a\/c|acct|account|card)\s*(?:no\.?|number)?\s*(?:ending\s*(?:with|in)?)?\s*[:\-]?\s*[xX*•.\s]*(\d{4})\b/i,
  /\b(?:ending|ends)\s*(?:with|in)?\s*[xX*•]*\s*(\d{4})\b/i,
  /\b[xX*•]{2,}(\d{4})\b/,
];

// Label (e.g. "UPI Ref No", "transaction reference number is", "Order ID:") followed by a value containing a digit
const REFERENCE_PATTERN =
  /\b(?:upi\s*ref(?:erence)?|ref(?:erence)?|transaction\s*(?:id|ref(?:erence)?)|txn\s*(?:id|no\.?|ref)|utr|order)(?:\s*(?:no\.?|number|id|#))?(?:\s+is)?\s*[:#.\-]?\s*((?=[A-Z0-9\-]*\d)[A-Z0-9][A-Z0-9\-]{5,})/i;

const MERCHANT_PATTERN =
  /\b(?:at|to|towards)\s+([A-Za-z0-9][A-Za-z0-9&.'\- ]{1,40}?)(?=\s+(?:on|via|using|for|ref|upi|with|from|is|has|was|dated)\b|[.,;:(]|$)/i;

// Footer phrases that would otherwise make an ordinary receipt look like a refund
const BOILERPLATE_PATTERN = /\b(?:refund|return|cancellation|cashback)\s+(?:polic(?:y|ies)|terms|offers?)\b/gi;

const RECEIPT_PATTERN = /\b(order|receipt|invoice|payment\s+(?:successful|received|confirmation)|bill\s+paid|booking\s+confirmed|purchase)\b/i;

const KNOWN_BANKS = [
  { pattern: /federal\s*bank|fedbank/i, name: 'Federal Bank' },
  { pattern: /hdfc\s*bank|hdfcbank/i, name: 'HDFC Bank' },
  { pattern: /icici\s*bank|icicibank/i, name: 'ICICI Bank' },
  { pattern: /state\s*bank\s*of\s*india|\bsbi\b|onlinesbi/i, name: 'SBI' },
  { pattern: /axis\s*bank|axisbank/i, name: 'Axis Bank' },
  { pattern: /kotak/i, name: 'Kotak Bank' },
  { pattern: /idfc\s*first/i, name: 'IDFC First Bank' },
  { pattern: /indusind/i, name: 'IndusInd Bank' },
  { pattern: /yes\s*bank/i, name: 'Yes Bank' },
  { pattern: /\bidbi\b/i, name: 'IDBI Bank' },
  { pattern: /punjab\s*national|\bpnb\b/i, name: 'PNB' },
  { pattern: /canara\s*bank/i, name: 'Canara Bank' },
  { pattern: /bank\s*of\s*baroda|\bbob\b/i, name: 'Bank of Baroda' },
  { pattern: /union\s*bank/i, name: 'Union Bank' },
  { pattern: /\bau\s*small\s*finance|aubank/i, name: 'AU Bank' },
  { pattern: /\brbl\s*bank/i, name: 'RBL Bank' },
];

function toAmount(raw) {
  const n = parseFloat(String(raw).replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function firstMatch(text, patterns) {
  for (const p of patterns) {
    const m = text.match(p);
    if (m) return m[1];
  }
  return null;
}

export function findAccountLast4(text) {
  return firstMatch(normalizeSmsText(text), LAST4_PATTERNS);
}

/**
 * "Swiggy <noreply@swiggy.in>" -> "Swiggy"; bare addresses fall back to the domain name.
 */
export function senderDisplayName(from) {
  const raw = String(from || '').trim();
  if (!raw) return null;
  const named = raw.match(/^"?([^"<]+?)"?\s*<[^>]+>$/);
  if (named) return named[1].trim();
  const domain = raw.match(/@([a-z0-9-]+)\./i);
  return domain ? domain[1].charAt(0).toUpperCase() + domain[1].slice(1) : raw;
}

// Short names people use for their accounts ("HDFC Salary Account", "Federal savings")
const BANK_SHORT_NAMES = [
  [/\bfederal\b|\bfedbank\b/i, 'Federal Bank'], [/\bhdfc\b/i, 'HDFC Bank'], [/\bicici\b/i, 'ICICI Bank'],
  [/\bsbi\b|state bank/i, 'SBI'], [/\baxis\b/i, 'Axis Bank'], [/\bkotak\b/i, 'Kotak Bank'], [/\bidfc\b/i, 'IDFC First Bank'],
  [/\bindusind\b/i, 'IndusInd Bank'], [/\byes\s*bank\b/i, 'Yes Bank'], [/\bidbi\b/i, 'IDBI Bank'], [/\bpnb\b/i, 'PNB'],
  [/\bcanara\b/i, 'Canara Bank'], [/\bbaroda\b|\bbob\b/i, 'Bank of Baroda'], [/\bunion\s*bank\b/i, 'Union Bank'],
  [/\bau\s*(?:small|bank)\b/i, 'AU Bank'], [/\brbl\b/i, 'RBL Bank'],
];

/** Bank behind a user's own account name; looser than detectBank, which scans message text. */
export function bankOfAccountName(name) {
  return detectBank(name) || BANK_SHORT_NAMES.find(([re]) => re.test(name || ''))?.[1] || null;
}

/** Last digits of a masked card number like "6529XXXXXXXXXX33" or "4321 XXXX XXXX 1833". */
export function maskedCardSuffix(text) {
  return String(text || '').match(/(?<!\d)\d{4}[\sX*x]{6,}?(\d{2,4})(?!\d)/)?.[1] || null;
}

export function detectBank(...texts) {
  for (const b of KNOWN_BANKS) {
    if (texts.some((t) => b.pattern.test(t || ''))) return b.name;
  }
  return null;
}

/**
 * Parses a payment email (bank alert or merchant receipt) into the same shape as the SMS parsers.
 * Never throws; anything without a confident amount + direction is marked pending_review.
 * @param {{ subject?: string, from?: string, text: string, date?: Date|null }} email
 */
export function parsePaymentEmail({ subject = '', from = '', text = '', date = null }) {
  const body = normalizeSmsText(text);
  const subjectText = normalizeSmsText(subject);
  // Footers often mention "refund policy" etc., so direction is judged from the subject + opening lines only
  const head = `${subjectText}. ${body.slice(0, 600)}`;
  const full = `${subjectText}. ${body}`;

  const bank = detectBank(from, subjectText, body.slice(0, 1000));
  const merchantFromSender = bank ? null : senderDisplayName(from);

  const directionText = head.replace(BOILERPLATE_PATTERN, ' ');
  let transactionType = classifyTransaction(directionText);
  if (transactionType === 'unknown' && RECEIPT_PATTERN.test(directionText)) transactionType = 'debit';

  const amount = toAmount(firstMatch(head, AMOUNT_PATTERNS) ?? firstMatch(full, AMOUNT_PATTERNS));
  const accountLast4 = firstMatch(full, LAST4_PATTERNS);
  const rawReference = full.match(REFERENCE_PATTERN)?.[1]?.toUpperCase() || null;
  // HTML emails sometimes glue the next word onto the number ("670025648944IMPORTANT"); keep just the digits
  const reference = rawReference?.match(/^(\d{6,})[A-Z]{3,}$/)?.[1] || rawReference;
  const merchantMatch = head.match(MERCHANT_PATTERN)?.[1]?.trim() || null;
  const merchant = merchantMatch || merchantFromSender;

  const transactionDateObj = date instanceof Date && !Number.isNaN(date.getTime()) ? date : null;
  const confident = amount != null && ['debit', 'credit', 'refund'].includes(transactionType);

  return {
    bank,
    amount,
    currency: 'INR',
    transactionType,
    accountLast4,
    transactionDate: transactionDateObj ? transactionDateObj.toISOString() : null,
    transactionDateObj,
    paymentMethod: extractPaymentMethod(head),
    recipient: transactionType === 'debit' ? merchantMatch : null,
    merchant,
    reference,
    availableBalance: null,
    source: 'email',
    status: confident ? 'parsed' : 'pending_review',
    parsingError: confident
      ? null
      : amount == null
        ? 'Could not find the amount in this email'
        : 'Could not tell whether this email is a debit or credit',
  };
}
