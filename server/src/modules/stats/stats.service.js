import prisma from '../../db/prisma.js';
import {
  dayKey,
  daysInMonth,
  endOfDay,
  endOfMonth,
  MONTHS_SHORT,
  monthKey,
  monthLabel,
  parseRangeBound,
  startOfDay,
  startOfMonth,
  WEEKDAYS_SHORT,
  zonedParts,
} from '../../utils/timezone.js';

function normalizeAccountId(accountId) {
  return accountId && accountId !== 'all' ? accountId : undefined;
}

function currentMonthRange(now = zonedParts()) {
  const month0 = now.month - 1;
  return {
    start: startOfMonth(now.year, month0),
    end: endOfMonth(now.year, month0),
    label: monthLabel(now.year, month0),
    kind: 'month',
    year: now.year,
    month0,
  };
}

/**
 * Resolves a period selector into an instant range in the app timezone.
 * `kind` is 'month' (one calendar month), 'range' (multi-month or custom) or 'all'.
 * "Last N months" means the current month plus the N-1 before it.
 */
export function resolveDateRange(monthStr, startDate, endDate, defaultToCurrentMonth = true) {
  if (startDate && endDate) {
    const start = parseRangeBound(startDate, false);
    const end = parseRangeBound(endDate, true);
    if (start && end) return { start, end, label: 'Custom Range', kind: 'range' };
  }
  const now = zonedParts();
  const lastMonths = (n, label) => ({
    start: startOfMonth(now.year, now.month - n),
    end: endOfMonth(now.year, now.month - 1),
    label,
    kind: 'range',
  });
  if (monthStr === '3months') return lastMonths(3, 'Last 3 Months');
  if (monthStr === '6months') return lastMonths(6, 'Last 6 Months');
  if (monthStr === 'all') return { start: null, end: null, label: 'All Time', kind: 'all' };
  if (monthStr === 'this_month') return { ...currentMonthRange(now), label: 'This Month' };
  if (monthStr === 'last_month') {
    const s = new Date(Date.UTC(now.year, now.month - 2, 1));
    return { ...monthRange(s.getUTCFullYear(), s.getUTCMonth()), label: 'Last Month' };
  }
  if (monthStr && /^\d{4}-\d{2}$/.test(monthStr)) {
    const [y, m] = monthStr.split('-').map(Number);
    return monthRange(y, m - 1);
  }
  if (!defaultToCurrentMonth) return { start: null, end: null, label: 'All Time', kind: 'all' };
  return currentMonthRange(now);
}

function monthRange(year, month0) {
  return { start: startOfMonth(year, month0), end: endOfMonth(year, month0), label: monthLabel(year, month0), kind: 'month', year, month0 };
}

function toDateWhere(range) {
  if (!range.start && !range.end) return {};
  const date = {};
  if (range.start) date.gte = range.start;
  if (range.end) date.lte = range.end;
  return { date };
}

export async function getDashboardSummary(userId, month, startDate, endDate, accountId) {
  const accId = normalizeAccountId(accountId);
  const accWhere = accId ? { accountId: accId } : {};
  const range = resolveDateRange(month, startDate, endDate, true);
  const dateFilter = toDateWhere(range);

  const [
    accountAgg,
    allIncome,
    allExpense,
    monthIncome,
    monthExpense,
    pendingToReceive,
    pendingToPay,
    allTransfersIn,
    allTransfersOut,
    monthTransfersIn,
    monthTransfersOut,
  ] = await Promise.all([
    prisma.account.aggregate({
      where: { userId, ...(accId ? { id: accId } : {}) },
      _sum: { initialBalance: true },
    }),
    prisma.income.aggregate({
      where: { userId, ...accWhere },
      _sum: { amount: true },
    }),
    prisma.expense.aggregate({
      where: { userId, ...accWhere },
      _sum: { amount: true },
    }),
    prisma.income.aggregate({
      where: { userId, ...accWhere, ...dateFilter },
      _sum: { amount: true },
    }),
    prisma.expense.aggregate({
      where: { userId, ...accWhere, ...dateFilter },
      _sum: { amount: true },
    }),
    prisma.transaction.aggregate({
      where: { userId, ...accWhere, type: 'to_receive', status: 'pending' },
      _sum: { amount: true },
    }),
    prisma.transaction.aggregate({
      where: { userId, ...accWhere, type: 'to_pay', status: 'pending' },
      _sum: { amount: true },
    }),
    accId
      ? prisma.transfer.aggregate({ where: { userId, toAccountId: accId }, _sum: { amount: true } })
      : Promise.resolve({ _sum: { amount: 0 } }),
    accId
      ? prisma.transfer.aggregate({ where: { userId, fromAccountId: accId }, _sum: { amount: true } })
      : Promise.resolve({ _sum: { amount: 0 } }),
    accId
      ? prisma.transfer.aggregate({ where: { userId, toAccountId: accId, ...dateFilter }, _sum: { amount: true } })
      : Promise.resolve({ _sum: { amount: 0 } }),
    accId
      ? prisma.transfer.aggregate({ where: { userId, fromAccountId: accId, ...dateFilter }, _sum: { amount: true } })
      : Promise.resolve({ _sum: { amount: 0 } }),
  ]);

  const initialBalance = accountAgg._sum.initialBalance || 0;
  const totalAllIncome = allIncome._sum.amount || 0;
  const totalAllExpense = allExpense._sum.amount || 0;
  const transfersIn = allTransfersIn._sum.amount || 0;
  const transfersOut = allTransfersOut._sum.amount || 0;
  const mTransfersIn = monthTransfersIn._sum.amount || 0;
  const mTransfersOut = monthTransfersOut._sum.amount || 0;
  // For a single account, money moved in counts as its income and money moved out as its expense.
  // Transfer sums are 0 for the combined view, where they would cancel out anyway.
  const mIncome = (monthIncome._sum.amount || 0) + mTransfersIn;
  const mExpense = (monthExpense._sum.amount || 0) + mTransfersOut;
  const totalIncome = totalAllIncome + transfersIn;
  const totalExpense = totalAllExpense + transfersOut;

  return {
    initialBalance,
    totalIncome,
    totalExpense,
    transfersIn,
    transfersOut,
    balance: initialBalance + totalIncome - totalExpense,
    monthIncome: mIncome,
    monthExpense: mExpense,
    monthTransfersIn: mTransfersIn,
    monthTransfersOut: mTransfersOut,
    monthBalance: mIncome - mExpense,
    pendingToReceive: pendingToReceive._sum.amount || 0,
    pendingToPay: pendingToPay._sum.amount || 0,
    month: range.label,
  };
}

/**
 * Sums expenses per app-timezone day with a single query.
 */
async function expenseTotalsByDay(userId, accWhere, start, end) {
  const rows = await prisma.expense.findMany({
    where: { userId, ...accWhere, date: { gte: start, lte: end } },
    select: { date: true, amount: true },
  });
  const totals = {};
  for (const r of rows) {
    const key = dayKey(r.date);
    totals[key] = (totals[key] || 0) + r.amount;
  }
  return totals;
}

async function dailySeries(userId, accountId, fromDaysAgo, toDaysAgo) {
  const accId = normalizeAccountId(accountId);
  const accWhere = accId ? { accountId: accId } : {};
  const today = zonedParts();
  const first = new Date(Date.UTC(today.year, today.month - 1, today.day - fromDaysAgo));
  const last = new Date(Date.UTC(today.year, today.month - 1, today.day - toDaysAgo));
  const totals = await expenseTotalsByDay(
    userId,
    accWhere,
    startOfDay(first.getUTCFullYear(), first.getUTCMonth(), first.getUTCDate()),
    endOfDay(last.getUTCFullYear(), last.getUTCMonth(), last.getUTCDate())
  );

  const days = [];
  for (let i = fromDaysAgo; i >= toDaysAgo; i--) {
    const d = new Date(Date.UTC(today.year, today.month - 1, today.day - i));
    const key = d.toISOString().slice(0, 10);
    days.push({ date: key, day: WEEKDAYS_SHORT[d.getUTCDay()], amount: totals[key] || 0 });
  }
  return days;
}

export async function getWeeklySpending(userId, accountId) {
  return dailySeries(userId, accountId, 6, 0);
}

export async function getLastWeeklySpending(userId, accountId) {
  return dailySeries(userId, accountId, 13, 7);
}

export async function getMonthlySummary(userId, numMonths = 6, accountId) {
  const accId = normalizeAccountId(accountId);
  const accWhere = accId ? { accountId: accId } : {};
  const now = zonedParts();
  const count = Math.min(Math.max(parseInt(numMonths) || 6, 1), 12);
  const start = startOfMonth(now.year, now.month - count);
  const end = endOfMonth(now.year, now.month - 1);
  const where = { userId, ...accWhere, date: { gte: start, lte: end } };

  const transferWhere = (side) => ({ userId, [side]: accId, date: { gte: start, lte: end } });
  const [incomes, expenses, transfersIn, transfersOut] = await Promise.all([
    prisma.income.findMany({ where, select: { date: true, amount: true } }),
    prisma.expense.findMany({ where, select: { date: true, amount: true } }),
    // Transfers only count toward a single account's income/expense (see getDashboardSummary)
    accId ? prisma.transfer.findMany({ where: transferWhere('toAccountId'), select: { date: true, amount: true } }) : [],
    accId ? prisma.transfer.findMany({ where: transferWhere('fromAccountId'), select: { date: true, amount: true } }) : [],
  ]);
  const bucket = (rows) => rows.reduce((acc, r) => {
    const key = monthKey(r.date);
    acc[key] = (acc[key] || 0) + r.amount;
    return acc;
  }, {});
  const incomeBy = bucket([...incomes, ...transfersIn]);
  const expenseBy = bucket([...expenses, ...transfersOut]);

  const months = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.year, now.month - 1 - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    months.push({
      month: MONTHS_SHORT[d.getUTCMonth()],
      year: d.getUTCFullYear(),
      key,
      income: incomeBy[key] || 0,
      expense: expenseBy[key] || 0,
    });
  }
  return months;
}

/**
 * Spending per expense category for each of the last `numMonths` months (current month included),
 * so a single category can be charted month by month. Categories are ordered by total spent.
 */
export async function getCategoryMonthly(userId, numMonths = 12, accountId) {
  const accId = normalizeAccountId(accountId);
  const accWhere = accId ? { accountId: accId } : {};
  const now = zonedParts();
  const count = Math.min(Math.max(parseInt(numMonths) || 12, 1), 24);
  const start = startOfMonth(now.year, now.month - count);
  const end = endOfMonth(now.year, now.month - 1);

  const expenses = await prisma.expense.findMany({
    where: { userId, ...accWhere, date: { gte: start, lte: end } },
    select: { date: true, amount: true, categoryId: true },
  });

  const months = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.year, now.month - 1 - i, 1));
    months.push({
      key: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`,
      month: MONTHS_SHORT[d.getUTCMonth()],
      year: d.getUTCFullYear(),
    });
  }
  const monthIndex = Object.fromEntries(months.map((m, i) => [m.key, i]));

  const byCategory = {};
  for (const e of expenses) {
    const idx = monthIndex[monthKey(e.date)];
    if (idx === undefined) continue;
    const values = (byCategory[e.categoryId] ||= Array(count).fill(0));
    values[idx] += e.amount;
  }

  const categories = await prisma.category.findMany({
    where: { id: { in: Object.keys(byCategory) } },
    select: { id: true, name: true, icon: true, color: true },
  });

  return {
    months,
    categories: categories
      .map((c) => {
        const values = byCategory[c.id];
        return { categoryId: c.id, name: c.name, icon: c.icon, color: c.color, values, total: values.reduce((a, v) => a + v, 0) };
      })
      .sort((a, b) => b.total - a.total),
  };
}

async function weeksOfMonth(userId, accountId, year, month0) {
  const accId = normalizeAccountId(accountId);
  const accWhere = accId ? { accountId: accId } : {};
  const dim = daysInMonth(year, month0);
  const where = { userId, ...accWhere, date: { gte: startOfMonth(year, month0), lte: endOfMonth(year, month0) } };
  const [incomes, expenses] = await Promise.all([
    prisma.income.findMany({ where, select: { date: true, amount: true } }),
    prisma.expense.findMany({ where, select: { date: true, amount: true } }),
  ]);

  const weeks = [
    { label: 'Week 1', start: 1, end: 7 },
    { label: 'Week 2', start: 8, end: 14 },
    { label: 'Week 3', start: 15, end: 21 },
    { label: 'Week 4', start: 22, end: dim },
  ];
  const sumWeek = (rows, w) => rows
    .filter((r) => { const d = zonedParts(r.date).day; return d >= w.start && d <= w.end; })
    .reduce((s, r) => s + r.amount, 0);

  return weeks.map((w) => ({ month: w.label, income: sumWeek(incomes, w), expense: sumWeek(expenses, w) }));
}

export async function getMonthWeekly(userId, monthStr, accountId) {
  if (monthStr === '3months') return getMonthlySummary(userId, 3, accountId);
  if (monthStr === '6months') return getMonthlySummary(userId, 6, accountId);
  if (monthStr === 'all') return getMonthlySummary(userId, 12, accountId);

  if (monthStr && /^\d{4}-\d{2}$/.test(monthStr)) {
    const [y, m] = monthStr.split('-').map(Number);
    return weeksOfMonth(userId, accountId, y, m - 1);
  }
  const now = zonedParts();
  return weeksOfMonth(userId, accountId, now.year, now.month - 1);
}

export async function getLastMonthWeekly(userId, accountId) {
  const now = zonedParts();
  const prev = new Date(Date.UTC(now.year, now.month - 2, 1));
  return weeksOfMonth(userId, accountId, prev.getUTCFullYear(), prev.getUTCMonth());
}

export async function getCategoryBreakdown(userId, monthStr, startDate, endDate, accountId) {
  const accId = normalizeAccountId(accountId);
  const accWhere = accId ? { accountId: accId } : {};
  const dateFilter = toDateWhere(resolveDateRange(monthStr, startDate, endDate, true));

  const expenses = await prisma.expense.groupBy({
    by: ['categoryId'],
    where: { userId, ...accWhere, ...dateFilter },
    _sum: { amount: true },
  });

  const categories = await prisma.category.findMany({
    where: { id: { in: expenses.map((e) => e.categoryId) } },
  });

  const categoryMap = Object.fromEntries(categories.map((c) => [c.id, c]));

  return expenses
    .map((e) => ({
      categoryId: e.categoryId,
      name: categoryMap[e.categoryId]?.name || 'Unknown',
      icon: categoryMap[e.categoryId]?.icon || 'circle',
      color: categoryMap[e.categoryId]?.color || '#78716C',
      amount: e._sum.amount || 0,
    }))
    .sort((a, b) => b.amount - a.amount);
}

export async function getRecentActivity(userId, limit = 10, month, startDate, endDate, type, accountId) {
  const accId = normalizeAccountId(accountId);
  const accWhere = accId ? { accountId: accId } : {};
  const dateFilter = toDateWhere(resolveDateRange(month, startDate, endDate, false));

  const fetchExpenses = !type || type === 'all' || type === 'expense';
  const fetchIncomes = !type || type === 'all' || type === 'income';
  const fetchTransfers = !type || type === 'all' || type === 'transfer';

  const transferWhere = {
    userId,
    ...dateFilter,
    ...(accId ? { OR: [{ fromAccountId: accId }, { toAccountId: accId }] } : {}),
  };

  const [recentExpenses, recentIncomes, recentTransfers, incomeCategories] = await Promise.all([
    fetchExpenses
      ? prisma.expense.findMany({
          where: { userId, ...accWhere, ...dateFilter },
          include: {
            category: true,
            account: { select: { id: true, name: true, color: true } },
          },
          orderBy: { date: 'desc' },
          take: limit,
        })
      : Promise.resolve([]),
    fetchIncomes
      ? prisma.income.findMany({
          where: { userId, ...accWhere, ...dateFilter },
          include: {
            account: { select: { id: true, name: true, color: true } },
          },
          orderBy: { date: 'desc' },
          take: limit,
        })
      : Promise.resolve([]),
    fetchTransfers
      ? prisma.transfer.findMany({
          where: transferWhere,
          include: {
            fromAccount: { select: { id: true, name: true, color: true } },
            toAccount: { select: { id: true, name: true, color: true } },
          },
          orderBy: { date: 'desc' },
          take: limit,
        })
      : Promise.resolve([]),
    fetchIncomes
      ? prisma.category.findMany({
          where: { type: 'income', OR: [{ isDefault: true }, { userId }] },
        })
      : Promise.resolve([]),
  ]);

  const incomeCatByName = Object.fromEntries(
    incomeCategories.map((c) => [c.name.toLowerCase(), c])
  );

  const activities = [
    ...recentExpenses.map((e) => ({
      id: e.id,
      type: 'expense',
      amount: -e.amount,
      title: e.category.name,
      icon: e.category.icon,
      color: e.category.color,
      notes: e.notes,
      accountId: e.accountId,
      accountName: e.account?.name,
      accountColor: e.account?.color,
      date: e.date,
    })),
    ...recentIncomes.map((i) => {
      const cat = incomeCatByName[i.source?.toLowerCase()];
      return {
        id: i.id,
        type: 'income',
        amount: i.amount,
        title: i.source,
        icon: cat?.icon || 'banknote',
        color: cat?.color || '#22C55E',
        notes: i.notes,
        accountId: i.accountId,
        accountName: i.account?.name,
        accountColor: i.account?.color,
        date: i.date,
      };
    }),
    ...recentTransfers.map((t) => {
      const isIncoming = accId && t.toAccountId === accId;
      const isOutgoing = accId && t.fromAccountId === accId;
      return {
        id: t.id,
        type: 'transfer',
        amount: isIncoming ? t.amount : isOutgoing ? -t.amount : t.amount,
        direction: isIncoming ? 'in' : isOutgoing ? 'out' : 'internal',
        title: `${t.fromAccount.name} → ${t.toAccount.name}`,
        icon: 'repeat',
        color: '#6366F1',
        notes: t.notes,
        fromAccountId: t.fromAccountId,
        toAccountId: t.toAccountId,
        accountName: `${t.fromAccount.name} → ${t.toAccount.name}`,
        date: t.date,
      };
    }),
  ].sort((a, b) => new Date(b.date) - new Date(a.date));

  return activities.slice(0, limit);
}

export async function exportCSV(userId, accountId) {
  const accId = normalizeAccountId(accountId);
  const accWhere = accId ? { accountId: accId } : {};

  const [expenses, incomes, transfers] = await Promise.all([
    prisma.expense.findMany({
      where: { userId, ...accWhere },
      include: { category: true, account: true },
      orderBy: { date: 'desc' },
    }),
    prisma.income.findMany({
      where: { userId, ...accWhere },
      include: { account: true },
      orderBy: { date: 'desc' },
    }),
    prisma.transfer.findMany({
      where: {
        userId,
        ...(accId ? { OR: [{ fromAccountId: accId }, { toAccountId: accId }] } : {}),
      },
      include: { fromAccount: true, toAccount: true },
      orderBy: { date: 'desc' },
    }),
  ]);

  let csv = 'Type,Amount,Account,Category/Source,Date,Notes\n';

  for (const e of expenses) {
    csv += `Expense,${e.amount},"${e.account?.name || ''}","${e.category.name}",${e.date.toISOString().split('T')[0]},"${e.notes || ''}"\n`;
  }
  for (const i of incomes) {
    csv += `Income,${i.amount},"${i.account?.name || ''}","${i.source}",${i.date.toISOString().split('T')[0]},"${i.notes || ''}"\n`;
  }
  for (const t of transfers) {
    csv += `Transfer,${t.amount},"${t.fromAccount.name} -> ${t.toAccount.name}","Transfer",${t.date.toISOString().split('T')[0]},"${t.notes || ''}"\n`;
  }

  return csv;
}

export async function getTopExpenses(userId, limit = 5, monthStr, startDate, endDate, accountId) {
  const accId = normalizeAccountId(accountId);
  const accWhere = accId ? { accountId: accId } : {};
  const dateFilter = toDateWhere(resolveDateRange(monthStr, startDate, endDate, true));

  const expenses = await prisma.expense.findMany({
    where: { userId, ...accWhere, ...dateFilter },
    include: { category: true, account: { select: { id: true, name: true, color: true } } },
    orderBy: { amount: 'desc' },
    take: limit,
  });

  return expenses.map((e) => ({
    id: e.id,
    amount: e.amount,
    name: e.notes || e.category.name,
    categoryName: e.category.name,
    accountName: e.account?.name,
    icon: e.category.icon,
    color: e.category.color,
    date: e.date,
  }));
}
