import crypto from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';

export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const GMAIL_API = 'https://gmail.googleapis.com/gmail/v1/users/me';

export function getGmailConfig() {
  return {
    clientId: process.env.GOOGLE_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    redirectUri: process.env.GOOGLE_REDIRECT_URI || '',
    tokenKey: process.env.GMAIL_TOKEN_ENCRYPTION_KEY || '',
    pubsubTopic: process.env.GMAIL_PUBSUB_TOPIC || '',
    dashboardUrl: (process.env.DASHBOARD_URL || 'http://localhost:8001').replace(/\/$/, ''),
    backfillDays: Math.min(Math.max(parseInt(process.env.GMAIL_BACKFILL_DAYS || '14', 10) || 14, 1), 90),
  };
}

export function isGmailConfigured() {
  const c = getGmailConfig();
  return Boolean(c.clientId && c.clientSecret && c.redirectUri && c.tokenKey);
}

export function isPushConfigured() {
  return Boolean(getGmailConfig().pubsubTopic);
}

function newOAuthClient() {
  const c = getGmailConfig();
  return new OAuth2Client({ clientId: c.clientId, clientSecret: c.clientSecret, redirectUri: c.redirectUri });
}

export function buildAuthUrl(state) {
  return newOAuthClient().generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent', // forces Google to return a refresh token every time
    scope: [GMAIL_SCOPE],
    include_granted_scopes: true,
    state,
  });
}

export async function exchangeCode(code) {
  const { tokens } = await newOAuthClient().getToken(code);
  if (!tokens.refresh_token) {
    throw Object.assign(new Error('Google did not return a refresh token'), { statusCode: 400 });
  }
  if (tokens.scope && !tokens.scope.split(' ').includes(GMAIL_SCOPE)) {
    throw Object.assign(new Error('Gmail read permission was not granted'), { statusCode: 400 });
  }
  return tokens.refresh_token;
}

function tokenKey() {
  const raw = getGmailConfig().tokenKey;
  if (!raw) throw new Error('GMAIL_TOKEN_ENCRYPTION_KEY is not set');
  return crypto.createHash('sha256').update(raw).digest();
}

export function encryptToken(token) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', tokenKey(), iv);
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return `${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptToken(payload) {
  const [ivHex, tagHex, dataHex] = String(payload).split(':');
  const decipher = crypto.createDecipheriv('aes-256-gcm', tokenKey(), Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]).toString('utf8');
}

/**
 * True when Google rejected the refresh token (revoked, password change, or the 7-day expiry
 * that applies while the OAuth consent screen is in "Testing").
 */
export function isAuthRevokedError(err) {
  const data = err?.response?.data;
  return data?.error === 'invalid_grant' || /invalid_grant/i.test(err?.message || '') || err?.response?.status === 401;
}

/**
 * Thin Gmail REST client bound to one user's refresh token. Access tokens are refreshed automatically.
 */
export function createGmailApi(refreshToken) {
  const client = newOAuthClient();
  client.setCredentials({ refresh_token: refreshToken });

  const call = async (method, path, { params, data } = {}) => {
    const res = await client.request({ url: `${GMAIL_API}${path}`, method, params, data });
    return res.data;
  };

  return {
    getProfile: () => call('GET', '/profile'),
    getMessage: (id) => call('GET', `/messages/${encodeURIComponent(id)}`, { params: { format: 'full' } }),
    getAttachment: async (messageId, attachmentId) => {
      const res = await call('GET', `/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`);
      return Buffer.from(res.data.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    },
    listMessages: (params) => call('GET', '/messages', { params }),
    listHistory: (params) => call('GET', '/history', { params }),
    watch: (topicName) =>
      call('POST', '/watch', { data: { topicName, labelIds: ['INBOX'], labelFilterBehavior: 'INCLUDE' } }),
    stop: () => call('POST', '/stop'),
    revoke: () => client.revokeToken(refreshToken),
  };
}

let pushVerifier;
/**
 * Verifies the OIDC token Pub/Sub attaches to authenticated push requests.
 */
export async function verifyPushToken(idToken) {
  const audience = process.env.GMAIL_PUSH_AUDIENCE;
  if (!audience) throw new Error('GMAIL_PUSH_AUDIENCE is not set');
  pushVerifier ||= new OAuth2Client();
  const ticket = await pushVerifier.verifyIdToken({ idToken, audience });
  const payload = ticket.getPayload() || {};
  const expectedEmail = process.env.GMAIL_PUSH_SERVICE_ACCOUNT;
  if (!payload.email_verified || (expectedEmail && payload.email !== expectedEmail)) {
    throw new Error('Push token was not issued for the expected service account');
  }
  return payload;
}
