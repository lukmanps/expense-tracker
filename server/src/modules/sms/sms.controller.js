import prisma from '../../db/prisma.js';
import {
  acceptSmsEvent,
  bulkAcceptSmsEvents,
  bulkDeleteSmsEvents,
  deleteSmsEvent,
  ingestSms,
  listSmsEvents,
  updateSmsEvent,
} from '../../services/sms/sms-ingestion.service.js';
import {
  createDeviceToken,
  listDeviceTokens,
  regenerateDeviceToken,
  revokeDeviceToken,
} from './device-token.service.js';
import { importPdf } from '../../services/pdf/pdf-import.service.js';
import { assignStatementAccount, deleteStatement, listStatements } from '../../services/pdf/statement.service.js';
import {
  bulkEventIdsSchema,
  importPdfSchema,
  updateStatementSchema,
  acceptSmsEventSchema,
  createDeviceTokenSchema,
  ingestSmsSchema,
  listSmsEventsQuerySchema,
  updateSmsEventSchema,
} from './sms.schema.js';

export function createSmsController(prismaClient = prisma) {
  return {
    async ingest(request, reply) {
      const payload = ingestSmsSchema.parse(request.body || {});
      const { userId, deviceTokenId, deviceId: registeredDeviceId } = request.smsAuth;

      const result = await ingestSms({
        prismaClient,
        userId,
        deviceTokenId,
        deviceId: payload.deviceId || registeredDeviceId || null,
        sender: payload.sender || null,
        source: payload.source || 'iphone_shortcut',
        receivedAt: payload.receivedAt || null,
        message: payload.message,
      });

      // Log only non-sensitive metadata (never raw SMS text or tokens)
      request.log.info(
        {
          userId,
          deviceTokenId,
          outcome: result.outcome,
          bank: result.data?.bank || null,
          transactionType: result.data?.transactionType || null,
        },
        'SMS ingestion processed'
      );

      if (result.outcome === 'duplicate') {
        return reply.code(200).send({
          success: true,
          message: 'Duplicate transaction detected',
          data: result.data,
        });
      }

      if (result.outcome === 'pending_review') {
        return reply.code(202).send({
          success: true,
          message: 'SMS received but transaction could not be identified',
          data: result.data,
        });
      }

      return reply.code(201).send({
        success: true,
        message: 'SMS processed successfully',
        data: result.data,
      });
    },

    async registerDevice(request, reply) {
      const data = createDeviceTokenSchema.parse(request.body || {});
      const result = await createDeviceToken(request.user.id, data, prismaClient);
      return reply.code(201).send({
        success: true,
        message: 'Device token created. Store this token securely; it will not be shown again.',
        data: result,
      });
    },

    async listDevices(request, reply) {
      const devices = await listDeviceTokens(request.user.id, prismaClient);
      return reply.send({ success: true, data: { devices } });
    },

    async regenerateDevice(request, reply) {
      const result = await regenerateDeviceToken(request.user.id, request.params.id, prismaClient);
      return reply.send({
        success: true,
        message: 'Device token regenerated. Store this token securely; it will not be shown again.',
        data: result,
      });
    },

    async revokeDevice(request, reply) {
      const device = await revokeDeviceToken(request.user.id, request.params.id, prismaClient);
      return reply.send({
        success: true,
        message: 'Device token revoked',
        data: { device },
      });
    },

    async listEvents(request, reply) {
      const query = listSmsEventsQuerySchema.parse(request.query || {});
      const data = await listSmsEvents(prismaClient, request.user.id, query);
      return reply.send({ success: true, data });
    },

    async updateEvent(request, reply) {
      const data = updateSmsEventSchema.parse(request.body || {});
      const event = await updateSmsEvent(prismaClient, request.user.id, request.params.id, data);
      return reply.send({ success: true, data: { event } });
    },

    async deleteEvent(request, reply) {
      await deleteSmsEvent(prismaClient, request.user.id, request.params.id);
      return reply.code(204).send();
    },

    async importPdf(request, reply) {
      const payload = importPdfSchema.parse(request.body || {});
      const result = await importPdf({
        userId: request.user.id,
        buffer: Buffer.from(payload.data, 'base64'),
        password: payload.password || undefined,
        fileName: payload.fileName,
        accountId: payload.accountId || null,
        savePassword: payload.savePassword,
      });
      return reply.send({ data: result });
    },

    async bulkAccept(request, reply) {
      const { ids } = bulkEventIdsSchema.parse(request.body || {});
      return reply.send({ data: await bulkAcceptSmsEvents(prismaClient, request.user.id, ids, request.log) });
    },

    async bulkDelete(request, reply) {
      const { ids } = bulkEventIdsSchema.parse(request.body || {});
      return reply.send({ data: await bulkDeleteSmsEvents(prismaClient, request.user.id, ids) });
    },

    async listStatements(request, reply) {
      return reply.send({ data: await listStatements(request.user.id) });
    },

    async updateStatement(request, reply) {
      const { accountId } = updateStatementSchema.parse(request.body || {});
      return reply.send({ data: await assignStatementAccount(request.user.id, request.params.id, accountId) });
    },

    async deleteStatement(request, reply) {
      return reply.send({ data: await deleteStatement(request.user.id, request.params.id) });
    },

    async acceptEvent(request, reply) {
      const overrides = acceptSmsEventSchema.parse(request.body || {});
      const result = await acceptSmsEvent(prismaClient, request.user.id, request.params.id, overrides);
      return reply.code(201).send({
        success: true,
        message: 'Automated entry accepted and added to transactions',
        data: result,
      });
    },
  };
}
