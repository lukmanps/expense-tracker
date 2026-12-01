import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { buildApp } from '../src/app.js';

function createInMemoryPrisma() {
  const store = {
    users: [],
    accounts: [],
    categories: [
      { id: 'other-default', name: 'Other', icon: 'more-horizontal', color: '#78716C', type: 'expense', isDefault: true, userId: null },
      { id: 'food-default', name: 'Food', icon: 'utensils', color: '#C8E972', type: 'expense', isDefault: true, userId: null },
      { id: 'salary-default', name: 'Salary', icon: 'banknote', color: '#22C55E', type: 'income', isDefault: true, userId: null },
      { id: 'other-income-default', name: 'Other Income', icon: 'plus-circle', color: '#78716C', type: 'income', isDefault: true, userId: null },
    ],
    deviceTokens: [],
    smsEvents: [],
    merchantCategoryRules: [],
    expenses: [],
    incomes: [],
  };

  function matchWhere(row, where = {}) {
    return Object.entries(where).every(([k, v]) => {
      if (v === undefined) return true;
      if (k === 'OR' && Array.isArray(v)) {
        return v.some((sub) => matchWhere(row, sub));
      }
      if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
        if ('not' in v) return row[k] !== v.not;
        if ('in' in v) return v.in.includes(row[k]);
        if ('equals' in v) {
          return v.mode === 'insensitive'
            ? String(row[k] ?? '').toLowerCase() === String(v.equals).toLowerCase()
            : row[k] === v.equals;
        }
        if ('contains' in v) {
          const hay = String(row[k] || '').toLowerCase();
          return hay.includes(String(v.contains).toLowerCase());
        }
      }
      return row[k] === v;
    });
  }

  function hydrateSmsEvent(e) {
    return {
      ...e,
      expense: store.expenses.find((ex) => ex.smsEventId === e.id) || null,
      income: store.incomes.find((inc) => inc.smsEventId === e.id) || null,
    };
  }

  const client = {
    _store: store,
    user: {
      async findUnique({ where }) {
        return store.users.find((u) => matchWhere(u, where)) || null;
      },
    },
    account: {
      async findFirst({ where, orderBy }) {
        let list = store.accounts.filter((a) => matchWhere(a, where));
        if (orderBy) {
          list = [...list].sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
        }
        return list[0] || null;
      },
      async create({ data }) {
        const row = { id: crypto.randomUUID(), createdAt: new Date(), updatedAt: new Date(), ...data };
        store.accounts.push(row);
        return row;
      },
    },
    category: {
      async findFirst({ where }) {
        return store.categories.find((c) => matchWhere(c, where)) || null;
      },
      async findUnique({ where }) {
        return store.categories.find((c) => c.id === where.id) || null;
      },
      async create({ data }) {
        const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
        store.categories.push(row);
        return row;
      },
    },
    deviceToken: {
      async create({ data }) {
        const row = {
          id: crypto.randomUUID(),
          revokedAt: null,
          lastUsedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        store.deviceTokens.push(row);
        return { ...row };
      },
      async findMany({ where }) {
        return store.deviceTokens.filter((d) => matchWhere(d, where)).map((d) => ({ ...d }));
      },
      async findFirst({ where }) {
        return store.deviceTokens.find((d) => matchWhere(d, where)) || null;
      },
      async findUnique({ where }) {
        return store.deviceTokens.find((d) => matchWhere(d, where)) || null;
      },
      async update({ where, data }) {
        const idx = store.deviceTokens.findIndex((d) => d.id === where.id);
        if (idx === -1) throw new Error('Not found');
        store.deviceTokens[idx] = { ...store.deviceTokens[idx], ...data, updatedAt: new Date() };
        return { ...store.deviceTokens[idx] };
      },
    },
    smsEvent: {
      async findUnique({ where }) {
        if (where.userId_dedupeKey) {
          const found = store.smsEvents.find(
            (e) =>
              e.userId === where.userId_dedupeKey.userId &&
              e.dedupeKey === where.userId_dedupeKey.dedupeKey
          );
          return found ? hydrateSmsEvent(found) : null;
        }
        const found = store.smsEvents.find((e) => matchWhere(e, where));
        return found ? hydrateSmsEvent(found) : null;
      },
      async findFirst({ where }) {
        const found = store.smsEvents.find((e) => matchWhere(e, where));
        return found ? hydrateSmsEvent(found) : null;
      },
      async findMany({ where, skip = 0, take = 20 }) {
        const rows = store.smsEvents.filter((e) => matchWhere(e, where)).map(hydrateSmsEvent);
        return rows.slice(skip, skip + take);
      },
      async count({ where }) {
        return store.smsEvents.filter((e) => matchWhere(e, where)).length;
      },
      async create({ data }) {
        const conflict = store.smsEvents.find(
          (e) => e.userId === data.userId && e.dedupeKey === data.dedupeKey
        );
        if (conflict) {
          const err = new Error('Unique constraint failed');
          err.code = 'P2002';
          throw err;
        }
        const row = { id: crypto.randomUUID(), createdAt: new Date(), updatedAt: new Date(), ...data };
        store.smsEvents.push(row);
        return hydrateSmsEvent(row);
      },
      async update({ where, data }) {
        const idx = store.smsEvents.findIndex((e) => e.id === where.id);
        if (idx === -1) throw new Error('Not found');
        store.smsEvents[idx] = { ...store.smsEvents[idx], ...data, updatedAt: new Date() };
        return hydrateSmsEvent(store.smsEvents[idx]);
      },
      async delete({ where }) {
        const idx = store.smsEvents.findIndex((e) => e.id === where.id);
        if (idx === -1) throw new Error('Not found');
        const [removed] = store.smsEvents.splice(idx, 1);
        return removed;
      },
      async deleteMany({ where }) {
        const before = store.smsEvents.length;
        store.smsEvents = store.smsEvents.filter((e) => !(e.userId === where.userId && where.id.in.includes(e.id)));
        return { count: before - store.smsEvents.length };
      },
      async updateMany({ where, data }) {
        // Supports the categoriser's filter: status `in`, and categorySource null OR not 'user'
        const rows = store.smsEvents.filter((e) => {
          const { processingStatus, OR, ...rest } = where;
          if (processingStatus?.in && !processingStatus.in.includes(e.processingStatus)) return false;
          if (OR && !(e.categorySource == null || e.categorySource !== 'user')) return false;
          return matchWhere(e, rest);
        });
        rows.forEach((e) => Object.assign(e, data));
        return { count: rows.length };
      },
    },
    merchantCategoryRule: {
      async findUnique({ where }) {
        const { userId, merchantKey } = where.userId_merchantKey;
        return store.merchantCategoryRules.find((r) => r.userId === userId && r.merchantKey === merchantKey) || null;
      },
      async upsert({ where, create, update }) {
        const { userId, merchantKey } = where.userId_merchantKey;
        const existing = store.merchantCategoryRules.find((r) => r.userId === userId && r.merchantKey === merchantKey);
        if (existing) {
          if (update.categoryId) existing.categoryId = update.categoryId;
          return existing;
        }
        const row = { id: crypto.randomUUID(), hits: 1, ...create };
        store.merchantCategoryRules.push(row);
        return row;
      },
    },
    expense: {
      async create({ data }) {
        const row = { id: crypto.randomUUID(), createdAt: new Date(), updatedAt: new Date(), ...data };
        store.expenses.push(row);
        return row;
      },
    },
    income: {
      async create({ data }) {
        const row = { id: crypto.randomUUID(), createdAt: new Date(), updatedAt: new Date(), ...data };
        store.incomes.push(row);
        return row;
      },
    },
    async $transaction(cb) {
      return cb(client);
    },
  };

  return client;
}

function enableDedupe(t) {
  process.env.SMS_DEDUPE_ENABLED = 'true';
  t.after(() => delete process.env.SMS_DEDUPE_ENABLED);
}

async function setupAppAndUsers() {
  const prismaMock = createInMemoryPrisma();
  const app = await buildApp({ prismaClient: prismaMock, logger: false });

  const userA = { id: 'user-a', phone: '9000000001', name: 'User A' };
  const userB = { id: 'user-b', phone: '9000000002', name: 'User B' };
  prismaMock._store.users.push(userA, userB);
  prismaMock._store.accounts.push(
    { id: 'acc-a-fed', userId: userA.id, name: 'A Federal', type: 'bank', last4: '3454', isDefault: true },
    { id: 'acc-b-fed', userId: userB.id, name: 'B Federal', type: 'bank', last4: '3454', isDefault: true }
  );

  const jwtA = app.jwt.sign({ id: userA.id, phone: userA.phone });
  const jwtB = app.jwt.sign({ id: userB.id, phone: userB.phone });

  const devARes = await app.inject({
    method: 'POST',
    url: '/api/sms/devices',
    headers: { authorization: `Bearer ${jwtA}` },
    payload: { name: 'User A iPhone', deviceId: 'iphone-a' },
  });
  const devBRes = await app.inject({
    method: 'POST',
    url: '/api/sms/devices',
    headers: { authorization: `Bearer ${jwtB}` },
    payload: { name: 'User B iPhone', deviceId: 'iphone-b' },
  });

  const tokenA = devARes.json().data.token;
  const deviceAId = devARes.json().data.device.id;
  const tokenB = devBRes.json().data.token;

  return { app, prismaMock, userA, userB, jwtA, jwtB, tokenA, deviceAId, tokenB };
}

test('Integration: SMS ingestion stages entry without creating Expense until user accepts (and prevents duplicates)', async (t) => {
  enableDedupe(t);
  const { app, prismaMock, userA, jwtA, tokenA } = await setupAppAndUsers();

  const payload = {
    message:
      'Debited Rs 100.00 from a/c X3454 on 22Nov26 21:03 via UPI to ALTHAF M J. Ref 632621380935.Bal Rs 88057.28. Not you?Call 18004251199 -Federal Bank',
    sender: 'Federal Bank',
    receivedAt: '2026-11-29T15:30:00+05:30',
    source: 'iphone_shortcut',
    deviceId: 'device_123',
    userId: 'user-b',
  };

  const res1 = await app.inject({
    method: 'POST',
    url: '/api/sms/ingest',
    headers: { authorization: `Bearer ${tokenA}` },
    payload,
  });

  assert.equal(res1.statusCode, 201);
  const body1 = res1.json();
  assert.equal(body1.success, true);
  assert.equal(body1.data.status, 'parsed');
  assert.equal(body1.data.amount, 100);
  assert.equal(body1.data.reference, '632621380935');
  assert.ok(body1.data.eventId);

  // Must NOT auto-create Expense before user acceptance
  assert.equal(prismaMock._store.smsEvents.length, 1);
  assert.equal(prismaMock._store.expenses.length, 0);

  // Duplicate submission returns duplicate and does not add another SmsEvent
  const res2 = await app.inject({
    method: 'POST',
    url: '/api/sms/ingest',
    headers: { authorization: `Bearer ${tokenA}` },
    payload,
  });

  assert.equal(res2.statusCode, 200);
  assert.deepEqual(res2.json(), {
    success: true,
    message: 'Duplicate transaction detected',
    data: { status: 'duplicate' },
  });
  assert.equal(prismaMock._store.smsEvents.length, 1);
  assert.equal(prismaMock._store.expenses.length, 0);

  // User lists, edits, and accepts the staged automated entry
  const listRes = await app.inject({
    method: 'GET',
    url: '/api/sms/events?status=pending',
    headers: { authorization: `Bearer ${jwtA}` },
  });
  assert.equal(listRes.statusCode, 200);
  assert.equal(listRes.json().data.items.length, 1);
  const eventId = listRes.json().data.items[0].id;

  const editRes = await app.inject({
    method: 'PATCH',
    url: `/api/sms/events/${eventId}`,
    headers: { authorization: `Bearer ${jwtA}` },
    payload: { amount: 120, categoryId: 'food-default', notes: 'Lunch with Althaf' },
  });
  assert.equal(editRes.statusCode, 200);
  assert.equal(editRes.json().data.event.amount, 120);

  const acceptRes = await app.inject({
    method: 'POST',
    url: `/api/sms/events/${eventId}/accept`,
    headers: { authorization: `Bearer ${jwtA}` },
    payload: {},
  });
  assert.equal(acceptRes.statusCode, 201);
  assert.equal(prismaMock._store.expenses.length, 1);
  assert.equal(prismaMock._store.expenses[0].userId, userA.id);
  assert.equal(prismaMock._store.expenses[0].accountId, 'acc-a-fed');
  assert.equal(prismaMock._store.expenses[0].categoryId, 'food-default');
  assert.equal(prismaMock._store.expenses[0].amount, 120);
  assert.equal(prismaMock._store.expenses[0].notes, 'Lunch with Althaf');
  assert.equal(prismaMock._store.smsEvents[0].processingStatus, 'accepted');

  // Cannot accept the same entry twice
  const secondAccept = await app.inject({
    method: 'POST',
    url: `/api/sms/events/${eventId}/accept`,
    headers: { authorization: `Bearer ${jwtA}` },
    payload: {},
  });
  assert.equal(secondAccept.statusCode, 409);

  await app.close();
});

test('Integration: Accepting credit creates Income; refund/reversal/transfer require debit/credit change; deleting removes entry', async () => {
  const { app, prismaMock, jwtA, tokenA } = await setupAppAndUsers();

  const creditIngest = await app.inject({
    method: 'POST',
    url: '/api/sms/ingest',
    headers: { authorization: `Bearer ${tokenA}` },
    payload: {
      message: 'Credited Rs 5000.00 to a/c X3454 on 23Nov26 10:00 via NEFT from ACME. Ref CR1001. Bal Rs 93057.28 -Federal Bank',
    },
  });
  assert.equal(creditIngest.statusCode, 201);
  assert.equal(prismaMock._store.incomes.length, 0);

  const creditEventId = creditIngest.json().data.eventId;
  const creditAccept = await app.inject({
    method: 'POST',
    url: `/api/sms/events/${creditEventId}/accept`,
    headers: { authorization: `Bearer ${jwtA}` },
    payload: { categoryId: 'salary-default' },
  });
  assert.equal(creditAccept.statusCode, 201);
  assert.equal(prismaMock._store.incomes.length, 1);
  assert.equal(prismaMock._store.incomes[0].amount, 5000);
  assert.equal(prismaMock._store.incomes[0].source, 'Salary');

  // Refund cannot be accepted into Income/Expense without changing type
  const refundIngest = await app.inject({
    method: 'POST',
    url: '/api/sms/ingest',
    headers: { authorization: `Bearer ${tokenA}` },
    payload: {
      message: 'Refund of Rs 200.00 credited to a/c X3454 on 24Nov26 12:00 via UPI. Ref RF2001. Bal Rs 93257.28 -Federal Bank',
    },
  });
  const refundEventId = refundIngest.json().data.eventId;
  const refundAccept = await app.inject({
    method: 'POST',
    url: `/api/sms/events/${refundEventId}/accept`,
    headers: { authorization: `Bearer ${jwtA}` },
    payload: {},
  });
  assert.equal(refundAccept.statusCode, 400);
  assert.equal(prismaMock._store.incomes.length, 1);

  // User can delete an unwanted automated entry
  const delRes = await app.inject({
    method: 'DELETE',
    url: `/api/sms/events/${refundEventId}`,
    headers: { authorization: `Bearer ${jwtA}` },
  });
  assert.equal(delRes.statusCode, 204);
  assert.equal(prismaMock._store.smsEvents.some((e) => e.id === refundEventId), false);

  await app.close();
});

test('Integration: Invalid auth, token revocation, regeneration, and validation errors', async () => {
  const { app, jwtA, jwtB, tokenA, deviceAId } = await setupAppAndUsers();

  const noAuth = await app.inject({
    method: 'POST',
    url: '/api/sms/ingest',
    payload: { message: 'hello' },
  });
  assert.equal(noAuth.statusCode, 401);

  const badAuth = await app.inject({
    method: 'POST',
    url: '/api/sms/ingest',
    headers: { authorization: 'Bearer xps_sms_invalidtoken' },
    payload: { message: 'hello' },
  });
  assert.equal(badAuth.statusCode, 401);

  const emptyBody = await app.inject({
    method: 'POST',
    url: '/api/sms/ingest',
    headers: { authorization: `Bearer ${tokenA}` },
    payload: { message: '   ' },
  });
  assert.equal(emptyBody.statusCode, 400);

  const unknownRes = await app.inject({
    method: 'POST',
    url: '/api/sms/ingest',
    headers: { authorization: `Bearer ${tokenA}` },
    payload: { message: 'Your OTP is 123456' },
  });
  assert.equal(unknownRes.statusCode, 202);
  assert.equal(unknownRes.json().data.status, 'pending_review');

  const crossRevoke = await app.inject({
    method: 'DELETE',
    url: `/api/sms/devices/${deviceAId}`,
    headers: { authorization: `Bearer ${jwtB}` },
  });
  assert.equal(crossRevoke.statusCode, 404);

  const regenRes = await app.inject({
    method: 'POST',
    url: `/api/sms/devices/${deviceAId}/regenerate`,
    headers: { authorization: `Bearer ${jwtA}` },
  });
  assert.equal(regenRes.statusCode, 200);
  const newTokenA = regenRes.json().data.token;

  const oldTokenUse = await app.inject({
    method: 'POST',
    url: '/api/sms/ingest',
    headers: { authorization: `Bearer ${tokenA}` },
    payload: { message: 'Your OTP is 654321' },
  });
  assert.equal(oldTokenUse.statusCode, 401);

  const revokeRes = await app.inject({
    method: 'DELETE',
    url: `/api/sms/devices/${deviceAId}`,
    headers: { authorization: `Bearer ${jwtA}` },
  });
  assert.equal(revokeRes.statusCode, 200);

  const revokedUse = await app.inject({
    method: 'POST',
    url: '/api/sms/ingest',
    headers: { authorization: `Bearer ${newTokenA}` },
    payload: { message: 'Your OTP is 654321' },
  });
  assert.equal(revokedUse.statusCode, 401);

  await app.close();
});

test('Integration: Multi-user isolation allows identical bank reference across distinct users', async () => {
  const { app, prismaMock, userA, userB, jwtA, jwtB, tokenA, tokenB } = await setupAppAndUsers();

  const sms =
    'Debited Rs 500.00 from a/c X3454 on 22Nov26 21:03 via UPI to MERCHANT. Ref SAME12345. Bal Rs 5000.00 -Federal Bank';

  const resA = await app.inject({
    method: 'POST',
    url: '/api/sms/ingest',
    headers: { authorization: `Bearer ${tokenA}` },
    payload: { message: sms },
  });
  const resB = await app.inject({
    method: 'POST',
    url: '/api/sms/ingest',
    headers: { authorization: `Bearer ${tokenB}` },
    payload: { message: sms },
  });

  assert.equal(resA.statusCode, 201);
  assert.equal(resB.statusCode, 201);

  await app.inject({
    method: 'POST',
    url: `/api/sms/events/${resA.json().data.eventId}/accept`,
    headers: { authorization: `Bearer ${jwtA}` },
    payload: {},
  });
  await app.inject({
    method: 'POST',
    url: `/api/sms/events/${resB.json().data.eventId}/accept`,
    headers: { authorization: `Bearer ${jwtB}` },
    payload: {},
  });

  assert.equal(prismaMock._store.expenses.length, 2);
  assert.equal(prismaMock._store.expenses[0].userId, userA.id);
  assert.equal(prismaMock._store.expenses[0].accountId, 'acc-a-fed');
  assert.equal(prismaMock._store.expenses[1].userId, userB.id);
  assert.equal(prismaMock._store.expenses[1].accountId, 'acc-b-fed');

  await app.close();
});

test('Integration: Apple Shortcut body (message, sender, receivedAt as iOS date text) is accepted', async () => {
  const { app, prismaMock, tokenA } = await setupAppAndUsers();

  const res = await app.inject({
    method: 'POST',
    url: '/api/sms/ingest',
    headers: { authorization: `Bearer ${tokenA}` },
    payload: {
      message:
        'Debited Rs 250.00 from a/c X3454 on 30Nov26 11:12 via UPI to CAFE. Ref 700000000001.Bal Rs 1000.00. -Federal Bank',
      sender: 'JD-FEDBNK',
      receivedAt: '30 Nov 2026 at 11:12 AM',
    },
  });

  assert.equal(res.statusCode, 201);
  assert.equal(res.json().data.status, 'parsed');
  const event = prismaMock._store.smsEvents.at(-1);
  assert.equal(event.sender, 'JD-FEDBNK');
  assert.equal(event.source, 'iphone_shortcut');
  assert.equal(new Date(event.receivedAt).toISOString(), '2026-11-30T05:42:00.000Z');

  // An unparseable receivedAt must not reject the SMS
  const res2 = await app.inject({
    method: 'POST',
    url: '/api/sms/ingest',
    headers: { authorization: `Bearer ${tokenA}` },
    payload: {
      message:
        'Debited Rs 99.00 from a/c X3454 on 30Nov26 11:15 via UPI to SHOP. Ref 700000000002.Bal Rs 901.00. -Federal Bank',
      sender: 'JD-FEDBNK',
      receivedAt: 'sometime today',
    },
  });
  assert.equal(res2.statusCode, 201);
});

test('Integration: Duplicate detection uses only the Ref number', async (t) => {
  enableDedupe(t);
  const { app, prismaMock, tokenA } = await setupAppAndUsers();
  const ingest = (message) =>
    app.inject({
      method: 'POST',
      url: '/api/sms/ingest',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: { message },
    });

  const first = await ingest(
    'Debited Rs 100.00 from a/c X3454 on 30Nov26 11:12 via UPI to CAFE. Ref 800000000001.Bal Rs 1000.00. -Federal Bank'
  );
  assert.equal(first.statusCode, 201);

  // Same Ref with a different account, amount and wording is still a duplicate
  const sameRef = await ingest(
    'Debited Rs 999.00 from a/c X9999 on 01Dec26 09:00 via IMPS to SHOP. Ref 800000000001.Bal Rs 5.00. -Federal Bank'
  );
  assert.equal(sameRef.statusCode, 200);
  assert.equal(sameRef.json().data.status, 'duplicate');

  // Identical details with a different Ref is a new transaction
  const newRef = await ingest(
    'Debited Rs 100.00 from a/c X3454 on 30Nov26 11:12 via UPI to CAFE. Ref 800000000002.Bal Rs 1000.00. -Federal Bank'
  );
  assert.equal(newRef.statusCode, 201);
  assert.equal(prismaMock._store.smsEvents.length, 2);
});

test('Integration: Duplicate detection is off by default, so a repeated Ref creates a new entry', async () => {
  const { app, prismaMock, tokenA } = await setupAppAndUsers();
  const payload = {
    message:
      'Debited Rs 100.00 from a/c X3454 on 30Nov26 11:12 via UPI to CAFE. Ref 900000000001.Bal Rs 1000.00. -Federal Bank',
  };

  for (let i = 0; i < 2; i += 1) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/sms/ingest',
      headers: { authorization: `Bearer ${tokenA}` },
      payload,
    });
    assert.equal(res.statusCode, 201);
    assert.equal(res.json().data.status, 'parsed');
  }

  assert.equal(prismaMock._store.smsEvents.length, 2);
});

test('Integration: accepting an expense teaches its category to pending and future entries from that merchant', async () => {
  const { app, prismaMock, jwtA, tokenA } = await setupAppAndUsers();
  const ingest = (ref) => app.inject({
    method: 'POST',
    url: '/api/sms/ingest',
    headers: { authorization: `Bearer ${tokenA}` },
    payload: {
      message: `Debited Rs 100.00 from a/c X3454 on 22Nov26 21:03 via UPI to ALTHAF M J. Ref ${ref}.Bal Rs 88057.28. Not you?Call 18004251199 -Federal Bank`,
      sender: 'Federal Bank',
    },
  });

  await ingest('632621380001');
  await ingest('632621380002');
  const [first, second] = prismaMock._store.smsEvents;
  assert.equal(first.merchantKey, 'althaf');
  assert.equal(first.categoryId, null); // unknown merchant, no keyword match

  const accept = await app.inject({
    method: 'POST',
    url: `/api/sms/events/${first.id}/accept`,
    headers: { authorization: `Bearer ${jwtA}` },
    payload: { categoryId: 'food-default' },
  });
  assert.equal(accept.statusCode, 201);
  assert.equal(accept.json().data.recategorised, 1);
  assert.equal(second.categoryId, 'food-default');
  assert.equal(second.categorySource, 'learned');

  await ingest('632621380003');
  const third = prismaMock._store.smsEvents[2];
  assert.equal(third.categoryId, 'food-default');
  assert.equal(third.categorySource, 'learned');

  // A category picked by hand is not overwritten by later learning
  await app.inject({
    method: 'PATCH',
    url: `/api/sms/events/${third.id}`,
    headers: { authorization: `Bearer ${jwtA}` },
    payload: { categoryId: 'other-default' },
  });
  const edited = prismaMock._store.smsEvents.find((e) => e.id === third.id);
  assert.equal(edited.categoryId, 'other-default');
  assert.equal(edited.categorySource, 'user');
});

test('Integration: an HDFC debit to one of the user\'s own accounts is held as a transfer', async () => {
  const { app, prismaMock, tokenA } = await setupAppAndUsers();
  const res = await app.inject({
    method: 'POST',
    url: '/api/sms/ingest',
    headers: { authorization: `Bearer ${tokenA}` },
    payload: {
      message: 'HDFC Bank:Rs. 15000.00 debited from a/c *6762 on 02/11/26 to a/c **3454 (UPI Ref No. 630689681289). Not you? Call on 18002586161 to report',
      sender: 'HDFC Bank',
    },
  });
  assert.equal(res.statusCode, 202); // held for review rather than ready
  const event = prismaMock._store.smsEvents[0];
  assert.equal(event.amount, 15000);
  assert.equal(event.transactionType, 'transfer');
  assert.equal(event.processingStatus, 'pending_review');
  assert.match(event.parsingError, /own account A Federal \(••3454\)/);
});

test('Integration: bulk accept reports entries that cannot be accepted, and bulk delete only touches the user\'s own entries', async () => {
  const { app, prismaMock, jwtA, tokenA } = await setupAppAndUsers();
  const ingest = (message) => app.inject({
    method: 'POST',
    url: '/api/sms/ingest',
    headers: { authorization: `Bearer ${tokenA}` },
    payload: { message, sender: 'Federal Bank' },
  });
  await ingest('Debited Rs 100.00 from a/c X3454 on 22Nov26 21:03 via UPI to ALTHAF M J. Ref 632621380101.Bal Rs 88057.28. Not you?Call 18004251199 -Federal Bank');
  await ingest('Rs 7900 credited to your A/c XX3454 via IMPS on 13NOV2026 10:19:55 IMPS Ref no 631711950362 Bal:Rs 90658.7 -Federal Bank');
  await ingest('Your a/c X3454 has a pending update -Federal Bank'); // no amount → cannot be accepted
  const ids = prismaMock._store.smsEvents.map((e) => e.id);

  const accept = await app.inject({
    method: 'POST',
    url: '/api/sms/events/bulk-accept',
    headers: { authorization: `Bearer ${jwtA}` },
    payload: { ids },
  });
  assert.equal(accept.statusCode, 200);
  const result = accept.json().data;
  assert.equal(result.accepted, 2);
  assert.equal(result.failed.length, 1);
  assert.equal(result.failed[0].id, ids[2]);
  assert.match(result.failed[0].reason, /amount|debit \(expense\) or credit/i);
  assert.equal(prismaMock._store.expenses.length, 1);
  assert.equal(prismaMock._store.incomes.length, 1);

  // Another user's entry id in the list is ignored
  prismaMock._store.smsEvents.push({ id: 'other-user-event', userId: 'user-b', dedupeKey: 'x', processingStatus: 'parsed' });
  const del = await app.inject({
    method: 'POST',
    url: '/api/sms/events/bulk-delete',
    headers: { authorization: `Bearer ${jwtA}` },
    payload: { ids: [...ids, 'other-user-event'] },
  });
  assert.equal(del.json().data.deleted, 3);
  assert.deepEqual(prismaMock._store.smsEvents.map((e) => e.id), ['other-user-event']);
  assert.equal(prismaMock._store.expenses.length, 1); // accepted transactions are kept

  const empty = await app.inject({
    method: 'POST',
    url: '/api/sms/events/bulk-delete',
    headers: { authorization: `Bearer ${jwtA}` },
    payload: { ids: [] },
  });
  assert.equal(empty.statusCode, 400);
});
