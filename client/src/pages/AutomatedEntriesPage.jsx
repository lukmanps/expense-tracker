import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChevronLeft, Check, Pencil, Trash2, Smartphone, X, Plus, Copy, RefreshCw, ShieldOff,
} from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { smsService } from '../services/sms.service';
import { categoryService } from '../services/category.service';
import useAccountStore from '../store/useAccountStore';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';

const STATUS_TABS = [
  { id: 'pending', label: 'Pending' },
  { id: 'accepted', label: 'Accepted' },
  { id: 'all', label: 'All' },
];

export default function AutomatedEntriesPage() {
  const navigate = useNavigate();
  const accounts = useAccountStore((s) => s.accounts);
  const fetchAccounts = useAccountStore((s) => s.fetchAccounts);

  const [tab, setTab] = useState('pending');
  const [events, setEvents] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  const [modal, setModal] = useState(null); // { mode: 'edit'|'accept', item }
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  const [showDevices, setShowDevices] = useState(false);
  const [devices, setDevices] = useState([]);
  const [deviceName, setDeviceName] = useState('');
  const [revealedToken, setRevealedToken] = useState('');

  useEffect(() => {
    categoryService.list().then((res) => setCategories(res.categories || [])).catch(() => {});
  }, []);

  useEffect(() => {
    loadEvents();
  }, [tab]);

  const loadEvents = async () => {
    setLoading(true);
    try {
      const res = await smsService.listEvents({ status: tab, limit: 50 });
      setEvents(res.data?.items || []);
    } catch {
      toast.error('Failed to load automated entries');
    } finally {
      setLoading(false);
    }
  };

  const openModal = (mode, item) => {
    const type =
      mode === 'accept' && item.transactionType !== 'debit' && item.transactionType !== 'credit'
        ? 'debit'
        : item.transactionType || 'debit';
    const matchingCats = categories.filter((c) => c.type === (type === 'credit' ? 'income' : 'expense'));
    const defaultCat =
      item.categoryId ||
      matchingCats.find((c) => c.name === 'Other' || c.name === 'Other Income')?.id ||
      matchingCats[0]?.id ||
      '';

    setForm({
      transactionType: type,
      amount: item.amount != null ? String(item.amount) : '',
      accountId: item.accountId || accounts[0]?.id || '',
      categoryId: defaultCat,
      paymentMethod: item.paymentMethod || '',
      recipient: item.recipient || '',
      reference: item.reference || '',
      transactionDate: item.transactionDate
        ? format(new Date(item.transactionDate), 'yyyy-MM-dd')
        : format(new Date(item.receivedAt || Date.now()), 'yyyy-MM-dd'),
      notes: item.notes || '',
    });
    setModal({ mode, item });
  };

  const handleSaveModal = async (e) => {
    e.preventDefault();
    const num = parseFloat(form.amount);
    if (modal.mode === 'accept' && (!num || num <= 0)) {
      toast.error('Enter a valid amount');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...(num > 0 ? { amount: num } : {}),
        transactionType: form.transactionType,
        accountId: form.accountId || null,
        categoryId: form.categoryId || null,
        paymentMethod: form.paymentMethod?.trim() || null,
        recipient: form.recipient?.trim() || null,
        reference: form.reference?.trim() || null,
        transactionDate: form.transactionDate ? new Date(form.transactionDate).toISOString() : null,
        notes: form.notes?.trim() || null,
      };

      if (modal.mode === 'accept') {
        await smsService.acceptEvent(modal.item.id, payload);
        await fetchAccounts();
        toast.success('Accepted and added to transactions');
      } else {
        await smsService.updateEvent(modal.item.id, payload);
        toast.success('Entry updated');
      }
      setModal(null);
      loadEvents();
    } catch (err) {
      toast.error(err.message || 'Action failed');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this automated entry?')) return;
    try {
      await smsService.deleteEvent(id);
      setEvents((prev) => prev.filter((e) => e.id !== id));
      toast.success('Entry deleted');
    } catch (err) {
      toast.error(err.message || 'Delete failed');
    }
  };

  const openDevices = async () => {
    setShowDevices(true);
    try {
      const res = await smsService.listDevices();
      setDevices(res.data?.devices || []);
    } catch {
      toast.error('Failed to load devices');
    }
  };

  const createDevice = async (e) => {
    e.preventDefault();
    if (!deviceName.trim()) return;
    try {
      const res = await smsService.createDevice({ name: deviceName.trim() });
      setRevealedToken(res.data?.token || '');
      setDeviceName('');
      const list = await smsService.listDevices();
      setDevices(list.data?.devices || []);
      toast.success('Device token created');
    } catch (err) {
      toast.error(err.message || 'Failed to create token');
    }
  };

  const modalCategories = categories.filter((c) =>
    form.transactionType === 'credit' ? c.type === 'income' : c.type === 'expense'
  );

  return (
    <div className="min-h-screen bg-bg max-w-lg mx-auto flex flex-col pb-24 animate-fade-in">
      <div className="flex items-center justify-between px-5 py-4">
        <button onClick={() => navigate(-1)} className="p-2 -ml-2 text-text-secondary">
          <ChevronLeft className="w-6 h-6" />
        </button>
        <h1 className="text-xl font-black text-text tracking-tight">Automated Entries</h1>
        <button
          onClick={openDevices}
          className="p-2 -mr-2 text-primary"
          title="iPhone Shortcut Devices"
        >
          <Smartphone className="w-5 h-5" />
        </button>
      </div>

      {/* Tabs */}
      <div className="px-5 mb-4">
        <div className="flex bg-surface-alt rounded-2xl p-1">
          {STATUS_TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all ${
                tab === t.id ? 'bg-primary text-bg-dark shadow-sm' : 'text-text-secondary'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      <div className="px-5 space-y-3 flex-1">
        {loading ? (
          <p className="text-center text-sm text-text-muted py-12">Loading automated entries...</p>
        ) : events.length === 0 ? (
          <EmptyState
            title="No automated entries"
            description="Forwarded bank SMS alerts from your iPhone Shortcut will appear here for review."
          />
        ) : (
          events.map((item) => {
            const acc = accounts.find((a) => a.id === item.accountId);
            const dt = item.transactionDate || item.receivedAt || item.createdAt;
            const isAccepted = item.processingStatus === 'accepted';
            return (
              <div key={item.id} className="p-4 rounded-2xl bg-surface-alt/50 border border-border/20 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-text truncate">
                        {item.recipient || item.bank || 'Bank SMS'}
                      </span>
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-surface text-text-secondary">
                        {item.transactionType || 'unknown'}
                      </span>
                    </div>
                    <p className="text-[11px] text-text-muted mt-0.5 truncate">
                      {item.bank || 'Unknown'}{item.accountLast4 ? ` ••${item.accountLast4}` : ''}
                      {acc ? ` · ${acc.name}` : ''} · {format(new Date(dt), 'MMM d, HH:mm')}
                    </p>
                    {item.notes && (
                      <p className="text-xs text-text-secondary mt-1 truncate">{item.notes}</p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <p className={`text-base font-black tabular-nums ${item.transactionType === 'credit' ? 'text-success' : 'text-text'}`}>
                      {item.amount != null
                        ? `${item.transactionType === 'credit' ? '+' : '-'}₹${item.amount.toLocaleString('en-IN')}`
                        : '—'}
                    </p>
                    <p className="text-[10px] font-semibold mt-0.5 text-text-muted capitalize">
                      {item.processingStatus.replace('_', ' ')}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-border/15">
                  {!isAccepted && (
                    <>
                      <button
                        onClick={() => openModal('accept', item)}
                        className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-primary text-bg-dark text-xs font-bold active:scale-95 transition-transform"
                      >
                        <Check className="w-3.5 h-3.5" /> Accept
                      </button>
                      <button
                        onClick={() => openModal('edit', item)}
                        className="p-2 rounded-xl bg-surface text-text-secondary hover:text-text"
                        title="Edit"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => handleDelete(item.id)}
                    className="p-2 rounded-xl bg-danger/10 text-danger ml-auto"
                    title="Delete"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Edit / Accept Modal */}
      {modal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md bg-bg border border-border/30 rounded-3xl p-5 space-y-3 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-text">
                {modal.mode === 'accept' ? 'Accept Entry' : 'Edit Entry'}
              </h2>
              <button onClick={() => setModal(null)} className="p-1 text-text-muted">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveModal} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-text-muted block mb-1">Type</label>
                  <select
                    value={form.transactionType}
                    onChange={(e) => setForm({ ...form, transactionType: e.target.value })}
                    className="w-full px-3 py-2.5 bg-surface-alt rounded-xl text-sm text-text outline-none"
                  >
                    <option value="debit">Debit (Expense)</option>
                    <option value="credit">Credit (Income)</option>
                    {modal.mode === 'edit' && (
                      <>
                        <option value="refund">Refund</option>
                        <option value="reversal">Reversal</option>
                        <option value="transfer">Transfer</option>
                        <option value="unknown">Unknown</option>
                      </>
                    )}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-text-muted block mb-1">Amount (₹)</label>
                  <input
                    type="number"
                    step="any"
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    className="w-full px-3 py-2.5 bg-surface-alt rounded-xl text-sm text-text outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-text-muted block mb-1">Account</label>
                  <select
                    value={form.accountId}
                    onChange={(e) => setForm({ ...form, accountId: e.target.value })}
                    className="w-full px-3 py-2.5 bg-surface-alt rounded-xl text-sm text-text outline-none"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-text-muted block mb-1">Category</label>
                  <select
                    value={form.categoryId}
                    onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                    className="w-full px-3 py-2.5 bg-surface-alt rounded-xl text-sm text-text outline-none"
                  >
                    {modalCategories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-text-muted block mb-1">Recipient</label>
                  <input
                    value={form.recipient}
                    onChange={(e) => setForm({ ...form, recipient: e.target.value })}
                    className="w-full px-3 py-2.5 bg-surface-alt rounded-xl text-sm text-text outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-text-muted block mb-1">Date</label>
                  <input
                    type="date"
                    value={form.transactionDate}
                    onChange={(e) => setForm({ ...form, transactionDate: e.target.value })}
                    className="w-full px-3 py-2.5 bg-surface-alt rounded-xl text-sm text-text outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-text-muted block mb-1">Notes</label>
                <input
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full px-3 py-2.5 bg-surface-alt rounded-xl text-sm text-text outline-none"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => setModal(null)} className="flex-1">
                  Cancel
                </Button>
                <Button type="submit" loading={saving} className="flex-1">
                  {modal.mode === 'accept' ? 'Accept & Add' : 'Save'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Devices Modal */}
      {showDevices && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md bg-bg border border-border/30 rounded-3xl p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-text">iPhone Shortcut Tokens</h2>
              <button onClick={() => setShowDevices(false)} className="p-1 text-text-muted">
                <X className="w-5 h-5" />
              </button>
            </div>

            {revealedToken && (
              <div className="p-3 rounded-2xl bg-success/10 border border-success/30 space-y-2">
                <p className="text-[11px] font-bold text-success uppercase">Copy token (shown once)</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 text-xs break-all text-text">{revealedToken}</code>
                  <button
                    onClick={() => { navigator.clipboard.writeText(revealedToken); toast.success('Copied'); }}
                    className="p-2 rounded-lg bg-surface text-text"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            <form onSubmit={createDevice} className="flex gap-2">
              <input
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                placeholder="Device name (e.g. iPhone)"
                className="flex-1 px-3 py-2.5 bg-surface-alt rounded-xl text-sm text-text outline-none"
              />
              <Button type="submit" size="sm">
                <Plus className="w-4 h-4" />
              </Button>
            </form>

            <div className="space-y-2">
              {devices.map((d) => (
                <div key={d.id} className="flex items-center justify-between p-3 rounded-xl bg-surface-alt/50">
                  <div>
                    <p className="text-sm font-semibold text-text">{d.name}</p>
                    <p className="text-[11px] text-text-muted font-mono">
                      {d.tokenPrefix}… · {d.revokedAt ? 'Revoked' : 'Active'}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <button
                      onClick={async () => {
                        const r = await smsService.regenerateDevice(d.id);
                        setRevealedToken(r.data?.token || '');
                        const list = await smsService.listDevices();
                        setDevices(list.data?.devices || []);
                      }}
                      className="p-2 rounded-lg bg-surface text-text-secondary"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                    {!d.revokedAt && (
                      <button
                        onClick={async () => {
                          await smsService.revokeDevice(d.id);
                          const list = await smsService.listDevices();
                          setDevices(list.data?.devices || []);
                        }}
                        className="p-2 rounded-lg bg-danger/10 text-danger"
                      >
                        <ShieldOff className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
