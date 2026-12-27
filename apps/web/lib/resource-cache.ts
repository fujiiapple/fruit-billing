import { api } from './api-client';

export type ResourceSnapshot = {
  data:unknown|null;
  error:string;
  refreshing:boolean;
};
export const emptyResource:ResourceSnapshot = {data:null,error:'',refreshing:false};
type Entry = {
  snapshot:ResourceSnapshot;
  listeners:Set<()=>void>;
  updatedAt:number;
  stale:boolean;
  generation:number;
  request:Promise<void>|null;
};

function isImmutableBill(entry?:Entry):boolean {
  const data=entry?.snapshot.data;
  if (!data || typeof data!=='object') return false;
  // Superseded customer bill versions can never be edited, paid, or archived.
  return 'isLatest' in data && data.isLatest===false;
}

function maxAge(path:string, entry?:Entry) {
  if (/^\/bills\/[^/?]+$/.test(path) && isImmutableBill(entry)) return Infinity;
  if (path==='/fruits' || path==='/shop') return 5*60_000;
  if (/^\/bills\/[^/?]+$/.test(path)) return 5*60_000;
  if (/^\/customers\/[^/?]+$/.test(path)) return 2*60_000;
  return 60_000;
}

// Keep data in memory for this app session. Requests continue after a view
// unmounts so a quick return can reuse the result.
export class ResourceCache {
  private entries=new Map<string,Entry>();
  constructor(
    private load:(path:string)=>Promise<unknown> = path=>api(path),
    private now:()=>number = ()=>Date.now()
  ) {}

  private entry(path:string):Entry {
    let entry=this.entries.get(path);
    if (!entry) {
      entry={snapshot:emptyResource,listeners:new Set(),updatedAt:0,stale:true,generation:0,request:null};
      this.entries.set(path,entry);
    } else {
      // Move recently used entries to the end for bounded LRU eviction.
      this.entries.delete(path);
      this.entries.set(path,entry);
    }
    return entry;
  }
  private publish(entry:Entry, snapshot:ResourceSnapshot) {
    entry.snapshot=snapshot;
    entry.listeners.forEach(listener=>listener());
  }
  private prune() {
    if (this.entries.size<=100) return;
    for (const [key,entry] of this.entries) {
      if (!entry.listeners.size && !entry.request) this.entries.delete(key);
      if (this.entries.size<=100) break;
    }
  }
  snapshot(path:string) { return this.entries.get(path)?.snapshot || emptyResource; }
  subscribe(path:string, listener:()=>void) {
    const entry=this.entry(path);
    entry.listeners.add(listener);
    return ()=>{entry.listeners.delete(listener);this.prune();};
  }
  ensure(path:string, force=false):Promise<void> {
    const entry=this.entry(path);
    if (entry.request) return entry.request;
    if (!force && !entry.stale && this.now()-entry.updatedAt<maxAge(path,entry)) return Promise.resolve();
    const generation=entry.generation;
    this.publish(entry,{...entry.snapshot,error:'',refreshing:true});
    const request=Promise.resolve().then(()=>this.load(path)).then(data=>{
      if (entry.generation!==generation) return;
      entry.updatedAt=this.now();entry.stale=false;
      this.publish(entry,{data,error:'',refreshing:false});
    }).catch(error=>{
      if (entry.generation!==generation) return;
      entry.stale=true;
      this.publish(entry,{...entry.snapshot,error:error instanceof Error?error.message:'Could not load data.',refreshing:false});
    }).finally(()=>{
      if (entry.request===request) entry.request=null;
      this.prune();
    });
    entry.request=request;
    this.prune();
    return request;
  }
  set(path:string, data:unknown) {
    const entry=this.entry(path);
    entry.generation++;entry.request=null;entry.stale=false;entry.updatedAt=this.now();
    this.publish(entry,{data,error:'',refreshing:false});
    this.prune();
  }
  invalidate(matches:(path:string)=>boolean) {
    const needsLoad:string[]=[];
    for (const [path,entry] of this.entries) {
      if (!matches(path)) continue;
      entry.generation++;entry.request=null;entry.stale=true;
      if (entry.snapshot.refreshing) this.publish(entry,{...entry.snapshot,refreshing:false});
      if (entry.listeners.size && entry.snapshot.data===null) needsLoad.push(path);
    }
    needsLoad.forEach(path=>void this.ensure(path));
  }
  revalidateStale() {
    const active=[...this.entries].filter(([,entry])=>entry.stale && entry.listeners.size);
    return Promise.all(active.map(([path])=>this.ensure(path)));
  }
}

export const resourceCache=new ResourceCache();

export function cacheMutation(path:string, method:string, result:unknown) {
  const billResult = result && typeof result==='object' ? (result as Record<string,unknown>) : null;
  const resultId = typeof billResult?.id==='string' ? billResult.id : null;
  const resultBaseId = typeof billResult?.baseBillId==='string' ? billResult.baseBillId : null;
  const resultCustomerId = typeof billResult?.customerId==='string' ? billResult.customerId : null;

  if (/^\/bills\/[^/]+$/.test(path) && method.toUpperCase()==='DELETE') {
    const delResult = billResult;
    const promotedId = typeof delResult?.promotedBillId==='string' ? delResult.promotedBillId : null;
    resourceCache.invalidate(key=>
      key===path ||
      (promotedId ? key==='/bills/'+encodeURIComponent(promotedId) : false) ||
      key==='/bills' || key.startsWith('/bills?') ||
      key==='/customers' || key.startsWith('/customers?') ||
      (resultCustomerId ? key==='/customers/'+encodeURIComponent(resultCustomerId) : false) ||
      key==='/payments' || key.startsWith('/payments?') ||
      key.startsWith('/reports/sales?')
    );
    void resourceCache.revalidateStale();
  } else if (path==='/bills' || /^\/bills\/[^/]+\/archive$/.test(path)) {
    if (resultId) resourceCache.set('/bills/'+encodeURIComponent(resultId),result);
    resourceCache.invalidate(key=>
      key==='/bills' || key.startsWith('/bills?') || key.startsWith('/reports/sales?') ||
      (resultCustomerId ? key==='/customers/'+encodeURIComponent(resultCustomerId) : false)
    );
    // Let the bill swipe animation finish before refreshing visible lists.
    if (typeof window!=='undefined') window.setTimeout(()=>void resourceCache.revalidateStale(),400);
  } else if (/^\/bills\/[^/]+\/payments/.test(path)) {
    if (resultId) resourceCache.set('/bills/'+encodeURIComponent(resultId),result);
    resourceCache.invalidate(key=>
      key==='/bills' || key.startsWith('/bills?') ||
      key==='/customers' || key.startsWith('/customers?') ||
      (resultCustomerId ? key==='/customers/'+encodeURIComponent(resultCustomerId) : false) ||
      key==='/payments' || key.startsWith('/payments?')
    );
    void resourceCache.revalidateStale();
  } else if (/^\/customers\/[^/]+\/bills/.test(path)) {
    if (resultId) resourceCache.set('/bills/'+encodeURIComponent(resultId),result);
    const prevId = typeof billResult?.previousBillId==='string' ? billResult.previousBillId : null;
    const siblingIds = new Set<string>();
    if (prevId) siblingIds.add('/bills/'+encodeURIComponent(prevId));
    if (Array.isArray(billResult?.versions)) {
      for (const v of billResult.versions) {
        if (v && typeof v==='object' && 'id' in v && typeof v.id==='string' && v.id!==resultId) {
          siblingIds.add('/bills/'+encodeURIComponent(v.id));
        }
      }
    }
    const custMatch = path.match(/^\/customers\/([^/]+)\/bills/);
    const custPath = custMatch ? '/customers/'+custMatch[1] : null;
    resourceCache.invalidate(key=>
      key==='/bills' || key.startsWith('/bills?') ||
      siblingIds.has(key) ||
      (resultBaseId && key==='/bills/'+encodeURIComponent(resultBaseId)) ||
      key.startsWith('/reports/sales?') ||
      key==='/customers' || key.startsWith('/customers?') ||
      (custPath ? key===custPath : false) ||
      key==='/payments' || key.startsWith('/payments?')
    );
    void resourceCache.revalidateStale();
  } else if (path==='/customers' || /^\/customers\/[^/]+$/.test(path)) {
    // Customer profile edits never mutate already-issued bill snapshots.
    resourceCache.invalidate(key=>key==='/customers' || key.startsWith('/customers?') || key===path);
    void resourceCache.revalidateStale();
  } else if (path==='/shop' && method.toUpperCase()==='PATCH') {
    resourceCache.set('/shop',result);
  } else if (path.startsWith('/fruit')) {
    resourceCache.invalidate(key=>key==='/fruits');
  }
}
