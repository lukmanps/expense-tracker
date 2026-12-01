// Helpers for turning a Gmail API message (format=full) into plain text and deciding
// whether it is a payment email worth importing.

const SKIP_LABELS = new Set(['SPAM', 'TRASH', 'DRAFT', 'SENT', 'CHAT', 'CATEGORY_PROMOTIONS', 'CATEGORY_SOCIAL']);

const AMOUNT_HINT = /(?:₹|\brs\.?|\binr)\s*[\d,]+/i;
const PAYMENT_HINT =
  /\b(debited|credited|payment|paid|spent|transaction|txn|purchase|order|receipt|invoice|refund(?:ed)?|charged|withdrawn|transferred|received|upi|imps|neft|bill)\b/i;
const NOISE_HINT = /\b(otp|one[\s-]?time\s+password|verification\s+code|login\s+alert|password\s+reset)\b/i;

// Gmail search used for the first import and as a fallback when history is unavailable
export const PAYMENT_SEARCH_QUERY =
  '-category:promotions -category:social -in:chats -in:sent ' +
  '(debited OR credited OR payment OR paid OR spent OR transaction OR receipt OR invoice OR order OR refund OR statement OR UPI OR "Rs." OR INR OR ₹ OR filename:pdf)';

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
const DOCUMENT_HINT = /\b(statement|invoice|receipt|bill|tax invoice|order|payment)\b/i;
export const STATEMENT_HINT = /\bstatement\b/i;

// Emails with PDF statements/invoices, re-checked on every sync (see sweepDocumentEmails)
export const DOCUMENT_SEARCH_QUERY =
  'has:attachment filename:pdf -in:sent -in:chats -category:promotions -category:social ' +
  '(statement OR estatement OR invoice OR receipt OR bill)';

function decodeBase64Url(data) {
  if (!data) return '';
  return Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}

const ENTITIES = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', ndash: '-', mdash: '-', bull: '•', rupee: '₹' };

export function htmlToText(html) {
  return String(html || '')
    .replace(/<(head|style|script)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6]|table)>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m)
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

function collectParts(part, out) {
  if (!part) return;
  const isPdf = part.mimeType === 'application/pdf' || /\.pdf$/i.test(part.filename || '');
  if (isPdf && part.body?.attachmentId) {
    out.attachments.push({ attachmentId: part.body.attachmentId, filename: part.filename || 'attachment.pdf', size: part.body.size || 0 });
    return;
  }
  if (part.mimeType === 'text/plain' && part.body?.data) out.plain.push(decodeBase64Url(part.body.data));
  else if (part.mimeType === 'text/html' && part.body?.data) out.html.push(decodeBase64Url(part.body.data));
  (part.parts || []).forEach((p) => collectParts(p, out));
}

/**
 * Extracts the fields needed for parsing from a Gmail API message resource.
 */
export function extractEmail(message) {
  const headers = Object.fromEntries(
    (message.payload?.headers || []).map((h) => [h.name.toLowerCase(), h.value])
  );
  const parts = { plain: [], html: [], attachments: [] };
  collectParts(message.payload, parts);

  // Many banks send an HTML-only or a useless "view in browser" plain part, so prefer HTML when it is richer
  const plain = parts.plain.join('\n').trim();
  const html = htmlToText(parts.html.join('\n'));
  const text = (html.length > plain.length * 1.2 ? html : plain || html || message.snippet || '').slice(0, 8000);

  const internal = Number(message.internalDate);
  return {
    id: message.id,
    threadId: message.threadId,
    labelIds: message.labelIds || [],
    from: headers.from || '',
    subject: headers.subject || '',
    date: Number.isFinite(internal) ? new Date(internal) : null,
    text,
    attachments: parts.attachments.filter((a) => a.size <= MAX_ATTACHMENT_BYTES).slice(0, 3),
  };
}

export function hasSkippedLabel(email) {
  return email.labelIds.some((l) => SKIP_LABELS.has(l));
}

/**
 * A PDF-bearing email worth opening even if its body has no amount ("Your statement is attached").
 */
export function isPaymentDocumentEmail(email) {
  if (hasSkippedLabel(email) || !email.attachments?.length) return false;
  return DOCUMENT_HINT.test(`${email.subject} ${email.attachments.map((a) => a.filename).join(' ')}`);
}

/**
 * Cheap pre-filter so newsletters and OTP mails never reach the review queue.
 */
export function isPaymentEmail(email) {
  if (hasSkippedLabel(email)) return false;
  const sample = `${email.subject}\n${email.text.slice(0, 3000)}`;
  if (NOISE_HINT.test(email.subject)) return false;
  return AMOUNT_HINT.test(sample) && PAYMENT_HINT.test(sample);
}
