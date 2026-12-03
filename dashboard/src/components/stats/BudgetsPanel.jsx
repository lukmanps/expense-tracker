import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { AlertTriangle, CheckCircle2, Loader2, Pencil, Plus, Target, Trash2, X } from 'lucide-react';
import { adminService } from '../../services/admin.service.js';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { EmptyState, Panel, Skeleton, wholeINR } from './shared.jsx';

/**
 * over: spent > budget · warn: spent ≥ 90% of budget, or spending faster than the month is passing · ok: otherwise
 */
function budgetStatus(spent, amount, monthProgress) {
  const used = amount ? spent / amount : 0;
  if (used > 1) return 'over';
  if (used >= 0.9 || (monthProgress > 0 && monthProgress < 1 && used > monthProgress + 0.1)) return 'warn';
  return 'ok';
}

const STATUS = {
  ok: { bar: 'bg-emerald-500', text: 'text-emerald-700', label: 'On track', Icon: CheckCircle2 },
  warn: { bar: 'bg-amber-500', text: 'text-amber-700', label: 'Watch out', Icon: AlertTriangle },
  over: { bar: 'bg-rose-500', text: 'text-rose-700', label: 'Over budget', Icon: AlertTriangle },
};

function BudgetModal({ userId, budget, categories, takenIds, onClose, onSaved }) {
  const available = categories.filter((c) => c.id === budget?.categoryId || !takenIds.has(c.id));
  const [categoryId, setCategoryId] = useState(budget?.categoryId || available[0]?.id || '');
  const [amount, setAmount] = useState(budget ? String(budget.amount) : '');
  const [saving, setSaving] = useState(false);

  async function save() {
    const value = parseFloat(amount);
    if (!categoryId) return toast.error('Pick a category');
    if (!(value > 0)) return toast.error('Enter a budget greater than 0');
    setSaving(true);
    try {
      await adminService.setBudget(userId, { categoryId, amount: value });
      toast.success(budget ? 'Budget updated' : 'Budget added');
      onSaved();
    } catch (err) {
      toast.error(err.message || 'Could not save budget');
      setSaving(false);
    }
  }

  async function remove() {
    if (!window.confirm('Remove this budget?')) return;
    setSaving(true);
    try {
      await adminService.deleteBudget(userId, budget.id);
      toast.success('Budget removed');
      onSaved();
    } catch (err) {
      toast.error(err.message || 'Could not remove budget');
      setSaving(false);
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border bg-background shadow-2xl animate-in fade-in slide-in-from-bottom-4 duration-200">
        <div className="flex items-center justify-between border-b px-6 py-4">
          <h2 className="text-lg font-bold">{budget ? 'Edit budget' : 'New monthly budget'}</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"><X size={18} /></button>
        </div>
        <div className="space-y-4 px-6 py-5">
          <div className="space-y-1.5">
            <label className="text-sm font-semibold">Category</label>
            <Select value={categoryId} onValueChange={setCategoryId} disabled={Boolean(budget)}>
              <SelectTrigger><SelectValue placeholder="Choose a category" /></SelectTrigger>
              <SelectContent>
                {available.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    <span className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: c.color }} />{c.name}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-semibold">Monthly limit (₹)</label>
            <Input
              type="number"
              min="1"
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') save(); }}
              placeholder="e.g. 8000"
              autoFocus
            />
            <p className="text-xs text-muted-foreground">Applies to every month until you change it.</p>
          </div>
        </div>
        <div className="flex gap-2 border-t px-6 py-4">
          {budget && (
            <Button variant="ghost" onClick={remove} disabled={saving} className="text-rose-600 hover:bg-rose-50 hover:text-rose-700">
              <Trash2 size={15} className="mr-1.5" /> Remove
            </Button>
          )}
          <Button variant="outline" className="ml-auto" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving}>
            {saving && <Loader2 size={15} className="mr-1.5 animate-spin" />} Save
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default function BudgetsPanel({ userId, month, reloadKey, onDrill }) {
  const [data, setData] = useState(null);
  const [categories, setCategories] = useState([]);
  const [modal, setModal] = useState(null); // { budget? }
  const [error, setError] = useState(false);

  async function load() {
    try {
      setError(false);
      setData(await adminService.userBudgets(userId, month));
    } catch {
      setError(true);
      setData(null);
    }
  }

  useEffect(() => { setData(null); load(); }, [userId, month, reloadKey]);
  useEffect(() => {
    adminService.userCategories(userId)
      .then((r) => setCategories((r.categories || []).filter((c) => c.type === 'expense')))
      .catch(() => {});
  }, [userId]);

  const items = data?.items || [];
  const takenIds = new Set(items.map((b) => b.categoryId));
  const overall = data?.totalBudget ? data.totalSpent / data.totalBudget : 0;
  const overallStatus = budgetStatus(data?.totalSpent || 0, data?.totalBudget || 0, data?.monthProgress || 0);

  return (
    <Panel
      title="Budgets"
      subtitle={data ? `Monthly limits · ${data.month}` : 'Monthly limits per category'}
      action={(
        <Button size="sm" variant="outline" className="gap-1.5 print:hidden" onClick={() => setModal({})} disabled={!categories.length}>
          <Plus size={14} /> Add budget
        </Button>
      )}
    >
      {error ? (
        <EmptyState className="min-h-[120px]">Budgets couldn&apos;t be loaded. The budgets table may not be migrated yet.</EmptyState>
      ) : !data ? (
        <Skeleton className="h-[140px]" />
      ) : items.length === 0 ? (
        <div className="flex min-h-[120px] flex-col items-center justify-center gap-2 text-center">
          <Target size={28} className="text-indigo-300" />
          <p className="text-sm font-semibold text-gray-700">No budgets yet</p>
          <p className="max-w-sm text-xs text-gray-500">Set a monthly limit for a category to see how much is left and get warned before you overspend.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl bg-gray-50 px-4 py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm text-gray-600">
                <span className="text-lg font-bold tabular-nums text-gray-900">{wholeINR(data.totalSpent)}</span> of {wholeINR(data.totalBudget)} budgeted
              </p>
              <p className={cn('text-xs font-semibold', STATUS[overallStatus].text)}>
                {data.totalBudget - data.totalSpent >= 0
                  ? `${wholeINR(data.totalBudget - data.totalSpent)} left`
                  : `${wholeINR(data.totalSpent - data.totalBudget)} over`}
              </p>
            </div>
            <div className="relative mt-2 h-2 overflow-hidden rounded-full bg-gray-200">
              <div className={cn('h-full rounded-full', STATUS[overallStatus].bar)} style={{ width: `${Math.min(overall * 100, 100)}%` }} />
              {data.monthProgress > 0 && data.monthProgress < 1 && (
                <div className="absolute top-0 h-full w-0.5 bg-gray-700/60" style={{ left: `${data.monthProgress * 100}%` }} title="Today" />
              )}
            </div>
            {data.monthProgress > 0 && data.monthProgress < 1 && (
              <p className="mt-1.5 text-[11px] text-gray-400">The dark tick marks how much of the month has passed.</p>
            )}
          </div>

          <ul className="grid gap-x-8 gap-y-3 md:grid-cols-2 xl:grid-cols-3">
            {items.map((b) => {
              const status = budgetStatus(b.spent, b.amount, data.monthProgress);
              const S = STATUS[status];
              const used = b.amount ? (b.spent / b.amount) * 100 : 0;
              return (
                <li key={b.id} className="group">
                  <div className="mb-1.5 flex items-center justify-between gap-3">
                    <button
                      onClick={() => onDrill?.({ categoryId: b.categoryId })}
                      className="flex min-w-0 items-center gap-2 text-left text-sm font-medium text-gray-800 hover:text-indigo-600"
                      title="See these expenses"
                    >
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: b.category.color }} />
                      <span className="truncate">{b.category.name}</span>
                    </button>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className={cn('flex items-center gap-1 text-[11px] font-semibold', S.text)}>
                        <S.Icon size={12} /> {S.label}
                      </span>
                      <button
                        onClick={() => setModal({ budget: b })}
                        className="rounded-md p-1 text-gray-300 opacity-0 transition-opacity hover:bg-gray-100 hover:text-gray-600 group-hover:opacity-100 print:hidden"
                        title="Edit budget"
                      >
                        <Pencil size={13} />
                      </button>
                    </div>
                  </div>
                  <div className="relative h-2 overflow-hidden rounded-full bg-gray-100">
                    <div className={cn('h-full rounded-full transition-all duration-500', S.bar)} style={{ width: `${Math.min(used, 100)}%` }} />
                    {data.monthProgress > 0 && data.monthProgress < 1 && (
                      <div className="absolute top-0 h-full w-0.5 bg-gray-700/50" style={{ left: `${data.monthProgress * 100}%` }} />
                    )}
                  </div>
                  <div className="mt-1 flex justify-between text-[11px] tabular-nums text-gray-500">
                    <span>{wholeINR(b.spent)} of {wholeINR(b.amount)} · {used.toFixed(0)}%</span>
                    <span>{b.amount - b.spent >= 0 ? `${wholeINR(b.amount - b.spent)} left` : `${wholeINR(b.spent - b.amount)} over`}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {modal && (
        <BudgetModal
          userId={userId}
          budget={modal.budget}
          categories={categories}
          takenIds={takenIds}
          onClose={() => setModal(null)}
          onSaved={() => { setModal(null); load(); }}
        />
      )}
    </Panel>
  );
}
