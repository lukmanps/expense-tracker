import 'dotenv/config';
import prisma from './prisma.js';

const PRESET_COLORS = ['#6366f1', '#22c55e', '#f59e0b', '#f43f5e', '#06b6d4', '#a855f7', '#ec4899', '#14b8a6'];

function inferAccountType(name = '') {
  const n = name.toLowerCase();
  if (n.includes('credit') || n.includes('card')) return 'card';
  if (n.includes('saving')) return 'savings';
  if (n.includes('upi') || n.includes('wallet') || n.includes('paytm') || n.includes('gpay')) return 'wallet';
  if (n.includes('bank') || n.includes('hdfc') || n.includes('federal') || n.includes('sbi') || n.includes('icici') || n.includes('axis') || n.includes('kotak')) {
    return 'bank';
  }
  return 'cash';
}

function getArg(prefix) {
  const match = process.argv.find((a) => a.startsWith(prefix));
  return match ? match.slice(prefix.length) : null;
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const ownerIdArg = getArg('--owner-id=');
  const ownerPhoneArg = getArg('--owner-phone=');

  const users = await prisma.user.findMany({
    orderBy: { createdAt: 'asc' },
    include: {
      accounts: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] },
      _count: {
        select: {
          incomes: true,
          expenses: true,
          transactions: true,
          transfers: true,
          categories: true,
        },
      },
    },
  });

  if (users.length === 0) {
    console.log('No users found in database.');
    return;
  }

  if (users.length === 1) {
    console.log(`Only 1 user exists (${users[0].name}). Nothing to consolidate.`);
    return;
  }

  let owner =
    (ownerIdArg && users.find((u) => u.id === ownerIdArg)) ||
    (ownerPhoneArg && users.find((u) => u.phone === ownerPhoneArg)) ||
    (process.env.ADMIN_USER_ID && users.find((u) => u.id === process.env.ADMIN_USER_ID)) ||
    users.find((u) => !u.phone.startsWith('0000')) ||
    users[0];

  const sourceUsers = users.filter((u) => u.id !== owner.id);

  console.log(`Owner user: ${owner.name} (${owner.phone}) [${owner.id}]`);
  console.log(`Converting ${sourceUsers.length} user(s) into accounts under ${owner.name}:`);
  for (const s of sourceUsers) {
    console.log(
      `  - ${s.name} (${s.phone}): ${s._count.incomes} incomes, ${s._count.expenses} expenses, ${s._count.transactions} bills, ${s._count.categories} custom categories`
    );
  }

  if (dryRun) {
    console.log('\nDry run complete. No database changes made.');
    return;
  }

  await prisma.$transaction(async (tx) => {
    // Rename owner's default "Main Account" to owner's name if untouched
    if (owner.accounts.length === 1 && owner.accounts[0].name === 'Main Account') {
      await tx.account.update({
        where: { id: owner.accounts[0].id },
        data: {
          name: owner.name,
          type: inferAccountType(owner.name),
          color: PRESET_COLORS[0],
        },
      });
    } else if (owner.accounts.length === 0) {
      await tx.account.create({
        data: {
          name: owner.name,
          type: inferAccountType(owner.name),
          initialBalance: 0,
          color: PRESET_COLORS[0],
          isDefault: true,
          userId: owner.id,
        },
      });
    }

    const ownerCustomCategories = await tx.category.findMany({
      where: { userId: owner.id, isDefault: false },
    });
    const categoryKeyMap = new Map(
      ownerCustomCategories.map((c) => [`${c.name.trim().toLowerCase()}::${c.type}`, c.id])
    );

    for (let i = 0; i < sourceUsers.length; i++) {
      const src = sourceUsers[i];
      const color = PRESET_COLORS[(i + 1) % PRESET_COLORS.length];

      // 1. Move or create accounts under owner
      let targetAccountId;
      if (src.accounts.length === 0) {
        const created = await tx.account.create({
          data: {
            name: src.name,
            type: inferAccountType(src.name),
            initialBalance: 0,
            color,
            isDefault: false,
            userId: owner.id,
          },
        });
        targetAccountId = created.id;
      } else {
        for (let j = 0; j < src.accounts.length; j++) {
          const acc = src.accounts[j];
          const nextName =
            src.accounts.length === 1 && acc.name === 'Main Account' ? src.name : acc.name;
          await tx.account.update({
            where: { id: acc.id },
            data: {
              userId: owner.id,
              isDefault: false,
              name: nextName,
              type: acc.name === 'Main Account' ? inferAccountType(nextName) : acc.type,
              color: acc.color === '#6366f1' ? color : acc.color,
            },
          });
          if (j === 0) targetAccountId = acc.id;
        }
      }

      // 2. Reassign incomes, expenses, transactions, transfers to owner (and targetAccountId if missing)
      await Promise.all([
        tx.income.updateMany({
          where: { userId: src.id },
          data: { userId: owner.id },
        }),
        tx.expense.updateMany({
          where: { userId: src.id },
          data: { userId: owner.id },
        }),
        tx.transaction.updateMany({
          where: { userId: src.id, accountId: null },
          data: { accountId: targetAccountId },
        }),
        tx.transfer.updateMany({
          where: { userId: src.id },
          data: { userId: owner.id },
        }),
      ]);

      await tx.transaction.updateMany({
        where: { userId: src.id },
        data: { userId: owner.id },
      });

      // 3. Reassign / deduplicate custom categories
      const srcCategories = await tx.category.findMany({
        where: { userId: src.id, isDefault: false },
      });
      for (const cat of srcCategories) {
        const key = `${cat.name.trim().toLowerCase()}::${cat.type}`;
        const existingId = categoryKeyMap.get(key);
        if (existingId) {
          await tx.expense.updateMany({
            where: { categoryId: cat.id },
            data: { categoryId: existingId },
          });
          await tx.transaction.updateMany({
            where: { categoryId: cat.id },
            data: { categoryId: existingId },
          });
          await tx.category.delete({ where: { id: cat.id } });
        } else {
          await tx.category.update({
            where: { id: cat.id },
            data: { userId: owner.id },
          });
          categoryKeyMap.set(key, cat.id);
        }
      }

      // 4. Delete the merged source user (all child records have been moved)
      await tx.user.delete({ where: { id: src.id } });
    }
  }, { maxWait: 10000, timeout: 60000 });

  const finalAccounts = await prisma.account.findMany({
    where: { userId: owner.id },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
  });
  console.log(`\n✅ Consolidated successfully under ${owner.name}. Accounts (${finalAccounts.length}):`);
  for (const a of finalAccounts) {
    console.log(`   - ${a.name} [${a.type}]${a.isDefault ? ' (default)' : ''}`);
  }
}

main()
  .catch((err) => {
    console.error('❌ Consolidation failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
