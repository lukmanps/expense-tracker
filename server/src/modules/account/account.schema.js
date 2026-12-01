import { z } from 'zod';

export const ACCOUNT_TYPES = ['cash', 'bank', 'card', 'wallet', 'savings'];

export const createAccountSchema = z.object({
  name: z.string().trim().min(1, 'Account name is required').max(60),
  type: z.enum(ACCOUNT_TYPES).optional().default('cash'),
  last4: z.string().trim().regex(/^\d{4}$/, 'last4 must be 4 digits').optional().nullable(),
  initialBalance: z.coerce.number().finite().optional().default(0),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Invalid color hex').optional().default('#6366f1'),
  isDefault: z.boolean().optional().default(false),
  // Write-only: a string saves/replaces the statement PDF password, null removes it
  statementPassword: z.string().min(1).max(100).optional().nullable(),
});

export const updateAccountSchema = createAccountSchema.partial();
