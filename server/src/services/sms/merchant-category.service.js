// Suggests an expense category for imported entries (SMS, Gmail, PDF) and learns from the
// category the user picks when accepting one.
//
// Order of precedence: the user's learned rule for this merchant → a built-in keyword match → none.

const STOP_WORDS = new Set([
  'vpa', 'upi', 'to', 'at', 'the', 'pvt', 'private', 'ltd', 'limited', 'llp', 'inc', 'india', 'in', 'com', 'co',
  'www', 'payment', 'payments', 'technologies', 'technology', 'tech', 'services', 'service', 'online', 'retail',
  'store', 'stores', 'and', 'ref', 'txn', 'pos', 'ecom', 'info', 'mr', 'mrs', 'ms', 'dr', 'cr', 'pay', 'via',
  'neft', 'imps', 'rtgs', 'ach', 'nach', 'debit', 'credit', 'card', 'transfer', 'trf', 'by', 'from', 'for',
]);

/**
 * Normalised key for a merchant / recipient, so "SWIGGY", "swiggy@icici" and "Swiggy Limited" all map to "swiggy".
 * Uses the first two meaningful words, which keeps people with the same first name apart.
 */
export function merchantKeyFrom(...candidates) {
  for (const candidate of candidates) {
    if (!candidate) continue;
    const words = String(candidate)
      .toLowerCase()
      .replace(/@[a-z0-9.\-]+/g, ' ') // drop UPI handle domains (swiggy@icici → swiggy)
      .replace(/[^a-z0-9]+/g, ' ')
      .split(' ')
      .filter((w) => w.length > 1 && !STOP_WORDS.has(w) && !/^\d+$/.test(w));
    const unique = [...new Set(words)];
    if (unique.length) return unique.slice(0, 2).join(' ').slice(0, 60);
  }
  return null;
}

// Built-in hints, matched against default category names (seeded for every install)
const KEYWORD_CATEGORIES = [
  ['Food', /\b(swiggy|zomato|instamart|blinkit|zepto|bigbasket|dunzo|eatsure|domino'?s|mcdonald'?s|kfc|burger king|pizza|starbucks|cafe|coffee|restaurant|bakery|chai|biryani|eat|food|grocer(?:y|ies)|supermarket|dmart|more retail|ratnadeep|nature'?s basket|licious|freshtohome|milk|dairy)\b/i],
  ['Transport', /\b(uber|ola|rapido|namma yatri|metro|fastag|petrol|petro|petroleum|diesel|fuels?|filling station|service station|hpcl|bpcl|iocl|indian ?oil|bharat petroleum|hindustan petroleum|shell|parking|toll|auto ?rickshaw|cab)\b/i],
  ['Travel', /\b(makemytrip|goibibo|cleartrip|irctc|indigo|air ?india|vistara|akasa|spicejet|oyo|airbnb|booking\.?com|redbus|ixigo|yatra|agoda|hotel|resort|airlines?)\b/i],
  ['Shopping', /\b(amazon|flipkart|myntra|ajio|meesho|nykaa|tata ?cliq|decathlon|ikea|croma|reliance (?:digital|trends|smart)|lifestyle|westside|zara|h&m|max fashion|pantaloons|shoppers stop|lenskart|boat|apple store)\b/i],
  ['Bills', /\b(airtel|jio|vodafone|vi prepaid|vi postpaid|bsnl|electricity|kseb|bescom|tneb|msedcl|tata power|adani (?:electricity|gas)|broadband|act fibernet|hathway|gas|water bill|recharge|dth|tata play|dish ?tv|insurance|lic|premium|emi|loan)\b/i],
  ['Entertainment', /\b(netflix|hotstar|prime video|spotify|bookmyshow|pvr|inox|cinepolis|youtube|sony ?liv|zee5|jiocinema|gaana|wynk|steam|playstation|xbox)\b/i],
  ['Health', /\b(apollo|pharmacy|pharmeasy|1mg|tata 1mg|netmeds|medplus|hospital|clinic|diagnostic|labs?|practo|cult\.?fit|gym|dental|medical|chemist)\b/i],
  ['Education', /\b(udemy|coursera|byju'?s|unacademy|vedantu|school|college|university|tuition|academy|fees|exam)\b/i],
  ['Home', /\b(rent|urban ?company|nobroker|housing|furniture|pepperfry|home centre|maintenance|society)\b/i],
];

async function defaultCategoryId(tx, name) {
  const cat = await tx.category.findFirst({
    where: { name, type: 'expense', isDefault: true },
    select: { id: true },
  });
  return cat?.id || null;
}

/**
 * @returns {Promise<{ categoryId: string|null, categorySource: 'learned'|'keyword'|null, merchantKey: string|null }>}
 */
export async function suggestCategory(tx, userId, parsed) {
  const merchantKey = merchantKeyFrom(parsed.merchant, parsed.recipient);
  // Only expenses carry a category; incomes are labelled by source when accepted
  if (parsed.transactionType !== 'debit') return { categoryId: null, categorySource: null, merchantKey };

  if (merchantKey) {
    const rule = await tx.merchantCategoryRule.findUnique({
      where: { userId_merchantKey: { userId, merchantKey } },
      select: { categoryId: true },
    });
    if (rule) return { categoryId: rule.categoryId, categorySource: 'learned', merchantKey };
  }

  const haystack = [parsed.merchant, parsed.recipient, merchantKey].filter(Boolean).join(' ');
  if (haystack) {
    for (const [name, pattern] of KEYWORD_CATEGORIES) {
      if (pattern.test(haystack)) {
        const categoryId = await defaultCategoryId(tx, name);
        if (categoryId) return { categoryId, categorySource: 'keyword', merchantKey };
      }
    }
  }
  return { categoryId: null, categorySource: null, merchantKey };
}

/**
 * Remembers merchant → category after an expense is accepted, then applies it to other pending
 * entries from the same merchant that the user hasn't categorised by hand.
 * @returns {Promise<number>} how many pending entries were re-categorised
 */
export async function learnCategory(tx, userId, merchantKey, categoryId, excludeEventId = null) {
  if (!merchantKey || !categoryId) return 0;

  // "Other" is the fallback when nothing was picked; learning it would overwrite useful rules
  const category = await tx.category.findUnique({ where: { id: categoryId }, select: { name: true, isDefault: true } });
  if (!category || (category.isDefault && category.name === 'Other')) return 0;

  const existing = await tx.merchantCategoryRule.findUnique({
    where: { userId_merchantKey: { userId, merchantKey } },
    select: { categoryId: true },
  });
  await tx.merchantCategoryRule.upsert({
    where: { userId_merchantKey: { userId, merchantKey } },
    create: { userId, merchantKey, categoryId },
    // The latest choice wins; hits count how often the same choice was confirmed
    update: existing?.categoryId === categoryId ? { hits: { increment: 1 } } : { categoryId, hits: 1 },
  });

  const { count } = await tx.smsEvent.updateMany({
    where: {
      userId,
      merchantKey,
      ...(excludeEventId ? { id: { not: excludeEventId } } : {}),
      transactionType: 'debit',
      processingStatus: { in: ['parsed', 'pending_review'] },
      OR: [{ categorySource: null }, { categorySource: { not: 'user' } }],
    },
    data: { categoryId, categorySource: 'learned' },
  });
  return count;
}
