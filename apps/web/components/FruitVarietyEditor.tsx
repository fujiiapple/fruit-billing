'use client';
import { useEffect, useId, useRef, useState } from 'react';

export type VarietyDraft = { key:string; id?:string; name:string };
type LeavingVariety = { variety:VarietyDraft; index:number };

export default function FruitVarietyEditor({ varieties, deletedVarieties, onChange, onDelete, onRestore, disabled }: {
  varieties:VarietyDraft[]; deletedVarieties:VarietyDraft[]; onChange:(varieties:VarietyDraft[])=>void;
  onDelete:(variety:VarietyDraft)=>void; onRestore:(variety:VarietyDraft)=>void; disabled:boolean;
}) {
  const [active,setActive]=useState<string|null>(null);
  const [confirmDelete,setConfirmDelete]=useState<string|null>(null);
  const [leaving,setLeaving]=useState<LeavingVariety[]>([]);
  const counter=useRef(0);
  const editorId=useId();
  const nameInput=useRef<HTMLInputElement>(null);
  const addButton=useRef<HTMLButtonElement>(null);
  const latest=useRef(varieties);
  const timers=useRef(new Map<string,number>());
  latest.current=varieties;
  const rows=[...varieties];
  for (const {variety,index} of leaving) rows.splice(Math.min(index,rows.length),0,variety);

  useEffect(()=>{
    if (!active) return;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    nameInput.current?.focus({preventScroll:true});
    const timer=window.setTimeout(()=>{
      nameInput.current?.scrollIntoView({block:'nearest',behavior:reduced?'auto':'smooth'});
    },reduced?0:260);
    return ()=>window.clearTimeout(timer);
  },[active]);
  useEffect(()=>{
    const pending=timers.current;
    return ()=>{pending.forEach(timer=>window.clearTimeout(timer));pending.clear();};
  },[]);

  function add() {
    const key='new-'+(++counter.current);
    const next=[...latest.current,{key,name:''}];
    latest.current=next;onChange(next);setConfirmDelete(null);setActive(key);
  }
  function update(key:string, patch:Partial<VarietyDraft>) {
    const next=latest.current.map(c=>c.key===key?{...c,...patch}:c);
    latest.current=next;onChange(next);
  }
  function remove(key:string) {
    if (timers.current.has(key)) return;
    const index=rows.findIndex(c=>c.key===key);
    const variety=latest.current.find(c=>c.key===key);
    if (!variety) return;
    if (active===key) setActive(null);
    setConfirmDelete(null);
    addButton.current?.focus({preventScroll:true});
    const next=latest.current.filter(c=>c.key!==key);
    latest.current=next;onChange(next);
    if (variety.id) onDelete(variety);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setLeaving(old=>[...old,{variety,index}]);
    const finish=()=>{
      timers.current.delete(key);
      setLeaving(old=>old.filter(c=>c.variety.key!==key));
    };
    timers.current.set(key,window.setTimeout(finish,300));
  }
  function restore(variety:VarietyDraft) {
    const timer=timers.current.get(variety.key);
    if (timer!==undefined) {window.clearTimeout(timer);timers.current.delete(variety.key);}
    setLeaving(old=>old.filter(c=>c.variety.key!==variety.key));
    onRestore(variety);
  }
  return <section className="variety-editor stack">
    <div className="between"><h2>Varieties</h2>
      <button ref={addButton} type="button" className="secondary small" disabled={disabled || varieties.length>=100} onClick={add}>+ Add</button></div>
    <small>All varieties use the fruit’s default unit.</small>
    <div className="variety-master-row">
      <b className="variety-name"><span className="variety-number">1</span>Regular</b>
    </div>
    <div className="variety-list">
      {rows.map((c,index)=>{
        const exiting=leaving.some(item=>item.variety.key===c.key);
        const open=active===c.key && !exiting;
        const detailsId=editorId+'-'+c.key;
        return <div key={c.key} className={'variety-entry'+(!c.id?' is-new':'')+(exiting?' is-leaving':'')}
          inert={exiting}>
          <div className="variety-entry-clip"><div className="variety-entry-content">
            <div className="variety-master-row">
              <b className="variety-name"><span className="variety-number">{index+2}</span>{c.name || 'New variety'}</b>
              <button type="button" className="text-button" disabled={disabled} aria-expanded={open}
                aria-controls={detailsId} onClick={()=>{setConfirmDelete(null);setActive(open?null:c.key);}}>
                {open?'Close':'Edit'}
              </button></div>
            <div id={detailsId} className={'variety-details'+(open?' is-open':'')} inert={!open} aria-hidden={!open}>
              <div className="variety-details-clip">
                <div className="variety-inline-form stack">
                  <label>Variety name<input ref={open?nameInput:undefined} maxLength={100} value={c.name}
                    onChange={e=>update(c.key,{name:e.target.value})} placeholder="e.g. Fuji Apple" disabled={disabled}/></label>
                  {!c.id ? <button type="button" className="text-button" disabled={disabled} onClick={()=>remove(c.key)}>Remove</button>
                    :confirmDelete===c.key?<div className="variety-delete-confirm" role="group" aria-label="Confirm variety deletion">
                      <p>Delete this variety on save? Existing bills will stay unchanged.</p>
                      <div className="between">
                        <button type="button" className="text-button variety-delete" disabled={disabled} onClick={()=>remove(c.key)}>Delete</button>
                        <button type="button" className="text-button" disabled={disabled} onClick={()=>setConfirmDelete(null)}>Cancel</button>
                      </div>
                    </div>:<button type="button" className="text-button variety-delete" disabled={disabled}
                      onClick={()=>setConfirmDelete(c.key)}>Delete variety</button>}
                </div>
              </div>
            </div>
          </div></div>
        </div>;
      })}
    </div>
    {deletedVarieties.length>0 && <div className="stack tight" aria-label="Varieties to delete">
      <small>Deleted on save</small>
      {deletedVarieties.map(c=><div key={c.key} className="between">
        <span>{c.name}</span><button type="button" className="text-button" disabled={disabled} onClick={()=>restore(c)}>Undo</button>
      </div>)}
    </div>}
  </section>;
}
