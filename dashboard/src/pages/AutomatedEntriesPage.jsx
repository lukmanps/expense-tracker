import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { Table, Tag } from 'antd';
import {
  Smartphone, Check, Pencil, Trash2, Search, Loader2, X, Copy,
  RefreshCw, ShieldOff, Plus, Inbox, AlertCircle, CheckCircle2, BookOpen,
  ExternalLink, Circle,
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

const API_ORIGIN = import.meta.env.VITE_API_URL
  ? import.meta.env.VITE_API_URL.replace(/\/$/, '')
  : window.location.origin;
const INGEST_URL = `${API_ORIGIN}/api/sms/ingest`;
const SHORTCUT_URL = 'https://www.icloud.com/shortcuts/c18e200048cb4f91a99da7572a67d303';

function copyToClipboard(text) {
  navigator.clipboard.writeText(text);
  toast.success('Copied to clipboard');
}

function ModalShell({ title, onClose, children, wide = false }) {
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className={`bg-white rounded-2xl border shadow-2xl w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} max-h-[90vh] flex flex-col animate-in fade-in slide-in-from-bottom-4 duration-200`}>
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
              <Button type="button" size="sm" variant="outline" onClick={() => copyToClipboard(revealedToken)}>
                <Copy size={14} />
              </Button>
            </div>
            <p className="text-[11px] text-emerald-700">
              Endpoint: <code>POST {INGEST_URL}</code>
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

function GuideStep({ number, title, children }) {
  return (
    <div className="flex gap-3">
      <div className="w-6 h-6 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
        {number}
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <p className="text-sm font-semibold text-gray-900">{title}</p>
        <div className="text-sm text-gray-600 space-y-2">{children}</div>
      </div>
    </div>
  );
}

function CopyableCode({ value }) {
  return (
    <div className="flex items-center gap-2">
      <code className="flex-1 text-xs bg-gray-50 px-3 py-2 rounded-xl border border-gray-200 break-all font-mono text-gray-800">
        {value}
      </code>
      <Button type="button" size="sm" variant="outline" onClick={() => copyToClipboard(value)}>
        <Copy size={14} />
      </Button>
    </div>
  );
}

function KeyValueTable({ rows }) {
  return (
    <div className="rounded-xl border border-gray-200 overflow-hidden">
      <table className="w-full text-xs">
        <tbody>
          {rows.map(([key, value]) => (
            <tr key={key} className="border-b border-gray-100 last:border-0">
              <td className="px-3 py-2 font-mono font-semibold text-gray-800 bg-gray-50 w-1/3 align-top">{key}</td>
              <td className="px-3 py-2 text-gray-600">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SetupChecklistItem({ done, children }) {
  return (
    <li className="flex items-start gap-2 text-sm">
      {done ? (
        <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
      ) : (
        <Circle size={16} className="text-gray-300 shrink-0 mt-0.5" />
      )}
      <span className={done ? 'text-gray-400 line-through' : 'text-gray-700'}>{children}</span>
    </li>
  );
}

// Shown until an active token exists and the Shortcut has called the API at least once
function SetupBanner({ devices, onGenerateToken, onOpenGuide }) {
  const activeDevices = devices.filter((d) => !d.revokedAt);
  const hasToken = activeDevices.length > 0;
  const isConnected = activeDevices.some((d) => d.lastUsedAt);

  if (isConnected) return null;

  return (
    <div className="rounded-2xl border border-primary/20 bg-primary/5 p-5 flex flex-col md:flex-row md:items-center gap-5">
      <div className="flex-1 space-y-3">
        <div>
          <p className="text-base font-bold text-gray-900">Set up SMS automation</p>
          <p className="text-sm text-gray-600 mt-0.5">
            {hasToken
              ? 'A token exists, but no SMS has been received yet. Finish the iPhone setup to start syncing.'
              : 'Bank SMS alerts from your iPhone will appear here once the Shortcut automation is set up.'}
          </p>
        </div>
        <ol className="space-y-1.5">
          <SetupChecklistItem done={hasToken}>Generate a device token</SetupChecklistItem>
          <SetupChecklistItem done={isConnected}>Add the Xpense shortcut on your iPhone</SetupChecklistItem>
          <SetupChecklistItem done={isConnected}>Create the Message automation and receive the first SMS</SetupChecklistItem>
        </ol>
      </div>
      <div className="flex flex-col gap-2 md:w-56 shrink-0">
        {!hasToken && (
          <Button onClick={onGenerateToken} className="gap-2">
            <Plus size={15} />
            Generate Token
          </Button>
        )}
        <Button asChild variant={hasToken ? 'default' : 'outline'} className="gap-2">
          <a href={SHORTCUT_URL} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={15} />
            Add Shortcut
          </a>
        </Button>
        <Button variant="ghost" onClick={onOpenGuide} className="gap-2">
          <BookOpen size={15} />
          View Setup Guide
        </Button>
      </div>
    </div>
  );
}

function SetupGuideModal({ onClose, onOpenDevices }) {
  const isLocalUrl = /localhost|127\.0\.0\.1/.test(INGEST_URL);

  return (
    <ModalShell title="iPhone SMS Automation Guide" onClose={onClose} wide>
      <div className="space-y-6">
        <p className="text-sm text-gray-600">
          Forward bank SMS alerts from an iPhone to Xpense using an Apple Shortcuts automation. Each SMS lands here
          as an automated entry and is only added to transactions after you accept it.
        </p>

        <GuideStep number={1} title="Generate a device token">
          <p>
            Register the iPhone under{' '}
            <button type="button" onClick={onOpenDevices} className="font-semibold text-primary hover:underline">
              iPhone Shortcut Tokens
            </button>{' '}
            and copy the <code className="text-xs font-mono">xps_sms_…</code> token. It is shown only once; regenerate
            it if lost.
          </p>
        </GuideStep>

        <GuideStep number={2} title="Add the Xpense shortcut">
          <p>Open this link on the iPhone and tap <strong>Add Shortcut</strong>:</p>
          <a
            href={SHORTCUT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline break-all"
          >
            <ExternalLink size={14} className="shrink-0" />
            {SHORTCUT_URL}
          </a>
          <p>Then check its URL and headers match step 5.</p>
        </GuideStep>

        <GuideStep number={3} title="Save the bank as a contact">
          <p>
            Bank SMS come from sender IDs like <code className="text-xs font-mono">JD-FEDBNK</code>. Create a contact
            (e.g. "Federal Bank") and add each sender ID you have seen (<code className="text-xs font-mono">JD-</code>,{' '}
            <code className="text-xs font-mono">VM-</code>, <code className="text-xs font-mono">AD-</code> prefixes) as
            its phone number, so the automation can match it.
          </p>
        </GuideStep>

        <GuideStep number={4} title="Create the automation">
          <p>
            In the <strong>Shortcuts</strong> app, open <strong>Automation → + → Message</strong>, choose the Xpense
            shortcut as the action, and set:
          </p>
          <KeyValueTable
            rows={[
              ['Sender', 'The bank contact from step 3'],
              ['Message Contains', <>Debited (add a second automation for Credited, or use a word every alert contains, such as <code className="font-mono">a/c</code>)</>],
              ['Run', 'Run Immediately'],
              ['Notify When Run', 'Off'],
            ]}
          />
        </GuideStep>

        <GuideStep number={5} title={'Check the "Get Contents of URL" settings'}>
          <p>URL</p>
          <CopyableCode value={INGEST_URL} />
          {isLocalUrl && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              This is a local address. On the iPhone, replace <code className="font-mono">localhost</code> with this
              computer's network IP (e.g. <code className="font-mono">http://192.168.1.28:3001</code>) and keep both on
              the same Wi-Fi.
            </p>
          )}
          <p>Method: <strong>POST</strong>. Headers:</p>
          <KeyValueTable
            rows={[
              ['Authorization', <>Bearer <span className="font-mono">xps_sms_…</span> (your token, with a space after "Bearer")</>],
              ['Content-Type', 'application/json'],
            ]}
          />
          <p>Request Body: <strong>JSON</strong> with these fields:</p>
          <KeyValueTable
            rows={[
              ['message', 'Shortcut Input → Message (required)'],
              ['sender', 'Shortcut Input → Sender'],
              ['receivedAt', 'Shortcut Input → Date Created (sent as-is; no formatting needed)'],
            ]}
          />
        </GuideStep>

        <GuideStep number={6} title="Test it">
          <p>
            Tapping ▶ in the editor sends an empty message (there is no SMS to read), so the server replies{' '}
            <em>"SMS message is required"</em>. To test manually, temporarily type a sample SMS into the{' '}
            <code className="text-xs font-mono">message</code> field, then switch it back to the Message variable.
          </p>
        </GuideStep>

        <div className="space-y-2">
          <p className="text-xs font-bold text-gray-500 uppercase tracking-wide">Server responses</p>
          <KeyValueTable
            rows={[
              ['201 parsed', 'Transaction recognised; appears under Pending Review as Ready'],
              ['202 pending_review', 'Not recognised (OTP, promo, unknown format); appears as Needs Review'],
              ['200 duplicate', 'Ref number already received (only when duplicate detection is enabled on the server)'],
              ['400', 'Body is invalid, usually an empty message'],
              ['401', 'Missing, wrong, or revoked token'],
            ]}
          />
        </div>

        <div className="p-4 rounded-2xl bg-gray-50 border border-gray-100 space-y-1.5">
          <p className="text-xs font-bold text-gray-600 uppercase tracking-wide">Limitations</p>
          <ul className="list-disc pl-5 text-xs text-gray-600 space-y-1">
            <li>Only new SMS trigger the automation; past messages in the inbox cannot be imported.</li>
            <li>If the phone is offline when the SMS arrives, the request fails and iOS does not retry it.</li>
            <li>"Message Contains" is plain text matching, not patterns.</li>
          </ul>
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
  const [showGuide, setShowGuide] = useState(false);
  const [devices, setDevices] = useState(null);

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

  useEffect(() => {
    if (!selectedAccountId) return;
    setDevices(null);
    loadDevices();
  }, [selectedAccountId]);

  async function loadDevices() {
    try {
      const res = await adminService.userSmsDevices(selectedAccountId);
      setDevices(res.data?.devices || []);
    } catch {
      setDevices(null);
    }
  }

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
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="outline" onClick={() => setShowGuide(true)} className="gap-2">
            <BookOpen size={15} />
            Setup Guide
          </Button>
          <Button variant="outline" onClick={() => setShowDevices(true)} className="gap-2">
            <Smartphone size={15} />
            iPhone Shortcut Tokens
          </Button>
        </div>
      </div>

      {devices && (
        <SetupBanner
          devices={devices}
          onGenerateToken={() => setShowDevices(true)}
          onOpenGuide={() => setShowGuide(true)}
        />
      )}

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

      {showGuide && (
        <SetupGuideModal
          onClose={() => setShowGuide(false)}
          onOpenDevices={() => { setShowGuide(false); setShowDevices(true); }}
        />
      )}

      {showDevices && (
        <DevicesModal
          userId={selectedAccountId}
          onClose={() => { setShowDevices(false); loadDevices(); }}
        />
      )}
    </div>
  );
}
