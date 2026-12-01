import prisma from '../../db/prisma.js';
import { resolveDateRange } from './stats.service.js';
import {
  dayKey,
  daysInMonth,
  endOfDay,
  endOfMonth,
  monthLabel,
  startOfDay,
  startOfMonth,
  WEEKDAYS_SHORT,
  zonedParts,
} from '../../utils/timezone.js';

const MAX_HEATMAP_DAYS = 366;
const DAY_MS = 24 * 60 * 60 * 1000;

function accountWhere(accountId) {
  return accountId && accountId !== 'all' ? { accountId } : {};
}

function utcDay(date) {
  const p = zonedParts(date);
  return new Date(Date.UTC(p.year, p.month - 1, p.day));
}

/**
 * Previous period of equal length. While the selected month is still running, compares against the
 * same number of days of the previous month so a partial month is never measured against a full one.
 */
function previousPeriod(range, now) {
  if (range.kind === 'all' || !range.start) return null;
  if (range.kind === 'month') {
    const prev = new Date(Date.UTC(range.year, range.month0 - 1, 1));
    const py = prev.getUTCFullYear();
    const pm = prev.getUTCMonth();
    const isCurrent = range.year === now.year && range.month0 === now.month - 1;
    if (isCurrent) {
      const day = Math.min(now.day, daysInMonth(py, pm));
      return { start: startOfMonth(py, pm), end: endOfDay(py, pm, day), label: `${monthLabel(py, pm)} (1–${day})`, partial: true };
    }
    return { start: startOfMonth(py, pm), end: endOfMonth(py, pm), label: monthLabel(py, pm), partial: false };
  }
  const length = range.end.getTime() - range.start.getTime();
  return { start: new Date(range.start.getTime() - length - 1), end: new Date(range.start.getTime() - 1), label: 'Previous period', partial: false };
}

function sumBy(rows, keyFn) {
  const out = {};
  for (const r of rows) {
    const k = keyFn(r);
    out[k] = (out[k] || 0) + r.amount;
  }
  return out;
}

/**
 * Everything the statistics page needs beyond the basic totals, for one period.
 */
export async function getInsights(userId, monthStr, startDate, endDate, accountId) {
  const accWhere = accountWhere(accountId);
  const now = zonedParts();
  const nowInstant = new Date();
  const range = resolveDateRange(monthStr, startDate, endDate, true);
  const prev = previousPeriod(range, now);

  // Days actually elapsed in the period (a running month or range stops at today)
  let periodStart = range.start;
  const periodEnd = range.end && range.end < nowInstant ? range.end : nowInstant;
  if (!periodStart) {
    const first = await prisma.expense.findFirst({
      where: { userId, ...accWhere },
      orderBy: { date: 'asc' },
      select: { date: true },
    });
    periodStart = first?.date || startOfDay(now.year, now.month - 1, now.day);
  }

  const dateWhere = range.start ? { date: { gte: range.start, lte: range.end } } : {};
  const isMonth = range.kind === 'month';
  const isCurrentMonth = isMonth && range.year === now.year && range.month0 === now.month - 1;

  // The comparison month for the running-total chart is always the whole previous month
  const prevMonthRange = isMonth
    ? (() => {
        const p = new Date(Date.UTC(range.year, range.month0 - 1, 1));
        const year = p.getUTCFullYear();
        const month0 = p.getUTCMonth();
        return { year, month0, start: startOfMonth(year, month0), end: endOfMonth(year, month0), label: monthLabel(year, month0) };
      })()
    : null;

  const [expenses, prevExpenses, prevMonthExpenses, incomeByAccount, accounts, pendingRows] = await Promise.all([
    prisma.expense.findMany({
      where: { userId, ...accWhere, ...dateWhere },
      select: { amount: true, date: true, categoryId: true, accountId: true },
    }),
    prev
      ? prisma.expense.groupBy({
          by: ['categoryId'],
          where: { userId, ...accWhere, date: { gte: prev.start, lte: prev.end } },
          _sum: { amount: true },
        })
      : Promise.resolve([]),
    prevMonthRange
      ? prisma.expense.findMany({
          where: { userId, ...accWhere, date: { gte: prevMonthRange.start, lte: prevMonthRange.end } },
          select: { amount: true, date: true },
        })
      : Promise.resolve([]),
    prisma.income.groupBy({
      by: ['accountId'],
      where: { userId, ...accWhere, ...dateWhere },
      _sum: { amount: true },
    }),
    prisma.account.findMany({
      where: { userId, ...(accountId && accountId !== 'all' ? { id: accountId } : {}) },
      select: { id: true, name: true, color: true, type: true, last4: true },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    }),
    prisma.transaction.findMany({
      where: { userId, ...accWhere, status: 'pending' },
      select: { id: true, name: true, amount: true, type: true, dueDate: true, account: { select: { name: true } } },
      orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
    }),
  ]);

  const total = expenses.reduce((s, e) => s + e.amount, 0);

  // --- Category changes vs previous period ---
  const currentByCat = sumBy(expenses, (e) => e.categoryId);
  const prevByCat = Object.fromEntries(prevExpenses.map((r) => [r.categoryId, r._sum.amount || 0]));
  const catIds = [...new Set([...Object.keys(currentByCat), ...Object.keys(prevByCat)])];
  const cats = await prisma.category.findMany({
    where: { id: { in: catIds } },
    select: { id: true, name: true, color: true, icon: true },
  });
  const catMap = Object.fromEntries(cats.map((c) => [c.id, c]));
  const categoryChanges = catIds
    .map((id) => {
      const current = currentByCat[id] || 0;
      const previous = prevByCat[id] || 0;
      return {
        categoryId: id,
        name: catMap[id]?.name || 'Unknown',
        color: catMap[id]?.color || '#78716C',
        icon: catMap[id]?.icon || 'circle',
        current,
        previous,
        diff: current - previous,
        changePct: previous > 0 ? ((current - previous) / previous) * 100 : null,
      };
    })
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));

  // --- Daily totals (heatmap) ---
  const byDay = sumBy(expenses, (e) => dayKey(e.date));
  const firstDay = utcDay(periodStart);
  let lastDay = utcDay(range.end && isMonth ? range.end : periodEnd);
  if (lastDay < firstDay) lastDay = firstDay;
  const heatStart = new Date(Math.max(firstDay.getTime(), lastDay.getTime() - (MAX_HEATMAP_DAYS - 1) * DAY_MS));
  const todayKey = `${now.year}-${String(now.month).padStart(2, '0')}-${String(now.day).padStart(2, '0')}`;
  const daily = [];
  for (let t = heatStart.getTime(); t <= lastDay.getTime(); t += DAY_MS) {
    const d = new Date(t);
    const key = d.toISOString().slice(0, 10);
    daily.push({ date: key, weekday: d.getUTCDay(), amount: byDay[key] || 0, future: key > todayKey });
  }

  // --- Weekday pattern (averaged over how many of each weekday elapsed) ---
  const weekdayTotals = Array(7).fill(0);
  const weekdayCounts = Array(7).fill(0);
  for (const d of daily) {
    if (d.future) continue;
    weekdayTotals[d.weekday] += d.amount;
    weekdayCounts[d.weekday] += 1;
  }
  const weekdays = [1, 2, 3, 4, 5, 6, 0].map((w) => ({
    day: WEEKDAYS_SHORT[w],
    total: weekdayTotals[w],
    average: weekdayCounts[w] ? weekdayTotals[w] / weekdayCounts[w] : 0,
  }));

  // --- Running total: this month vs last month, by day of month ---
  let cumulative = null;
  let forecast = null;
  if (isMonth) {
    const dim = daysInMonth(range.year, range.month0);
    const prevDays = daysInMonth(prevMonthRange.year, prevMonthRange.month0);
    const curByDom = sumBy(expenses, (e) => zonedParts(e.date).day);
    const prevByDom = sumBy(prevMonthExpenses, (e) => zonedParts(e.date).day);
    const lastCurrentDay = isCurrentMonth ? now.day : dim;
    let runCur = 0;
    let runPrev = 0;
    cumulative = {
      currentLabel: range.label,
      previousLabel: prevMonthRange?.label,
      points: Array.from({ length: Math.max(dim, prevDays) }, (_, i) => {
        const day = i + 1;
        runCur += curByDom[day] || 0;
        runPrev += prevByDom[day] || 0;
        return {
          day,
          current: day <= Math.min(lastCurrentDay, dim) ? runCur : null,
          previous: day <= prevDays ? runPrev : null,
        };
      }),
    };

    if (isCurrentMonth) {
      const spentSoFar = total;
      const elapsed = now.day;
      const projected = elapsed ? (spentSoFar / elapsed) * dim : 0;
      const lastMonthTotal = prevMonthExpenses.reduce((s, e) => s + e.amount, 0);
      forecast = {
        spentSoFar,
        daysElapsed: elapsed,
        daysInMonth: dim,
        dailyAverage: elapsed ? spentSoFar / elapsed : 0,
        projected,
        lastMonthTotal,
      };
    }
  }

  // --- Per-account comparison ---
  const spentByAcc = sumBy(expenses, (e) => e.accountId);
  const incomeByAcc = Object.fromEntries(incomeByAccount.map((r) => [r.accountId, r._sum.amount || 0]));
  const accountBreakdown = accounts
    .map((a) => ({ ...a, spent: spentByAcc[a.id] || 0, income: incomeByAcc[a.id] || 0 }))
    .filter((a) => a.spent > 0 || a.income > 0)
    .sort((a, b) => b.spent - a.spent);

  // --- Pending to-pay / to-receive ---
  const startOfToday = startOfDay(now.year, now.month - 1, now.day);
  const pending = {
    toPay: pendingRows.filter((t) => t.type === 'to_pay').reduce((s, t) => s + t.amount, 0),
    toReceive: pendingRows.filter((t) => t.type === 'to_receive').reduce((s, t) => s + t.amount, 0),
    overdueCount: pendingRows.filter((t) => t.dueDate && t.dueDate < startOfToday).length,
    upcoming: pendingRows.slice(0, 6).map((t) => ({
      id: t.id,
      name: t.name,
      amount: t.amount,
      type: t.type,
      dueDate: t.dueDate,
      accountName: t.account?.name || null,
      overdue: Boolean(t.dueDate && t.dueDate < startOfToday),
    })),
  };

  return {
    period: { label: range.label, kind: range.kind, start: range.start, end: range.end },
    comparison: prev ? { label: prev.label, partial: prev.partial } : null,
    total,
    categoryChanges,
    daily,
    weekdays,
    cumulative,
    forecast,
    accounts: accountBreakdown,
    pending,
  };
}
