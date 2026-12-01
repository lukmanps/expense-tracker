import prisma from '../../db/prisma.js';
import { detectBank } from '../../parsers/email-payment.parser.js';

/**
 * Imported statements, newest first, each with its money in/out and review progress.
 */
export async function listStatements(userId) {
  const statements = await prisma.statement.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      fileName: true,
      source: true,
      bank: true,
      accountLast4: true,
      statementType: true,
      periodStart: true,
      periodEnd: true,
      rowCount: true,
      createdAt: true,
      account: { select: { id: true, name: true, color: true, type: true, last4: true } },
    },
  });
  if (!statements.length) return [];

  // Many statement PDFs only show the bank as a logo; fall back to the user's account with the same last 4 digits
  const last4s = [...new Set(statements.filter((s) => !s.bank && s.accountLast4).map((s) => s.accountLast4))];
  const accounts = last4s.length
    ? await prisma.account.findMany({ where: { userId, last4: { in: last4s } }, select: { name: true, last4: true } })
    : [];
  const bankFor = (s) => {
    if (s.bank) return s.bank;
    if (s.account) return detectBank(s.account.name) || s.account.name;
    const account = accounts.find((a) => a.last4 === s.accountLast4);
    return account ? detectBank(account.name) || account.name : null;
  };

  const groups = await prisma.smsEvent.groupBy({
    by: ['statementId', 'processingStatus', 'transactionType'],
    where: { userId, statementId: { in: statements.map((s) => s.id) } },
    _sum: { amount: true },
    _count: { _all: true },
  });

  return statements.map((s) => {
    const rows = groups.filter((g) => g.statementId === s.id);
    const sum = (pred) => rows.filter(pred).reduce((acc, g) => acc + (g._sum.amount || 0), 0);
    const count = (pred) => rows.filter(pred).reduce((acc, g) => acc + g._count._all, 0);
    return {
      ...s,
      bank: bankFor(s),
      totalDebit: sum((g) => g.transactionType === 'debit'),
      totalCredit: sum((g) => g.transactionType === 'credit' || g.transactionType === 'refund'),
      entries: count(() => true),
      accepted: count((g) => g.processingStatus === 'accepted'),
      pending: count((g) => g.processingStatus === 'parsed' || g.processingStatus === 'pending_review'),
      needsReview: count((g) => g.processingStatus === 'pending_review'),
    };
  });
}

/**
 * Moves a statement (and its not-yet-accepted entries) to another of the user's accounts, or unassigns it.
 */
export async function assignStatementAccount(userId, id, accountId) {
  const statement = await prisma.statement.findFirst({ where: { id, userId }, select: { id: true } });
  if (!statement) throw Object.assign(new Error('Statement not found'), { statusCode: 404 });
  if (accountId) {
    const account = await prisma.account.findFirst({ where: { id: accountId, userId }, select: { id: true } });
    if (!account) throw Object.assign(new Error('Account not found'), { statusCode: 404 });
  }
  await prisma.$transaction([
    prisma.statement.update({ where: { id }, data: { accountId } }),
    ...(accountId
      ? [prisma.smsEvent.updateMany({ where: { userId, statementId: id, processingStatus: { not: 'accepted' } }, data: { accountId } })]
      : []),
  ]);
  return { id, accountId };
}

/**
 * Removes a statement and its entries that haven't been accepted yet.
 * Accepted entries are real transactions now, so they stay (just unlinked).
 */
export async function deleteStatement(userId, id) {
  const statement = await prisma.statement.findFirst({ where: { id, userId }, select: { id: true } });
  if (!statement) throw Object.assign(new Error('Statement not found'), { statusCode: 404 });
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.smsEvent.deleteMany({
      where: { userId, statementId: id, processingStatus: { not: 'accepted' } },
    });
    await tx.statement.delete({ where: { id } });
    return { deletedEntries: count };
  });
}
