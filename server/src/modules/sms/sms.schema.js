import { z } from 'zod';

export const ingestSmsSchema = z.object({
  message: z.string().trim().min(1, 'SMS message is required').max(2000, 'SMS message is too long'),
  sender: z.string().trim().max(120).optional().nullable(),
  receivedAt: z
    .string()
    .trim()
    .refine((val) => !Number.isNaN(new Date(val).getTime()), 'Invalid receivedAt timestamp')
    .optional()
    .nullable(),
  source: z.string().trim().max(50).optional().default('iphone_shortcut'),
  deviceId: z.string().trim().max(100).optional().nullable(),
});

export const createDeviceTokenSchema = z.object({
  name: z.string().trim().min(1, 'Device name is required').max(80),
  deviceId: z.string().trim().max(100).optional().nullable(),
});

export const listSmsEventsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['all', 'pending', 'parsed', 'accepted', 'duplicate', 'pending_review', 'failed']).optional(),
  transactionType: z.enum(['all', 'debit', 'credit', 'refund', 'reversal', 'transfer', 'unknown']).optional(),
  search: z.string().optional(),
});

export const updateSmsEventSchema = z.object({
  amount: z.coerce.number().positive('Amount must be positive').optional(),
  transactionType: z.enum(['debit', 'credit', 'refund', 'reversal', 'transfer', 'unknown']).optional(),
  bank: z.string().trim().max(100).optional().nullable(),
  accountLast4: z.string().trim().max(8).optional().nullable(),
  paymentMethod: z.string().trim().max(50).optional().nullable(),
  recipient: z.string().trim().max(120).optional().nullable(),
  merchant: z.string().trim().max(120).optional().nullable(),
  reference: z.string().trim().max(80).optional().nullable(),
  transactionDate: z
    .string()
    .trim()
    .refine((val) => !Number.isNaN(new Date(val).getTime()), 'Invalid transactionDate')
    .optional()
    .nullable(),
  accountId: z.string().min(1).optional().nullable(),
  categoryId: z.string().min(1).optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

export const acceptSmsEventSchema = updateSmsEventSchema.extend({
  source: z.string().trim().min(1).max(100).optional(),
});
