import './env.ts';
import pg from 'pg';
export function createPool(connectionString=process.env.DATABASE_URL):pg.Pool {
  if (!connectionString) throw new Error('Set DATABASE_URL in .env first.');
  return new pg.Pool({connectionString});
}
