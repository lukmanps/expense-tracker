import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  // Secrets are never returned unless a query selects them explicitly
  omit: {
    account: { statementPasswordEncrypted: true },
  },
});

export default prisma;
