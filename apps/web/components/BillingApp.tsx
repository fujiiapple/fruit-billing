'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { amountInWords, formatBillTime, formatBillTimestamp, formatMoney, isBillId } from '@fruit/billing';
import { api, write, Bill, BillPage, BillSummary, Fruit, Sales, Shop, displayDate } from './types';
import Icon from './Icon';
import BillEditor from './BillEditor';
import FruitForm from './FruitForm';
import Signature from './Signature';
import FruitBrowser from './FruitBrowser';
import Modal from './Modal';
import DownloadInvoice from './DownloadInvoice';
import PwaRegistration from './PwaRegistration';
import BrandThemeAssets from './BrandThemeAssets';
import LoadingSkeleton from './LoadingSkeleton';
import BottomNavigation from './BottomNavigation';
import SwipeBillRow from './SwipeBillRow';
import { brandAsset, brandColor, brandColors, type BrandColor } from '../lib/brand-theme';
import type { FruitGroup } from './fruitCatalog';

function useResource<T>(path: string | null) {
  const [version,setVersion]=useState(0);
  const [state,setState]=useState<{path:string|null; data:T|null; error:string}>({path:null,data:null,error:''});
  useEffect(()=>{
    if (!path) return;
    let active=true;
    api<T>(path).then(data=>{if(active)setState({path,data,error:''});})
      .catch(err=>{if(active)setState({path,data:null,error:err.message});});
    return ()=>{active=false;};
  },[path,version]);
  const reload=useCallback(()=>{
    setState(s=>s.error?{...s,error:''}:s);
    setVersion(v=>v+1);
  },[]);
  return { data:state.path===path?state.data:null, error:state.path===path?state.error:'', reload };
}
function Status({ error, retry, kind='list' }: { error:string; retry:()=>void; kind?:React.ComponentProps<typeof LoadingSkeleton>['kind'] }) {
  return error?<div className="card stack"><p role="alert" className="error">{error}</p><button className="secondary" onClick={retry}>Try again</button></div>
    :<LoadingSkeleton kind={kind}/>;
}
function BillList({ bills, onChanged }: { bills:BillSummary[]; onChanged:()=>void }) {
  const [changing,setChanging]=useState('');
  const [removed,setRemoved]=useState<Set<string>>(()=>new Set());
  const [error,setError]=useState('');
  useEffect(()=>{
    setRemoved(old=>{
      const next=new Set([...old].filter(id=>bills.some(b=>b.id===id)));
      return next.size===old.size?old:next;
    });
  },[bills]);
  async function changeArchive(b:BillSummary) {
    if (changing) return;
    setChanging(b.id);setError('');
    try {
      const duration=window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:380;
      await Promise.all([
        write('/bills/'+encodeURIComponent(b.id)+'/archive','PATCH',{archived:!b.archivedAt}),
        new Promise(resolve=>window.setTimeout(resolve,duration))
      ]);
      setRemoved(old=>new Set([...old,b.id]));
      onChanged();
    } catch(e) { setError((e as Error).message); }
    finally { setChanging(''); }
  }
  const visible=bills.filter(b=>!removed.has(b.id));
  return <div className="stack">
    {visible.length?<div className="swipe-list">{visible.map(b=><SwipeBillRow key={b.id} href={'/bills/'+b.id}
      archived={Boolean(b.archivedAt)} disabled={Boolean(changing)} leaving={changing===b.id} onAction={()=>void changeArchive(b)}>
      <span className="avatar">{b.customer[0]?.toUpperCase() || 'B'}</span>
      <span className="grow"><b>{b.customer}</b><small>{b.id} · {displayDate(b.date)} · {formatBillTime(b.createdAt)} IST</small></span>
      <b>{formatMoney(b.total)}</b>
    </SwipeBillRow>)}</div>:<p className="card muted">No bills found.</p>}
    {error && <p className="error" role="alert">{error}</p>}
  </div>;
}
function Home() {
  const bills=useResource<BillPage>('/bills?status=active&limit=5');
  const sales=useResource<Sales>('/reports/sales?period=all');
  return <div className="stack">
    {sales.data?<div className="hero"><small>Total billed</small><h1>{formatMoney(sales.data.total)}</h1><span>{sales.data.bills} active bills</span></div>
      :<Status error={sales.error} retry={sales.reload} kind="hero"/>}
    <div className="quick">
      <Link href="/bills/new"><Icon name="plus"/>New bill</Link>
      <Link href="/fruits"><Icon name="fruit"/>Fruits</Link>
      <Link href="/bills"><Icon name="search"/>Find bill</Link>
    </div>
    <h2>Recent bills</h2>
    {bills.data?<BillList bills={bills.data.items} onChanged={bills.reload}/>:<Status error={bills.error} retry={bills.reload}/>}
    {bills.data && bills.data.total>5 && <Link className="secondary link-button" href="/bills">View all bills</Link>}
  </div>;
}
function Fruits({ fruits, refresh }: { fruits:Fruit[]; refresh:()=>void }) {
  const [query,setQuery]=useState('');
  const [editing,setEditing]=useState<FruitGroup|null|undefined>(undefined);
  const [saving,setSaving]=useState(false);
  return <div className="stack"><div className="between"><h1>Fruits</h1>
    <button className="primary" onClick={()=>setEditing(null)}><Icon name="plus" size={18}/> Add</button></div>
    <FruitBrowser fruits={fruits} query={query} onQuery={setQuery} onChoose={setEditing}/>
    {editing!==undefined && <Modal key={editing?.id || 'new'} title={editing?'Edit fruit':'Add fruit'} onClose={()=>setEditing(undefined)} canClose={!saving}>
      <FruitForm group={editing || undefined} onBusyChange={setSaving}
        onCancel={()=>setEditing(undefined)} onSaved={()=>{setEditing(undefined);refresh();}}/>
    </Modal>}
  </div>;
}
function History({ archived=false }: { archived?:boolean }) {
  const [query,setQuery]=useState('');
  const [q,setQ]=useState('');
  const [from,setFrom]=useState('');
  const [to,setTo]=useState('');
  const [offset,setOffset]=useState(0);
  useEffect(()=>{const t=setTimeout(()=>{setQ(query);setOffset(0);},250);return ()=>clearTimeout(t);},[query]);
  const params=new URLSearchParams({q,status:archived?'archived':'active',limit:'20',offset:String(offset)});
  if(from)params.set('from',from);if(to)params.set('to',to);
  const bills=useResource<BillPage>('/bills?'+params.toString());
  return <div className="stack"><h1>{archived?'Archived bills':'My bills'}</h1>
    <div className="segments bill-segments">
      <Link href="/bills" className={!archived?'selected':''} aria-current={!archived?'page':undefined}>My bills</Link>
      <Link href="/bills/archived" className={archived?'selected':''} aria-current={archived?'page':undefined}>Archived</Link>
    </div>
    <small>{archived?'Swipe left to restore a bill.':'Swipe right to archive a bill.'}</small>
    <input placeholder="Customer or RS bill number" aria-label="Search bills" value={query} onChange={e=>setQuery(e.target.value)}/>
    <div className="field-grid">
      <label>From<input type="date" value={from} onChange={e=>{setFrom(e.target.value);setOffset(0);}}/></label>
      <label>To<input type="date" value={to} onChange={e=>{setTo(e.target.value);setOffset(0);}}/></label>
    </div>
    {bills.data?<>{bills.data.items.length?<BillList bills={bills.data.items} onChanged={()=>{
      if (bills.data?.items.length===1 && offset>0) setOffset(offset-20);
      else bills.reload();
    }}/>:<p className="card muted">{archived?'No archived bills found.':'No active bills found.'}</p>}<div className="between">
      <button className="secondary" disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-20))}>Previous</button>
      <small>{bills.data.total} bills</small>
      <button className="secondary" disabled={offset+20>=bills.data.total} onClick={()=>setOffset(offset+20)}>Next</button>
    </div></>:<Status error={bills.error} retry={bills.reload}/>}
  </div>;
}
function Invoice({ id }: { id:string }) {
  const bill=useResource<Bill>('/bills/'+encodeURIComponent(id));
  const b=bill.data;
  if(!b)return <Status error={bill.error} retry={bill.reload} kind="invoice"/>;
  return <div className="stack">
    <div className="between no-print"><h1>Invoice</h1><span className="badge">{b.archivedAt?'Archived':'Saved'}</span></div>
    <article className="invoice">
      <header className="invoice-header">
        <div><h2>{b.shop.name}</h2><p>{b.shop.vendor}</p>{b.shop.address && <p>{b.shop.address}</p>}
          {b.shop.phone && <p>Phone {b.shop.phone}</p>}</div>
        <img className="invoice-fruit-art" src="/invoice-fruits.svg" width={200} height={90} alt="" aria-hidden="true"/>
      </header>
      <div className="invoice-meta"><div><small>Billed to</small><b>{b.customer}</b></div>
        <div><small>Bill created</small><small>{formatBillTimestamp(b.createdAt)}</small><b>{b.id}</b></div></div>
      <table><thead><tr><th>#</th><th>Fruit</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
        <tbody>{b.items.map((i,n)=><tr key={n}><td>{n+1}</td><td>{i.name}</td><td>{i.quantity} {i.unit}</td>
          <td>{formatMoney(i.rate)}</td><td>{formatMoney(i.amount)}</td></tr>)}</tbody></table>
      <div className="grand"><b>Grand total</b><strong>{formatMoney(b.total)}</strong></div>
      <p className="words">{amountInWords(b.total)}</p>
      <div className="invoice-bottom">
        <div><small>Total items</small><b>{b.items.length}</b></div>
        <div className="invoice-sign">{b.shop.signature && <img src={b.shop.signature} alt="Shop signature"/>}
          <small>Authorised signature</small></div>
      </div>
      <footer>Thank you, visit again!</footer>
    </article>
    <div className="stack no-print">
      <DownloadInvoice key={b.id} id={b.id} customer={b.customer}/>
      <button className="secondary" onClick={()=>window.print()}>Print invoice</button>
    </div>
  </div>;
}
function Reports() {
  const [range,setRange]=useState<'today'|'7days'|'30days'|'all'|'dates'>('today');
  const [includeArchived,setIncludeArchived]=useState(false);
  const [customFrom,setCustomFrom]=useState('');
  const [customTo,setCustomTo]=useState('');
  const validDates=Boolean(customFrom && customTo && customFrom<=customTo);
  const rangePath=range==='dates'?(validDates?'/reports/sales?from='+customFrom+'&to='+customTo:null)
    :'/reports/sales?period='+range;
  const path=rangePath?rangePath+'&includeArchived='+includeArchived:null;
  const sales=useResource<Sales>(path);
  useEffect(()=>{
    function refresh() { if (document.visibilityState==='visible') sales.reload(); }
    const timer=window.setInterval(refresh,60000);
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('focus',refresh);
    return ()=>{
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',refresh);
      window.removeEventListener('focus',refresh);
    };
  },[sales.reload]);
  const d=sales.data;
  const max=Math.max(1,...(d?.daily || []).map(x=>Number(x.total)));
  return <div className="stack"><h1>Sales reports</h1>
    <div className="segments">{([['today','Today'],['7days','7 days'],['30days','30 days'],['all','All'],['dates','Dates']] as const).map(([n,label])=>
      <button key={n} aria-pressed={range===n} className={range===n?'selected':''} onClick={()=>setRange(n)}>{label}</button>)}</div>
    <label className="check-label"><input type="checkbox" checked={includeArchived}
      onChange={e=>setIncludeArchived(e.target.checked)}/> Include archived bills</label>
    {range==='dates' && <div className="field-grid">
      <label>From<input type="date" value={customFrom} onChange={e=>setCustomFrom(e.target.value)}/></label>
      <label>To<input type="date" value={customTo} onChange={e=>setCustomTo(e.target.value)}/></label></div>}
    {range==='dates' && !validDates?<p className="card muted">Choose a valid date range.</p>
      :d?<><div className="hero"><small>{range==='today'?'Today’s sales':'Sales in period'}</small><h1>{formatMoney(d.total)}</h1><span>{d.bills} bills · {d.customers} customers</span></div>
        <small>{range==='all'?'All time':range==='today'?displayDate(d.from):d.from===d.to?displayDate(d.from):displayDate(d.from)+' – '+displayDate(d.to)} · {d.includeArchived?'Includes archived bills':'Active bills only'}</small>
        <div className="field-grid"><div className="card"><small>Average bill</small><h2>{formatMoney(d.bills?Number(d.total)/d.bills:0)}</h2></div>
          <div className="card"><small>Bills</small><h2>{d.bills}</h2></div></div>
        <h2>Daily sales</h2><div className="card stack">{d.daily.length?d.daily.map(x=><div className="stack tight" key={x.date}>
          <div className="between"><small>{displayDate(x.date)} · {x.bills} {x.bills===1?'bill':'bills'}</small><b>{formatMoney(x.total)}</b></div>
          <div className="track"><i style={{width:Math.max(1,Number(x.total)/max*100)+'%'}}/></div></div>):<small>No sales in this period.</small>}</div>
        <h2>Fruit sold</h2><div className="card stack">{d.fruits.length?d.fruits.map(x=><div className="between" key={x.name+x.unit+(x.categoryName || '')}>
          <span><b>{x.name}</b><small>{x.categoryName && !x.name.toLowerCase().includes(x.categoryName.toLowerCase()) ? x.categoryName+' · ':''}{x.quantity} {x.unit}</small></span><b>{formatMoney(x.total)}</b></div>):<small>No fruit sales.</small>}</div>
        <h2>Top customers</h2><div className="card stack">{d.customersList.length?d.customersList.map(x=><div className="between" key={x.name}>
          <b>{x.name}</b><b>{formatMoney(x.total)}</b></div>):<small>No customers yet.</small>}</div>
      </>:<Status error={sales.error} retry={sales.reload} kind="reports"/>}
  </div>;
}
function ShopSettings({ onSaved }: { onSaved:()=>void }) {
  const shop=useResource<Shop>('/shop');
  const [editing,setEditing]=useState(false);
  const [saving,setSaving]=useState(false);
  const [saved,setSaved]=useState(false);
  if(!shop.data)return <Status error={shop.error} retry={shop.reload} kind="settings"/>;
  return <div className="stack"><h1>Shop details</h1>
    <div className="card stack"><b>{shop.data.name}</b>
      {shop.data.vendor && <span>{shop.data.vendor}</span>}
      {shop.data.address && <span>{shop.data.address}</span>}
      {shop.data.phone && <span>{shop.data.phone}</span>}
      <button className="secondary" onClick={()=>{setSaved(false);setEditing(true);}}>Edit details</button>
    </div>
    {saved && <p role="status" className="success">Shop details saved.</p>}
    {editing && <Modal title="Edit shop details" onClose={()=>setEditing(false)} canClose={!saving}>
      <ShopForm initial={shop.data} onBusyChange={setSaving} onSaved={()=>{setEditing(false);setSaved(true);shop.reload();onSaved();}}/>
    </Modal>}
  </div>;
}
function ShopForm({ initial, onSaved, onBusyChange }: { initial:Shop; onSaved:()=>void; onBusyChange:(busy:boolean)=>void }) {
  const [value,setValue]=useState(initial);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  function field(k:keyof Shop,v:string){setValue(s=>({...s,[k]:v}));}
  return <form className="stack" onSubmit={async e=>{
    e.preventDefault();setBusy(true);onBusyChange(true);setError('');
    try {await write('/shop','PATCH',value);onSaved();}
    catch(err){setError((err as Error).message);}finally{setBusy(false);onBusyChange(false);}
  }}>
    <div className="stack">
      {([['name','Shop name'],['vendor','Vendor name'],['address','Address'],['phone','Phone number']] as const).map(([k,label])=>
        <label key={k}>{label}<input required={k==='name'} type={k==='phone'?'tel':'text'} value={value[k]}
          onChange={e=>field(k,e.target.value)}/></label>)}
      <label>Authorised signature</label><Signature value={value.signature} onChange={v=>field('signature',v)}/>
    </div>
    {error && <p role="alert" className="error">{error}</p>}
    <button className="primary" aria-busy={busy} disabled={busy}>{busy?'Saving…':'Save details'}</button>
  </form>;
}
export default function BillingApp({ path }: { path:string }) {
  const router=useRouter();
  const fruits=useResource<Fruit[]>('/fruits');
  const shop=useResource<Shop>('/shop');
  const [dark,setDark]=useState(false);
  const [color,setColor]=useState<BrandColor>('berry');
  useEffect(()=>{
    setDark(localStorage.getItem('fruit-theme')==='dark');
    setColor(brandColor(localStorage.getItem('fruit-color')));
    function syncTheme(event:StorageEvent) {
      if(event.key==='fruit-theme' || event.key===null) setDark(localStorage.getItem('fruit-theme')==='dark');
      if(event.key==='fruit-color' || event.key===null) setColor(brandColor(localStorage.getItem('fruit-color')));
    }
    window.addEventListener('storage',syncTheme);
    return ()=>window.removeEventListener('storage',syncTheme);
  },[]);
  useEffect(()=>{document.documentElement.dataset.theme=dark?'dark':'light';document.documentElement.dataset.color=color;},[dark,color]);
  let screen;
  if(path==='/') screen=<Home/>;
  else if(path==='/fruits') screen=fruits.data?<Fruits fruits={fruits.data} refresh={fruits.reload}/>:<Status error={fruits.error} retry={fruits.reload} kind="fruits"/>;
  else if(path==='/bills/new') screen=fruits.data?<BillEditor fruits={fruits.data} onSaved={b=>router.push('/bills/'+b.id)}/>:<Status error={fruits.error} retry={fruits.reload} kind="bill-editor"/>;
  else if(path==='/bills') screen=<History/>;
  else if(path==='/bills/archived') screen=<History archived/>;
  else if(path.startsWith('/bills/') && isBillId(path.slice('/bills/'.length))) screen=<Invoice id={path.slice('/bills/'.length)}/>;
  else if(path==='/reports') screen=<Reports/>;
  else if(path==='/settings') screen=<div className="stack"><ShopSettings onSaved={shop.reload}/>
    <div className="card stack"><h2>Colour theme</h2><div className="segments">
      {brandColors.map(c=><button key={c} className={color===c?'selected':''} onClick={()=>{setColor(c);localStorage.setItem('fruit-color',c);}}>{c}</button>)}
    </div></div></div>;
  else screen=<div className="card"><h1>Page not found</h1><Link href="/">Go home</Link></div>;
  return <div className="shell">
    <PwaRegistration/>
    <BrandThemeAssets color={color} dark={dark}/>
    <header className="top no-print">
      <Link href="/" className="logo" aria-label="Home"><img src={brandAsset(color,dark,'mark.svg')} width="44" height="44" alt=""/></Link>
      <div className="brand grow"><b>{shop.data?.name || 'Gupta Fruit Center'}</b><small>{shop.data?.vendor || 'RS Fruits'}</small></div>
      <Link href="/settings" className="icon-button" aria-label="Shop settings"><Icon name="shop"/></Link>
      <button className="icon-button" aria-label="Switch light or dark mode" onClick={()=>{setDark(!dark);localStorage.setItem('fruit-theme',!dark?'dark':'light');}}><Icon name={dark?'sun':'moon'}/></button>
    </header>
    <main key={path}>{screen}</main>
    <BottomNavigation/>
  </div>;
}
