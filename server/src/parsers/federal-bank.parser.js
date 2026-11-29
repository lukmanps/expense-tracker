import {
  classifyTransaction,
  extractPaymentMethod,
  normalizeSmsText,
} from '../services/sms/sms-classifier.service.js';

const MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function pad2(n) {
  return String(n).padStart(2, '0');
}

function isValidCalendarDate(year, month, day, hour = 0, minute = 0, second = 0) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function formatKolkataIso(year, month, day, hour = 0, minute = 0, second = 0) {
  const iso = `${year}-${pad2(month)}-${pad2(day)}T${pad2(hour)}:${pad2(minute)}:${pad2(second)}+05:30`;
  return {
    transactionDate: iso,
    transactionDateObj: new Date(iso),
  };
}

function parseNumericValue(raw) {
  if (!raw) return null;
  const cleaned = raw.replace(/,/g, '');
  const val = Number(cleaned);
  return Number.isFinite(val) ? val : null;
}

function extractTransactionAmount(text) {
  // Strip balance tail so "Bal Rs 88057.28" is never confused with transaction amount
  const beforeBalance = text.split(/\b(?:avl\.?\s*bal(?:ance)?|available\s+bal(?:ance)?|bal(?:ance)?)\b/i)[0];

  const patterns = [
    /\b(?:debited|credited|refunded|reversed|spent|paid|withdrawn|received)(?:\s+(?:with|by|for|of))?\s*(?:inr|rs\.?|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
    /(?:inr|rs\.?|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:has\s+been\s+|was\s+|is\s+)?(?:debited|credited|refunded|reversed|spent|paid|withdrawn|received)\b/i,
    /(?:inr|rs\.?|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
  ];

  for (const regex of patterns) {
    const match = beforeBalance.match(regex);
    if (match) {
      const value = parseNumericValue(match[1]);
      if (value !== null && value > 0) return value;
    }
  }
  return null;
}

function extractBalance(text) {
  const match = text.match(
    /\b(?:avl\.?\s*bal(?:ance)?|available\s+bal(?:ance)?|bal(?:ance)?)\s*(?:is|:)?\s*(?:inr|rs\.?|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i
  );
  if (!match) return null;
  const val = parseNumericValue(match[1]);
  return val !== null && val >= 0 ? val : null;
}

function extractAccountLast4(text) {
  const match = text.match(/\b(?:a\/c|acct|account|card)\s*(?:no\.?\s*)?(?:[xX*]+)?(\d{4})\b/i);
  return match ? match[1] : null;
}

function extractReference(text) {
  const match = text.match(/\b(?:ref(?:\s*no\.?)?|utr|txn\s*(?:id|no\.?)|rrn)\s*[:#\-]?\s*([A-Za-z0-9]{4,32})\b/i);
  if (!match) return null;
  const candidate = match[1];
  // Avoid false capture of words like "Bal" or "Not"
  if (/^(bal|not|rs|inr)$/i.test(candidate)) return null;
  return candidate;
}

function extractRecipient(text) {
  const patterns = [
    /\bvia\s+UPI\s+(?:to|from)\s+(.+?)(?=\s*(?:\.\s*(?:Ref|UTR|Bal|Avl|Not)|Ref\b|UTR\b|Bal\b|Avl\b|Not\s+you|$))/i,
    /\b(?:to|at|towards)\s+([A-Za-z0-9][A-Za-z0-9\s&._@\/-]{1,60}?)(?=\s*(?:\.\s*(?:Ref|UTR|Bal|Avl|Not)|Ref\b|UTR\b|Bal\b|Avl\b|Not\s+you|\bon\s+\d|$))/i,
    /\bfrom\s+(?!a\/c\b|acct\b|account\b)([A-Za-z0-9][A-Za-z0-9\s&._@\/-]{1,60}?)(?=\s*(?:\.\s*(?:Ref|UTR|Bal|Avl|Not)|Ref\b|UTR\b|Bal\b|Avl\b|Not\s+you|\bon\s+\d|$))/i,
  ];

  for (const regex of patterns) {
    const match = text.match(regex);
    if (match) {
      const cleaned = match[1].replace(/[.,;:\s]+$/g, '').replace(/\s+/g, ' ').trim();
      if (cleaned && !/^(your\s+)?a\/c/i.test(cleaned)) {
        return cleaned;
      }
    }
  }
  return null;
}

function extractTransactionDate(text) {
  // Pattern 1: DDMMMYY or DD-MMM-YYYY with optional time (e.g. 22Nov26 21:03 or 22-Nov-2026 21:03:15)
  const alphaDateMatch = text.match(
    /\b(\d{1,2})[\-\s]?([A-Za-z]{3})[\-\s]?(\d{2,4})(?:[\s,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?\b/
  );
  if (alphaDateMatch) {
    const day = Number(alphaDateMatch[1]);
    const month = MONTHS[alphaDateMatch[2].toLowerCase()];
    const rawYear = Number(alphaDateMatch[3]);
    const year = alphaDateMatch[3].length === 2 ? 2000 + rawYear : rawYear;
    const hour = alphaDateMatch[4] !== undefined ? Number(alphaDateMatch[4]) : 0;
    const minute = alphaDateMatch[5] !== undefined ? Number(alphaDateMatch[5]) : 0;
    const second = alphaDateMatch[6] !== undefined ? Number(alphaDateMatch[6]) : 0;

    if (!month || !isValidCalendarDate(year, month, day, hour, minute, second)) {
      return { error: 'Invalid transaction date in SMS', transactionDate: null, transactionDateObj: null };
    }
    return { error: null, ...formatKolkataIso(year, month, day, hour, minute, second) };
  }

  // Pattern 2: DD/MM/YYYY or DD-MM-YYYY with optional time
  const numericDateMatch = text.match(
    /\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})(?:[\s,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?\b/
  );
  if (numericDateMatch) {
    const day = Number(numericDateMatch[1]);
    const month = Number(numericDateMatch[2]);
    const rawYear = Number(numericDateMatch[3]);
    const year = numericDateMatch[3].length === 2 ? 2000 + rawYear : rawYear;
    const hour = numericDateMatch[4] !== undefined ? Number(numericDateMatch[4]) : 0;
    const minute = numericDateMatch[5] !== undefined ? Number(numericDateMatch[5]) : 0;
    const second = numericDateMatch[6] !== undefined ? Number(numericDateMatch[6]) : 0;

    if (!isValidCalendarDate(year, month, day, hour, minute, second)) {
      return { error: 'Invalid transaction date in SMS', transactionDate: null, transactionDateObj: null };
    }
    return { error: null, ...formatKolkataIso(year, month, day, hour, minute, second) };
  }

  // Detect explicitly malformed "on <invalid>" date token
  const brokenOnMatch = text.match(/\bon\s+([^\s.]+)(?:\s+(\d{1,2}:\d{2}))?/i);
  if (brokenOnMatch && /\d/.test(brokenOnMatch[1]) && !/^(upi|imps|neft|rtgs|card|a\/c)/i.test(brokenOnMatch[1])) {
    return { error: 'Invalid transaction date format in SMS', transactionDate: null, transactionDateObj: null };
  }

  return { error: null, transactionDate: null, transactionDateObj: null };
}

export const federalBankParser = {
  name: 'Federal Bank',

  canParse(message, sender = '') {
    const text = normalizeSmsText(message);
    return /federal\s*bank/i.test(text) || /federal|fedbnk|fedral/i.test(String(sender || ''));
  },

  parse(message) {
    const text = normalizeSmsText(message);
    const transactionType = classifyTransaction(text);
    const amount = extractTransactionAmount(text);
    const accountLast4 = extractAccountLast4(text);
    const { error: dateError, transactionDate, transactionDateObj } = extractTransactionDate(text);
    const paymentMethod = extractPaymentMethod(text);
    const recipient = extractRecipient(text);
    const reference = extractReference(text);
    const availableBalance = extractBalance(text);

    if (dateError) {
      return {
        bank: 'Federal Bank',
        amount,
        currency: 'INR',
        transactionType,
        accountLast4,
        transactionDate: null,
        transactionDateObj: null,
        paymentMethod,
        recipient,
        merchant: null,
        reference,
        availableBalance,
        source: 'sms',
        status: 'pending_review',
        parsingError: dateError,
      };
    }

    if (!amount || transactionType === 'unknown') {
      return {
        bank: 'Federal Bank',
        amount,
        currency: 'INR',
        transactionType,
        accountLast4,
        transactionDate,
        transactionDateObj,
        paymentMethod,
        recipient,
        merchant: null,
        reference,
        availableBalance,
        source: 'sms',
        status: 'pending_review',
        parsingError: !amount
          ? 'Could not extract valid transaction amount'
          : 'Could not classify transaction type',
      };
    }

    return {
      bank: 'Federal Bank',
      amount,
      currency: 'INR',
      transactionType,
      accountLast4,
      transactionDate,
      transactionDateObj,
      paymentMethod,
      recipient,
      merchant: null,
      reference,
      availableBalance,
      source: 'sms',
      status: 'parsed',
      parsingError: null,
    };
  },
};
