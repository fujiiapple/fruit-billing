import { api } from '../lib/api-client';
import { cacheMutation } from '../lib/resource-cache';

export type Fruit = { id: string; name: string; unit: string; photo: string; varietyId:string; varietyName:string; varietyAliases:string[]; varietyCommon:boolean };
export type Shop = { name: string; vendor: string; address: string; phone: string; signature: string };
export type BillSummary = { id: string; customer: string; total: string; date: string; createdAt: string; archivedAt:string|null };
export type BillItem = { fruitId: string; name: string; varietyName?:string; quantity: string; unit: string; rate: string; amount: string };
export type Bill = BillSummary & { shop: Shop; items: BillItem[] };
export type BillPage = { items: BillSummary[]; total: number };
export type Sales = {
  from: string; to: string; includeArchived:boolean; total: string; bills: number; customers: number;
  daily: { date: string; bills:number; total: string }[];
  fruits: { name: string; varietyName?:string; unit: string; quantity: string; total: string }[];
  customersList: { name: string; total: string }[];
};
export async function write<T>(path: string, method: string, body: unknown) {
  const result=await api<T>(path,{method,body:JSON.stringify(body)});
  cacheMutation(path,method,result);
  return result;
}
export { formatBillDate as displayDate } from '@fruit/billing';
export function offsetDate(date: string, days: number) {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0,10);
}
