import fp from 'fastify-plugin';
import prisma from '../db/prisma.js';
import { verifyDeviceBearerToken } from '../modules/sms/device-token.service.js';

function isHttpsRequest(request) {
  const forwardedProto = request.headers['x-forwarded-proto'];
  if (forwardedProto) {
    return String(forwardedProto).split(',')[0].trim().toLowerCase() === 'https';
  }
  return request.protocol === 'https';
}

function isLocalHostname(hostname = '') {
  const host = String(hostname).split(':')[0].toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

async function smsAuthPlugin(fastify, opts = {}) {
  const prismaClient = opts.prismaClient || prisma;

  fastify.decorate('authenticateSmsDevice', async function (request, reply) {
    const enforceHttps =
      process.env.ENFORCE_HTTPS === 'true' ||
      (process.env.NODE_ENV === 'production' && process.env.ENFORCE_HTTPS !== 'false');

    if (enforceHttps && !isLocalHostname(request.hostname) && !isHttpsRequest(request)) {
      return reply.code(403).send({
        error: 'Forbidden',
        message: 'HTTPS is required in production',
      });
    }

    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return reply.code(401).send({
        error: 'Unauthorized',
        message: 'Missing or invalid Authorization Bearer token',
      });
    }

    const rawToken = authHeader.slice(7).trim();
    if (!rawToken) {
      return reply.code(401).send({
        error: 'Unauthorized',
        message: 'Missing or invalid Authorization Bearer token',
      });
    }

    const deviceRecord = await verifyDeviceBearerToken(rawToken, prismaClient);
    if (!deviceRecord) {
      return reply.code(401).send({
        error: 'Unauthorized',
        message: 'Invalid or revoked device token',
      });
    }

    request.smsAuth = {
      userId: deviceRecord.userId,
      deviceTokenId: deviceRecord.id,
      deviceId: deviceRecord.deviceId,
    };
  });
}

export default fp(smsAuthPlugin, { name: 'sms-auth-plugin' });
