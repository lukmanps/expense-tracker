import crypto from 'node:crypto';
import { normalizeSmsText } from './sms-classifier.service.js';

function slugify(value) {
  return String(value || 'unknown')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'unknown';
}

function normalizeReference(reference) {
  return String(reference).trim().toUpperCase();
}

export function computeMessageFingerprint(message) {
  const normalized = normalizeSmsText(message).toLowerCase();
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

/**
 * Builds a deterministic deduplication key scoped per user.
 * - With reference: the reference number alone (treated as unique per transaction)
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
  if (reference) {
    return `ref:${normalizeReference(reference)}`;
  }

  const bankKey = slugify(bank);
  const last4Key = accountLast4 || 'none';

  return `fp:${bankKey}:${last4Key}:${transactionType || 'unknown'}:${amount ?? 'na'}:${transactionDate || 'nodate'}:${messageFingerprint.slice(0, 20)}`;
}

export async function findDuplicateSmsEvent(prismaClient, { userId, dedupeKey, reference }) {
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

  // Also matches entries stored under the older bank/account-scoped key format
  if (reference) {
    return prismaClient.smsEvent.findFirst({
      where: {
        userId,
        reference: { equals: normalizeReference(reference), mode: 'insensitive' },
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
