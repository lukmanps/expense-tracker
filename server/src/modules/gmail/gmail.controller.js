import crypto from 'node:crypto';
import prisma from '../../db/prisma.js';
import { buildAuthUrl, getGmailConfig, isGmailConfigured, verifyPushToken } from '../../services/gmail/gmail-client.js';
import {
  connectGmail,
  disconnectGmail,
  getGmailStatus,
  handlePushNotification,
  syncGmail,
} from '../../services/gmail/gmail-sync.service.js';

const STATE_TTL_MS = 10 * 60 * 1000;

// The OAuth state is signed with its own derived key (not the login JWT) so it can never be replayed as an auth token
function stateKey() {
  return crypto.createHash('sha256').update(`${process.env.JWT_SECRET || 'supersecret'}:gmail-oauth-state`).digest();
}

function signState(userId) {
  const body = Buffer.from(JSON.stringify({ uid: userId, exp: Date.now() + STATE_TTL_MS, n: crypto.randomUUID() })).toString('base64url');
  const sig = crypto.createHmac('sha256', stateKey()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyState(state) {
  const [body, sig] = String(state || '').split('.');
  if (!body || !sig) return null;
  const expected = crypto.createHmac('sha256', stateKey()).update(body).digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return payload.exp > Date.now() && typeof payload.uid === 'string' ? payload.uid : null;
  } catch {
    return null;
  }
}

function requireConfigured() {
  if (!isGmailConfigured()) {
    throw Object.assign(new Error('Gmail integration is not configured on the server'), { statusCode: 503 });
  }
}

/**
 * Handlers shared by the user routes and the admin per-user routes; `resolveUserId` picks the target user.
 */
export function createGmailHandlers(resolveUserId) {
  return {
    async status(request, reply) {
      return reply.send({ data: await getGmailStatus(await resolveUserId(request)) });
    },

    async connect(request, reply) {
      requireConfigured();
      const userId = await resolveUserId(request);
      return reply.send({ data: { url: buildAuthUrl(signState(userId)) } });
    },

    async sync(request, reply) {
      requireConfigured();
      const result = await syncGmail(await resolveUserId(request), request.log);
      return reply.send({ data: result });
    },

    async disconnect(request, reply) {
      await disconnectGmail(await resolveUserId(request));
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

export async function oauthCallback(request, reply) {
  const target = `${getGmailConfig().dashboardUrl}/automated-entries`;
  const { code, state, error } = request.query || {};
  if (error) return reply.redirect(`${target}?gmail=denied`);

  const userId = verifyState(state);
  if (!userId || !code) return reply.redirect(`${target}?gmail=error&reason=invalid_state`);

  try {
    await connectGmail(userId, code);
  } catch (err) {
    request.log.error({ err: err.message }, 'Gmail OAuth callback failed');
    return reply.redirect(`${target}?gmail=error&reason=${encodeURIComponent(err.message || 'connect_failed')}`);
  }

  // The first import can take a while, so it runs after the browser is sent back
  syncGmail(userId, request.log).catch((err) => request.log.error({ err: err.message, userId }, 'Initial Gmail sync failed'));
  return reply.redirect(`${target}?gmail=connected`);
}

export async function pushNotification(request, reply) {
  const auth = request.headers.authorization || '';
  try {
    await verifyPushToken(auth.startsWith('Bearer ') ? auth.slice(7) : '');
  } catch (err) {
    request.log.warn({ err: err.message }, 'Rejected Gmail push');
    return reply.code(401).send({ error: 'Unauthorized' });
  }

  let payload = {};
  try {
    payload = JSON.parse(Buffer.from(request.body?.message?.data || '', 'base64').toString('utf8'));
  } catch {
    return reply.code(204).send(); // malformed messages are acked so Pub/Sub stops retrying them
  }

  // Ack first: the stored history cursor only advances after a successful import, so nothing is lost if this fails
  reply.code(204).send();
  handlePushNotification(payload, request.log).catch((err) => request.log.error({ err: err.message }, 'Gmail push handling failed'));
  return reply;
}
