import crypto from 'node:crypto';
import { normalizeSmsText } from './sms-classifier.service.js';

function slugify(value) {
  return String(value || 'unknown')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'unknown';
}

export function computeMessageFingerprint(message) {
  const normalized = normalizeSmsText(message).toLowerCase();
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

/**
 * Builds a deterministic deduplication key scoped per user.
 * - With reference: bank + accountLast4 + reference
 * - Without reference: bank + accountLast4 + type + amount + transactionDate + message fingerprint
 */
export function computeDedupeKey({
  bank,
  accountLast4,
  reference,
  transactionType,
  amount,
  transactionDate,
  messageFingerprint,
}) {
  const bankKey = slugify(bank);
  const last4Key = accountLast4 || 'none';

  if (reference) {
    return `ref:${bankKey}:${last4Key}:${String(reference).trim().toUpperCase()}`;
  }

  return `fp:${bankKey}:${last4Key}:${transactionType || 'unknown'}:${amount ?? 'na'}:${transactionDate || 'nodate'}:${messageFingerprint.slice(0, 20)}`;
}

export async function findDuplicateSmsEvent(prismaClient, { userId, dedupeKey, bank, accountLast4, reference }) {
  const byKey = await prismaClient.smsEvent.findUnique({
    where: {
      userId_dedupeKey: { userId, dedupeKey },
    },
    select: {
      id: true,
      processingStatus: true,
      transactionType: true,
      amount: true,
      bank: true,
      reference: true,
    },
  });

  if (byKey) return byKey;

  if (reference && bank) {
    return prismaClient.smsEvent.findFirst({
      where: {
        userId,
        bank,
        accountLast4: accountLast4 || null,
        reference,
      },
      select: {
        id: true,
        processingStatus: true,
        transactionType: true,
        amount: true,
        bank: true,
        reference: true,
      },
    });
  }

  return null;
}
