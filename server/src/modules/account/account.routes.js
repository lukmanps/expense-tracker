import * as accountController from './account.controller.js';

export default async function accountRoutes(fastify) {
  fastify.addHook('preHandler', fastify.authenticate);

  fastify.get('/', accountController.list);
  fastify.get('/:id', accountController.getById);
  fastify.post('/', accountController.create);
  fastify.patch('/:id', accountController.update);
  fastify.delete('/:id', accountController.remove);
}
