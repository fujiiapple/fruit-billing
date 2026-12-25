'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { calculateLine, formatMoney, UNITS } from '@fruit/billing';
import { Bill, Fruit, write } from './types';
import Icon from './Icon';
import FruitBrowser from './FruitBrowser';
import BillCategorySelect from './BillCategorySelect';
import SelectField from './SelectField';
import { groupFruits, type FruitGroup } from './fruitCatalog';

type Line = { key:string; groupId:string; fruitId:string; quantity:string; rate:string; unit:string };
type Step = 'fruits' | 'details';
const draftKey = 'fruit-billing-draft-v1';
function requestId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const a=crypto.getRandomValues(new Uint8Array(16)); a[6]=(a[6]&15)|64; a[8]=(a[8]&63)|128;
  const h=Array.from(a,b=>b.toString(16).padStart(2,'0')).join('');
  return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
}
function stepFromUrl(): Step {
  return new URLSearchParams(window.location.search).get('step')==='details'?'details':'fruits';
}
function setStepUrl(step: Step, replace: boolean) {
  const url=new URL(window.location.href);
  if (step==='details') url.searchParams.set('step','details');
  else url.searchParams.delete('step');
  if (replace) window.history.replaceState(window.history.state,'',url);
  else window.history.pushState({ ...window.history.state, billDetailsEntry:true },'',url);
}

export default function BillEditor({ fruits, onSaved }: {
  fruits:Fruit[]; onSaved:(b:Bill)=>void;
}) {
  const [customer,setCustomer]=useState('');
  const [query,setQuery]=useState('');
  const [lines,setLines]=useState<Line[]>([]);
  const [entering,setEntering]=useState('');
  const [step,setStep]=useState<Step>('fruits');
  const [hydrated,setHydrated]=useState(false);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const submission=useRef('');
  const finished=useRef(false);
  const form=useRef<HTMLFormElement>(null);
  const scrollPosition=useRef(0);
  const linesRef=useRef<Line[]>([]);
  linesRef.current=lines;
  const groups=useMemo(()=>groupFruits(fruits),[fruits]);

  useEffect(()=>{
    let savedLines:Line[]=[];
    try {
      const saved=JSON.parse(sessionStorage.getItem(draftKey) || 'null');
      if (saved && Array.isArray(saved.lines)) {
        savedLines=saved.lines.flatMap((l:Partial<Line>)=>{
          const f=fruits.find(f=>f.id===l.fruitId);
          if (!f || typeof l.quantity!=='string' || typeof l.rate!=='string') return [];
          return [{key:l.key || requestId(),groupId:f.categoryId,fruitId:f.id,quantity:l.quantity,rate:l.rate,
            unit:l.unit && UNITS.includes(l.unit)?l.unit:f.unit}];
        });
        setLines(savedLines);
        if (typeof saved.customer==='string') setCustomer(saved.customer);
        if (typeof saved.query==='string') setQuery(saved.query);
        if (typeof saved.submission==='string') submission.current=saved.submission;
      }
    } catch { /* A draft is optional. */ }
    const initial=stepFromUrl();
    if (initial==='details' && savedLines.length) setStep('details');
    else if (initial==='details') setStepUrl('fruits',true);
    setHydrated(true);
    // The editor mounts after the fruit catalog has loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  useEffect(()=>{
    if (!hydrated || finished.current) return;
    try { sessionStorage.setItem(draftKey,JSON.stringify({customer,query,lines,submission:submission.current})); } catch { /* Optional storage. */ }
  },[customer,query,lines,hydrated]);
  useEffect(()=>{
    function onPop() {
      const target=stepFromUrl();
      if (target==='details' && !linesRef.current.length) { setStepUrl('fruits',true); setStep('fruits'); }
      else setStep(target);
      setError('');
    }
    window.addEventListener('popstate',onPop);
    return ()=>window.removeEventListener('popstate',onPop);
  },[]);
  useEffect(()=>{
    if (!hydrated) return;
    window.scrollTo(0,0);
    if (step==='details') {
      const first=linesRef.current.find(l=>!l.quantity || !l.rate) || linesRef.current[0];
      if (first) form.current?.querySelector<HTMLElement>('[id="category-'+first.key+'"]')?.focus();
    }
  },[step,hydrated]);
  useEffect(()=>{
    if (!entering) return;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const card=document.getElementById('bill-line-'+entering);
    document.getElementById('category-'+entering)?.focus({preventScroll:true});
    const scroll=window.setTimeout(()=>{
      card?.scrollIntoView({behavior:reduced?'auto':'smooth',block:'center'});
    },reduced?0:150);
    const finish=window.setTimeout(()=>setEntering(''),reduced?0:420);
    return ()=>{window.clearTimeout(scroll);window.clearTimeout(finish);};
  },[entering]);

  const selected=new Set(lines.map(l=>l.groupId));
  const amounts=lines.map(l=>{ try { return calculateLine(l.quantity,l.rate); } catch { return null; } });
  const total=amounts.reduce((n,a)=>n+(a?.amountPaise || 0),0)/100;
  function change() { submission.current=''; setError(''); }
  function focus(id:string) {
    const el=form.current?.querySelector<HTMLElement>('[id="' + id + '"]');
    el?.focus(); if (el instanceof HTMLInputElement) el.select();
  }
  function toggle(group:FruitGroup) {
    change();
    setLines(old=>old.some(l=>l.groupId===group.id)?old.filter(l=>l.groupId!==group.id):
      [...old,{key:requestId(),groupId:group.id,fruitId:group.base.id,unit:group.base.unit,quantity:'',rate:''}]);
  }
  function update(key:string,patch:Partial<Line>) {
    change(); setLines(old=>old.map(l=>l.key===key?{...l,...patch}:l));
  }
  function addAnother(group:FruitGroup, after:Line) {
    if (entering) return;
    const unused=group.items.find(f=>!lines.some(l=>l.fruitId===f.id));
    if (!unused) return;
    const key=requestId();
    change();
    setLines(old=>{
      const index=old.findIndex(l=>l.key===after.key);
      if (index<0) return old;
      const next=[...old];
      next.splice(index+1,0,{key,groupId:group.id,fruitId:unused.id,unit:after.unit,quantity:'',rate:''});
      return next;
    });
    setEntering(key);
  }
  function nextPage() {
    if (!customer.trim()) { setError('Enter a customer name or choose Walk-in.'); focus('customer'); return; }
    if (!lines.length) { setError('Select at least one fruit.'); focus('fruit-search'); return; }
    setError(''); setStepUrl('details',false); setStep('details');
  }
  function backToFruits() {
    setError(''); scrollPosition.current=0;
    if (window.history.state?.billDetailsEntry && stepFromUrl()==='details') window.history.back();
    else { setStepUrl('fruits',true); setStep('fruits'); }
  }
  async function save() {
    if (busy) return;
    if (!lines.length) { setError('Add at least one fruit.'); return; }
    if (new Set(lines.map(l=>l.fruitId)).size!==lines.length) { setError('Choose a different category for each repeated fruit.'); return; }
    const invalid=amounts.findIndex(a=>!a);
    if (invalid>=0) {
      const l=lines[invalid]; setError('Enter a positive quantity and rate for every fruit.');
      let quantityValid=true;
      try { calculateLine(l.quantity,'1'); } catch { quantityValid=false; }
      focus((quantityValid?'rate-':'qty-')+l.key); return;
    }
    setBusy(true); setError('');
    try {
      if (!submission.current) {
        submission.current=requestId();
        try { sessionStorage.setItem(draftKey,JSON.stringify({customer,query,lines,submission:submission.current})); } catch { /* Optional storage. */ }
      }
      const items=lines.map(({fruitId,quantity,rate,unit})=>({fruitId,quantity,rate,unit}));
      const bill=await write<Bill>('/bills','POST',{customer,items,requestId:submission.current});
      finished.current=true;
      try { sessionStorage.removeItem(draftKey); } catch { /* Optional storage. */ }
      onSaved(bill);
    } catch (err) { setError((err as Error).message + ' You can retry saving.'); }
    finally { setBusy(false); }
  }
  return <form ref={form} className="stack bill-form" onSubmit={e=>{e.preventDefault(); if(step==='fruits') nextPage(); else void save();}}
    onKeyDown={e=>{
      if (e.key!=='Enter' || e.nativeEvent.isComposing) return;
      const el=e.target as HTMLElement;
      if (el.dataset.next==='done') { e.preventDefault(); el.blur(); }
      else if (el.dataset.next) { e.preventDefault(); focus(el.dataset.next); }
    }}>
    {step==='fruits'?<>
      <div className="bill-step-heading"><small>Step 1 of 2</small><h1>Choose fruits</h1></div>
      <div className="card stack">
        <label>Customer name<input id="customer" data-next="fruit-search" enterKeyHint="next" value={customer} maxLength={150}
          placeholder="Enter name" onChange={e=>{change();setCustomer(e.target.value);}}/></label>
        <button type="button" className="secondary" onClick={()=>{change();setCustomer('Walk-in');focus('fruit-search');}}>Walk-in customer</button>
      </div>
      <FruitBrowser fruits={fruits} query={query} onQuery={setQuery} onChoose={toggle} selected={selected} scrollPosition={scrollPosition}
        onSearchEnter={visible=>{
          const first=visible.find(g=>!selected.has(g.id));
          if(first)toggle(first); else if(lines.length)focus('next-page');
        }}/>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="checkout">
        <div><small>Selected</small><strong>{selected.size} {selected.size===1?'fruit':'fruits'}</strong></div>
        <button id="next-page" type="button" className="primary" onClick={nextPage}>Next →</button>
      </div>
    </>:<>
      <button type="button" className="secondary back-to-fruits" onClick={backToFruits}><Icon name="back" size={18}/> Back to fruits</button>
      <div className="bill-step-heading"><small>Step 2 of 2 · {customer}</small><h1>Category, quantity &amp; price</h1></div>
      <div className="stack">
        {lines.map((l,i)=>{
          const group=groups.find(g=>g.id===l.groupId);
          const next=lines[i+1]?'qty-'+lines[i+1].key:'done';
          return <div className={'bill-line-wrap'+(entering===l.key?' is-entering':'')} key={l.key}>
            <div className="bill-line-clip"><div className="card stack" id={'bill-line-'+l.key}>
            <div className="between"><div className="bill-line-title">
              <span className="bill-line-number"><span className="sr-only">Item </span>#{i+1}</span><b>{group?.name || 'Fruit'}</b>
            </div><button type="button" className="icon-button" aria-label={'Remove item '+(i+1)}
              onClick={()=>{change();setLines(old=>old.filter(x=>x.key!==l.key));}}><Icon name="close" size={18}/></button></div>
            {group && <BillCategorySelect group={group} value={l.fruitId} id={'category-'+l.key} nextId={'qty-'+l.key}
              used={new Set(lines.filter(x=>x.key!==l.key && x.groupId===l.groupId).map(x=>x.fruitId))}
              onChange={f=>update(l.key,{fruitId:f.id})}/>}
            <div className="bill-quantity-row">
              <label htmlFor={'qty-'+l.key}>Quantity</label>
                <button type="button" className="secondary qty-button" aria-label="Decrease quantity" onClick={()=>{
                  const n=Math.max(0,Number(l.quantity || 0)-1); update(l.key,{quantity:n?String(Math.round(n*1000)/1000):''});
                }}>−</button>
              <input id={'qty-'+l.key} data-next={'rate-'+l.key} type="text" inputMode="decimal" enterKeyHint="next"
                value={l.quantity} placeholder="Qty" onChange={e=>update(l.key,{quantity:e.target.value})}/>
                <button type="button" className="secondary qty-button" aria-label="Increase quantity" onClick={()=>{
                  const n=Number(l.quantity || 0); update(l.key,{quantity:String(Math.round((Number.isFinite(n)?n+1:1)*1000)/1000)});
                }}>+</button>
              <SelectField className="bill-unit-select" label="Selling unit" value={l.unit} nextId={'rate-'+l.key}
                options={UNITS.map(u=>({value:u,label:u}))} onChange={unit=>update(l.key,{unit})}/>
            </div>
            <div className="bill-price-row">
              <label htmlFor={'rate-'+l.key}>Price ₹</label>
              <input id={'rate-'+l.key} data-next={next} type="text" inputMode="decimal" enterKeyHint={lines[i+1]?'next':'done'}
                value={l.rate} placeholder="Type rate" onChange={e=>update(l.key,{rate:e.target.value})}/>
            </div>
            <div className="between"><small>Amount</small><b>{formatMoney(amounts[i]?.amount || 0)}</b></div>
            {group && group.items.some(f=>!lines.some(x=>x.fruitId===f.id)) &&
              <button type="button" className="text-button" disabled={Boolean(entering) || busy}
                onClick={()=>addAnother(group,l)}>+ Add another category</button>}
            </div></div>
          </div>;
        })}
        {!lines.length && <p className="card muted">Go back to select fruits.</p>}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="checkout details-checkout">
        <div><small>Total</small><strong>{formatMoney(total)}</strong></div>
        <div className="checkout-actions">
          <button type="button" className="secondary" onClick={backToFruits}>Add more</button>
          <button id="save-bill" className="primary" aria-busy={busy} disabled={busy || !lines.length}>{busy?'Saving…':'Save bill'}</button>
        </div>
      </div>
    </>}
  </form>;
}
