import type { Pool, PoolClient } from 'pg';
import type { Bill, BillInput, BillQuery, FruitInput, FruitGroupInput, FruitEditorInput, Shop } from './domain.ts';

type Executor=Pick<PoolClient,'query'>;
type FruitRow={id:string; name:string; unit:string; photo:string; variety_id:string; variety_name:string; variety_aliases:string[]; variety_common:boolean};
type ShopRow=Shop;
type SummaryRow={id:string; customer:string; total_paise:string|number; business_date:string; created_at:Date|string; archived_at:Date|string|null};
function isConflict(error:unknown):boolean {
  return typeof error==='object' && error!==null && 'code' in error && error.code==='23505';
}
import { businessDate, moneyString } from '@fruit/billing';
import { HttpError } from './validation.ts';
const fruit = (r:FruitRow) => ({ id: r.id, name: r.name, unit: r.unit, photo: r.photo,
  varietyId:r.variety_id, varietyName:r.variety_name, varietyAliases:r.variety_aliases, varietyCommon:r.variety_common });
const fruitSelect = 'SELECT f.*, c.name AS variety_name, c.aliases AS variety_aliases, c.is_common AS variety_common FROM fruits f JOIN fruit_varieties c ON c.id=f.variety_id';
const shop = (r:ShopRow) => ({ name: r.name, vendor: r.vendor, address: r.address, phone: r.phone, signature: r.signature });
const summary = (r:SummaryRow) => ({ id: r.id, customer: r.customer, total: moneyString(Number(r.total_paise)),
  date: r.business_date, createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  archivedAt: r.archived_at instanceof Date ? r.archived_at.toISOString() : r.archived_at });
const billColumns = "id, customer, total_paise, to_char(business_date, 'YYYY-MM-DD') AS business_date, created_at, archived_at, shop_snapshot";

export class BillingRepository {
  pool:Pool;
  now:()=>Date;
  constructor(pool:Pool, now:()=>Date=()=>new Date()) { this.pool=pool; this.now=now; }
  async listFruits() {
    const r = await this.pool.query(fruitSelect + ' WHERE f.catalog_visible ORDER BY c.name, f.name, f.id');
    return r.rows.map(fruit);
  }
  async resolveVariety(client:PoolClient, name:string) {
    const found = await client.query(
      'SELECT id FROM fruit_varieties c WHERE lower(btrim(c.name))=lower(btrim($1)) OR EXISTS (SELECT 1 FROM unnest(c.aliases) a WHERE lower(btrim(a))=lower(btrim($1))) ORDER BY (lower(btrim(c.name))=lower(btrim($1))) DESC LIMIT 1', [name]);
    if (found.rowCount) return found.rows[0].id;
    const inserted = await client.query('INSERT INTO fruit_varieties (name) VALUES ($1) ON CONFLICT DO NOTHING RETURNING id',[name]);
    if (inserted.rowCount) return inserted.rows[0].id;
    const existing = await client.query('SELECT id FROM fruit_varieties WHERE lower(btrim(name))=lower(btrim($1))',[name]);
    return existing.rows[0].id;
  }
  async inTransaction<T>(work:(client:PoolClient)=>Promise<T>, conflictMessage:string):Promise<T> {
    const client=await this.pool.connect();
    let transaction=false;
    try {
      await client.query('BEGIN'); transaction=true;
      const result=await work(client);
      await client.query('COMMIT'); transaction=false;
      return result;
    } catch(e) {
      if (transaction) await client.query('ROLLBACK');
      if (isConflict(e)) throw new HttpError(409,conflictMessage);
      throw e;
    } finally { client.release(); }
  }
  async saveFruit(id:string|null, f:FruitInput) {
    return this.inTransaction(client=>this.saveFruitInTransaction(client,id,f),'This fruit already exists in that variety.');
  }
  async saveFruitInTransaction(client:PoolClient,id:string|null,f:FruitInput) {
    let varietyId='';
    if (id) {
      const old = await client.query('SELECT variety_id FROM fruits WHERE id=$1 AND catalog_visible',[id]);
      if (!old.rowCount) throw new HttpError(404,'Fruit not found.');
      varietyId=old.rows[0].variety_id;
    }
    if (f.varietyName || !id) varietyId=await this.resolveVariety(client,f.varietyName || f.name);
    await client.query('SELECT id FROM fruit_varieties WHERE id=$1 FOR UPDATE',[varietyId]);
    const base=await client.query(
      `SELECT f.id,f.unit FROM fruits f JOIN fruit_varieties c ON c.id=f.variety_id
       WHERE f.variety_id=$1 AND f.catalog_visible ORDER BY
       CASE WHEN lower(btrim(f.name))=lower(btrim(c.name)) THEN 0
         WHEN EXISTS (SELECT 1 FROM unnest(c.aliases) a WHERE lower(btrim(a))=lower(btrim(f.name))) THEN 1 ELSE 2 END,
       f.created_at,f.id LIMIT 1`,[varietyId]);
    const isBase=Boolean(id && base.rows[0]?.id===id.toLowerCase());
    const unit=base.rowCount && !isBase ? base.rows[0].unit : f.unit;
    const duplicate=await client.query(
      `SELECT f.id FROM fruits f JOIN fruit_varieties c ON c.id=f.variety_id
       WHERE f.variety_id=$1 AND f.catalog_visible AND ($3::uuid IS NULL OR f.id<>$3::uuid)
         AND (lower(btrim(f.name))=lower(btrim($2)) OR (
           (lower(btrim(c.name))=lower(btrim($2)) OR EXISTS (SELECT 1 FROM unnest(c.aliases) a WHERE lower(btrim(a))=lower(btrim($2))))
           AND (lower(btrim(f.name))=lower(btrim(c.name)) OR EXISTS (SELECT 1 FROM unnest(c.aliases) a WHERE lower(btrim(a))=lower(btrim(f.name))))
         )) LIMIT 1`,[varietyId,f.name,id]);
    if (duplicate.rowCount) throw new HttpError(409,'This fruit already exists in that variety.');
    let saved;
    if (id) {
      saved=await client.query('UPDATE fruits SET name=$2,unit=$3,photo=COALESCE($4,photo),variety_id=$5 WHERE id=$1 RETURNING id',
        [id,f.name,unit,f.photo ?? null,varietyId]);
    } else {
      saved=await client.query('INSERT INTO fruits (name,unit,photo,variety_id) VALUES ($1,$2,$3,$4) RETURNING id',
        [f.name,unit,f.photo || '',varietyId]);
    }
    if (isBase) {
      await client.query('UPDATE fruits SET unit=$2 WHERE variety_id=$1',[varietyId,unit]);
    }
    const result=await client.query(fruitSelect+' WHERE f.id=$1',[saved.rows[0].id]);
    return fruit(result.rows[0]);
  }
  async createFruit(f:FruitInput) { return this.saveFruit(null,f); }
  async updateFruit(id:string,f:FruitInput) { return this.saveFruit(id,f); }
  async updateFruitGroup(id:string,input:FruitGroupInput) {
    return this.inTransaction(client=>this.updateFruitGroupInTransaction(client,id,input),'This fruit already exists.');
  }
  async updateFruitGroupInTransaction(client:PoolClient,id:string,input:FruitGroupInput) {
    const group=await client.query('SELECT * FROM fruit_varieties WHERE id=$1 FOR UPDATE',[id]);
    if (!group.rowCount) throw new HttpError(404,'Fruit not found.');
    const old=group.rows[0];
    const conflict=await client.query(
      'SELECT id FROM fruit_varieties c WHERE id<>$1 AND (lower(btrim(name))=lower(btrim($2)) OR EXISTS (SELECT 1 FROM unnest(c.aliases) a WHERE lower(btrim(a))=lower(btrim($2)))) LIMIT 1',
      [id,input.name]);
    if (conflict.rowCount) throw new HttpError(409,'This fruit already exists.');
    const base=await client.query(
      'SELECT id FROM fruits f WHERE variety_id=$1 AND catalog_visible AND (lower(btrim(f.name))=lower(btrim($2)) OR EXISTS (SELECT 1 FROM unnest($3::text[]) a WHERE lower(btrim(a))=lower(btrim(f.name)))) ORDER BY (lower(btrim(f.name))=lower(btrim($2))) DESC,created_at,id LIMIT 1',
      [id,old.name,old.aliases]);
    await client.query('UPDATE fruit_varieties SET name=$2,is_common=$3 WHERE id=$1',[id,input.name,input.isCommon ?? old.is_common]);
    let fruitId;
    if (base.rowCount) {
      fruitId=base.rows[0].id;
      await client.query('UPDATE fruits SET name=$2,unit=$3,photo=COALESCE($4,photo) WHERE id=$1',
        [fruitId,input.name,input.unit,input.photo ?? null]);
    } else {
      const created=await client.query('INSERT INTO fruits (variety_id,name,unit,photo) VALUES ($1,$2,$3,$4) RETURNING id',
        [id,input.name,input.unit,input.photo || '']);
      fruitId=created.rows[0].id;
    }
    await client.query('UPDATE fruits SET unit=$2 WHERE variety_id=$1',[id,input.unit]);
    const result=await client.query(fruitSelect+' WHERE f.id=$1',[fruitId]);
    return fruit(result.rows[0]);
  }
  async saveFruitEditor(input:FruitEditorInput) {
    return this.inTransaction(async client=>{
      const base=input.id
        ? await this.updateFruitGroupInTransaction(client,input.id,input)
        : await this.saveFruitInTransaction(client,null,{name:input.name,unit:input.unit,photo:input.photo,varietyName:input.name});
      if (!input.id && input.isCommon===false) {
        await client.query('UPDATE fruit_varieties SET is_common=false WHERE id=$1',[base.varietyId]);
      }
      if (input.deletedVarietyIds?.length) {
        if (input.deletedVarietyIds.includes(base.id)) throw new HttpError(400,'The regular fruit cannot be deleted.');
        const deleted=await client.query(
          'UPDATE fruits SET catalog_visible=false WHERE id=ANY($1::uuid[]) AND variety_id=$2 AND catalog_visible RETURNING id',
          [input.deletedVarietyIds,base.varietyId]);
        if (deleted.rowCount!==input.deletedVarietyIds.length) throw new HttpError(400,'Invalid variety for this fruit.');
      }
      const reserved=[base.varietyName,...base.varietyAliases].map(n=>n.trim().toLowerCase());
      for (const variety of input.varieties) {
        if (reserved.includes(variety.name.toLowerCase())) throw new HttpError(400,'Regular is already available.');
        if (variety.id) {
          const existing=await client.query('SELECT id FROM fruits WHERE id=$1 AND variety_id=$2 AND catalog_visible',[variety.id,base.varietyId]);
          if (!existing.rowCount || variety.id===base.id) throw new HttpError(400,'Invalid variety for this fruit.');
          await this.saveFruitInTransaction(client,variety.id,{name:variety.name,unit:input.unit});
        } else {
          await this.saveFruitInTransaction(client,null,{name:variety.name,unit:input.unit,varietyName:base.varietyName});
        }
      }
      const result=await client.query(fruitSelect+' WHERE f.id=$1',[base.id]);
      return fruit(result.rows[0]);
    },'This fruit or variety already exists.');
  }
  async getShop() {
    const r = await this.pool.query('SELECT * FROM shop WHERE id=1');
    return shop(r.rows[0]);
  }
  async updateShop(s:Shop) {
    const r = await this.pool.query('UPDATE shop SET name=$1,vendor=$2,address=$3,phone=$4,signature=$5 WHERE id=1 RETURNING *',
      [s.name,s.vendor,s.address,s.phone,s.signature]);
    return shop(r.rows[0]);
  }
  async existingBill(id:string, input:BillInput, client:Executor):Promise<Bill> {
    const bill = await this.getBill(id, client);
    const matches = bill.customer === input.customer && bill.items.length === input.items.length &&
      bill.items.every((line, n) => {
        const item = input.items[n];
        return line.fruitId === item.fruitId.toLowerCase() && line.quantity === item.quantity &&
          line.unit === item.unit && line.rate === item.rate;
      });
    if (!matches) throw new HttpError(409, 'This submission ID was already used for a different bill.');
    return bill;
  }
  async createBill(input:BillInput):Promise<Bill> {
    const client = await this.pool.connect();
    let inTransaction = false;
    try {
      await client.query('BEGIN');
      inTransaction = true;
      const old = await client.query('SELECT id FROM bills WHERE request_id=$1', [input.requestId]);
      if (old.rowCount) {
        await client.query('COMMIT'); inTransaction = false;
        return await this.existingBill(old.rows[0].id, input, client);
      }
      const fruits = await client.query(fruitSelect + ' WHERE f.id = ANY($1::uuid[]) AND f.catalog_visible FOR SHARE OF f', [input.items.map(i => i.fruitId)]);
      const byId = new Map(fruits.rows.map(f => [f.id, f]));
      if (input.items.some(i => !byId.has(i.fruitId.toLowerCase()))) throw new HttpError(400, 'A selected fruit no longer exists.');
      const s = await client.query('SELECT * FROM shop WHERE id=1');
      const issuedAt=this.now(), date=businessDate(issuedAt), year=Number(date.slice(0,4));
      const counter=await client.query(
        `INSERT INTO bill_year_counters (year,last_number) VALUES ($1,1)
         ON CONFLICT (year) DO UPDATE SET last_number=bill_year_counters.last_number+1
         WHERE bill_year_counters.last_number<999999 RETURNING last_number`,[year]);
      if (!counter.rowCount) throw new HttpError(409,'The bill number limit for this year has been reached.');
      const id='RS'+date.slice(2,4)+String(counter.rows[0].last_number).padStart(6,'0');
      const inserted = await client.query(
        'INSERT INTO bills (id,customer,total_paise,shop_snapshot,business_date,request_id,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (request_id) DO NOTHING RETURNING id',
        [id,input.customer,input.totalPaise,JSON.stringify(shop(s.rows[0])),date,input.requestId,issuedAt.toISOString()]);
      if (!inserted.rowCount) {
        const existing = await client.query('SELECT id FROM bills WHERE request_id=$1', [input.requestId]);
        await client.query('ROLLBACK'); inTransaction = false;
        return await this.existingBill(existing.rows[0].id, input, client);
      }
      for (const [position, i] of input.items.entries()) {
        const selected=byId.get(i.fruitId.toLowerCase());
        const regular=[selected.variety_name,...selected.variety_aliases].some(n=>
          n.trim().toLowerCase()===selected.name.trim().toLowerCase());
        const invoiceName=regular?selected.variety_name:selected.name;
        await client.query('INSERT INTO bill_items (bill_id,position,fruit_id,fruit_name,quantity,unit,rate_paise,amount_paise,variety_name) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
          [id,position,i.fruitId,invoiceName,i.quantity,i.unit,Math.round(Number(i.rate)*100),i.amountPaise,selected.variety_name]);
      }
      await client.query('COMMIT'); inTransaction = false;
      return await this.getBill(id, client);
    } catch (e) {
      if (inTransaction) await client.query('ROLLBACK');
      throw e;
    } finally { client.release(); }
  }
  async getBill(id:string, executor:Executor = this.pool):Promise<Bill> {
    const r = await executor.query('SELECT ' + billColumns + ' FROM bills WHERE id=$1', [id]);
    if (!r.rowCount) throw new HttpError(404, 'Bill not found.');
    const lines = await executor.query('SELECT * FROM bill_items WHERE bill_id=$1 ORDER BY position', [id]);
    return { ...summary(r.rows[0]), shop: r.rows[0].shop_snapshot, items: lines.rows.map(i => ({
      fruitId: i.fruit_id, name: i.fruit_name, ...(i.variety_name ? {varietyName:i.variety_name} : {}), quantity: String(Number(i.quantity)), unit: i.unit,
      rate: moneyString(Number(i.rate_paise)), amount: moneyString(Number(i.amount_paise))
    })) };
  }
  async setBillArchived(id:string, archived:boolean):Promise<Bill> {
    const result=await this.pool.query(
      'UPDATE bills SET archived_at=CASE WHEN $2::boolean THEN COALESCE(archived_at,$3::timestamptz) ELSE NULL END WHERE id=$1 RETURNING id',
      [id,archived,this.now().toISOString()]);
    if (!result.rowCount) throw new HttpError(404,'Bill not found.');
    return this.getBill(id);
  }
  async listBills({ q, from, to, status='all', minPaise, maxPaise, sort='newest', limit, offset }:BillQuery) {
    const where = "($1 = '' OR strpos(lower(id),lower($1)) > 0 OR strpos(lower(customer),lower($1)) > 0) AND ($2::date IS NULL OR business_date >= $2::date) AND ($3::date IS NULL OR business_date <= $3::date) AND ($4::text='all' OR ($4='active' AND archived_at IS NULL) OR ($4='archived' AND archived_at IS NOT NULL)) AND ($5::bigint IS NULL OR total_paise >= $5::bigint) AND ($6::bigint IS NULL OR total_paise <= $6::bigint)";
    const orders = {newest:'created_at DESC, id DESC',oldest:'created_at ASC, id ASC',
      highest:'total_paise DESC, created_at DESC, id DESC',lowest:'total_paise ASC, created_at DESC, id DESC'};
    const args = [q,from || null,to || null,status,minPaise ?? null,maxPaise ?? null];
    const [rows, count] = await Promise.all([
      this.pool.query('SELECT ' + billColumns + ' FROM bills WHERE ' + where + ' ORDER BY '+orders[sort]+' LIMIT $7 OFFSET $8', [...args,limit,offset]),
      this.pool.query('SELECT count(*) AS n FROM bills WHERE ' + where, args)
    ]);
    return { items: rows.rows.map(summary), total: Number(count.rows[0].n) };
  }
  async sales(from:string, to:string, includeArchived=false) {
    const args = [from,to,includeArchived];
    const filter='b.business_date BETWEEN $1::date AND $2::date AND ($3::boolean OR b.archived_at IS NULL)';
    const client=await this.pool.connect();
    let transaction=false;
    try {
      // Keep every part of the report on the same snapshot as new bills arrive.
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY'); transaction=true;
      const totals=await client.query('SELECT count(*) AS bills, COALESCE(sum(b.total_paise),0) AS total, count(DISTINCT lower(btrim(b.customer))) AS customers FROM bills b WHERE '+filter, args);
      const daily=await client.query("SELECT to_char(b.business_date,'YYYY-MM-DD') AS date, count(*) AS bills, sum(b.total_paise) AS total FROM bills b WHERE "+filter+' GROUP BY b.business_date ORDER BY b.business_date', args);
      const fruitRows=await client.query('SELECT i.fruit_name AS name, i.variety_name, i.unit, sum(i.quantity) AS quantity, sum(i.amount_paise) AS total FROM bill_items i JOIN bills b ON b.id=i.bill_id WHERE '+filter+' GROUP BY i.fruit_name,i.variety_name,i.unit ORDER BY sum(i.amount_paise) DESC', args);
      const customers=await client.query('SELECT min(btrim(b.customer)) AS name, sum(b.total_paise) AS total FROM bills b WHERE '+filter+' GROUP BY lower(btrim(b.customer)) ORDER BY sum(b.total_paise) DESC, min(btrim(b.customer)) LIMIT 10', args);
      await client.query('COMMIT'); transaction=false;
      const t=totals.rows[0];
      return { from,to,includeArchived, total: moneyString(Number(t.total)), bills: Number(t.bills), customers: Number(t.customers),
        daily: daily.rows.map(r => ({ date:r.date,bills:Number(r.bills),total:moneyString(Number(r.total)) })),
        fruits: fruitRows.rows.map(r => ({ name:r.name,varietyName:r.variety_name || '',unit:r.unit,quantity:String(Number(r.quantity)),total:moneyString(Number(r.total)) })),
        customersList: customers.rows.map(r => ({ name:r.name,total:moneyString(Number(r.total)) })) };
    } catch(e) {
      if (transaction) await client.query('ROLLBACK');
      throw e;
    } finally { client.release(); }
  }
}
