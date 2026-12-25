'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import Icon from './Icon';

export default function Modal({ title, onClose, children, canClose=true }: {
  title:string; onClose:()=>void; children:ReactNode; canClose?:boolean;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  const titleId=useId();
  useEffect(()=>{
    const el=dialog.current;
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
    if (!el) return;
    el.showModal();
    heading.current?.focus({preventScroll:true});
    return ()=>{
      if (el.open) el.close();
      if (previous?.isConnected) previous.focus({preventScroll:true});
    };
  },[]);
  return <dialog ref={dialog} className="app-modal" aria-labelledby={titleId}
    onCancel={e=>{e.preventDefault(); e.stopPropagation(); if(canClose) onClose();}}
    onClick={e=>{if(e.target===e.currentTarget && canClose) onClose();}}>
    <div className="modal-content">
      <header className="modal-header">
        <h2 id={titleId} ref={heading} tabIndex={-1}>{title}</h2>
        <button type="button" className="icon-button" aria-label="Close" disabled={!canClose} onClick={onClose}>
          <Icon name="close" size={20}/>
        </button>
      </header>
      {children}
    </div>
  </dialog>;
}
