import { createPool } from './db.ts';
import { BillingRepository } from './repository.ts';
import { createApp } from './app.ts';

const pool=createPool();
const port=Number(process.env.API_PORT || 4000);
const app=createApp(new BillingRepository(pool)).listen({port,hostname:'127.0.0.1',maxRequestBodySize:2*1024*1024});
console.log('Billing API listening on '+port);
for (const signal of ['SIGINT','SIGTERM'] as const) process.on(signal,async ()=>{
  await app.stop(); await pool.end(); process.exit(0);
});
