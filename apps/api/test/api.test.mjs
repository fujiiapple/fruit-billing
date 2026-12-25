import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { createApp } from '../src/app.ts';
import { BillingRepository } from '../src/repository.ts';
import { inject } from './inject.mjs';
import { invoicePdf } from '../src/pdf.ts';
import { billInput } from '../src/validation.ts';
import { randomUUID } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';

test('billing API with PostgreSQL-compatible SQL', async t => {
  const db = new PGlite();
  await db.exec(await readFile(new URL('../migrations/001_initial.sql',import.meta.url),'utf8'));
  await db.exec("INSERT INTO fruits (name,unit) VALUES (' apple ','kg'),('Fuji Apple','kg'),('Chikoo','kg')");
  await db.exec(await readFile(new URL('../migrations/002_fruit_categories.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../migrations/003_bill_category_snapshot.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../migrations/004_common_fruits.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../migrations/005_include_cherry.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../migrations/006_generic_fruit_items.sql',import.meta.url),'utf8'));
  await db.exec("UPDATE fruits SET unit='box' WHERE name='Fuji Apple'");
  await db.exec(await readFile(new URL('../migrations/007_inherit_fruit_units.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../migrations/008_yearly_bill_numbers.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../migrations/009_archive_bills.sql',import.meta.url),'utf8'));
  // An issued invoice must survive the naming migration with its original snapshot.
  await db.exec("INSERT INTO bills (id,customer,total_paise,shop_snapshot,business_date) VALUES ('RS-999998','Migration test',100,'{}','2026-01-01')");
  await db.exec("INSERT INTO bill_items (bill_id,position,fruit_id,fruit_name,quantity,unit,rate_paise,amount_paise,category_name) SELECT 'RS-999998',0,f.id,f.name,1,'kg',100,100,c.name FROM fruits f JOIN fruit_categories c ON c.id=f.category_id WHERE f.name='Fuji Apple' LIMIT 1");
  await db.exec(await readFile(new URL('../migrations/010_rename_catalog_to_varieties.sql',import.meta.url),'utf8'));
  const snapshot=await db.query("SELECT fruit_name,variety_name FROM bill_items WHERE bill_id='RS-999998'");
  assert.equal(snapshot.rows[0].fruit_name,'Fuji Apple');
  assert.equal(snapshot.rows[0].variety_name,'Apple');
  await db.exec("DELETE FROM bill_items WHERE bill_id='RS-999998'; DELETE FROM bills WHERE id='RS-999998'");
  const query = async (sql,params=[]) => {
    const result = await db.query(sql,params);
    return { ...result, rowCount:result.rows.length };
  };
  const pool = { query, connect:async()=>({query,release(){}}) };
  const app = createApp(new BillingRepository(pool));
  t.after(async()=>{ await db.close(); });
  async function call(path,method='GET',body) {
    const r=await inject(app,'/api'+path,method,body);
    return { status:r.status, data:JSON.parse(r.body.toString()) };
  }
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
    const pdf=await inject(app,'/api/bills/'+bill.id+'/pdf');
    assert.equal(pdf.status,200); assert.match(pdf.headers['content-type'],/application\/pdf/);
    assert.ok(pdf.headers['content-disposition'].includes('filename="Priya_Sharma_'+bill.id+'.pdf"'));
    assert.ok(pdf.headers['content-disposition'].includes("filename*=UTF-8''"));
    assert.equal(pdf.body.subarray(0,4).toString(),'%PDF');
    const hindi=await invoicePdf({...bill,customer:'प्रिया शर्मा',shop:{...bill.shop,name:'गुप्ता फ्रूट सेंटर'}});
    assert.equal(Buffer.from(hindi).subarray(0,4).toString(),'%PDF');
  });
  await t.test('PDF action versions retain the original bill creation timestamp', async()=>{
    const at='2029-01-01T18:30:05.000Z';
    const clockApp=createApp(new BillingRepository(pool,()=>new Date(at)));
    for (const action of ['download','share']) {
      const response=await inject(clockApp,'/api/bills/'+bill.id+'/pdf?action='+action);
      assert.equal(response.status,200);
      const pdf=await PDFDocument.load(response.body,{updateMetadata:false});
      assert.equal(Math.floor(pdf.getCreationDate().getTime()/1000),Math.floor(new Date(bill.createdAt).getTime()/1000));
      assert.equal(pdf.getModificationDate().toISOString(),at);
    }
    assert.equal((await inject(clockApp,'/api/bills/'+bill.id+'/pdf?action=invalid')).status,400);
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
    const repo=new BillingRepository(pool,()=>new Date(date));
    const firstInput=input(), first=await repo.createBill(firstInput), second=await repo.createBill(input());
    const format=(yy,n)=>'RS'+yy+String(n).padStart(6,'0');
    const start27=counters.get(2027)||0, start28=counters.get(2028)||0;
    assert.equal(first.id,format('27',start27+1)); assert.equal(second.id,format('27',start27+2));
    assert.equal((await repo.createBill(firstInput)).id,first.id);
    assert.equal(first.date,'2027-12-31'); assert.equal(first.createdAt,'2027-12-31T18:29:59.000Z');
    date='2027-12-31T18:30:00Z';
    const next=await repo.createBill(input()); assert.equal(next.id,format('28',start28+1));
    assert.equal((await call('/bills/'+next.id)).data.id,next.id);
    assert.equal((await inject(app,'/api/bills/'+next.id+'/pdf')).status,200);
    await db.query('INSERT INTO bills (id,customer,total_paise,shop_snapshot,business_date) VALUES ($1,$2,0,$3,$4)',
      ['RS-000123','Legacy',JSON.stringify(bill.shop),'2026-01-01']);
    assert.equal((await call('/bills/RS-000123')).data.id,'RS-000123');
  });
  await t.test('IST report periods and reversible archives preserve sales counts', async()=>{
    let now='2029-01-01T18:29:59Z';
    const repo=new BillingRepository(pool,()=>new Date(now));
    const clockApp=createApp(repo);
    async function request(path,method='GET',body) {
      const r=await inject(clockApp,'/api'+path,method,body);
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
    const repo=new BillingRepository(pool,()=>new Date(now));
    const filteredApp=createApp(repo);
    const fruit=(await repo.listFruits()).find(f=>f.name==='Orange');
    async function create(customer,rate) {
      return repo.createBill(billInput({customer,requestId:randomUUID(),
        items:[{fruitId:fruit.id,quantity:'1',rate,unit:fruit.unit}]}));
    }
    async function list(query) {
      const r=await inject(filteredApp,'/api/bills?'+query);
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

    const pdf=await app.handle(new Request('http://localhost/api/bills/'+bill.id+'/pdf',{headers:{origin:'https://example.com'}}));
    assert.equal(pdf.status,200);
    assert.equal(pdf.headers.get('access-control-allow-origin'),'*');
    assert.equal(pdf.headers.get('access-control-expose-headers'),'Content-Disposition');

    const notFound=await app.handle(new Request('http://localhost/api/does-not-exist',{headers:{origin:'https://example.com'}}));
    assert.equal(notFound.status,404);
    assert.equal(notFound.headers.get('access-control-allow-origin'),'*');

    const tooLarge=await app.handle(new Request('http://localhost/api/bills',{
      method:'POST',
      headers:{origin:'https://example.com','content-length':String(3*1024*1024)}
    }));
    assert.equal(tooLarge.status,413);
    assert.equal(tooLarge.headers.get('access-control-allow-origin'),'*');
  });
});
