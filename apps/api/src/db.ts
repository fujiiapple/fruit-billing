import './env.ts';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.ts';

export type Database = {
  prisma: PrismaClient;
  disconnect: () => Promise<void>;
};

export function createPool(connectionString = process.env.DATABASE_URL): pg.Pool {
  if (!connectionString) throw new Error('Set DATABASE_URL in .env first.');
  return new pg.Pool({ connectionString });
}

export function createPrismaClient(pool: pg.Pool, schema?: string): PrismaClient {
  const adapter = new PrismaPg(pool, schema ? { schema } : undefined);
  return new PrismaClient({ adapter });
}

export function createDatabase(connectionString = process.env.DATABASE_URL): Database {
  const pool = createPool(connectionString);
  const prisma = createPrismaClient(pool);
  return {
    prisma,
    disconnect: async () => {
      await prisma.$disconnect();
      await pool.end();
    },
  };
}
