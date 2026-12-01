import { useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import useAuthStore from './store/useAuthStore.js';
import useAdminStore from './store/useAdminStore.js';
import { adminService } from './services/admin.service.js';
import AdminLayout from './components/layout/AdminLayout.jsx';
import LoginPage from './pages/LoginPage.jsx';
import OverviewPage from './pages/OverviewPage.jsx';
import AccountsPage from './pages/AccountsPage.jsx';
import AccountPage from './pages/AccountPage.jsx';
import ExpensesPage from './pages/ExpensesPage.jsx';
import IncomePage from './pages/IncomePage.jsx';
import TransactionsPage from './pages/TransactionsPage.jsx';
import StatsPage from './pages/StatsPage.jsx';
import AddTransactionPage from './pages/AddTransactionPage.jsx';
import CategoriesPage from './pages/CategoriesPage.jsx';
import AutomatedEntriesPage from './pages/AutomatedEntriesPage.jsx';
import StatementsPage from './pages/StatementsPage.jsx';

function ProtectedRoute({ children }) {
  const { isAuthenticated, isLoading } = useAuthStore();
  const isAccountsLoaded = useAdminStore((s) => s.isAccountsLoaded);
  
  if (isLoading || (isAuthenticated && !isAccountsLoaded)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-sm font-medium text-slate-500 animate-pulse">Loading admin panel…</p>
        </div>
      </div>
    );
  }
  return isAuthenticated ? children : <Navigate to="/login" replace />;
}

function AuthRoute({ children }) {
  const { isAuthenticated, isLoading } = useAuthStore();
  if (isLoading) return null;
  return !isAuthenticated ? children : <Navigate to="/" replace />;
}

// Fetches all customers (admin) or the signed-in user's own accounts
function AccountsLoader() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);
  const setAccounts = useAdminStore((s) => s.setAccounts);

  useEffect(() => {
    if (!isAuthenticated || !user) return;
    adminService.loadUsersForSession()
      .then((users) => setAccounts(users))
      .catch(() => toast.error('Failed to load accounts'));
  }, [isAuthenticated, user?.id, user?.isAdmin]);

  return null;
}

function CustomersOrMyAccounts() {
  const user = useAuthStore((s) => s.user);
  if (!user?.isAdmin && user?.id) {
    return <Navigate to={`/accounts/${user.id}`} replace />;
  }
  return <AccountsPage />;
}

import { ConfigProvider } from 'antd';

export default function App() {
  const fetchUser = useAuthStore((s) => s.fetchUser);

  useEffect(() => {
    fetchUser();
  }, []);

  return (
    <ConfigProvider
      theme={{
        token: {
          colorPrimary: '#5b72ee',
          borderRadius: 12,
          fontFamily: 'inherit',
          colorBorder: '#f1f5f9',
          colorTextHeading: '#0f172a',
        },
      }}
    >
      <AccountsLoader />
      <Routes>
        <Route path="/login" element={<AuthRoute><LoginPage /></AuthRoute>} />

        <Route path="/*" element={
          <ProtectedRoute>
            <AdminLayout>
              <Routes>
                <Route path="/" element={<OverviewPage />} />
                <Route path="/transactions" element={<AddTransactionPage />} />
                <Route path="/automated-entries" element={<AutomatedEntriesPage />} />
                <Route path="/statements" element={<StatementsPage />} />
                <Route path="/statements/:statementId" element={<StatementsPage />} />
                <Route path="/categories" element={<CategoriesPage />} />
                <Route path="/accounts" element={<CustomersOrMyAccounts />} />
                <Route path="/accounts/:userId" element={<AccountPage />} />
                <Route path="/accounts/:userId/expenses" element={<ExpensesPage />} />
                <Route path="/accounts/:userId/income" element={<IncomePage />} />
                <Route path="/accounts/:userId/transactions" element={<TransactionsPage />} />
                <Route path="/accounts/:userId/stats" element={<StatsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </AdminLayout>
          </ProtectedRoute>
        } />
      </Routes>
    </ConfigProvider>
  );
}
