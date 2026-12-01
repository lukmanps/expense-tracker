import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { format, formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';
import { Table, Tag } from 'antd';
import {
  Smartphone, Check, Pencil, Trash2, Search, Loader2, X, Copy,
  RefreshCw, ShieldOff, Plus, Inbox, AlertCircle, CheckCircle2, BookOpen,
  ExternalLink, Circle, Mail, Zap, Unlink, AlertTriangle, FileText, Upload, Sparkles, Lock, MessageSquare,
  ArrowLeft, ChevronRight, CreditCard, Landmark,
} from 'lucide-react';
import { adminService } from '../services/admin.service.js';
import useAdminStore, { ACCOUNT_COLORS } from '../store/useAdminStore.js';
import AmountDisplay, { formatINR } from '../components/ui/AmountDisplay.jsx';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  EntryFormModal, ImportPdfModal, ModalShell, SourceCell, TX_TYPES,
} from '../components/automated/shared.jsx';

const STATUS_TABS = [
  { id: 'pending', label: 'Pending Review' },
  { id: 'accepted', label: 'Accepted' },
  { id: 'all', label: 'All' },
];

const SOURCE_FILTERS = [
  { value: 'all', label: 'All sources' },
  { value: 'sms', label: 'SMS' },
  { value: 'email', label: 'Email' },
  { value: 'statement', label: 'PDF documents' },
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

const GMAIL_RESULT_MESSAGES = {
  connected: ['success', 'Gmail connected. Importing recent payment emails…'],
  denied: ['error', 'Gmail access was not granted'],
};

// Re-sync on page open only if the last sync is older than this (push covers the rest)
const GMAIL_STALE_MS = 5 * 60 * 1000;

function GmailPanel({ userId, onImported }) {
  const [status, setStatus] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [busy, setBusy] = useState(false);
  const autoSynced = useRef(null);

  async function loadStatus() {
    try {
      const res = await adminService.gmailStatus(userId);
      setStatus(res.data);
      return res.data;
    } catch {
      setStatus(null);
      return null;
    }
  }

  async function runSync({ silent = false } = {}) {
    setSyncing(true);
    try {
      const res = await adminService.gmailSync(userId);
      const result = res.data || {};
      if (result.reauthRequired) {
        if (!silent) toast.error('Gmail access expired. Reconnect Gmail.');
      } else if (result.imported > 0) {
        toast.success(`Imported ${result.imported} payment email${result.imported === 1 ? '' : 's'}`);
        onImported();
      } else if (!silent) {
        toast.success('Gmail is up to date');
      }
    } catch (err) {
      if (!silent) toast.error(err.message || 'Gmail sync failed');
    } finally {
      setSyncing(false);
      loadStatus();
    }
  }

  useEffect(() => {
    setStatus(null);
    loadStatus().then((s) => {
      const conn = s?.connection;
      if (!conn || conn.status !== 'active' || s.syncing || autoSynced.current === userId) return;
      autoSynced.current = userId;
      const last = conn.lastSyncedAt ? new Date(conn.lastSyncedAt).getTime() : 0;
      if (Date.now() - last > GMAIL_STALE_MS) runSync({ silent: true });
    });
  }, [userId]);

  // The first import after connecting runs on the server in the background; poll until it finishes
  useEffect(() => {
    if (!status?.syncing) return undefined;
    const timer = setInterval(async () => {
      const s = await loadStatus();
      if (!s?.syncing) onImported();
    }, 3000);
    return () => clearInterval(timer);
  }, [status?.syncing]);

  async function handleConnect() {
    setBusy(true);
    try {
      const res = await adminService.gmailConnect(userId);
      window.location.href = res.data.url;
    } catch (err) {
      toast.error(err.message || 'Could not start Gmail connection');
      setBusy(false);
    }
  }

  async function handleDisconnect() {
    if (!window.confirm('Disconnect Gmail? Already imported entries are kept.')) return;
    setBusy(true);
    try {
      await adminService.gmailDisconnect(userId);
      toast.success('Gmail disconnected');
      await loadStatus();
    } catch (err) {
      toast.error(err.message || 'Disconnect failed');
    } finally {
      setBusy(false);
    }
  }

  if (!status) return null;

  if (!status.configured) {
    return (
      <div className="rounded-2xl border border-dashed border-gray-200 bg-white px-5 py-4 flex items-center gap-3 text-sm text-gray-500">
        <Mail size={18} className="text-gray-400 shrink-0" />
        Gmail import isn&apos;t set up on the server yet (missing Google OAuth settings).
      </div>
    );
  }

  const conn = status.connection;

  if (!conn) {
    return (
      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="w-11 h-11 rounded-xl bg-red-50 border border-red-100 flex items-center justify-center shrink-0">
          <Mail size={20} className="text-red-500" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-gray-900">Import payment emails from Gmail</p>
          <p className="text-xs text-gray-500 mt-0.5">
            Bank alerts and receipts are read (read-only access) and added here for review. Nothing is saved as a transaction until you accept it.
          </p>
        </div>
        <Button onClick={handleConnect} disabled={busy} className="gap-2 shrink-0">
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Mail size={15} />}
          Connect Gmail
        </Button>
      </div>
    );
  }

  const needsReauth = conn.status === 'reauth_required';
  const pushLive = status.pushEnabled && conn.watchExpiration && new Date(conn.watchExpiration) > new Date();
  const isSyncing = syncing || status.syncing;

  return (
    <div className={`rounded-2xl border bg-white p-5 shadow-sm ${needsReauth ? 'border-amber-200' : 'border-gray-100'}`}>
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="w-11 h-11 rounded-xl bg-red-50 border border-red-100 flex items-center justify-center shrink-0">
          <Mail size={20} className="text-red-500" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-bold text-gray-900 truncate">{conn.email}</p>
            {needsReauth ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                <AlertTriangle size={11} /> Reconnect needed
              </span>
            ) : pushLive ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                <Zap size={11} /> Live
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600">
                Manual sync
              </span>
            )}
          </div>
          <p className="text-xs text-gray-500 mt-0.5">
            {isSyncing
              ? 'Checking Gmail for payment emails…'
              : conn.lastSyncedAt
                ? `Last checked ${formatDistanceToNow(new Date(conn.lastSyncedAt), { addSuffix: true })}`
                : 'Not synced yet'}
            {' · '}
            {conn.importedCount} email{conn.importedCount === 1 ? '' : 's'} imported
          </p>
          {conn.lastError && (
            <p className="text-xs text-amber-700 mt-1 flex items-start gap-1">
              <AlertTriangle size={12} className="mt-0.5 shrink-0" /> {conn.lastError}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {needsReauth ? (
            <Button onClick={handleConnect} disabled={busy} className="gap-2">
              <RefreshCw size={15} /> Reconnect
            </Button>
          ) : (
            <Button variant="outline" onClick={() => runSync()} disabled={isSyncing} className="gap-2">
              <RefreshCw size={15} className={isSyncing ? 'animate-spin' : ''} />
              Sync now
            </Button>
          )}
          <Button
            variant="ghost"
            onClick={handleDisconnect}
            disabled={busy}
            className="gap-1.5 text-gray-500 hover:text-red-600 hover:bg-red-50"
            title="Disconnect Gmail"
          >
            <Unlink size={15} />
          </Button>
        </div>
      </div>
    </div>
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
  const [sourceFilter, setSourceFilter] = useState('all');
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkBusy, setBulkBusy] = useState(null); // 'accept' | 'delete' | null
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
  const [showImportPdf, setShowImportPdf] = useState(false);
  const [devices, setDevices] = useState(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  // Result of the Google OAuth redirect (?gmail=connected|denied|error)
  useEffect(() => {
    const result = searchParams.get('gmail');
    if (!result) return;
    const [kind, message] = GMAIL_RESULT_MESSAGES[result]
      || ['error', `Could not connect Gmail${searchParams.get('reason') ? `: ${searchParams.get('reason')}` : ''}`];
    toast[kind](message);
    setSearchParams({}, { replace: true });
  }, []);

  useEffect(() => {
    if (!selectedAccountId) return;
    adminService.userCategories(selectedAccountId)
      .then((r) => setCategories(r.categories || []))
      .catch(() => {});
  }, [selectedAccountId]);

  useEffect(() => {
    if (!selectedAccountId) return;
    loadEvents();
  }, [selectedAccountId, statusTab, sourceFilter, typeFilter, search, page, pageSize]);

  // A selection only makes sense for the rows currently on screen
  useEffect(() => {
    setSelectedIds([]);
  }, [selectedAccountId, statusTab, sourceFilter, typeFilter, search, page, pageSize]);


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
        source: sourceFilter === 'all' ? undefined : sourceFilter,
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

  const selectedRows = events.filter((e) => selectedIds.includes(e.id));
  const acceptableIds = selectedRows.filter((e) => e.processingStatus !== 'accepted').map((e) => e.id);

  async function handleBulkAccept() {
    if (!acceptableIds.length) return;
    const n = acceptableIds.length;
    if (!window.confirm(`Accept ${n} entr${n === 1 ? 'y' : 'ies'} as they are? Entries with no amount, or whose type isn't Debit/Credit, will be skipped so you can fix them.`)) return;
    setBulkBusy('accept');
    try {
      const res = await adminService.bulkAcceptSmsEvents(selectedAccountId, acceptableIds);
      const { accepted, failed, recategorised } = res.data;
      if (accepted) toast.success(`Accepted ${accepted} entr${accepted === 1 ? 'y' : 'ies'}`);
      if (recategorised) toast.success(`Also categorised ${recategorised} other pending entr${recategorised === 1 ? 'y' : 'ies'}`);
      if (failed.length) {
        // Group identical reasons so the message stays short
        const reasons = Object.entries(failed.reduce((acc, f) => ({ ...acc, [f.reason]: (acc[f.reason] || 0) + 1 }), {}));
        toast.warning(`${failed.length} not accepted`, {
          description: reasons.slice(0, 3).map(([reason, count]) => `${count} × ${reason}`).join(' · '),
          duration: 8000,
        });
      }
      await loadEvents();
      // Keep the ones that failed selected so they can be fixed or deleted
      setSelectedIds(failed.map((f) => f.id));
      refreshAccounts().catch(() => {});
    } catch (err) {
      toast.error(err.message || 'Bulk accept failed');
    } finally {
      setBulkBusy(null);
    }
  }

  async function handleBulkDelete() {
    const n = selectedIds.length;
    const acceptedCount = selectedRows.filter((e) => e.processingStatus === 'accepted').length;
    const keepNote = acceptedCount ? ` The ${acceptedCount} accepted one${acceptedCount === 1 ? '' : 's'} will stay in your transactions.` : '';
    if (!window.confirm(`Delete ${n} automated entr${n === 1 ? 'y' : 'ies'}?${keepNote}`)) return;
    setBulkBusy('delete');
    try {
      const res = await adminService.bulkDeleteSmsEvents(selectedAccountId, selectedIds);
      toast.success(`Deleted ${res.data.deleted} entr${res.data.deleted === 1 ? 'y' : 'ies'}`);
      setSelectedIds([]);
      await loadEvents();
    } catch (err) {
      toast.error(err.message || 'Bulk delete failed');
    } finally {
      setBulkBusy(null);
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
      title: 'Source',
      key: 'source',
      render: (_, row) => <SourceCell row={row} />,
    },
    {
      title: 'Bank & Account',
      key: 'bank',
      render: (_, row) => {
        const matchedAcc = subAccounts.find((a) => a.id === row.accountId);
        return (
          <div>
            <div className="text-sm font-semibold text-gray-800 truncate">
              {row.bank || row.merchant || row.sender || 'Unknown Bank'}
            </div>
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
      render: (_, row) => {
        const category = row.categoryId ? categories.find((c) => c.id === row.categoryId) : null;
        const auto = row.categorySource === 'learned' || row.categorySource === 'keyword';
        return (
          <div className="max-w-xs">
            <div className="text-sm font-medium text-gray-800 truncate">
              {row.recipient || row.merchant || row.notes || '—'}
            </div>
            <div className="text-[11px] text-gray-400 truncate mt-0.5">
              {[row.paymentMethod, row.reference ? `Ref ${row.reference}` : null].filter(Boolean).join(' · ') || row.parsingError || '—'}
            </div>
            {category && row.transactionType === 'debit' && (
              <span
                className="mt-1 inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                style={{ borderColor: `${category.color}55`, backgroundColor: `${category.color}14`, color: '#374151' }}
                title={
                  row.categorySource === 'learned'
                    ? 'Category learned from entries you accepted from this merchant'
                    : row.categorySource === 'keyword'
                      ? 'Category guessed from the merchant name'
                      : 'Category'
                }
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: category.color }} />
                <span className="truncate">{category.name}</span>
                {auto && <Sparkles size={10} className="shrink-0 text-indigo-500" />}
              </span>
            )}
          </div>
        );
      },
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
              Review SMS alerts and Gmail payment emails before accepting them into transactions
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
          <Button onClick={() => setShowImportPdf(true)} className="gap-2">
            <FileText size={15} />
            Import PDF
          </Button>
        </div>
      </div>

      <GmailPanel userId={selectedAccountId} onImported={loadEvents} />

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
        {selectedIds.length > 0 ? (
          <div className="flex min-h-[73px] flex-wrap items-center gap-3 border-b border-indigo-100 bg-indigo-50/70 p-4">
            <span className="text-sm font-semibold text-indigo-900">
              {selectedIds.length} selected
            </span>
            <button onClick={() => setSelectedIds([])} className="text-xs font-semibold text-indigo-600 hover:underline">
              Clear
            </button>
            <div className="ml-auto flex items-center gap-2">
              <Button
                onClick={handleBulkAccept}
                disabled={!acceptableIds.length || Boolean(bulkBusy)}
                className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
                title={acceptableIds.length ? undefined : 'All selected entries are already accepted'}
              >
                {bulkBusy === 'accept' ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                Accept {acceptableIds.length || ''}
              </Button>
              <Button
                variant="outline"
                onClick={handleBulkDelete}
                disabled={Boolean(bulkBusy)}
                className="gap-1.5 border-red-200 bg-white text-red-600 hover:bg-red-50 hover:text-red-700"
              >
                {bulkBusy === 'delete' ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                Delete {selectedIds.length}
              </Button>
            </div>
          </div>
        ) : (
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
          <div className="flex w-full items-center gap-2 sm:w-auto">
          <Select value={sourceFilter} onValueChange={(v) => { setSourceFilter(v); setPage(1); }}>
            <SelectTrigger className="w-[160px] bg-white border-gray-200">
              <SelectValue placeholder="All sources" />
            </SelectTrigger>
            <SelectContent>
              {SOURCE_FILTERS.map((f) => (
                <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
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
        </div>
        )}

        <Table
          columns={columns}
          dataSource={events}
          rowKey="id"
          loading={loading}
          rowSelection={{
            selectedRowKeys: selectedIds,
            onChange: (keys) => setSelectedIds(keys),
            columnWidth: 44,
          }}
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

      {showImportPdf && (
        <ImportPdfModal
          userId={selectedAccountId}
          accounts={subAccounts}
          onClose={() => setShowImportPdf(false)}
          onImported={loadEvents}
          onOpenStatement={(id) => navigate(`/statements/${id}`)}
        />
      )}
    </div>
  );
}
