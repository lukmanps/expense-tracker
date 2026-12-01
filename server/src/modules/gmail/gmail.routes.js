import { createGmailHandlers, oauthCallback, pushNotification, selfUserId } from './gmail.controller.js';

export default async function gmailRoutes(fastify) {
  const handlers = createGmailHandlers(selfUserId);

  fastify.get('/status', { preHandler: [fastify.authenticate] }, handlers.status);
  fastify.post('/connect', { preHandler: [fastify.authenticate] }, handlers.connect);
  fastify.post('/sync', { preHandler: [fastify.authenticate] }, handlers.sync);
  fastify.delete('/', { preHandler: [fastify.authenticate] }, handlers.disconnect);

  // Google redirects the browser here after consent (authenticated via the signed `state`)
  fastify.get('/callback', oauthCallback);

  // Cloud Pub/Sub push endpoint (authenticated via the Pub/Sub OIDC token)
  fastify.post('/push', { config: { rateLimit: { max: 600, timeWindow: '1 minute' } } }, pushNotification);
}
