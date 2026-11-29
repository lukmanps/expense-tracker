import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { toast } from 'sonner';
import { incomeService } from '../services/income.service';
import { categoryService } from '../services/category.service';
import useAccountStore from '../store/useAccountStore';
import Button from '../components/ui/Button';
import CategoryGrid from '../components/ui/CategoryGrid';
import { format } from 'date-fns';

const fallbackCategories = [
  { id: 'Salary', name: 'Salary', icon: 'banknote', color: '#22C55E' },
  { id: 'Freelance', name: 'Freelance', icon: 'laptop', color: '#8B5CF6' },
  { id: 'Gift', name: 'Gift', icon: 'gift', color: '#F97316' },
  { id: 'Investment', name: 'Investment', icon: 'trending-up', color: '#06B6D4' },
  { id: 'Other Income', name: 'Other Income', icon: 'plus-circle', color: '#78716C' },
];

export default function AddIncomePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editId = searchParams.get('edit');

  const accounts = useAccountStore((s) => s.accounts);
  const fetchAccounts = useAccountStore((s) => s.fetchAccounts);
  const getDefaultAccountId = useAccountStore((s) => s.getDefaultAccountId);

  const [amount, setAmount] = useState('0');
  const [categories, setCategories] = useState([]);
  const [selectedCatId, setSelectedCatId] = useState('');
  const [legacySource, setLegacySource] = useState('');
  const [accountId, setAccountId] = useState(() => getDefaultAccountId());
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!editId && !accountId && accounts.length > 0) {
      setAccountId(getDefaultAccountId());
    }
  }, [accounts, editId]);

  useEffect(() => {
    let loadedCats = fallbackCategories;
    categoryService.list('income').then((res) => {
      loadedCats = res.categories?.length > 0 ? res.categories : fallbackCategories;
      setCategories(loadedCats);
      if (!editId && loadedCats.length > 0) {
        setSelectedCatId((prev) => prev || loadedCats[0].id);
      }
    }).catch(() => {
      setCategories(fallbackCategories);
      if (!editId) setSelectedCatId(fallbackCategories[0].id);
    });

    if (editId) {
      incomeService.getById(editId).then((res) => {
        const i = res.income;
        setAmount(String(i.amount));
        setLegacySource(i.source);
        if (i.accountId) setAccountId(i.accountId);
        setDate(format(new Date(i.date), 'yyyy-MM-dd'));
        setNotes(i.notes || '');
      });
    }
  }, [editId]);

  useEffect(() => {
    if (legacySource && categories.length > 0) {
      const match = categories.find((c) => c.name.toLowerCase() === legacySource.toLowerCase());
      if (match) setSelectedCatId(match.id);
    }
  }, [legacySource, categories]);

  const handleSubmit = async () => {
    const numAmount = parseFloat(amount);
    if (!numAmount || numAmount <= 0) {
      toast.error('Enter a valid amount');
      return;
    }

    const selectedCat = categories.find((c) => c.id === selectedCatId);
    const sourceName = selectedCat?.name || legacySource || 'Salary';

    setLoading(true);
    try {
      const data = {
        amount: numAmount,
        source: sourceName,
        ...(accountId ? { accountId } : {}),
        date: new Date(date).toISOString(),
        notes: notes || null,
      };

      if (editId) {
        await incomeService.update(editId, data);
        toast.success('Income updated');
      } else {
        await incomeService.create(data);
        toast.success('Income added');
      }
      fetchAccounts();
      navigate(-1);
    } catch (err) {
      toast.error(err.message || 'Failed to save');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg max-w-lg mx-auto flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4">
        <button onClick={() => navigate(-1)} className="flex items-center gap-1 text-text-secondary p-2 -ml-2">
          <ChevronLeft className="w-6 h-6" />
          <span className="text-sm font-bold">Cancel</span>
        </button>
        <h1 className="text-2xl font-black text-text tracking-tight">{editId ? 'Edit Income' : 'Add Income'}</h1>
        <div className="w-[88px]" />
      </div>

      {/* Amount Input */}
      <div className="text-center py-6 px-5 mb-2">
        <p className="text-sm text-text-muted mb-2">Enter amount</p>
        <div className="flex items-center justify-center text-[40px] font-bold text-text">
          <span className="mr-1 text-text-muted">₹</span>
          <input
            type="number"
            autoFocus
            value={amount === '0' ? '' : amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            className="bg-transparent outline-none w-[200px] text-center placeholder:text-surface-alt"
          />
        </div>
      </div>

      {/* Income Category Grid */}
      <div className="px-5 pb-4">
        <h3 className="text-sm font-medium text-text mb-2">Category</h3>
        <CategoryGrid
          categories={categories}
          selected={selectedCatId}
          onSelect={(id) => {
            setSelectedCatId(id);
            setLegacySource('');
          }}
          columns={5}
        />
      </div>

      {/* Account */}
      {accounts.length > 0 && (
        <div className="px-5 pb-3">
          <div className="flex items-center justify-between p-3.5 bg-surface-alt rounded-xl">
            <span className="text-sm font-medium text-text">Account</span>
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="bg-transparent text-sm font-semibold text-text text-right outline-none"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Date */}
      <div className="px-5 pb-3">
        <div className="flex items-center p-3.5 bg-surface-alt rounded-xl gap-3">
          <span className="text-sm text-text-muted">📅</span>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="bg-transparent text-sm text-text flex-1"
          />
        </div>
      </div>

      {/* Notes */}
      <div className="px-5 pb-3">
        <h3 className="text-sm font-medium text-text mb-2">Notes</h3>
        <input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Add a note..."
          className="w-full px-4 py-3 bg-surface-alt border border-border rounded-xl text-sm text-text placeholder:text-text-muted focus:border-primary transition-all"
        />
      </div>

      {/* Submit */}
      <div className="mt-auto px-5 pb-22 pt-6">
        <Button onClick={handleSubmit} size="full" loading={loading}>
          {editId ? 'Update Income' : 'Save Income'}
        </Button>
      </div>
    </div>
  );
}
