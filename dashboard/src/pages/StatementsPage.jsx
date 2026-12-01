import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { Table, Tag } from 'antd';
import {
  ArrowLeft, Check, CheckCircle2, AlertCircle, FileText, Inbox, Loader2, Pencil, Search, Sparkles, Trash2, Upload, Users,
} from 'lucide-react';
import { adminService } from '../services/admin.service.js';
import useAdminStore from '../store/useAdminStore.js';
import AmountDisplay, { formatINR } from '../components/ui/AmountDisplay.jsx';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  EntryFormModal, ImportPdfModal, StatementProgress, StatementTitle, StatementsList, TX_TYPES,
} from '../components/automated/shared.jsx';

const TYPE_STYLES = {
  debit: 'bg-red-50 text-red-600 border-red-200',
  credit: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  refund: 'bg-blue-50 text-blue-600 border-blue-200',
  reversal: 'bg-indigo-50 text-indigo-600 border-indigo-200',
  transfer: 'bg-purple-50 text-purple-600 border-purple-200',
  unknown: 'bg-amber-50 text-amber-700 border-amber-200',
};

function StatusLabel({ status }) {
  if (status === 'accepted') {
    return <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600"><CheckCircle2 size={13} /> Accepted</span>;
  }
  if (status === 'pending_review') {
    return <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600"><AlertCircle size={13} /> Needs Review</span>;
  }
  return <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary"><Inbox size={13} /> Ready</span>;
}

function StatementDetail({ userId, statement, subAccounts, categories, onBack, onChanged, onDelete }) {
  const refreshAccounts = useAdminStore((s) => s.refreshAccounts);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkBusy, setBulkBusy] = useState(null);
  const [modal, setModal] = useState(null);
  const [movingAccount, setMovingAccount] = useState(false);

  async function moveToAccount(value) {
    setMovingAccount(true);
    try {
      await adminService.updateStatement(userId, statement.id, { accountId: value === 'none' ? null : value });
      toast.success(value === 'none' ? 'Statement unlinked from its account' : 'Statement moved');
      onChanged();
      load();
    } catch (err) {
      toast.error(err.message || 'Could not change the account');
    } finally {
      setMovingAccount(false);
    }
  }

  useEffect(() => { load(); }, [statement.id, page, pageSize, search, statusFilter, typeFilter]);
  useEffect(() => { setSelectedIds([]); }, [statement.id, page, pageSize, search, statusFilter, typeFilter]);

  async function load() {
    setLoading(true);
    try {
      const res = await adminService.userSmsEvents(userId, {
        statementId: statement.id,
        status: statusFilter,
        transactionType: typeFilter === 'all' ? undefined : typeFilter,
        search: search || undefined,
        page,
        limit: pageSize,
      });
      const data = res.data || res;
      setRows(data.items || []);
      setTotal(data.total || 0);
    } catch {
      toast.error('Failed to load statement transactions');
    } finally {
      setLoading(false);
    }
  }

  function afterChange() {
    load();
    onChanged();
    refreshAccounts().catch(() => {});
  }

  async function handleDelete(row) {
    if (!window.confirm('Delete this transaction from the statement?')) return;
    try {
      await adminService.deleteSmsEvent(userId, row.id);
      toast.success('Deleted');
      afterChange();
    } catch (err) {
      toast.error(err.message || 'Delete failed');
    }
  }

  const selectedRows = rows.filter((r) => selectedIds.includes(r.id));
  const acceptableIds = selectedRows.filter((r) => r.processingStatus !== 'accepted').map((r) => r.id);

  async function bulkAccept() {
    const n = acceptableIds.length;
    if (!n || !window.confirm(`Accept ${n} transaction${n === 1 ? '' : 's'} as they are? Ones with a type other than Debit/Credit will be skipped.`)) return;
    setBulkBusy('accept');
    try {
      const { data } = await adminService.bulkAcceptSmsEvents(userId, acceptableIds);
      if (data.accepted) toast.success(`Accepted ${data.accepted} transaction${data.accepted === 1 ? '' : 's'}`);
      if (data.recategorised) toast.success(`Also categorised ${data.recategorised} other pending entr${data.recategorised === 1 ? 'y' : 'ies'}`);
      if (data.failed.length) {
        const reasons = Object.entries(data.failed.reduce((acc, f) => ({ ...acc, [f.reason]: (acc[f.reason] || 0) + 1 }), {}));
        toast.warning(`${data.failed.length} not accepted`, {
          description: reasons.slice(0, 3).map(([reason, count]) => `${count} × ${reason}`).join(' · '),
          duration: 8000,
        });
      }
      afterChange();
      setSelectedIds(data.failed.map((f) => f.id));
    } catch (err) {
      toast.error(err.message || 'Bulk accept failed');
    } finally {
      setBulkBusy(null);
    }
  }

  async function bulkDelete() {
    const n = selectedIds.length;
    if (!window.confirm(`Delete ${n} transaction${n === 1 ? '' : 's'} from this statement? Accepted ones stay in your transactions.`)) return;
    setBulkBusy('delete');
    try {
      const { data } = await adminService.bulkDeleteSmsEvents(userId, selectedIds);
      toast.success(`Deleted ${data.deleted}`);
      setSelectedIds([]);
      afterChange();
    } catch (err) {
      toast.error(err.message || 'Bulk delete failed');
    } finally {
      setBulkBusy(null);
    }
  }

  const columns = [
    {
      title: 'Date',
      key: 'date',
      width: 120,
      render: (_, row) => (
        <span className="whitespace-nowrap text-sm font-medium text-gray-800">
          {row.transactionDate ? format(new Date(row.transactionDate), 'd MMM yyyy') : '—'}
        </span>
      ),
    },
    {
      title: 'Description',
      key: 'description',
      render: (_, row) => {
        const category = row.categoryId ? categories.find((c) => c.id === row.categoryId) : null;
        const auto = row.categorySource === 'learned' || row.categorySource === 'keyword';
        return (
          <div className="max-w-md">
            <div className="truncate text-sm font-medium text-gray-800" title={row.notes || ''}>{row.merchant || row.recipient || row.notes || '—'}</div>
            <div className="mt-0.5 truncate text-[11px] text-gray-400">
              {[row.paymentMethod, row.reference ? `Ref ${row.reference}` : null].filter(Boolean).join(' · ') || row.parsingError || row.notes || ''}
            </div>
            {row.parsingError && row.processingStatus !== 'accepted' && (
              <div className="mt-0.5 text-[11px] font-medium text-amber-600">{row.parsingError}</div>
            )}
            {category && row.transactionType === 'debit' && (
              <span
                className="mt-1 inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold text-gray-700"
                style={{ borderColor: `${category.color}55`, backgroundColor: `${category.color}14` }}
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
      title: 'Type',
      dataIndex: 'transactionType',
      key: 'type',
      width: 100,
      render: (t) => <Tag className={TYPE_STYLES[t] || TYPE_STYLES.unknown} style={{ textTransform: 'capitalize' }}>{t || 'unknown'}</Tag>,
    },
    {
      title: 'Amount',
      key: 'amount',
      align: 'right',
      width: 140,
      render: (_, row) => (
        <div>
          {row.amount != null
            ? <AmountDisplay amount={row.transactionType === 'credit' || row.transactionType === 'refund' ? row.amount : -row.amount} size="sm" />
            : <span className="text-xs text-gray-400">—</span>}
          {row.availableBalance != null && <div className="mt-0.5 text-[10px] text-gray-400">Bal {formatINR(row.availableBalance)}</div>}
        </div>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'processingStatus',
      key: 'status',
      width: 130,
      render: (s) => <StatusLabel status={s} />,
    },
    {
      title: '',
      key: 'actions',
      align: 'right',
      width: 170,
      render: (_, row) => (
        <div className="flex items-center justify-end gap-1.5">
          {row.processingStatus !== 'accepted' && (
            <>
              <Button size="sm" onClick={() => setModal({ mode: 'accept', event: row })} className="h-7 gap-1 bg-emerald-600 px-2.5 text-xs text-white hover:bg-emerald-700">
                <Check size={12} /> Accept
              </Button>
              <button onClick={() => setModal({ mode: 'edit', event: row })} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700" title="Edit">
                <Pencil size={14} />
              </button>
            </>
          )}
          <button onClick={() => handleDelete(row)} className="rounded-lg p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-500" title="Delete">
            <Trash2 size={14} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <button onClick={onBack} className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-gray-800">
            <ArrowLeft size={14} /> All statements
          </button>
          <div className="flex items-center gap-2 text-xs text-gray-500">
            Account
            <Select value={statement.account?.id || 'none'} onValueChange={moveToAccount} disabled={movingAccount}>
              <SelectTrigger className="h-8 w-[220px] border-gray-200 bg-white text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Not linked</SelectItem>
                {subAccounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>{a.name}{a.last4 ? ` ••${a.last4}` : ''}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid items-center gap-5 md:grid-cols-[minmax(0,2fr)_auto_auto_minmax(0,1.2fr)_auto]">
          <StatementTitle statement={statement} size="lg" />
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wide text-gray-400">Money out</p>
            <p className="text-base font-bold tabular-nums text-rose-600">-{formatINR(statement.totalDebit)}</p>
          </div>
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wide text-gray-400">Money in</p>
            <p className="text-base font-bold tabular-nums text-emerald-600">+{formatINR(statement.totalCredit)}</p>
          </div>
          <StatementProgress statement={statement} />
          <Button variant="ghost" onClick={() => onDelete(statement)} className="gap-1.5 text-gray-500 hover:bg-red-50 hover:text-red-600">
            <Trash2 size={15} /> Delete
          </Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
        {selectedIds.length > 0 ? (
          <div className="flex min-h-[73px] flex-wrap items-center gap-3 border-b border-indigo-100 bg-indigo-50/70 p-4">
            <span className="text-sm font-semibold text-indigo-900">{selectedIds.length} selected</span>
            <button onClick={() => setSelectedIds([])} className="text-xs font-semibold text-indigo-600 hover:underline">Clear</button>
            <div className="ml-auto flex items-center gap-2">
              <Button onClick={bulkAccept} disabled={!acceptableIds.length || Boolean(bulkBusy)} className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700">
                {bulkBusy === 'accept' ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Accept {acceptableIds.length || ''}
              </Button>
              <Button variant="outline" onClick={bulkDelete} disabled={Boolean(bulkBusy)} className="gap-1.5 border-red-200 bg-white text-red-600 hover:bg-red-50 hover:text-red-700">
                {bulkBusy === 'delete' ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />} Delete {selectedIds.length}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-between gap-3 border-b border-gray-100 bg-gray-50/30 p-4 sm:flex-row">
            <div className="relative w-full sm:max-w-xs">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                type="search"
                placeholder="Search description, ref…"
                className="border-gray-200 bg-white pl-9"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              />
            </div>
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
                <SelectTrigger className="w-[160px] border-gray-200 bg-white"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="pending">To review</SelectItem>
                  <SelectItem value="accepted">Accepted</SelectItem>
                </SelectContent>
              </Select>
              <Select value={typeFilter} onValueChange={(v) => { setTypeFilter(v); setPage(1); }}>
                <SelectTrigger className="w-[170px] border-gray-200 bg-white"><SelectValue placeholder="All Types" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  {TX_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}

        <Table
          columns={columns}
          dataSource={rows}
          rowKey="id"
          loading={loading}
          size="small"
          rowSelection={{ selectedRowKeys: selectedIds, onChange: (keys) => setSelectedIds(keys), columnWidth: 44 }}
          pagination={{
            current: page,
            pageSize,
            total,
            onChange: (p, sz) => { setPage(p); setPageSize(sz); },
            showSizeChanger: true,
            pageSizeOptions: ['20', '50', '100'],
          }}
        />
      </div>

      {modal && (
        <EntryFormModal
          mode={modal.mode}
          event={modal.event}
          userId={userId}
          subAccounts={subAccounts}
          categories={categories}
          onClose={() => setModal(null)}
          onSaved={() => { setModal(null); afterChange(); }}
        />
      )}
    </div>
  );
}

export default function StatementsPage() {
  const { statementId } = useParams();
  const navigate = useNavigate();
  const accounts = useAdminStore((s) => s.accounts);
  const isAccountsLoaded = useAdminStore((s) => s.isAccountsLoaded);
  const selectedAccountId = useAdminStore((s) => s.selectedAccountId);
  const selectedAccount = accounts.find((a) => a.id === selectedAccountId) || null;
  const subAccounts = selectedAccount?.accounts || [];

  const [statements, setStatements] = useState(null);
  const [loading, setLoading] = useState(false);
  const [categories, setCategories] = useState([]);
  const [showImport, setShowImport] = useState(false);

  useEffect(() => {
    if (!selectedAccountId) return;
    setStatements(null);
    loadStatements();
    adminService.userCategories(selectedAccountId).then((r) => setCategories(r.categories || [])).catch(() => {});
  }, [selectedAccountId]);

  async function loadStatements() {
    setLoading(true);
    try {
      const res = await adminService.userStatements(selectedAccountId);
      setStatements(res.data || []);
    } catch {
      toast.error('Failed to load statements');
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(statement) {
    const keep = statement.accepted ? ` ${statement.accepted} accepted transaction${statement.accepted === 1 ? '' : 's'} will be kept.` : '';
    if (!window.confirm(`Delete this statement and its ${statement.pending} unaccepted transaction${statement.pending === 1 ? '' : 's'}?${keep}`)) return;
    try {
      await adminService.deleteStatement(selectedAccountId, statement.id);
      toast.success('Statement deleted');
      navigate('/statements');
      loadStatements();
    } catch (err) {
      toast.error(err.message || 'Delete failed');
    }
  }

  if (!isAccountsLoaded) {
    return (
      <div className="flex h-64 flex-col items-center justify-center text-gray-400">
        <Loader2 className="mb-4 h-8 w-8 animate-spin text-primary" />
        <p className="font-medium">Loading statements...</p>
      </div>
    );
  }
  if (!selectedAccount) {
    return (
      <div className="flex h-64 flex-col items-center justify-center text-gray-400">
        <Users size={40} className="mb-4 opacity-40" />
        <p className="font-medium">No user selected</p>
      </div>
    );
  }

  const open = statementId ? statements?.find((s) => s.id === statementId) : null;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-sky-200 bg-sky-50">
            <FileText size={20} className="text-sky-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Statements</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">Bank and credit-card statements imported from PDFs, each with its own transactions</p>
          </div>
        </div>
        <Button onClick={() => setShowImport(true)} className="shrink-0 gap-2">
          <Upload size={15} /> Fetch statement
        </Button>
      </div>

      {statementId ? (
        open ? (
          <StatementDetail
            key={open.id}
            userId={selectedAccountId}
            statement={open}
            subAccounts={subAccounts}
            categories={categories}
            onBack={() => navigate('/statements')}
            onChanged={loadStatements}
            onDelete={handleDelete}
          />
        ) : statements ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-gray-200 bg-white py-14 text-gray-500">
            <p className="text-sm font-semibold text-gray-700">Statement not found</p>
            <Button variant="outline" size="sm" onClick={() => navigate('/statements')} className="gap-1.5"><ArrowLeft size={14} /> All statements</Button>
          </div>
        ) : (
          <div className="h-[200px] animate-pulse rounded-2xl bg-gray-100" />
        )
      ) : (
        <StatementsList
          statements={statements}
          accounts={subAccounts}
          loading={loading}
          onOpen={(s) => navigate(`/statements/${s.id}`)}
          onDelete={handleDelete}
          onImport={() => setShowImport(true)}
        />
      )}

      {showImport && (
        <ImportPdfModal
          userId={selectedAccountId}
          accounts={subAccounts}
          onClose={() => setShowImport(false)}
          onImported={loadStatements}
          onOpenStatement={(id) => { setShowImport(false); loadStatements(); navigate(`/statements/${id}`); }}
        />
      )}
    </div>
  );
}
