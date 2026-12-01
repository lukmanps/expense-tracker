import prisma from '../../db/prisma.js';
import { resolveDateRange } from '../stats/stats.service.js';
import { daysInMonth, zonedParts } from '../../utils/timezone.js';

/**
 * Monthly budgets with what has been spent against each in the given month (all accounts).
 */
export async function listBudgets(userId, monthStr) {
  const range = resolveDateRange(/^\d{4}-\d{2}$/.test(monthStr || '') ? monthStr : undefined, undefined, undefined, true);
  const budgets = await prisma.budget.findMany({
    where: { userId },
    include: { category: { select: { id: true, name: true, color: true, icon: true } } },
  });

  const spent = budgets.length
    ? await prisma.expense.groupBy({
        by: ['categoryId'],
        where: { userId, categoryId: { in: budgets.map((b) => b.categoryId) }, date: { gte: range.start, lte: range.end } },
        _sum: { amount: true },
      })
    : [];
  const spentBy = Object.fromEntries(spent.map((r) => [r.categoryId, r._sum.amount || 0]));

  // How far through the month we are, so "on track" can compare spending pace to time elapsed
  const now = zonedParts();
  const dim = daysInMonth(range.year, range.month0);
  const isCurrent = range.year === now.year && range.month0 === now.month - 1;
  const isPast = range.year < now.year || (range.year === now.year && range.month0 < now.month - 1);
  const monthProgress = isCurrent ? now.day / dim : isPast ? 1 : 0;

  const items = budgets
    .map((b) => ({
      id: b.id,
      categoryId: b.categoryId,
      category: b.category,
      amount: b.amount,
      spent: spentBy[b.categoryId] || 0,
    }))
    .sort((a, b) => b.spent / b.amount - a.spent / a.amount);

  return {
    month: range.label,
    monthProgress,
    totalBudget: items.reduce((s, b) => s + b.amount, 0),
    totalSpent: items.reduce((s, b) => s + b.spent, 0),
    items,
  };
}

export async function setBudget(userId, { categoryId, amount }) {
  const category = await prisma.category.findFirst({
    where: { id: categoryId, type: 'expense', OR: [{ isDefault: true }, { userId }] },
    select: { id: true },
  });
  if (!category) throw Object.assign(new Error('Expense category not found'), { statusCode: 404 });

  return prisma.budget.upsert({
    where: { userId_categoryId: { userId, categoryId } },
    create: { userId, categoryId, amount },
    update: { amount },
  });
}

export async function deleteBudget(userId, id) {
  const { count } = await prisma.budget.deleteMany({ where: { id, userId } });
  if (!count) throw Object.assign(new Error('Budget not found'), { statusCode: 404 });
}
