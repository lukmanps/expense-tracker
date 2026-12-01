import {
  classifyTransaction,
  extractPaymentMethod,
  normalizeSmsText,
} from '../services/sms/sms-classifier.service.js';

// HDFC Bank alert formats handled here (all on one line once normalised):
//   HDFC Bank:Rs. 15000.00 debited from a/c *6762 on 02/11/26 to a/c **3454 (UPI Ref No. 630689681289). Not you? ...
//   HDFC Bank:Rs. 250.00 debited from a/c *6762 on 02/11/26 to VPA swiggy@icici SWIGGY (UPI Ref No. 630689681290). ...
//   Sent Rs.500.00 From HDFC Bank A/C *6762 To SWIGGY On 02/11/26 Ref 630689681289 Not You? ...
//   Rs.500.00 credited to HDFC Bank A/c XX6762 on 02-11-26 from VPA abc@okaxis (UPI 630689681289)
//   Update! INR 5,000.00 deposited in HDFC Bank A/c XX6762 on 01-DEC-26 for NEFT Cr-ACME. Avl bal INR 12,345.00
//   Spent Rs.350 On HDFC Bank Card 1833 At SWIGGY On 2026-11-30:12:50:00 Not You? ...
//   Received! INR 32,140.00 in HDFC Bank A/c xx6762 On 03-10-26 For IMPS -SQING SOLUTIONS PRIVATE LIMIT- F62761582224 Avl bal INR 32,215.62

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const AMOUNT = '([0-9][0-9,]*(?:\\.[0-9]{1,2})?)';
const STOP = '(?=\\s*(?:\\(|\\bon\\s+\\d|\\bref\\b|\\bupi\\b|\\bavl\\b|\\bbal\\b|\\bnot you\\b|\\.\\s|\\.$|$))';

const pad2 = (n) => String(n).padStart(2, '0');
const toNumber = (raw) => {
  const n = Number(String(raw || '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};

function extractAmount(text) {
  // Ignore the balance tail so "Avl bal INR 12,345" is never read as the transaction amount
  const head = text.split(/\b(?:avl\.?\s*bal(?:ance)?|available\s+bal(?:ance)?|bal(?:ance)?\s*:)/i)[0];
  const m = head.match(new RegExp(`(?:rs\\.?|inr|₹)\\s*${AMOUNT}`, 'i'));
  const value = m ? toNumber(m[1]) : null;
  return value && value > 0 ? value : null;
}

function extractBalance(text) {
  const m = text.match(new RegExp(`\\b(?:avl\\.?\\s*bal(?:ance)?|available\\s+bal(?:ance)?|bal(?:ance)?)\\s*(?:is|:)?\\s*(?:rs\\.?|inr|₹)\\s*${AMOUNT}`, 'i'));
  return m ? toNumber(m[1]) : null;
}

/**
 * Every "a/c *6762" / "Card 1833" mention with the word before it, so the user's own account can be told
 * apart from the other side of a transfer ("debited from a/c *6762 ... to a/c **3454").
 */
function accountMentions(text) {
  const re = /\b(from|to|in|on)?\s*(?:your\s+)?(?:hdfc\s+bank\s+)?(?:a\/c|acct|account|card)\s*(?:no\.?)?\s*[xX*]*\s*(\d{4})\b/gi;
  return [...text.matchAll(re)].map((m) => ({ preposition: (m[1] || '').toLowerCase(), last4: m[2] }));
}

function pickAccounts(text, transactionType) {
  const mentions = accountMentions(text);
  if (!mentions.length) return { accountLast4: null, counterpartyLast4: null };
  // Money leaves "from" your account on a debit and arrives "to"/"in" it on a credit
  const ownWords = transactionType === 'credit' ? ['to', 'in'] : ['from', 'on'];
  const own = mentions.find((m) => ownWords.includes(m.preposition)) || mentions[0];
  const other = mentions.find((m) => m !== own && m.last4 !== own.last4);
  return { accountLast4: own.last4, counterpartyLast4: other?.last4 || null };
}

function extractDate(text) {
  // 2026-11-30:12:50:00 (card alerts)
  let m = text.match(/\b(\d{4})-(\d{2})-(\d{2})(?:[:\s](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return build(+m[1], +m[2], +m[3], m[4], m[5], m[6]);
  // 02/11/26, 02-11-2026, optionally followed by a time
  m = text.match(/\b(\d{1,2})[/\-](\d{1,2})[/\-](\d{2,4})(?:[\s,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return build(year(m[3]), +m[2], +m[1], m[4], m[5], m[6]);
  // 01-DEC-26, 01 Dec 2026
  m = text.match(/\b(\d{1,2})[\-\s]([A-Za-z]{3})[\-\s](\d{2,4})(?:[\s,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m && MONTHS[m[2].toLowerCase()]) return build(year(m[3]), MONTHS[m[2].toLowerCase()], +m[1], m[4], m[5], m[6]);
  return { transactionDate: null, transactionDateObj: null };

  function year(raw) {
    return raw.length === 2 ? 2000 + Number(raw) : Number(raw);
  }
  function build(y, mo, d, h = 0, mi = 0, s = 0) {
    const [hh, mm, ss] = [Number(h || 0), Number(mi || 0), Number(s || 0)];
    const check = new Date(Date.UTC(y, mo - 1, d));
    if (mo < 1 || mo > 12 || check.getUTCDate() !== d || hh > 23 || mm > 59 || ss > 59) {
      return { transactionDate: null, transactionDateObj: null };
    }
    const iso = `${y}-${pad2(mo)}-${pad2(d)}T${pad2(hh)}:${pad2(mm)}:${pad2(ss)}+05:30`;
    return { transactionDate: iso, transactionDateObj: new Date(iso) };
  }
}

/**
 * "For IMPS -SQING SOLUTIONS PRIVATE LIMIT- F62761582224": payment rail, then the other party
 * between dashes, then an unlabelled reference.
 */
function extractRailDetail(text) {
  const m = text.match(/\bfor\s+(imps|neft|rtgs|upi)\s*-\s*(.+?)\s*-\s*([A-Z0-9]{6,})\b/i);
  return m ? { party: cleanName(m[2]), reference: m[3].toUpperCase() } : null;
}

function extractReference(text) {
  const m = text.match(/\b(?:upi\s*ref(?:erence)?\s*(?:no\.?)?|ref(?:erence)?\s*(?:no\.?)?|upi|utr|txn\s*(?:id|no\.?))\s*[:#.\-]?\s*(\d{6,})/i);
  return m ? m[1] : null;
}

function cleanName(raw) {
  const name = String(raw || '').replace(/\s+/g, ' ').replace(/[.,;:\s]+$/, '').trim();
  return name && !/^(?:your\s+)?(?:a\/c|acct|account)\b/i.test(name) ? name.slice(0, 120) : null;
}

/**
 * Who the money went to (debits) or came from (credits): a VPA + name, a merchant, or a person.
 * Transfers to another account number are left to `counterpartyLast4` instead.
 */
function extractParty(text, transactionType) {
  // The fraud-helpline tail ("Not you? Call ... to report") must never be read as a recipient
  const body = text.split(/\bnot\s+you\b/i)[0];
  const patterns = transactionType === 'credit'
    ? [new RegExp(`\\bfrom\\s+(?:vpa\\s+)?(.+?)${STOP}`, 'i'), new RegExp(`\\bfor\\s+(.+?)${STOP}`, 'i')]
    : [new RegExp(`\\bat\\s+(.+?)${STOP}`, 'i'), new RegExp(`\\bto\\s+(?:vpa\\s+)?(.+?)${STOP}`, 'i')];
  for (const re of patterns) {
    // Only the first "to"/"from" names the other party; a transfer to "a/c **3454" has no name
    const m = body.match(re);
    if (m && /^(?:your\s+)?(?:hdfc\s+bank\s+)?(?:a\/c|acct|account)\b/i.test(m[1])) return null;
    if (m) {
      // "swiggy@icici SWIGGY" → keep the readable name after the VPA when there is one
      const party = m[1].replace(/^\S+@\S+\s+(?=\S)/, '');
      const cleaned = cleanName(party);
      if (cleaned) return cleaned;
    }
  }
  return null;
}

export const hdfcBankParser = {
  name: 'HDFC Bank',

  canParse(message, sender = '') {
    return /hdfc\s*bank/i.test(normalizeSmsText(message)) || /hdfc/i.test(String(sender || ''));
  },

  parse(message) {
    const text = normalizeSmsText(message);
    const transactionType = classifyTransaction(text);
    const amount = extractAmount(text);
    const { accountLast4, counterpartyLast4 } = pickAccounts(text, transactionType);
    const { transactionDate, transactionDateObj } = extractDate(text);
    const isCard = /\bcard\s*(?:no\.?)?\s*[xX*]*\d{4}/i.test(text) && !/\ba\/c\b/i.test(text);
    const paymentMethod = extractPaymentMethod(text) || (isCard ? 'CARD' : null);
    const rail = extractRailDetail(text);
    const party = rail?.party || extractParty(text, transactionType);

    const confident = amount && (transactionType === 'debit' || transactionType === 'credit' || transactionType === 'refund');
    return {
      bank: 'HDFC Bank',
      amount,
      currency: 'INR',
      transactionType,
      accountLast4,
      counterpartyLast4,
      transactionDate,
      transactionDateObj,
      paymentMethod,
      recipient: party,
      merchant: isCard ? party : null,
      reference: extractReference(text) || rail?.reference || null,
      availableBalance: extractBalance(text),
      source: 'sms',
      status: confident ? 'parsed' : 'pending_review',
      parsingError: confident
        ? null
        : !amount
          ? 'Could not extract valid transaction amount'
          : 'Could not classify transaction type',
    };
  },
};
