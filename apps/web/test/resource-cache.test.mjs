import test from 'node:test';
import assert from 'node:assert/strict';
import { cacheMutation, resourceCache, ResourceCache } from '../lib/resource-cache.ts';

function deferred() {
  let resolve,reject;
  const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
  return {promise,resolve,reject};
}

test('cached views remain available during background refresh and requests are deduplicated', async()=>{
  let now=0;
  const requests=[];
  const cache=new ResourceCache(()=>{
    const request=deferred();requests.push(request);return request.promise;
  },()=>now);
  const key='/bills?status=active';
  const first=cache.ensure(key);
  assert.equal(cache.ensure(key),first);
  await Promise.resolve();
  requests[0].resolve({items:['first']});await first;
  assert.deepEqual(cache.snapshot(key).data,{items:['first']});
  await cache.ensure(key);
  assert.equal(requests.length,1);
  now=61_000;
  const refresh=cache.ensure(key);
  assert.deepEqual(cache.snapshot(key).data,{items:['first']});
  assert.equal(cache.snapshot(key).refreshing,true);
  await Promise.resolve();
  requests[1].reject(new Error('Offline'));await refresh;
  assert.deepEqual(cache.snapshot(key).data,{items:['first']});
  assert.equal(cache.snapshot(key).refreshing,false);
});

test('invalidation and mutation prevent older responses from replacing newer data', async()=>{
  const requests=[];
  const cache=new ResourceCache(()=>{
    const request=deferred();requests.push(request);return request.promise;
  });
  const key='/bills?status=archived';
  const old=cache.ensure(key);
  await Promise.resolve();
  cache.invalidate(path=>path===key);
  const fresh=cache.ensure(key);
  await Promise.resolve();
  requests[1].resolve(['new']);await fresh;
  requests[0].resolve(['old']);await old;
  assert.deepEqual(cache.snapshot(key).data,['new']);
  const pending=cache.ensure(key,true);
  await Promise.resolve();
  cache.set(key,['written']);
  requests[2].resolve(['outdated']);await pending;
  assert.deepEqual(cache.snapshot(key).data,['written']);
});

test('each bill tab retains its own cached results', async()=>{
  const calls=[];
  const cache=new ResourceCache(async path=>{calls.push(path);return {path};});
  const active='/bills?status=active', archived='/bills?status=archived';
  await cache.ensure(active);await cache.ensure(archived);
  await cache.ensure(active);await cache.ensure(archived);
  assert.deepEqual(calls,[active,archived]);
  assert.deepEqual(cache.snapshot(active).data,{path:active});
  assert.deepEqual(cache.snapshot(archived).data,{path:archived});
});

test('mutations revalidate subscribed stale entries without clearing their data', async()=>{
  let value=1;
  const cache=new ResourceCache(async()=>({value}));
  const key='/bills?status=active';
  const unsubscribe=cache.subscribe(key,()=>{});
  await cache.ensure(key);
  value=2;
  cache.invalidate(path=>path===key);
  assert.deepEqual(cache.snapshot(key).data,{value:1});
  await cache.revalidateStale();
  assert.deepEqual(cache.snapshot(key).data,{value:2});
  unsubscribe();
});

test('superseded bill versions stay cached indefinitely without re-fetching', async()=>{
  let now=0;
  let calls=0;
  const cache=new ResourceCache(async path=>{
    calls++;
    return {id:'RS26000001',isLatest:path.endsWith('-v2')};
  },()=>now);
  await cache.ensure('/bills/RS26000001');
  await cache.ensure('/bills/RS26000001-v2');
  assert.equal(calls,2);
  // Advance 2 hours: superseded version stays cached, latest refreshes.
  now=2*60*60_000;
  await cache.ensure('/bills/RS26000001');
  assert.equal(calls,2);
  await cache.ensure('/bills/RS26000001-v2');
  assert.equal(calls,3);
});

test('customer mutations do not evict unrelated cached bill versions', ()=>{
  resourceCache.set('/bills/RS26000010',{id:'RS26000010',isLatest:false,versions:[{id:'RS26000010'}]});
  resourceCache.set('/bills/RS26000020',{id:'RS26000020',isLatest:true,versions:[{id:'RS26000020'}]});
  const unsub1=resourceCache.subscribe('/bills/RS26000010',()=>{});
  const unsub2=resourceCache.subscribe('/bills/RS26000020',()=>{});
  cacheMutation('/customers/11111111-1111-4111-8111-111111111111','PATCH',{id:'11111111-1111-4111-8111-111111111111',name:'Renamed'});
  assert.equal(resourceCache.snapshot('/bills/RS26000010').data.id,'RS26000010');
  assert.equal(resourceCache.snapshot('/bills/RS26000020').data.id,'RS26000020');
  unsub1();unsub2();
});
