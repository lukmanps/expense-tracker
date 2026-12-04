import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { createPortal } from 'react-dom';
import {
  Wallet, TrendingDown, Loader2,
  ArrowUpRight, ArrowDownLeft, ArrowLeftRight,
  PieChart as PieChartIcon, Plus, Pencil, Trash2, X, Star, Lock, CheckCircle2,
  Banknote, Landmark, CreditCard, PiggyBank, Receipt,
} from 'lucide-react';
import {
  BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, AreaChart, Area
} from 'recharts';
import { format } from 'date-fns';
import { toast } from 'sonner';
import dayjs from 'dayjs';
import { adminService } from '../services/admin.service.js';
import useAdminStore from '../store/useAdminStore.js';
import useAuthStore from '../store/useAuthStore.js';
import { formatINR } from '../components/ui/AmountDisplay.jsx';
import { compactINR } from '../components/stats/shared.jsx';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import DateFilter, { buildFilter } from '../components/ui/DateFilter.jsx';
import { cn } from '@/lib/utils';

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-[140px] rounded-xl border border-gray-100 bg-white/95 p-3 text-xs shadow-xl backdrop-blur">
      <p className="mb-1.5 font-bold text-gray-900">{label}</p>
      {payload.map((p) => (
        <div key={p.name} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-gray-500">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.stroke || p.color || p.fill }} />{p.name}
          </span>
          <span className="font-semibold tabular-nums text-gray-900">{formatINR(p.value)}</span>
        </div>
      ))}
    </div>
  );
};

function filterToParams(filter) {
  if (!filter) return { month: dayjs().format('YYYY-MM') };
  if (filter.mode === 'range') {
    return { startDate: filter.startDate, endDate: filter.endDate };
  }
  return { month: filter.month };
}

const ACCOUNT_TYPES = ['cash', 'bank', 'card', 'wallet', 'savings'];
const PRESET_COLORS = ['#6366f1', '#22c55e', '#f59e0b', '#f43f5e', '#06b6d4', '#a855f7', '#ec4899', '#14b8a6'];
const TYPE_ICONS = { cash: Banknote, bank: Landmark, card: CreditCard, wallet: Wallet, savings: PiggyBank };

// Soft pastel chart colours, matching the stats page
const P_INCOME = '#7FC8A0';
const P_EXPENSE = '#EE9B9B';
const P_ACCENT = '#A99FEA';

/** One figure in the stats strip. */
function Stat({ label, value, dot, children }) {
  return (
    <div className="min-w-0 px-4 py-3">
      <p className="flex items-center gap-1.5 text-[11px] font-medium text-gray-500">
        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: dot }} />
        {label}
      </p>
      <p className="mt-1 truncate text-lg font-semibold tracking-tight tabular-nums text-gray-900">{value}</p>
      {children && <p className="truncate text-[11px] text-gray-400">{children}</p>}
    </div>
  );
}

function Section({ title, subtitle, action, className, children }) {
  return (
    <section className={cn('rounded-xl border border-gray-100 bg-white p-4', className)}>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
          {subtitle && <p className="text-xs text-gray-400">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

// formatINR drops the sign, so negative balances need it put back
const signedINR = (v) => `${v < 0 ? '−' : ''}${formatINR(v)}`;

/** Compact account tile: type icon, name and identifiers; click to filter the page to it. */
function AccountCard({ acc, active, onSelect, onEdit, onDelete }) {
  const c = acc.color || '#6366f1';
  const TypeIcon = TYPE_ICONS[acc.type] || Wallet;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => { if (e.key === 'Enter') onSelect(); }}
      className={cn(
        'group relative cursor-pointer rounded-xl border bg-white px-3.5 py-3 transition-all',
        active ? 'border-transparent' : 'border-gray-100 hover:border-gray-200 hover:shadow-sm'
      )}
      style={active ? { boxShadow: `0 0 0 1.5px ${c}, 0 4px 12px -4px ${c}40` } : undefined}
    >
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: `${c}1A`, color: c }}>
          <TypeIcon size={15} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 text-[13px] font-semibold text-gray-900" title={acc.name}>
            <span className="truncate">{acc.name}</span>
            {acc.isDefault && <Star size={10} className="shrink-0 fill-amber-300 text-amber-300" title="Default account" />}
            {acc.hasStatementPassword && <Lock size={10} className="shrink-0 text-gray-300" title="Statement password saved" />}
          </p>
          <p className="truncate text-[11px] capitalize text-gray-400">
            {acc.type || 'cash'}{acc.last4 ? ` · ••${acc.last4}` : ''}
          </p>
        </div>
        <span className={cn('shrink-0 text-[13px] font-semibold tabular-nums', (acc.balance ?? 0) < 0 ? 'text-rose-600' : 'text-gray-900')}>
          {signedINR(acc.balance ?? 0)}
        </span>
        <div className="flex shrink-0 items-center opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100" onClick={(e) => e.stopPropagation()}>
          <button onClick={onEdit} className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-800" title="Edit account"><Pencil size={12} /></button>
          {onDelete && (
            <button onClick={onDelete} className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-rose-600" title="Delete account"><Trash2 size={12} /></button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AccountPage() {
  const { userId: routeUserId } = useParams();
  const currentUser = useAuthStore((s) => s.user);
  const userId = currentUser?.isAdmin ? routeUserId : (currentUser?.id || routeUserId);
  const getAccount = useAdminStore((s) => s.getAccount);
  const getAccountColor = useAdminStore((s) => s.getAccountColor);
  const refreshAccounts = useAdminStore((s) => s.refreshAccounts);
  const selectedAccountId = useAdminStore((s) => s.selectedAccountId);
  const setSelectedAccount = useAdminStore((s) => s.setSelectedAccount);
  const selectedSubAccountId = useAdminStore((s) => s.selectedSubAccountId);
  const setSelectedSubAccount = useAdminStore((s) => s.setSelectedSubAccount);
  const account = getAccount(userId);
  const subAccounts = account?.accounts || [];
  const color = getAccountColor(userId) || '#5b72ee';

  useEffect(() => {
    if (userId && selectedAccountId !== userId) {
      setSelectedAccount(userId);
    }
  }, [userId]);

  const [filter, setFilter] = useState(() =>
    buildFilter('quick', { value: 'this_month', label: 'This Month' })
  );
  const [summary, setSummary] = useState(null);
  const [monthly, setMonthly] = useState([]);
  const [weekly, setWeekly] = useState([]);
  const [topExpenses, setTopExpenses] = useState([]);
  const [loading, setLoading] = useState(true);

  const [accModal, setAccModal] = useState(null); // null | { mode: 'create'|'edit', item?: obj }
  const [accForm, setAccForm] = useState({ name: '', type: 'bank', last4: '', initialBalance: '0', color: '#6366f1', isDefault: false, statementPassword: '', removePassword: false });
  const [showPasswordInput, setShowPasswordInput] = useState(false);
  const [savingAcc, setSavingAcc] = useState(false);

  useEffect(() => {
    loadAll();
  }, [userId, filter, selectedSubAccountId]);

  async function loadAll() {
    setLoading(true);
    try {
      const params = filterToParams(filter);
      const accFilter = selectedSubAccountId !== 'all' ? selectedSubAccountId : undefined;
      const [sum, mon, wk, top] = await Promise.all([
        adminService.userSummary(userId, params.month || '', params.startDate, params.endDate, accFilter),
        adminService.userMonthly(userId, 12, accFilter),
        adminService.userWeekly(userId, accFilter),
        adminService.userTopExpenses(userId, 5, params.month || '', params.startDate, params.endDate, accFilter),
      ]);
      setSummary(sum);
      setMonthly(mon);
      setWeekly(wk);
      setTopExpenses(top);
    } catch {
      toast.error('Failed to load account data');
    } finally {
      setLoading(false);
    }
  }

  function openCreateAccount() {
    setAccForm({
      name: '',
      type: 'bank',
      last4: '',
      initialBalance: '0',
      color: PRESET_COLORS[subAccounts.length % PRESET_COLORS.length],
      isDefault: subAccounts.length === 0,
      statementPassword: '',
      removePassword: false,
    });
    setShowPasswordInput(false);
    setAccModal({ mode: 'create' });
  }

  function openEditAccount(item) {
    setAccForm({
      name: item.name,
      type: item.type || 'cash',
      last4: item.last4 || '',
      initialBalance: String(item.initialBalance ?? 0),
      color: item.color || '#6366f1',
      isDefault: Boolean(item.isDefault),
      statementPassword: '',
      removePassword: false,
    });
    setShowPasswordInput(false);
    setAccModal({ mode: 'edit', item });
  }

  async function handleSaveAccount(e) {
    e.preventDefault();
    if (!accForm.name.trim()) {
      toast.error('Account name is required');
      return;
    }
    const cleanLast4 = accForm.last4.trim();
    if (cleanLast4 && !/^\d{4}$/.test(cleanLast4)) {
      toast.error('Last 4 digits must be exactly 4 numbers');
      return;
    }
    setSavingAcc(true);
    try {
      const payload = {
        name: accForm.name.trim(),
        type: accForm.type,
        last4: cleanLast4 || null,
        initialBalance: parseFloat(accForm.initialBalance) || 0,
        color: accForm.color,
        isDefault: accForm.isDefault,
        // Write-only: only sent when changed; the saved password is never loaded back into the form
        ...(accForm.removePassword
          ? { statementPassword: null }
          : accForm.statementPassword
            ? { statementPassword: accForm.statementPassword }
            : {}),
      };
      if (accModal.mode === 'edit') {
        await adminService.updateAccount(userId, accModal.item.id, payload);
        toast.success('Account updated');
      } else {
        await adminService.createAccount(userId, payload);
        toast.success('Account created');
      }
      await refreshAccounts();
      await loadAll();
      setAccModal(null);
    } catch (err) {
      toast.error(err.message || 'Failed to save account');
    } finally {
      setSavingAcc(false);
    }
  }

  async function handleDeleteAccount(item) {
    if (subAccounts.length <= 1) {
      toast.error('Customer must have at least one account');
      return;
    }
    if (!window.confirm(`Delete account "${item.name}" and its transactions?`)) return;
    try {
      await adminService.deleteAccount(userId, item.id);
      if (selectedSubAccountId === item.id) setSelectedSubAccount('all');
      await refreshAccounts();
      await loadAll();
      toast.success('Account deleted');
    } catch (err) {
      toast.error(err.message || 'Failed to delete account');
    }
  }

  const selectedSub = subAccounts.find((a) => a.id === selectedSubAccountId);
  const periodLabel = filter?.label || summary?.month || 'this period';
  const spentPct = summary?.monthIncome > 0 ? (summary.monthExpense / summary.monthIncome) * 100 : null;
  const weekMax = Math.max(0, ...weekly.map((d) => d.amount || 0));

  const QUICK_LINKS = [
    { label: 'Expenses', to: `/accounts/${userId}/expenses`, icon: ArrowUpRight },
    { label: 'Income', to: `/accounts/${userId}/income`, icon: ArrowDownLeft },
    { label: 'Transactions', to: `/accounts/${userId}/transactions`, icon: ArrowLeftRight },
    { label: 'Stats', to: `/accounts/${userId}/stats`, icon: PieChartIcon },
  ];

  return (
    <div className="space-y-3 animate-in fade-in duration-300">
      {/* Header */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-base font-semibold" style={{ backgroundColor: `${color}1A`, color }}>
            {account?.name?.charAt(0).toUpperCase() || '?'}
          </div>
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 truncate text-lg font-semibold tracking-tight text-gray-900">
              {account?.name || 'Account'}
              {currentUser?.isAdmin && <span className="rounded-full bg-[#E3F4EA] px-1.5 py-0.5 text-[10px] font-semibold text-[#3B7A57]">Active</span>}
            </h1>
            <p className="truncate text-xs text-gray-400">
              {account?.phone}{account?.email ? ` · ${account.email}` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <nav className="flex items-center gap-0.5 rounded-lg border border-gray-100 bg-white p-0.5">
            {QUICK_LINKS.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                title={l.label}
                className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-gray-500 transition-colors hover:bg-gray-50 hover:text-gray-900"
              >
                <l.icon size={13} />
                <span className="hidden xl:inline">{l.label}</span>
              </Link>
            ))}
          </nav>
        </div>
      </header>

      {/* Accounts */}
      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-gray-500">
            {subAccounts.length} account{subAccounts.length === 1 ? '' : 's'}
            {selectedSub && <span className="text-gray-400"> · filtered to {selectedSub.name}</span>}
          </p>
          <div className="flex items-center gap-1">
            {selectedSubAccountId !== 'all' && (
              <button onClick={() => setSelectedSubAccount('all')} className="rounded-md px-2 py-1 text-xs font-medium text-gray-500 hover:bg-gray-100 hover:text-gray-900">Show all</button>
            )}
            <button onClick={openCreateAccount} className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-[#7266BF] hover:bg-[#F4F2FD]">
              <Plus size={13} /> Add
            </button>
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-[repeat(auto-fill,minmax(230px,1fr))]">
          {subAccounts.map((acc) => {
            const active = selectedSubAccountId === acc.id;
            return (
              <AccountCard
                key={acc.id}
                acc={acc}
                active={active}
                onSelect={() => setSelectedSubAccount(active ? 'all' : acc.id)}
                onEdit={() => openEditAccount(acc)}
                onDelete={subAccounts.length > 1 ? () => handleDeleteAccount(acc) : null}
              />
            );
          })}
        </div>
      </div>

      {/* Period filter */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3">
        <p className="text-sm font-semibold text-gray-900">
          Activity <span className="text-xs font-normal text-gray-400">· {selectedSub ? selectedSub.name : 'all accounts'}</span>
        </p>
        <DateFilter filter={filter} onChange={setFilter} variant="inline" />
      </div>

      {loading ? (
        <div className="space-y-3">
          <div className="h-[72px] animate-pulse rounded-xl bg-gray-100" />
          <div className="grid gap-3 lg:grid-cols-5">
            <div className="h-[240px] animate-pulse rounded-xl bg-gray-100 lg:col-span-3" />
            <div className="h-[240px] animate-pulse rounded-xl bg-gray-100 lg:col-span-2" />
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-gray-100 bg-gray-100 lg:grid-cols-4 [&>*]:bg-white">
            <Stat label="Balance · all time" dot="#B9B0EE" value={signedINR(summary?.balance || 0)}>
              {selectedSub ? selectedSub.name : 'All accounts'}
            </Stat>
            <Stat label="Income" dot={P_INCOME} value={formatINR(summary?.monthIncome || 0)}>
              {summary?.monthTransfersIn > 0 ? `incl. ${formatINR(summary.monthTransfersIn)} transfers in` : periodLabel}
            </Stat>
            <Stat label="Expenses" dot={P_EXPENSE} value={formatINR(summary?.monthExpense || 0)}>
              {summary?.monthTransfersOut > 0
                ? `incl. ${formatINR(summary.monthTransfersOut)} transfers out`
                : spentPct != null ? `${spentPct.toFixed(0)}% of income` : periodLabel}
            </Stat>
            <Stat label="Pending" dot="#F3C79B" value={formatINR((summary?.pendingToPay || 0) + (summary?.pendingToReceive || 0))}>
              Pay {formatINR(summary?.pendingToPay || 0)} · Get {formatINR(summary?.pendingToReceive || 0)}
            </Stat>
          </div>

          <div className="grid gap-3 lg:grid-cols-5">
            <Section
              title="12-month trend"
              subtitle="Income vs expenses"
              className="lg:col-span-3"
              action={(
                <div className="flex items-center gap-3 text-[11px] text-gray-500">
                  <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: P_INCOME }} />Income</span>
                  <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: P_EXPENSE }} />Expense</span>
                </div>
              )}
            >
              <div className="h-[190px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="accIncomeGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={P_INCOME} stopOpacity={0.35} />
                        <stop offset="100%" stopColor={P_INCOME} stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="accExpenseGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={P_EXPENSE} stopOpacity={0.3} />
                        <stop offset="100%" stopColor={P_EXPENSE} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="#F1F5F9" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} dy={8} />
                    <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} tickFormatter={compactINR} width={52} />
                    <Tooltip content={<CustomTooltip />} cursor={{ stroke: '#E2E8F0' }} />
                    <Area type="monotone" dataKey="income" name="Income" stroke={P_INCOME} fill="url(#accIncomeGrad)" strokeWidth={2.5} dot={false} activeDot={{ r: 4, stroke: '#fff', strokeWidth: 2 }} />
                    <Area type="monotone" dataKey="expense" name="Expense" stroke={P_EXPENSE} fill="url(#accExpenseGrad)" strokeWidth={2.5} dot={false} activeDot={{ r: 4, stroke: '#fff', strokeWidth: 2 }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Section>

            <Section title="Last 7 days" subtitle="Daily spending" className="lg:col-span-2">
              <div className="h-[190px]">
                {weekMax > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={weekly} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="#F1F5F9" />
                      <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} dy={8} />
                      <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} tickFormatter={compactINR} width={48} />
                      <Tooltip content={<CustomTooltip />} cursor={{ fill: '#F8FAFC', radius: 6 }} />
                      <Bar dataKey="amount" name="Spent" radius={[6, 6, 0, 0]} maxBarSize={30}>
                        {weekly.map((d, i) => <Cell key={d.day ?? i} fill={i === weekly.length - 1 ? P_ACCENT : '#DCD7F7'} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full flex-col items-center justify-center text-gray-400">
                    <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-[#F4F2FD] text-[#7266BF]"><TrendingDown size={18} /></span>
                    <p className="text-sm font-medium">No spending in the last 7 days</p>
                  </div>
                )}
              </div>
            </Section>
          </div>

          <Section title="Top expenses" subtitle={periodLabel}>
            {topExpenses.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-6 text-gray-400">
                <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-[#FDF1F1] text-[#B5615F]"><Receipt size={18} /></span>
                <p className="text-sm font-medium">No expenses this period</p>
              </div>
            ) : (
              <ol className="grid gap-x-8 gap-y-0.5 md:grid-cols-2">
                {topExpenses.map((e, i) => (
                  <li key={e.id} className="flex items-center gap-3 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-gray-50">
                    <span className={cn(
                      'flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[11px] font-semibold tabular-nums',
                      'bg-gray-50 text-gray-500'
                    )}>
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-3">
                        <span className="truncate text-[13px] font-medium text-gray-900" title={e.name}>{e.name}</span>
                        <span className="shrink-0 text-[13px] font-semibold tabular-nums text-gray-900">{formatINR(e.amount)}</span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-gray-400">
                        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: e.color || '#A8A29E' }} />
                        <span className="truncate">{e.categoryName}</span>
                        <span>· {format(new Date(e.date), 'd MMM yyyy')}</span>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Section>
        </>
      )}

      {accModal && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl border shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto animate-in fade-in slide-in-from-bottom-4 duration-200">
            <div className="flex items-center justify-between px-6 py-4 border-b">
              <h3 className="text-lg font-bold text-gray-900">
                {accModal.mode === 'edit' ? 'Edit Account' : 'Add Account'}
              </h3>
              <button onClick={() => setAccModal(null)} className="p-1.5 text-gray-400 hover:text-gray-700">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveAccount} className="p-6 space-y-4">
              {/* Live preview */}
              <div className="pointer-events-none">
                <AccountCard
                  acc={{
                    name: accForm.name.trim() || 'Account name',
                    type: accForm.type,
                    last4: /^\d{4}$/.test(accForm.last4) ? accForm.last4 : null,
                    color: accForm.color,
                    isDefault: accForm.isDefault,
                  }}
                  onSelect={() => {}}
                  onEdit={() => {}}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 block">Account Name</label>
                <Input
                  value={accForm.name}
                  onChange={(e) => setAccForm({ ...accForm, name: e.target.value })}
                  placeholder="e.g. HDFC Bank, Cash, Savings"
                  autoFocus
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 block">Type</label>
                  <Select value={accForm.type} onValueChange={(v) => setAccForm({ ...accForm, type: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {ACCOUNT_TYPES.map((t) => (
                        <SelectItem key={t} value={t} className="capitalize">{t}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 block">Last 4 Digits</label>
                  <Input
                    maxLength={4}
                    value={accForm.last4}
                    onChange={(e) => setAccForm({ ...accForm, last4: e.target.value.replace(/\D/g, '') })}
                    placeholder="e.g. 3454"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 block">Opening Bal.</label>
                  <Input
                    type="number"
                    step="any"
                    value={accForm.initialBalance}
                    onChange={(e) => setAccForm({ ...accForm, initialBalance: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 block">Color</label>
                <div className="flex flex-wrap gap-2.5">
                  {PRESET_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAccForm({ ...accForm, color: c })}
                      className={cn('h-7 w-7 rounded-full transition-transform hover:scale-110', accForm.color === c && 'scale-110 ring-2 ring-offset-2')}
                      style={{ backgroundColor: c, '--tw-ring-color': c }}
                      title={c}
                    />
                  ))}
                </div>
              </div>
              {(accForm.type === 'bank' || accForm.type === 'card' || accForm.type === 'savings') && (
                <div className="rounded-xl border border-gray-100 bg-gray-50/70 p-3">
                  <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">
                    <Lock size={12} /> Statement PDF password
                  </label>
                  <p className="mb-2 text-[11px] text-gray-500">
                    Used to open this account&apos;s password-protected statements, whether uploaded or synced from Gmail. Stored encrypted.
                  </p>
                  {accModal?.item?.hasStatementPassword && !showPasswordInput && !accForm.removePassword ? (
                    <div className="flex items-center gap-2 text-sm">
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-600"><CheckCircle2 size={14} /> Saved</span>
                      <button type="button" onClick={() => setShowPasswordInput(true)} className="text-xs font-semibold text-primary hover:underline">Change</button>
                      <button type="button" onClick={() => setAccForm({ ...accForm, removePassword: true, statementPassword: '' })} className="text-xs font-semibold text-red-500 hover:underline">Remove</button>
                    </div>
                  ) : accForm.removePassword ? (
                    <div className="flex items-center gap-2 text-sm text-gray-600">
                      Password will be removed when you save.
                      <button type="button" onClick={() => setAccForm({ ...accForm, removePassword: false })} className="text-xs font-semibold text-primary hover:underline">Undo</button>
                    </div>
                  ) : (
                    <Input
                      type="password"
                      autoComplete="new-password"
                      value={accForm.statementPassword}
                      onChange={(e) => setAccForm({ ...accForm, statementPassword: e.target.value })}
                      placeholder={accModal?.item?.hasStatementPassword ? 'Enter a new password' : 'e.g. your DOB as DDMMYYYY'}
                    />
                  )}
                </div>
              )}
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={accForm.isDefault}
                  onChange={(e) => setAccForm({ ...accForm, isDefault: e.target.checked })}
                  className="w-4 h-4 accent-primary rounded"
                />
                <span className="text-sm font-medium text-gray-700">Set as default account</span>
              </label>
              <div className="flex gap-3 pt-2">
                <Button type="button" variant="outline" className="flex-1" onClick={() => setAccModal(null)}>Cancel</Button>
                <Button type="submit" className="flex-1" disabled={savingAcc}>
                  {savingAcc && <Loader2 size={14} className="animate-spin mr-2" />}
                  {accModal.mode === 'edit' ? 'Update' : 'Create'}
                </Button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
