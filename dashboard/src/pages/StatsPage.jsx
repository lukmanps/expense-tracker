import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AreaChart, Area, BarChart, Bar, Cell, PieChart, Pie, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, ReferenceLine,
} from 'recharts';
import { format } from 'date-fns';
import {
  ArrowDownRight, ArrowUpRight, TrendingUp, Wallet, PiggyBank, Receipt, CalendarDays, Trophy,
  Download, FileSpreadsheet, Printer, Gauge,
} from 'lucide-react';
import { adminService } from '../services/admin.service.js';
import useAdminStore from '../store/useAdminStore.js';
import { formatINR } from '../components/ui/AmountDisplay.jsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import {
  ACCENT, AXIS_TICK, ChangeChip, EmptyState, EXPENSE, GRID, INCOME, LegendDot, OTHER_COLOR, Panel, Skeleton,
  compactINR, wholeINR,
} from '../components/stats/shared.jsx';
import BudgetsPanel from '../components/stats/BudgetsPanel.jsx';
import CategoryTrendPanel from '../components/stats/CategoryTrendPanel.jsx';
import { HeatmapPanel, PacePanel, PendingPanel, WeekdayPanel } from '../components/stats/InsightPanels.jsx';

const MAX_SLICES = 6;
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function getCurrentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
}

/**
 * Range to compare against: the whole previous month, or — while the selected month is still
 * in progress — the same number of days of the previous month, so a partial month isn't
 * compared with a full one.
 */
function comparisonRange(value) {
  const [y, m] = value.split('-').map(Number);
  const now = new Date();
  const prev = new Date(y, m - 2, 1);
  const py = prev.getFullYear();
  const pm = prev.getMonth() + 1;
  if (now.getFullYear() === y && now.getMonth() + 1 === m) {
    const day = Math.min(now.getDate(), new Date(py, pm, 0).getDate());
    return { startDate: `${py}-${pad(pm)}-01`, endDate: `${py}-${pad(pm)}-${pad(day)}`, partial: true };
  }
  return { month: `${py}-${pad(pm)}`, partial: false };
}

/** First and last calendar day of the selected period (null for all time), for drill-down links. */
function periodBounds(month, custom) {
  const now = new Date();
  if (month === 'custom') return custom;
  if (/^\d{4}-\d{2}$/.test(month)) {
    const [y, m] = month.split('-').map(Number);
    return { from: ymd(new Date(y, m - 1, 1)), to: ymd(new Date(y, m, 0)) };
  }
  if (month === '3months' || month === '6months') {
    const n = month === '3months' ? 3 : 6;
    return { from: ymd(new Date(now.getFullYear(), now.getMonth() - (n - 1), 1)), to: ymd(new Date(now.getFullYear(), now.getMonth() + 1, 0)) };
  }
  return null;
}

function csvCell(v) {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadCsv(filename, sections) {
  const lines = [];
  for (const [title, header, rows] of sections) {
    lines.push(csvCell(title), header.map(csvCell).join(','));
    rows.forEach((r) => lines.push(r.map(csvCell).join(',')));
    lines.push('');
  }
  const blob = new Blob([`﻿${lines.join('\n')}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}

// --- Small pieces ---

function DeltaChip({ current, previous, invert = false }) {
  if (!previous) return null;
  const change = ((current - previous) / previous) * 100;
  if (!Number.isFinite(change)) return null;
  const up = change >= 0;
  const good = invert ? !up : up;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  const abs = Math.abs(change);
  // A near-total drop reads as "100%" otherwise, which looks like nothing was spent
  const text = !up && abs > 99 && current > 0 ? '>99%' : `${abs.toFixed(0)}%`;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums',
        good ? 'bg-[#E3F4EA] text-[#3B7A57]' : 'bg-[#FBE6E6] text-[#A65252]'
      )}
    >
      <Icon size={12} strokeWidth={2.5} />
      {text}
    </span>
  );
}

// Soft pastel tints for the hero tiles: tile wash, icon chip, icon/accent ink
const PASTEL = {
  mint: { tile: 'bg-[#F0F9F4]', chip: 'bg-[#D7F0E2]', ink: 'text-[#4A8F6B]', bar: 'bg-[#9ED5B6]' },
  sky: { tile: 'bg-[#EFF6FD]', chip: 'bg-[#D6E8FA]', ink: 'text-[#4F7FB3]', bar: 'bg-[#A9C9EE]' },
  blush: { tile: 'bg-[#FDF1F1]', chip: 'bg-[#F8DADA]', ink: 'text-[#B5615F]', bar: 'bg-[#F0B4B2]' },
  lavender: { tile: 'bg-[#F4F2FD]', chip: 'bg-[#E3DEFA]', ink: 'text-[#7266BF]', bar: 'bg-[#B9B0EE]' },
};

function HeroStat({ icon: Icon, label, value, palette = 'lavender', muted = false, chip, sub, children }) {
  const p = PASTEL[palette];
  return (
    <div className={cn('min-w-0 rounded-xl px-4 py-3.5', p.tile)}>
      <div className="flex items-center gap-2 text-xs font-medium text-gray-600">
        <span className={cn('flex h-6 w-6 items-center justify-center rounded-lg', p.chip, p.ink)}><Icon size={13} /></span>
        {label}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <span className={cn('truncate text-2xl font-semibold tracking-tight tabular-nums', muted ? 'text-gray-300' : 'text-gray-900')}>{value}</span>
        {chip}
      </div>
      {children}
      {sub && <div className="mt-1 truncate text-xs text-gray-500" title={sub}>{sub}</div>}
    </div>
  );
}

/** Two slim bars: this period's spend against the comparison period, on a shared scale. */
function CompareBars({ rows }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="mt-4 space-y-2">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-3 text-xs">
          <span className="w-[130px] shrink-0 truncate text-gray-500">{r.label}</span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/80 ring-1 ring-inset ring-gray-100">
            <div className={cn('h-full rounded-full', r.className)} style={{ width: `${Math.max((r.value / max) * 100, r.value > 0 ? 1.5 : 0)}%` }} />
          </div>
          <span className="w-[76px] shrink-0 text-right font-medium tabular-nums text-gray-700">{wholeINR(r.value)}</span>
        </div>
      ))}
    </div>
  );
}

function ChartTooltip({ active, payload, label, hint }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  const hasBoth = row.income != null && row.expense != null;
  return (
    <div className="min-w-[160px] rounded-xl border border-gray-100 bg-white/95 p-3 text-xs shadow-xl backdrop-blur">
      <p className="mb-2 font-bold text-gray-900">{row.fullLabel || label}</p>
      {payload.map((p) => (
        <div key={p.dataKey} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-gray-500">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.color || p.fill }} />
            {p.name}
          </span>
          <span className="font-semibold tabular-nums text-gray-900">{formatINR(p.value)}</span>
        </div>
      ))}
      {hasBoth && (
        <div className="mt-1.5 flex items-center justify-between gap-4 border-t border-gray-100 pt-1.5">
          <span className="text-gray-500">Net</span>
          <span className={cn('font-bold tabular-nums', row.income - row.expense >= 0 ? 'text-emerald-600' : 'text-rose-600')}>
            {row.income - row.expense >= 0 ? '+' : '-'}{formatINR(row.income - row.expense)}
          </span>
        </div>
      )}
      {hint && <p className="mt-2 text-[10px] text-gray-400">{hint}</p>}
    </div>
  );
}

function SliceTooltip({ active, payload, total }) {
  if (!active || !payload?.length) return null;
  const s = payload[0].payload;
  return (
    <div className="rounded-xl border border-gray-100 bg-white/95 px-3 py-2 text-xs shadow-xl">
      <p className="flex items-center gap-1.5 font-bold text-gray-900">
        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} /> {s.name}
      </p>
      <p className="mt-0.5 tabular-nums text-gray-600">
        {formatINR(s.amount)} · {total ? ((s.amount / total) * 100).toFixed(1) : 0}%
      </p>
    </div>
  );
}

// --- Page ---

export default function StatsPage() {
  const { userId } = useParams();
  const navigate = useNavigate();
  const getAccount = useAdminStore((s) => s.getAccount);
  const selectedAccountId = useAdminStore((s) => s.selectedAccountId);
  const setSelectedAccount = useAdminStore((s) => s.setSelectedAccount);
  const selectedSubAccountId = useAdminStore((s) => s.selectedSubAccountId);
  const setSelectedSubAccount = useAdminStore((s) => s.setSelectedSubAccount);
  const account = getAccount(userId);
  const subAccounts = account?.accounts || [];

  const [month, setMonth] = useState(getCurrentMonth());
  const [custom, setCustom] = useState(() => {
    const now = new Date();
    return { from: ymd(new Date(now.getFullYear(), now.getMonth(), 1)), to: ymd(now) };
  });
  const [summary, setSummary] = useState(null);
  const [prevSummary, setPrevSummary] = useState(null);
  const [monthly, setMonthly] = useState([]);
  const [categories, setCategories] = useState([]);
  const [weekly, setWeekly] = useState([]);
  const [topExpenses, setTopExpenses] = useState([]);
  const [insights, setInsights] = useState(null);
  const [loading, setLoading] = useState(true);

  const isSingleMonth = /^\d{4}-\d{2}$/.test(month);
  const isCustom = month === 'custom';
  const customValid = isCustom && custom.from && custom.to && custom.from <= custom.to;
  const comparePartial = isSingleMonth && comparisonRange(month).partial;
  const compareLabel = comparePartial ? 'same days last month' : 'last month';

  const monthOptions = useMemo(() => [
    { value: 'all', label: 'All time' },
    { value: '6months', label: 'Last 6 months' },
    { value: '3months', label: 'Last 3 months' },
    ...Array.from({ length: 12 }, (_, i) => {
      const d = new Date();
      d.setDate(1);
      d.setMonth(d.getMonth() - i);
      return {
        value: `${d.getFullYear()}-${pad(d.getMonth() + 1)}`,
        label: d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
      };
    }),
    { value: 'custom', label: 'Custom range…' },
  ], []);
  const periodLabel = isCustom
    ? (customValid ? `${format(new Date(`${custom.from}T00:00:00`), 'd MMM yyyy')} – ${format(new Date(`${custom.to}T00:00:00`), 'd MMM yyyy')}` : 'Custom range')
    : monthOptions.find((o) => o.value === month)?.label || month;

  // Period → API params (a custom range is sent as calendar dates; the server applies the app timezone)
  const periodParams = isCustom ? { startDate: custom.from, endDate: custom.to } : { month };

  useEffect(() => {
    if (isCustom && !customValid) return;
    loadAll();
  }, [userId, month, selectedSubAccountId, isCustom ? custom.from : '', isCustom ? custom.to : '']);

  async function loadAll() {
    setLoading(true);
    try {
      const accFilter = selectedSubAccountId !== 'all' ? selectedSubAccountId : undefined;
      const { month: m, startDate, endDate } = periodParams;
      const [sum, prev, mon, cats, wk, top, ins] = await Promise.all([
        adminService.userSummary(userId, m, startDate, endDate, accFilter),
        isSingleMonth
          ? (() => {
              const r = comparisonRange(month);
              return adminService.userSummary(userId, r.month, r.startDate, r.endDate, accFilter);
            })()
          : Promise.resolve(null),
        adminService.userMonthly(userId, 12, accFilter),
        adminService.userCategoryBreakdown(userId, m, startDate, endDate, accFilter),
        adminService.userWeekly(userId, accFilter),
        adminService.userTopExpenses(userId, 8, m, startDate, endDate, accFilter),
        adminService.userInsights(userId, { month: m, startDate, endDate, accountId: accFilter }).catch(() => null),
      ]);
      setSummary(sum);
      setPrevSummary(prev);
      setMonthly(mon || []);
      setCategories(cats || []);
      setWeekly(wk || []);
      setTopExpenses(top || []);
      setInsights(ins);
    } catch {
      toast.error('Failed to load stats');
    } finally {
      setLoading(false);
    }
  }

  /** Opens the transactions list filtered to what was clicked. */
  function drill({ categoryId, from, to } = {}) {
    const bounds = from ? { from, to: to || from } : periodBounds(month, custom);
    const params = new URLSearchParams({ tab: 'expense' });
    if (categoryId) params.set('category', categoryId);
    if (bounds) { params.set('from', bounds.from); params.set('to', bounds.to); }
    if (selectedAccountId !== userId) setSelectedAccount(userId);
    navigate(`/transactions?${params}`);
  }

  // --- Derived data ---
  const income = summary?.monthIncome || 0;
  const spent = summary?.monthExpense || 0;
  const net = income - spent;
  const savingsRate = income > 0 ? (net / income) * 100 : null;
  const forecast = insights?.forecast;

  const daysInPeriod = useMemo(() => {
    if (!isSingleMonth) return null;
    const [y, m] = month.split('-').map(Number);
    const now = new Date();
    const isCurrent = now.getFullYear() === y && now.getMonth() + 1 === m;
    return isCurrent ? now.getDate() : new Date(y, m, 0).getDate();
  }, [month, isSingleMonth]);

  const trend = useMemo(() => monthly.map((r) => ({
    ...r,
    key: r.key || null,
    label: `${r.month} '${String(r.year).slice(2)}`,
    fullLabel: `${r.month} ${r.year}`,
  })), [monthly]);

  const selectedTrendLabel = useMemo(() => {
    if (!isSingleMonth) return null;
    const [y, m] = month.split('-').map(Number);
    return `${format(new Date(y, m - 1, 1), 'MMM')} '${String(y).slice(2)}`;
  }, [month, isSingleMonth]);

  const changeByCat = useMemo(
    () => Object.fromEntries((insights?.categoryChanges || []).map((c) => [c.categoryId, c])),
    [insights]
  );

  const categoryTotal = categories.reduce((s, c) => s + c.amount, 0);
  const slices = useMemo(() => {
    if (categories.length <= MAX_SLICES) return categories;
    const head = categories.slice(0, MAX_SLICES - 1);
    const tail = categories.slice(MAX_SLICES - 1);
    return [
      ...head,
      {
        categoryId: '__other',
        name: `Other (${tail.length})`,
        color: OTHER_COLOR,
        amount: tail.reduce((s, c) => s + c.amount, 0),
        previous: tail.reduce((s, c) => s + (changeByCat[c.categoryId]?.previous || 0), 0),
      },
    ];
  }, [categories, changeByCat]);

  // Biggest movers vs the previous period (only categories that exist in either period)
  const movers = (insights?.categoryChanges || []).filter((c) => Math.abs(c.diff) >= 1).slice(0, 4);

  const weekTotal = weekly.reduce((s, d) => s + (d.amount || 0), 0);
  const weekAvg = weekly.length ? weekTotal / weekly.length : 0;
  const topMax = topExpenses[0]?.amount || 0;

  function exportCsv() {
    const cmp = insights?.comparison?.label || 'Previous';
    downloadCsv(`statistics-${(account?.name || 'user').toLowerCase().replace(/\s+/g, '-')}-${isCustom ? `${custom.from}_${custom.to}` : month}.csv`, [
      ['Summary', ['Period', 'Spent', 'Income', 'Net', 'Savings rate %'], [[periodLabel, spent.toFixed(2), income.toFixed(2), net.toFixed(2), savingsRate == null ? '' : savingsRate.toFixed(1)]]],
      ['Categories', ['Category', 'Spent', 'Share %', `${cmp}`, 'Change %'], categories.map((c) => {
        const ch = changeByCat[c.categoryId];
        return [c.name, c.amount.toFixed(2), categoryTotal ? ((c.amount / categoryTotal) * 100).toFixed(1) : '0', ch ? ch.previous.toFixed(2) : '', ch?.changePct != null ? ch.changePct.toFixed(1) : ''];
      })],
      ['Daily spending', ['Date', 'Spent'], (insights?.daily || []).filter((d) => !d.future).map((d) => [d.date, d.amount.toFixed(2)])],
      ['Spending by weekday', ['Weekday', 'Average', 'Total'], (insights?.weekdays || []).map((w) => [w.day, w.average.toFixed(2), w.total.toFixed(2)])],
      ['Accounts', ['Account', 'Money in', 'Money out'], (insights?.accounts || []).map((a) => [a.name, a.income.toFixed(2), a.spent.toFixed(2)])],
      ['Biggest expenses', ['Expense', 'Category', 'Date', 'Account', 'Amount'], topExpenses.map((e) => [e.name, e.categoryName, e.date ? format(new Date(e.date), 'yyyy-MM-dd') : '', e.accountName || '', e.amount.toFixed(2)])],
      ['12-month cash flow', ['Month', 'Income', 'Expense'], trend.map((r) => [r.fullLabel, r.income.toFixed(2), r.expense.toFixed(2)])],
    ]);
  }

  return (
    <div className="space-y-4 animate-in fade-in duration-300 print:space-y-3">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">Statistics</h1>
          <p className="mt-0.5 text-sm text-gray-500">
            How <span className="font-semibold text-gray-800">{account?.name || 'this user'}</span> earns and spends
            <span className="hidden print:inline"> · {periodLabel}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {subAccounts.length > 0 && (
            <Select value={selectedSubAccountId} onValueChange={setSelectedSubAccount}>
              <SelectTrigger className="h-9 w-[170px] rounded-xl border-gray-200 bg-white shadow-sm">
                <Wallet size={14} className="mr-1.5 text-gray-400" />
                <SelectValue placeholder="All accounts" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All accounts</SelectItem>
                {subAccounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Select value={month} onValueChange={setMonth}>
            <SelectTrigger className="h-9 w-[180px] rounded-xl border-gray-200 bg-white shadow-sm">
              <CalendarDays size={14} className="mr-1.5 text-gray-400" />
              <SelectValue placeholder="Select period" />
            </SelectTrigger>
            <SelectContent>
              {monthOptions.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
          {isCustom && (
            <div className="flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-2 py-1 shadow-sm">
              <Input type="date" value={custom.from} max={custom.to} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} className="h-8 w-[140px] border-0 px-1 shadow-none focus-visible:ring-0" />
              <span className="text-xs text-gray-400">to</span>
              <Input type="date" value={custom.to} min={custom.from} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} className="h-8 w-[140px] border-0 px-1 shadow-none focus-visible:ring-0" />
            </div>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="h-9 gap-2 rounded-xl border-gray-200 bg-white shadow-sm">
                <Download size={15} /> Export
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={exportCsv} disabled={loading} className="gap-2">
                <FileSpreadsheet size={15} /> Download CSV
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => window.print()} className="gap-2">
                <Printer size={15} /> Print / Save as PDF
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {isCustom && !customValid && (
        <p className="rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-700">Pick a start date on or before the end date.</p>
      )}

      {/* Hero */}
      {loading && !summary ? (
        <Skeleton className="h-[150px] rounded-2xl" />
      ) : (
        <section className="relative overflow-hidden rounded-2xl border border-gray-100 bg-[linear-gradient(135deg,#F5F3FF_0%,#FFFFFF_45%,#FFFFFF_60%,#F1FAF5_100%)] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6 [print-color-adjust:exact]">
          {/* Soft pastel glows */}
          <div className="pointer-events-none absolute -left-16 -top-20 h-56 w-56 rounded-full bg-[#E6E1FB]/60 blur-3xl print:hidden" />
          <div className="pointer-events-none absolute -bottom-24 right-10 h-56 w-56 rounded-full bg-[#DDF2E6]/60 blur-3xl print:hidden" />
          <div className="relative grid gap-5 lg:grid-cols-[minmax(300px,1fr)_minmax(0,1.6fr)] lg:items-center lg:gap-8">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-xs font-medium text-gray-500">
                <span className="h-1.5 w-1.5 rounded-full bg-[#B9B0EE]" />
                Spent · {periodLabel}
              </p>
              <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-4xl font-semibold tracking-tight tabular-nums text-gray-900 sm:text-5xl">{wholeINR(spent)}</span>
                <span className="flex items-center gap-2 self-center">
                  <DeltaChip current={spent} previous={prevSummary?.monthExpense} invert />
                  {daysInPeriod > 0 && <span className="text-xs text-gray-500">{wholeINR(spent / daysInPeriod)} / day</span>}
                </span>
              </div>
              {isSingleMonth && prevSummary ? (
                <CompareBars
                  rows={[
                    { label: 'This month', value: spent, className: 'bg-[#A99FEA]' },
                    { label: compareLabel.charAt(0).toUpperCase() + compareLabel.slice(1), value: prevSummary.monthExpense, className: 'bg-[#D9D5F3]' },
                  ]}
                />
              ) : (
                <p className="mt-1 text-sm text-gray-500">Across the selected period</p>
              )}
              {forecast && (
                <p className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#EEEBFC] px-3 py-1 text-xs text-[#5E54A8]">
                  <Gauge size={13} /> On pace for <span className="font-semibold tabular-nums">{wholeINR(forecast.projected)}</span> this month
                </p>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <HeroStat
                icon={TrendingUp}
                label="Income"
                palette="mint"
                value={wholeINR(income)}
                muted={income <= 0}
                chip={<DeltaChip current={income} previous={prevSummary?.monthIncome} />}
                sub={isSingleMonth && prevSummary ? `${wholeINR(prevSummary.monthIncome)} ${compareLabel}` : 'Money in this period'}
              />
              <HeroStat
                icon={PiggyBank}
                label={net >= 0 ? 'Saved' : 'Overspent'}
                palette={net >= 0 ? 'sky' : 'blush'}
                value={`${net >= 0 ? '' : '−'}${wholeINR(net)}`}
                sub={net >= 0 ? 'Income minus expenses' : 'Expenses exceeded income'}
              />
              <HeroStat
                icon={Receipt}
                label="Savings rate"
                palette="lavender"
                value={savingsRate == null ? '—' : `${savingsRate.toFixed(0)}%`}
                muted={savingsRate == null}
                sub={savingsRate == null ? 'No income in this period' : savingsRate >= 20 ? '20% target met' : 'Target is 20%'}
              >
                {savingsRate != null && (
                  <div className="relative mt-2.5 h-1.5 rounded-full bg-white" title="20% target">
                    <div className={cn('h-full rounded-full', PASTEL.lavender.bar)} style={{ width: `${Math.min(Math.max(savingsRate, 0), 100)}%` }} />
                    <div className="absolute -top-0.5 h-2.5 w-px bg-[#7266BF]/50" style={{ left: '20%' }} />
                  </div>
                )}
              </HeroStat>
            </div>
          </div>
        </section>
      )}

      {/* Budgets (monthly limits only make sense for one month) */}
      {isSingleMonth && <BudgetsPanel userId={userId} month={month} reloadKey={selectedSubAccountId} onDrill={drill} />}

      {/* Cash flow + last 7 days */}
      <div className="grid gap-4 xl:grid-cols-5">
        <Panel
          title="Cash flow"
          className="xl:col-span-3"
          subtitle="Income and expenses, last 12 months · click a month to open it"
          action={(
            <div className="flex items-center gap-4 text-xs font-medium text-gray-600">
              <LegendDot color={INCOME}>Income</LegendDot>
              <LegendDot color={EXPENSE}>Expense</LegendDot>
            </div>
          )}
        >
          {loading ? (
            <Skeleton className="h-[220px]" />
          ) : (
            <div className="h-[220px] cursor-pointer">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={trend}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                  onClick={(e) => { const key = e?.activePayload?.[0]?.payload?.key; if (key) setMonth(key); }}
                >
                  <defs>
                    <linearGradient id="incomeFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={INCOME} stopOpacity={0.22} />
                      <stop offset="100%" stopColor={INCOME} stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="expenseFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={EXPENSE} stopOpacity={0.18} />
                      <stop offset="100%" stopColor={EXPENSE} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke={GRID} />
                  {selectedTrendLabel && (
                    <ReferenceLine
                      x={selectedTrendLabel}
                      stroke={ACCENT}
                      strokeOpacity={0.08}
                      strokeWidth={44}
                      label={{ value: 'Selected', position: 'insideTop', fill: ACCENT, fontSize: 10, fontWeight: 700, dy: -6 }}
                    />
                  )}
                  <XAxis dataKey="label" tick={AXIS_TICK} axisLine={false} tickLine={false} dy={8} interval="preserveStartEnd" />
                  <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={compactINR} width={56} />
                  <Tooltip content={<ChartTooltip hint="Click to open this month" />} cursor={{ stroke: '#CBD5E1', strokeWidth: 1 }} />
                  <Area type="monotone" dataKey="income" name="Income" stroke={INCOME} fill="url(#incomeFill)" strokeWidth={2} dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff' }} />
                  <Area type="monotone" dataKey="expense" name="Expense" stroke={EXPENSE} fill="url(#expenseFill)" strokeWidth={2} dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff' }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>

        <Panel
          title="Last 7 days"
          subtitle="Daily spending · click a bar to see that day"
          className="xl:col-span-2"
          action={!loading && (
            <div className="text-right">
              <div className="text-lg font-bold tabular-nums text-gray-900">{wholeINR(weekTotal)}</div>
              <div className="text-[11px] text-gray-400">{wholeINR(weekAvg)} avg / day</div>
            </div>
          )}
        >
          {loading ? (
            <Skeleton className="h-[200px]" />
          ) : weekTotal === 0 ? (
            <EmptyState>No spending in the last 7 days</EmptyState>
          ) : (
            <div className="h-[196px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weekly} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={GRID} />
                  <XAxis dataKey="day" tick={AXIS_TICK} axisLine={false} tickLine={false} dy={8} />
                  <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={compactINR} width={52} />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: '#F8FAFC' }} />
                  <ReferenceLine y={weekAvg} stroke="#94A3B8" strokeDasharray="4 4" ifOverflow="extendDomain" />
                  <Bar
                    dataKey="amount"
                    name="Spent"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={36}
                    className="cursor-pointer"
                    onClick={(d) => d?.date && drill({ from: d.date, to: d.date })}
                  >
                    {weekly.map((d, i) => (
                      <Cell key={d.date} fill={i === weekly.length - 1 ? ACCENT : '#C7D2FE'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          {!loading && weekTotal > 0 && (
            <div className="mt-2 flex items-center gap-4 text-[11px] text-gray-500">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-indigo-500" />Today</span>
              <span className="flex items-center gap-1.5"><span className="w-3 border-t border-dashed border-slate-400" />Daily average</span>
            </div>
          )}
        </Panel>
      </div>

      {/* Categories + biggest expenses */}
      <div className="grid gap-4 xl:grid-cols-5">
        <Panel
          title="Where the money went"
          subtitle={`Expenses by category · ${periodLabel}${insights?.comparison ? ` · vs ${insights.comparison.label}` : ''}`}
          className="xl:col-span-3"
        >
          {loading ? (
            <Skeleton className="h-[200px]" />
          ) : slices.length === 0 ? (
            <EmptyState>No expenses in this period</EmptyState>
          ) : (
            <>
              <div className="grid items-center gap-4 md:grid-cols-[180px_1fr]">
                <div className="relative mx-auto h-[180px] w-[180px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={slices}
                        dataKey="amount"
                        nameKey="name"
                        innerRadius={60}
                        outerRadius={86}
                        paddingAngle={1.5}
                        cornerRadius={4}
                        stroke="#fff"
                        strokeWidth={2}
                        startAngle={90}
                        endAngle={-270}
                        className="cursor-pointer"
                        onClick={(s) => { if (s?.categoryId && s.categoryId !== '__other') drill({ categoryId: s.categoryId }); }}
                      >
                        {slices.map((s) => <Cell key={s.categoryId} fill={s.color} />)}
                      </Pie>
                      <Tooltip content={<SliceTooltip total={categoryTotal} />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Total</span>
                    <span className="text-xl font-extrabold tabular-nums text-gray-900">{compactINR(categoryTotal)}</span>
                    <span className="text-[11px] text-gray-400">{categories.length} categories</span>
                  </div>
                </div>
                <ul className="space-y-0.5">
                  {slices.map((s) => {
                    const pct = categoryTotal ? (s.amount / categoryTotal) * 100 : 0;
                    const previous = s.categoryId === '__other' ? s.previous : changeByCat[s.categoryId]?.previous;
                    const clickable = s.categoryId !== '__other';
                    return (
                      <li key={s.categoryId}>
                        <button
                          type="button"
                          disabled={!clickable}
                          onClick={() => drill({ categoryId: s.categoryId })}
                          className="w-full rounded-xl px-2 py-1.5 text-left transition-colors enabled:hover:bg-gray-50"
                          title={clickable ? 'See these expenses' : undefined}
                        >
                          <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                            <span className="flex min-w-0 items-center gap-2">
                              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
                              <span className="truncate font-medium text-gray-800">{s.name}</span>
                              {insights?.comparison && <ChangeChip current={s.amount} previous={previous} />}
                            </span>
                            <span className="flex shrink-0 items-baseline gap-2 tabular-nums">
                              <span className="font-semibold text-gray-900">{wholeINR(s.amount)}</span>
                              <span className="w-10 text-right text-xs text-gray-400">{pct.toFixed(0)}%</span>
                            </span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-gray-100">
                            <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.max(pct, 1.5)}%`, backgroundColor: s.color }} />
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {movers.length > 0 && (
                <div className="mt-4 border-t border-gray-100 pt-3">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">Biggest changes vs {insights.comparison?.label}</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {movers.map((c) => (
                      <button
                        key={c.categoryId}
                        type="button"
                        onClick={() => drill({ categoryId: c.categoryId })}
                        className="flex items-center justify-between gap-3 rounded-xl border border-gray-100 px-3 py-2 text-left transition-colors hover:bg-gray-50"
                      >
                        <span className="flex min-w-0 items-center gap-2 text-sm">
                          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
                          <span className="truncate font-medium text-gray-800">{c.name}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <span className={cn('text-sm font-bold tabular-nums', c.diff > 0 ? 'text-rose-600' : 'text-emerald-600')}>
                            {c.diff > 0 ? '+' : '-'}{wholeINR(c.diff)}
                          </span>
                          <ChangeChip current={c.current} previous={c.previous} />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </Panel>

        <Panel
          title="Biggest expenses"
          className="xl:col-span-2"
          subtitle={periodLabel}
          action={<Trophy size={18} className="text-amber-400" />}
        >
          {loading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-[48px]" />)}
            </div>
          ) : topExpenses.length === 0 ? (
            <EmptyState>No expenses in this period</EmptyState>
          ) : (
            <ol className="space-y-0.5">
              {topExpenses.map((e, i) => {
                const day = e.date ? format(new Date(e.date), 'yyyy-MM-dd') : null;
                return (
                  <li key={e.id}>
                    <button
                      type="button"
                      onClick={() => drill(day ? { from: day, to: day } : {})}
                      className="group flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-gray-50"
                    >
                      <span
                        className={cn(
                          'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums',
                          i === 0 ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-500'
                        )}
                      >
                        {i + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-3">
                          <span className="truncate text-sm font-semibold text-gray-900" title={e.name}>{e.name}</span>
                          <span className="shrink-0 text-sm font-bold tabular-nums text-gray-900">{wholeINR(e.amount)}</span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-gray-400">
                          <span className="flex items-center gap-1">
                            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: e.color || OTHER_COLOR }} />
                            {e.categoryName !== e.name ? e.categoryName : null}
                          </span>
                          {e.date && <span>{e.categoryName !== e.name ? '· ' : ''}{format(new Date(e.date), 'd MMM')}</span>}
                          {e.accountName && <span className="truncate">· {e.accountName}</span>}
                        </div>
                        <div className="mt-1 h-1 overflow-hidden rounded-full bg-gray-100">
                          <div className="h-full rounded-full" style={{ width: `${topMax ? (e.amount / topMax) * 100 : 0}%`, backgroundColor: e.color || OTHER_COLOR }} />
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </Panel>
      </div>

      {/* One category month by month */}
      <CategoryTrendPanel
        userId={userId}
        accountId={selectedSubAccountId !== 'all' ? selectedSubAccountId : undefined}
        onDrill={drill}
      />

      {/* Pace + weekday pattern */}
      <div className="grid gap-4 xl:grid-cols-5">
        <PacePanel insights={insights} loading={loading} className="xl:col-span-3" />
        <WeekdayPanel insights={insights} loading={loading} className="xl:col-span-2" />
      </div>

      {/* Calendar heatmap + pending */}
      <div className="grid gap-4 xl:grid-cols-5">
        <HeatmapPanel insights={insights} loading={loading} onDayClick={(date) => drill({ from: date, to: date })} className="xl:col-span-3" />
        <PendingPanel insights={insights} loading={loading} className="xl:col-span-2" />
      </div>
    </div>
  );
}
