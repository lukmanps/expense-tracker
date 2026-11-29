import { z } from 'zod';

export const createTransferSchema = z.object({
  fromAccountId: z.string().min(1, 'Source account is required'),
  toAccountId: z.string().min(1, 'Destination account is required'),
  amount: z.coerce.number().positive('Amount must be positive'),
  date: z.string().transform((s) => new Date(s)),
  notes: z.string().max(500).optional().nullable(),
}).refine((d) => d.fromAccountId !== d.toAccountId, {
  message: 'Source and destination accounts must be different',
  path: ['toAccountId'],
});

export const updateTransferSchema = z.object({
  fromAccountId: z.string().min(1).optional(),
  toAccountId: z.string().min(1).optional(),
  amount: z.coerce.number().positive('Amount must be positive').optional(),
  date: z.string().transform((s) => new Date(s)).optional(),
  notes: z.string().max(500).optional().nullable(),
});

export const transferQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  accountId: z.string().min(1).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  month: z.string().optional(),
  search: z.string().optional(),
});
