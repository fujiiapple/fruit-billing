import { Elysia } from 'elysia';
import type { BillingRepository } from './repository.ts';
import { HttpError, bad, fruitInput, fruitGroupInput, fruitEditorInput, shopInput, billInput, uuid, dateRange } from './validation.ts';
import { invoicePdf } from './pdf.ts';

export function createApp(repo:BillingRepository) {
  return new Elysia()
    .onRequest(({request,set})=>{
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
    .patch('/api/fruit-categories/:id',({params,body})=>repo.updateFruitGroup(uuid(params.id),fruitGroupInput(body)))
    .patch('/api/fruits/:id',({params,body})=>repo.updateFruit(uuid(params.id),fruitInput(body)))
    .get('/api/shop',()=>repo.getShop())
    .patch('/api/shop',({body})=>repo.updateShop(shopInput(body)))
    .get('/api/bills',({query})=>{
      const {q='',from,to,limit='30',offset='0'}=query;
      if (typeof q!=='string' || q.length>150) bad('Search is too long.');
      if ((from!==undefined && typeof from!=='string') || (to!==undefined && typeof to!=='string')) bad('Invalid date range.');
      dateRange(from,to);
      if (!/^\d+$/.test(String(limit)) || !/^\d+$/.test(String(offset)) || +limit<1 || +limit>100 || +offset>1000000) bad('Invalid pagination.');
      return repo.listBills({q:q.trim(),from,to,limit:+limit,offset:+offset});
    })
    .post('/api/bills',async ({body,set})=>{const result=await repo.createBill(billInput(body)); set.status=201; return result;})
    .get('/api/bills/:id/pdf',async ({params})=>{
      if (!/^RS-\d{6,}$/.test(params.id)) throw new HttpError(404,'Bill not found.');
      const bill=await repo.getBill(params.id), pdf=await invoicePdf(bill);
      return new Response(new Uint8Array(pdf),{headers:{'content-type':'application/pdf',
        'content-disposition':'attachment; filename="'+bill.id+'.pdf"'}});
    })
    .get('/api/bills/:id',({params})=>{
      if (!/^RS-\d{6,}$/.test(params.id)) throw new HttpError(404,'Bill not found.');
      return repo.getBill(params.id);
    })
    .get('/api/reports/sales',({query})=>{
      const {from,to}=query;
      if (!from || !to) bad('Choose a start and end date.');
      dateRange(from,to); return repo.sales(from,to);
    });
}
