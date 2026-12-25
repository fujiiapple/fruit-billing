export const billPeriods = [
  ['today','Today'], ['yesterday','Yesterday'], ['7days','Last 7 days'],
  ['30days','Last 30 days'], ['this-month','This month'], ['last-month','Last month'],
  ['month','Choose month'], ['dates','Custom dates'], ['all','All time']
] as const;
export type BillPeriod = typeof billPeriods[number][0];
export const billSorts = [
  ['newest','Newest first'], ['oldest','Oldest first'], ['highest','Highest amount'], ['lowest','Lowest amount']
] as const;
export type BillSort = typeof billSorts[number][0];
export type BillFilters = {
  period:BillPeriod; query:string; q:string; month:string; from:string; to:string;
  min:string; max:string; sort:BillSort; offset:number;
};

export function defaultBillFilters(period:BillPeriod):BillFilters {
  return {period,query:'',q:'',month:'',from:'',to:'',min:'',max:'',sort:'newest',offset:0};
}
function validDate(value:string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date=new Date(value+'T12:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===value;
}
function shiftDays(value:string,days:number) {
  const date=new Date(value+'T12:00:00Z');
  date.setUTCDate(date.getUTCDate()+days);
  return date.toISOString().slice(0,10);
}
function monthRange(month:string):{from:string;to:string}|null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !validDate(month+'-01')) return null;
  const end=new Date(month+'-01T12:00:00Z');
  end.setUTCMonth(end.getUTCMonth()+1,0);
  return {from:month+'-01',to:end.toISOString().slice(0,10)};
}
export function billDateRange(filters:Pick<BillFilters,'period'|'month'|'from'|'to'>,today:string):{from?:string;to?:string}|null {
  if (!validDate(today)) return null;
  switch (filters.period) {
    case 'today': return {from:today,to:today};
    case 'yesterday': {const day=shiftDays(today,-1); return {from:day,to:day};}
    case '7days': return {from:shiftDays(today,-6),to:today};
    case '30days': return {from:shiftDays(today,-29),to:today};
    case 'this-month': return monthRange(today.slice(0,7));
    case 'last-month': {
      const previous=new Date(today.slice(0,7)+'-01T12:00:00Z');
      previous.setUTCMonth(previous.getUTCMonth()-1);
      return monthRange(previous.toISOString().slice(0,7));
    }
    case 'month': return monthRange(filters.month);
    case 'dates': return validDate(filters.from) && validDate(filters.to) && filters.from<=filters.to
      ?{from:filters.from,to:filters.to}:null;
    case 'all': return {};
  }
}
function amount(value:string):number|null {
  if (!/^\d{1,11}(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole,fraction='']=value.split('.');
  const paise=Number(whole)*100+Number(fraction.padEnd(2,'0'));
  return paise<=9000000000000?paise:null;
}
export function validBillAmounts(min:string,max:string) {
  const low=min?amount(min):0, high=max?amount(max):9000000000000;
  return low!==null && high!==null && low<=high;
}
export function billListPath(status:'active'|'archived',filters:BillFilters,today:string):string|null {
  const range=billDateRange(filters,today);
  if (!range || !validBillAmounts(filters.min,filters.max)) return null;
  const params=new URLSearchParams({q:filters.q,status,limit:'20',offset:String(filters.offset)});
  if (range.from) params.set('from',range.from);
  if (range.to) params.set('to',range.to);
  if (filters.min) params.set('minTotal',filters.min);
  if (filters.max) params.set('maxTotal',filters.max);
  if (filters.sort!=='newest') params.set('sort',filters.sort);
  return '/bills?'+params.toString();
}
