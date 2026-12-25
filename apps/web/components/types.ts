export type Fruit = { id: string; name: string; unit: string; photo: string; categoryId:string; categoryName:string; categoryAliases:string[]; categoryCommon:boolean };
export type Shop = { name: string; vendor: string; address: string; phone: string; signature: string };
export type BillSummary = { id: string; customer: string; total: string; date: string; createdAt: string };
export type BillItem = { fruitId: string; name: string; categoryName?:string; quantity: string; unit: string; rate: string; amount: string };
export type Bill = BillSummary & { shop: Shop; items: BillItem[] };
export type BillPage = { items: BillSummary[]; total: number };
export type Sales = {
  from: string; to: string; total: string; bills: number; customers: number;
  daily: { date: string; total: string }[];
  fruits: { name: string; categoryName?:string; unit: string; quantity: string; total: string }[];
  customersList: { name: string; total: string }[];
};
export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch('/api' + path, {
    ...options, cache: 'no-store',
    headers: { ...(options?.body ? { 'Content-Type': 'application/json' } : {}), ...options?.headers }
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) throw new Error(data?.error || 'Could not reach the billing service.');
  return data as T;
}
export function write<T>(path: string, method: string, body: unknown) {
  return api<T>(path, { method, body: JSON.stringify(body) });
}
export function displayDate(date: string) {
  if (!date) return '';
  return date.split('-').reverse().join('/');
}
export function offsetDate(date: string, days: number) {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0,10);
}
