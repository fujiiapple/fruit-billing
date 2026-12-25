export const UNITS: string[];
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
