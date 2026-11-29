import { Link } from 'react-router-dom';
import { ArrowRight, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import useAdminStore, { ACCOUNT_COLORS } from '../store/useAdminStore.js';
import AmountDisplay, { formatINR } from '../components/ui/AmountDisplay.jsx';
import { Card, CardContent } from "@/components/ui/card";

export default function AccountsPage() {
  const users = useAdminStore((s) => s.accounts);
  const setSelectedUser = useAdminStore((s) => s.setSelectedAccount);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">All Customers</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {users.length} independent customer{users.length === 1 ? '' : 's'} tracked
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {users.map((usr, i) => {
          const color = ACCOUNT_COLORS[i % ACCOUNT_COLORS.length];
          const accountCount = usr.accountCount ?? usr.accounts?.length ?? 1;
          return (
            <Link
              key={usr.id}
              to={`/accounts/${usr.id}`}
              onClick={() => setSelectedUser(usr.id)}
              className="block group"
            >
              <Card className="h-full transition-shadow hover:shadow-md border-t-4" style={{ borderTopColor: color }}>
                <CardContent className="p-5">
                  {/* Avatar + name */}
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 border-2" style={{ backgroundColor: `${color}15`, borderColor: `${color}40` }}>
                      <span className="text-lg font-bold" style={{ color }}>{usr.name.charAt(0)}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold truncate text-foreground group-hover:text-primary transition-colors">{usr.name}</div>
                      <div className="text-xs text-muted-foreground">{usr.phone}</div>
                    </div>
                  </div>

                  {/* Account count badge */}
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold mb-4">
                    <Wallet size={11} />
                    {accountCount} account{accountCount === 1 ? '' : 's'}
                  </div>

                  {/* Balance */}
                  <div className="mb-5">
                    <div className="text-[10px] text-muted-foreground mb-1 font-bold uppercase tracking-wider">Net Balance</div>
                    <AmountDisplay amount={usr.balance} size="xl" />
                  </div>

                  {/* Income / Expense row */}
                  <div className="flex gap-4">
                    <div className="flex-1">
                      <div className="flex items-center gap-1 mb-1">
                        <TrendingUp size={12} className="text-emerald-600" />
                        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Income</span>
                      </div>
                      <div className="text-sm font-semibold text-emerald-600">{formatINR(usr.totalIncome)}</div>
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-1 mb-1">
                        <TrendingDown size={12} className="text-destructive" />
                        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Expenses</span>
                      </div>
                      <div className="text-sm font-semibold text-destructive">{formatINR(usr.totalExpense)}</div>
                    </div>
                  </div>

                  {/* Pending bills */}
                  {(usr.pendingToPay > 0 || usr.pendingToReceive > 0) && (
                    <div className="mt-4 pt-4 border-t flex gap-3 text-xs font-medium">
                      {usr.pendingToPay > 0 && (
                        <div className="text-destructive">
                          ↑ {formatINR(usr.pendingToPay)} to pay
                        </div>
                      )}
                      {usr.pendingToReceive > 0 && (
                        <div className="text-emerald-600">
                          ↓ {formatINR(usr.pendingToReceive)} to receive
                        </div>
                      )}
                    </div>
                  )}

                  {/* View link */}
                  <div className="flex items-center gap-1 mt-5 text-sm font-semibold group-hover:underline" style={{ color }}>
                    Manage customer <ArrowRight size={14} />
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
