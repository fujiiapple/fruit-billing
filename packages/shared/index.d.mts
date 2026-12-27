export const UNITS: string[];
export const PAYMENT_METHODS: string[];
export function isBillId(value:unknown): value is string;
export function isUuid(value:unknown): value is string;
export function billDisplayId(bill: { id: string; baseBillId?: string | null; customerId?: string | null; version?: number }): string;
export function formatBillDate(value:string):string;
export function formatBillTime(value:string|Date):string;
export function formatBillTimestamp(value:string|Date):string;
export function invoicePdfFilename(customer:string, id:string):string;
export function calculateLine(quantity: string | number, rate: string | number): {
  quantity: string; rate: string; amount: string; amountPaise: number;
};
export function moneyString(paise: number): string;
export function formatMoney(value: string | number): string;
export function amountInWords(value: string | number): string;
export function businessDate(date?: Date): string;
export const invoiceFruitArt: {
  width:number; height:number;
  shapes:{d:string; fill:string|null; stroke?:string; strokeWidth:number}[];
};

export function invoiceFruitSvg():string;
