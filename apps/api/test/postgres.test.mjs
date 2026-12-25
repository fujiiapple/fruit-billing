import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { BillingRepository } from '../src/repository.ts';
import { billInput } from '../src/validation.ts';

test('PostgreSQL concurrent bill numbering and retries', {skip:!process.env.TEST_DATABASE_URL}, async () => {
  const schema='billing_test_'+randomUUID().replaceAll('-','');
  const admin=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});
  let pool, created=false;
  try {
    await admin.query('CREATE SCHEMA '+schema); created=true;
    pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL,options:'-c search_path='+schema});
    for (const file of ['001_initial.sql','002_fruit_categories.sql','003_bill_category_snapshot.sql','004_common_fruits.sql','005_include_cherry.sql','006_generic_fruit_items.sql','007_inherit_fruit_units.sql','008_yearly_bill_numbers.sql','009_archive_bills.sql','010_rename_catalog_to_varieties.sql']) {
      await pool.query(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8'));
    }
    const repo=new BillingRepository(pool);
    const apple=(await repo.listFruits()).find(f=>f.name==='Apple');
    const input={customer:'Test customer',requestId:randomUUID(),items:[{fruitId:apple.id,quantity:'1.5',rate:'100.25',unit:'kg'}]};
    const retries=await Promise.all(Array.from({length:12},()=>repo.createBill(billInput(input))));
    assert.equal(new Set(retries.map(b=>b.id)).size,1);
    assert.equal(retries[0].total,'150.38');
    const others=await Promise.all(Array.from({length:12},()=>repo.createBill(billInput({...input,requestId:randomUUID()}))));
    assert.equal(new Set([...retries.slice(0,1),...others].map(b=>b.id)).size,13);
    assert.equal((await repo.listBills({q:'Test customer',limit:100,offset:0})).total,13);
  } finally {
    if(pool) await pool.end();
    try { if(created) await admin.query('DROP SCHEMA '+schema+' CASCADE'); }
    finally { await admin.end(); }
  }
});
