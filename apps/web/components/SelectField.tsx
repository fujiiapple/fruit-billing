'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

type Option = { value:string; label:string; prefix?:string; disabled?:boolean };

export default function SelectField({ label, value, options, onChange, id, nextId, className='', disabled=false }: {
  label:string; value:string; options:Option[]; onChange:(value:string)=>void;
  id?:string; nextId?:string; className?:string; disabled?:boolean;
}) {
  const generated=useId();
  const triggerId=id || 'select-'+generated;
  const listId=triggerId+'-options';
  const root=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const list=useRef<HTMLDivElement>(null);
  const [open,setOpen]=useState(false);
  const [active,setActive]=useState(-1);
  const [above,setAbove]=useState(false);
  const [menuHeight,setMenuHeight]=useState(240);
  const search=useRef({ text:'', time:0 });
  const selected=options.findIndex(o=>o.value===value);

  function show() {
    const rect=trigger.current?.getBoundingClientRect();
    if (rect) {
      const bounds=trigger.current?.closest('dialog')?.getBoundingClientRect();
      const below=Math.min(window.innerHeight,bounds?.bottom ?? window.innerHeight)-rect.bottom-12;
      const top=rect.top-Math.max(0,bounds?.top ?? 0)-12;
      const desired=Math.min(240,options.length*44+12);
      const up=below<desired && top>below;
      setAbove(up); setMenuHeight(Math.max(80,Math.min(240,up?top:below)));
    }
    setActive(selected>=0 && !options[selected].disabled?selected:options.findIndex(o=>!o.disabled));
    search.current={text:'',time:0}; setOpen(true);
  }
  function choose(index:number, advance=false) {
    const option=options[index];
    if (!option || option.disabled) return;
    if (option.value!==value) onChange(option.value);
    setOpen(false);
    if (advance && nextId) {
      const next=document.getElementById(nextId);
      if (next) { next.focus(); if (next instanceof HTMLInputElement) next.select(); return; }
    }
    trigger.current?.focus();
  }
  function move(direction:number) {
    for (let i=1;i<=options.length;i++) {
      const index=(active+direction*i+options.length*2)%options.length;
      if (!options[index].disabled) { setActive(index); return; }
    }
  }
  useEffect(()=>{
    if (!open) return;
    function outside(e:PointerEvent) { if (!root.current?.contains(e.target as Node)) setOpen(false); }
    document.addEventListener('pointerdown',outside);
    return ()=>document.removeEventListener('pointerdown',outside);
  },[open]);
  useLayoutEffect(()=>{
    const menu=list.current;
    const item=menu?.children[active] as HTMLElement | undefined;
    if (!menu || !item) return;
    const top=item.offsetTop;
    if (top<menu.scrollTop) menu.scrollTop=top;
    else if (top+item.offsetHeight>menu.scrollTop+menu.clientHeight) menu.scrollTop=top+item.offsetHeight-menu.clientHeight;
  },[open,active]);

  return <div className={'select-field '+className} ref={root} onBlur={e=>{
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
  }}>
    <label htmlFor={triggerId}>{label}</label>
    <div className="select-control">
      <button ref={trigger} id={triggerId} type="button" className="select-trigger" role="combobox" disabled={disabled}
        aria-haspopup="listbox" aria-expanded={open} aria-controls={open?listId:undefined}
        aria-activedescendant={open && active>=0?listId+'-'+active:undefined} data-next={nextId}
        onClick={()=>open?setOpen(false):show()} onKeyDown={e=>{
          if (e.nativeEvent.isComposing) return;
          if (e.key==='Enter' || e.key===' ') {
            e.preventDefault(); e.stopPropagation();
            if (open) choose(active,e.key==='Enter'); else show();
          } else if (e.key==='ArrowDown' || e.key==='ArrowUp') {
            e.preventDefault(); e.stopPropagation();
            if (!open) show(); else move(e.key==='ArrowDown'?1:-1);
          } else if (open && (e.key==='Home' || e.key==='End')) {
            e.preventDefault();
            const indices=options.map((o,i)=>o.disabled?-1:i).filter(i=>i>=0);
            setActive(e.key==='Home'?indices[0]??-1:indices[indices.length-1]??-1);
          } else if (open && e.key==='Escape') {
            e.preventDefault(); e.stopPropagation(); setOpen(false);
          } else if (e.key==='Tab') setOpen(false);
          else if (open && e.key.length===1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
            const now=Date.now();
            const text=(now-search.current.time<700?search.current.text:'')+e.key.toLowerCase();
            search.current={text,time:now};
            const index=options.findIndex(o=>!o.disabled && o.label.toLowerCase().startsWith(text));
            if (index>=0) { e.preventDefault(); setActive(index); }
          }
        }}>
        <span>{options[selected]?.prefix ? options[selected].prefix+' ' : ''}{options[selected]?.label ?? 'Select'}</span>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="m4 7 5 5 5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
      </button>
      {open && <div ref={list} id={listId} role="listbox" aria-label={label}
        className={'select-menu'+(above?' select-menu-above':'')} style={{maxHeight:menuHeight}}>
        {options.map((o,i)=><div key={o.value} id={listId+'-'+i} role="option" aria-selected={o.value===value}
          aria-disabled={o.disabled || undefined} className={'select-option'+(i===active?' active':'')}
          onMouseDown={e=>e.preventDefault()} onPointerMove={()=>{if(!o.disabled) setActive(i);}}
          onClick={()=>choose(i)}>
          <span>{o.prefix ? o.prefix+' ' : ''}{o.label}</span>{o.value===value && <span aria-hidden="true">✓</span>}
        </div>)}
      </div>}
    </div>
  </div>;
}
