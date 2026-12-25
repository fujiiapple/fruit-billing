import { Elysia } from 'elysia';
import { isBillId, invoicePdfFilename } from '@fruit/billing';
import type { BillingRepository } from './repository.ts';
import { HttpError, bad, fruitInput, fruitGroupInput, fruitEditorInput, shopInput, billInput, uuid, dateRange, archiveInput, billAmountBound } from './validation.ts';
import { invoicePdf } from './pdf.ts';
import { reportPeriodRange } from './report-period.ts';

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
  'access-control-allow-headers': '*',
  'access-control-expose-headers': 'Content-Disposition',
  'access-control-max-age': '86400',
};

export function createApp(repo:BillingRepository) {
  return new Elysia()
    .onRequest(({request,set})=>{
      const requestedHeaders=request.headers.get('access-control-request-headers');
      const corsHeaders=requestedHeaders
        ? {...CORS_HEADERS,'access-control-allow-headers':requestedHeaders}
        : CORS_HEADERS;
      Object.assign(set.headers,corsHeaders);
      if (request.method==='OPTIONS') return new Response(null,{status:204,headers:corsHeaders});
      const length=Number(request.headers.get('content-length') || 0);
      if (length>2*1024*1024) { set.status=413; return {error:'Request is too large.'}; }
    })
    .onError(({error,code,set})=>{
      if (error instanceof HttpError) { set.status=error.status; return {error:error.message}; }
      if (code==='PARSE') { set.status=400; return {error:'Invalid request body.'}; }
      if (code==='NOT_FOUND') { set.status=404; return {error:'Route not found.'}; }
      console.error(error);
      set.status=500; return {error:'Something went wrong. Please try again.'};
    })
    .get('/api/health',()=>({status:'ok'}))
    .get('/api/fruits',()=>repo.listFruits())
    .post('/api/fruit-editor',async ({body,set})=>{const result=await repo.saveFruitEditor(fruitEditorInput(body)); set.status=201; return result;})
    .post('/api/fruits',async ({body,set})=>{const result=await repo.createFruit(fruitInput(body)); set.status=201; return result;})
    .patch('/api/fruit-varieties/:id',({params,body})=>repo.updateFruitGroup(uuid(params.id),fruitGroupInput(body)))
    .patch('/api/fruits/:id',({params,body})=>repo.updateFruit(uuid(params.id),fruitInput(body)))
    .get('/api/shop',()=>repo.getShop())
    .patch('/api/shop',({body})=>repo.updateShop(shopInput(body)))
    .get('/api/bills',({query})=>{
      const {q='',from,to,status='all',minTotal,maxTotal,sort='newest',limit='30',offset='0'}=query;
      if (typeof q!=='string' || q.length>150) bad('Search is too long.');
      if ((from!==undefined && typeof from!=='string') || (to!==undefined && typeof to!=='string')) bad('Invalid date range.');
      dateRange(from,to);
      if (status!=='all' && status!=='active' && status!=='archived') bad('Invalid bill status.');
      if (sort!=='newest' && sort!=='oldest' && sort!=='highest' && sort!=='lowest') bad('Invalid bill sort.');
      const minPaise=billAmountBound(minTotal), maxPaise=billAmountBound(maxTotal);
      if (minPaise!==undefined && maxPaise!==undefined && minPaise>maxPaise) bad('Minimum amount must not exceed maximum amount.');
      if (!/^\d+$/.test(String(limit)) || !/^\d+$/.test(String(offset)) || +limit<1 || +limit>100 || +offset>1000000) bad('Invalid pagination.');
      return repo.listBills({q:q.trim(),from,to,status,minPaise,maxPaise,sort,limit:+limit,offset:+offset});
    })
    .post('/api/bills',async ({body,set})=>{const result=await repo.createBill(billInput(body)); set.status=201; return result;})
    .get('/api/bills/:id/pdf',async ({params,query})=>{
      if (!isBillId(params.id)) throw new HttpError(404,'Bill not found.');
      const {action}=query;
      if (action!==undefined && action!=='download' && action!=='share') bad('Invalid PDF action.');
      const bill=await repo.getBill(params.id);
      const pdf=await invoicePdf(bill,action?{kind:action,at:repo.now()}:undefined);
      const filename=invoicePdfFilename(bill.customer,bill.id);
      const encoded=encodeURIComponent(filename).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
      const fallback=filename.replace(/[^\x20-\x7e]/g,'_');
      return new Response(new Uint8Array(pdf),{headers:{'content-type':'application/pdf','cache-control':'private, no-store',
        'content-disposition':'attachment; filename="'+fallback+'"; filename*=UTF-8\'\''+encoded}});
    })
    .get('/api/bills/:id',({params})=>{
      if (!isBillId(params.id)) throw new HttpError(404,'Bill not found.');
      return repo.getBill(params.id);
    })
    .patch('/api/bills/:id/archive',({params,body})=>{
      if (!isBillId(params.id)) throw new HttpError(404,'Bill not found.');
      return repo.setBillArchived(params.id,archiveInput(body));
    })
    .get('/api/reports/sales',({query})=>{
      const {from,to,period,includeArchived}=query;
      if (includeArchived!==undefined && includeArchived!=='true' && includeArchived!=='false') bad('Invalid archive filter.');
      const archived=includeArchived==='true';
      if (period!==undefined) {
        if (from!==undefined || to!==undefined || typeof period!=='string') bad('Choose a period or a date range.');
        const range=reportPeriodRange(period,repo.now());
        return repo.sales(range.from,range.to,archived);
      }
      if (!from || !to) bad('Choose a start and end date.');
      dateRange(from,to); return repo.sales(from,to,archived);
    });
}
