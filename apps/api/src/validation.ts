import { calculateLine, isBillId, PAYMENT_METHODS, UNITS } from '@fruit/billing';
import type {
  BillInput,
  BillLineInput,
  CustomerBillInput,
  CustomerInput,
  FruitEditorInput,
  FruitGroupInput,
  FruitInput,
  PaymentInput,
  PaymentMethod,
  Shop,
} from './domain.ts';

export class HttpError extends Error {
  status:number;
  constructor(status:number, message:string) { super(message); this.status=status; }
}
export function bad(message:string):never { throw new HttpError(400,message); }
function objectField(value:unknown):Record<string,unknown> {
  if (!value || typeof value!=='object' || Array.isArray(value)) bad('Invalid request body.');
  return value as Record<string,unknown>;
}
export function textField(value:unknown, label:string, max:number, required=false):string {
  if (typeof value!=='string') { if (value==null && !required) return ''; bad(label+' is required.'); }
  const s=value.trim();
  if ((required && !s) || s.length>max) bad(label+' is required or too long.');
  return s;
}
export function imageField(value:unknown):string {
  if (value==null || value==='') return '';
  if (typeof value!=='string' || value.length>1500000 || !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    bad('Use a PNG or JPEG image under 1 MB.');
  }
  return value;
}
export function uuid(value:unknown, label='ID'):string {
  if (typeof value!=='string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) bad(label+' is invalid.');
  return value;
}
export function unitField(value:unknown):string {
  if (typeof value!=='string' || !UNITS.includes(value)) bad('Choose a valid unit.');
  return value;
}
export function fruitInput(value:unknown={}):FruitInput {
  const body=objectField(value);
  return { name:textField(body.name,'Fruit name',100,true), unit:unitField(body.unit),
    ...(body.varietyName!==undefined ? {varietyName:textField(body.varietyName,'Variety',100,true)} : {}),
    ...(body.photo!==undefined ? {photo:imageField(body.photo)} : {}) };
}
export function fruitGroupInput(value:unknown={}):FruitGroupInput {
  const body=objectField(value), input=fruitInput(body);
  if (body.isCommon!==undefined && typeof body.isCommon!=='boolean') bad('Invalid fruit visibility.');
  return {name:input.name,unit:input.unit,...(input.photo!==undefined ? {photo:input.photo} : {}),
    ...(body.isCommon!==undefined ? {isCommon:body.isCommon} : {})};
}
export function fruitEditorInput(value:unknown={}):FruitEditorInput {
  const body=objectField(value), base=fruitGroupInput(body);
  const id=body.id===undefined ? undefined : uuid(body.id,'Fruit group ID');
  if (!Array.isArray(body.varieties) || body.varieties.length>100) bad('Choose up to 100 varieties.');
  const ids=new Set<string>(), names=new Set<string>();
  const varieties=body.varieties.map((value:unknown)=>{
    const c=objectField(value);
    const varietyId=c.id===undefined ? undefined : uuid(c.id,'Variety ID');
    const name=textField(c.name,'Variety name',100,true), key=name.toLowerCase();
    if (key==='regular' || names.has(key) || (varietyId && (!id || ids.has(varietyId.toLowerCase())))) bad('Duplicate or invalid variety.');
    names.add(key); if (varietyId) ids.add(varietyId.toLowerCase());
    return { ...(varietyId ? {id:varietyId.toLowerCase()} : {}), name };
  });
  let deletedVarietyIds:string[]|undefined;
  if (body.deletedVarietyIds!==undefined) {
    if (!Array.isArray(body.deletedVarietyIds) || body.deletedVarietyIds.length>100 || (!id && body.deletedVarietyIds.length)) bad('Invalid deleted varieties.');
    const deleted=new Set<string>();
    deletedVarietyIds=body.deletedVarietyIds.map((value:unknown)=>{
      const varietyId=uuid(value,'Variety ID').toLowerCase();
      if (ids.has(varietyId) || deleted.has(varietyId)) bad('Duplicate or invalid variety.');
      deleted.add(varietyId);
      return varietyId;
    });
  }
  return {...base, ...(id ? {id} : {}), varieties, ...(deletedVarietyIds ? {deletedVarietyIds} : {})};
}
export function shopInput(value:unknown={}):Shop {
  const body=objectField(value);
  return {name:textField(body.name,'Shop name',150,true), vendor:textField(body.vendor,'Vendor',150),
    address:textField(body.address,'Address',500), phone:textField(body.phone,'Phone',40), signature:imageField(body.signature)};
}
export function billItemsInput(value:unknown):{items:BillLineInput[]; totalPaise:number} {
  if (!Array.isArray(value) || !value.length || value.length>100) bad('Add between 1 and 100 items.');
  let totalPaise=0;
  const items=value.map((entry:unknown)=>{
    const item=objectField(entry);
    const fruitId=uuid(item.fruitId,'Fruit ID'), unit=unitField(item.unit);
    if ((typeof item.quantity!=='string' && typeof item.quantity!=='number') ||
        (typeof item.rate!=='string' && typeof item.rate!=='number')) bad('Enter a valid quantity and rate.');
    let line:ReturnType<typeof calculateLine>;
    try { line=calculateLine(item.quantity,item.rate); } catch(e) { bad(e instanceof Error ? e.message : 'Invalid bill item.'); }
    totalPaise+=line.amountPaise;
    if (totalPaise>9000000000000) bad('Bill total is too large.');
    return {fruitId,unit,...line};
  });
  return {items,totalPaise};
}
function optionalInitialPayment(body: Record<string, unknown>): {
  initialPaymentPaise?: number;
  markPaid?: boolean;
  paymentMethod?: PaymentMethod;
  paymentNote?: string;
} {
  let markPaid: boolean | undefined;
  if (body.markPaid !== undefined) {
    if (typeof body.markPaid !== 'boolean') bad('markPaid must be a boolean.');
    markPaid = body.markPaid;
  }
  if (body.paymentStatus !== undefined) {
    if (body.paymentStatus !== 'unpaid' && body.paymentStatus !== 'paid' && body.paymentStatus !== 'partial') {
      bad('Invalid payment status.');
    }
    if (body.paymentStatus === 'paid') markPaid = true;
    else if (body.paymentStatus === 'unpaid') markPaid = false;
  }
  let initialPaymentPaise: number | undefined;
  if (body.initialPayment !== undefined && body.initialPayment !== null && body.initialPayment !== '') {
    const raw = typeof body.initialPayment === 'number' ? String(body.initialPayment) : body.initialPayment;
    if (typeof raw !== 'string' || !/^\d{1,11}(?:\.\d{1,2})?$/.test(raw.trim())) {
      bad('Enter a valid initial payment amount with up to two decimal places.');
    }
    const [whole, fraction = ''] = raw.trim().split('.');
    const paise = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
    if (paise < 0 || paise > 9000000000000) bad('Initial payment amount is out of range.');
    if (paise > 0) initialPaymentPaise = paise;
  }
  const methodRaw = body.paymentMethod === undefined ? 'cash' : body.paymentMethod;
  if (typeof methodRaw !== 'string' || !PAYMENT_METHODS.includes(methodRaw)) bad('Choose a valid payment method.');
  const paymentNote = textField(body.paymentNote, 'Payment note', 250);
  if (markPaid || initialPaymentPaise !== undefined) {
    return {
      ...(markPaid !== undefined ? { markPaid } : {}),
      ...(initialPaymentPaise !== undefined ? { initialPaymentPaise } : {}),
      paymentMethod: methodRaw as PaymentMethod,
      paymentNote,
    };
  }
  return {};
}
export function billInput(value:unknown={}):BillInput {
  const body=objectField(value);
  const customer=textField(body.customer,'Customer name',150,true);
  const requestId=uuid(body.requestId,'Request ID');
  const {items,totalPaise}=billItemsInput(body.items);
  return {customer,requestId,items,totalPaise,...optionalInitialPayment(body)};
}
export function customerInput(value:unknown={}):CustomerInput {
  const body=objectField(value);
  return {
    name:textField(body.name,'Customer name',150,true),
    address:textField(body.address,'Address',500),
    phone:textField(body.phone,'Phone number',40),
  };
}
export function customerBillInput(value:unknown={}):CustomerBillInput {
  const body=objectField(value);
  const requestId=uuid(body.requestId,'Request ID');
  const {items,totalPaise}=billItemsInput(body.items);
  let baseBillId: string | undefined;
  if (body.baseBillId !== undefined && body.baseBillId !== null && body.baseBillId !== '') {
    if (typeof body.baseBillId !== 'string' || !isBillId(body.baseBillId.trim())) bad('Invalid base bill ID.');
    baseBillId = body.baseBillId.trim();
  }
  if (body.startNewChain !== undefined && typeof body.startNewChain !== 'boolean') {
    bad('startNewChain must be a boolean.');
  }
  if (baseBillId && body.startNewChain) {
    bad('Choose either an existing bill ID to version or a new separate bill.');
  }
  return {
    requestId,
    items,
    itemsTotalPaise:totalPaise,
    ...(baseBillId ? { baseBillId } : {}),
    ...(body.startNewChain ? { startNewChain: true } : {}),
    ...optionalInitialPayment(body),
  };
}
export function associateBillInput(value:unknown={}):string {
  const body=objectField(value);
  const billId=typeof body.billId==='string'?body.billId.trim():'';
  if (!isBillId(billId)) bad('Enter a valid RS bill ID.');
  return billId;
}
export function paymentInput(value:unknown={}):PaymentInput {
  const body=objectField(value);
  const raw=typeof body.amount==='number'?String(body.amount):body.amount;
  if (typeof raw!=='string' || !/^\d{1,11}(?:\.\d{1,2})?$/.test(raw.trim())) {
    bad('Enter a valid payment amount with up to two decimal places.');
  }
  const [whole,fraction='']=raw.trim().split('.');
  const amountPaise=Number(whole)*100+Number(fraction.padEnd(2,'0'));
  if (amountPaise<=0 || amountPaise>9000000000000) bad('Payment amount must be greater than zero.');
  const method=(body.method===undefined?'cash':body.method);
  if (typeof method!=='string' || !PAYMENT_METHODS.includes(method)) bad('Choose a valid payment method.');
  const note=textField(body.note,'Payment note',250);
  const requestId=body.requestId===undefined?undefined:uuid(body.requestId,'Request ID');
  return {amountPaise,method:method as PaymentMethod,note,...(requestId?{requestId}:{})};
}
export function dateField(value:unknown,label:string):string {
  if (typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      !Number.isFinite(Date.parse(value+'T00:00:00Z')) ||
      new Date(value+'T00:00:00Z').toISOString().slice(0,10)!==value) bad(label+' must be a valid YYYY-MM-DD date.');
  return value;
}
export function dateRange(from?:string,to?:string):void {
  if (from) dateField(from,'From');
  if (to) dateField(to,'To');
  if (from && to && from>to) bad('From must be before or equal to To.');
}
export function billAmountBound(value:unknown):number|undefined {
  if (value===undefined) return undefined;
  if (typeof value!=='string' || !/^\d{1,11}(?:\.\d{1,2})?$/.test(value)) bad('Use a valid bill amount with up to two decimal places.');
  const [whole,fraction='']=value.split('.');
  const paise=Number(whole)*100+Number(fraction.padEnd(2,'0'));
  if (paise>9000000000000) bad('Bill amount is too large.');
  return paise;
}
export function archiveInput(value:unknown):boolean {
  const body=objectField(value);
  if (typeof body.archived!=='boolean') bad('Archived must be a boolean.');
  return body.archived;
}
export function loginInput(value:unknown={}):{email:string; password:string} {
  const body=objectField(value);
  const email=typeof body.email==='string'?body.email.trim().toLowerCase():'';
  const password=typeof body.password==='string'?body.password:'';
  if (!email || email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password || password.length>200) {
    bad('Enter a valid email and password.');
  }
  return {email,password};
}
export function changePasswordInput(value:unknown={}):{currentPassword:string; newPassword:string} {
  const body=objectField(value);
  const currentPassword=typeof body.currentPassword==='string'?body.currentPassword:'';
  const newPassword=typeof body.newPassword==='string'?body.newPassword:'';
  if (!currentPassword || currentPassword.length>200) bad('Current password is required.');
  if (newPassword.length<10 || newPassword.length>200) bad('New password must be at least 10 characters.');
  return {currentPassword,newPassword};
}
