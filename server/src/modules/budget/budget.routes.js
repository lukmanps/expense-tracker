import { createBudgetHandlers, selfUserId } from './budget.controller.js';

export default async function budgetRoutes(fastify) {
  fastify.addHook('preHandler', fastify.authenticate);
  const handlers = createBudgetHandlers(selfUserId);

  fastify.get('/', handlers.list);
  fastify.put('/', handlers.set);
  fastify.delete('/:id', handlers.remove);
}
