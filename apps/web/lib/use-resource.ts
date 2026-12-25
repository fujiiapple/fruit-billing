'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { emptyResource, resourceCache } from './resource-cache';

const serverSnapshot=()=>emptyResource;

export function useResource<T>(path:string|null) {
  const subscribe=useCallback((listener:()=>void)=>path?resourceCache.subscribe(path,listener):()=>{},[path]);
  const getSnapshot=useCallback(()=>path?resourceCache.snapshot(path):emptyResource,[path]);
  const snapshot=useSyncExternalStore(subscribe,getSnapshot,serverSnapshot);
  useEffect(()=>{
    if (!path) return;
    const revalidate=()=>{if (document.visibilityState==='visible') void resourceCache.ensure(path);};
    void resourceCache.ensure(path);
    window.addEventListener('focus',revalidate);
    document.addEventListener('visibilitychange',revalidate);
    return ()=>{
      window.removeEventListener('focus',revalidate);
      document.removeEventListener('visibilitychange',revalidate);
    };
  },[path]);
  const reload=useCallback(()=>{if (path) void resourceCache.ensure(path,true);},[path]);
  return {data:snapshot.data as T|null,error:snapshot.error,refreshing:snapshot.refreshing,reload};
}
