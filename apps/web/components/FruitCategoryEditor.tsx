'use client';
import { useEffect, useRef, useState } from 'react';

export type CategoryDraft = { key:string; id?:string; name:string };

export default function FruitCategoryEditor({ categories, onChange, disabled }: {
  categories:CategoryDraft[]; onChange:(categories:CategoryDraft[])=>void; disabled:boolean;
}) {
  const [active,setActive]=useState<string|null>(null);
  const counter=useRef(0);
  const nameInput=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    if (active) {
      nameInput.current?.focus({preventScroll:true});
      nameInput.current?.scrollIntoView({block:'nearest'});
    }
  },[active]);
  function add() {
    const key='new-'+(++counter.current);
    onChange([...categories,{key,name:''}]); setActive(key);
  }
  function update(key:string, patch:Partial<CategoryDraft>) {
    onChange(categories.map(c=>c.key===key?{...c,...patch}:c));
  }
  function remove(key:string) {
    onChange(categories.filter(c=>c.key!==key)); if (active===key) setActive(null);
  }
  return <section className="category-editor stack">
    <div className="between"><h2>Categories</h2>
      <button type="button" className="secondary small" disabled={disabled || categories.length>=100} onClick={add}>+ Add</button></div>
    <small>All categories use the fruit’s default unit.</small>
    <div className="category-master-row"><b>Regular</b></div>
    {categories.map(c=><div key={c.key} className="stack tight">
      <div className="category-master-row"><b>{c.name || 'New category'}</b>
        <button type="button" className="text-button" disabled={disabled} onClick={()=>setActive(active===c.key?null:c.key)}>
          {active===c.key?'Close':'Edit'}
        </button></div>
      {active===c.key && <div className="category-inline-form stack">
        <label>Category name<input ref={nameInput} maxLength={100} value={c.name}
          onChange={e=>update(c.key,{name:e.target.value})} placeholder="e.g. Fuji Apple" disabled={disabled}/></label>
        {!c.id && <button type="button" className="text-button" disabled={disabled} onClick={()=>remove(c.key)}>Remove</button>}
      </div>}
    </div>)}
  </section>;
}
