import { z } from 'zod';
import { parseShortcutDate } from './shortcut-date.js';

// Matches the Apple Shortcut body: { message, sender, receivedAt }
export const ingestSmsSchema = z.object({
  message: z.string().trim().min(1, 'SMS message is required').max(2000, 'SMS message is too long'),
  // Shortcuts may send a contact name, short code or phone number
  sender: z.coerce.string().trim().max(120).optional().nullable(),
  // "Date Created" arrives as locale text (e.g. "30 Nov 2026 at 11:12 AM"); unparseable values fall back to now
  receivedAt: z
    .string()
    .trim()
    .max(100)
    .optional()
    .nullable()
    .transform((val) => parseShortcutDate(val)),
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
  source: z.enum(['all', 'sms', 'email', 'statement']).optional(),
  statementId: z.string().min(1).optional(),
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

const MAX_PDF_BASE64 = Math.ceil((10 * 1024 * 1024 * 4) / 3); // 10 MB file

export const importPdfSchema = z.object({
  fileName: z.string().trim().min(1).max(200).default('document.pdf'),
  data: z.string().min(1, 'PDF data is required').max(MAX_PDF_BASE64, 'PDF must be 10 MB or smaller'),
  password: z.string().max(100).optional().nullable(),
  accountId: z.string().min(1).optional().nullable(),
  // Remember the typed password on the statement's account
  savePassword: z.boolean().optional().default(false),
});

export const updateStatementSchema = z.object({
  accountId: z.string().min(1).nullable(),
});

export const bulkEventIdsSchema = z.object({
  ids: z.array(z.string().min(1)).min(1, 'Select at least one entry').max(200, 'Select at most 200 entries at a time'),
});

export const acceptSmsEventSchema = updateSmsEventSchema.extend({
  source: z.string().trim().min(1).max(100).optional(),
});
