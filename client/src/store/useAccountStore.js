import { create } from 'zustand';
import { accountService } from '../services/account.service';

const STORAGE_KEY = 'xpense-client-account';

const useAccountStore = create((set, get) => ({
  accounts: [],
  isLoaded: false,
  selectedAccountId: localStorage.getItem(STORAGE_KEY) || 'all',

  fetchAccounts: async () => {
    try {
      const { accounts } = await accountService.list();
      const list = accounts || [];
      let current = get().selectedAccountId || 'all';
      if (current !== 'all' && !list.some((a) => a.id === current)) {
        current = 'all';
        localStorage.setItem(STORAGE_KEY, current);
      }
      set({ accounts: list, isLoaded: true, selectedAccountId: current });
      return list;
    } catch {
      set({ isLoaded: true });
      return [];
    }
  },

  setSelectedAccount: (accountId) => {
    const next = accountId || 'all';
    localStorage.setItem(STORAGE_KEY, next);
    set({ selectedAccountId: next });
  },

  getDefaultAccountId: () => {
    const { accounts, selectedAccountId } = get();
    if (selectedAccountId && selectedAccountId !== 'all') {
      const found = accounts.find((a) => a.id === selectedAccountId);
      if (found) return found.id;
    }
    return accounts.find((a) => a.isDefault)?.id || accounts[0]?.id || '';
  },

  reset: () => {
    localStorage.removeItem(STORAGE_KEY);
    set({ accounts: [], isLoaded: false, selectedAccountId: 'all' });
  },
}));

export default useAccountStore;
