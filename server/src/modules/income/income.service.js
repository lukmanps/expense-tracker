import prisma from '../../db/prisma.js';
import { resolveAccountId } from '../account/account.service.js';

const INCOME_INCLUDE = {
  account: { select: { id: true, name: true, type: true, color: true } },
};

export async function createIncome(userId, data) {
  const accountId = await resolveAccountId(userId, data.accountId);
  return prisma.income.create({
    data: { ...data, accountId, userId },
    include: INCOME_INCLUDE,
  });
}

export async function getIncomes(userId, query) {
  const { page, limit, source, accountId, startDate, endDate, search } = query;
  const where = { userId };

  if (source) where.source = source;
  if (accountId && accountId !== 'all') where.accountId = accountId;
  if (startDate || endDate) {
    where.date = {};
    if (startDate) where.date.gte = new Date(startDate);
    if (endDate) where.date.lte = new Date(endDate);
  }
  if (search) {
    where.OR = [
      { source: { contains: search, mode: 'insensitive' } },
      { notes: { contains: search, mode: 'insensitive' } },
    ];
  }

  const [items, total] = await Promise.all([
    prisma.income.findMany({
      where,
      include: INCOME_INCLUDE,
      orderBy: { date: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.income.count({ where }),
  ]);

  return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
}

export async function getIncomeById(userId, id) {
  const income = await prisma.income.findFirst({
    where: { id, userId },
    include: INCOME_INCLUDE,
  });
  if (!income) {
    const error = new Error('Income not found');
    error.statusCode = 404;
    throw error;
  }
  return income;
}

export async function updateIncome(userId, id, data) {
  await getIncomeById(userId, id);
  const nextData = { ...data };
  if (data.accountId !== undefined) {
    nextData.accountId = await resolveAccountId(userId, data.accountId);
  }
  return prisma.income.update({
    where: { id },
    data: nextData,
    include: INCOME_INCLUDE,
  });
}

export async function deleteIncome(userId, id) {
  await getIncomeById(userId, id);
  return prisma.income.delete({ where: { id } });
}
