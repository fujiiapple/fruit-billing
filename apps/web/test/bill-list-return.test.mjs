import test from 'node:test';
import assert from 'node:assert/strict';
import { rememberBillList, attachBillOrigin, hasBillOrigin } from '../lib/bill-list-return.ts';
import { defaultBillFilters } from '../lib/bill-filters.ts';

test('bill navigation retains list position and filters on its history entry',()=>{
  const previous=globalThis.window;
  const history={state:{__NA:true},replaceState(state){this.state=state;}};
  globalThis.window={scrollY:1234,history};
  try {
    const filters={active:{...defaultBillFilters('7days'),offset:20},archived:defaultBillFilters('all')};
    rememberBillList('/bills','/bills/RS26000001',filters);
    const listEntry=history.state;
    assert.equal(listEntry.__NA,true);
    assert.deepEqual(listEntry.fruitBillList,{path:'/bills',href:'/bills/RS26000001',y:1234,filters});
    history.state={__NA:true};
    attachBillOrigin('RS26000001');
    assert.equal(hasBillOrigin(),true);
    assert.equal(history.state.fruitBillOrigin,'/bills');
    assert.equal(listEntry.fruitBillOrigin,undefined);
  } finally {
    if (previous===undefined) delete globalThis.window; else globalThis.window=previous;
  }
});

test('a different invoice does not inherit a pending return action',()=>{
  const previous=globalThis.window;
  const history={state:{},replaceState(state){this.state=state;}};
  globalThis.window={scrollY:30,history};
  try {
    rememberBillList('/bills/archived','/bills/RS26000002');
    history.state={};
    attachBillOrigin('RS26000003');
    assert.equal(hasBillOrigin(),false);
    attachBillOrigin('RS26000002');
    assert.equal(history.state.fruitBillOrigin,'/bills/archived');
  } finally {
    if (previous===undefined) delete globalThis.window; else globalThis.window=previous;
  }
});
