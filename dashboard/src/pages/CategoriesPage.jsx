import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, X, Pencil, Trash2, Tag, Loader2, Users, Search, Lock, ArrowDownRight, ArrowUpRight } from 'lucide-react';
import * as Icons from 'lucide-react';
import { toast } from 'sonner';
import { adminService } from '../services/admin.service.js';
import useAdminStore from '../store/useAdminStore.js';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

// --- Constants ---
const PRESET_COLORS = [
  '#C8E972', '#EF4444', '#F59E0B', '#22C55E', '#3B82F6',
  '#8B5CF6', '#EC4899', '#14B8A6', '#F97316', '#6366F1',
  '#F43F5E', '#06B6D4', '#78716C',
];

const PRESET_ICONS = [
  'utensils', 'car', 'shopping-bag', 'home', 'receipt',
  'film', 'heart', 'book-open', 'plane', 'gift',
  'laptop', 'banknote', 'trending-up', 'plus-circle', 'tag',
];

const CATEGORY_ICONS = {
  'utensils': Icons.UtensilsCrossed,
  'car': Icons.Car,
  'shopping-bag': Icons.ShoppingBag,
  'home': Icons.Home,
  'receipt': Icons.Receipt,
  'film': Icons.Film,
  'heart': Icons.Heart,
  'book-open': Icons.BookOpen,
  'plane': Icons.Plane,
  'more-horizontal': Icons.MoreHorizontal,
  'banknote': Icons.Banknote,
  'laptop': Icons.Laptop,
  'gift': Icons.Gift,
  'trending-up': Icons.TrendingUp,
  'plus-circle': Icons.PlusCircle,
  'circle': Icons.Circle,
  'tag': Icons.Tag,
};

function CategoryIcon({ iconName, className, style, size = 18 }) {
  const IconComp = CATEGORY_ICONS[iconName] || Icons.Circle;
  return <IconComp className={className} style={style} size={size} />;
}

const TYPE_TABS = [
  { value: 'expense', label: 'Expenses', icon: ArrowUpRight },
  { value: 'income', label: 'Income', icon: ArrowDownRight },
];

function CategoryTile({ cat, onEdit, onDelete }) {
  const color = cat.color || '#6366F1';
  const editable = !cat.isDefault;
  return (
    <div
      onClick={editable ? () => onEdit(cat) : undefined}
      className={cn(
        'group relative flex items-center gap-3 rounded-2xl border bg-white p-3 transition-all duration-200',
        editable
          ? 'cursor-pointer border-gray-100 hover:-translate-y-0.5 hover:border-gray-200 hover:shadow-md'
          : 'border-gray-100/80 bg-gray-50/60'
      )}
    >
      <div
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
        style={{ backgroundColor: `${color}1A`, boxShadow: `inset 0 0 0 1px ${color}33` }}
      >
        <CategoryIcon iconName={cat.icon} style={{ color }} size={20} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-gray-900" title={cat.name}>{cat.name}</p>
        <p className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-gray-400">
          {editable ? (
            <>
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
              Custom
            </>
          ) : (
            <>
              <Lock size={10} />
              Built-in
            </>
          )}
        </p>
      </div>
      {editable && (
        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          <button
            onClick={(e) => { e.stopPropagation(); onEdit(cat); }}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
            title="Edit category"
          >
            <Pencil size={14} />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onDelete(cat.id); }}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-rose-50 hover:text-rose-600"
            title="Delete category"
          >
            <Trash2 size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

function SectionHeader({ title, count, hint }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="flex items-center gap-2 text-sm font-bold text-gray-900">
        {title}
        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-500">{count}</span>
      </h2>
      {hint && <p className="hidden text-xs text-gray-400 sm:block">{hint}</p>}
    </div>
  );
}

function ModalShell({ title, onClose, children }) {
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-background rounded-2xl border shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col animate-in fade-in slide-in-from-bottom-4 duration-200">
        <div className="flex items-center justify-between px-6 py-4 border-b shrink-0">
          <h2 className="text-lg font-bold text-foreground">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors">
            <X size={18} />
          </button>
        </div>
        <div className="overflow-y-auto flex-1 px-6 py-5">
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
}

export default function CategoriesPage() {
  const accounts = useAdminStore((s) => s.accounts);
  const isAccountsLoaded = useAdminStore((s) => s.isAccountsLoaded);
  const selectedAccountId = useAdminStore((s) => s.selectedAccountId);
  const selectedIdx = accounts.findIndex((a) => a.id === selectedAccountId);
  const selectedAccount = selectedIdx >= 0 ? accounts[selectedIdx] : null;

  const [allCategories, setAllCategories] = useState([]);
  const [typeFilter, setTypeFilter] = useState('expense');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    icon: 'tag',
    color: '#C8E972',
    type: 'expense',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (selectedAccountId) {
      loadCategories();
    }
  }, [selectedAccountId]);

  const loadCategories = async () => {
    try {
      setLoading(true);
      const resData = await adminService.userCategories(selectedAccountId);
      setAllCategories((resData.data || resData).categories || []);
    } catch {
      toast.error('Failed to load categories');
    } finally {
      setLoading(false);
    }
  };

  const countsByType = useMemo(() => ({
    expense: allCategories.filter((c) => c.type === 'expense').length,
    income: allCategories.filter((c) => c.type === 'income').length,
  }), [allCategories]);

  const { customCats, systemCats } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const visible = allCategories
      .filter((c) => c.type === typeFilter)
      .filter((c) => !q || c.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
    return {
      customCats: visible.filter((c) => !c.isDefault),
      systemCats: visible.filter((c) => c.isDefault),
    };
  }, [allCategories, typeFilter, query]);

  const handleSave = async () => {
    if (!formData.name.trim()) {
      toast.error('Name is required');
      return;
    }
    setSaving(true);
    try {
      if (editingId) {
        const res = await adminService.updateCategory(selectedAccountId, editingId, formData);
        setAllCategories((prev) => prev.map((c) => (c.id === editingId ? res.data?.category || res.category : c)));
        toast.success('Category updated');
      } else {
        const res = await adminService.createCategory(selectedAccountId, { ...formData, type: typeFilter });
        const newCat = res.data?.category || res.category;
        setAllCategories((prev) => [...prev, newCat]);
        toast.success('Category created');
      }
      closeForm();
    } catch (err) {
      toast.error(err.response?.data?.error || err.message || 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this category?')) return;
    try {
      await adminService.deleteCategory(selectedAccountId, id);
      setAllCategories((prev) => prev.filter((c) => c.id !== id));
      toast.success('Category deleted');
    } catch (err) {
      toast.error(err.response?.data?.error || err.message || 'Cannot delete this category');
    }
  };

  const openCreate = () => {
    setEditingId(null);
    setFormData({ name: '', icon: 'tag', color: '#C8E972', type: typeFilter });
    setShowForm(true);
  };

  const openEdit = (cat) => {
    setEditingId(cat.id);
    setFormData({ name: cat.name, icon: cat.icon, color: cat.color, type: cat.type });
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
    setFormData({ name: '', icon: 'tag', color: '#C8E972', type: 'expense' });
  };

  if (!isAccountsLoaded) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-gray-400">
        <Loader2 className="h-8 w-8 animate-spin text-primary mb-4" />
        <p className="font-medium text-gray-600 animate-pulse">Loading accounts...</p>
      </div>
    );
  }

  if (!selectedAccount) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-gray-400">
        <Users size={42} className="mb-4 opacity-30" />
        <p className="font-semibold text-gray-600">No account selected</p>
        <p className="text-sm mt-1">Select an account from the top-bar dropdown.</p>
      </div>
    );
  }

  const typeLabel = typeFilter === 'expense' ? 'expense' : 'income';
  const nothingMatches = !loading && customCats.length === 0 && systemCats.length === 0;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10">
            <Tag size={20} className="text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-gray-900">Categories</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Organise how {selectedAccount.name}&apos;s money is grouped across expenses and income
            </p>
          </div>
        </div>
        <Button onClick={openCreate} className="h-10 gap-1.5 shrink-0">
          <Plus size={16} /> New Category
        </Button>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex w-max gap-1 rounded-xl border border-gray-200/70 bg-white p-1 shadow-sm">
          {TYPE_TABS.map((t) => {
            const active = typeFilter === t.value;
            const TabIcon = t.icon;
            return (
              <button
                key={t.value}
                onClick={() => setTypeFilter(t.value)}
                className={cn(
                  'flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-all duration-200',
                  active ? 'bg-primary text-primary-foreground shadow-sm' : 'text-gray-500 hover:bg-gray-50 hover:text-gray-800'
                )}
              >
                <TabIcon size={14} />
                {t.label}
                <span
                  className={cn(
                    'rounded-full px-1.5 text-[11px] font-bold tabular-nums',
                    active ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-500'
                  )}
                >
                  {countsByType[t.value]}
                </span>
              </button>
            );
          })}
        </div>
        <div className="relative w-full sm:w-64">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${typeLabel} categories`}
            className="h-10 bg-white pl-9"
          />
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 rounded-2xl border border-gray-100 bg-white p-3">
              <div className="h-11 w-11 animate-pulse rounded-xl bg-gray-100" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-24 animate-pulse rounded bg-gray-100" />
                <div className="h-2.5 w-14 animate-pulse rounded bg-gray-100" />
              </div>
            </div>
          ))}
        </div>
      ) : nothingMatches && query ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-gray-200 bg-white py-20 text-gray-400">
          <Search size={36} className="mb-3 opacity-30" />
          <p className="font-semibold text-gray-600">No categories match &ldquo;{query}&rdquo;</p>
          <button onClick={() => setQuery('')} className="mt-2 text-sm font-semibold text-primary hover:underline">
            Clear search
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Custom categories */}
          <section>
            <SectionHeader title="Your categories" count={customCats.length} hint="Click a category to edit it" />
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
              {customCats.map((cat) => (
                <CategoryTile key={cat.id} cat={cat} onEdit={openEdit} onDelete={handleDelete} />
              ))}
              {!query && (
                <button
                  onClick={openCreate}
                  className="flex min-h-[68px] items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-gray-200 text-sm font-semibold text-gray-400 transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
                >
                  <Plus size={16} /> Add {typeLabel} category
                </button>
              )}
            </div>
          </section>

          {/* System categories */}
          {systemCats.length > 0 && (
            <section>
              <SectionHeader title="Built-in categories" count={systemCats.length} hint="Provided by default and can't be changed" />
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
                {systemCats.map((cat) => (
                  <CategoryTile key={cat.id} cat={cat} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {showForm && (
        <ModalShell title={editingId ? 'Edit Category' : `New ${typeFilter === 'expense' ? 'Expense' : 'Income'} Category`} onClose={closeForm}>
          <div className="space-y-5">
            {/* Live preview */}
            <div className="flex items-center gap-3 rounded-2xl border border-gray-100 bg-gray-50/70 p-4">
              <div
                className="flex h-12 w-12 items-center justify-center rounded-xl"
                style={{ backgroundColor: `${formData.color}1A`, boxShadow: `inset 0 0 0 1px ${formData.color}33` }}
              >
                <CategoryIcon iconName={formData.icon} style={{ color: formData.color }} size={22} />
              </div>
              <div className="min-w-0">
                <p className="truncate text-base font-bold text-gray-900">{formData.name.trim() || 'Category name'}</p>
                <p className="text-xs font-medium capitalize text-gray-400">{formData.type || typeFilter} category · preview</p>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-semibold text-foreground">Name</label>
              <Input
                placeholder="e.g. Groceries"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                onKeyDown={(e) => { if (e.key === 'Enter') handleSave(); }}
                autoFocus
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-semibold text-foreground">Icon</label>
              <div className="grid grid-cols-5 gap-2">
                {PRESET_ICONS.map((icon) => {
                  const isSelected = formData.icon === icon;
                  return (
                    <button
                      key={icon}
                      type="button"
                      onClick={() => setFormData({ ...formData, icon })}
                      className={cn(
                        'aspect-square rounded-xl flex items-center justify-center border transition-all duration-200',
                        isSelected ? 'scale-105 shadow-sm' : 'border-transparent bg-gray-50 text-gray-500 hover:bg-gray-100 hover:text-gray-700'
                      )}
                      style={isSelected ? { backgroundColor: `${formData.color}1A`, borderColor: formData.color, color: formData.color } : undefined}
                    >
                      <CategoryIcon iconName={icon} size={20} />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-semibold text-foreground">Color</label>
              <div className="flex flex-wrap gap-2.5">
                {PRESET_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setFormData({ ...formData, color })}
                    className={cn(
                      'w-8 h-8 rounded-full transition-all duration-200 hover:scale-110',
                      formData.color === color ? 'ring-2 ring-offset-2 scale-110' : ''
                    )}
                    style={{ backgroundColor: color, '--tw-ring-color': color }}
                    title={color}
                  />
                ))}
              </div>
            </div>

            <div className="flex gap-3 border-t pt-5">
              {editingId && (
                <Button
                  variant="destructive"
                  className="border-0 bg-red-50 text-red-600 hover:bg-red-100 hover:text-red-700"
                  onClick={() => {
                    handleDelete(editingId);
                    closeForm();
                  }}
                >
                  <Trash2 className="w-4 h-4 mr-2" />
                  Delete
                </Button>
              )}
              <Button variant="outline" className="ml-auto" onClick={closeForm}>Cancel</Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                {editingId ? 'Save changes' : 'Create category'}
              </Button>
            </div>
          </div>
        </ModalShell>
      )}
    </div>
  );
}
