'use client';
import { useEffect } from 'react';

export default function PwaRegistration() {
  useEffect(()=>{
    if (window.isSecureContext && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(()=>{/* The app still works without the worker. */});
    }
  },[]);
  return null;
}
