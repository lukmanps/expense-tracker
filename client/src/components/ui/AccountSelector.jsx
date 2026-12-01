import { useNavigate } from 'react-router-dom';
import { Wallet, Settings2 } from 'lucide-react';
import useAccountStore from '../../store/useAccountStore';

export default function AccountSelector({ className = '', showManage = true }) {
  const navigate = useNavigate();
  const accounts = useAccountStore((s) => s.accounts);
  const selectedAccountId = useAccountStore((s) => s.selectedAccountId);
  const setSelectedAccount = useAccountStore((s) => s.setSelectedAccount);

  if (!accounts || accounts.length === 0) return null;

  return (
    <div className={`flex items-center gap-2 overflow-x-auto no-scrollbar ${className}`}>
      <button
        type="button"
        onClick={() => setSelectedAccount('all')}
        className={`whitespace-nowrap flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all ${
          selectedAccountId === 'all'
            ? 'bg-primary text-bg-dark shadow-sm'
            : 'bg-surface-alt/60 border border-border/30 text-text-secondary hover:text-text'
        }`}
      >
        <Wallet className="w-3.5 h-3.5" />
        All Accounts
      </button>

      {accounts.map((acc) => {
        const active = selectedAccountId === acc.id;
        return (
          <button
            key={acc.id}
            type="button"
            onClick={() => setSelectedAccount(acc.id)}
            className={`whitespace-nowrap flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all ${
              active
                ? 'bg-primary text-bg-dark shadow-sm'
                : 'bg-surface-alt/60 border border-border/30 text-text-secondary hover:text-text'
            }`}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: active ? '#111827' : acc.color || '#6366f1' }}
            />
            <span>{acc.name}</span>
            {acc.last4 && <span className="font-mono font-semibold opacity-70">••{acc.last4}</span>}
          </button>
        );
      })}

      {showManage && (
        <button
          type="button"
          onClick={() => navigate('/accounts')}
          title="Manage Accounts"
          className="whitespace-nowrap flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold bg-surface-alt/40 border border-border/20 text-text-muted hover:text-text transition-colors shrink-0"
        >
          <Settings2 className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
