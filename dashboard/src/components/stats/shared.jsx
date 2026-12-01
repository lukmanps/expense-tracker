import { cn } from '@/lib/utils';

export const INCOME = '#10B981';
export const EXPENSE = '#F43F5E';
export const ACCENT = '#6366F1';
export const OTHER_COLOR = '#A8A29E';
export const AXIS_TICK = { fontSize: 11, fill: '#94A3B8' };
export const GRID = '#F1F5F9';

// ₹950 · ₹12.5K · ₹1.2L · ₹1.1Cr
export function compactINR(v) {
  const abs = Math.abs(v || 0);
  const sign = v < 0 ? '-' : '';
  if (abs >= 1e7) return `${sign}₹${+(abs / 1e7).toFixed(1)}Cr`;
  if (abs >= 1e5) return `${sign}₹${+(abs / 1e5).toFixed(1)}L`;
  if (abs >= 1e3) return `${sign}₹${+(abs / 1e3).toFixed(1)}K`;
  return `${sign}₹${Math.round(abs)}`;
}

export function wholeINR(v) {
  return `₹${Math.round(Math.abs(v || 0)).toLocaleString('en-IN')}`;
}

export function Panel({ title, subtitle, action, className, children }) {
  return (
    <section className={cn('rounded-3xl border border-gray-100 bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] break-inside-avoid', className)}>
      {(title || action) && (
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-bold text-gray-900">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-gray-500">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Skeleton({ className }) {
  return <div className={cn('animate-pulse rounded-2xl bg-gray-100', className)} />;
}

export function EmptyState({ children, className }) {
  return <div className={cn('flex h-full min-h-[200px] items-center justify-center text-center text-sm text-gray-400', className)}>{children}</div>;
}

export function LegendDot({ color, children, dashed = false }) {
  return (
    <span className="flex items-center gap-1.5">
      {dashed
        ? <span className="w-3 border-t-2 border-dashed" style={{ borderColor: color }} />
        : <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />}
      {children}
    </span>
  );
}

/**
 * Percent change chip. `invert` = an increase is bad (spending).
 */
export function ChangeChip({ current, previous, invert = true, size = 'sm' }) {
  if (!previous) {
    return current > 0 ? <span className="rounded-full bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-600">NEW</span> : null;
  }
  const pct = ((current - previous) / previous) * 100;
  if (!Number.isFinite(pct) || Math.abs(pct) < 0.5) return <span className="text-[10px] font-semibold text-gray-400">±0%</span>;
  const up = pct > 0;
  const bad = invert ? up : !up;
  return (
    <span
      className={cn(
        'rounded-full font-bold tabular-nums',
        size === 'sm' ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]',
        bad ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600'
      )}
    >
      {up ? '▲' : '▼'} {Math.abs(pct).toFixed(0)}%
    </span>
  );
}
