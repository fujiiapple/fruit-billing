import type { calculateLine } from '@fruit/billing';

export type FruitInput = { name:string; unit:string; varietyName?:string; photo?:string };
export type FruitGroupInput = Omit<FruitInput,'varietyName'> & { isCommon?:boolean };
export type FruitEditorInput = FruitGroupInput & {
  id?:string; varieties:{ id?:string; name:string }[]; deletedVarietyIds?:string[];
};
export type BillLineInput = ReturnType<typeof calculateLine> & { fruitId:string; unit:string };
export type BillInput = { customer:string; requestId:string; items:BillLineInput[]; totalPaise:number };
export type Shop = { name:string; vendor:string; address:string; phone:string; signature:string };
export type BillStatus = 'all' | 'active' | 'archived';
export type BillSort = 'newest' | 'oldest' | 'highest' | 'lowest';
export type BillQuery = { q:string; from?:string; to?:string; status?:BillStatus; minPaise?:number; maxPaise?:number; sort?:BillSort; limit:number; offset:number };
export type Bill = {
  id:string; customer:string; total:string; date:string; createdAt:string; archivedAt:string|null;
  shop:Shop;
  items:{ fruitId:string; name:string; varietyName?:string; quantity:string; unit:string; rate:string; amount:string }[];
};
