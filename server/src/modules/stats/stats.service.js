import prisma from '../../db/prisma.js';

function normalizeAccountId(accountId) {
  return accountId && accountId !== 'all' ? accountId : undefined;
}

function resolveDateRange(monthStr, startDate, endDate, defaultToCurrentMonth = true) {
  if (startDate && endDate) {
    return {
      start: new Date(startDate),
      end: new Date(endDate),
      label: 'Custom Range',
    };
  }
  if (monthStr === '3months') {
    const now = new Date();
    return {
      start: new Date(now.getFullYear(), now.getMonth() - 3, 1),
      end: new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59),
      label: 'Last 3 Months',
    };
  }
  if (monthStr === '6months') {
    const now = new Date();
    return {
      start: new Date(now.getFullYear(), now.getMonth() - 6, 1),
      end: new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59),
      label: 'Last 6 Months',
    };
  }
  if (monthStr === 'all') {
    return {
      start: null,
      end: null,
      label: 'All Time',
    };
  }
  if (monthStr === 'this_month') {
    const now = new Date();
    return {
      start: new Date(now.getFullYear(), now.getMonth(), 1),
      end: new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59),
      label: 'This Month',
    };
  }
  if (monthStr === 'last_month') {
    const now = new Date();
    return {
      start: new Date(now.getFullYear(), now.getMonth() - 1, 1),
      end: new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59),
      label: 'Last Month',
    };
  }
  if (monthStr) {
    const [y, m] = monthStr.split('-').map(Number);
    const start = new Date(y, m - 1, 1);
    return {
      start,
      end: new Date(y, m, 0, 23, 59, 59),
      label: start.toLocaleString('default', { month: 'long', year: 'numeric' }),
    };
  }
  if (!defaultToCurrentMonth) {
    return { start: null, end: null, label: 'All Time' };
  }
  const now = new Date();
  return {
    start: new Date(now.getFullYear(), now.getMonth(), 1),
    end: new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59),
    label: now.toLocaleString('default', { month: 'long', year: 'numeric' }),
  };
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
  const mIncome = monthIncome._sum.amount || 0;
  const mExpense = monthExpense._sum.amount || 0;

  return {
    initialBalance,
    totalIncome: totalAllIncome,
    totalExpense: totalAllExpense,
    transfersIn,
    transfersOut,
    balance: initialBalance + totalAllIncome - totalAllExpense + transfersIn - transfersOut,
    monthIncome: mIncome,
    monthExpense: mExpense,
    monthTransfersIn: monthTransfersIn._sum.amount || 0,
    monthTransfersOut: monthTransfersOut._sum.amount || 0,
    monthBalance: mIncome - mExpense,
    pendingToReceive: pendingToReceive._sum.amount || 0,
    pendingToPay: pendingToPay._sum.amount || 0,
    month: range.label,
  };
}

export async function getWeeklySpending(userId, accountId) {
  const accId = normalizeAccountId(accountId);
  const accWhere = accId ? { accountId: accId } : {};
  const now = new Date();
  const days = [];

  for (let i = 6; i >= 0; i--) {
    const date = new Date(now);
    date.setDate(date.getDate() - i);
    const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const dayEnd = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59);

    const result = await prisma.expense.aggregate({
      where: { userId, ...accWhere, date: { gte: dayStart, lte: dayEnd } },
      _sum: { amount: true },
    });

    days.push({
      date: dayStart.toISOString().split('T')[0],
      day: dayStart.toLocaleDateString('en', { weekday: 'short' }),
      amount: result._sum.amount || 0,
    });
  }

  return days;
}

export async function getLastWeeklySpending(userId, accountId) {
  const accId = normalizeAccountId(accountId);
  const accWhere = accId ? { accountId: accId } : {};
  const now = new Date();
  const days = [];

  for (let i = 13; i >= 7; i--) {
    const date = new Date(now);
    date.setDate(date.getDate() - i);
    const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const dayEnd = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59);

    const result = await prisma.expense.aggregate({
      where: { userId, ...accWhere, date: { gte: dayStart, lte: dayEnd } },
      _sum: { amount: true },
    });

    days.push({
      date: dayStart.toISOString().split('T')[0],
      day: dayStart.toLocaleDateString('en', { weekday: 'short' }),
      amount: result._sum.amount || 0,
    });
  }

  return days;
}

export async function getMonthlySummary(userId, numMonths = 6, accountId) {
  const accId = normalizeAccountId(accountId);
  const accWhere = accId ? { accountId: accId } : {};
  const now = new Date();
  const count = Math.min(Math.max(parseInt(numMonths) || 6, 1), 12);
  const queries = [];

  for (let i = count - 1; i >= 0; i--) {
    const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const endDate = new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59);
    queries.push(
      Promise.all([
        prisma.income.aggregate({ where: { userId, ...accWhere, date: { gte: date, lte: endDate } }, _sum: { amount: true } }),
        prisma.expense.aggregate({ where: { userId, ...accWhere, date: { gte: date, lte: endDate } }, _sum: { amount: true } }),
      ]).then(([income, expense]) => ({
        month: date.toLocaleDateString('en', { month: 'short' }),
        year: date.getFullYear(),
        income: income._sum.amount || 0,
        expense: expense._sum.amount || 0,
      }))
    );
  }

  return Promise.all(queries);
}

export async function getMonthWeekly(userId, monthStr, accountId) {
  if (monthStr === '3months') return getMonthlySummary(userId, 3, accountId);
  if (monthStr === '6months') return getMonthlySummary(userId, 6, accountId);
  if (monthStr === 'all') return getMonthlySummary(userId, 12, accountId);

  const accId = normalizeAccountId(accountId);
  const accWhere = accId ? { accountId: accId } : {};

  let year, month;
  if (monthStr) {
    [year, month] = monthStr.split('-').map(Number);
    month -= 1;
  } else {
    const now = new Date();
    year = now.getFullYear();
    month = now.getMonth();
  }
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const weeks = [
    { label: 'Week 1', start: 1, end: 7 },
    { label: 'Week 2', start: 8, end: 14 },
    { label: 'Week 3', start: 15, end: 21 },
    { label: 'Week 4', start: 22, end: daysInMonth },
  ];

  return Promise.all(
    weeks.map(({ label, start, end }) => {
      const startDate = new Date(year, month, start);
      const endDate = new Date(year, month, end, 23, 59, 59);
      return Promise.all([
        prisma.income.aggregate({ where: { userId, ...accWhere, date: { gte: startDate, lte: endDate } }, _sum: { amount: true } }),
        prisma.expense.aggregate({ where: { userId, ...accWhere, date: { gte: startDate, lte: endDate } }, _sum: { amount: true } }),
      ]).then(([income, expense]) => ({
        month: label,
        income: income._sum.amount || 0,
        expense: expense._sum.amount || 0,
      }));
    })
  );
}

export async function getLastMonthWeekly(userId, accountId) {
  const accId = normalizeAccountId(accountId);
  const accWhere = accId ? { accountId: accId } : {};
  const now = new Date();
  const year = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
  const month = now.getMonth() === 0 ? 11 : now.getMonth() - 1;
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const weeks = [
    { label: 'Week 1', start: 1, end: 7 },
    { label: 'Week 2', start: 8, end: 14 },
    { label: 'Week 3', start: 15, end: 21 },
    { label: 'Week 4', start: 22, end: daysInMonth },
  ];

  return Promise.all(
    weeks.map(({ label, start, end }) => {
      const startDate = new Date(year, month, start);
      const endDate = new Date(year, month, end, 23, 59, 59);
      return Promise.all([
        prisma.income.aggregate({ where: { userId, ...accWhere, date: { gte: startDate, lte: endDate } }, _sum: { amount: true } }),
        prisma.expense.aggregate({ where: { userId, ...accWhere, date: { gte: startDate, lte: endDate } }, _sum: { amount: true } }),
      ]).then(([income, expense]) => ({
        month: label,
        income: income._sum.amount || 0,
        expense: expense._sum.amount || 0,
      }));
    })
  );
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
