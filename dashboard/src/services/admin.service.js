import api from './api.js';
import useAuthStore from '../store/useAuthStore.js';

function cleanAccountId(accountId) {
  return accountId && accountId !== 'all' ? accountId : undefined;
}

function isAdminMode() {
  return Boolean(useAuthStore.getState().user?.isAdmin);
}

export const adminService = {
  // Auth
  login: (phone, password) => api.post('/auth/login', { phone, password }),
  register: (data) => api.post('/auth/register', data),
  getMe: () => api.get('/auth/me'),

  // Session bootstrap: Admin gets all users; regular user gets themselves + their own accounts
  loadUsersForSession: async () => {
    const currentUser = useAuthStore.getState().user;
    if (!currentUser) return [];

    if (currentUser.isAdmin) {
      const res = await api.get('/admin/users');
      return res.users || [];
    }

    const [{ accounts = [] }, summary] = await Promise.all([
      api.get('/accounts'),
      api.get('/stats/dashboard', { month: 'all' }),
    ]);

    return [
      {
        ...currentUser,
        accounts,
        accountCount: accounts.length,
        initialBalance: summary.initialBalance || 0,
        totalIncome: summary.totalIncome || 0,
        totalExpense: summary.totalExpense || 0,
        balance: summary.balance || 0,
        pendingToPay: summary.pendingToPay || 0,
        pendingToReceive: summary.pendingToReceive || 0,
      },
    ];
  },

  // Overview
  overview: (month) => api.get('/admin/overview', { month }),
  overviewMonthly: (months) => api.get('/admin/overview/monthly', { months }),

  // Independent Users (Customers)
  listUsers: () => api.get('/admin/users'),
  getUser: (userId) => api.get(`/admin/users/${userId}`),

  // Per-user Accounts
  userAccounts: (userId) =>
    isAdminMode() ? api.get(`/admin/users/${userId}/accounts`) : api.get('/accounts'),
  createAccount: (userId, data) =>
    isAdminMode() ? api.post(`/admin/users/${userId}/accounts`, data) : api.post('/accounts', data),
  updateAccount: (userId, id, data) =>
    isAdminMode() ? api.put(`/admin/users/${userId}/accounts/${id}`, data) : api.patch(`/accounts/${id}`, data),
  deleteAccount: (userId, id) =>
    isAdminMode() ? api.delete(`/admin/users/${userId}/accounts/${id}`) : api.delete(`/accounts/${id}`),

  // Per-user data (read)
  userSummary: (userId, month, startDate, endDate, accountId) =>
    isAdminMode()
      ? api.get(`/admin/users/${userId}/summary`, { month, startDate, endDate, accountId: cleanAccountId(accountId) })
      : api.get('/stats/dashboard', { month, startDate, endDate, accountId: cleanAccountId(accountId) }),
  userExpenses: (userId, params) =>
    isAdminMode() ? api.get(`/admin/users/${userId}/expenses`, params) : api.get('/expenses', params),
  userIncomes: (userId, params) =>
    isAdminMode() ? api.get(`/admin/users/${userId}/incomes`, params) : api.get('/incomes', params),
  userTransactions: (userId, params) =>
    isAdminMode() ? api.get(`/admin/users/${userId}/transactions`, params) : api.get('/transactions', params),
  userTransfers: (userId, params) =>
    isAdminMode() ? api.get(`/admin/users/${userId}/transfers`, params) : api.get('/transfers', params),
  userCategories: (userId) =>
    isAdminMode() ? api.get(`/admin/users/${userId}/categories`) : api.get('/categories'),

  // Per-user stats
  userMonthly: async (userId, months, accountId) => {
    if (isAdminMode()) {
      return api.get(`/admin/users/${userId}/stats/monthly`, { months, accountId: cleanAccountId(accountId) });
    }
    const res = await api.get('/stats/monthly', { months, accountId: cleanAccountId(accountId) });
    return res.data || [];
  },
  userCategoryMonthly: async (userId, months, accountId) => {
    const query = { months, accountId: cleanAccountId(accountId) };
    if (isAdminMode()) return api.get(`/admin/users/${userId}/stats/category-monthly`, query);
    const res = await api.get('/stats/category-monthly', query);
    return res.data;
  },
  userCategoryBreakdown: async (userId, month, startDate, endDate, accountId) => {
    if (isAdminMode()) {
      return api.get(`/admin/users/${userId}/stats/categories`, { month, startDate, endDate, accountId: cleanAccountId(accountId) });
    }
    const res = await api.get('/stats/categories', { month, startDate, endDate, accountId: cleanAccountId(accountId) });
    return res.data || [];
  },
  userRecent: (userId, limit, month, startDate, endDate, type, accountId) =>
    isAdminMode()
      ? api.get(`/admin/users/${userId}/stats/recent`, { limit, month, startDate, endDate, type, accountId: cleanAccountId(accountId) })
      : api.get('/stats/recent', { limit, month, startDate, endDate, type, accountId: cleanAccountId(accountId) }),
  userTopExpenses: async (userId, limit, month, startDate, endDate, accountId) => {
    if (isAdminMode()) {
      return api.get(`/admin/users/${userId}/stats/top-expenses`, { limit, month, startDate, endDate, accountId: cleanAccountId(accountId) });
    }
    const res = await api.get('/stats/top-expenses', { limit, month, startDate, endDate, accountId: cleanAccountId(accountId) });
    return res.data || [];
  },
  userWeekly: async (userId, accountId) => {
    if (isAdminMode()) {
      return api.get(`/admin/users/${userId}/stats/weekly`, { accountId: cleanAccountId(accountId) });
    }
    const res = await api.get('/stats/weekly', { accountId: cleanAccountId(accountId) });
    return res.data || [];
  },

  // Mutations
  createExpense: (userId, data) =>
    isAdminMode() ? api.post(`/admin/users/${userId}/expenses`, data) : api.post('/expenses', data),
  updateExpense: (userId, id, data) =>
    isAdminMode() ? api.put(`/admin/users/${userId}/expenses/${id}`, data) : api.patch(`/expenses/${id}`, data),
  deleteExpense: (userId, id) =>
    isAdminMode() ? api.delete(`/admin/users/${userId}/expenses/${id}`) : api.delete(`/expenses/${id}`),

  createIncome: (userId, data) =>
    isAdminMode() ? api.post(`/admin/users/${userId}/incomes`, data) : api.post('/incomes', data),
  updateIncome: (userId, id, data) =>
    isAdminMode() ? api.put(`/admin/users/${userId}/incomes/${id}`, data) : api.patch(`/incomes/${id}`, data),
  deleteIncome: (userId, id) =>
    isAdminMode() ? api.delete(`/admin/users/${userId}/incomes/${id}`) : api.delete(`/incomes/${id}`),

  createTransaction: (userId, data) =>
    isAdminMode() ? api.post(`/admin/users/${userId}/transactions`, data) : api.post('/transactions', data),
  updateTransaction: (userId, id, data) =>
    isAdminMode() ? api.put(`/admin/users/${userId}/transactions/${id}`, data) : api.patch(`/transactions/${id}`, data),
  deleteTransaction: (userId, id) =>
    isAdminMode() ? api.delete(`/admin/users/${userId}/transactions/${id}`) : api.delete(`/transactions/${id}`),
  completeTransaction: (userId, id, accountId) =>
    isAdminMode()
      ? api.patch(`/admin/users/${userId}/transactions/${id}/complete`, accountId ? { accountId } : {})
      : api.patch(`/transactions/${id}/complete`, accountId ? { accountId } : {}),

  createTransfer: (userId, data) =>
    isAdminMode() ? api.post(`/admin/users/${userId}/transfers`, data) : api.post('/transfers', data),
  updateTransfer: (userId, id, data) =>
    isAdminMode() ? api.put(`/admin/users/${userId}/transfers/${id}`, data) : api.patch(`/transfers/${id}`, data),
  deleteTransfer: (userId, id) =>
    isAdminMode() ? api.delete(`/admin/users/${userId}/transfers/${id}`) : api.delete(`/transfers/${id}`),

  createCategory: (userId, data) =>
    isAdminMode() ? api.post(`/admin/users/${userId}/categories`, data) : api.post('/categories', data),
  updateCategory: (userId, id, data) =>
    isAdminMode() ? api.put(`/admin/users/${userId}/categories/${id}`, data) : api.patch(`/categories/${id}`, data),
  deleteCategory: (userId, id) =>
    isAdminMode() ? api.delete(`/admin/users/${userId}/categories/${id}`) : api.delete(`/categories/${id}`),

  // Automated SMS entries & device tokens
  userSmsDevices: (userId) =>
    isAdminMode() ? api.get(`/admin/users/${userId}/sms/devices`) : api.get('/sms/devices'),
  createSmsDevice: (userId, data) =>
    isAdminMode() ? api.post(`/admin/users/${userId}/sms/devices`, data) : api.post('/sms/devices', data),
  regenerateSmsDevice: (userId, id) =>
    isAdminMode()
      ? api.post(`/admin/users/${userId}/sms/devices/${id}/regenerate`, {})
      : api.post(`/sms/devices/${id}/regenerate`, {}),
  revokeSmsDevice: (userId, id) =>
    isAdminMode() ? api.delete(`/admin/users/${userId}/sms/devices/${id}`) : api.delete(`/sms/devices/${id}`),

  userSmsEvents: (userId, params) =>
    isAdminMode() ? api.get(`/admin/users/${userId}/sms/events`, params) : api.get('/sms/events', params),
  updateSmsEvent: (userId, id, data) =>
    isAdminMode() ? api.patch(`/admin/users/${userId}/sms/events/${id}`, data) : api.patch(`/sms/events/${id}`, data),
  deleteSmsEvent: (userId, id) =>
    isAdminMode() ? api.delete(`/admin/users/${userId}/sms/events/${id}`) : api.delete(`/sms/events/${id}`),
  bulkAcceptSmsEvents: (userId, ids) =>
    isAdminMode()
      ? api.post(`/admin/users/${userId}/sms/events/bulk-accept`, { ids })
      : api.post('/sms/events/bulk-accept', { ids }),
  bulkDeleteSmsEvents: (userId, ids) =>
    isAdminMode()
      ? api.post(`/admin/users/${userId}/sms/events/bulk-delete`, { ids })
      : api.post('/sms/events/bulk-delete', { ids }),
  userStatements: (userId) =>
    isAdminMode() ? api.get(`/admin/users/${userId}/sms/statements`) : api.get('/sms/statements'),
  updateStatement: (userId, id, data) =>
    isAdminMode() ? api.patch(`/admin/users/${userId}/sms/statements/${id}`, data) : api.patch(`/sms/statements/${id}`, data),
  deleteStatement: (userId, id) =>
    isAdminMode() ? api.delete(`/admin/users/${userId}/sms/statements/${id}`) : api.delete(`/sms/statements/${id}`),
  importPdf: (userId, data) =>
    isAdminMode() ? api.post(`/admin/users/${userId}/sms/import-pdf`, data) : api.post('/sms/import-pdf', data),
  acceptSmsEvent: (userId, id, data) =>
    isAdminMode()
      ? api.post(`/admin/users/${userId}/sms/events/${id}/accept`, data || {})
      : api.post(`/sms/events/${id}/accept`, data || {}),

  // Statistics insights & budgets
  userInsights: async (userId, params) => {
    const query = { ...params, accountId: cleanAccountId(params?.accountId) };
    if (isAdminMode()) return api.get(`/admin/users/${userId}/stats/insights`, query);
    const res = await api.get('/stats/insights', query);
    return res.data;
  },
  userBudgets: async (userId, month) => {
    const res = isAdminMode()
      ? await api.get(`/admin/users/${userId}/budgets`, { month })
      : await api.get('/budgets', { month });
    return res.data;
  },
  setBudget: (userId, data) =>
    isAdminMode() ? api.put(`/admin/users/${userId}/budgets`, data) : api.put('/budgets', data),
  deleteBudget: (userId, id) =>
    isAdminMode() ? api.delete(`/admin/users/${userId}/budgets/${id}`) : api.delete(`/budgets/${id}`),

  // Gmail payment-email import
  gmailStatus: (userId) =>
    isAdminMode() ? api.get(`/admin/users/${userId}/gmail/status`) : api.get('/gmail/status'),
  gmailConnect: (userId) =>
    isAdminMode() ? api.post(`/admin/users/${userId}/gmail/connect`, {}) : api.post('/gmail/connect', {}),
  gmailSync: (userId) =>
    isAdminMode() ? api.post(`/admin/users/${userId}/gmail/sync`, {}) : api.post('/gmail/sync', {}),
  gmailDisconnect: (userId) =>
    isAdminMode() ? api.delete(`/admin/users/${userId}/gmail`) : api.delete('/gmail'),
};
