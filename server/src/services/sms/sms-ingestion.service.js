import crypto from 'node:crypto';
import prisma from '../../db/prisma.js';
import { resolveAccountId } from '../../modules/account/account.service.js';
import { parseBankSms } from './sms-parser.service.js';
import {
  computeDedupeKey,
  computeMessageFingerprint,
  findDuplicateSmsEvent,
} from './sms-deduplication.service.js';

function getEncryptionKey() {
  const raw = process.env.SMS_ENCRYPTION_KEY;
  if (!raw) return null;
  return crypto.createHash('sha256').update(raw).digest();
}

export function encryptRawSms(message) {
  const key = getEncryptionKey();
  if (!key) return null;

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(message), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

async function resolveAccountForSms(tx, userId, requestedAccountId, accountLast4) {
  if (requestedAccountId) {
    const owned = await tx.account.findFirst({
      where: { id: requestedAccountId, userId },
      select: { id: true },
    });
    if (owned) return owned.id;
    const error = new Error('Account not found');
    error.statusCode = 404;
    throw error;
  }

  if (accountLast4) {
    const matched = await tx.account.findFirst({
      where: { userId, last4: accountLast4 },
      select: { id: true },
    });
    if (matched) return matched.id;
  }

  const defaultAcc = await tx.account.findFirst({
    where: { userId },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    select: { id: true },
  });

  if (defaultAcc) return defaultAcc.id;
  return resolveAccountId(userId);
}

async function resolveExpenseCategoryId(tx, userId, requestedCategoryId) {
  if (requestedCategoryId) {
    const valid = await tx.category.findFirst({
      where: {
        id: requestedCategoryId,
        type: 'expense',
        OR: [{ isDefault: true }, { userId }],
      },
      select: { id: true },
    });
    if (valid) return valid.id;
  }

  let category = await tx.category.findFirst({
    where: { type: 'expense', isDefault: true, name: 'Other' },
    select: { id: true },
  });

  if (!category) {
    category = await tx.category.findFirst({
      where: { type: 'expense', isDefault: true },
      orderBy: { name: 'asc' },
      select: { id: true },
    });
  }

  if (!category) {
    category = await tx.category.create({
      data: {
        id: 'other-default',
        name: 'Other',
        icon: 'more-horizontal',
        color: '#78716C',
        type: 'expense',
        isDefault: true,
      },
      select: { id: true },
    });
  }

  return category.id;
}

async function resolveIncomeSource(tx, userId, requestedCategoryId, requestedSource) {
  if (requestedSource) return requestedSource;
  if (requestedCategoryId) {
    const cat = await tx.category.findFirst({
      where: {
        id: requestedCategoryId,
        type: 'income',
        OR: [{ isDefault: true }, { userId }],
      },
      select: { name: true },
    });
    if (cat) return cat.name;
  }
  return 'Other Income';
}

function buildSmsNotes(parsed) {
  const parts = [];
  if (parsed.paymentMethod) parts.push(parsed.paymentMethod);
  if (parsed.recipient) parts.push(parsed.recipient);
  if (parsed.reference) parts.push(`Ref ${parsed.reference}`);
  if (parts.length === 0 && parsed.bank) parts.push(parsed.bank);
  return parts.join(' • ').slice(0, 500) || null;
}

export const SMS_EVENT_SELECT = {
  id: true,
  deviceId: true,
  sender: true,
  source: true,
  receivedAt: true,
  bank: true,
  accountLast4: true,
  transactionType: true,
  amount: true,
  currency: true,
  paymentMethod: true,
  merchant: true,
  recipient: true,
  reference: true,
  availableBalance: true,
  transactionDate: true,
  processingStatus: true,
  parsingError: true,
  accountId: true,
  categoryId: true,
  notes: true,
  expense: { select: { id: true } },
  income: { select: { id: true } },
  createdAt: true,
  updatedAt: true,
};

// Duplicate detection is off unless SMS_DEDUPE_ENABLED=true
function isDedupeEnabled() {
  return process.env.SMS_DEDUPE_ENABLED === 'true';
}

/**
 * Ingests an SMS message into SmsEvent staging queue.
 * Does NOT create Expense or Income automatically; user must explicitly accept it.
 */
export async function ingestSms({
  prismaClient = prisma,
  userId,
  deviceTokenId = null,
  deviceId = null,
  sender = null,
  source = 'iphone_shortcut',
  receivedAt = null,
  message,
}) {
  const parsed = parseBankSms(message, sender);
  const messageFingerprint = computeMessageFingerprint(message);
  const dedupeEnabled = isDedupeEnabled();
  const computedDedupeKey = computeDedupeKey({
    bank: parsed.bank,
    accountLast4: parsed.accountLast4,
    reference: parsed.reference,
    transactionType: parsed.transactionType,
    amount: parsed.amount,
    transactionDate: parsed.transactionDate,
    messageFingerprint,
  });
  // With dedupe off, a unique suffix keeps the (userId, dedupeKey) unique constraint from rejecting repeats
  const dedupeKey = dedupeEnabled ? computedDedupeKey : `${computedDedupeKey}#${crypto.randomUUID()}`;

  const receivedDate = receivedAt ? new Date(receivedAt) : new Date();
  const safeReceivedDate = Number.isNaN(receivedDate.getTime()) ? new Date() : receivedDate;
  const encryptedRawMessage = encryptRawSms(message);

  try {
    return await prismaClient.$transaction(async (tx) => {
      const existing = dedupeEnabled
        ? await findDuplicateSmsEvent(tx, {
            userId,
            dedupeKey,
            reference: parsed.reference,
          })
        : null;

      if (existing) {
        return {
          outcome: 'duplicate',
          data: { status: 'duplicate' },
        };
      }

      const processingStatus = parsed.status === 'parsed' ? 'parsed' : 'pending_review';
      const suggestedAccountId = await resolveAccountForSms(tx, userId, null, parsed.accountLast4);

      const smsEvent = await tx.smsEvent.create({
        data: {
          userId,
          deviceTokenId,
          deviceId: deviceId || null,
          sender: sender || null,
          source: source || 'iphone_shortcut',
          messageFingerprint,
          dedupeKey,
          encryptedRawMessage,
          receivedAt: safeReceivedDate,
          bank: parsed.bank,
          accountLast4: parsed.accountLast4,
          transactionType: parsed.transactionType,
          amount: parsed.amount,
          currency: parsed.currency || 'INR',
          paymentMethod: parsed.paymentMethod,
          merchant: parsed.merchant,
          recipient: parsed.recipient,
          reference: parsed.reference,
          availableBalance: parsed.availableBalance,
          transactionDate: parsed.transactionDateObj || null,
          processingStatus,
          parsingError: parsed.parsingError || null,
          accountId: suggestedAccountId,
          notes: buildSmsNotes(parsed),
        },
        select: SMS_EVENT_SELECT,
      });

      if (processingStatus === 'pending_review') {
        return {
          outcome: 'pending_review',
          data: { status: 'pending_review', eventId: smsEvent.id },
        };
      }

      return {
        outcome: 'parsed',
        data: {
          status: 'parsed',
          eventId: smsEvent.id,
          transactionType: parsed.transactionType,
          amount: parsed.amount,
          currency: parsed.currency || 'INR',
          bank: parsed.bank,
          reference: parsed.reference,
        },
      };
    });
  } catch (err) {
    if (err.code === 'P2002') {
      return {
        outcome: 'duplicate',
        data: { status: 'duplicate' },
      };
    }
    throw err;
  }
}

export async function listSmsEvents(prismaClient = prisma, userId, query = {}) {
  const { page = 1, limit = 20, status, transactionType, search } = query;
  const where = { userId };

  if (status === 'pending') {
    where.processingStatus = { in: ['parsed', 'pending_review'] };
  } else if (status && status !== 'all') {
    where.processingStatus = status;
  }

  if (transactionType && transactionType !== 'all') {
    where.transactionType = transactionType;
  }

  if (search) {
    where.OR = [
      { bank: { contains: search, mode: 'insensitive' } },
      { recipient: { contains: search, mode: 'insensitive' } },
      { merchant: { contains: search, mode: 'insensitive' } },
      { reference: { contains: search, mode: 'insensitive' } },
      { notes: { contains: search, mode: 'insensitive' } },
      { accountLast4: { contains: search, mode: 'insensitive' } },
    ];
  }

  const [items, total] = await Promise.all([
    prismaClient.smsEvent.findMany({
      where,
      select: SMS_EVENT_SELECT,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prismaClient.smsEvent.count({ where }),
  ]);

  return {
    items,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

export async function updateSmsEvent(prismaClient = prisma, userId, id, data) {
  const existing = await prismaClient.smsEvent.findFirst({
    where: { id, userId },
    select: { id: true, processingStatus: true },
  });

  if (!existing) {
    const error = new Error('Automated SMS entry not found');
    error.statusCode = 404;
    throw error;
  }

  if (existing.processingStatus === 'accepted') {
    const error = new Error('Cannot edit an already accepted entry');
    error.statusCode = 400;
    throw error;
  }

  const nextData = {};
  const scalarFields = [
    'amount',
    'transactionType',
    'bank',
    'accountLast4',
    'paymentMethod',
    'recipient',
    'merchant',
    'reference',
    'accountId',
    'categoryId',
    'notes',
  ];

  for (const field of scalarFields) {
    if (data[field] !== undefined) nextData[field] = data[field];
  }

  if (data.transactionDate !== undefined) {
    nextData.transactionDate = data.transactionDate ? new Date(data.transactionDate) : null;
  }

  // Verify accountId ownership if provided
  if (nextData.accountId) {
    await resolveAccountForSms(prismaClient, userId, nextData.accountId, null);
  }

  return prismaClient.smsEvent.update({
    where: { id },
    data: nextData,
    select: SMS_EVENT_SELECT,
  });
}

export async function deleteSmsEvent(prismaClient = prisma, userId, id) {
  const existing = await prismaClient.smsEvent.findFirst({
    where: { id, userId },
    select: { id: true },
  });

  if (!existing) {
    const error = new Error('Automated SMS entry not found');
    error.statusCode = 404;
    throw error;
  }

  await prismaClient.smsEvent.delete({ where: { id } });
}

export async function acceptSmsEvent(prismaClient = prisma, userId, id, overrides = {}) {
  return prismaClient.$transaction(async (tx) => {
    const existing = await tx.smsEvent.findFirst({
      where: { id, userId },
      include: {
        expense: { select: { id: true } },
        income: { select: { id: true } },
      },
    });

    if (!existing) {
      const error = new Error('Automated SMS entry not found');
      error.statusCode = 404;
      throw error;
    }

    if (existing.processingStatus === 'accepted' || existing.expense || existing.income) {
      const error = new Error('Automated SMS entry has already been accepted');
      error.statusCode = 409;
      throw error;
    }

    const finalType = overrides.transactionType || existing.transactionType;
    const finalAmount = overrides.amount ?? existing.amount;
    const finalLast4 = overrides.accountLast4 !== undefined ? overrides.accountLast4 : existing.accountLast4;
    const finalAccountId = await resolveAccountForSms(
      tx,
      userId,
      overrides.accountId ?? existing.accountId,
      finalLast4
    );
    const finalPaymentMethod =
      overrides.paymentMethod !== undefined ? overrides.paymentMethod : existing.paymentMethod;
    const finalRecipient = overrides.recipient !== undefined ? overrides.recipient : existing.recipient;
    const finalReference = overrides.reference !== undefined ? overrides.reference : existing.reference;
    const finalNotes = overrides.notes !== undefined ? overrides.notes : existing.notes;
    const finalDate = overrides.transactionDate
      ? new Date(overrides.transactionDate)
      : existing.transactionDate || existing.receivedAt || new Date();

    if (!finalAmount || !Number.isFinite(Number(finalAmount)) || Number(finalAmount) <= 0) {
      const error = new Error('A valid positive amount is required to accept this entry');
      error.statusCode = 400;
      throw error;
    }

    if (finalType !== 'debit' && finalType !== 'credit') {
      const error = new Error(
        `Entries of type "${finalType || 'unknown'}" must be changed to debit (expense) or credit (income) before accepting`
      );
      error.statusCode = 400;
      throw error;
    }

    let createdExpense = null;
    let createdIncome = null;
    let resolvedCategoryId = overrides.categoryId ?? existing.categoryId ?? null;

    if (finalType === 'debit') {
      resolvedCategoryId = await resolveExpenseCategoryId(tx, userId, resolvedCategoryId);
      createdExpense = await tx.expense.create({
        data: {
          amount: Number(finalAmount),
          categoryId: resolvedCategoryId,
          accountId: finalAccountId,
          userId,
          date: finalDate,
          notes: finalNotes || buildSmsNotes({ ...existing, recipient: finalRecipient, paymentMethod: finalPaymentMethod, reference: finalReference }),
          source: 'sms',
          paymentMethod: finalPaymentMethod,
          bank: existing.bank,
          accountLast4: finalLast4,
          recipient: finalRecipient,
          merchant: existing.merchant,
          reference: finalReference,
          availableBalance: existing.availableBalance,
          smsEventId: existing.id,
        },
        include: {
          category: true,
          account: { select: { id: true, name: true, type: true, color: true } },
        },
      });
    } else {
      const incomeSource = await resolveIncomeSource(tx, userId, resolvedCategoryId, overrides.source);
      createdIncome = await tx.income.create({
        data: {
          amount: Number(finalAmount),
          source: incomeSource,
          accountId: finalAccountId,
          userId,
          date: finalDate,
          notes: finalNotes || buildSmsNotes({ ...existing, recipient: finalRecipient, paymentMethod: finalPaymentMethod, reference: finalReference }),
          sourceChannel: 'sms',
          paymentMethod: finalPaymentMethod,
          bank: existing.bank,
          accountLast4: finalLast4,
          reference: finalReference,
          availableBalance: existing.availableBalance,
          smsEventId: existing.id,
        },
        include: {
          account: { select: { id: true, name: true, type: true, color: true } },
        },
      });
    }

    const updatedEvent = await tx.smsEvent.update({
      where: { id: existing.id },
      data: {
        amount: Number(finalAmount),
        transactionType: finalType,
        accountId: finalAccountId,
        categoryId: resolvedCategoryId,
        paymentMethod: finalPaymentMethod,
        recipient: finalRecipient,
        reference: finalReference,
        notes: finalNotes,
        transactionDate: finalDate,
        processingStatus: 'accepted',
        parsingError: null,
      },
      select: SMS_EVENT_SELECT,
    });

    return {
      smsEvent: updatedEvent,
      expense: createdExpense,
      income: createdIncome,
    };
  });
}
