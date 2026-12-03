import { importPdf } from '../../services/pdf/pdf-import.service.js';
import { assignStatementAccount, deleteStatement, listStatements } from '../../services/pdf/statement.service.js';
import { getInsights } from '../stats/stats-insights.service.js';
import { getCategoryMonthly } from '../stats/stats.service.js';
import * as adminService from './admin.service.js';
import prisma from '../../db/prisma.js';
import { z } from 'zod';
import { createAccountSchema, updateAccountSchema } from '../account/account.schema.js';
import { createTransferSchema, updateTransferSchema } from '../transfer/transfer.schema.js';
import {
  acceptSmsEventSchema,
  bulkEventIdsSchema,
  importPdfSchema,
  updateStatementSchema,
  createDeviceTokenSchema,
  listSmsEventsQuerySchema,
  updateSmsEventSchema,
} from '../sms/sms.schema.js';
import {
  createDeviceToken,
  listDeviceTokens,
  regenerateDeviceToken,
  revokeDeviceToken,
} from '../sms/device-token.service.js';
import {
  acceptSmsEvent,
  deleteSmsEvent,
  listSmsEvents,
  updateSmsEvent,
  bulkAcceptSmsEvents,
  bulkDeleteSmsEvents,
} from '../../services/sms/sms-ingestion.service.js';

const monthQuery = z.object({
  month: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  accountId: z.string().optional(),
});
const numMonthsQuery = z.object({
  months: z.coerce.number().int().min(1).max(12).default(6),
  accountId: z.string().optional(),
});
const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().optional(),
  month: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  categoryId: z.string().optional(),
  accountId: z.string().optional(),
  source: z.string().optional(),
  type: z.string().optional(),
  status: z.string().optional(),
  recurring: z.coerce.boolean().optional(),
});

const createExpenseSchema = z.object({
  amount: z.number().positive(),
  categoryId: z.string().min(1),
  accountId: z.string().min(1).optional(),
  date: z.string(),
  notes: z.string().max(500).optional().nullable(),
  recurring: z.boolean().optional().default(false),
});

const createIncomeSchema = z.object({
  amount: z.number().positive(),
  source: z.string().min(1).max(100),
  accountId: z.string().min(1).optional(),
  date: z.string(),
  notes: z.string().max(500).optional().nullable(),
});

const createTransactionSchema = z.object({
  name: z.string().min(1).max(200),
  amount: z.number().positive(),
  type: z.enum(['to_pay', 'to_receive']),
  dueDate: z.string().optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
  categoryId: z.string().optional().nullable(),
  accountId: z.string().optional().nullable(),
});

const createCategorySchema = z.object({
  name: z.string().min(1).max(100),
  icon: z.string().min(1).max(50),
  color: z.string().min(1).max(50),
  type: z.enum(['income', 'expense']),
});

export async function listUsers(request, reply) {
  const users = await adminService.getAllUsers();
  return reply.send({ users });
}

export async function getUser(request, reply) {
  const user = await adminService.getUserById(request.params.userId);
  if (!user) return reply.code(404).send({ error: 'User not found' });
  return reply.send({ user });
}

export async function userAccounts(request, reply) {
  const accounts = await adminService.getAccounts(request.params.userId);
  return reply.send({ accounts });
}

export async function createUserAccount(request, reply) {
  const data = createAccountSchema.parse(request.body);
  const account = await adminService.createAccount(request.params.userId, data);
  return reply.code(201).send({ account });
}

export async function updateUserAccount(request, reply) {
  const data = updateAccountSchema.parse(request.body);
  const account = await adminService.updateAccount(request.params.userId, request.params.id, data);
  return reply.send({ account });
}

export async function deleteUserAccount(request, reply) {
  await adminService.deleteAccount(request.params.userId, request.params.id);
  return reply.code(204).send();
}

export async function overview(request, reply) {
  const { month } = monthQuery.parse(request.query);
  const data = await adminService.getOverview(month);
  return reply.send(data);
}

export async function overviewMonthly(request, reply) {
  const { months } = numMonthsQuery.parse(request.query);
  const data = await adminService.getOverviewMonthly(months);
  return reply.send(data);
}

export async function userSummary(request, reply) {
  const { month, startDate, endDate, accountId } = monthQuery.parse(request.query);
  const data = await adminService.getDashboardSummary(request.params.userId, month, startDate, endDate, accountId);
  return reply.send(data);
}

export async function userExpenses(request, reply) {
  const query = paginationQuery.parse(request.query);
  const data = await adminService.getExpenses(request.params.userId, query);
  return reply.send(data);
}

export async function userIncomes(request, reply) {
  const query = paginationQuery.parse(request.query);
  const data = await adminService.getIncomes(request.params.userId, query);
  return reply.send(data);
}

export async function userTransactions(request, reply) {
  const query = paginationQuery.parse(request.query);
  const data = await adminService.getTransactions(request.params.userId, query);
  return reply.send(data);
}

export async function userTransfers(request, reply) {
  const query = paginationQuery.parse(request.query);
  const data = await adminService.getTransfers(request.params.userId, query);
  return reply.send(data);
}

export async function userMonthly(request, reply) {
  const { months, accountId } = numMonthsQuery.parse(request.query);
  const data = await adminService.getMonthlySummary(request.params.userId, months, accountId);
  return reply.send(data);
}

export async function userCategoryMonthly(request, reply) {
  const { months, accountId } = request.query;
  const data = await getCategoryMonthly(request.params.userId, months, accountId);
  return reply.send(data);
}

export async function userCategories(request, reply) {
  const { month, startDate, endDate, accountId } = monthQuery.parse(request.query);
  const data = await adminService.getCategoryBreakdown(request.params.userId, month, startDate, endDate, accountId);
  return reply.send(data);
}

export async function userRecent(request, reply) {
  const { month, startDate, endDate, accountId } = monthQuery.parse(request.query);
  const type = request.query.type;
  const limit = parseInt(request.query.limit) || 20;
  const result = await adminService.getRecentActivity(request.params.userId, limit, month, startDate, endDate, type, accountId);
  return reply.send({ data: result });
}

export async function userTopExpenses(request, reply) {
  const { month, startDate, endDate, accountId } = monthQuery.parse(request.query);
  const limit = parseInt(request.query.limit) || 5;
  const data = await adminService.getTopExpenses(request.params.userId, limit, month, startDate, endDate, accountId);
  return reply.send(data);
}

export async function userInsights(request, reply) {
  const { month, startDate, endDate, accountId } = monthQuery.parse(request.query);
  const data = await getInsights(request.params.userId, month, startDate, endDate, accountId);
  return reply.send(data);
}

export async function userWeekly(request, reply) {
  const { accountId } = request.query;
  const data = await adminService.getWeeklySpending(request.params.userId, accountId);
  return reply.send(data);
}

export async function userCategoriesList(request, reply) {
  const data = await adminService.getUserCategories(request.params.userId);
  return reply.send({ categories: data });
}

// ── Admin Mutations ────────────────────────────────────────────────────────────

export async function createUserExpense(request, reply) {
  const data = createExpenseSchema.parse(request.body);
  const expense = await adminService.adminCreateExpense(request.params.userId, data);
  return reply.code(201).send({ expense });
}

export async function updateUserExpense(request, reply) {
  const data = createExpenseSchema.partial().parse(request.body);
  const expense = await adminService.adminUpdateExpense(request.params.userId, request.params.id, data);
  return reply.send({ expense });
}

export async function deleteUserExpense(request, reply) {
  await adminService.adminDeleteExpense(request.params.userId, request.params.id);
  return reply.code(204).send();
}

export async function createUserIncome(request, reply) {
  const data = createIncomeSchema.parse(request.body);
  const income = await adminService.adminCreateIncome(request.params.userId, data);
  return reply.code(201).send({ income });
}

export async function updateUserIncome(request, reply) {
  const data = createIncomeSchema.partial().parse(request.body);
  const income = await adminService.adminUpdateIncome(request.params.userId, request.params.id, data);
  return reply.send({ income });
}

export async function deleteUserIncome(request, reply) {
  await adminService.adminDeleteIncome(request.params.userId, request.params.id);
  return reply.code(204).send();
}

export async function createUserTransaction(request, reply) {
  const data = createTransactionSchema.parse(request.body);
  const transaction = await adminService.adminCreateTransaction(request.params.userId, data);
  return reply.code(201).send({ transaction });
}

export async function updateUserTransaction(request, reply) {
  const data = createTransactionSchema.partial().parse(request.body);
  const transaction = await adminService.adminUpdateTransaction(request.params.userId, request.params.id, data);
  return reply.send({ transaction });
}

export async function deleteUserTransaction(request, reply) {
  await adminService.adminDeleteTransaction(request.params.userId, request.params.id);
  return reply.code(204).send();
}

export async function completeUserTransaction(request, reply) {
  const accountId = request.body?.accountId;
  const transaction = await adminService.adminCompleteTransaction(request.params.userId, request.params.id, accountId);
  return reply.send({ transaction });
}

export async function createUserTransfer(request, reply) {
  const data = createTransferSchema.parse(request.body);
  const transfer = await adminService.adminCreateTransfer(request.params.userId, data);
  return reply.code(201).send({ transfer });
}

export async function updateUserTransfer(request, reply) {
  const data = updateTransferSchema.parse(request.body);
  const transfer = await adminService.adminUpdateTransfer(request.params.userId, request.params.id, data);
  return reply.send({ transfer });
}

export async function deleteUserTransfer(request, reply) {
  await adminService.adminDeleteTransfer(request.params.userId, request.params.id);
  return reply.code(204).send();
}

export async function createUserCategory(request, reply) {
  const data = createCategorySchema.parse(request.body);
  const category = await adminService.adminCreateCategory(request.params.userId, data);
  return reply.code(201).send({ category });
}

export async function updateUserCategory(request, reply) {
  const data = createCategorySchema.partial().parse(request.body);
  const category = await adminService.adminUpdateCategory(request.params.userId, request.params.id, data);
  return reply.send({ category });
}

export async function deleteUserCategory(request, reply) {
  await adminService.adminDeleteCategory(request.params.userId, request.params.id);
  return reply.code(204).send();
}

// ── Admin SMS Automated Entries & Devices ──────────────────────────────────────

export async function userSmsDevices(request, reply) {
  const devices = await listDeviceTokens(request.params.userId, prisma);
  return reply.send({ success: true, data: { devices } });
}

export async function createUserSmsDevice(request, reply) {
  const data = createDeviceTokenSchema.parse(request.body || {});
  const result = await createDeviceToken(request.params.userId, data, prisma);
  return reply.code(201).send({ success: true, data: result });
}

export async function regenerateUserSmsDevice(request, reply) {
  const result = await regenerateDeviceToken(request.params.userId, request.params.id, prisma);
  return reply.send({ success: true, data: result });
}

export async function revokeUserSmsDevice(request, reply) {
  const device = await revokeDeviceToken(request.params.userId, request.params.id, prisma);
  return reply.send({ success: true, data: { device } });
}

export async function userSmsEvents(request, reply) {
  const query = listSmsEventsQuerySchema.parse(request.query || {});
  const data = await listSmsEvents(prisma, request.params.userId, query);
  return reply.send({ success: true, data });
}

export async function updateUserSmsEvent(request, reply) {
  const data = updateSmsEventSchema.parse(request.body || {});
  const event = await updateSmsEvent(prisma, request.params.userId, request.params.id, data);
  return reply.send({ success: true, data: { event } });
}

export async function deleteUserSmsEvent(request, reply) {
  await deleteSmsEvent(prisma, request.params.userId, request.params.id);
  return reply.code(204).send();
}

export async function importUserPdf(request, reply) {
  const payload = importPdfSchema.parse(request.body || {});
  const user = await prisma.user.findUnique({ where: { id: request.params.userId }, select: { id: true } });
  if (!user) return reply.code(404).send({ error: 'Not Found', message: 'User not found' });
  const result = await importPdf({
    userId: user.id,
    buffer: Buffer.from(payload.data, 'base64'),
    password: payload.password || undefined,
    fileName: payload.fileName,
    accountId: payload.accountId || null,
    savePassword: payload.savePassword,
  });
  return reply.send({ data: result });
}

export async function bulkAcceptUserSmsEvents(request, reply) {
  const { ids } = bulkEventIdsSchema.parse(request.body || {});
  return reply.send({ data: await bulkAcceptSmsEvents(prisma, request.params.userId, ids, request.log) });
}

export async function bulkDeleteUserSmsEvents(request, reply) {
  const { ids } = bulkEventIdsSchema.parse(request.body || {});
  return reply.send({ data: await bulkDeleteSmsEvents(prisma, request.params.userId, ids) });
}

export async function userStatements(request, reply) {
  return reply.send({ data: await listStatements(request.params.userId) });
}

export async function updateUserStatement(request, reply) {
  const { accountId } = updateStatementSchema.parse(request.body || {});
  return reply.send({ data: await assignStatementAccount(request.params.userId, request.params.id, accountId) });
}

export async function deleteUserStatement(request, reply) {
  return reply.send({ data: await deleteStatement(request.params.userId, request.params.id) });
}

export async function acceptUserSmsEvent(request, reply) {
  const overrides = acceptSmsEventSchema.parse(request.body || {});
  const result = await acceptSmsEvent(prisma, request.params.userId, request.params.id, overrides);
  return reply.code(201).send({ success: true, data: result });
}
