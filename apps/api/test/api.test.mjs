import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PGlite } from '@electric-sql/pglite';
import { PrismaClient } from '../src/generated/prisma/client.ts';
import { seedDatabase } from '../prisma/seed.ts';
import { createApp } from '../src/app.ts';
import { AuthService, hashPassword, hashSessionToken } from '../src/auth.ts';
import { BillingRepository } from '../src/repository.ts';
import { inject } from './inject.mjs';
import { invoicePdf } from '../src/pdf.ts';
import { billInput } from '../src/validation.ts';
import { randomUUID } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';

// Adapt single-connection PGlite to the pg.Pool interface expected by @prisma/adapter-pg.
function createPglitePool(db) {
  let lock = Promise.resolve();
  const acquire = async () => {
    let release;
    const prev = lock;
    lock = new Promise(resolve => { release = resolve; });
    await prev;
    return () => release();
  };
  const runQuery = async queryArg => {
    if (typeof queryArg === 'string') {
      const r = await db.query(queryArg);
      return { fields: r.fields, rows: r.rows, rowCount: r.affectedRows ?? r.rows.length };
    }
    const { text, values = [], rowMode, types } = queryArg;
    const parsers = types
      ? Object.fromEntries(
          [16, 20, 21, 23, 25, 114, 700, 701, 1000, 1005, 1007, 1009, 1015, 1016, 1021, 1022, 1082, 1114, 1184, 1231, 1700, 2950, 2951, 3802, 3807].map(
            oid => [oid, types.getTypeParser(oid, 'text')],
          ),
        )
      : undefined;
    const r = await db.query(text, values, { rowMode, parsers });
    return { fields: r.fields, rows: r.rows, rowCount: r.affectedRows ?? r.rows.length };
  };
  return Object.assign(Object.create(pg.Pool.prototype), {
    options: {},
    async query(queryArg) {
      const release = await acquire();
      try { return await runQuery(queryArg); } finally { release(); }
    },
    async connect() {
      const release = await acquire();
      return {
        query: runQuery,
        on() {},
        removeListener() {},
        release() { release(); },
      };
    },
    on() {},
    removeListener() {},
    async end() {},
  });
}

test('billing API with PostgreSQL-compatible SQL', async t => {
  const db = new PGlite();
  await db.exec(await readFile(new URL('../prisma/migrations/0001_init/migration.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../prisma/migrations/0002_customers_versioning_payments/migration.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../prisma/migrations/0003_auth_users_sessions/migration.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../prisma/migrations/0004_user_roles/migration.sql',import.meta.url),'utf8'));
  const pool = createPglitePool(db);
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  await seedDatabase(prisma);
  // Seed idempotency check: re-running seed should not duplicate varieties or fruits.
  await seedDatabase(prisma);
  const ownerPassword = 'TestOwnerPassword!1';
  const ownerUser = await prisma.user.create({
    data: { email: 'owner@example.com', name: 'Owner', role: 'admin', passwordHash: await hashPassword(ownerPassword), active: true },
  });
  const staffPassword = 'TestStaffPassword!1';
  await prisma.user.create({
    data: { email: 'staff@example.com', name: 'Staff', role: 'user', passwordHash: await hashPassword(staffPassword), active: true },
  });
  const appleSeed = await prisma.fruitVariety.findFirstOrThrow({ where: { name: 'Apple' } });
  await prisma.fruit.create({ data: { name: 'Fuji Apple', unit: 'kg', varietyId: appleSeed.id } });
  const sapodillaSeed = await prisma.fruitVariety.findFirstOrThrow({ where: { name: 'Sapodilla' } });
  await prisma.fruit.updateMany({ where: { varietyId: sapodillaSeed.id }, data: { name: 'Chikoo' } });
  const app = createApp(new BillingRepository(prisma));
  const loginRes = await inject(app, '/api/auth/login', 'POST', { email: 'owner@example.com', password: ownerPassword });
  assert.equal(loginRes.status, 200);
  const loginData = JSON.parse(loginRes.body.toString());
  const authHeaders = { authorization: 'Bearer ' + loginData.token };
  t.after(async()=>{ await prisma.$disconnect(); await db.close(); });
  async function call(path,method='GET',body) {
    const r=await inject(app,'/api'+path,method,body,authHeaders);
    return { status:r.status, data:JSON.parse(r.body.toString()) };
  }
  const authedInject = (targetApp, url, method='GET', body) => inject(targetApp, url, method, body, authHeaders);
  const fruits = (await call('/fruits')).data;
  assert.ok(fruits.length>=120);
  assert.equal(fruits.filter(f=>f.name.trim().toLowerCase()==='apple').length,1);
  assert.ok(fruits.every(f=>f.varietyId && f.varietyName));
  assert.ok(!fruits.some(f=>f.name.toLowerCase()==='rose apple'));
  assert.equal(fruits.find(f=>f.name==='Fuji Apple').varietyId,fruits.find(f=>f.name==='Apple').varietyId);
  assert.equal(fruits.find(f=>f.name==='Fuji Apple').unit,fruits.find(f=>f.name==='Apple').unit);
  assert.equal(fruits.find(f=>f.name==='Chikoo').varietyName,'Sapodilla');
  assert.equal(fruits.filter(f=>f.varietyName==='Sapodilla').length,1);
  const apple = fruits.find(f=>f.name==='Apple');
  const payload = { customer:'Priya Sharma', requestId:'11111111-1111-4111-8111-111111111111',
    items:[{fruitId:apple.id,quantity:'1.25',unit:'kg',rate:'180.50'}] };
  assert.equal(fruits.find(f=>f.name==='Apple').varietyCommon,true);
  assert.equal(fruits.find(f=>f.name==='Abiu').varietyCommon,false);
  let bill;
  await t.test('create, calculate and retrieve an RS bill', async()=>{
    const r=await call('/bills','POST',payload); assert.equal(r.status,201);
    bill=r.data; assert.equal(bill.id,'RS'+bill.date.slice(2,4)+'000001'); assert.equal(bill.total,'225.63');
    assert.equal(bill.items[0].amount,'225.63'); assert.equal(bill.items[0].varietyName,'Apple'); assert.equal(bill.shop.name,'Gupta Fruit Center');
    assert.deepEqual((await call('/bills/'+bill.id)).data,bill);
  });
  await t.test('retries return the same bill without duplicating it', async()=>{
    const r=await call('/bills','POST',payload); assert.equal(r.data.id,bill.id);
    const list=await call('/bills?q=Priya'); assert.equal(list.data.total,1);
    assert.equal((await call('/bills','POST',{...payload,customer:'Different customer'})).status,409);
  });
  await t.test('catalog and shop changes preserve issued invoices', async()=>{
    assert.equal((await call('/fruits/'+apple.id,'PATCH',{name:'Red Apple',unit:'box',varietyName:'Pear'})).status,200);
    assert.equal((await call('/shop','PATCH',{name:'New Shop',vendor:'RS',address:'Pune',phone:'',signature:''})).status,200);
    const old=(await call('/bills/'+bill.id)).data;
    assert.equal(old.items[0].name,'Apple'); assert.equal(old.items[0].varietyName,'Apple'); assert.equal(old.shop.name,'Gupta Fruit Center');
  });
  await t.test('fruit creation and input validation', async()=>{
    const fruit=await call('/fruits','POST',{name:'Test Pear',unit:'piece',varietyName:'Pear'});
    assert.equal(fruit.status,201); assert.equal(fruit.data.name,'Test Pear');
    const variety=await call('/fruits','POST',{name:'Gala Apple',unit:'kg',varietyName:'Apple'});
    assert.equal(variety.status,201); assert.equal(variety.data.varietyId,apple.varietyId);
    assert.equal((await call('/fruits','POST',{name:' gala apple ',unit:'kg',varietyName:'apple'})).status,409);
    const alias=await call('/fruits','POST',{name:'Test Chikoo',unit:'kg',varietyName:'Chikoo'});
    assert.equal(alias.status,201); assert.equal(alias.data.varietyName,'Sapodilla');
    assert.equal((await call('/fruits','POST',{name:'Sapodilla',unit:'kg',varietyName:'Sapodilla'})).status,409);
    assert.equal((await call('/bills','POST',{...payload,items:[]})).status,400);
    assert.equal((await call('/bills','POST',{...payload,items:[{...payload.items[0],rate:'-2'}]})).status,400);
    assert.equal((await call('/bills','POST',{...payload,requestId:'22222222-2222-4222-8222-222222222222',items:[{...payload.items[0],fruitId:'22222222-2222-4222-8222-222222222222'}]})).status,400);
    assert.equal((await call('/bills/RS-999999')).status,404);
    assert.equal((await call('/bills?from=2026-02-30')).status,400);
    assert.equal((await call('/reports/sales?from=2026-12-31&to=2026-01-01')).status,400);
  });
  await t.test('edit a generic fruit without losing its varieties', async()=>{
    const banana=fruits.find(f=>f.name==='Banana');
    const type=await call('/fruits','POST',{name:'Red Banana',unit:'dozen',varietyName:'Banana'});
    assert.equal(type.status,201);
    const renamed=await call('/fruit-varieties/'+banana.varietyId,'PATCH',{name:'Banana Fruit',unit:'dozen',isCommon:false});
    assert.equal(renamed.status,200); assert.equal(renamed.data.varietyCommon,false);
    const updated=(await call('/fruits')).data.find(f=>f.id===type.data.id);
    assert.equal(updated.varietyName,'Banana Fruit');
    assert.equal((await call('/fruit-varieties/'+banana.varietyId,'PATCH',{name:'Apple',unit:'kg'})).status,409);
  });
  await t.test('report and PDF reflect the saved invoice', async()=>{
    const r=await call('/reports/sales?from=1900-01-01&to=9999-12-31');
    assert.equal(r.data.total,'225.63'); assert.equal(r.data.bills,1);
    assert.equal(r.data.fruits[0].name,'Apple');
    const pdf=await authedInject(app,'/api/bills/'+bill.id+'/pdf');
    assert.equal(pdf.status,200); assert.match(pdf.headers['content-type'],/application\/pdf/);
    assert.ok(pdf.headers['content-disposition'].includes('filename="Priya_Sharma_'+bill.id+'.pdf"'));
    assert.ok(pdf.headers['content-disposition'].includes("filename*=UTF-8''"));
    assert.equal(pdf.body.subarray(0,4).toString(),'%PDF');
    const hindi=await invoicePdf({...bill,customer:'प्रिया शर्मा',shop:{...bill.shop,name:'गुप्ता फ्रूट सेंटर'}});
    assert.equal(Buffer.from(hindi).subarray(0,4).toString(),'%PDF');
  });
  await t.test('PDF action versions retain the original bill creation timestamp', async()=>{
    const at='2029-01-01T18:30:05.000Z';
    const clockApp=createApp(new BillingRepository(prisma,()=>new Date(at)));
    for (const action of ['download','share']) {
      const response=await authedInject(clockApp,'/api/bills/'+bill.id+'/pdf?action='+action);
      assert.equal(response.status,200);
      const pdf=await PDFDocument.load(response.body,{updateMetadata:false});
      assert.equal(Math.floor(pdf.getCreationDate().getTime()/1000),Math.floor(new Date(bill.createdAt).getTime()/1000));
      assert.equal(pdf.getModificationDate().toISOString(),at);
    }
    assert.equal((await authedInject(clockApp,'/api/bills/'+bill.id+'/pdf?action=invalid')).status,400);
    assert.equal((await call('/bills/'+bill.id)).data.createdAt,bill.createdAt);
  });
  await t.test('a bill records the selected variety and its fruit', async()=>{
    const list=(await call('/fruits')).data;
    const variety=list.find(f=>f.name==='Gala Apple');
    const r=await call('/bills','POST',{customer:'Walk-in',requestId:'44444444-4444-4444-8444-444444444444',
      items:[{fruitId:variety.id,quantity:'2',rate:'100',unit:'kg'}]});
    assert.equal(r.status,201);
    assert.equal(r.data.items[0].name,'Gala Apple');
    assert.equal(r.data.items[0].varietyName,'Apple');
    assert.equal(r.data.total,'200.00');
  });
  await t.test('Regular prints the generic fruit name', async()=>{
    const chikoo=fruits.find(f=>f.name==='Chikoo');
    const r=await call('/bills','POST',{customer:'Walk-in',requestId:'55555555-5555-4555-8555-555555555555',
      items:[{fruitId:chikoo.id,quantity:'1',rate:'80',unit:'kg'}]});
    assert.equal(r.status,201); assert.equal(r.data.items[0].name,'Sapodilla');
  });
  await t.test('fruit editor saves the fruit and varieties together', async()=>{
    const created=await call('/fruit-editor','POST',{name:'Test Melon',unit:'kg',isCommon:false,
      varieties:[{name:'Golden Test Melon',unit:'piece'},{name:'Green Test Melon',unit:'box'}]});
    assert.equal(created.status,201); assert.equal(created.data.varietyCommon,false);
    const list=(await call('/fruits')).data.filter(f=>f.varietyId===created.data.varietyId);
    assert.equal(list.length,3);
    const golden=list.find(f=>f.name==='Golden Test Melon');
    const updated=await call('/fruit-editor','POST',{id:created.data.varietyId,name:'Test Melon Fruit',unit:'dozen',isCommon:true,
      varieties:[{id:golden.id,name:'Yellow Test Melon',unit:'kg'},{name:'White Test Melon',unit:'piece'}]});
    assert.equal(updated.status,201); assert.equal(updated.data.name,'Test Melon Fruit');
    const after=(await call('/fruits')).data.filter(f=>f.varietyId===created.data.varietyId);
    assert.equal(after.length,4); assert.equal(after.find(f=>f.id===golden.id).name,'Yellow Test Melon');
    assert.ok(after.every(f=>f.unit==='dozen'));
    const failed=await call('/fruit-editor','POST',{id:created.data.varietyId,name:'Should Roll Back',unit:'kg',
      varieties:[{name:'Purple Test Melon',unit:'kg'},{name:'White Test Melon',unit:'kg'}]});
    assert.equal(failed.status,409);
    const rolledBack=(await call('/fruits')).data.filter(f=>f.varietyId===created.data.varietyId);
    assert.ok(rolledBack.every(f=>f.varietyName==='Test Melon Fruit'));
    assert.ok(!rolledBack.some(f=>f.name==='Purple Test Melon'));
    assert.equal((await call('/fruit-editor','POST',{name:'Invalid Test',unit:'kg',varieties:[{name:'Regular',unit:'kg'}]})).status,400);
    const billed=await call('/bills','POST',{customer:'Unit test',requestId:'66666666-6666-4666-8666-666666666666',
      items:[{fruitId:golden.id,quantity:'1',rate:'50',unit:'dozen'}]});
    assert.equal(billed.status,201); assert.equal(billed.data.items[0].unit,'dozen');
    const override={customer:'Unit test',requestId:'77777777-7777-4777-8777-777777777777',
      items:[{fruitId:golden.id,quantity:'2',rate:'50',unit:'kg'}]};
    const kgBill=await call('/bills','POST',override);
    assert.equal(kgBill.status,201); assert.equal(kgBill.data.items[0].unit,'kg');
    assert.equal(kgBill.data.total,'100.00');
    assert.equal((await call('/bills','POST',override)).data.id,kgBill.data.id);
    const pieceBill=await call('/bills','POST',{...override,requestId:randomUUID(),
      items:[{fruitId:golden.id,quantity:'1',rate:'50',unit:'piece'}]});
    assert.equal(pieceBill.status,201); assert.equal(pieceBill.data.items[0].unit,'piece');
    assert.equal((await call('/bills','POST',{...override,requestId:randomUUID(),
      items:[{fruitId:golden.id,quantity:'1',rate:'50',unit:'litre'}]})).status,400);
    const added=await call('/fruits','POST',{name:'Blue Test Melon',unit:'box',varietyName:'Test Melon Fruit'});
    assert.equal(added.data.unit,'dozen');
    assert.equal((await call('/fruit-varieties/'+created.data.varietyId,'PATCH',{name:'Test Melon Fruit',unit:'box'})).status,200);
    assert.ok((await call('/fruits')).data.filter(f=>f.varietyId===created.data.varietyId).every(f=>f.unit==='box'));
    assert.equal((await call('/bills/'+billed.data.id)).data.items[0].unit,'dozen');
  });
  await t.test('bill numbers reset each year and existing IDs remain readable', async()=>{
    const fruit=(await call('/fruits')).data.find(f=>f.name==='Banana Fruit');
    const input=()=>billInput({customer:'Year test',requestId:randomUUID(),
      items:[{fruitId:fruit.id,quantity:'1',rate:'10',unit:fruit.unit}]});
    const current=await db.query('SELECT year,last_number FROM bill_year_counters WHERE year IN (2027,2028)');
    const counters=new Map(current.rows.map(r=>[r.year,r.last_number]));
    let date='2027-12-31T18:29:59Z';
    const repo=new BillingRepository(prisma,()=>new Date(date));
    const firstInput=input(), first=await repo.createBill(firstInput), second=await repo.createBill(input());
    const format=(yy,n)=>'RS'+yy+String(n).padStart(6,'0');
    const start27=counters.get(2027)||0, start28=counters.get(2028)||0;
    assert.equal(first.id,format('27',start27+1)); assert.equal(second.id,format('27',start27+2));
    assert.equal((await repo.createBill(firstInput)).id,first.id);
    assert.equal(first.date,'2027-12-31'); assert.equal(first.createdAt,'2027-12-31T18:29:59.000Z');
    date='2027-12-31T18:30:00Z';
    const next=await repo.createBill(input()); assert.equal(next.id,format('28',start28+1));
    assert.equal((await call('/bills/'+next.id)).data.id,next.id);
    assert.equal((await authedInject(app,'/api/bills/'+next.id+'/pdf')).status,200);
    await db.query('INSERT INTO bills (id,customer,total_paise,shop_snapshot,business_date) VALUES ($1,$2,0,$3,$4)',
      ['RS-000123','Legacy',JSON.stringify(bill.shop),'2026-01-01']);
    assert.equal((await call('/bills/RS-000123')).data.id,'RS-000123');
  });
  await t.test('IST report periods and reversible archives preserve sales counts', async()=>{
    let now='2029-01-01T18:29:59Z';
    const repo=new BillingRepository(prisma,()=>new Date(now));
    const clockApp=createApp(repo);
    async function request(path,method='GET',body) {
      const r=await authedInject(clockApp,'/api'+path,method,body);
      return {status:r.status,data:JSON.parse(r.body.toString())};
    }
    const fruit=(await repo.listFruits()).find(f=>f.name==='Orange');
    const create=customer=>repo.createBill(billInput({customer,requestId:randomUUID(),
      items:[{fruitId:fruit.id,quantity:'1',rate:'10',unit:fruit.unit}]}));
    const first=await create('Asha'), second=await create('asha');
    let today=await request('/reports/sales?period=today');
    assert.equal(today.data.from,'2029-01-01'); assert.equal(today.data.bills,2);
    assert.equal(today.data.customers,1); assert.equal(today.data.total,'20.00');
    now='2029-01-01T18:30:00Z';
    const third=await create('Neha');
    today=await request('/reports/sales?period=today');
    assert.equal(today.data.from,'2029-01-02'); assert.equal(today.data.bills,1);
    assert.equal(today.data.total,'10.00'); assert.equal(today.data.daily[0].bills,1);
    const archived=await request('/bills/'+first.id+'/archive','PATCH',{archived:true});
    assert.equal(archived.status,200); assert.ok(archived.data.archivedAt);
    assert.equal((await request('/bills/'+first.id+'/archive','PATCH',{archived:true})).data.archivedAt,archived.data.archivedAt);
    const active=await request('/bills?status=active&q=asha');
    const folder=await request('/bills?status=archived&q=asha');
    assert.equal(active.data.total,1); assert.equal(active.data.items[0].id,second.id);
    assert.equal(folder.data.total,1); assert.equal(folder.data.items[0].id,first.id);
    assert.equal((await request('/bills?status=all&q=asha')).data.total,2);
    const week=await request('/reports/sales?period=7days');
    assert.equal(week.data.from,'2028-12-27'); assert.equal(week.data.to,'2029-01-02');
    assert.equal(week.data.includeArchived,false);
    assert.equal(week.data.bills,2); assert.equal(week.data.total,'20.00');
    assert.deepEqual(week.data.daily.map(d=>d.bills),[1,1]);
    assert.equal(week.data.fruits[0].total,'20.00');
    const fullWeek=await request('/reports/sales?period=7days&includeArchived=true');
    assert.equal(fullWeek.data.includeArchived,true);
    assert.equal(fullWeek.data.bills,3); assert.equal(fullWeek.data.total,'30.00');
    assert.deepEqual(fullWeek.data.daily.map(d=>d.bills),[2,1]);
    assert.equal(fullWeek.data.fruits[0].total,'30.00');
    assert.equal(fullWeek.data.customersList[0].total,'20.00');
    assert.equal((await request('/reports/sales?from=2029-01-01&to=2029-01-01&includeArchived=true')).data.bills,2);
    const allActive=await request('/reports/sales?period=all');
    const allWithArchive=await request('/reports/sales?period=all&includeArchived=true');
    assert.equal(allWithArchive.data.bills,allActive.data.bills+1);
    assert.equal((await request('/bills/'+third.id+'/archive','PATCH',{archived:true})).status,200);
    assert.equal((await request('/reports/sales?period=today')).data.bills,0);
    assert.equal((await request('/reports/sales?period=today&includeArchived=true')).data.bills,1);
    assert.equal((await request('/bills?status=active&q=Neha')).data.total,0);
    assert.equal((await request('/bills/'+third.id+'/archive','PATCH',{archived:false})).status,200);
    assert.equal((await request('/reports/sales?period=30days')).data.from,'2028-12-04');
    assert.equal((await request('/bills/'+first.id)).data.id,first.id);
    assert.equal((await request('/bills/'+first.id+'/archive','PATCH',{archived:false})).data.archivedAt,null);
    assert.equal((await request('/bills?status=archived&q=asha')).data.total,0);
    assert.equal((await request('/bills?status=active&q=asha')).data.total,2);
    assert.equal((await request('/bills/'+third.id+'/archive','PATCH',{archived:'yes'})).status,400);
    assert.equal((await request('/bills?status=invalid')).status,400);
    assert.equal((await request('/reports/sales?period=invalid')).status,400);
    assert.equal((await request('/reports/sales?period=today&includeArchived=yes')).status,400);
    assert.equal((await request('/reports/sales?period=today&from=2029-01-01')).status,400);
  });
  await t.test('bill list filters and sorts before pagination', async()=>{
    let now='2030-02-01T18:29:00Z';
    const repo=new BillingRepository(prisma,()=>new Date(now));
    const filteredApp=createApp(repo);
    const fruit=(await repo.listFruits()).find(f=>f.name==='Orange');
    async function create(customer,rate) {
      return repo.createBill(billInput({customer,requestId:randomUUID(),
        items:[{fruitId:fruit.id,quantity:'1',rate,unit:fruit.unit}]}));
    }
    async function list(query) {
      const r=await authedInject(filteredApp,'/api/bills?'+query);
      return {status:r.status,data:JSON.parse(r.body.toString())};
    }
    const first=await create('Filter A','10.50');
    now='2030-02-02T18:30:00Z';
    const second=await create('Filter B','30');
    const third=await create('Filter C','20');
    await repo.setBillArchived(second.id,true);
    const range='q=Filter&from=2030-02-01&to=2030-02-03';
    const high=await list(range+'&sort=highest&limit=1&offset=1');
    assert.equal(high.status,200); assert.equal(high.data.total,3); assert.equal(high.data.items[0].id,third.id);
    const bounds=await list(range+'&minTotal=10.50&maxTotal=20&sort=lowest');
    assert.deepEqual(bounds.data.items.map(b=>b.id),[first.id,third.id]);
    const active=await list(range+'&status=active&sort=oldest');
    assert.deepEqual(active.data.items.map(b=>b.id),[first.id,third.id]);
    const archived=await list(range+'&status=archived&minTotal=30');
    assert.equal(archived.data.total,1); assert.equal(archived.data.items[0].id,second.id);
    for (const query of ['minTotal=-1','maxTotal=1.234','minTotal=20&maxTotal=10','sort=invalid','minTotal=90000000001']) {
      assert.equal((await list(query)).status,400,query);
    }
  });
  await t.test('deleting a fruit variety preserves issued bills and rejects stale selections', async()=>{
    const created=await call('/fruit-editor','POST',{name:'Deletion Test Fruit',unit:'kg',
      varieties:[{name:'Special Test Fruit'},{name:'Other Test Fruit'}]});
    assert.equal(created.status,201);
    const groupId=created.data.varietyId, baseId=created.data.id;
    const special=(await call('/fruits')).data.find(f=>f.varietyId===groupId && f.name==='Special Test Fruit');
    const payload={customer:'Deletion customer',requestId:randomUUID(),
      items:[{fruitId:special.id,quantity:'1',unit:'kg',rate:'12'}]};
    const issued=await call('/bills','POST',payload);
    assert.equal(issued.status,201);
    const edit={id:groupId,name:'Deletion Test Fruit',unit:'kg',varieties:[]};
    assert.equal((await call('/fruit-editor','POST',{...edit,deletedVarietyIds:[baseId]})).status,400);
    assert.equal((await call('/fruit-editor','POST',{...edit,deletedVarietyIds:[apple.id]})).status,400);
    assert.equal((await call('/fruit-editor','POST',{...edit,deletedVarietyIds:[special.id,special.id]})).status,400);
    assert.equal((await call('/fruit-editor','POST',{...edit,deletedVarietyIds:[special.id]})).status,201);
    const remaining=(await call('/fruits')).data.filter(f=>f.varietyId===groupId);
    assert.equal(remaining.length,2);
    assert.ok(!remaining.some(f=>f.id===special.id));
    assert.equal((await call('/bills/'+issued.data.id)).data.items[0].name,'Special Test Fruit');
    assert.equal((await call('/bills','POST',payload)).data.id,issued.data.id);
    assert.equal((await call('/bills','POST',{...payload,requestId:randomUUID()})).status,400);
    const recreated=await call('/fruit-editor','POST',{...edit,varieties:[{name:'Special Test Fruit'}]});
    assert.equal(recreated.status,201);
    const newSpecial=(await call('/fruits')).data.find(f=>f.varietyId===groupId && f.name==='Special Test Fruit');
    assert.notEqual(newSpecial.id,special.id);
  });
  await t.test('CORS allows all origins on preflight, JSON, PDF and error responses', async()=>{
    const preflight=await app.handle(new Request('http://localhost/api/bills',{
      method:'OPTIONS',
      headers:{origin:'https://example.com','access-control-request-method':'POST','access-control-request-headers':'content-type, authorization'}
    }));
    assert.equal(preflight.status,204);
    assert.equal(preflight.headers.get('access-control-allow-origin'),'*');
    assert.match(preflight.headers.get('access-control-allow-methods')||'',/POST/);
    assert.match(preflight.headers.get('access-control-allow-methods')||'',/PATCH/);
    assert.equal(preflight.headers.get('access-control-allow-headers'),'content-type, authorization');
    assert.equal(preflight.headers.get('access-control-expose-headers'),'Content-Disposition');

    const health=await app.handle(new Request('http://localhost/api/health',{headers:{origin:'https://example.com'}}));
    assert.equal(health.status,200);
    assert.equal(health.headers.get('access-control-allow-origin'),'*');

    const pdf=await app.handle(new Request('http://localhost/api/bills/'+bill.id+'/pdf',{headers:{origin:'https://example.com',...authHeaders}}));
    assert.equal(pdf.status,200);
    assert.equal(pdf.headers.get('access-control-allow-origin'),'*');
    assert.equal(pdf.headers.get('access-control-expose-headers'),'Content-Disposition');

    const unauth=await app.handle(new Request('http://localhost/api/fruits',{headers:{origin:'https://example.com'}}));
    assert.equal(unauth.status,401);
    assert.equal(unauth.headers.get('access-control-allow-origin'),'*');

    const notFound=await app.handle(new Request('http://localhost/api/does-not-exist',{headers:{origin:'https://example.com',...authHeaders}}));
    assert.equal(notFound.status,404);
    assert.equal(notFound.headers.get('access-control-allow-origin'),'*');

    const tooLarge=await app.handle(new Request('http://localhost/api/bills',{
      method:'POST',
      headers:{origin:'https://example.com','content-length':String(3*1024*1024)}
    }));
    assert.equal(tooLarge.status,413);
    assert.equal(tooLarge.headers.get('access-control-allow-origin'),'*');
  });
  await t.test('customer master CRUD, bill versioning, unpaid carry-forward, payments and association', async()=>{
    const orange=(await call('/fruits')).data.find(f=>f.name==='Orange');
    const banana=(await call('/fruits')).data.find(f=>f.name==='Banana Fruit');

    // Create, read, update, list/search customer
    const created=await call('/customers','POST',{name:'Ramesh Gupta',address:'Mandi Road',phone:'9876543210'});
    assert.equal(created.status,201);
    assert.equal(created.data.name,'Ramesh Gupta');
    assert.equal(created.data.primaryBillId,null);
    const cid=created.data.id;

    const listed=await call('/customers?q=ramesh');
    assert.equal(listed.data.total,1);
    assert.equal(listed.data.items[0].id,cid);

    const updated=await call('/customers/'+cid,'PATCH',{name:'Ramesh Kumar',address:'Main Market',phone:'9876543211'});
    assert.equal(updated.status,200);
    assert.equal(updated.data.name,'Ramesh Kumar');

    // Sales baseline before customer versioned bills
    const beforeSales=(await call('/reports/sales?period=all')).data;

    // Create version #1 for customer (allocates permanent primaryBillId)
    const v1ReqId=randomUUID();
    const v1Payload={requestId:v1ReqId,items:[{fruitId:orange.id,quantity:'10',rate:'100',unit:orange.unit}]};
    const v1=await call('/customers/'+cid+'/bills','POST',v1Payload);
    assert.equal(v1.status,201);
    assert.equal(v1.data.version,1);
    assert.equal(v1.data.isLatest,true);
    assert.equal(v1.data.baseBillId,v1.data.id);
    assert.equal(v1.data.itemsTotal,'1000.00');
    assert.equal(v1.data.previousBalance,'0.00');
    assert.equal(v1.data.total,'1000.00');
    assert.equal(v1.data.paid,'0.00');
    assert.equal(v1.data.balance,'1000.00');
    assert.equal(v1.data.paymentStatus,'unpaid');
    assert.equal(v1.data.customerSnapshot.address,'Main Market');

    // Idempotent retry & conflict check
    const v1Retry=await call('/customers/'+cid+'/bills','POST',v1Payload);
    assert.equal(v1Retry.data.id,v1.data.id);
    assert.equal((await call('/customers/'+cid+'/bills','POST',{...v1Payload,items:[{fruitId:banana.id,quantity:'1',rate:'10',unit:banana.unit}]})).status,409);

    // Partial payment on #1
    const p1Req=randomUUID();
    const p1=await call('/bills/'+v1.data.id+'/payments','POST',{amount:'400',method:'upi',note:'Advance',requestId:p1Req});
    assert.equal(p1.status,201);
    assert.equal(p1.data.paid,'400.00');
    assert.equal(p1.data.balance,'600.00');
    assert.equal(p1.data.paymentStatus,'partial');
    assert.equal(p1.data.payments.length,1);
    // Idempotent payment retry
    assert.equal((await call('/bills/'+v1.data.id+'/payments','POST',{amount:'400',method:'upi',requestId:p1Req})).data.paid,'400.00');
    // Overpayment and zero payment rejected
    assert.equal((await call('/bills/'+v1.data.id+'/payments','POST',{amount:'600.01',method:'cash'})).status,400);
    assert.equal((await call('/bills/'+v1.data.id+'/payments','POST',{amount:'0',method:'cash'})).status,400);
    // Delete mistaken payment then re-record
    const deletedPay=await call('/bills/'+v1.data.id+'/payments/'+p1.data.payments[0].id,'DELETE');
    assert.equal(deletedPay.status,200);
    assert.equal(deletedPay.data.paid,'0.00');
    assert.equal((await call('/bills/'+v1.data.id+'/payments','POST',{amount:'400',method:'cash',note:'Part'})).status,201);

    // Create version #2 -> carries forward ₹600.00 unpaid from #1
    const v2=await call('/customers/'+cid+'/bills','POST',{
      requestId:randomUUID(),
      items:[{fruitId:banana.id,quantity:'5',rate:'100',unit:banana.unit}],
    });
    assert.equal(v2.status,201);
    assert.equal(v2.data.id,v1.data.id+'-v2');
    assert.equal(v2.data.baseBillId,v1.data.id);
    assert.equal(v2.data.previousBillId,v1.data.id);
    assert.equal(v2.data.version,2);
    assert.equal(v2.data.isLatest,true);
    assert.equal(v2.data.itemsTotal,'500.00');
    assert.equal(v2.data.previousBalance,'600.00');
    assert.equal(v2.data.total,'1100.00');
    assert.equal(v2.data.balance,'1100.00');
    assert.equal(v2.data.carriedUnpaid.unpaid,'600.00');
    assert.equal(v2.data.carriedUnpaid.fromBillId,v1.data.id);
    assert.equal(v2.data.carriedUnpaid.items.length,1);
    assert.equal(v2.data.versions.length,2);

    // Superseded #1 cannot accept payments, delete payments, or be archived
    const v1After=(await call('/bills/'+v1.data.id)).data;
    assert.equal(v1After.isLatest,false);
    assert.equal((await call('/bills/'+v1.data.id+'/payments','POST',{amount:'10',method:'cash'})).status,409);
    assert.equal((await call('/bills/'+v1.data.id+'/payments/'+v1After.payments[0].id,'DELETE')).status,409);
    assert.equal((await call('/bills/'+v1.data.id+'/archive','PATCH',{archived:true})).status,409);

    // Sales report must NOT double-count ₹600 carried forward!
    const midSales=(await call('/reports/sales?period=all')).data;
    assert.equal(Math.round((Number(midSales.total)-Number(beforeSales.total))*100),150000);

    // My bills latestOnly default hides superseded #1
    const latestList=(await call('/bills?q='+encodeURIComponent(v1.data.id))).data;
    assert.equal(latestList.total,1);
    assert.equal(latestList.items[0].id,v2.data.id);
    const allVersionsList=(await call('/bills?q='+encodeURIComponent(v1.data.id)+'&latestOnly=false')).data;
    assert.equal(allVersionsList.total,2);

    // PDF generation works for versioned bill with carry-forward
    const v2Pdf=await authedInject(app,'/api/bills/'+v2.data.id+'/pdf');
    assert.equal(v2Pdf.status,200);
    assert.equal(v2Pdf.body.subarray(0,4).toString(),'%PDF');

    // Partial pay #2 (₹300) leaving ₹800 unpaid -> #3 carries ₹800 forward
    assert.equal((await call('/bills/'+v2.data.id+'/payments','POST',{amount:'300',method:'bank'})).status,201);
    const v3=await call('/customers/'+cid+'/bills','POST',{
      requestId:randomUUID(),
      items:[{fruitId:orange.id,quantity:'2',rate:'100',unit:orange.unit}],
    });
    assert.equal(v3.status,201);
    assert.equal(v3.data.version,3);
    assert.equal(v3.data.previousBalance,'800.00');
    assert.equal(v3.data.carriedUnpaid.previousCarried,'600.00');
    assert.equal(v3.data.total,'1000.00');

    // Fully pay #3 -> #4 carries forward ₹0.00
    assert.equal((await call('/bills/'+v3.data.id+'/payments','POST',{amount:'1000',method:'upi'})).data.paymentStatus,'paid');
    // Editing customer preserves historical snapshot on #1..#3 and applies to #4
    await call('/customers/'+cid,'PATCH',{name:'Ramesh Ji',address:'New Address',phone:'9000000000'});
    const v4=await call('/customers/'+cid+'/bills','POST',{
      requestId:randomUUID(),
      items:[{fruitId:banana.id,quantity:'1',rate:'50',unit:banana.unit}],
    });
    assert.equal(v4.status,201);
    assert.equal(v4.data.previousBalance,'0.00');
    assert.equal(v4.data.carriedUnpaid,null);
    assert.equal(v4.data.total,'50.00');
    assert.equal(v4.data.customer,'Ramesh Ji');
    assert.equal((await call('/bills/'+v1.data.id)).data.customer,'Ramesh Kumar');

    // Archiving latest blocks creating next version until restored
    assert.equal((await call('/bills/'+v4.data.id+'/archive','PATCH',{archived:true})).status,200);
    assert.equal((await call('/customers/'+cid+'/bills','POST',{requestId:randomUUID(),items:[{fruitId:banana.id,quantity:'1',rate:'20',unit:banana.unit}]})).status,409);
    assert.equal((await call('/bills/'+v4.data.id+'/archive','PATCH',{archived:false})).status,200);

    // Customer detail aggregates accurately
    const detail=(await call('/customers/'+cid)).data;
    assert.equal(detail.versionCount,4);
    assert.equal(detail.primaryBillId,v1.data.id);
    assert.equal(detail.totalBilled,'1750.00');
    assert.equal(detail.totalPaid,'1700.00');
    assert.equal(detail.balanceDue,'50.00');

    // Global & filtered payments ledger tracks every payment across all versions
    const allPays=await call('/payments');
    assert.equal(allPays.status,200);
    assert.equal(allPays.data.total,3);
    assert.equal(allPays.data.totalAmount,'1700.00');
    const custPays=await call('/payments?customerId='+cid);
    assert.equal(custPays.data.total,3);
    assert.equal(custPays.data.totalAmount,'1700.00');
    assert.ok(custPays.data.items.some(p=>p.billId===v1.data.id && p.amount==='400.00' && p.isLatest===false && p.note==='Part'));
    assert.ok(custPays.data.items.some(p=>p.billId===v2.data.id && p.amount==='300.00' && p.method==='bank'));
    assert.ok(custPays.data.items.some(p=>p.billId===v3.data.id && p.amount==='1000.00' && p.method==='upi'));
    const upiPays=await call('/payments?method=upi');
    assert.equal(upiPays.data.total,1);
    assert.equal(upiPays.data.totalAmount,'1000.00');
    const notePays=await call('/payments?q=Part');
    assert.equal(notePays.data.total,1);
    assert.equal(notePays.data.items[0].amount,'400.00');
    assert.equal((await call('/payments?method=invalid')).status,400);
    assert.equal((await call('/payments?from=2026-12-31&to=2026-01-01')).status,400);
    assert.equal((await call('/payments?customerId=bad-uuid')).status,400);

    // Associate multiple direct bills to the same customer (each becomes its own independent chain)
    const c2=(await call('/customers','POST',{name:'Sita Devi',address:'',phone:''})).data;
    const direct=(await call('/bills','POST',{customer:'Sita',requestId:randomUUID(),items:[{fruitId:orange.id,quantity:'3',rate:'100',unit:orange.unit}]})).data;
    const assocSecondOnCid=await call('/customers/'+cid+'/bills/associate','POST',{billId:direct.id});
    assert.equal(assocSecondOnCid.status,200);
    assert.equal(assocSecondOnCid.data.baseBillId,direct.id);
    assert.equal(assocSecondOnCid.data.customerId,cid);
    const cidAfterMulti=(await call('/customers/'+cid)).data;
    assert.equal(cidAfterMulti.chainCount,2);
    assert.equal(cidAfterMulti.chains.length,2);
    assert.equal(cidAfterMulti.balanceDue,'350.00'); // 50 from v4 + 300 from direct

    // Ambiguous customer bill creation without baseBillId/startNewChain is rejected when >1 chain
    assert.equal((await call('/customers/'+cid+'/bills','POST',{requestId:randomUUID(),items:[{fruitId:banana.id,quantity:'1',rate:'20',unit:banana.unit}]})).status,400);

    // Explicitly versioning direct.id chain carries ONLY direct.id's 300.00 unpaid (not v4's 50.00!)
    const directV2=await call('/customers/'+cid+'/bills','POST',{
      baseBillId:direct.id,
      requestId:randomUUID(),
      items:[{fruitId:banana.id,quantity:'1',rate:'50',unit:banana.unit}],
      initialPayment:'150',
      paymentMethod:'upi',
      paymentNote:'Part at billing',
    });
    assert.equal(directV2.status,201);
    assert.equal(directV2.data.id,direct.id+'-v2');
    assert.equal(directV2.data.previousBalance,'300.00');
    assert.equal(directV2.data.total,'350.00');
    assert.equal(directV2.data.paid,'150.00');
    assert.equal(directV2.data.balance,'200.00');
    assert.equal(directV2.data.paymentStatus,'partial');
    assert.equal(directV2.data.payments[0].entryNumber,1);
    assert.equal(directV2.data.payments[0].paidTillDate,'150.00');

    // Start a brand-new separate chain for the same customer (0 carry-forward)
    const freshChain=await call('/customers/'+cid+'/bills','POST',{
      startNewChain:true,
      requestId:randomUUID(),
      items:[{fruitId:banana.id,quantity:'2',rate:'40',unit:banana.unit}],
      paymentStatus:'paid',
      paymentMethod:'cash',
    });
    assert.equal(freshChain.status,201);
    assert.equal(freshChain.data.version,1);
    assert.equal(freshChain.data.previousBalance,'0.00');
    assert.equal(freshChain.data.total,'80.00');
    assert.equal(freshChain.data.paid,'80.00');
    assert.equal(freshChain.data.paymentStatus,'paid');
    assert.equal((await call('/customers/'+cid)).data.chainCount,3);

    // Cannot associate already-assigned bill to another customer
    const c3=(await call('/customers','POST',{name:'Other',address:'',phone:''})).data;
    assert.equal((await call('/customers/'+c3.id+'/bills/associate','POST',{billId:direct.id})).status,409);

    // Direct bill: mark paid at creation & partial payment history (no bill versioning)
    const directPaid=await call('/bills','POST',{
      customer:'Cash Walk-in',
      requestId:randomUUID(),
      items:[{fruitId:orange.id,quantity:'2',rate:'50',unit:orange.unit}],
      paymentStatus:'paid',
      paymentMethod:'upi',
      paymentNote:'Paid instantly',
    });
    assert.equal(directPaid.status,201);
    assert.equal(directPaid.data.paymentStatus,'paid');
    assert.equal(directPaid.data.paid,'100.00');
    assert.equal(directPaid.data.balance,'0.00');
    assert.equal(directPaid.data.payments.length,1);

    const directSeq=await call('/bills','POST',{
      customer:'Direct Partial',
      requestId:randomUUID(),
      items:[{fruitId:orange.id,quantity:'10',rate:'100',unit:orange.unit}],
      paymentStatus:'unpaid',
    });
    assert.equal(directSeq.data.paymentStatus,'unpaid');
    await call('/bills/'+directSeq.data.id+'/payments','POST',{amount:'300',method:'cash',note:'1st'});
    await call('/bills/'+directSeq.data.id+'/payments','POST',{amount:'400',method:'upi',note:'2nd'});
    const settled=await call('/bills/'+directSeq.data.id+'/payments','POST',{amount:'300',method:'bank',note:'Final'});
    assert.equal(settled.data.paymentStatus,'paid');
    assert.equal(settled.data.version,1);
    assert.equal(settled.data.payments.length,3);
    // Newest-first, with exact chronological running totals
    assert.equal(settled.data.payments[0].entryNumber,3);
    assert.equal(settled.data.payments[0].paidTillDate,'1000.00');
    assert.equal(settled.data.payments[0].balanceAfter,'0.00');
    assert.equal(settled.data.payments[1].entryNumber,2);
    assert.equal(settled.data.payments[1].paidTillDate,'700.00');
    assert.equal(settled.data.payments[1].balanceAfter,'300.00');
    assert.equal(settled.data.payments[2].entryNumber,1);
    assert.equal(settled.data.payments[2].paidTillDate,'300.00');
    assert.equal(settled.data.payments[2].balanceAfter,'700.00');

    // Soft-delete customer hides from master while preserving historical bills
    assert.equal((await call('/customers/'+c2.id,'DELETE')).status,200);
    assert.equal((await call('/customers/'+c2.id)).status,404);
    assert.equal((await call('/bills/'+directV2.data.id)).status,200);
  });
  await t.test('email/password auth, hashed sessions, cookies, password change, logout, and rate limiting', async()=>{
    // Protected endpoints reject unauthenticated requests
    for (const path of ['/fruits','/bills','/customers','/payments','/shop','/auth/me']) {
      const r=await inject(app,'/api'+path);
      assert.equal(r.status,401,path);
      assert.equal(r.headers['cache-control'],'no-store');
      assert.equal(r.headers['x-content-type-options'],'nosniff');
      assert.equal(r.headers['x-frame-options'],'DENY');
    }
    assert.equal((await inject(app,'/api/health')).status,200);

    // Wrong password & unknown email return identical generic error
    const badPass=await inject(app,'/api/auth/login','POST',{email:'owner@example.com',password:'WrongPass123!'});
    const badEmail=await inject(app,'/api/auth/login','POST',{email:'nobody@example.com',password:'WrongPass123!'});
    assert.equal(badPass.status,401);
    assert.equal(badEmail.status,401);
    assert.equal(JSON.parse(badPass.body.toString()).error,JSON.parse(badEmail.body.toString()).error);

    // Login sets HttpOnly SameSite=Lax cookie and never exposes passwordHash/tokenHash
    assert.equal(loginData.user.email,'owner@example.com');
    assert.equal('passwordHash' in loginData.user,false);
    assert.equal('tokenHash' in loginData,false);
    const cookieHeader=loginRes.headers['set-cookie'] || '';
    assert.match(cookieHeader,/fruit_session=/);
    assert.match(cookieHeader,/HttpOnly/i);
    assert.match(cookieHeader,/SameSite=Lax/i);
    const cookiePair=cookieHeader.split(';')[0];

    // DB stores only SHA-256 tokenHash, never the raw session token
    const storedSession=await prisma.session.findUnique({where:{tokenHash:hashSessionToken(loginData.token)}});
    assert.ok(storedSession);
    assert.notEqual(storedSession.tokenHash,loginData.token);

    // Cookie authentication works on /auth/me and PDF download
    const meCookie=await inject(app,'/api/auth/me','GET',undefined,{cookie:cookiePair});
    assert.equal(meCookie.status,200);
    assert.equal(JSON.parse(meCookie.body.toString()).user.id,ownerUser.id);
    const pdfCookie=await inject(app,'/api/bills/'+bill.id+'/pdf','GET',undefined,{cookie:cookiePair});
    assert.equal(pdfCookie.status,200);

    // Second session created to test revocation on password change
    const secondLogin=await inject(app,'/api/auth/login','POST',{email:'OWNER@EXAMPLE.COM',password:ownerPassword});
    assert.equal(secondLogin.status,200);
    const secondToken=JSON.parse(secondLogin.body.toString()).token;
    const secondHeaders={authorization:'Bearer '+secondToken};

    // Change password validation
    assert.equal((await inject(app,'/api/auth/change-password','POST',{currentPassword:'WrongPass123!',newPassword:'NewStrongPass!2'},secondHeaders)).status,400);
    assert.equal((await inject(app,'/api/auth/change-password','POST',{currentPassword:ownerPassword,newPassword:'short'},secondHeaders)).status,400);
    const changed=await inject(app,'/api/auth/change-password','POST',{currentPassword:ownerPassword,newPassword:'NewStrongPass!2'},secondHeaders);
    assert.equal(changed.status,200);

    // Earlier session is revoked, current session stays active
    assert.equal((await inject(app,'/api/auth/me','GET',undefined,authHeaders)).status,401);
    assert.equal((await inject(app,'/api/auth/me','GET',undefined,secondHeaders)).status,200);
    // Old password fails, new password succeeds
    assert.equal((await inject(app,'/api/auth/login','POST',{email:'owner@example.com',password:ownerPassword})).status,401);
    const relogin=await inject(app,'/api/auth/login','POST',{email:'owner@example.com',password:'NewStrongPass!2'});
    assert.equal(relogin.status,200);

    // Logout revokes token server-side and clears cookie
    const logoutRes=await inject(app,'/api/auth/logout','POST',undefined,secondHeaders);
    assert.equal(logoutRes.status,200);
    assert.match(logoutRes.headers['set-cookie']||'',/Max-Age=0/i);
    assert.equal((await inject(app,'/api/auth/me','GET',undefined,secondHeaders)).status,401);

    // Expired session is rejected
    const expiredAuth=new AuthService(prisma,()=>new Date('2099-01-01T00:00:00Z'));
    const expiredApp=createApp(new BillingRepository(prisma),expiredAuth);
    const reloginToken=JSON.parse(relogin.body.toString()).token;
    assert.equal((await inject(expiredApp,'/api/auth/me','GET',undefined,{authorization:'Bearer '+reloginToken})).status,401);

    // Deactivated user's session is rejected immediately
    const activeLogin=await inject(app,'/api/auth/login','POST',{email:'owner@example.com',password:'NewStrongPass!2'});
    const activeToken=JSON.parse(activeLogin.body.toString()).token;
    await prisma.user.update({where:{id:ownerUser.id},data:{active:false}});
    assert.equal((await inject(app,'/api/auth/me','GET',undefined,{authorization:'Bearer '+activeToken})).status,401);
    await prisma.user.update({where:{id:ownerUser.id},data:{active:true}});

    // Rate limiting triggers 429 after 10 failed login attempts from same IP + email
    const limiterApp=createApp(new BillingRepository(prisma));
    for (let i=0;i<10;i++) {
      const r=await inject(limiterApp,'/api/auth/login','POST',{email:'rate@example.com',password:'WrongPass123!'},{'x-forwarded-for':'203.0.113.10'});
      assert.equal(r.status,401);
    }
    const throttled=await inject(limiterApp,'/api/auth/login','POST',{email:'rate@example.com',password:'WrongPass123!'},{'x-forwarded-for':'203.0.113.10'});
    assert.equal(throttled.status,429);
  });
  await t.test('RBAC: normal user can archive/unarchive & create, only admin can edit/delete payments, delete bills/versions, or edit/delete customers', async()=>{
    // Login as normal staff user
    const staffLogin=await inject(app,'/api/auth/login','POST',{email:'staff@example.com',password:staffPassword});
    assert.equal(staffLogin.status,200);
    const staffData=JSON.parse(staffLogin.body.toString());
    assert.equal(staffData.user.role,'user');
    const staffHeaders={authorization:'Bearer '+staffData.token};

    // Admin login for privileged checks (owner password was updated in prior test)
    const adminLogin=await inject(app,'/api/auth/login','POST',{email:'owner@example.com',password:'NewStrongPass!2'});
    assert.equal(adminLogin.status,200);
    const adminData=JSON.parse(adminLogin.body.toString());
    assert.equal(adminData.user.role,'admin');
    const adminHeaders={authorization:'Bearer '+adminData.token};

    const fruitsList=JSON.parse((await inject(app,'/api/fruits','GET',undefined,adminHeaders)).body.toString());
    const orange=fruitsList.find(f=>f.name==='Orange');
    const banana=fruitsList.find(f=>f.name==='Banana Fruit');

    // Staff CAN create customer, create v1 & v2, record payment, archive & unarchive
    const custRes=await inject(app,'/api/customers','POST',{name:'RBAC Customer',address:'',phone:''},staffHeaders);
    assert.equal(custRes.status,201);
    const custId=JSON.parse(custRes.body.toString()).id;

    const v1Res=await inject(app,'/api/customers/'+custId+'/bills','POST',{
      startNewChain:true,requestId:randomUUID(),items:[{fruitId:orange.id,quantity:'5',rate:'100',unit:orange.unit}]
    },staffHeaders);
    assert.equal(v1Res.status,201);
    const v1=JSON.parse(v1Res.body.toString());

    const payRes=await inject(app,'/api/bills/'+v1.id+'/payments','POST',{amount:'200',method:'cash',note:'Init'},staffHeaders);
    assert.equal(payRes.status,201);
    const paymentId=JSON.parse(payRes.body.toString()).payments[0].id;

    assert.equal((await inject(app,'/api/bills/'+v1.id+'/archive','PATCH',{archived:true},staffHeaders)).status,200);
    assert.equal((await inject(app,'/api/bills/'+v1.id+'/archive','PATCH',{archived:false},staffHeaders)).status,200);

    // Staff CANNOT edit/delete payment, edit/delete customer, or delete bill
    assert.equal((await inject(app,'/api/bills/'+v1.id+'/payments/'+paymentId,'PATCH',{amount:'250',method:'upi',note:'Hack'},staffHeaders)).status,403);
    assert.equal((await inject(app,'/api/bills/'+v1.id+'/payments/'+paymentId,'DELETE',undefined,staffHeaders)).status,403);
    assert.equal((await inject(app,'/api/bills/'+v1.id,'DELETE',undefined,staffHeaders)).status,403);
    assert.equal((await inject(app,'/api/customers/'+custId,'PATCH',{name:'Tampered',address:'',phone:''},staffHeaders)).status,403);
    assert.equal((await inject(app,'/api/customers/'+custId,'DELETE',undefined,staffHeaders)).status,403);

    // Admin CAN edit payment (with overpayment validation)
    assert.equal((await inject(app,'/api/bills/'+v1.id+'/payments/'+paymentId,'PATCH',{amount:'600',method:'upi',note:'Too much'},adminHeaders)).status,400);
    const editedPay=await inject(app,'/api/bills/'+v1.id+'/payments/'+paymentId,'PATCH',{amount:'300',method:'upi',note:'Corrected'},adminHeaders);
    assert.equal(editedPay.status,200);
    const editedBill=JSON.parse(editedPay.body.toString());
    assert.equal(editedBill.paid,'300.00');
    assert.equal(editedBill.balance,'200.00');
    assert.equal(editedBill.payments[0].method,'upi');
    assert.equal(editedBill.payments[0].note,'Corrected');

    // Create v2 (carrying 200.00 unpaid); admin cannot delete superseded v1 (409)
    const v2Res=await inject(app,'/api/customers/'+custId+'/bills','POST',{
      baseBillId:v1.id,requestId:randomUUID(),items:[{fruitId:banana.id,quantity:'2',rate:'50',unit:banana.unit}]
    },adminHeaders);
    assert.equal(v2Res.status,201);
    const v2=JSON.parse(v2Res.body.toString());
    assert.equal((await inject(app,'/api/bills/'+v1.id,'DELETE',undefined,adminHeaders)).status,409);

    // Admin deleting latest v2 promotes v1 back to isLatest=true cleanly!
    const delV2=await inject(app,'/api/bills/'+v2.id,'DELETE',undefined,adminHeaders);
    assert.equal(delV2.status,200);
    assert.equal(JSON.parse(delV2.body.toString()).promotedBillId,v1.id);
    const v1Restored=JSON.parse((await inject(app,'/api/bills/'+v1.id,'GET',undefined,adminHeaders)).body.toString());
    assert.equal(v1Restored.isLatest,true);
    assert.equal(v1Restored.balance,'200.00');

    // Admin can now delete v1 payment & delete v1 completely (clearing primaryBillId)
    assert.equal((await inject(app,'/api/bills/'+v1.id+'/payments/'+paymentId,'DELETE',undefined,adminHeaders)).status,200);
    assert.equal((await inject(app,'/api/bills/'+v1.id,'DELETE',undefined,adminHeaders)).status,200);
    const custAfter=JSON.parse((await inject(app,'/api/customers/'+custId,'GET',undefined,adminHeaders)).body.toString());
    assert.equal(custAfter.primaryBillId,null);
    assert.equal(custAfter.chainCount,0);
    assert.equal((await inject(app,'/api/customers/'+custId,'DELETE',undefined,adminHeaders)).status,200);
  });
});
