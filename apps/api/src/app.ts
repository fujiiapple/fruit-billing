import { Elysia } from 'elysia';
import { isBillId, invoicePdfFilename, PAYMENT_METHODS } from '@fruit/billing';
import type { BillingRepository } from './repository.ts';
import type { PaymentMethod } from './domain.ts';
import {
  AuthService,
  buildClearSessionCookie,
  buildSessionCookie,
  clientIp,
  isSecureRequest,
  type SessionContext,
} from './auth.ts';
import { HttpError, bad, fruitInput, fruitGroupInput, fruitEditorInput, shopInput, billInput, customerInput, customerBillInput, associateBillInput, paymentInput, loginInput, changePasswordInput, uuid, dateRange, archiveInput, billAmountBound } from './validation.ts';
import { invoicePdf } from './pdf.ts';
import { reportPeriodRange } from './report-period.ts';

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
  'access-control-allow-headers': '*',
  'access-control-expose-headers': 'Content-Disposition',
  'access-control-max-age': '86400',
};

const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
};

function isPublicRoute(pathname: string, method: string): boolean {
  if (pathname === '/api/health' && method === 'GET') return true;
  if (pathname === '/api/auth/login' && method === 'POST') return true;
  if (pathname === '/api/auth/logout' && method === 'POST') return true;
  return false;
}

export function createApp(repo: BillingRepository, auth: AuthService = new AuthService(repo.prisma)) {
  const sessions = new WeakMap<Request, SessionContext>();
  function requireAdmin(request: Request) {
    const session = sessions.get(request);
    if (!session) throw new HttpError(401, 'Please sign in to continue.');
    if (session.user.role !== 'admin') {
      throw new HttpError(403, 'Admin permission is required for this action.');
    }
    return session;
  }
  return new Elysia()
    .onRequest(async ({ request, set }) => {
      const requestedHeaders = request.headers.get('access-control-request-headers');
      const corsHeaders = requestedHeaders
        ? { ...CORS_HEADERS, 'access-control-allow-headers': requestedHeaders }
        : CORS_HEADERS;
      Object.assign(set.headers, SECURITY_HEADERS, corsHeaders);
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...SECURITY_HEADERS, ...corsHeaders } });
      const length = Number(request.headers.get('content-length') || 0);
      if (length > 2 * 1024 * 1024) { set.status = 413; return { error: 'Request is too large.' }; }

      const pathname = new URL(request.url).pathname;
      if (pathname.startsWith('/api/auth/')) set.headers['cache-control'] = 'no-store';
      if (pathname.startsWith('/api/') && !isPublicRoute(pathname, request.method)) {
        const session = await auth.authenticate(request);
        if (!session) {
          set.status = 401;
          set.headers['cache-control'] = 'no-store';
          return { error: 'Please sign in to continue.' };
        }
        sessions.set(request, session);
      }
    })
    .onError(({ error, code, set }) => {
      if (error instanceof HttpError) { set.status = error.status; return { error: error.message }; }
      if (code === 'PARSE') { set.status = 400; return { error: 'Invalid request body.' }; }
      if (code === 'NOT_FOUND') { set.status = 404; return { error: 'Route not found.' }; }
      console.error(error);
      set.status = 500; return { error: 'Something went wrong. Please try again.' };
    })
    .get('/api/health', () => ({ status: 'ok' }))
    .post('/api/auth/login', async ({ body, request, set }) => {
      const { email, password } = loginInput(body);
      const result = await auth.login(email, password, {
        ip: clientIp(request),
        userAgent: request.headers.get('user-agent') || '',
      });
      set.headers['cache-control'] = 'no-store';
      set.headers['set-cookie'] = buildSessionCookie(result.token, isSecureRequest(request));
      return result;
    })
    .post('/api/auth/logout', async ({ request, set }) => {
      await auth.logout(request);
      set.headers['cache-control'] = 'no-store';
      set.headers['set-cookie'] = buildClearSessionCookie(isSecureRequest(request));
      return { ok: true };
    })
    .get('/api/auth/me', ({ request, set }) => {
      set.headers['cache-control'] = 'no-store';
      const session = sessions.get(request);
      if (!session) throw new HttpError(401, 'Please sign in to continue.');
      return { user: session.user, expiresAt: session.expiresAt };
    })
    .post('/api/auth/change-password', async ({ body, request, set }) => {
      set.headers['cache-control'] = 'no-store';
      const session = sessions.get(request);
      if (!session) throw new HttpError(401, 'Please sign in to continue.');
      const { currentPassword, newPassword } = changePasswordInput(body);
      return auth.changePassword(session, currentPassword, newPassword);
    })
    .get('/api/fruits',()=>repo.listFruits())
    .post('/api/fruit-editor',async ({body,set})=>{const result=await repo.saveFruitEditor(fruitEditorInput(body)); set.status=201; return result;})
    .post('/api/fruits',async ({body,set})=>{const result=await repo.createFruit(fruitInput(body)); set.status=201; return result;})
    .patch('/api/fruit-varieties/:id',({params,body})=>repo.updateFruitGroup(uuid(params.id),fruitGroupInput(body)))
    .patch('/api/fruits/:id',({params,body})=>repo.updateFruit(uuid(params.id),fruitInput(body)))
    .get('/api/shop',()=>repo.getShop())
    .patch('/api/shop',({body})=>repo.updateShop(shopInput(body)))
    .get('/api/customers',({query})=>{
      const {q='',limit='50',offset='0'}=query;
      if (typeof q!=='string' || q.length>150) bad('Search is too long.');
      if (!/^\d+$/.test(String(limit)) || !/^\d+$/.test(String(offset)) || +limit<1 || +limit>100 || +offset>1000000) bad('Invalid pagination.');
      return repo.listCustomers({q:q.trim(),limit:+limit,offset:+offset});
    })
    .post('/api/customers',async ({body,set})=>{const result=await repo.createCustomer(customerInput(body)); set.status=201; return result;})
    .get('/api/customers/:id',({params})=>repo.getCustomer(uuid(params.id,'Customer ID')))
    .patch('/api/customers/:id',({params,body,request})=>{
      requireAdmin(request);
      return repo.updateCustomer(uuid(params.id,'Customer ID'),customerInput(body));
    })
    .delete('/api/customers/:id',({params,request})=>{
      requireAdmin(request);
      return repo.deleteCustomer(uuid(params.id,'Customer ID'));
    })
    .post('/api/customers/:id/bills',async ({params,body,set})=>{
      const result=await repo.createCustomerBill(uuid(params.id,'Customer ID'),customerBillInput(body));
      set.status=201;
      return result;
    })
    .post('/api/customers/:id/bills/associate',({params,body})=>
      repo.associateBillToCustomer(uuid(params.id,'Customer ID'),associateBillInput(body)))
    .get('/api/bills',({query})=>{
      const {q='',from,to,status='all',minTotal,maxTotal,sort='newest',latestOnly='true',limit='30',offset='0'}=query;
      if (typeof q!=='string' || q.length>150) bad('Search is too long.');
      if ((from!==undefined && typeof from!=='string') || (to!==undefined && typeof to!=='string')) bad('Invalid date range.');
      dateRange(from,to);
      if (status!=='all' && status!=='active' && status!=='archived') bad('Invalid bill status.');
      if (sort!=='newest' && sort!=='oldest' && sort!=='highest' && sort!=='lowest') bad('Invalid bill sort.');
      if (latestOnly!=='true' && latestOnly!=='false') bad('Invalid version filter.');
      const minPaise=billAmountBound(minTotal), maxPaise=billAmountBound(maxTotal);
      if (minPaise!==undefined && maxPaise!==undefined && minPaise>maxPaise) bad('Minimum amount must not exceed maximum amount.');
      if (!/^\d+$/.test(String(limit)) || !/^\d+$/.test(String(offset)) || +limit<1 || +limit>100 || +offset>1000000) bad('Invalid pagination.');
      return repo.listBills({q:q.trim(),from,to,status,minPaise,maxPaise,sort,latestOnly:latestOnly==='true',limit:+limit,offset:+offset});
    })
    .post('/api/bills',async ({body,set})=>{const result=await repo.createBill(billInput(body)); set.status=201; return result;})
    .get('/api/payments',({query})=>{
      const {q='',customerId,method='all',from,to,limit='50',offset='0'}=query;
      if (typeof q!=='string' || q.length>150) bad('Search is too long.');
      if ((from!==undefined && typeof from!=='string') || (to!==undefined && typeof to!=='string')) bad('Invalid date range.');
      dateRange(from,to);
      if (typeof method!=='string' || (method!=='all' && !PAYMENT_METHODS.includes(method))) bad('Invalid payment method.');
      const validCustomerId=customerId===undefined?undefined:uuid(customerId,'Customer ID');
      if (!/^\d+$/.test(String(limit)) || !/^\d+$/.test(String(offset)) || +limit<1 || +limit>100 || +offset>1000000) bad('Invalid pagination.');
      return repo.listPayments({
        q:q.trim(),
        customerId:validCustomerId,
        method:method as 'all'|PaymentMethod,
        from,
        to,
        limit:+limit,
        offset:+offset,
      });
    })
    .post('/api/bills/:id/payments',async ({params,body,set})=>{
      if (!isBillId(params.id)) throw new HttpError(404,'Bill not found.');
      const result=await repo.recordPayment(params.id,paymentInput(body));
      set.status=201;
      return result;
    })
    .patch('/api/bills/:id/payments/:paymentId',({params,body,request})=>{
      requireAdmin(request);
      if (!isBillId(params.id)) throw new HttpError(404,'Bill not found.');
      return repo.updatePayment(params.id,uuid(params.paymentId,'Payment ID'),paymentInput(body));
    })
    .delete('/api/bills/:id/payments/:paymentId',({params,request})=>{
      requireAdmin(request);
      if (!isBillId(params.id)) throw new HttpError(404,'Bill not found.');
      return repo.deletePayment(params.id,uuid(params.paymentId,'Payment ID'));
    })
    .delete('/api/bills/:id',({params,request})=>{
      requireAdmin(request);
      if (!isBillId(params.id)) throw new HttpError(404,'Bill not found.');
      return repo.deleteBill(params.id);
    })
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
