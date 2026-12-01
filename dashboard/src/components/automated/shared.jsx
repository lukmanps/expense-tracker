// Pieces shared by the Automated Entries and Statements pages
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { format, formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';
import { Table, Tag } from 'antd';
import {
  Smartphone, Check, Pencil, Trash2, Search, Loader2, X, Copy,
  RefreshCw, ShieldOff, Plus, Inbox, AlertCircle, CheckCircle2, BookOpen,
  ExternalLink, Circle, Mail, Zap, Unlink, AlertTriangle, FileText, Upload, Sparkles, Lock, MessageSquare,
  ArrowLeft, ChevronRight, CreditCard, Landmark,
} from 'lucide-react';
import { adminService } from '../../services/admin.service.js';
import useAdminStore, { ACCOUNT_COLORS } from '../../store/useAdminStore.js';
import AmountDisplay, { formatINR } from '../ui/AmountDisplay.jsx';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export const TX_TYPES = [
  { value: 'debit', label: 'Debit (Expense)' },
  { value: 'credit', label: 'Credit (Income)' },
  { value: 'refund', label: 'Refund' },
  { value: 'reversal', label: 'Reversal' },
  { value: 'transfer', label: 'Transfer' },
  { value: 'unknown', label: 'Unknown' },
];

/** Gmail message id from an external id like "gmail:<id>" or "gmail:<id>:pdf0:3". */
export function gmailMessageId(externalId) {
  return externalId?.startsWith('gmail:') ? externalId.split(':')[1] : null;
}

export const SOURCE_META = {
  gmail: { label: 'Email', Icon: Mail, className: 'bg-red-50 text-red-600 border-red-100' },
  gmail_pdf: { label: 'Email PDF', Icon: FileText, className: 'bg-orange-50 text-orange-600 border-orange-100' },
  pdf_upload: { label: 'PDF upload', Icon: FileText, className: 'bg-sky-50 text-sky-700 border-sky-100' },
  sms: { label: 'SMS', Icon: MessageSquare, className: 'bg-emerald-50 text-emerald-700 border-emerald-100' },
};

export function SourceCell({ row }) {
  const meta = SOURCE_META[row.source] || SOURCE_META.sms;
  const messageId = gmailMessageId(row.externalId);
  const badge = (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${meta.className}`}>
      <meta.Icon size={11} /> {meta.label}
      {messageId && <ExternalLink size={10} className="opacity-60" />}
    </span>
  );
  // SMS senders are bank names; email senders are "Name <address>", so show just the name
  const from = row.sender ? row.sender.replace(/\s*<[^>]+>\s*$/, '').replace(/^"|"$/g, '') : null;
  return (
    <div className="min-w-0">
      {messageId ? (
        <a href={`https://mail.google.com/mail/u/0/#all/${messageId}`} target="_blank" rel="noreferrer" title="Open the email in Gmail">
          {badge}
        </a>
      ) : badge}
      {from && <div className="mt-1 max-w-[140px] truncate text-[11px] text-gray-400" title={row.sender}>{from}</div>}
    </div>
  );
}

export function ModalShell({ title, onClose, children, wide = false }) {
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

export function EntryFormModal({ mode, event, userId, subAccounts, categories, onClose, onSaved }) {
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
        const res = await adminService.acceptSmsEvent(userId, event.id, payload);
        toast.success(
          transactionType === 'credit'
            ? 'Accepted and added to Income'
            : 'Accepted and added to Expenses'
        );
        const recategorised = res?.data?.recategorised || 0;
        if (recategorised > 0) {
          toast.success(`Also categorised ${recategorised} other pending entr${recategorised === 1 ? 'y' : 'ies'} from this merchant`);
        }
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

const MAX_PDF_BYTES = 10 * 1024 * 1024;

function readAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new Error('Could not read the file'));
    reader.readAsDataURL(file);
  });
}

export function ImportPdfModal({ userId, accounts = [], onClose, onImported, onOpenStatement }) {
  const [file, setFile] = useState(null);
  const [password, setPassword] = useState('');
  const [accountId, setAccountId] = useState('auto');
  const [savePassword, setSavePassword] = useState(true);
  const statementAccounts = accounts.filter((a) => a.type !== 'cash' && a.type !== 'wallet');
  const chosenAccount = accounts.find((a) => a.id === accountId);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [dragging, setDragging] = useState(false);

  function pick(f) {
    if (!f) return;
    if (f.type !== 'application/pdf' && !/\.pdf$/i.test(f.name)) return setError('Choose a PDF file');
    if (f.size > MAX_PDF_BYTES) return setError('PDF must be 10 MB or smaller');
    setFile(f);
    setError('');
    setResult(null);
    setNeedsPassword(false);
    setPassword('');
  }

  async function handleImport() {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const data = await readAsBase64(file);
      const res = await adminService.importPdf(userId, {
        fileName: file.name,
        data,
        password: password || undefined,
        accountId: accountId === 'auto' ? undefined : accountId,
        savePassword: Boolean(password) && savePassword,
      });
      setResult(res.data);
      if (res.data.imported > 0) onImported();
    } catch (err) {
      if (err.status === 422 && /password/i.test(err.message)) {
        setNeedsPassword(true);
        setError(err.message);
      } else {
        setError(err.message || 'Import failed');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalShell title="Import PDF statement or invoice" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-gray-500">
          Bank and credit-card statements become one entry per transaction. Invoices and receipts become a single entry.
          Everything lands in <b>Pending Review</b>. Nothing is added to your transactions until you accept it.
        </p>

        <label
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files?.[0]); }}
          className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-8 text-center transition-colors ${
            dragging ? 'border-primary bg-primary/5' : 'border-gray-200 hover:border-primary/40 hover:bg-gray-50'
          }`}
        >
          <input type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          {file ? (
            <>
              <FileText size={28} className="text-primary" />
              <span className="text-sm font-semibold text-gray-800">{file.name}</span>
              <span className="text-xs text-gray-400">{(file.size / 1024).toFixed(0)} KB · click to choose another</span>
            </>
          ) : (
            <>
              <Upload size={28} className="text-gray-400" />
              <span className="text-sm font-semibold text-gray-700">Drop a PDF here or click to choose</span>
              <span className="text-xs text-gray-400">Up to 10 MB · text PDFs only (not scanned photos)</span>
            </>
          )}
        </label>

        {statementAccounts.length > 0 && (
          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-gray-800">Account</label>
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Detect from the statement</SelectItem>
                {statementAccounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    <span className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: a.color || '#6366f1' }} />
                      {a.name}{a.last4 ? ` ••${a.last4}` : ''}{a.hasStatementPassword ? ' 🔒' : ''}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-gray-400">Saved statement passwords are tried automatically, so a locked PDF usually opens without typing one.</p>
          </div>
        )}

        {(needsPassword || password) && (
          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-sm font-semibold text-gray-800"><Lock size={14} /> PDF password</label>
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleImport(); }}
              placeholder="Often your DOB (DDMMYYYY) or part of your name + DOB"
              autoFocus
            />
            <label className="flex items-center gap-2 text-xs text-gray-600">
              <input type="checkbox" checked={savePassword} onChange={(e) => setSavePassword(e.target.checked)} className="h-3.5 w-3.5 accent-primary" />
              Remember this password for {chosenAccount ? chosenAccount.name : 'the statement\'s account'} (stored encrypted)
            </label>
          </div>
        )}
        {!needsPassword && !password && file && (
          <button type="button" onClick={() => setNeedsPassword(true)} className="text-xs font-semibold text-primary hover:underline">
            This PDF has a password
          </button>
        )}

        {error && (
          <p className="flex items-start gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" /> {error}
          </p>
        )}

        {result && (
          <div className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {result.passwordSaved && <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold"><Lock size={12} /> Password saved. Future statements for this account will open automatically.</p>}
            {result.mode === 'statement' ? (
              <>
                <p className="font-semibold">
                  Read {result.rows} transaction{result.rows === 1 ? '' : 's'} from this {result.statementType === 'card' ? 'card statement' : 'bank statement'}.
                </p>
                <p className="mt-1">
                  {result.imported} added for review
                  {result.alreadyImported ? ` · ${result.alreadyImported} already imported earlier` : ''}
                  {result.possibleDuplicates ? ` · ${result.possibleDuplicates} flagged as possible duplicates of existing SMS/email entries` : ''}
                </p>
              </>
            ) : result.imported ? (
              <p className="font-semibold">Added 1 entry for review{result.status === 'pending_review' ? '. Check its amount and type before accepting.' : '.'}</p>
            ) : (
              <p className="font-semibold">This document was already imported.</p>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 border-t pt-4">
          {result?.statementId && onOpenStatement && (
            <Button variant="outline" className="mr-auto gap-1.5" onClick={() => onOpenStatement(result.statementId)}>
              View statement <ChevronRight size={14} />
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>{result ? 'Done' : 'Cancel'}</Button>
          <Button onClick={handleImport} disabled={!file || busy || (needsPassword && !password)} className="gap-2">
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
            {result ? 'Import again' : 'Import'}
          </Button>
        </div>
      </div>
    </ModalShell>
  );
}

export function formatPeriod(start, end) {
  if (!start || !end) return null;
  const s = new Date(start);
  const e = new Date(end);
  return s.getFullYear() === e.getFullYear()
    ? `${format(s, 'd MMM')} – ${format(e, 'd MMM yyyy')}`
    : `${format(s, 'd MMM yyyy')} – ${format(e, 'd MMM yyyy')}`;
}

export function StatementTitle({ statement, size = 'md' }) {
  const Icon = statement.statementType === 'card' ? CreditCard : Landmark;
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className={`flex shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-100 ${size === 'lg' ? 'h-12 w-12' : 'h-10 w-10'}`}>
        <Icon size={size === 'lg' ? 22 : 18} />
      </div>
      <div className="min-w-0">
        <p className={`truncate font-bold text-gray-900 ${size === 'lg' ? 'text-lg' : 'text-sm'}`}>
          {statement.bank || 'Statement'}
          {statement.accountLast4 && <span className="ml-1.5 font-mono text-xs font-semibold text-gray-400">••{statement.accountLast4}</span>}
        </p>
        <p className="truncate text-xs text-gray-500" title={statement.fileName}>
          {statement.statementType === 'card' ? 'Credit-card statement' : 'Bank statement'}
          {formatPeriod(statement.periodStart, statement.periodEnd) ? ` · ${formatPeriod(statement.periodStart, statement.periodEnd)}` : ''}
          {' · '}{statement.fileName}
        </p>
      </div>
    </div>
  );
}

export function StatementProgress({ statement }) {
  const pct = statement.entries ? (statement.accepted / statement.entries) * 100 : 0;
  return (
    <div className="w-full">
      <div className="h-1.5 overflow-hidden rounded-full bg-gray-100">
        <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-[11px] text-gray-500">
        {statement.accepted} of {statement.entries} accepted
        {statement.needsReview > 0 && <span className="font-semibold text-amber-600"> · {statement.needsReview} need review</span>}
      </p>
    </div>
  );
}

function StatementCard({ statement: s, onOpen, onDelete }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(s)}
      onKeyDown={(e) => { if (e.key === 'Enter') onOpen(s); }}
      className="group grid cursor-pointer items-center gap-4 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-gray-200 hover:shadow-md md:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)_auto]"
    >
      <StatementTitle statement={s} />
      <div>
        <p className="text-[11px] font-medium uppercase tracking-wide text-gray-400">Money out</p>
        <p className="text-sm font-bold tabular-nums text-rose-600">-{formatINR(s.totalDebit)}</p>
      </div>
      <div>
        <p className="text-[11px] font-medium uppercase tracking-wide text-gray-400">Money in</p>
        <p className="text-sm font-bold tabular-nums text-emerald-600">+{formatINR(s.totalCredit)}</p>
      </div>
      <StatementProgress statement={s} />
      <div className="flex items-center justify-end gap-1">
        <span className="mr-1 hidden text-[11px] text-gray-400 lg:inline">
          {s.source === 'gmail_pdf' ? 'From Gmail' : 'Uploaded'} · {format(new Date(s.createdAt), 'd MMM')}
        </span>
        <button
          onClick={(e) => { e.stopPropagation(); onDelete(s); }}
          className="rounded-lg p-1.5 text-gray-300 hover:bg-red-50 hover:text-red-500"
          title="Delete statement"
        >
          <Trash2 size={15} />
        </button>
        <ChevronRight size={18} className="text-gray-300 transition-transform group-hover:translate-x-0.5 group-hover:text-gray-500" />
      </div>
    </div>
  );
}

/**
 * Statements grouped under the account they belong to (in the user's account order), then unassigned ones.
 */
export function StatementsList({ statements, accounts = [], loading, onOpen, onDelete, onImport }) {
  if (loading && !statements) {
    return (
      <div className="space-y-3">
        {[0, 1, 2].map((i) => <div key={i} className="h-[92px] animate-pulse rounded-2xl bg-gray-100" />)}
      </div>
    );
  }
  if (!statements?.length) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-gray-200 bg-white py-14 text-center text-gray-500">
        <FileText size={30} className="text-gray-300" />
        <p className="text-sm font-semibold text-gray-700">No statements imported yet</p>
        <p className="max-w-sm text-xs">Upload a bank or credit-card statement PDF. Each statement gets its own page where you can review its transactions.</p>
        <Button size="sm" onClick={onImport} className="mt-2 gap-1.5"><Upload size={14} /> Fetch statement</Button>
      </div>
    );
  }

  const groups = [];
  for (const account of accounts) {
    const items = statements.filter((s) => s.account?.id === account.id);
    if (items.length) groups.push({ key: account.id, account, items });
  }
  const unassigned = statements.filter((s) => !s.account || !accounts.some((a) => a.id === s.account.id));
  if (unassigned.length) groups.push({ key: 'none', account: null, items: unassigned });

  return (
    <div className="space-y-7">
      {groups.map(({ key, account, items }) => (
        <section key={key}>
          <div className="mb-3 flex items-center gap-2">
            {account ? (
              <>
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: account.color || '#6366f1' }} />
                <h2 className="text-sm font-bold text-gray-900">{account.name}</h2>
                {account.last4 && <span className="font-mono text-xs text-gray-400">••{account.last4}</span>}
                {account.hasStatementPassword && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-500" title="A statement password is saved on this account">
                    <Lock size={10} /> Password saved
                  </span>
                )}
              </>
            ) : (
              <h2 className="text-sm font-bold text-gray-500">Not linked to an account</h2>
            )}
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-500">{items.length}</span>
          </div>
          <div className="space-y-3">
            {items.map((s) => <StatementCard key={s.id} statement={s} onOpen={onOpen} onDelete={onDelete} />)}
          </div>
        </section>
      ))}
    </div>
  );
}
