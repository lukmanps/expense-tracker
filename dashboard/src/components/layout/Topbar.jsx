import { useState, useRef, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Search, Bell, HelpCircle, ChevronDown, Check, X, Wallet } from 'lucide-react';
import useAdminStore, { ACCOUNT_COLORS } from '../../store/useAdminStore.js';
import useAuthStore from '../../store/useAuthStore.js';

function getPageTitle(pathname, users, isAdmin) {
  if (pathname === '/' || pathname === '') return 'Dashboard';
  if (pathname === '/transactions') return 'Transactions';
  if (pathname === '/automated-entries') return 'Automated Entries';
  if (pathname.startsWith('/statements')) return 'Statements';
  if (pathname === '/categories') return 'Categories';
  if (pathname === '/accounts') return isAdmin ? 'Customers' : 'Accounts';
  if (pathname.startsWith('/accounts/')) {
    const parts = pathname.split('/').filter(Boolean);
    const usr = users.find((a) => a.id === parts[1]);
    const name = isAdmin ? (usr?.name || 'Customer') : 'Accounts';
    if (parts.length === 2) return name;
    const sub = parts[2];
    if (sub === 'expenses') return 'Expenses';
    if (sub === 'income') return 'Income';
    if (sub === 'transactions') return 'Transactions';
    if (sub === 'stats') return 'Statistics';
    return name;
  }
  return 'Dashboard';
}

function formatAmount(n) {
  if (Math.abs(n) >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
  if (Math.abs(n) >= 1000) return `₹${(n / 1000).toFixed(1)}K`;
  return `₹${n.toLocaleString('en-IN')}`;
}

export default function Topbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.user);
  const isAdmin = Boolean(currentUser?.isAdmin);
  const users = useAdminStore((s) => s.accounts);
  const selectedUserId = useAdminStore((s) => s.selectedAccountId);
  const setSelectedUser = useAdminStore((s) => s.setSelectedAccount);
  const selectedSubAccountId = useAdminStore((s) => s.selectedSubAccountId);
  const setSelectedSubAccount = useAdminStore((s) => s.setSelectedSubAccount);

  const pageTitle = getPageTitle(location.pathname, users, isAdmin);

  const selectedUser = users.find((u) => u.id === selectedUserId);
  const selectedIdx = users.findIndex((u) => u.id === selectedUserId);
  const selectedColor =
    selectedIdx >= 0 ? ACCOUNT_COLORS[selectedIdx % ACCOUNT_COLORS.length] : '#6366f1';

  const subAccounts = selectedUser?.accounts || [];
  const selectedSubAccount = selectedSubAccountId === 'all'
    ? null
    : subAccounts.find((a) => a.id === selectedSubAccountId) || null;

  // ── Search ─────────────────────────────────────────────────────────────────
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef(null);

  const searchResults = searchQuery
    ? users.filter(
        (u) =>
          u.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          (u.phone && u.phone.includes(searchQuery))
      )
    : [];

  // ── Dropdowns ──────────────────────────────────────────────────────────────
  const [userOpen, setUserOpen] = useState(false);
  const [subOpen, setSubOpen] = useState(false);
  const userRef = useRef(null);
  const subRef = useRef(null);

  useEffect(() => {
    function handleClick(e) {
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setSearchOpen(false);
        setSearchQuery('');
      }
      if (userRef.current && !userRef.current.contains(e.target)) {
        setUserOpen(false);
      }
      if (subRef.current && !subRef.current.contains(e.target)) {
        setSubOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  return (
    <header className="h-16 bg-white border-b border-gray-100 flex items-center px-5 gap-3 shrink-0">
      {/* Page title */}
      <h1 className="text-lg font-bold text-gray-900 shrink-0 min-w-[110px]">{pageTitle}</h1>

      {/* ── Search bar (center, Admin only) ──────────────────────────────────── */}
      {isAdmin ? (
        <div ref={searchRef} className="flex-1 max-w-sm mx-auto relative">
        <div className="relative">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Search customers..."
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setSearchOpen(true); }}
            onFocus={() => setSearchOpen(true)}
            className="w-full pl-9 pr-8 py-2 text-sm bg-gray-50 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary/30 transition-all placeholder:text-gray-400"
          />
          {searchQuery && (
            <button
              onClick={() => { setSearchQuery(''); setSearchOpen(false); }}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {searchOpen && searchQuery && (
          <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-2xl border border-gray-100 shadow-xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150">
            {searchResults.length === 0 ? (
              <div className="px-4 py-3.5 text-sm text-gray-400 text-center">No customers found</div>
            ) : (
              searchResults.map((usr) => {
                const color = ACCOUNT_COLORS[users.indexOf(usr) % ACCOUNT_COLORS.length];
                return (
                  <button
                    key={usr.id}
                    onClick={() => {
                      navigate(`/accounts/${usr.id}`);
                      setSearchQuery('');
                      setSearchOpen(false);
                    }}
                    className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 transition-colors text-left"
                  >
                    <div
                      className="w-7 h-7 rounded-xl flex items-center justify-center text-xs font-bold text-white shrink-0"
                      style={{ backgroundColor: color }}
                    >
                      {usr.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-gray-800 truncate">{usr.name}</div>
                      <div className="text-xs text-gray-400">
                        {usr.phone} · {usr.accountCount ?? usr.accounts?.length ?? 1} accounts
                      </div>
                    </div>
                    <span
                      className={`text-xs font-semibold ${
                        (usr.balance ?? 0) >= 0 ? 'text-emerald-600' : 'text-red-500'
                      }`}
                    >
                      {formatAmount(usr.balance ?? 0)}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        )}
        </div>
      ) : (
        <div className="flex-1" />
      )}

      {/* ── Right controls ─────────────────────────────────────────────────── */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Sub-account selector for the selected customer */}
        {selectedUser && subAccounts.length > 0 && (
          <div ref={subRef} className="relative">
            <button
              onClick={() => setSubOpen((v) => !v)}
              aria-label="Filter by account"
              aria-expanded={subOpen}
              className="flex items-center gap-2 pl-2.5 pr-2.5 py-1.5 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 transition-colors"
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: selectedSubAccount?.color || '#6366f1' }}
              />
              <div className="text-left">
                <div className="text-xs font-semibold text-gray-800 leading-tight max-w-[110px] truncate">
                  {selectedSubAccount ? selectedSubAccount.name : 'All Accounts'}
                </div>
                <div className="text-[10px] text-gray-400 leading-tight">
                  {selectedSubAccount ? formatAmount(selectedSubAccount.balance ?? 0) : `${subAccounts.length} accounts`}
                </div>
              </div>
              <ChevronDown
                size={13}
                className={`text-gray-400 transition-transform duration-200 ${subOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {subOpen && (
              <div className="absolute right-0 top-full mt-2 w-64 bg-white rounded-2xl border border-gray-100 shadow-xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150">
                <div className="px-4 py-2.5 border-b border-gray-50 flex items-center justify-between">
                  <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                    {selectedUser.name}'s Accounts
                  </p>
                </div>
                <div className="max-h-64 overflow-y-auto py-1">
                  <button
                    onClick={() => { setSelectedSubAccount('all'); setSubOpen(false); }}
                    className={`w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 transition-colors ${
                      selectedSubAccountId === 'all' ? 'bg-primary/5' : ''
                    }`}
                  >
                    <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                      <Wallet size={14} />
                    </div>
                    <div className="flex-1 text-left min-w-0">
                      <div className="text-sm font-semibold text-gray-800">All Accounts</div>
                      <div className="text-[11px] text-gray-400">Combined view</div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-xs font-semibold text-gray-700">
                        {formatAmount(selectedUser.balance ?? 0)}
                      </span>
                      {selectedSubAccountId === 'all' && <Check size={12} className="text-primary ml-1" />}
                    </div>
                  </button>

                  {subAccounts.map((acc) => {
                    const isSelected = acc.id === selectedSubAccountId;
                    return (
                      <button
                        key={acc.id}
                        onClick={() => { setSelectedSubAccount(acc.id); setSubOpen(false); }}
                        className={`w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 transition-colors ${
                          isSelected ? 'bg-primary/5' : ''
                        }`}
                      >
                        <div
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold text-white shrink-0"
                          style={{ backgroundColor: acc.color || '#6366f1' }}
                        >
                          {acc.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="flex-1 text-left min-w-0">
                          <div className="text-sm font-semibold text-gray-800 truncate">{acc.name}</div>
                          <div className="text-[11px] text-gray-400 capitalize">{acc.type || 'cash'}</div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className={`text-xs font-semibold ${(acc.balance ?? 0) >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                            {formatAmount(acc.balance ?? 0)}
                          </span>
                          {isSelected && <Check size={12} className="text-primary ml-1" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        <button className="hidden md:flex relative w-9 h-9 rounded-xl bg-gray-50 items-center justify-center text-gray-500 hover:bg-gray-100 transition-colors">
          <Bell size={16} />
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-red-500" />
        </button>

        <button className="hidden md:flex w-9 h-9 rounded-xl bg-gray-50 items-center justify-center text-gray-500 hover:bg-gray-100 transition-colors">
          <HelpCircle size={16} />
        </button>

        {/* ── Customer selector (Admin only) ────────────────────────── */}
        {isAdmin && users.length > 0 && (
          <div ref={userRef} className="relative">
            <button
              onClick={() => setUserOpen((v) => !v)}
              aria-label="Select customer"
              aria-expanded={userOpen}
              className="flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 transition-colors"
            >
              <div
                className="w-8 h-8 rounded-xl flex items-center justify-center text-xs font-bold text-white shrink-0"
                style={{ backgroundColor: selectedColor }}
              >
                {selectedUser?.name?.charAt(0)?.toUpperCase() ?? '?'}
              </div>
              <div className="text-left hidden sm:block">
                <div className="text-xs font-semibold text-gray-800 leading-tight max-w-[90px] truncate">
                  {selectedUser?.name ?? 'Select'}
                </div>
                <div className="text-[10px] text-gray-400 leading-tight">Customer</div>
              </div>
              <ChevronDown
                size={13}
                className={`text-gray-400 transition-transform duration-200 ${userOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {userOpen && (
              <div className="absolute right-0 top-full mt-2 w-64 bg-white rounded-2xl border border-gray-100 shadow-xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150">
                <div className="px-4 py-2.5 border-b border-gray-50">
                  <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Select Customer</p>
                </div>
                <div className="max-h-64 overflow-y-auto py-1">
                  {users.map((usr, i) => {
                    const color = ACCOUNT_COLORS[i % ACCOUNT_COLORS.length];
                    const isSelected = usr.id === selectedUserId;
                    return (
                      <button
                        key={usr.id}
                        onClick={() => { setSelectedUser(usr.id); setUserOpen(false); }}
                        className={`w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 transition-colors ${
                          isSelected ? 'bg-primary/5' : ''
                        }`}
                      >
                        <div
                          className="w-8 h-8 rounded-xl flex items-center justify-center text-xs font-bold text-white shrink-0"
                          style={{ backgroundColor: color }}
                        >
                          {usr.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="flex-1 text-left min-w-0">
                          <div className="text-sm font-semibold text-gray-800 truncate">{usr.name}</div>
                          <div className="text-xs text-gray-400">
                            {usr.phone} · {usr.accountCount ?? usr.accounts?.length ?? 1} acc
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span
                            className={`text-xs font-semibold ${
                              (usr.balance ?? 0) >= 0 ? 'text-emerald-600' : 'text-red-500'
                            }`}
                          >
                            {formatAmount(usr.balance ?? 0)}
                          </span>
                          {isSelected && <Check size={12} className="text-primary ml-1" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
