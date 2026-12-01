import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChevronLeft, Plus, Wallet, Landmark, CreditCard, Smartphone, PiggyBank,
  Pencil, Trash2, Star, ArrowLeftRight, X, Check,
} from 'lucide-react';
import { toast } from 'sonner';
import useAccountStore from '../store/useAccountStore';
import { accountService } from '../services/account.service';
import Button from '../components/ui/Button';

const ACCOUNT_TYPES = [
  { value: 'cash', label: 'Cash', icon: Wallet },
  { value: 'bank', label: 'Bank', icon: Landmark },
  { value: 'card', label: 'Card', icon: CreditCard },
  { value: 'wallet', label: 'Wallet / UPI', icon: Smartphone },
  { value: 'savings', label: 'Savings', icon: PiggyBank },
];

const PRESET_COLORS = [
  '#6366f1', '#22c55e', '#f59e0b', '#f43f5e',
  '#06b6d4', '#a855f7', '#ec4899', '#14b8a6',
];

function getAccountTypeIcon(type) {
  return ACCOUNT_TYPES.find((t) => t.value === type)?.icon || Wallet;
}

export default function AccountsPage() {
  const navigate = useNavigate();
  const accounts = useAccountStore((s) => s.accounts);
  const fetchAccounts = useAccountStore((s) => s.fetchAccounts);
  const selectedAccountId = useAccountStore((s) => s.selectedAccountId);
  const setSelectedAccount = useAccountStore((s) => s.setSelectedAccount);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    type: 'bank',
    last4: '',
    initialBalance: '0',
    color: '#6366f1',
    isDefault: false,
  });

  useEffect(() => {
    fetchAccounts();
  }, []);

  const totalBalance = accounts.reduce((sum, a) => sum + (a.balance || 0), 0);

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      type: 'bank',
      last4: '',
      initialBalance: '0',
      color: PRESET_COLORS[accounts.length % PRESET_COLORS.length],
      isDefault: accounts.length === 0,
    });
    setShowForm(true);
  };

  const openEdit = (acc) => {
    setEditing(acc);
    setForm({
      name: acc.name,
      type: acc.type || 'cash',
      last4: acc.last4 || '',
      initialBalance: String(acc.initialBalance ?? 0),
      color: acc.color || '#6366f1',
      isDefault: Boolean(acc.isDefault),
    });
    setShowForm(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error('Account name is required');
      return;
    }
    const cleanLast4 = form.last4.trim();
    if (cleanLast4 && !/^\d{4}$/.test(cleanLast4)) {
      toast.error('Last 4 digits must be exactly 4 numbers');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        type: form.type,
        last4: cleanLast4 || null,
        initialBalance: parseFloat(form.initialBalance) || 0,
        color: form.color,
        isDefault: form.isDefault,
      };
      if (editing) {
        await accountService.update(editing.id, payload);
        toast.success('Account updated');
      } else {
        await accountService.create(payload);
        toast.success('Account created');
      }
      await fetchAccounts();
      setShowForm(false);
    } catch (err) {
      toast.error(err.message || 'Failed to save account');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (acc) => {
    if (accounts.length <= 1) {
      toast.error('You must have at least one account');
      return;
    }
    if (!window.confirm(`Delete "${acc.name}" and its transactions?`)) return;
    try {
      await accountService.delete(acc.id);
      toast.success('Account deleted');
      await fetchAccounts();
    } catch (err) {
      toast.error(err.message || 'Failed to delete account');
    }
  };

  return (
    <div className="min-h-screen bg-bg max-w-lg mx-auto flex flex-col pb-24 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4">
        <button onClick={() => navigate(-1)} className="flex items-center gap-1 text-text-secondary p-2 -ml-2">
          <ChevronLeft className="w-6 h-6" />
        </button>
        <h1 className="text-xl font-black text-text tracking-tight">Accounts</h1>
        <button
          onClick={openCreate}
          className="w-9 h-9 rounded-full bg-primary text-bg-dark flex items-center justify-center active:scale-95 transition-transform"
          title="Add Account"
        >
          <Plus className="w-5 h-5" />
        </button>
      </div>

      {/* Total Net Balance Banner */}
      <div className="px-5 mb-5">
        <div className="p-5 rounded-3xl bg-surface-alt border border-border/30 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-text-muted uppercase tracking-wider">Total Net Balance</p>
            <p className="text-2xl font-black text-text mt-1 tabular-nums">
              ₹{totalBalance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <p className="text-[11px] text-text-muted mt-1">{accounts.length} account{accounts.length === 1 ? '' : 's'}</p>
          </div>
          {accounts.length >= 2 && (
            <button
              onClick={() => navigate('/add-transfer')}
              className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-primary/15 text-primary text-xs font-bold active:scale-95 transition-transform"
            >
              <ArrowLeftRight className="w-4 h-4" />
              Transfer
            </button>
          )}
        </div>
      </div>

      {/* Account Cards */}
      <div className="px-5 space-y-3">
        {accounts.map((acc) => {
          const IconComp = getAccountTypeIcon(acc.type);
          const isSelected = selectedAccountId === acc.id;
          return (
            <div
              key={acc.id}
              onClick={() => {
                setSelectedAccount(acc.id);
                navigate('/');
              }}
              className={`p-4 rounded-2xl border transition-all cursor-pointer active:scale-[0.99] ${
                isSelected
                  ? 'bg-surface border-primary/60 shadow-md'
                  : 'bg-surface-alt/50 border-border/20 hover:border-border/50'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${acc.color || '#6366f1'}20` }}
                  >
                    <IconComp className="w-5 h-5" style={{ color: acc.color || '#6366f1' }} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-text truncate">{acc.name}</p>
                      {acc.isDefault && (
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-primary/15 text-primary text-[10px] font-bold">
                          <Star className="w-2.5 h-2.5 fill-current" /> Default
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-text-muted capitalize mt-0.5">
                      {acc.type || 'cash'}
                      {acc.last4 && <span className="font-mono normal-case"> ••{acc.last4}</span>}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <p className={`text-base font-black tabular-nums ${(acc.balance || 0) >= 0 ? 'text-text' : 'text-danger'}`}>
                    ₹{(acc.balance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </p>
                  <div className="flex items-center justify-end gap-1 mt-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => openEdit(acc)}
                      className="p-1.5 rounded-lg text-text-muted hover:text-text hover:bg-surface-alt"
                      title="Edit account"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {accounts.length > 1 && (
                      <button
                        onClick={() => handleDelete(acc)}
                        className="p-1.5 rounded-lg text-text-muted hover:text-danger hover:bg-danger/10"
                        title="Delete account"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 mt-3 pt-3 border-t border-border/15 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-text-muted">Income</span>
                  <span className="font-semibold text-success tabular-nums">
                    +₹{(acc.totalIncome || 0).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-text-muted">Expenses</span>
                  <span className="font-semibold text-danger tabular-nums">
                    -₹{(acc.totalExpense || 0).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add / Edit Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md bg-bg border border-border/30 rounded-3xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-text">{editing ? 'Edit Account' : 'Add Account'}</h2>
              <button onClick={() => setShowForm(false)} className="p-1.5 text-text-muted hover:text-text">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-text-muted block mb-1.5">Account Name</label>
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. HDFC Bank, Cash, Credit Card"
                  className="w-full px-4 py-3 bg-surface-alt border border-border/30 rounded-xl text-sm text-text outline-none focus:border-primary"
                  autoFocus
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-text-muted block mb-1.5">Account Type</label>
                <div className="grid grid-cols-3 gap-2">
                  {ACCOUNT_TYPES.map((t) => {
                    const Icon = t.icon;
                    const active = form.type === t.value;
                    return (
                      <button
                        key={t.value}
                        type="button"
                        onClick={() => setForm({ ...form, type: t.value })}
                        className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-all ${
                          active ? 'border-primary bg-primary/15 text-primary' : 'border-border/30 text-text-secondary'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-text-muted block mb-1.5">Last 4 Digits of Account No. (optional)</label>
                <input
                  inputMode="numeric"
                  maxLength={4}
                  value={form.last4}
                  onChange={(e) => setForm({ ...form, last4: e.target.value.replace(/\D/g, '') })}
                  placeholder="e.g. 3454"
                  className="w-full px-4 py-3 bg-surface-alt border border-border/30 rounded-xl text-sm text-text font-mono outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-text-muted block mb-1.5">Opening Balance (₹)</label>
                <input
                  type="number"
                  step="any"
                  value={form.initialBalance}
                  onChange={(e) => setForm({ ...form, initialBalance: e.target.value })}
                  className="w-full px-4 py-3 bg-surface-alt border border-border/30 rounded-xl text-sm text-text outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-text-muted block mb-1.5">Color</label>
                <div className="flex gap-2 flex-wrap">
                  {PRESET_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setForm({ ...form, color: c })}
                      className="w-7 h-7 rounded-full flex items-center justify-center border-2 transition-transform"
                      style={{
                        backgroundColor: c,
                        borderColor: form.color === c ? '#fff' : 'transparent',
                        transform: form.color === c ? 'scale(1.1)' : 'scale(1)',
                      }}
                    >
                      {form.color === c && <Check className="w-3.5 h-3.5 text-white" />}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2.5 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={form.isDefault}
                  onChange={(e) => setForm({ ...form, isDefault: e.target.checked })}
                  className="w-4 h-4 accent-primary rounded"
                />
                <span className="text-sm font-medium text-text">Set as default account</span>
              </label>

              <div className="flex gap-3 pt-2">
                <Button type="button" variant="secondary" onClick={() => setShowForm(false)} className="flex-1">
                  Cancel
                </Button>
                <Button type="submit" loading={saving} className="flex-1">
                  {editing ? 'Update' : 'Create'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
