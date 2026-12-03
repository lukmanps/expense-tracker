import { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { adminService } from '../../services/admin.service.js';
import { formatINR } from '../ui/AmountDisplay.jsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { AXIS_TICK, ChangeChip, EmptyState, GRID, Panel, Skeleton, compactINR, wholeINR } from './shared.jsx';

const RANGES = [6, 12, 24];
const QUICK_PICKS = 6;
const pad = (n) => String(n).padStart(2, '0');

/** First and last calendar day of a "YYYY-MM" key. */
function monthBounds(key) {
  const [y, m] = key.split('-').map(Number);
  return { from: `${key}-01`, to: `${key}-${pad(new Date(y, m, 0).getDate())}` };
}

function TrendTooltip({ active, payload, average }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  const diff = average ? ((row.amount - average) / average) * 100 : null;
  return (
    <div className="min-w-[150px] rounded-xl border border-gray-100 bg-white/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
      <p className="font-bold text-gray-900">{row.fullLabel}</p>
      <p className="mt-0.5 font-semibold tabular-nums text-gray-800">{formatINR(row.amount)}</p>
      {diff != null && row.amount > 0 && (
        <p className="tabular-nums text-gray-400">{diff >= 0 ? '+' : ''}{diff.toFixed(0)}% vs average</p>
      )}
      <p className="mt-1.5 text-[10px] text-gray-400">Click to see these expenses</p>
    </div>
  );
}

function Stat({ label, value, children }) {
  return (
    <div className="min-w-0 rounded-xl bg-gray-50 px-3 py-2">
      <p className="truncate text-[11px] font-medium text-gray-500">{label}</p>
      <div className="mt-0.5 flex items-center gap-1.5">
        <span className="truncate text-base font-bold tabular-nums text-gray-900">{value}</span>
        {children}
      </div>
    </div>
  );
}

/**
 * One expense category's spending month by month, with its average and the best/worst month.
 */
export default function CategoryTrendPanel({ userId, accountId, onDrill, className }) {
  const [months, setMonths] = useState(12);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [categoryId, setCategoryId] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    adminService.userCategoryMonthly(userId, months, accountId)
      .then((d) => { if (!cancelled) setData(d); })
      .catch(() => { if (!cancelled) setData(null); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [userId, months, accountId]);

  const categories = data?.categories || [];
  // Keep the chosen category when the range changes; fall back to the biggest one
  const selected = categories.find((c) => c.categoryId === categoryId) || categories[0] || null;

  const rows = useMemo(() => {
    if (!data || !selected) return [];
    return data.months.map((m, i) => ({
      key: m.key,
      label: `${m.month} '${String(m.year).slice(2)}`,
      fullLabel: `${m.month} ${m.year}`,
      amount: selected.values[i] || 0,
    }));
  }, [data, selected]);

  // Average over completed months, so a half-finished current month doesn't drag it down
  const completed = rows.slice(0, -1);
  const average = completed.length ? completed.reduce((s, r) => s + r.amount, 0) / completed.length : 0;
  const peak = rows.reduce((best, r) => (r.amount > (best?.amount || 0) ? r : best), null);
  const current = rows[rows.length - 1];
  const previous = rows[rows.length - 2];
  const color = selected?.color || '#6366F1';

  return (
    <Panel
      className={className}
      title="Category by month"
      subtitle={selected ? `How much went to ${selected.name} each month · click a bar to open it` : 'Monthly spending for one category'}
      action={(
        <div className="flex items-center gap-2 print:hidden">
          {categories.length > 0 && (
            <Select value={selected?.categoryId || ''} onValueChange={setCategoryId}>
              <SelectTrigger className="h-8 w-[180px] rounded-lg border-gray-200 bg-white text-xs shadow-sm">
                <SelectValue placeholder="Choose a category" />
              </SelectTrigger>
              <SelectContent>
                {categories.map((c) => (
                  <SelectItem key={c.categoryId} value={c.categoryId}>
                    <span className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: c.color }} />
                      {c.name}
                      <span className="text-gray-400">· {compactINR(c.total)}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <div className="flex rounded-lg border border-gray-200 bg-white p-0.5 shadow-sm">
            {RANGES.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setMonths(r)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-semibold transition-colors',
                  months === r ? 'bg-gray-900 text-white' : 'text-gray-500 hover:text-gray-900'
                )}
              >
                {r}M
              </button>
            ))}
          </div>
        </div>
      )}
    >
      {loading && !data ? (
        <Skeleton className="h-[300px]" />
      ) : !selected ? (
        <EmptyState>No expenses in the last {months} months</EmptyState>
      ) : (
        <>
          {/* Quick picks: the biggest categories in this range */}
          <div className="mb-3 flex flex-wrap gap-1.5 print:hidden">
            {categories.slice(0, QUICK_PICKS).map((c) => {
              const active = c.categoryId === selected.categoryId;
              return (
                <button
                  key={c.categoryId}
                  type="button"
                  onClick={() => setCategoryId(c.categoryId)}
                  className={cn(
                    'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                    active ? 'border-transparent text-gray-900' : 'border-gray-200 text-gray-500 hover:bg-gray-50 hover:text-gray-800'
                  )}
                  style={active ? { backgroundColor: `${c.color}22`, boxShadow: `inset 0 0 0 1px ${c.color}55` } : undefined}
                >
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: c.color }} />
                  {c.name}
                </button>
              );
            })}
          </div>

          <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-4">
            <Stat label={`Total · ${months} months`} value={wholeINR(selected.total)} />
            <Stat label="Monthly average" value={wholeINR(average)} />
            <Stat label="Highest month" value={peak ? wholeINR(peak.amount) : '—'}>
              {peak && <span className="truncate text-[11px] text-gray-400">{peak.fullLabel}</span>}
            </Stat>
            <Stat label={`This month (${current?.fullLabel || ''})`} value={wholeINR(current?.amount)}>
              {previous && <ChangeChip current={current.amount} previous={previous.amount} />}
            </Stat>
          </div>

          <div className={cn('h-[240px] transition-opacity', loading && 'opacity-50')}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey="label" tick={AXIS_TICK} axisLine={false} tickLine={false} dy={8} interval="preserveStartEnd" />
                <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={compactINR} width={56} />
                <Tooltip content={<TrendTooltip average={average} />} cursor={{ fill: '#F8FAFC' }} />
                {average > 0 && (
                  <ReferenceLine
                    y={average}
                    stroke="#94A3B8"
                    strokeDasharray="4 4"
                    ifOverflow="extendDomain"
                    label={{ value: `Avg ${compactINR(average)}`, position: 'insideTopRight', fill: '#64748B', fontSize: 10, fontWeight: 600 }}
                  />
                )}
                <Bar
                  dataKey="amount"
                  name={selected.name}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={40}
                  className="cursor-pointer"
                  onClick={(d) => d?.key && onDrill?.({ categoryId: selected.categoryId, ...monthBounds(d.key) })}
                >
                  {rows.map((r, i) => (
                    <Cell key={r.key} fill={color} fillOpacity={i === rows.length - 1 ? 1 : 0.45} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex items-center gap-4 text-[11px] text-gray-500">
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ backgroundColor: color }} />This month</span>
            <span className="flex items-center gap-1.5"><span className="w-3 border-t border-dashed border-slate-400" />Average of completed months</span>
          </div>
        </>
      )}
    </Panel>
  );
}
