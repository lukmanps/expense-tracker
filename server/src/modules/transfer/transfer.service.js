import prisma from '../../db/prisma.js';

const ACCOUNT_INCLUDE = {
  fromAccount: { select: { id: true, name: true, type: true, color: true } },
  toAccount: { select: { id: true, name: true, type: true, color: true } },
};

async function verifyTransferAccounts(userId, fromAccountId, toAccountId) {
  if (fromAccountId === toAccountId) {
    const error = new Error('Source and destination accounts must be different');
    error.statusCode = 400;
    throw error;
  }

  const accounts = await prisma.account.findMany({
    where: { id: { in: [fromAccountId, toAccountId] }, userId },
    select: { id: true },
  });

  if (accounts.length !== 2) {
    const error = new Error('One or both accounts were not found');
    error.statusCode = 404;
    throw error;
  }
}

export async function createTransfer(userId, data) {
  await verifyTransferAccounts(userId, data.fromAccountId, data.toAccountId);
  return prisma.transfer.create({
    data: { ...data, userId },
    include: ACCOUNT_INCLUDE,
  });
}

export async function getTransfers(userId, query = {}) {
  const { page = 1, limit = 20, accountId, startDate, endDate, month, search } = query;
  const andClauses = [{ userId }];

  if (accountId && accountId !== 'all') {
    andClauses.push({
      OR: [{ fromAccountId: accountId }, { toAccountId: accountId }],
    });
  }

  if (month && month !== 'all') {
    if (month === '3months') {
      const now = new Date();
      andClauses.push({ date: { gte: new Date(now.getFullYear(), now.getMonth() - 3, 1) } });
    } else if (month === '6months') {
      const now = new Date();
      andClauses.push({ date: { gte: new Date(now.getFullYear(), now.getMonth() - 6, 1) } });
    } else {
      const [y, m] = month.split('-').map(Number);
      if (y && m) {
        andClauses.push({
          date: { gte: new Date(y, m - 1, 1), lte: new Date(y, m, 0, 23, 59, 59) },
        });
      }
    }
  } else if (startDate || endDate) {
    const dateRange = {};
    if (startDate) dateRange.gte = new Date(startDate);
    if (endDate) dateRange.lte = new Date(endDate);
    andClauses.push({ date: dateRange });
  }

  if (search) {
    andClauses.push({
      OR: [
        { notes: { contains: search, mode: 'insensitive' } },
        { fromAccount: { name: { contains: search, mode: 'insensitive' } } },
        { toAccount: { name: { contains: search, mode: 'insensitive' } } },
      ],
    });
  }

  const where = { AND: andClauses };

  const [items, total] = await Promise.all([
    prisma.transfer.findMany({
      where,
      include: ACCOUNT_INCLUDE,
      orderBy: { date: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.transfer.count({ where }),
  ]);

  return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
}

export async function getTransferById(userId, id) {
  const transfer = await prisma.transfer.findFirst({
    where: { id, userId },
    include: ACCOUNT_INCLUDE,
  });
  if (!transfer) {
    const error = new Error('Transfer not found');
    error.statusCode = 404;
    throw error;
  }
  return transfer;
}

export async function updateTransfer(userId, id, data) {
  const existing = await getTransferById(userId, id);
  const nextFrom = data.fromAccountId || existing.fromAccountId;
  const nextTo = data.toAccountId || existing.toAccountId;
  await verifyTransferAccounts(userId, nextFrom, nextTo);

  return prisma.transfer.update({
    where: { id },
    data,
    include: ACCOUNT_INCLUDE,
  });
}

export async function deleteTransfer(userId, id) {
  await getTransferById(userId, id);
  return prisma.transfer.delete({ where: { id } });
}
