import { createTransferSchema, updateTransferSchema, transferQuerySchema } from './transfer.schema.js';
import * as transferService from './transfer.service.js';

export async function create(request, reply) {
  const data = createTransferSchema.parse(request.body);
  const transfer = await transferService.createTransfer(request.user.id, data);
  return reply.code(201).send({ transfer });
}

export async function list(request, reply) {
  const query = transferQuerySchema.parse(request.query);
  const result = await transferService.getTransfers(request.user.id, query);
  return reply.send(result);
}

export async function getById(request, reply) {
  const transfer = await transferService.getTransferById(request.user.id, request.params.id);
  return reply.send({ transfer });
}

export async function update(request, reply) {
  const data = updateTransferSchema.parse(request.body);
  const transfer = await transferService.updateTransfer(request.user.id, request.params.id, data);
  return reply.send({ transfer });
}

export async function remove(request, reply) {
  await transferService.deleteTransfer(request.user.id, request.params.id);
  return reply.code(204).send();
}
