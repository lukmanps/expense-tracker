import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { Table, Tag } from 'antd';
import {
  Smartphone, Check, Pencil, Trash2, Search, Loader2, X, Copy,
  RefreshCw, ShieldOff, Plus, Inbox, AlertCircle, CheckCircle2,
} from 'lucide-react';
import { adminService } from '../services/admin.service.js';
import useAdminStore, { ACCOUNT_COLORS } from '../store/useAdminStore.js';
import AmountDisplay, { formatINR } from '../components/ui/AmountDisplay.jsx';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const TX_TYPES = [
  { value: 'debit', label: 'Debit (Expense)' },
  { value: 'credit', label: 'Credit (Income)' },
  { value: 'refund', label: 'Refund' },
  { value: 'reversal', label: 'Reversal' },
  { value: 'transfer', label: 'Transfer' },
  { value: 'unknown', label: 'Unknown' },
];

const STATUS_TABS = [
  { id: 'pending', label: 'Pending Review' },
  { id: 'accepted', label: 'Accepted' },
  { id: 'all', label: 'All' },
];

function ModalShell({ title, onClose, children }) {
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl border shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col animate-in fade-in slide-in-from-bottom-4 duration-200">
        <div className="flex items-center justify-between px-6 py-4 border-b shrink-0">
          <h2 className="text-lg font-bold text-gray-900">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700">
            <X size={18} />
          </button>
        </div>
        <div className="overflow-y-auto flex-1 px-6 py-5">{children}</div>
      </div>
    </div>,
    document.body
  );
}

function EntryFormModal({ mode, event, userId, subAccounts, categories, onClose, onSaved }) {
  const isAccept = mode === 'accept';
  const defaultType =
    isAccept && event.transactionType !== 'debit' && event.transactionType !== 'credit'
      ? 'debit'
      : event.transactionType || 'debit';

  const [transactionType, setTransactionType] = useState(defaultType);
  const [amount, setAmount] = useState(event.amount != null ? String(event.amount) : '');
  const [accountId, setAccountId] = useState(
    event.accountId || subAccounts.find((a) => a.last4 && a.last4 === event.accountLast4)?.id || subAccounts[0]?.id || ''
  );
  const [categoryId, setCategoryId] = useState(event.categoryId || '');
  const [paymentMethod, setPaymentMethod] = useState(event.paymentMethod || '');
  const [recipient, setRecipient] = useState(event.recipient || '');
  const [reference, setReference] = useState(event.reference || '');
  const [transactionDate, setTransactionDate] = useState(
    event.transactionDate
      ? format(new Date(event.transactionDate), 'yyyy-MM-dd')
      : format(new Date(event.receivedAt || Date.now()), 'yyyy-MM-dd')
  );
  const [notes, setNotes] = useState(event.notes || '');
  const [saving, setSaving] = useState(false);

  const filteredCategories = categories.filter((c) =>
    transactionType === 'credit' ? c.type === 'income' : c.type === 'expense'
  );

  useEffect(() => {
    if (filteredCategories.length > 0 && !filteredCategories.some((c) => c.id === categoryId)) {
      const fallback =
        filteredCategories.find((c) => c.name === 'Other' || c.name === 'Other Income') ||
        filteredCategories[0];
      setCategoryId(fallback?.id || '');
    }
  }, [transactionType, categories]);

  async function handleSubmit(e) {
    e.preventDefault();
    const numAmount = parseFloat(amount);
    if (isAccept && (!numAmount || numAmount <= 0)) {
      toast.error('Enter a valid positive amount');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...(numAmount > 0 ? { amount: numAmount } : {}),
        transactionType,
        accountId: accountId || null,
        categoryId: categoryId || null,
        paymentMethod: paymentMethod.trim() || null,
        recipient: recipient.trim() || null,
        reference: reference.trim() || null,
        transactionDate: transactionDate ? new Date(transactionDate).toISOString() : null,
        notes: notes.trim() || null,
      };

      if (isAccept) {
        await adminService.acceptSmsEvent(userId, event.id, payload);
        toast.success(
          transactionType === 'credit'
            ? 'Accepted and added to Income'
            : 'Accepted and added to Expenses'
        );
      } else {
        await adminService.updateSmsEvent(userId, event.id, payload);
        toast.success('Automated entry updated');
      }
      onSaved();
    } catch (err) {
      toast.error(err.message || 'Failed to save entry');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell
      title={isAccept ? 'Review & Accept Entry' : 'Edit Automated Entry'}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 block">Type</label>
            <Select value={transactionType} onValueChange={setTransactionType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(isAccept ? TX_TYPES.slice(0, 2) : TX_TYPES).map((t) => (
                  <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 block">Amount (₹)</label>
            <Input
              type="number"
              min="0"
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              required={isAccept}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 block">Account</label>
            <Select value={accountId || 'none'} onValueChange={(v) => setAccountId(v === 'none' ? '' : v)}>
              <SelectTrigger><SelectValue placeholder="Select account" /></SelectTrigger>
              <SelectContent>
                {subAccounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}{a.last4 ? ` (••${a.last4})` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {(transactionType === 'debit' || transactionType === 'credit') && (
            <div>
              <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 block">Category</label>
              <Select value={categoryId || 'none'} onValueChange={(v) => setCategoryId(v === 'none' ? '' : v)}>
                <SelectTrigger><SelectValue placeholder="Category" /></SelectTrigger>
                <SelectContent>
                  {filteredCategories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 block">Payment Method</label>
            <Input
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              placeholder="UPI, NEFT, Card..."
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 block">Date</label>
            <Input
              type="date"
              value={transactionDate}
              onChange={(e) => setTransactionDate(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 block">Recipient / Party</label>
            <Input
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder="Recipient name"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 block">Reference</label>
            <Input
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="UTR / Ref number"
            />
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 block">Notes</label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder="Transaction notes..."
            className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-primary/20 resize-none"
          />
        </div>

        <div className="flex gap-3 pt-2">
          <Button type="button" variant="outline" className="flex-1" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" className="flex-1" disabled={saving}>
            {saving && <Loader2 size={14} className="animate-spin mr-2" />}
            {isAccept ? 'Accept & Save Transaction' : 'Save Changes'}
          </Button>
        </div>
      </form>
    </ModalShell>
  );
}

function DevicesModal({ userId, onClose }) {
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [deviceId, setDeviceId] = useState('');
  const [creating, setCreating] = useState(false);
  const [revealedToken, setRevealedToken] = useState('');

  useEffect(() => {
    loadDevices();
  }, [userId]);

  async function loadDevices() {
    setLoading(true);
    try {
      const res = await adminService.userSmsDevices(userId);
      setDevices(res.data?.devices || []);
    } catch {
      toast.error('Failed to load devices');
    } finally {
      setLoading(false);
    }
  }

  async function handleCreate(e) {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Device name is required');
      return;
    }
    setCreating(true);
    try {
      const res = await adminService.createSmsDevice(userId, {
        name: name.trim(),
        deviceId: deviceId.trim() || null,
      });
      setRevealedToken(res.data?.token || '');
      setName('');
      setDeviceId('');
      toast.success('Device token generated');
      await loadDevices();
    } catch (err) {
      toast.error(err.message || 'Failed to create device token');
    } finally {
      setCreating(false);
    }
  }

  async function handleRegenerate(id) {
    try {
      const res = await adminService.regenerateSmsDevice(userId, id);
      setRevealedToken(res.data?.token || '');
      toast.success('Device token regenerated');
      await loadDevices();
    } catch (err) {
      toast.error(err.message || 'Failed to regenerate');
    }
  }

  async function handleRevoke(id) {
    if (!window.confirm('Revoke this device token? Existing Shortcuts using it will stop working.')) return;
    try {
      await adminService.revokeSmsDevice(userId, id);
      toast.success('Device token revoked');
      await loadDevices();
    } catch (err) {
      toast.error(err.message || 'Failed to revoke');
    }
  }

  function copyText(text) {
    navigator.clipboard.writeText(text);
    toast.success('Copied to clipboard');
  }

  return (
    <ModalShell title="iPhone Shortcuts Devices" onClose={onClose}>
      <div className="space-y-5">
        {revealedToken && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2">
            <p className="text-xs font-bold text-emerald-800 uppercase tracking-wide">
              Copy your Bearer token now (shown once)
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs bg-white px-3 py-2 rounded-xl border border-emerald-200 break-all font-mono text-gray-800">
                {revealedToken}
              </code>
              <Button type="button" size="sm" variant="outline" onClick={() => copyText(revealedToken)}>
                <Copy size={14} />
              </Button>
            </div>
            <p className="text-[11px] text-emerald-700">
              Endpoint: <code>POST /api/v1/sms/ingest</code>
            </p>
          </div>
        )}

        <form onSubmit={handleCreate} className="space-y-3 p-4 rounded-2xl bg-gray-50 border border-gray-100">
          <p className="text-xs font-bold text-gray-600 uppercase tracking-wide">Register New Device</p>
          <div className="grid grid-cols-2 gap-2">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Device name (e.g. My iPhone)"
            />
            <Input
              value={deviceId}
              onChange={(e) => setDeviceId(e.target.value)}
              placeholder="Device ID (optional)"
            />
          </div>
          <Button type="submit" size="sm" disabled={creating} className="w-full gap-1.5">
            {creating ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
            Generate Bearer Token
          </Button>
        </form>

        <div className="space-y-2">
          <p className="text-xs font-bold text-gray-500 uppercase tracking-wide">Registered Devices</p>
          {loading ? (
            <div className="py-6 flex justify-center text-gray-400">
              <Loader2 className="animate-spin h-5 w-5" />
            </div>
          ) : devices.length === 0 ? (
            <p className="text-sm text-gray-400 py-4 text-center">No devices registered yet.</p>
          ) : (
            devices.map((d) => (
              <div key={d.id} className="flex items-center justify-between gap-3 p-3 rounded-xl border border-gray-100 bg-white">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-gray-800 truncate">{d.name}</span>
                    {d.revokedAt ? (
                      <Tag className="bg-red-50 text-red-600 border-red-200 text-[10px]">Revoked</Tag>
                    ) : (
                      <Tag className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px]">Active</Tag>
                    )}
                  </div>
                  <p className="text-[11px] text-gray-400 font-mono mt-0.5">
                    {d.tokenPrefix}… {d.lastUsedAt ? `· Last used ${format(new Date(d.lastUsedAt), 'MMM d, HH:mm')}` : '· Never used'}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleRegenerate(d.id)}
                    title="Regenerate token"
                  >
                    <RefreshCw size={13} />
                  </Button>
                  {!d.revokedAt && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="text-red-500 hover:text-red-600"
                      onClick={() => handleRevoke(d.id)}
                      title="Revoke token"
                    >
                      <ShieldOff size={13} />
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </ModalShell>
  );
}

export default function AutomatedEntriesPage() {
  const accounts = useAdminStore((s) => s.accounts);
  const isAccountsLoaded = useAdminStore((s) => s.isAccountsLoaded);
  const selectedAccountId = useAdminStore((s) => s.selectedAccountId);
  const refreshAccounts = useAdminStore((s) => s.refreshAccounts);

  const selectedIdx = accounts.findIndex((a) => a.id === selectedAccountId);
  const selectedAccount = selectedIdx >= 0 ? accounts[selectedIdx] : null;
  const subAccounts = selectedAccount?.accounts || [];
  const selectedColor = selectedIdx >= 0 ? ACCOUNT_COLORS[selectedIdx % ACCOUNT_COLORS.length] : '#6366f1';

  const [statusTab, setStatusTab] = useState('pending');
  const [typeFilter, setTypeFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [events, setEvents] = useState([]);
  const [total, setTotal] = useState(0);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(false);

  const [modal, setModal] = useState(null); // { mode: 'edit'|'accept', event }
  const [showDevices, setShowDevices] = useState(false);

  useEffect(() => {
    if (!selectedAccountId) return;
    adminService.userCategories(selectedAccountId)
      .then((r) => setCategories(r.categories || []))
      .catch(() => {});
  }, [selectedAccountId]);

  useEffect(() => {
    if (!selectedAccountId) return;
    loadEvents();
  }, [selectedAccountId, statusTab, typeFilter, search, page, pageSize]);

  async function loadEvents() {
    setLoading(true);
    try {
      const res = await adminService.userSmsEvents(selectedAccountId, {
        page,
        limit: pageSize,
        status: statusTab,
        transactionType: typeFilter === 'all' ? undefined : typeFilter,
        search: search || undefined,
      });
      const data = res.data || res;
      setEvents(data.items || []);
      setTotal(data.total || 0);
    } catch {
      toast.error('Failed to load automated entries');
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(event) {
    if (!window.confirm('Delete this automated entry?')) return;
    try {
      await adminService.deleteSmsEvent(selectedAccountId, event.id);
      toast.success('Automated entry deleted');
      loadEvents();
    } catch (err) {
      toast.error(err.message || 'Delete failed');
    }
  }

  function handleSaved() {
    setModal(null);
    loadEvents();
    refreshAccounts().catch(() => {});
  }

  const columns = [
    {
      title: 'Date',
      key: 'date',
      render: (_, row) => {
        const dt = row.transactionDate || row.receivedAt || row.createdAt;
        return (
          <div className="whitespace-nowrap">
            <div className="text-sm text-gray-800 font-medium">{format(new Date(dt), 'MMM d, yyyy')}</div>
            <div className="text-[11px] text-gray-400">{format(new Date(dt), 'HH:mm')}</div>
          </div>
        );
      },
    },
    {
      title: 'Bank & Account',
      key: 'bank',
      render: (_, row) => {
        const matchedAcc = subAccounts.find((a) => a.id === row.accountId);
        return (
          <div>
            <div className="text-sm font-semibold text-gray-800">{row.bank || row.sender || 'Unknown Bank'}</div>
            <div className="text-xs text-gray-400 flex items-center gap-1.5 mt-0.5">
              {row.accountLast4 && <span className="font-mono">••{row.accountLast4}</span>}
              {matchedAcc && (
                <span className="inline-flex items-center gap-1 text-gray-600 font-medium">
                  <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: matchedAcc.color || '#6366f1' }} />
                  {matchedAcc.name}
                </span>
              )}
            </div>
          </div>
        );
      },
    },
    {
      title: 'Type',
      dataIndex: 'transactionType',
      key: 'type',
      render: (t) => {
        const styleMap = {
          debit: 'bg-red-50 text-red-600 border-red-200',
          credit: 'bg-emerald-50 text-emerald-700 border-emerald-200',
          refund: 'bg-blue-50 text-blue-600 border-blue-200',
          reversal: 'bg-indigo-50 text-indigo-600 border-indigo-200',
          transfer: 'bg-purple-50 text-purple-600 border-purple-200',
          unknown: 'bg-amber-50 text-amber-700 border-amber-200',
        };
        return (
          <Tag className={styleMap[t] || styleMap.unknown} style={{ textTransform: 'capitalize' }}>
            {t || 'unknown'}
          </Tag>
        );
      },
    },
    {
      title: 'Details',
      key: 'details',
      render: (_, row) => (
        <div className="max-w-xs">
          <div className="text-sm font-medium text-gray-800 truncate">
            {row.recipient || row.merchant || row.notes || '—'}
          </div>
          <div className="text-[11px] text-gray-400 truncate mt-0.5">
            {[row.paymentMethod, row.reference ? `Ref ${row.reference}` : null].filter(Boolean).join(' · ') || row.parsingError || '—'}
          </div>
        </div>
      ),
    },
    {
      title: 'Amount',
      key: 'amount',
      align: 'right',
      render: (_, row) => (
        <div>
          {row.amount != null ? (
            <AmountDisplay amount={row.transactionType === 'credit' ? row.amount : -row.amount} size="sm" />
          ) : (
            <span className="text-xs text-gray-400">—</span>
          )}
          {row.availableBalance != null && (
            <div className="text-[10px] text-gray-400 mt-0.5">Bal {formatINR(row.availableBalance)}</div>
          )}
        </div>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'processingStatus',
      key: 'status',
      render: (s) => {
        if (s === 'accepted') {
          return (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
              <CheckCircle2 size={13} /> Accepted
            </span>
          );
        }
        if (s === 'pending_review') {
          return (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600">
              <AlertCircle size={13} /> Needs Review
            </span>
          );
        }
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
            <Inbox size={13} /> Ready
          </span>
        );
      },
    },
    {
      title: '',
      key: 'actions',
      align: 'right',
      render: (_, row) => (
        <div className="flex items-center justify-end gap-1.5">
          {row.processingStatus !== 'accepted' && (
            <>
              <Button
                size="sm"
                onClick={() => setModal({ mode: 'accept', event: row })}
                className="h-7 px-2.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
              >
                <Check size={12} /> Accept
              </Button>
              <button
                onClick={() => setModal({ mode: 'edit', event: row })}
                className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                title="Edit"
              >
                <Pencil size={14} />
              </button>
            </>
          )}
          <button
            onClick={() => handleDelete(row)}
            className="p-1.5 rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-500"
            title="Delete"
          >
            <Trash2 size={14} />
          </button>
        </div>
      ),
    },
  ];

  if (!isAccountsLoaded) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-gray-400">
        <Loader2 className="h-8 w-8 animate-spin text-primary mb-4" />
        <p className="font-medium">Loading automated entries...</p>
      </div>
    );
  }

  if (!selectedAccount) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-gray-400">
        <Smartphone size={40} className="mb-4 opacity-40" />
        <p className="font-medium">No user selected</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div
            className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 border-2"
            style={{ backgroundColor: `${selectedColor}20`, borderColor: `${selectedColor}50` }}
          >
            <Smartphone size={20} style={{ color: selectedColor }} />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Automated Entries</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Review, edit, or delete SMS alerts before accepting them into transactions
            </p>
          </div>
        </div>
        <Button variant="outline" onClick={() => setShowDevices(true)} className="gap-2 shrink-0">
          <Smartphone size={15} />
          iPhone Shortcut Tokens
        </Button>
      </div>

      {/* Status Tabs */}
      <div className="flex gap-1 p-1 bg-muted/60 rounded-xl w-fit">
        {STATUS_TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => { setStatusTab(t.id); setPage(1); }}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
              statusTab === t.id ? 'bg-white shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Table Card */}
      <div className="rounded-2xl border border-gray-100 bg-white overflow-hidden shadow-sm">
        <div className="p-4 border-b border-gray-100 flex flex-col sm:flex-row items-center justify-between gap-3 bg-gray-50/30">
          <div className="relative w-full sm:max-w-xs">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              type="search"
              placeholder="Search bank, recipient, ref…"
              className="pl-9 bg-white border-gray-200"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            />
          </div>
          <Select value={typeFilter} onValueChange={(v) => { setTypeFilter(v); setPage(1); }}>
            <SelectTrigger className="w-[170px] bg-white border-gray-200">
              <SelectValue placeholder="All Types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Types</SelectItem>
              {TX_TYPES.map((t) => (
                <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Table
          columns={columns}
          dataSource={events}
          rowKey="id"
          loading={loading}
          size="small"
          pagination={{
            current: page,
            pageSize,
            total,
            onChange: (p, sz) => { setPage(p); setPageSize(sz); },
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50'],
          }}
        />
      </div>

      {modal && (
        <EntryFormModal
          mode={modal.mode}
          event={modal.event}
          userId={selectedAccountId}
          subAccounts={subAccounts}
          categories={categories}
          onClose={() => setModal(null)}
          onSaved={handleSaved}
        />
      )}

      {showDevices && (
        <DevicesModal userId={selectedAccountId} onClose={() => setShowDevices(false)} />
      )}
    </div>
  );
}
