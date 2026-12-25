import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateLine, moneyString, amountInWords, businessDate, isBillId, formatBillDate, formatBillTime, formatBillTimestamp, invoicePdfFilename } from '../index.mjs';

test('recognizes yearly and legacy bill numbers',()=>{
  assert.ok(isBillId('RS27000001')); assert.ok(isBillId('RS-000001'));
  assert.equal(isBillId('RS2700001'),false); assert.equal(isBillId('RS27000001/extra'),false);
});

test('formats bill times in IST and safe PDF filenames',()=>{
  assert.equal(formatBillDate('2026-12-12'),'December 12, 2026');
  assert.equal(formatBillDate('2026-02-30'),'2026-02-30');
  assert.equal(formatBillTime('2026-12-31T18:30:05Z'),'00:00:05');
  assert.equal(formatBillTime('invalid'),'');
  assert.equal(formatBillTimestamp('2026-12-31T18:30:05Z'),'January 1, 2027, 00:00:05 IST');
  assert.equal(formatBillTimestamp('invalid'),'');
  assert.equal(invoicePdfFilename('Priya Sharma','RS27000001'),'Priya_Sharma_RS27000001.pdf');
  assert.equal(invoicePdfFilename('../A/B','RS27000001'),'A_B_RS27000001.pdf');
  assert.equal(invoicePdfFilename('प्रिया','RS27000001'),'प्रिया_RS27000001.pdf');
});

test('fractional quantities use exact paise and round half-up per line', () => {
  assert.deepEqual(calculateLine('1.250','199.99'), {
    quantity:'1.25',rate:'199.99',amount:'249.99',amountPaise:24999
  });
  assert.equal(calculateLine('0.5','0.01').amount,'0.01');
  assert.equal(calculateLine('0.125','12.34').amount,'1.54');
  assert.equal(calculateLine('3','0.10').amount,'0.30');
});
test('invalid, negative and over-precision inputs are rejected', () => {
  for (const [q,r] of [['0','1'],['1','0'],['-1','4'],['1.0001','1'],['1','1.001'],['1e3','2'],['','2'],['9999999999','1']]) {
    assert.throws(()=>calculateLine(q,r));
  }
});
test('Indian amounts and business dates', () => {
  assert.equal(moneyString(10005),'100.05');
  assert.equal(amountInWords('123456.50'),'Rupees One Lakh Twenty Three Thousand Four Hundred Fifty Six and Fifty Paise only');
  assert.equal(amountInWords('0.00'),'Rupees Zero only');
  assert.equal(businessDate(new Date('2026-12-24T20:00:00Z')),'2026-12-25');
});
