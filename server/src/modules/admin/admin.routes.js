import * as adminController from './admin.controller.js';
import { adminTargetUserId, createGmailHandlers } from '../gmail/gmail.controller.js';
import { createBudgetHandlers } from '../budget/budget.controller.js';

export default async function adminRoutes(fastify) {
  fastify.addHook('preHandler', fastify.adminOnly);

  // Overview (all users aggregated)
  fastify.get('/overview', adminController.overview);
  fastify.get('/overview/monthly', adminController.overviewMonthly);

  // User list
  fastify.get('/users', adminController.listUsers);
  fastify.get('/users/:userId', adminController.getUser);

  // Per-user accounts
  fastify.get('/users/:userId/accounts', adminController.userAccounts);
  fastify.post('/users/:userId/accounts', adminController.createUserAccount);
  fastify.put('/users/:userId/accounts/:id', adminController.updateUserAccount);
  fastify.delete('/users/:userId/accounts/:id', adminController.deleteUserAccount);

  // Per-user data (read)
  fastify.get('/users/:userId/summary', adminController.userSummary);
  fastify.get('/users/:userId/expenses', adminController.userExpenses);
  fastify.get('/users/:userId/incomes', adminController.userIncomes);
  fastify.get('/users/:userId/transactions', adminController.userTransactions);
  fastify.get('/users/:userId/transfers', adminController.userTransfers);
  fastify.get('/users/:userId/categories', adminController.userCategoriesList);

  // Per-user stats
  fastify.get('/users/:userId/stats/monthly', adminController.userMonthly);
  fastify.get('/users/:userId/stats/categories', adminController.userCategories);
  fastify.get('/users/:userId/stats/category-monthly', adminController.userCategoryMonthly);
  fastify.get('/users/:userId/stats/recent', adminController.userRecent);
  fastify.get('/users/:userId/stats/top-expenses', adminController.userTopExpenses);
  fastify.get('/users/:userId/stats/weekly', adminController.userWeekly);
  fastify.get('/users/:userId/stats/insights', adminController.userInsights);

  // Per-user budgets
  const budgets = createBudgetHandlers(adminTargetUserId);
  fastify.get('/users/:userId/budgets', budgets.list);
  fastify.put('/users/:userId/budgets', budgets.set);
  fastify.delete('/users/:userId/budgets/:id', budgets.remove);

  // Per-user mutations (admin write)
  fastify.post('/users/:userId/expenses', adminController.createUserExpense);
  fastify.put('/users/:userId/expenses/:id', adminController.updateUserExpense);
  fastify.delete('/users/:userId/expenses/:id', adminController.deleteUserExpense);

  fastify.post('/users/:userId/incomes', adminController.createUserIncome);
  fastify.put('/users/:userId/incomes/:id', adminController.updateUserIncome);
  fastify.delete('/users/:userId/incomes/:id', adminController.deleteUserIncome);

  fastify.post('/users/:userId/transactions', adminController.createUserTransaction);
  fastify.put('/users/:userId/transactions/:id', adminController.updateUserTransaction);
  fastify.delete('/users/:userId/transactions/:id', adminController.deleteUserTransaction);
  fastify.patch('/users/:userId/transactions/:id/complete', adminController.completeUserTransaction);

  fastify.post('/users/:userId/transfers', adminController.createUserTransfer);
  fastify.put('/users/:userId/transfers/:id', adminController.updateUserTransfer);
  fastify.delete('/users/:userId/transfers/:id', adminController.deleteUserTransfer);

  fastify.post('/users/:userId/categories', adminController.createUserCategory);
  fastify.put('/users/:userId/categories/:id', adminController.updateUserCategory);
  fastify.delete('/users/:userId/categories/:id', adminController.deleteUserCategory);

  // Per-user automated SMS entries & devices
  fastify.get('/users/:userId/sms/devices', adminController.userSmsDevices);
  fastify.post('/users/:userId/sms/devices', adminController.createUserSmsDevice);
  fastify.post('/users/:userId/sms/devices/:id/regenerate', adminController.regenerateUserSmsDevice);
  fastify.delete('/users/:userId/sms/devices/:id', adminController.revokeUserSmsDevice);

  fastify.get('/users/:userId/sms/events', adminController.userSmsEvents);
  fastify.post('/users/:userId/sms/events/bulk-accept', adminController.bulkAcceptUserSmsEvents);
  fastify.post('/users/:userId/sms/events/bulk-delete', adminController.bulkDeleteUserSmsEvents);
  fastify.patch('/users/:userId/sms/events/:id', adminController.updateUserSmsEvent);
  fastify.delete('/users/:userId/sms/events/:id', adminController.deleteUserSmsEvent);
  fastify.post('/users/:userId/sms/events/:id/accept', adminController.acceptUserSmsEvent);
  fastify.post('/users/:userId/sms/import-pdf', { bodyLimit: 15 * 1024 * 1024 }, adminController.importUserPdf);
  fastify.get('/users/:userId/sms/statements', adminController.userStatements);
  fastify.patch('/users/:userId/sms/statements/:id', adminController.updateUserStatement);
  fastify.delete('/users/:userId/sms/statements/:id', adminController.deleteUserStatement);

  // Per-user Gmail import
  const gmail = createGmailHandlers(adminTargetUserId);
  fastify.get('/users/:userId/gmail/status', gmail.status);
  fastify.post('/users/:userId/gmail/connect', gmail.connect);
  fastify.post('/users/:userId/gmail/sync', gmail.sync);
  fastify.delete('/users/:userId/gmail', gmail.disconnect);
}
