'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import type { BillFilters } from './bill-filters';

type ListFilters = { active:BillFilters; archived:BillFilters };
type ListSnapshot = { path:string; y:number; href:string; filters?:ListFilters };
type Origin = { href:string; path:string };
let pendingOrigin:Origin|null=null;

export function rememberBillList(path:string, href:string, filters?:ListFilters) {
  const snapshot:ListSnapshot={path,href,y:window.scrollY,...(filters?{filters}:{})};
  window.history.replaceState({...window.history.state,fruitBillList:snapshot},'');
  pendingOrigin={href,path};
}

// Attach the origin to the new history entry so the invoice can offer a back action.
export function attachBillOrigin(id:string) {
  if (pendingOrigin?.href!=='/bills/'+id) return;
  const origin=pendingOrigin;
  pendingOrigin=null;
  window.history.replaceState({...window.history.state,fruitBillOrigin:origin.path},'');
}

export function hasBillOrigin() {
  return billOriginPath()!==null;
}

export function billOriginPath():string|null {
  const path=typeof window!=='undefined'?window.history.state?.fruitBillOrigin:null;
  if (path==='/' || path==='/bills' || path==='/bills/archived') return path;
  if (typeof path==='string' && /^\/customers\/[0-9a-f-]{36}$/i.test(path)) return path;
  return null;
}

export function useBillListReturn(path:string, ready:boolean, restoreFilters?:(filters:ListFilters)=>void) {
  const restore=useRef(restoreFilters);
  restore.current=restoreFilters;
  const [target,setTarget]=useState<ListSnapshot|null>(null);
  useLayoutEffect(()=>{
    const saved=window.history.state?.fruitBillList as ListSnapshot|undefined;
    if (!saved || saved.path!==path || !Number.isFinite(saved.y)) {
      setTarget(null);
      return;
    }
    if (saved.filters) restore.current?.(saved.filters);
    setTarget(saved);
  },[path]);
  useLayoutEffect(()=>{
    if (!target || target.path!==path || !ready) return;
    // Restore before paint once the matching list has rendered, even after a cache miss.
    const y=Math.max(0,target.y);
    window.scrollTo(0,y);
    const frame=window.requestAnimationFrame(()=>{
      window.scrollTo(0,y);
      const link=Array.from(document.querySelectorAll<HTMLAnchorElement>('a.bill-link'))
        .find(a=>a.getAttribute('href')===target.href);
      if (link && document.activeElement===document.body) link.focus({preventScroll:true});
      setTarget(null);
    });
    return ()=>window.cancelAnimationFrame(frame);
  },[target,path,ready]);
}
