import api from './api';

const BASE_URL = import.meta.env.VITE_API_URL || '/api';

function withAccount(params = {}, accountId) {
  const next = { ...params };
  if (accountId && accountId !== 'all') next.accountId = accountId;
  return Object.keys(next).length ? next : undefined;
}

export const statsService = {
  dashboard: (month, accountId) => api.get('/stats/dashboard', withAccount(month ? { month } : {}, accountId)),
  weekly: (accountId) => api.get('/stats/weekly', withAccount({}, accountId)),
  lastWeekly: (accountId) => api.get('/stats/last-weekly', withAccount({}, accountId)),
  monthly: (months, accountId) => api.get('/stats/monthly', withAccount(months ? { months } : {}, accountId)),
  monthlyWeekly: (month, accountId) => api.get('/stats/monthly-weekly', withAccount(month ? { month } : {}, accountId)),
  lastMonthWeekly: (accountId) => api.get('/stats/last-month-weekly', withAccount({}, accountId)),
  categoryBreakdown: (month, accountId) => api.get('/stats/categories', withAccount(month ? { month } : {}, accountId)),
  recentActivity: (limit, month, accountId) =>
    api.get('/stats/recent', withAccount({ limit, ...(month ? { month } : {}) }, accountId)),
  topExpenses: (limit, month, accountId) =>
    api.get('/stats/top-expenses', withAccount({ limit, ...(month ? { month } : {}) }, accountId)),
  exportCSV: async (accountId) => {
    const token = api.getToken();
    const qs = accountId && accountId !== 'all' ? `?accountId=${encodeURIComponent(accountId)}` : '';
    const response = await fetch(`${BASE_URL}/stats/export${qs}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!response.ok) throw new Error('Export failed');
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'xpense-export.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },
};
