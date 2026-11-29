import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'sonner';
import useAuthStore from './store/useAuthStore';
import useThemeStore from './store/useThemeStore';
import usePwaStore from './store/usePwaStore';
import useAccountStore from './store/useAccountStore';
import MobileLayout from './layouts/MobileLayout';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import DashboardPage from './pages/DashboardPage';
import ExpensesPage from './pages/ExpensesPage';
import AddExpensePage from './pages/AddExpensePage';
import IncomePage from './pages/IncomePage';
import AddIncomePage from './pages/AddIncomePage';
import TransactionsPage from './pages/TransactionsPage';
import StatsPage from './pages/StatsPage';
import ProfilePage from './pages/ProfilePage';
import CategoriesPage from './pages/CategoriesPage';
import BillsPage from './pages/BillsPage';
import AddBillPage from './pages/AddBillPage';
import EditProfilePage from './pages/EditProfilePage';
import AccountsPage from './pages/AccountsPage';
import AddTransferPage from './pages/AddTransferPage';
import AutomatedEntriesPage from './pages/AutomatedEntriesPage';

function ProtectedRoute({ children }) {
  const { isAuthenticated, isLoading } = useAuthStore();

  if (isLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-bg gap-4 animate-[fadeIn_0.3s_ease]">
        <img
          src="/xpense-logo.png"
          alt="Xpense"
          className="w-24 h-24 object-contain animate-pulse"
        />
      </div>
    );
  }

  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return children;
}

function AuthRoute({ children }) {
  const { isAuthenticated, isLoading } = useAuthStore();
  if (isLoading) return null;
  if (isAuthenticated) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const fetchUser = useAuthStore((s) => s.fetchUser);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const fetchAccounts = useAccountStore((s) => s.fetchAccounts);
  const initTheme = useThemeStore((s) => s.initTheme);
  const setInstallPrompt = usePwaStore((s) => s.setInstallPrompt);

  useEffect(() => {
    initTheme();
    fetchUser();

    // Listen for the PWA install prompt
    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      fetchAccounts();
    }
  }, [isAuthenticated]);

  return (
    <BrowserRouter>
      <Toaster
        position="top-center"
        richColors
        toastOptions={{
          style: {
            borderRadius: '12px',
            fontSize: '14px',
          },
        }}
      />
      <Routes>
        {/* Auth routes */}
        <Route path="/login" element={<AuthRoute><LoginPage /></AuthRoute>} />
        <Route path="/register" element={<AuthRoute><RegisterPage /></AuthRoute>} />

        {/* Protected routes with layout */}
        <Route element={<ProtectedRoute><MobileLayout /></ProtectedRoute>}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/expenses" element={<ExpensesPage />} />
          <Route path="/transactions" element={<TransactionsPage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/income" element={<IncomePage />} />
          <Route path="/bills" element={<BillsPage />} />
        </Route>

        {/* Full-screen pages (no bottom nav) */}
        <Route path="/add-expense" element={<ProtectedRoute><AddExpensePage /></ProtectedRoute>} />
        <Route path="/add-income" element={<ProtectedRoute><AddIncomePage /></ProtectedRoute>} />
        <Route path="/categories" element={<ProtectedRoute><CategoriesPage /></ProtectedRoute>} />
        <Route path="/add-bill" element={<ProtectedRoute><AddBillPage /></ProtectedRoute>} />
        <Route path="/edit-profile" element={<ProtectedRoute><EditProfilePage /></ProtectedRoute>} />
        <Route path="/accounts" element={<ProtectedRoute><AccountsPage /></ProtectedRoute>} />
        <Route path="/add-transfer" element={<ProtectedRoute><AddTransferPage /></ProtectedRoute>} />
        <Route path="/automated-entries" element={<ProtectedRoute><AutomatedEntriesPage /></ProtectedRoute>} />

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
