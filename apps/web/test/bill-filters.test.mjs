import test from 'node:test';
import assert from 'node:assert/strict';
import { billDateRange, billListPath, defaultBillFilters, validBillAmounts } from '../lib/bill-filters.ts';

test('bill date presets use inclusive business dates across months and years',()=>{
  const today='2027-01-03';
  const range=period=>billDateRange(defaultBillFilters(period),today);
  assert.deepEqual(range('today'),{from:today,to:today});
  assert.deepEqual(range('yesterday'),{from:'2027-01-02',to:'2027-01-02'});
  assert.deepEqual(range('7days'),{from:'2026-12-28',to:today});
  assert.deepEqual(range('30days'),{from:'2026-12-05',to:today});
  assert.deepEqual(range('this-month'),{from:'2027-01-01',to:'2027-01-31'});
  assert.deepEqual(range('last-month'),{from:'2026-12-01',to:'2026-12-31'});
  assert.deepEqual(range('all'),{});
});

test('chosen months and custom dates handle leap years and invalid ranges',()=>{
  const filters=defaultBillFilters('month');
  assert.deepEqual(billDateRange({...filters,month:'2028-02'},'2027-01-03'),{from:'2028-02-01',to:'2028-02-29'});
  assert.equal(billDateRange({...filters,month:'2028-13'},'2027-01-03'),null);
  assert.equal(billDateRange({...filters,period:'dates',from:'2027-02-30',to:'2027-03-01'},'2027-01-03'),null);
  assert.equal(billDateRange({...filters,period:'dates',from:'2027-03-02',to:'2027-03-01'},'2027-01-03'),null);
  assert.deepEqual(billDateRange({...filters,period:'dates',from:'2027-03-01',to:'2027-03-01'},'2027-01-03'),
    {from:'2027-03-01',to:'2027-03-01'});
});

test('list paths include filters and reject invalid amounts',()=>{
  const filters={...defaultBillFilters('today'),query:'Asha',q:'Asha',min:'0',max:'125.50',sort:'highest',offset:20};
  const path=billListPath('active',filters,'2027-01-03');
  const params=new URL(path,'https://example.test').searchParams;
  assert.equal(params.get('status'),'active');
  assert.equal(params.get('from'),'2027-01-03');
  assert.equal(params.get('to'),'2027-01-03');
  assert.equal(params.get('minTotal'),'0');
  assert.equal(params.get('maxTotal'),'125.50');
  assert.equal(params.get('sort'),'highest');
  assert.equal(params.get('offset'),'20');
  assert.equal(validBillAmounts('20','10'),false);
  assert.equal(validBillAmounts('1.234',''),false);
  assert.equal(validBillAmounts('-1',''),false);
  assert.equal(billListPath('active',{...filters,min:'200'},'2027-01-03'),null);
  assert.equal(billListPath('active',filters,''),null);
});
