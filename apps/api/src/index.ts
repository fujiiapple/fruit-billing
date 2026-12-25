import { createPool } from './db.ts';
import { BillingRepository } from './repository.ts';
import { createApp } from './app.ts';

export default createApp(new BillingRepository(createPool()));
