import crypto from 'node:crypto';
import prisma from '../../db/prisma.js';

const TOKEN_PREFIX = 'xps_sms_';

export function generateRawDeviceToken() {
  const random = crypto.randomBytes(32).toString('hex');
  return `${TOKEN_PREFIX}${random}`;
}

export function hashDeviceToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

export function getDisplayPrefix(rawToken) {
  return String(rawToken).slice(0, 14);
}

const SAFE_DEVICE_SELECT = {
  id: true,
  userId: true,
  name: true,
  deviceId: true,
  tokenPrefix: true,
  lastUsedAt: true,
  revokedAt: true,
  createdAt: true,
  updatedAt: true,
};

export async function createDeviceToken(userId, { name, deviceId }, prismaClient = prisma) {
  const rawToken = generateRawDeviceToken();
  const tokenHash = hashDeviceToken(rawToken);
  const tokenPrefix = getDisplayPrefix(rawToken);

  const device = await prismaClient.deviceToken.create({
    data: {
      userId,
      name,
      deviceId: deviceId || null,
      tokenHash,
      tokenPrefix,
    },
    select: SAFE_DEVICE_SELECT,
  });

  // Return raw token once at creation time; it is never stored in plaintext
  return { device, token: rawToken };
}

export async function listDeviceTokens(userId, prismaClient = prisma) {
  return prismaClient.deviceToken.findMany({
    where: { userId },
    select: SAFE_DEVICE_SELECT,
    orderBy: { createdAt: 'desc' },
  });
}

export async function regenerateDeviceToken(userId, id, prismaClient = prisma) {
  const existing = await prismaClient.deviceToken.findFirst({
    where: { id, userId },
    select: { id: true },
  });

  if (!existing) {
    const error = new Error('Device token not found');
    error.statusCode = 404;
    throw error;
  }

  const rawToken = generateRawDeviceToken();
  const tokenHash = hashDeviceToken(rawToken);
  const tokenPrefix = getDisplayPrefix(rawToken);

  const device = await prismaClient.deviceToken.update({
    where: { id },
    data: {
      tokenHash,
      tokenPrefix,
      revokedAt: null,
      lastUsedAt: null,
    },
    select: SAFE_DEVICE_SELECT,
  });

  return { device, token: rawToken };
}

export async function revokeDeviceToken(userId, id, prismaClient = prisma) {
  const existing = await prismaClient.deviceToken.findFirst({
    where: { id, userId },
    select: { id: true },
  });

  if (!existing) {
    const error = new Error('Device token not found');
    error.statusCode = 404;
    throw error;
  }

  return prismaClient.deviceToken.update({
    where: { id },
    data: { revokedAt: new Date() },
    select: SAFE_DEVICE_SELECT,
  });
}

export async function verifyDeviceBearerToken(rawToken, prismaClient = prisma) {
  if (!rawToken || !rawToken.startsWith(TOKEN_PREFIX)) {
    return null;
  }

  const tokenHash = hashDeviceToken(rawToken);
  const record = await prismaClient.deviceToken.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      userId: true,
      deviceId: true,
      revokedAt: true,
    },
  });

  if (!record || record.revokedAt) {
    return null;
  }

  await prismaClient.deviceToken.update({
    where: { id: record.id },
    data: { lastUsedAt: new Date() },
  });

  return record;
}
