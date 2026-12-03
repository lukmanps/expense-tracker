import * as statsService from './stats.service.js';
import { getInsights } from './stats-insights.service.js';

export async function dashboard(request, reply) {
  const { month, startDate, endDate, accountId } = request.query;
  const summary = await statsService.getDashboardSummary(request.user.id, month, startDate, endDate, accountId);
  return reply.send(summary);
}

export async function weekly(request, reply) {
  const { accountId } = request.query;
  const data = await statsService.getWeeklySpending(request.user.id, accountId);
  return reply.send({ data });
}

export async function lastWeekly(request, reply) {
  const { accountId } = request.query;
  const data = await statsService.getLastWeeklySpending(request.user.id, accountId);
  return reply.send({ data });
}

export async function monthly(request, reply) {
  const months = parseInt(request.query.months) || 6;
  const { accountId } = request.query;
  const data = await statsService.getMonthlySummary(request.user.id, months, accountId);
  return reply.send({ data });
}

export async function categoryMonthly(request, reply) {
  const { months, accountId } = request.query;
  const data = await statsService.getCategoryMonthly(request.user.id, months, accountId);
  return reply.send({ data });
}

export async function monthlyWeekly(request, reply) {
  const { month, accountId } = request.query;
  const data = await statsService.getMonthWeekly(request.user.id, month, accountId);
  return reply.send({ data });
}

export async function lastMonthWeekly(request, reply) {
  const { accountId } = request.query;
  const data = await statsService.getLastMonthWeekly(request.user.id, accountId);
  return reply.send({ data });
}

export async function categoryBreakdown(request, reply) {
  const { month, startDate, endDate, accountId } = request.query;
  const data = await statsService.getCategoryBreakdown(request.user.id, month, startDate, endDate, accountId);
  return reply.send({ data });
}

export async function recentActivity(request, reply) {
  const limit = parseInt(request.query.limit) || 10;
  const { month, startDate, endDate, type, accountId } = request.query;
  const data = await statsService.getRecentActivity(request.user.id, limit, month, startDate, endDate, type, accountId);
  return reply.send({ data });
}

export async function insights(request, reply) {
  const { month, startDate, endDate, accountId } = request.query;
  const data = await getInsights(request.user.id, month, startDate, endDate, accountId);
  return reply.send({ data });
}

export async function exportData(request, reply) {
  const { accountId } = request.query;
  const csv = await statsService.exportCSV(request.user.id, accountId);
  reply.header('Content-Type', 'text/csv');
  reply.header('Content-Disposition', 'attachment; filename="expense-tracker-export.csv"');
  return reply.send(csv);
}

export async function topExpenses(request, reply) {
  const limit = parseInt(request.query.limit) || 5;
  const { month, startDate, endDate, accountId } = request.query;
  const data = await statsService.getTopExpenses(request.user.id, limit, month, startDate, endDate, accountId);
  return reply.send({ data });
}
