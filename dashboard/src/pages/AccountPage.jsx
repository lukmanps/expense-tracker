import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { 
  Wallet, TrendingUp, TrendingDown, Clock, ArrowRight, Loader2, 
  ArrowUpRight, ArrowDownLeft, ArrowLeftRight, 
  PieChart as PieChartIcon, Plus, Pencil, Trash2, X, Star, Lock, CheckCircle2
} from 'lucide-react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, 
  ResponsiveContainer, AreaChart, Area
} from 'recharts';
import { format } from 'date-fns';
import { toast } from 'sonner';
import dayjs from 'dayjs';
import { adminService } from '../services/admin.service.js';
import useAdminStore from '../store/useAdminStore.js';
import useAuthStore from '../store/useAuthStore.js';
import AmountDisplay, { formatINR } from '../components/ui/AmountDisplay.jsx';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import DateFilter, { buildFilter } from '../components/ui/DateFilter.jsx';

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-gray-100 rounded-2xl p-3 shadow-xl text-sm">
      <p className="font-bold text-gray-800 mb-1.5">{label}</p>
      {payload.map((p) => (
        <p key={p.name} className="font-semibold" style={{ color: p.fill || p.color }}>
          {p.name}: {formatINR(p.value)}
        </p>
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
    buildFilter('month', {
      value: dayjs().format('YYYY-MM'),
      label: 'This Month',
    })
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

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header Panel */}
      <div className="bg-white border border-gray-100 rounded-3xl p-6 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <div 
            className="w-16 h-16 rounded-full flex items-center justify-center shrink-0 border-4 shadow-sm" 
            style={{ 
              backgroundColor: `${color}15`, 
              borderColor: `${color}30` 
            }}
          >
            <span className="text-2xl font-bold tracking-wider" style={{ color }}>
              {account?.name?.charAt(0).toUpperCase() || '?'}
            </span>
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-gray-900">
                {account?.name || 'Account'}
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary">
                Active Client
              </span>
            </div>
            <p className="text-sm text-gray-500 font-medium flex items-center gap-1.5">
              <span>{account?.phone}</span>
              {account?.email && (
                <>
                  <span className="text-gray-300">•</span>
                  <span>{account?.email}</span>
                </>
              )}
            </p>
          </div>
        </div>

        {/* Quick actions direct link row */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {[
            { label: 'Expenses', to: `/accounts/${userId}/expenses`, icon: ArrowUpRight, color: 'text-rose-600 bg-rose-50/50 hover:bg-rose-50 border-rose-100 hover:border-rose-200' },
            { label: 'Income', to: `/accounts/${userId}/income`, icon: ArrowDownLeft, color: 'text-emerald-600 bg-emerald-50/50 hover:bg-emerald-50 border-emerald-100 hover:border-emerald-200' },
            { label: 'Transactions', to: `/accounts/${userId}/transactions`, icon: ArrowLeftRight, color: 'text-indigo-600 bg-indigo-50/50 hover:bg-indigo-50 border-indigo-100 hover:border-indigo-200' },
            { label: 'Stats', to: `/accounts/${userId}/stats`, icon: PieChartIcon, color: 'text-violet-600 bg-violet-50/50 hover:bg-violet-50 border-violet-100 hover:border-violet-200' },
          ].map((l) => (
            <Button 
              key={l.to} 
              variant="outline" 
              className={`h-9 rounded-xl font-semibold border text-xs px-3.5 transition-all duration-200 active:scale-95 flex items-center gap-1.5 ${l.color}`}
              asChild
            >
              <Link to={l.to}>
                <l.icon size={13} />
                {l.label}
              </Link>
            </Button>
          ))}
        </div>
      </div>

      {/* Customer's Accounts Management */}
      <div className="bg-white border border-gray-100 rounded-3xl p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-gray-800">Accounts ({subAccounts.length})</h2>
            <p className="text-xs text-gray-400">Click an account to filter metrics below</p>
          </div>
          <div className="flex items-center gap-2">
            {selectedSubAccountId !== 'all' && (
              <Button variant="outline" size="sm" onClick={() => setSelectedSubAccount('all')}>
                Show All
              </Button>
            )}
            <Button size="sm" onClick={openCreateAccount} className="gap-1.5">
              <Plus size={14} /> Add Account
            </Button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {subAccounts.map((acc) => {
            const active = selectedSubAccountId === acc.id;
            return (
              <div
                key={acc.id}
                onClick={() => setSelectedSubAccount(active ? 'all' : acc.id)}
                className={`p-4 rounded-2xl border cursor-pointer transition-all ${
                  active
                    ? 'border-primary bg-primary/5 shadow-sm'
                    : 'border-gray-100 bg-slate-50/50 hover:border-gray-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: acc.color || '#6366f1' }} />
                    <span className="text-sm font-bold text-gray-800 truncate">{acc.name}</span>
                    {acc.last4 && <span className="text-xs font-mono text-gray-400 shrink-0">••{acc.last4}</span>}
                    {acc.hasStatementPassword && <Lock size={11} className="shrink-0 text-gray-400" title="Statement password saved" />}
                  </div>
                  <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => openEditAccount(acc)}
                      className="p-1 rounded-md text-gray-400 hover:text-gray-700 hover:bg-white"
                      title="Edit account"
                    >
                      <Pencil size={12} />
                    </button>
                    {subAccounts.length > 1 && (
                      <button
                        onClick={() => handleDeleteAccount(acc)}
                        className="p-1 rounded-md text-gray-400 hover:text-rose-600 hover:bg-white"
                        title="Delete account"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-[11px] text-gray-400 capitalize">{acc.type || 'cash'}</span>
                  {acc.isDefault && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-primary bg-primary/10 px-1.5 py-0.5 rounded-full">
                      <Star size={9} className="fill-current" /> Default
                    </span>
                  )}
                </div>
                <div className={`text-lg font-extrabold tabular-nums ${(acc.balance ?? 0) >= 0 ? 'text-gray-900' : 'text-rose-600'}`}>
                  {formatINR(acc.balance ?? 0)}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Proper Filter Bar */}
      <DateFilter filter={filter} onChange={setFilter} />

      {/* Stat cards */}
      {loading ? (
        <div className="py-12 flex justify-center items-center text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin mr-2 text-primary" /> Loading dashboard metrics…
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* Card 1: Balance */}
            <div className="bg-white border border-gray-100 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all duration-300 relative overflow-hidden group">
              <div 
                className="absolute top-0 right-0 w-24 h-24 rounded-full -mr-8 -mt-8 opacity-10 group-hover:scale-110 transition-transform duration-500" 
                style={{ backgroundColor: color }}
              />
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Balance (All Time)</span>
                <div className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: `${color}15`, color: color }}>
                  <Wallet size={16} />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-gray-900 tracking-tight">
                {formatINR(summary?.balance || 0)}
              </div>
              <p className="text-xs text-gray-400 mt-2 flex items-center gap-1 font-medium">
                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: color }} />
                Personal account currency
              </p>
            </div>

            {/* Card 2: Income */}
            <div className="bg-white border border-gray-100 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all duration-300 relative overflow-hidden group">
              <div className="absolute top-0 right-0 w-24 h-24 rounded-full -mr-8 -mt-8 bg-emerald-500/10 group-hover:scale-110 transition-transform duration-500" />
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Income this Month</span>
                <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-500 flex items-center justify-center shrink-0">
                  <TrendingUp size={16} />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-emerald-600 tracking-tight">
                {formatINR(summary?.monthIncome || 0)}
              </div>
              <p className="text-xs text-gray-400 mt-2 flex items-center gap-1 font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                Received in {summary?.month || 'this month'}
              </p>
            </div>

            {/* Card 3: Expenses */}
            <div className="bg-white border border-gray-100 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all duration-300 relative overflow-hidden group">
              <div className="absolute top-0 right-0 w-24 h-24 rounded-full -mr-8 -mt-8 bg-rose-500/10 group-hover:scale-110 transition-transform duration-500" />
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Expenses this Month</span>
                <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-500 flex items-center justify-center shrink-0">
                  <TrendingDown size={16} />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-rose-600 tracking-tight">
                {formatINR(summary?.monthExpense || 0)}
              </div>
              <p className="text-xs text-gray-400 mt-2 flex items-center gap-1 font-medium truncate">
                <span className={`w-1.5 h-1.5 rounded-full ${summary?.monthIncome > 0 && (summary?.monthExpense / summary?.monthIncome) > 0.8 ? 'bg-rose-400' : 'bg-orange-400'}`} />
                {summary?.monthIncome > 0 
                  ? `${((summary?.monthExpense / summary?.monthIncome) * 100).toFixed(0)}% of income spent`
                  : 'Spent this period'}
              </p>
            </div>

            {/* Card 4: Pending Bills */}
            <div className="bg-white border border-gray-100 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all duration-300 relative overflow-hidden group">
              <div className="absolute top-0 right-0 w-24 h-24 rounded-full -mr-8 -mt-8 bg-amber-500/10 group-hover:scale-110 transition-transform duration-500" />
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Pending Bills</span>
                <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-500 flex items-center justify-center shrink-0">
                  <Clock size={16} />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-amber-600 tracking-tight">
                {formatINR((summary?.pendingToPay || 0) + (summary?.pendingToReceive || 0))}
              </div>
              <p className="text-xs text-gray-400 mt-2 flex items-center justify-between truncate gap-2 font-medium">
                <span className="flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                  Pay: {formatINR(summary?.pendingToPay || 0)}
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  Rcv: {formatINR(summary?.pendingToReceive || 0)}
                </span>
              </p>
            </div>
          </div>

          {/* Charts row */}
          <div className="grid gap-6 md:grid-cols-2">
            {/* Monthly Trend (12-Month Area Chart) */}
            <div className="bg-white border border-gray-100 rounded-3xl p-6 shadow-sm flex flex-col">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-base font-bold text-gray-800">12-Month Trend</h2>
                  <p className="text-xs text-gray-400 mt-0.5">Last 12 months timeline</p>
                </div>
                {/* Custom Legend */}
                <div className="flex items-center gap-3 text-xs font-semibold">
                  <span className="flex items-center gap-1.5 text-gray-500">
                    <span className="w-2.5 h-2.5 rounded bg-emerald-500" />
                    Income
                  </span>
                  <span className="flex items-center gap-1.5 text-gray-500">
                    <span className="w-2.5 h-2.5 rounded bg-rose-500" />
                    Expense
                  </span>
                </div>
              </div>
              
              <div className="h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={monthly} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                    <defs>
                      <linearGradient id="incomeGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.15} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="expenseGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.15} />
                        <stop offset="95%" stopColor="#f43f5e" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} dy={8} />
                    <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${(v/1000).toFixed(0)}k`} />
                    <Tooltip content={<CustomTooltip />} />
                    <Area type="monotone" dataKey="income" name="Income" stroke="#10b981" fill="url(#incomeGrad)" strokeWidth={2} dot={false} />
                    <Area type="monotone" dataKey="expense" name="Expense" stroke="#f43f5e" fill="url(#expenseGrad)" strokeWidth={2} dot={false} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Weekly Spending (Bar Chart) */}
            <div className="bg-white border border-gray-100 rounded-3xl p-6 shadow-sm flex flex-col">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-base font-bold text-gray-800">Weekly Spending</h2>
                  <p className="text-xs text-gray-400 mt-0.5">Daily expenses — last 7 days</p>
                </div>
              </div>
              
              <div className="h-[240px] w-full">
                {weekly.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={weekly} barSize={14} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} dy={8} />
                      <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${(v/1000).toFixed(0)}k`} />
                      <Tooltip content={<CustomTooltip />} cursor={{ fill: '#f8fafc', radius: 4 }} />
                      <Bar dataKey="amount" name="Expense" fill={color} radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-gray-400">
                    <div className="w-12 h-12 rounded-full bg-slate-50 flex items-center justify-center text-slate-400 mb-2">
                      <TrendingDown size={20} />
                    </div>
                    <p className="text-sm font-medium">No spending data available</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Top expenses (Full Width Card Grid) */}
          <div className="bg-white border border-gray-100 rounded-3xl p-6 shadow-sm flex flex-col">
            <div className="mb-6">
              <h2 className="text-base font-bold text-gray-800">Top Expenses</h2>
              <p className="text-xs text-gray-400 mt-0.5">Highest spending occurrences this period</p>
            </div>

            {topExpenses.length === 0 ? (
              <div className="py-12 flex flex-col items-center justify-center text-gray-400">
                <div className="w-12 h-12 rounded-full bg-slate-50 flex items-center justify-center mb-2">
                  <TrendingDown size={20} />
                </div>
                <p className="text-sm font-medium">No expenses this period</p>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                {topExpenses.map((e, i) => {
                  const maxExpenseVal = topExpenses[0]?.amount || 1;
                  const pct = (e.amount / maxExpenseVal) * 100;
                  return (
                    <div 
                      key={e.id} 
                      className="group relative flex flex-col justify-between p-4 rounded-2xl bg-slate-50/50 hover:bg-slate-50 border border-slate-100/50 transition-all duration-200"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="w-7 h-7 rounded-xl bg-white border border-slate-100 flex items-center justify-center text-xs font-bold text-slate-500 shadow-sm shrink-0">
                            {i + 1}
                          </div>
                          <span className="text-sm font-extrabold text-rose-500 shrink-0">{formatINR(e.amount)}</span>
                        </div>
                        
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-gray-800 truncate group-hover:text-primary transition-colors">{e.name}</div>
                          <div className="text-xs text-gray-400 mt-1 font-medium space-y-0.5">
                            <div className="text-gray-500 font-semibold truncate">{e.categoryName}</div>
                            <div>{format(new Date(e.date), 'MMM d, yyyy')}</div>
                          </div>
                        </div>
                      </div>

                      {/* Relative weight progress bar */}
                      <div className="w-full h-1 bg-white border border-slate-100/80 rounded-full overflow-hidden mt-4">
                        <div className="h-full bg-rose-400/50 rounded-full group-hover:bg-rose-400 transition-all duration-500" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {accModal && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl border shadow-2xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b">
              <h3 className="text-lg font-bold text-gray-900">
                {accModal.mode === 'edit' ? 'Edit Account' : 'Add Account'}
              </h3>
              <button onClick={() => setAccModal(null)} className="p-1.5 text-gray-400 hover:text-gray-700">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveAccount} className="p-6 space-y-4">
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
                <div className="flex gap-2">
                  {PRESET_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAccForm({ ...accForm, color: c })}
                      className={`w-6 h-6 rounded-full border-2 ${accForm.color === c ? 'border-gray-900 scale-110' : 'border-transparent'}`}
                      style={{ backgroundColor: c }}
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
