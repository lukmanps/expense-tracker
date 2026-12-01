import { createSmsController } from './sms.controller.js';
import { hashDeviceToken } from './device-token.service.js';

export default async function smsRoutes(fastify, opts = {}) {
  const controller = createSmsController(opts.prismaClient);
  const ingestRateLimitMax = parseInt(process.env.SMS_RATE_LIMIT_MAX || '30', 10);

  // Apple Shortcut ingestion endpoint (authenticated via per-device Bearer token)
  fastify.post(
    '/ingest',
    {
      preHandler: [fastify.authenticateSmsDevice],
      config: {
        rateLimit: {
          max: Number.isFinite(ingestRateLimitMax) ? ingestRateLimitMax : 30,
          timeWindow: '1 minute',
          keyGenerator: (request) => {
            const auth = request.headers.authorization || '';
            if (auth.startsWith('Bearer ')) {
              return `sms:${hashDeviceToken(auth.slice(7).trim())}`;
            }
            return `ip:${request.ip}`;
          },
        },
      },
    },
    controller.ingest
  );

  // User-authenticated device token & automated SMS entry endpoints
  fastify.get('/devices', { preHandler: [fastify.authenticate] }, controller.listDevices);
  fastify.post('/devices', { preHandler: [fastify.authenticate] }, controller.registerDevice);
  fastify.post('/devices/:id/regenerate', { preHandler: [fastify.authenticate] }, controller.regenerateDevice);
  fastify.delete('/devices/:id', { preHandler: [fastify.authenticate] }, controller.revokeDevice);

  fastify.get('/events', { preHandler: [fastify.authenticate] }, controller.listEvents);
  fastify.post('/events/bulk-accept', { preHandler: [fastify.authenticate] }, controller.bulkAccept);
  fastify.post('/events/bulk-delete', { preHandler: [fastify.authenticate] }, controller.bulkDelete);
  // PDF statements / invoices, sent as base64 JSON (bodyLimit covers a 10 MB file)
  fastify.post('/import-pdf', { preHandler: [fastify.authenticate], bodyLimit: 15 * 1024 * 1024 }, controller.importPdf);
  fastify.get('/statements', { preHandler: [fastify.authenticate] }, controller.listStatements);
  fastify.patch('/statements/:id', { preHandler: [fastify.authenticate] }, controller.updateStatement);
  fastify.delete('/statements/:id', { preHandler: [fastify.authenticate] }, controller.deleteStatement);
  fastify.patch('/events/:id', { preHandler: [fastify.authenticate] }, controller.updateEvent);
  fastify.delete('/events/:id', { preHandler: [fastify.authenticate] }, controller.deleteEvent);
  fastify.post('/events/:id/accept', { preHandler: [fastify.authenticate] }, controller.acceptEvent);
}
