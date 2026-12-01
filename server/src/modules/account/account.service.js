import prisma from '../../db/prisma.js';
import { sealSecret } from '../../utils/secret-box.js';

function statementPasswordData(data) {
  if (data.statementPassword === undefined) return {};
  return { statementPasswordEncrypted: data.statementPassword ? sealSecret(data.statementPassword) : null };
}

/** Accounts never expose the password itself, only whether one is saved. */
async function withPasswordFlags(userId, accounts) {
  const withPassword = await prisma.account.findMany({
    where: { userId, statementPasswordEncrypted: { not: null } },
    select: { id: true },
  });
  const ids = new Set(withPassword.map((a) => a.id));
  return accounts.map((a) => ({ ...a, hasStatementPassword: ids.has(a.id) }));
}

export const ACCOUNT_PUBLIC_SELECT = {
  id: true,
  name: true,
  type: true,
  last4: true,
  initialBalance: true,
  color: true,
  isDefault: true,
  userId: true,
  createdAt: true,
  updatedAt: true,
};

/**
 * Ensures a user has at least one account and returns either the requested
 * owned account ID or the user's default account ID.
 */
export async function resolveAccountId(userId, requestedAccountId) {
  if (requestedAccountId && requestedAccountId !== 'all') {
    const account = await prisma.account.findFirst({
      where: { id: requestedAccountId, userId },
      select: { id: true },
    });
    if (!account) {
      const error = new Error('Account not found');
      error.statusCode = 404;
      throw error;
    }
    return account.id;
  }

  let defaultAcc = await prisma.account.findFirst({
    where: { userId },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    select: { id: true },
  });

  if (!defaultAcc) {
    defaultAcc = await prisma.account.create({
      data: {
        name: 'Main Account',
        type: 'cash',
        initialBalance: 0,
        color: '#6366f1',
        isDefault: true,
        userId,
      },
      select: { id: true },
    });
  }

  return defaultAcc.id;
}

export async function getAccounts(userId) {
  const accounts = await prisma.account.findMany({
    where: { userId },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
  });

  if (accounts.length === 0) {
    const created = await prisma.account.create({
      data: {
        name: 'Main Account',
        type: 'cash',
        initialBalance: 0,
        color: '#6366f1',
        isDefault: true,
        userId,
      },
    });
    accounts.push(created);
  }

  const [incomesByAcc, expensesByAcc, transfersOutByAcc, transfersInByAcc, pendingTxByAcc] = await Promise.all([
    prisma.income.groupBy({
      by: ['accountId'],
      where: { userId },
      _sum: { amount: true },
    }),
    prisma.expense.groupBy({
      by: ['accountId'],
      where: { userId },
      _sum: { amount: true },
    }),
    prisma.transfer.groupBy({
      by: ['fromAccountId'],
      where: { userId },
      _sum: { amount: true },
    }),
    prisma.transfer.groupBy({
      by: ['toAccountId'],
      where: { userId },
      _sum: { amount: true },
    }),
    prisma.transaction.groupBy({
      by: ['accountId', 'type'],
      where: { userId, status: 'pending', accountId: { not: null } },
      _sum: { amount: true },
    }),
  ]);

  const incomeMap = Object.fromEntries(incomesByAcc.map((r) => [r.accountId, r._sum.amount || 0]));
  const expenseMap = Object.fromEntries(expensesByAcc.map((r) => [r.accountId, r._sum.amount || 0]));
  const outMap = Object.fromEntries(transfersOutByAcc.map((r) => [r.fromAccountId, r._sum.amount || 0]));
  const inMap = Object.fromEntries(transfersInByAcc.map((r) => [r.toAccountId, r._sum.amount || 0]));

  const pendingPayMap = {};
  const pendingReceiveMap = {};
  for (const row of pendingTxByAcc) {
    if (!row.accountId) continue;
    if (row.type === 'to_pay') pendingPayMap[row.accountId] = row._sum.amount || 0;
    if (row.type === 'to_receive') pendingReceiveMap[row.accountId] = row._sum.amount || 0;
  }

  const flagged = await withPasswordFlags(userId, accounts);
  return flagged.map((acc) => {
    const totalIncome = incomeMap[acc.id] || 0;
    const totalExpense = expenseMap[acc.id] || 0;
    const transfersIn = inMap[acc.id] || 0;
    const transfersOut = outMap[acc.id] || 0;
    const balance = (acc.initialBalance || 0) + totalIncome - totalExpense + transfersIn - transfersOut;

    return {
      ...acc,
      totalIncome,
      totalExpense,
      transfersIn,
      transfersOut,
      balance,
      pendingToPay: pendingPayMap[acc.id] || 0,
      pendingToReceive: pendingReceiveMap[acc.id] || 0,
    };
  });
}

export async function getAccountById(userId, id) {
  const account = await prisma.account.findFirst({
    where: { id, userId },
  });
  if (!account) {
    const error = new Error('Account not found');
    error.statusCode = 404;
    throw error;
  }
  return account;
}

export async function createAccount(userId, data) {
  return prisma.$transaction(async (tx) => {
    const existingCount = await tx.account.count({ where: { userId } });
    const shouldBeDefault = existingCount === 0 || Boolean(data.isDefault);

    if (shouldBeDefault) {
      await tx.account.updateMany({
        where: { userId, isDefault: true },
        data: { isDefault: false },
      });
    }

    return tx.account.create({
      data: {
        name: data.name,
        type: data.type || 'cash',
        last4: data.last4 || null,
        initialBalance: data.initialBalance ?? 0,
        color: data.color || '#6366f1',
        isDefault: shouldBeDefault,
        userId,
        ...statementPasswordData(data),
      },
    });
  });
}

export async function updateAccount(userId, id, data) {
  const existing = await getAccountById(userId, id);

  return prisma.$transaction(async (tx) => {
    if (data.isDefault === true) {
      await tx.account.updateMany({
        where: { userId, id: { not: id }, isDefault: true },
        data: { isDefault: false },
      });
    }

    // Prevent leaving user with no default account if unsetting the current default
    const nextDefault = data.isDefault === false && existing.isDefault ? true : data.isDefault;

    return tx.account.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.type !== undefined ? { type: data.type } : {}),
        ...(data.last4 !== undefined ? { last4: data.last4 } : {}),
        ...(data.initialBalance !== undefined ? { initialBalance: data.initialBalance } : {}),
        ...(data.color !== undefined ? { color: data.color } : {}),
        ...(nextDefault !== undefined ? { isDefault: nextDefault } : {}),
        ...statementPasswordData(data),
      },
    });
  });
}

export async function deleteAccount(userId, id) {
  const existing = await getAccountById(userId, id);
  const count = await prisma.account.count({ where: { userId } });

  if (count <= 1) {
    const error = new Error('Cannot delete your only account');
    error.statusCode = 400;
    throw error;
  }

  return prisma.$transaction(async (tx) => {
    await tx.account.delete({ where: { id } });

    if (existing.isDefault) {
      const nextAccount = await tx.account.findFirst({
        where: { userId },
        orderBy: { createdAt: 'asc' },
      });
      if (nextAccount) {
        await tx.account.update({
          where: { id: nextAccount.id },
          data: { isDefault: true },
        });
      }
    }
  });
}
