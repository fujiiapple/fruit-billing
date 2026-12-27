import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { createPrismaClient } from '../src/db.ts';
import { BillingRepository } from '../src/repository.ts';
import { billInput } from '../src/validation.ts';
import { seedDatabase } from '../prisma/seed.ts';

test('PostgreSQL concurrent bill numbering and retries', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const schema = 'billing_test_' + randomUUID().replaceAll('-', '');
  const admin = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
  let pool, prisma, created = false;
  try {
    await admin.query('CREATE SCHEMA ' + schema);
    created = true;
    pool = new pg.Pool({
      connectionString: process.env.TEST_DATABASE_URL,
      options: '-c search_path=' + schema,
    });
    await pool.query(await readFile(new URL('../prisma/migrations/0001_init/migration.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../prisma/migrations/0002_customers_versioning_payments/migration.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../prisma/migrations/0003_auth_users_sessions/migration.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../prisma/migrations/0004_user_roles/migration.sql', import.meta.url), 'utf8'));
    prisma = createPrismaClient(pool, schema);
    await seedDatabase(prisma);
    const repo = new BillingRepository(prisma);
    const apple = (await repo.listFruits()).find(f => f.name === 'Apple');
    const input = {
      customer: 'Test customer',
      requestId: randomUUID(),
      items: [{ fruitId: apple.id, quantity: '1.5', rate: '100.25', unit: 'kg' }],
    };
    const retries = await Promise.all(Array.from({ length: 12 }, () => repo.createBill(billInput(input))));
    assert.equal(new Set(retries.map(b => b.id)).size, 1);
    assert.equal(retries[0].total, '150.38');
    const others = await Promise.all(
      Array.from({ length: 12 }, () => repo.createBill(billInput({ ...input, requestId: randomUUID() }))),
    );
    assert.equal(new Set([...retries.slice(0, 1), ...others].map(b => b.id)).size, 13);
    assert.equal((await repo.listBills({ q: 'Test customer', limit: 100, offset: 0 })).total, 13);
  } finally {
    if (prisma) await prisma.$disconnect();
    if (pool) await pool.end();
    try {
      if (created) await admin.query('DROP SCHEMA ' + schema + ' CASCADE');
    } finally {
      await admin.end();
    }
  }
});
