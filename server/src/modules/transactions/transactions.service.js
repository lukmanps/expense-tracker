import prisma from '../../db/prisma.js';
import { resolveAccountId } from '../account/account.service.js';

const TRANSACTION_INCLUDE = {
  category: true,
  account: { select: { id: true, name: true, type: true, color: true } },
};

export async function createTransaction(userId, data) {
  const accountId = await resolveAccountId(userId, data.accountId);
  return prisma.transaction.create({
    data: { ...data, accountId, userId },
    include: TRANSACTION_INCLUDE,
  });
}

export async function getTransactions(userId, query) {
  const { page, limit, type, status, accountId, search, startDate, endDate } = query;
  const where = { userId };

  if (type) where.type = type;
  if (status) where.status = status;
  if (accountId && accountId !== 'all') where.accountId = accountId;
  if (startDate || endDate) {
    where.dueDate = {};
    if (startDate) where.dueDate.gte = new Date(startDate);
    if (endDate) where.dueDate.lte = new Date(endDate);
  }
  if (search) {
    where.name = { contains: search, mode: 'insensitive' };
  }

  const [items, total] = await Promise.all([
    prisma.transaction.findMany({
      where,
      include: TRANSACTION_INCLUDE,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.transaction.count({ where }),
  ]);

  return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
}

export async function getTransactionById(userId, id) {
  const transaction = await prisma.transaction.findFirst({
    where: { id, userId },
    include: TRANSACTION_INCLUDE,
  });
  if (!transaction) {
    const error = new Error('Transaction not found');
    error.statusCode = 404;
    throw error;
  }
  return transaction;
}

export async function updateTransaction(userId, id, data) {
  const tx = await getTransactionById(userId, id);
  if (tx.status === 'completed') {
    const error = new Error('Cannot edit a completed bill');
    error.statusCode = 400;
    throw error;
  }
  const nextData = { ...data };
  if (data.accountId !== undefined) {
    nextData.accountId = data.accountId ? await resolveAccountId(userId, data.accountId) : null;
  }
  return prisma.transaction.update({
    where: { id },
    data: nextData,
    include: TRANSACTION_INCLUDE,
  });
}

export async function toggleStatus(userId, id) {
  const tx = await getTransactionById(userId, id);
  const newStatus = tx.status === 'pending' ? 'completed' : 'pending';
  return prisma.transaction.update({
    where: { id },
    data: { status: newStatus },
    include: TRANSACTION_INCLUDE,
  });
}

/**
 * Complete a bill: mark as completed AND create the corresponding income/expense entry
 * inside the bill's account (or the specified account override / default account).
 */
export async function completeBill(userId, id, accountIdOverride) {
  const tx = await getTransactionById(userId, id);

  if (tx.status === 'completed') {
    const error = new Error('Bill is already completed');
    error.statusCode = 400;
    throw error;
  }

  const targetAccountId = await resolveAccountId(userId, accountIdOverride || tx.accountId);

  const result = await prisma.$transaction(async (prismaClient) => {
    const updatedTx = await prismaClient.transaction.update({
      where: { id },
      data: { status: 'completed', accountId: targetAccountId },
      include: TRANSACTION_INCLUDE,
    });

    if (tx.type === 'to_pay') {
      let catId = tx.categoryId;
      if (!catId) {
        const fallback = await prismaClient.category.findFirst({
          where: {
            OR: [
              { name: 'Bills', isDefault: true },
              { name: 'Other', type: 'expense', isDefault: true },
            ],
          },
          orderBy: { name: 'asc' },
        });
        catId = fallback?.id;
      }

      await prismaClient.expense.create({
        data: {
          amount: tx.amount,
          categoryId: catId,
          date: new Date(),
          notes: `Bill paid: ${tx.name}`,
          accountId: targetAccountId,
          userId,
        },
      });
    } else {
      const source = tx.category?.name || 'Other Income';
      await prismaClient.income.create({
        data: {
          amount: tx.amount,
          source,
          date: new Date(),
          notes: `Bill received: ${tx.name}`,
          accountId: targetAccountId,
          userId,
        },
      });
    }

    return updatedTx;
  });

  return result;
}

export async function deleteTransaction(userId, id) {
  await getTransactionById(userId, id);
  return prisma.transaction.delete({ where: { id } });
}
