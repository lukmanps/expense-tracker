import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ArrowLeftRight } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import useAccountStore from '../store/useAccountStore';
import { transferService } from '../services/transfer.service';
import Button from '../components/ui/Button';

export default function AddTransferPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editId = searchParams.get('edit');

  const accounts = useAccountStore((s) => s.accounts);
  const fetchAccounts = useAccountStore((s) => s.fetchAccounts);

  const [amount, setAmount] = useState('');
  const [fromAccountId, setFromAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (accounts.length === 0) {
      fetchAccounts();
    }
  }, []);

  useEffect(() => {
    if (accounts.length >= 2 && !editId) {
      if (!fromAccountId) setFromAccountId(accounts[0].id);
      if (!toAccountId) setToAccountId(accounts[1].id);
    } else if (accounts.length === 1 && !fromAccountId) {
      setFromAccountId(accounts[0].id);
    }
  }, [accounts, editId]);

  useEffect(() => {
    if (editId) {
      transferService.getById(editId).then((res) => {
        const t = res.transfer;
        setAmount(String(t.amount));
        setFromAccountId(t.fromAccountId);
        setToAccountId(t.toAccountId);
        setDate(format(new Date(t.date), 'yyyy-MM-dd'));
        setNotes(t.notes || '');
      }).catch(() => toast.error('Failed to load transfer'));
    }
  }, [editId]);

  const handleSwap = () => {
    setFromAccountId(toAccountId);
    setToAccountId(fromAccountId);
  };

  const handleSubmit = async () => {
    const numAmount = parseFloat(amount);
    if (!numAmount || numAmount <= 0) {
      toast.error('Enter a valid amount');
      return;
    }
    if (!fromAccountId || !toAccountId) {
      toast.error('Select both accounts');
      return;
    }
    if (fromAccountId === toAccountId) {
      toast.error('Source and destination accounts must be different');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        fromAccountId,
        toAccountId,
        amount: numAmount,
        date: new Date(date).toISOString(),
        notes: notes || null,
      };
      if (editId) {
        await transferService.update(editId, payload);
        toast.success('Transfer updated');
      } else {
        await transferService.create(payload);
        toast.success('Transfer recorded');
      }
      await fetchAccounts();
      navigate(-1);
    } catch (err) {
      toast.error(err.message || 'Failed to save transfer');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!editId || !window.confirm('Delete this transfer?')) return;
    setLoading(true);
    try {
      await transferService.delete(editId);
      await fetchAccounts();
      toast.success('Transfer deleted');
      navigate(-1);
    } catch {
      toast.error('Failed to delete transfer');
    } finally {
      setLoading(false);
    }
  };

  if (accounts.length < 2) {
    return (
      <div className="min-h-screen bg-bg max-w-lg mx-auto flex flex-col p-5">
        <button onClick={() => navigate(-1)} className="flex items-center gap-1 text-text-secondary p-2 -ml-2 self-start">
          <ChevronLeft className="w-6 h-6" />
          <span className="text-sm font-bold">Back</span>
        </button>
        <div className="flex-1 flex flex-col items-center justify-center text-center gap-3">
          <ArrowLeftRight className="w-10 h-10 text-primary opacity-60" />
          <h2 className="text-lg font-bold text-text">Add another account first</h2>
          <p className="text-sm text-text-muted max-w-xs">
            You need at least two accounts to transfer money between them.
          </p>
          <Button onClick={() => navigate('/accounts')}>Manage Accounts</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg max-w-lg mx-auto flex flex-col">
      <div className="flex items-center justify-between px-5 py-4">
        <button onClick={() => navigate(-1)} className="flex items-center gap-1 text-text-secondary p-2 -ml-2">
          <ChevronLeft className="w-6 h-6" />
          <span className="text-sm font-bold">Cancel</span>
        </button>
        <h1 className="text-2xl font-black text-text tracking-tight">{editId ? 'Edit Transfer' : 'Transfer'}</h1>
        <div className="w-[88px]" />
      </div>

      {/* Amount */}
      <div className="text-center py-6 px-5">
        <p className="text-sm text-text-muted mb-1">Enter amount</p>
        <div className="flex items-center justify-center text-[40px] font-bold text-text">
          <span className="mr-1 text-text-muted">₹</span>
          <input
            type="number"
            autoFocus
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            className="bg-transparent outline-none w-[200px] text-center placeholder:text-surface-alt"
          />
        </div>
      </div>

      {/* From / To Accounts */}
      <div className="px-5 pb-4 space-y-3">
        <div className="p-3.5 bg-surface-alt rounded-xl">
          <label className="text-[11px] font-bold text-text-muted uppercase tracking-wider block mb-1.5">From Account</label>
          <select
            value={fromAccountId}
            onChange={(e) => setFromAccountId(e.target.value)}
            className="w-full bg-transparent text-sm font-semibold text-text outline-none"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} (₹{(a.balance || 0).toLocaleString('en-IN')})
              </option>
            ))}
          </select>
        </div>

        <div className="flex justify-center -my-1">
          <button
            type="button"
            onClick={handleSwap}
            className="w-9 h-9 rounded-full bg-primary/15 text-primary flex items-center justify-center active:scale-95 transition-transform"
            title="Swap accounts"
          >
            <ArrowLeftRight className="w-4 h-4 rotate-90" />
          </button>
        </div>

        <div className="p-3.5 bg-surface-alt rounded-xl">
          <label className="text-[11px] font-bold text-text-muted uppercase tracking-wider block mb-1.5">To Account</label>
          <select
            value={toAccountId}
            onChange={(e) => setToAccountId(e.target.value)}
            className="w-full bg-transparent text-sm font-semibold text-text outline-none"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} (₹{(a.balance || 0).toLocaleString('en-IN')})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Date */}
      <div className="px-5 pb-3">
        <div className="flex items-center justify-between p-3.5 bg-surface-alt rounded-xl">
          <span className="text-sm font-medium text-text">Date</span>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="bg-transparent text-sm text-text-secondary text-right"
          />
        </div>
      </div>

      {/* Notes */}
      <div className="px-5 pb-4">
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Notes (Optional)"
          rows={2}
          className="w-full px-4 py-3 bg-surface-alt border border-border rounded-xl text-sm text-text placeholder:text-text-muted resize-none focus:border-primary transition-all"
        />
      </div>

      {/* Submit */}
      <div className="mt-auto px-5 pb-12 pt-2 space-y-2">
        <Button onClick={handleSubmit} size="full" loading={loading}>
          {editId ? 'Update Transfer' : 'Transfer Money'}
        </Button>
        {editId && (
          <button
            onClick={handleDelete}
            disabled={loading}
            className="w-full py-3.5 text-sm font-bold text-danger hover:bg-danger/10 rounded-2xl transition-all"
          >
            Delete Transfer
          </button>
        )}
      </div>
    </div>
  );
}
