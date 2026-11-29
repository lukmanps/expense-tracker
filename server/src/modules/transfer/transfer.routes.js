import * as transferController from './transfer.controller.js';

export default async function transferRoutes(fastify) {
  fastify.addHook('preHandler', fastify.authenticate);

  fastify.get('/', transferController.list);
  fastify.get('/:id', transferController.getById);
  fastify.post('/', transferController.create);
  fastify.patch('/:id', transferController.update);
  fastify.delete('/:id', transferController.remove);
}
