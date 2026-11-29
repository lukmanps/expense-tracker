import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { incomeService } from '../services/income.service';
import { categoryService } from '../services/category.service';
import useAccountStore from '../store/useAccountStore';
import AccountSelector from '../components/ui/AccountSelector';
import FilterChips from '../components/ui/FilterChips';
import EmptyState from '../components/ui/EmptyState';
import SwipeableRow from '../components/ui/SwipeableRow';
import { CardSkeleton } from '../components/ui/SkeletonLoader';
import { getIcon } from '../components/ui/CategoryGrid';
import { useDebounce } from '../hooks/useDebounce';
import { format } from 'date-fns';

export default function IncomePage() {
  const navigate = useNavigate();
  const selectedAccountId = useAccountStore((s) => s.selectedAccountId);
  const fetchAccounts = useAccountStore((s) => s.fetchAccounts);
  const [incomes, setIncomes] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedSource, setSelectedSource] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const debouncedSearch = useDebounce(search);

  useEffect(() => {
    categoryService.list('income')
      .then((res) => setCategories(res.categories || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadIncomes();
  }, [selectedSource, debouncedSearch, selectedAccountId]);

  const loadIncomes = async () => {
    try {
      setLoading(true);
      const params = {};
      if (selectedSource !== 'all') params.source = selectedSource;
      if (selectedAccountId && selectedAccountId !== 'all') params.accountId = selectedAccountId;
      if (debouncedSearch) params.search = debouncedSearch;
      const result = await incomeService.list(params);
      setIncomes(result.items);
    } catch {
      toast.error('Failed to load incomes');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await incomeService.delete(id);
      setIncomes((prev) => prev.filter((i) => i.id !== id));
      fetchAccounts();
      toast.success('Income deleted');
    } catch {
      toast.error('Failed to delete');
    }
  };

  const sourceFilters = [
    { value: 'all', label: 'All' },
    ...(categories.length > 0
      ? categories.map((c) => ({ value: c.name, label: c.name }))
      : [
          { value: 'Salary', label: 'Salary' },
          { value: 'Freelance', label: 'Freelance' },
          { value: 'Gift', label: 'Gift' },
          { value: 'Investment', label: 'Investment' },
        ]),
  ];

  return (
    <div className="animate-fade-in">
      <div className="sticky top-0 z-40 bg-bg/80 backdrop-blur-lg px-5 pt-4 pb-3">
        <div className="flex items-center justify-between mb-5">
          <h1 className="text-[28px] font-black text-text tracking-tight">
            Income<span className="text-primary">.</span>
          </h1>
          <button
            onClick={() => navigate('/add-income')}
            className="p-2 -mr-2 active:scale-95 transition-transform"
          >
            <Plus className="w-6 h-6 text-text" />
          </button>
        </div>

        <AccountSelector className="mb-3" showManage={false} />

        <div className="relative mb-3">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search income..."
            className="w-full pl-10 pr-4 py-2.5 bg-surface-alt border border-border rounded-xl text-sm text-text placeholder:text-text-muted focus:border-primary transition-all"
          />
        </div>

        <FilterChips options={sourceFilters} selected={selectedSource} onSelect={setSelectedSource} />
      </div>

      <div className="px-5 pt-3 space-y-2">
        {loading ? (
          [...Array(4)].map((_, i) => <CardSkeleton key={i} />)
        ) : incomes.length === 0 ? (
          <EmptyState title="No income recorded" description="Add your first income entry" />
        ) : (
          incomes.map((income) => {
            const cat = categories.find((c) => c.name.toLowerCase() === String(income.source || '').toLowerCase());
            const SourceIcon = getIcon(cat?.icon || 'banknote');
            const color = cat?.color || '#22C55E';
            return (
              <SwipeableRow
                key={income.id}
                onDelete={() => handleDelete(income.id)}
                onEdit={() => navigate(`/add-income?edit=${income.id}`)}
              >
                <div className="py-2.5">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 group-active:scale-95 transition-transform"
                      style={{ backgroundColor: `${color}18` }}
                    >
                      <SourceIcon className="w-5 h-5" style={{ color }} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-text">{income.source}</p>
                      <p className="text-xs text-text-muted truncate">
                        {income.notes || format(new Date(income.date), 'MMM d, yyyy')}
                        {selectedAccountId === 'all' && income.account?.name ? ` · ${income.account.name}` : ''}
                      </p>
                    </div>
                    <p className="text-sm font-semibold text-success flex-shrink-0 tabular-nums">
                      +₹{income.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </p>
                  </div>
                </div>
              </SwipeableRow>
            );
          })
        )}
      </div>
    </div>
  );
}
