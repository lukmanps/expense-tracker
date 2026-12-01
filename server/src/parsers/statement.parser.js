// Parses transaction rows out of text lines extracted from a bank or credit-card statement PDF.
//
// A row is a line that starts with a date and contains at least one money amount with paise
// (e.g. "1,23,456.78"), so stray dated lines are ignored. The amounts are read from the run of
// numbers at the end of the row, because many banks print the withdrawal/deposit columns without
// paise ("500  0  55,435.75") and only the balance with it.
// • Bank statements (most rows end in 2+ numbers): the last number is the running balance, and the
//   change in balance decides withdrawal vs deposit; the column order (withdrawal, deposit) is the fallback.
// • Card statements: one amount per row; "Cr" or payment/refund wording marks credits.

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

const DATE_PATTERNS = [
  // 05/10/2026, 05-10-26, 05.10.2026 (day first, as Indian banks print them)
  { re: /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})\b/, map: (m) => [m[3], m[2], m[1]] },
  // 05 Oct 2026, 05-Oct-26, 5 October, 2026
  { re: /^(\d{1,2})[\s\-]([A-Za-z]{3,9})[\s\-,]+(\d{2,4})\b/, map: (m) => [m[3], MONTHS[m[2].slice(0, 4).toLowerCase()] ?? MONTHS[m[2].slice(0, 3).toLowerCase()], m[1]] },
  // 2026-10-05
  { re: /^(\d{4})-(\d{2})-(\d{2})\b/, map: (m) => [m[1], m[2], m[3]] },
];

const PAISE_RE = /(?<![\w.])(?:\d{1,3}(?:,\d{2,3})+|\d+)\.\d{2}(?![\d])/;
// A money column: Indian or plain grouping, optional paise. Bare 10+ digit runs are references, not money.
const NUMBER_TOKEN = /^(?:₹|rs\.?|inr|c(?=\d))?(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d{1,9}(?:\.\d{1,2})?)$/i;
// A currency sign printed as its own token. Some statements use an icon font where ₹ comes out as "C".
const CURRENCY_TOKEN = /^(?:₹|rs\.?|inr|c)$/i;
// "| 21:19" time column right after the date (HDFC credit-card statements)
const TIME_PREFIX = /^\|?\s*\d{1,2}:\d{2}(?::\d{2})?\b/;
const OPENING_RE = /\b(opening balance|balance (?:b\/f|brought forward))\b/i;

const SKIP_RE = /\b(opening balance|closing balance|balance (?:b\/f|c\/f|brought forward|carried forward)|total|minimum amount due|min\.? amount due|amount due|payment due|statement (?:date|period)|credit limit|available (?:credit|limit|balance)|previous balance|reward points?)\b/i;
const CARD_CREDIT_RE = /\b(payment received|payment - thank|thank you for (?:the )?payment|refund|reversal|reversed|cashback|credit(?:ed)?|bbps payment|autopay)\b/i;
const BANK_CREDIT_HINT = /\b(by transfer|deposit|credit|cr\b|salary|interest|refund|reversal|neft cr|imps cr|upi cr)\b/i;

const NOISE_TOKENS = new Set([
  'upi', 'dr', 'cr', 'neft', 'nft', 'imps', 'rtgs', 'pos', 'ach', 'achcr', 'achdr', 'nach', 'ecom', 'pay', 'payment',
  'transfer', 'txn', 'ref', 'p2a', 'p2m', 'mb', 'mb ftb', 'ftb', 'ib', 'inb', 'bil', 'onl', 'vps', 'ips', 'upiout', 'upiin',
  'upi out', 'upi in', 'chrg', 'tfr',
]);

function parseDate(line) {
  for (const { re, map } of DATE_PATTERNS) {
    const m = line.match(re);
    if (!m) continue;
    let [y, mo, d] = map(m).map(Number);
    if (y < 100) y += 2000;
    if (!mo || mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) continue;
    return { date: { y, m: mo, d }, rest: line.slice(m[0].length) };
  }
  return null;
}

const toNumber = (s) => parseFloat(String(s).replace(/,/g, ''));

/**
 * Splits "UPIOUT/6292/fa-  TFR  S14397765  500  0  55,435.75 Cr" into its description and trailing
 * numbers ([500, 0, 55435.75]) plus a Cr/Dr marker.
 */
function splitTrailingNumbers(rest) {
  const tokens = rest.trim().split(/\s+/).filter(Boolean);
  // Icon-font glyphs at the end of a row come out as single stray characters ("l", "|")
  while (tokens.length && /^[^\d₹]$/.test(tokens[tokens.length - 1]) && !CURRENCY_TOKEN.test(tokens[tokens.length - 1])) tokens.pop();
  let crdr = '';
  if (/^(cr|dr)\.?$/i.test(tokens[tokens.length - 1] || '')) crdr = tokens.pop().slice(0, 2).toLowerCase();
  const numbers = [];
  while (tokens.length && numbers.length < 4) {
    const token = tokens[tokens.length - 1];
    const m = token.match(NUMBER_TOKEN);
    if (m) {
      numbers.unshift(toNumber(m[1]));
      tokens.pop();
    } else if (numbers.length && CURRENCY_TOKEN.test(token)) {
      tokens.pop(); // "C 300.00" / "₹ 300.00"
    } else {
      break;
    }
  }
  // "+ C 7,392.00": a leading plus marks money coming in (card payments, refunds)
  if (numbers.length && tokens[tokens.length - 1] === '+') {
    tokens.pop();
    crdr = 'cr';
  }
  // Federal-style "TFR S14397765" (transaction type + id) is noise at the end of the narration
  const description = tokens.join(' ').replace(/\s+TFR(?:\s+S\d+)?$/i, '').trim();
  return { description, numbers, crdr };
}

/**
 * "UPI/DR/433512345678/SWIGGY/YESB/swiggy@ybl/Pay" → "SWIGGY". Plain descriptions are returned trimmed.
 */
export function cleanDescription(desc) {
  const text = String(desc || '').replace(/\s+/g, ' ').trim();
  if (!/[/|]/.test(text)) return text.slice(0, 120);
  const parts = text.split(/[/|]/).map((p) => p.trim()).filter(Boolean);
  const pick = parts.find((p) => {
    const lower = p.toLowerCase();
    if (NOISE_TOKENS.has(lower)) return false;
    if (/^\d+$/.test(p) || /@/.test(p)) return false;
    if (/^[A-Z]{4}\d*$/.test(p)) return false; // IFSC-style bank codes (YESB, HDFC0001234)
    return (p.match(/[a-z]/gi) || []).length >= 3;
  });
  return (pick || text).slice(0, 120);
}

/**
 * @param {string[]} lines
 * @returns {{ mode: 'bank'|'card'|null, rows: Array<{ date: {y,m,d}, description: string, amount: number,
 *   type: 'debit'|'credit', balance: number|null, reference: string|null, raw: string }> }}
 */
export function parseStatementLines(lines) {
  const candidates = [];
  let openingBalance = null;
  for (const raw of lines) {
    // Some statements prefix rows with a serial number ("12  05/10/2026 ...")
    const line = raw.replace(/^\d{1,4}\s{2,}/, '').trim();
    const dated = parseDate(line);
    if (!dated) {
      if (openingBalance == null && OPENING_RE.test(line)) openingBalance = splitTrailingNumbers(line).numbers.at(-1) ?? null;
      continue;
    }

    // Skip an optional value-date column right after the transaction date
    let rest = dated.rest.trim().replace(TIME_PREFIX, '').trim();
    const second = parseDate(rest);
    if (second) rest = second.rest.trim().replace(TIME_PREFIX, '').trim();
    if (!PAISE_RE.test(rest)) continue;

    const split = splitTrailingNumbers(rest);
    const { numbers, crdr } = split;
    if (OPENING_RE.test(split.description)) {
      openingBalance = numbers.at(-1) ?? openingBalance;
      continue;
    }
    if (!numbers.length || SKIP_RE.test(split.description)) continue;
    // Some rows (fees, interest) print only a date and an amount; keep them rather than lose the money
    const description = split.description || 'No description on statement';
    candidates.push({ date: dated.date, description, numbers, crdr, raw: raw.trim() });
  }

  if (!candidates.length) return { mode: null, rows: [] };

  const multi = candidates.filter((c) => c.numbers.length >= 2).length;
  const mode = multi / candidates.length >= 0.6 ? 'bank' : 'card';
  const rows = [];
  let prevBalance = openingBalance;

  for (const c of candidates) {
    const reference = c.description.match(/\b\d{10,}\b/)?.[0] || null;
    if (mode === 'bank' && c.numbers.length >= 2) {
      const balance = c.numbers[c.numbers.length - 1];
      const columns = c.numbers.slice(0, -1);
      // [withdrawal, deposit] when both columns are printed (one of them 0), else the single amount
      const [withdrawal, deposit] = columns.length >= 2 ? columns.slice(-2) : [null, null];
      const amount = columns.length >= 2 ? (withdrawal || deposit) : columns[0];
      let type = null;
      if (prevBalance != null) {
        const delta = balance - prevBalance;
        if (Math.abs(delta - amount) < 0.011) type = 'credit';
        else if (Math.abs(delta + amount) < 0.011) type = 'debit';
      }
      if (!type && columns.length >= 2) type = withdrawal ? 'debit' : 'credit';
      if (!type) type = c.crdr === 'cr' || BANK_CREDIT_HINT.test(c.description) ? 'credit' : 'debit';
      prevBalance = balance;
      if (amount > 0) rows.push({ date: c.date, description: c.description, amount, type, balance, reference, raw: c.raw });
    } else {
      const amount = c.numbers[c.numbers.length - 1];
      const type = c.crdr === 'cr' || CARD_CREDIT_RE.test(c.description) ? 'credit' : 'debit';
      if (amount > 0) rows.push({ date: c.date, description: c.description, amount, type, balance: null, reference, raw: c.raw });
    }
  }
  return { mode, rows };
}
