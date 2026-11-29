import { create } from 'zustand';
import { adminService } from '../services/admin.service.js';

// Deterministic colors for customers/accounts based on index
const ACCOUNT_COLORS = ['#6366f1', '#22c55e', '#f59e0b', '#f43f5e', '#06b6d4', '#a855f7', '#ec4899', '#14b8a6'];

const USER_STORAGE_KEY = 'xpense-selected-user';
const LEGACY_USER_KEY = 'xpense-selected-account';
const SUB_ACC_STORAGE_KEY = 'xpense-selected-sub-account';

const useAdminStore = create((set, get) => ({
  accounts: [], // all customers (for admin) or [currentUser] (for regular user), each with .accounts[]
  isAccountsLoaded: false,
  selectedId: null,
  selectedAccountId: localStorage.getItem(USER_STORAGE_KEY) || localStorage.getItem(LEGACY_USER_KEY) || null, // selected userId
  selectedSubAccountId: localStorage.getItem(SUB_ACC_STORAGE_KEY) || 'all', // 'all' or specific sub-account id

  setAccounts: (users) => set((state) => {
    const list = users || [];
    let currentUserId = state.selectedAccountId;
    if (!currentUserId || !list.find((u) => u.id === currentUserId)) {
      currentUserId = list[0]?.id ?? null;
      if (currentUserId) localStorage.setItem(USER_STORAGE_KEY, currentUserId);
    }

    const activeUser = list.find((u) => u.id === currentUserId);
    const userSubAccounts = activeUser?.accounts || [];
    let currentSubId = state.selectedSubAccountId || 'all';
    if (currentSubId !== 'all' && !userSubAccounts.find((a) => a.id === currentSubId)) {
      currentSubId = 'all';
      localStorage.setItem(SUB_ACC_STORAGE_KEY, 'all');
    }

    return {
      accounts: list,
      isAccountsLoaded: true,
      selectedAccountId: currentUserId,
      selectedSubAccountId: currentSubId,
    };
  }),

  refreshAccounts: async () => {
    const users = await adminService.loadUsersForSession();
    get().setAccounts(users);
    return users;
  },

  reset: () => {
    localStorage.removeItem(USER_STORAGE_KEY);
    localStorage.removeItem(LEGACY_USER_KEY);
    localStorage.removeItem(SUB_ACC_STORAGE_KEY);
    set({
      accounts: [],
      isAccountsLoaded: false,
      selectedId: null,
      selectedAccountId: null,
      selectedSubAccountId: 'all',
    });
  },

  getAccount: (userId) => get().accounts.find((u) => u.id === userId),

  getUserSubAccounts: (userId) => {
    const targetId = userId || get().selectedAccountId;
    return get().accounts.find((u) => u.id === targetId)?.accounts || [];
  },

  getAccountColor: (userId) => {
    const idx = get().accounts.findIndex((u) => u.id === userId);
    return ACCOUNT_COLORS[idx % ACCOUNT_COLORS.length] || '#6366f1';
  },

  selectAccount: (userId) => set({ selectedId: userId }),

  setSelectedAccount: (userId) => {
    if (userId) localStorage.setItem(USER_STORAGE_KEY, userId);
    const prevUserId = get().selectedAccountId;
    const nextSub = prevUserId === userId ? get().selectedSubAccountId : 'all';
    localStorage.setItem(SUB_ACC_STORAGE_KEY, nextSub);
    set({ selectedAccountId: userId, selectedSubAccountId: nextSub });
  },

  setSelectedSubAccount: (subAccountId) => {
    const next = subAccountId || 'all';
    localStorage.setItem(SUB_ACC_STORAGE_KEY, next);
    set({ selectedSubAccountId: next });
  },

  getSelectedAccount: () => {
    const { accounts, selectedAccountId } = get();
    return accounts.find((u) => u.id === selectedAccountId) ?? null;
  },

  getSelectedSubAccount: () => {
    const { accounts, selectedAccountId, selectedSubAccountId } = get();
    if (selectedSubAccountId === 'all') return null;
    const user = accounts.find((u) => u.id === selectedAccountId);
    return user?.accounts?.find((a) => a.id === selectedSubAccountId) ?? null;
  },
}));

export default useAdminStore;
export { ACCOUNT_COLORS };
