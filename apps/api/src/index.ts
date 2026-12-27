import { createDatabase } from './db.ts';
import { BillingRepository } from './repository.ts';
import { createApp } from './app.ts';

const { prisma } = createDatabase();

export default createApp(new BillingRepository(prisma));
