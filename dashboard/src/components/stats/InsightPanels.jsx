import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { ArrowDownLeft, ArrowUpRight, CalendarClock, Gauge } from 'lucide-react';
import { formatINR } from '../ui/AmountDisplay.jsx';
import { cn } from '@/lib/utils';
import { ACCENT, AXIS_TICK, EmptyState, EXPENSE, GRID, INCOME, LegendDot, Panel, Skeleton, compactINR, wholeINR } from './shared.jsx';

// Sequential single-hue ramp (light → dark) for the heatmap; index 0 = no spending
const HEAT = ['#F1F5F9', '#E0E7FF', '#C7D2FE', '#A5B4FC', '#818CF8', '#4F46E5'];

function heatLevel(amount, thresholds) {
  if (!amount) return 0;
  let level = 1;
  for (const t of thresholds) if (amount > t) level += 1;
  return Math.min(level, HEAT.length - 1);
}

/** Quantile cut points over the non-zero days so one huge day doesn't wash out the rest. */
function quantiles(values) {
  const sorted = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (!sorted.length) return [];
  return [0.25, 0.5, 0.75, 0.9].map((q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]);
}

function SimpleTooltip({ active, payload, label, labelFormatter }) {
  if (!active || !payload?.length) return null;
  const visible = payload.filter((p) => p.value != null);
  if (!visible.length) return null;
  return (
    <div className="min-w-[150px] rounded-xl border border-gray-100 bg-white/95 p-3 text-xs shadow-xl backdrop-blur">
      <p className="mb-1.5 font-bold text-gray-900">{labelFormatter ? labelFormatter(label, payload[0].payload) : label}</p>
      {visible.map((p) => (
        <div key={p.dataKey} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-gray-500">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.stroke || p.color || p.fill }} />{p.name}
          </span>
          <span className="font-semibold tabular-nums text-gray-900">{formatINR(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

// --- Spending pace: running total this month vs last month, with month-end projection ---

export function PacePanel({ insights, loading }) {
  const cumulative = insights?.cumulative;
  const forecast = insights?.forecast;

  const points = useMemo(() => {
    if (!cumulative) return [];
    return cumulative.points.map((p) => {
      const out = { ...p };
      if (forecast && p.day >= forecast.daysElapsed && p.day <= forecast.daysInMonth) {
        out.projected = forecast.spentSoFar + forecast.dailyAverage * (p.day - forecast.daysElapsed);
      }
      return out;
    });
  }, [cumulative, forecast]);

  const delta = useMemo(() => {
    if (!cumulative) return null;
    const lastCurrent = [...cumulative.points].reverse().find((p) => p.current != null);
    if (!lastCurrent) return null;
    const prevAtSameDay = cumulative.points.find((p) => p.day === lastCurrent.day)?.previous;
    if (prevAtSameDay == null) return null;
    return { day: lastCurrent.day, diff: lastCurrent.current - prevAtSameDay };
  }, [cumulative]);

  return (
    <Panel
      title="Spending pace"
      subtitle={cumulative ? `Running total, ${cumulative.currentLabel} vs ${cumulative.previousLabel}` : 'Running total vs last month'}
      action={cumulative && (
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-gray-600">
          <LegendDot color={ACCENT}>This month</LegendDot>
          <LegendDot color="#CBD5E1">Last month</LegendDot>
          {forecast && <LegendDot color={ACCENT} dashed>Projected</LegendDot>}
        </div>
      )}
    >
      {loading ? (
        <Skeleton className="h-[260px]" />
      ) : !cumulative ? (
        <EmptyState>Pick a single month to compare spending pace</EmptyState>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {delta && (
              <div className="rounded-2xl bg-gray-50 p-3">
                <p className="text-[11px] font-medium text-gray-500">vs last month, day {delta.day}</p>
                <p className={cn('mt-1 text-base font-bold tabular-nums', delta.diff > 0 ? 'text-rose-600' : 'text-emerald-600')}>
                  {delta.diff > 0 ? '+' : '-'}{wholeINR(delta.diff)}
                </p>
              </div>
            )}
            {forecast && (
              <>
                <div className="rounded-2xl bg-indigo-50 p-3">
                  <p className="flex items-center gap-1 text-[11px] font-medium text-indigo-600"><Gauge size={12} /> Projected month-end</p>
                  <p className="mt-1 text-base font-bold tabular-nums text-indigo-900">{wholeINR(forecast.projected)}</p>
                </div>
                <div className="rounded-2xl bg-gray-50 p-3">
                  <p className="text-[11px] font-medium text-gray-500">Last month total</p>
                  <p className="mt-1 text-base font-bold tabular-nums text-gray-900">{wholeINR(forecast.lastMonthTotal)}</p>
                </div>
              </>
            )}
          </div>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={points} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey="day" tick={AXIS_TICK} axisLine={false} tickLine={false} dy={6} interval={4} />
                <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={compactINR} width={52} />
                <Tooltip content={<SimpleTooltip labelFormatter={(d) => `Day ${d}`} />} cursor={{ stroke: '#CBD5E1' }} />
                <Line type="monotone" dataKey="previous" name="Last month" stroke="#CBD5E1" strokeWidth={2} dot={false} connectNulls={false} />
                {forecast && (
                  <Line type="linear" dataKey="projected" name="Projected" stroke={ACCENT} strokeWidth={2} strokeDasharray="5 5" dot={false} />
                )}
                <Line type="monotone" dataKey="current" name="This month" stroke={ACCENT} strokeWidth={2.5} dot={false} activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }} connectNulls={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </Panel>
  );
}

// --- Weekday pattern ---

export function WeekdayPanel({ insights, loading }) {
  const weekdays = insights?.weekdays || [];
  const max = Math.max(0, ...weekdays.map((w) => w.average));
  const top = weekdays.find((w) => w.average === max && max > 0);

  return (
    <Panel title="Spending by weekday" subtitle={top ? `You spend the most on ${top.day}s` : 'Average spend per weekday'}>
      {loading ? (
        <Skeleton className="h-[260px]" />
      ) : !top ? (
        <EmptyState>No spending in this period</EmptyState>
      ) : (
        <div className="h-[260px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={weekdays} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={GRID} />
              <XAxis dataKey="day" tick={AXIS_TICK} axisLine={false} tickLine={false} dy={6} />
              <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={compactINR} width={52} />
              <Tooltip
                cursor={{ fill: '#F8FAFC' }}
                content={({ active, payload }) => active && payload?.length ? (
                  <div className="rounded-xl border border-gray-100 bg-white/95 px-3 py-2 text-xs shadow-xl">
                    <p className="font-bold text-gray-900">{payload[0].payload.day}</p>
                    <p className="mt-0.5 tabular-nums text-gray-600">{formatINR(payload[0].payload.average)} average</p>
                    <p className="tabular-nums text-gray-400">{formatINR(payload[0].payload.total)} total</p>
                  </div>
                ) : null}
              />
              <Bar dataKey="average" name="Average" radius={[6, 6, 0, 0]} maxBarSize={34}>
                {weekdays.map((w) => <Cell key={w.day} fill={w.average === max ? ACCENT : '#C7D2FE'} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}

// --- Calendar heatmap ---

function MonthCalendar({ days, thresholds, onDayClick }) {
  // Monday-first grid with leading blanks
  const lead = (days[0].weekday + 6) % 7;
  const cells = [...Array(lead).fill(null), ...days];
  return (
    <div>
      <div className="mb-2 grid grid-cols-7 gap-1.5 text-center text-[10px] font-semibold uppercase tracking-wider text-gray-400">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span key={d}>{d}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-1.5">
        {cells.map((d, i) => d ? (
          <button
            key={d.date}
            disabled={d.future}
            onClick={() => onDayClick?.(d.date)}
            title={`${format(new Date(`${d.date}T00:00:00`), 'EEE d MMM')}: ${formatINR(d.amount)}`}
            className={cn(
              'flex h-12 flex-col items-start justify-between rounded-lg p-1.5 sm:h-14 text-left transition-transform hover:scale-[1.04] hover:ring-2 hover:ring-indigo-300 disabled:cursor-default disabled:opacity-40 disabled:hover:scale-100 disabled:hover:ring-0'
            )}
            style={{ backgroundColor: HEAT[heatLevel(d.amount, thresholds)] }}
          >
            <span className={cn('text-[10px] font-semibold', heatLevel(d.amount, thresholds) >= 4 ? 'text-white/90' : 'text-gray-500')}>
              {Number(d.date.slice(8))}
            </span>
            {d.amount > 0 && (
              <span className={cn('hidden text-[10px] font-bold tabular-nums sm:block', heatLevel(d.amount, thresholds) >= 4 ? 'text-white' : 'text-gray-800')}>
                {compactINR(d.amount)}
              </span>
            )}
          </button>
        ) : <span key={`blank-${i}`} />)}
      </div>
    </div>
  );
}

function YearGrid({ days, thresholds, onDayClick }) {
  // Columns are weeks (Mon-first), rows are weekdays
  const lead = (days[0].weekday + 6) % 7;
  const cells = [...Array(lead).fill(null), ...days];
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return (
    <div className="overflow-x-auto pb-1">
      <div className="flex gap-[3px]">
        {weeks.map((week, wi) => {
          const firstOfMonth = week.find((d) => d && d.date.endsWith('-01'));
          return (
            <div key={wi} className="flex flex-col gap-[3px]">
              <span className="h-3 text-[9px] font-medium text-gray-400">
                {firstOfMonth ? format(new Date(`${firstOfMonth.date}T00:00:00`), 'MMM') : ''}
              </span>
              {Array.from({ length: 7 }, (_, r) => {
                const d = week[r];
                return d ? (
                  <button
                    key={d.date}
                    disabled={d.future}
                    onClick={() => onDayClick?.(d.date)}
                    title={`${format(new Date(`${d.date}T00:00:00`), 'EEE d MMM yyyy')}: ${formatINR(d.amount)}`}
                    className="h-3.5 w-3.5 rounded-[3px] hover:ring-2 hover:ring-indigo-300 disabled:opacity-40"
                    style={{ backgroundColor: HEAT[heatLevel(d.amount, thresholds)] }}
                  />
                ) : <span key={r} className="h-3.5 w-3.5" />;
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function HeatmapPanel({ insights, loading, onDayClick }) {
  const days = insights?.daily || [];
  const thresholds = useMemo(() => quantiles(days.map((d) => d.amount)), [days]);
  const isMonth = insights?.period?.kind === 'month';
  const spendDays = days.filter((d) => d.amount > 0 && !d.future).length;
  const elapsed = days.filter((d) => !d.future).length;
  const busiest = days.reduce((best, d) => (d.amount > (best?.amount || 0) ? d : best), null);

  return (
    <Panel
      title="Daily spending"
      subtitle={elapsed ? `Spent on ${spendDays} of ${elapsed} days${busiest ? ` · busiest ${format(new Date(`${busiest.date}T00:00:00`), 'd MMM')} (${wholeINR(busiest.amount)})` : ''}` : 'Spending per day'}
      action={(
        <div className="flex items-center gap-1.5 text-[10px] font-medium text-gray-400">
          Less
          {HEAT.map((c) => <span key={c} className="h-3 w-3 rounded-[3px]" style={{ backgroundColor: c }} />)}
          More
        </div>
      )}
    >
      {loading ? (
        <Skeleton className="h-[220px]" />
      ) : !days.length ? (
        <EmptyState>No days in this period</EmptyState>
      ) : isMonth || days.length <= 42 ? (
        <MonthCalendar days={days} thresholds={thresholds} onDayClick={onDayClick} />
      ) : (
        <YearGrid days={days} thresholds={thresholds} onDayClick={onDayClick} />
      )}
    </Panel>
  );
}

// --- Accounts comparison ---

export function AccountsPanel({ insights, loading }) {
  const accounts = insights?.accounts || [];
  const max = Math.max(1, ...accounts.flatMap((a) => [a.spent, a.income]));
  return (
    <Panel
      title="By account"
      subtitle="Money in and out of each account"
      action={accounts.length > 0 && (
        <div className="flex items-center gap-3 text-[11px] font-medium text-gray-600">
          <LegendDot color={INCOME}>In</LegendDot>
          <LegendDot color={EXPENSE}>Out</LegendDot>
        </div>
      )}
    >
      {loading ? (
        <Skeleton className="h-[200px]" />
      ) : !accounts.length ? (
        <EmptyState>No account activity in this period</EmptyState>
      ) : (
        <ul className="space-y-4">
          {accounts.map((a) => (
            <li key={a.id}>
              <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: a.color }} />
                  <span className="truncate font-medium text-gray-800">{a.name}</span>
                  {a.last4 && <span className="font-mono text-[11px] text-gray-400">••{a.last4}</span>}
                </span>
                <span className={cn('shrink-0 text-xs font-semibold tabular-nums', a.income - a.spent >= 0 ? 'text-emerald-600' : 'text-rose-600')}>
                  {a.income - a.spent >= 0 ? '+' : '-'}{wholeINR(a.income - a.spent)}
                </span>
              </div>
              <div className="space-y-1">
                {[['income', INCOME], ['spent', EXPENSE]].map(([key, color]) => (
                  <div key={key} className="flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100">
                      <div className="h-full rounded-full" style={{ width: `${(a[key] / max) * 100}%`, backgroundColor: color }} />
                    </div>
                    <span className="w-20 shrink-0 text-right text-[11px] tabular-nums text-gray-500">{wholeINR(a[key])}</span>
                  </div>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

// --- Pending to-pay / to-receive ---

export function PendingPanel({ insights, loading }) {
  const pending = insights?.pending;
  return (
    <Panel
      title="Upcoming"
      subtitle="Pending payments and money owed to you"
      action={(
        <Link to="/transactions?tab=transaction" className="text-xs font-semibold text-indigo-600 hover:underline print:hidden">View all</Link>
      )}
    >
      {loading || !pending ? (
        <Skeleton className="h-[200px]" />
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-rose-50/70 p-3">
              <p className="flex items-center gap-1 text-[11px] font-medium text-rose-600"><ArrowUpRight size={12} /> To pay</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-gray-900">{wholeINR(pending.toPay)}</p>
            </div>
            <div className="rounded-2xl bg-emerald-50/70 p-3">
              <p className="flex items-center gap-1 text-[11px] font-medium text-emerald-600"><ArrowDownLeft size={12} /> To receive</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-gray-900">{wholeINR(pending.toReceive)}</p>
            </div>
          </div>
          {pending.overdueCount > 0 && (
            <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-700">
              {pending.overdueCount} item{pending.overdueCount === 1 ? ' is' : 's are'} past the due date
            </p>
          )}
          {pending.upcoming.length === 0 ? (
            <EmptyState className="min-h-[80px]">Nothing pending</EmptyState>
          ) : (
            <ul className="divide-y divide-gray-100">
              {pending.upcoming.map((t) => (
                <li key={t.id} className="flex items-center gap-3 py-2.5">
                  <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full', t.type === 'to_pay' ? 'bg-rose-50 text-rose-500' : 'bg-emerald-50 text-emerald-500')}>
                    {t.type === 'to_pay' ? <ArrowUpRight size={14} /> : <ArrowDownLeft size={14} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-gray-800">{t.name}</p>
                    <p className={cn('flex items-center gap-1 text-[11px]', t.overdue ? 'font-semibold text-rose-600' : 'text-gray-400')}>
                      <CalendarClock size={11} />
                      {t.dueDate ? `${t.overdue ? 'Overdue · ' : 'Due '}${format(new Date(t.dueDate), 'd MMM')}` : 'No due date'}
                      {t.accountName && <span className="text-gray-400"> · {t.accountName}</span>}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold tabular-nums text-gray-900">{wholeINR(t.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Panel>
  );
}
