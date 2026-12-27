import { api } from '../lib/api-client';
import { cacheMutation } from '../lib/resource-cache';

export type Fruit = { id: string; name: string; unit: string; photo: string; varietyId: string; varietyName: string; varietyAliases: string[]; varietyCommon: boolean };
export type Shop = { name: string; vendor: string; address: string; phone: string; signature: string };
export type PaymentMethod = 'cash' | 'upi' | 'card' | 'bank' | 'other';
export type PaymentStatus = 'unpaid' | 'partial' | 'paid';
export type Payment = {
  id: string; entryNumber?: number; amount: string; method: PaymentMethod; note: string;
  paidAt: string; paidTillDate?: string; balanceAfter?: string;
};
export type PaymentRecord = Payment & {
  billId: string; baseBillId: string | null; version: number; isLatest: boolean;
  customerId: string | null; customer: string; billTotal: string; billBalance: string;
  paymentStatus: PaymentStatus;
};
export type PaymentPage = { items: PaymentRecord[]; total: number; totalAmount: string };
export type CustomerSnapshot = { name: string; address: string; phone: string };
export type CarriedUnpaidItem = {
  fruitId: string; name: string; varietyName?: string; quantity: string; unit: string;
  rate: string; amount: string; sourceBillId: string; sourceVersion: number; sourceDate: string;
};
export type CarriedUnpaid = {
  fromBillId: string; fromVersion: number; fromDate: string; billTotal: string;
  previousCarried?: string; paid: string; unpaid: string; items: CarriedUnpaidItem[];
};
export type BillVersionSummary = {
  id: string; baseBillId: string | null; version: number; isLatest: boolean;
  date: string; createdAt: string; archivedAt: string | null;
  itemsTotal: string; previousBalance: string; total: string; paid: string; balance: string;
  paymentStatus: PaymentStatus;
};
export type BillSummary = BillVersionSummary & {
  customer: string; customerId: string | null; previousBillId: string | null;
};
export type BillItem = { fruitId: string; name: string; varietyName?: string; quantity: string; unit: string; rate: string; amount: string };
export type Bill = BillSummary & {
  shop: Shop; customerSnapshot: CustomerSnapshot | null; carriedUnpaid: CarriedUnpaid | null;
  items: BillItem[]; payments: Payment[]; versions: BillVersionSummary[];
};
export type BillPage = { items: BillSummary[]; total: number };
export type CustomerBillChain = {
  baseBillId: string; latestBillId: string; latestVersion: number; latestDate: string;
  latestCreatedAt: string; latestArchived: boolean; itemsTotal: string; previousBalance: string;
  total: string; paid: string; balanceDue: string; totalBilled: string; totalPaid: string;
  paymentStatus: PaymentStatus; versionCount: number; versions: BillVersionSummary[];
};
export type CustomerSummary = {
  id: string; name: string; address: string; phone: string; primaryBillId: string | null;
  active: boolean; createdAt: string; updatedAt: string;
  latestBillId: string | null; latestVersion: number; latestBillTotal: string; latestBillPaid: string;
  balanceDue: string; paymentStatus: PaymentStatus | null; versionCount: number; chainCount: number;
};
export type CustomerDetail = CustomerSummary & {
  totalBilled: string; totalPaid: string; latestBillArchived: boolean;
  latestBill: Bill | null; chains: CustomerBillChain[]; bills: BillVersionSummary[];
};
export type CustomerPage = { items: CustomerSummary[]; total: number };
export type Sales = {
  from: string; to: string; includeArchived: boolean; total: string; bills: number; customers: number;
  daily: { date: string; bills: number; total: string }[];
  fruits: { name: string; varietyName?: string; unit: string; quantity: string; total: string }[];
  customersList: { name: string; total: string }[];
};

export async function write<T>(path: string, method: string, body?: unknown) {
  const result = await api<T>(path, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  cacheMutation(path, method, result);
  return result;
}

export { formatBillDate as displayDate } from '@fruit/billing';
export function offsetDate(date: string, days: number) {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
