import { createAccountSchema, updateAccountSchema } from './account.schema.js';
import * as accountService from './account.service.js';

export async function list(request, reply) {
  const accounts = await accountService.getAccounts(request.user.id);
  return reply.send({ accounts });
}

export async function getById(request, reply) {
  const account = await accountService.getAccountById(request.user.id, request.params.id);
  return reply.send({ account });
}

export async function create(request, reply) {
  const data = createAccountSchema.parse(request.body);
  const account = await accountService.createAccount(request.user.id, data);
  return reply.code(201).send({ account });
}

export async function update(request, reply) {
  const data = updateAccountSchema.parse(request.body);
  const account = await accountService.updateAccount(request.user.id, request.params.id, data);
  return reply.send({ account });
}

export async function remove(request, reply) {
  await accountService.deleteAccount(request.user.id, request.params.id);
  return reply.code(204).send();
}
