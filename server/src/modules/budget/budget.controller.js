import { z } from 'zod';
import prisma from '../../db/prisma.js';
import { deleteBudget, listBudgets, setBudget } from './budget.service.js';

const setBudgetSchema = z.object({
  categoryId: z.string().min(1),
  amount: z.coerce.number().positive('Budget must be greater than 0').max(1e9),
});

/**
 * Handlers shared by the user routes and the admin per-user routes; `resolveUserId` picks the target user.
 */
export function createBudgetHandlers(resolveUserId) {
  return {
    async list(request, reply) {
      const data = await listBudgets(await resolveUserId(request), request.query?.month);
      return reply.send({ data });
    },
    async set(request, reply) {
      const payload = setBudgetSchema.parse(request.body || {});
      const budget = await setBudget(await resolveUserId(request), payload);
      return reply.send({ data: budget });
    },
    async remove(request, reply) {
      await deleteBudget(await resolveUserId(request), request.params.id);
      return reply.code(204).send();
    },
  };
}

export const selfUserId = async (request) => request.user.id;

export async function adminTargetUserId(request) {
  const user = await prisma.user.findUnique({ where: { id: request.params.userId }, select: { id: true } });
  if (!user) throw Object.assign(new Error('User not found'), { statusCode: 404 });
  return user.id;
}
