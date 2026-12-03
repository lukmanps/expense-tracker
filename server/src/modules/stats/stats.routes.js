import * as statsController from './stats.controller.js';

export default async function statsRoutes(fastify) {
  fastify.addHook('preHandler', fastify.authenticate);

  fastify.get('/dashboard', statsController.dashboard);
  fastify.get('/weekly', statsController.weekly);
  fastify.get('/last-weekly', statsController.lastWeekly);
  fastify.get('/monthly', statsController.monthly);
  fastify.get('/monthly-weekly', statsController.monthlyWeekly);
  fastify.get('/last-month-weekly', statsController.lastMonthWeekly);
  fastify.get('/categories', statsController.categoryBreakdown);
  fastify.get('/category-monthly', statsController.categoryMonthly);
  fastify.get('/recent', statsController.recentActivity);
  fastify.get('/top-expenses', statsController.topExpenses);
  fastify.get('/insights', statsController.insights);
  fastify.get('/export', statsController.exportData);
}
