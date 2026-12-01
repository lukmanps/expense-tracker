import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import sensible from '@fastify/sensible';

import authPlugin from './plugins/auth.js';
import adminAuthPlugin from './plugins/admin-auth.js';
import smsAuthPlugin from './plugins/sms-auth.js';
import errorHandler from './plugins/error-handler.js';

import authRoutes from './modules/auth/auth.routes.js';
import incomeRoutes from './modules/income/income.routes.js';
import expenseRoutes from './modules/expense/expense.routes.js';
import categoryRoutes from './modules/category/category.routes.js';
import transactionRoutes from './modules/transactions/transactions.routes.js';
import statsRoutes from './modules/stats/stats.routes.js';
import adminRoutes from './modules/admin/admin.routes.js';
import accountRoutes from './modules/account/account.routes.js';
import transferRoutes from './modules/transfer/transfer.routes.js';
import smsRoutes from './modules/sms/sms.routes.js';
import gmailRoutes from './modules/gmail/gmail.routes.js';
import budgetRoutes from './modules/budget/budget.routes.js';

export async function buildApp(options = {}) {
  const {
    prismaClient,
    logger = {
      level: process.env.NODE_ENV === 'production' ? 'info' : 'warn',
      redact: {
        paths: ['req.headers.authorization', 'body.message', 'message'],
        censor: '[REDACTED]',
      },
    },
  } = options;

  const fastify = Fastify({ logger, trustProxy: true });

  await fastify.register(cors, {
    origin: true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  await fastify.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
  });

  await fastify.register(sensible);
  await fastify.register(authPlugin);
  await fastify.register(adminAuthPlugin);
  await fastify.register(smsAuthPlugin, { prismaClient });
  await fastify.register(errorHandler);

  fastify.get('/api/health', async () => ({ status: 'ok', timestamp: new Date().toISOString() }));

  await fastify.register(authRoutes, { prefix: '/api/auth' });
  await fastify.register(incomeRoutes, { prefix: '/api/incomes' });
  await fastify.register(expenseRoutes, { prefix: '/api/expenses' });
  await fastify.register(categoryRoutes, { prefix: '/api/categories' });
  await fastify.register(transactionRoutes, { prefix: '/api/transactions' });
  await fastify.register(statsRoutes, { prefix: '/api/stats' });
  await fastify.register(accountRoutes, { prefix: '/api/accounts' });
  await fastify.register(transferRoutes, { prefix: '/api/transfers' });
  await fastify.register(adminRoutes, { prefix: '/api/admin' });
  await fastify.register(smsRoutes, { prefix: '/api/sms', prismaClient });
  await fastify.register(gmailRoutes, { prefix: '/api/gmail' });
  await fastify.register(budgetRoutes, { prefix: '/api/budgets' });

  return fastify;
}
