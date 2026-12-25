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

function maxAge(path:string) {
  if (path==='/fruits' || path==='/shop') return 5*60_000;
  if (/^\/bills\/[^/?]+$/.test(path)) return 5*60_000;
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
    if (!force && !entry.stale && this.now()-entry.updatedAt<maxAge(path)) return Promise.resolve();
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
  if (path==='/bills' || /^\/bills\/[^/]+\/archive$/.test(path)) {
    if (result && typeof result==='object' && 'id' in result && typeof result.id==='string') {
      resourceCache.set('/bills/'+encodeURIComponent(result.id),result);
    }
    resourceCache.invalidate(key=>key==='/bills' || key.startsWith('/bills?') || key.startsWith('/reports/sales?'));
    // Let the bill swipe animation finish before refreshing visible lists.
    if (typeof window!=='undefined') window.setTimeout(()=>void resourceCache.revalidateStale(),400);
  } else if (path==='/shop' && method.toUpperCase()==='PATCH') {
    resourceCache.set('/shop',result);
  } else if (path.startsWith('/fruit')) {
    resourceCache.invalidate(key=>key==='/fruits');
  }
}
