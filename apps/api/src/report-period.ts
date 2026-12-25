import { businessDate } from '@fruit/billing';
import { bad } from './validation.ts';

export function reportPeriodRange(period:string, now:Date) {
  const today=businessDate(now);
  if (period==='all') return {from:'0001-01-01',to:today};
  const days=period==='today'?1:period==='7days'?7:period==='30days'?30:0;
  if (!days) bad('Choose a valid report period.');
  const start=new Date(today+'T12:00:00Z');
  start.setUTCDate(start.getUTCDate()-(days-1));
  return {from:start.toISOString().slice(0,10),to:today};
}
