'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { amountInWords, businessDate, formatBillTime, formatBillTimestamp, formatMoney, isBillId } from '@fruit/billing';
import { write, Bill, BillPage, BillSummary, Fruit, Sales, Shop, displayDate } from './types';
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
import SelectField from './SelectField';
import { useResource } from '../lib/use-resource';
import { attachBillOrigin, hasBillOrigin, rememberBillList, useBillListReturn } from '../lib/bill-list-return';
import { resourceCache } from '../lib/resource-cache';
import { billListPath, billPeriods, billSorts, defaultBillFilters, validBillAmounts, type BillFilters, type BillPeriod, type BillSort } from '../lib/bill-filters';
import { brandAsset, brandColor, brandColors, type BrandColor } from '../lib/brand-theme';
import type { FruitGroup } from './fruitCatalog';

function Status({ error, retry, kind='list' }: { error:string; retry:()=>void; kind?:React.ComponentProps<typeof LoadingSkeleton>['kind'] }) {
  return error?<div className="card stack"><p role="alert" className="error">{error}</p><button className="secondary" onClick={retry}>Try again</button></div>
    :<LoadingSkeleton kind={kind}/>;
}
function BillList({ bills, onChanged, onOpen }: { bills:BillSummary[]; onChanged:()=>void; onOpen?:(href:string)=>void }) {
  const [changing,setChanging]=useState('');
  const [pendingArchive,setPendingArchive]=useState<BillSummary|null>(null);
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
      archived={Boolean(b.archivedAt)} disabled={Boolean(changing)} leaving={changing===b.id}
      onOpen={()=>onOpen?.('/bills/'+b.id)}
      onAction={()=>b.archivedAt?void changeArchive(b):setPendingArchive(b)}>
      <span className="avatar">{b.customer[0]?.toUpperCase() || 'B'}</span>
      <span className="grow"><b>{b.customer}</b><small>{b.id} · {displayDate(b.date)} · {formatBillTime(b.createdAt)} IST</small></span>
      <b>{formatMoney(b.total)}</b>
    </SwipeBillRow>)}</div>:<p className="card muted">No bills found.</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {pendingArchive && <Modal title="Archive bill?" onClose={()=>setPendingArchive(null)}>
      <p>Move {pendingArchive.id} to Archived bills? You can restore it later.</p>
      <button className="primary" onClick={()=>{
        const bill=pendingArchive;setPendingArchive(null);void changeArchive(bill);
      }}>Archive</button>
      <button className="secondary" onClick={()=>setPendingArchive(null)}>Cancel</button>
    </Modal>}
  </div>;
}
function Home() {
  const bills=useResource<BillPage>('/bills?status=active&limit=5');
  const sales=useResource<Sales>('/reports/sales?period=all');
  useBillListReturn('/',Boolean(bills.data && (sales.data || sales.error)));
  return <div className="stack bill-screen-enter">
    {sales.data?<div className="hero"><small>Total billed</small><h1>{formatMoney(sales.data.total)}</h1><span>{sales.data.bills} active bills</span></div>
      :<Status error={sales.error} retry={sales.reload} kind="hero"/>}
    <div className="quick">
      <Link href="/bills/new"><Icon name="plus"/>New bill</Link>
      <Link href="/fruits"><Icon name="fruit"/>Fruits</Link>
      <Link href="/bills"><Icon name="search"/>Find bill</Link>
    </div>
    <h2>Recent bills</h2>
    {bills.data?<BillList bills={bills.data.items} onOpen={href=>rememberBillList('/',href)}
      onChanged={()=>{bills.reload();sales.reload();}}/>:<Status error={bills.error} retry={bills.reload}/>}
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
function History() {
  const pathname=usePathname();
  const archived=pathname==='/bills/archived';
  const tab=archived?'archived':'active';
  const [filters,setFilters]=useState(()=>{
    const initial={active:defaultBillFilters('today'),archived:defaultBillFilters('all')};
    return initial;
  });
  const current=filters[tab];
  const [today,setToday]=useState(()=>businessDate());
  const [moreOpen,setMoreOpen]=useState(false);
  const [draft,setDraft]=useState<{min:string;max:string;sort:BillSort}>({min:'',max:'',sort:'newest'});
  const [draftError,setDraftError]=useState('');
  function update(patch:Partial<BillFilters>) {
    setFilters(old=>({...old,[tab]:{...old[tab],...patch}}));
  }
  useEffect(()=>{
    function refreshDate() { setToday(businessDate()); }
    refreshDate();
    const timer=window.setInterval(refreshDate,60000);
    window.addEventListener('focus',refreshDate);
    document.addEventListener('visibilitychange',refreshDate);
    return ()=>{
      window.clearInterval(timer);
      window.removeEventListener('focus',refreshDate);
      document.removeEventListener('visibilitychange',refreshDate);
    };
  },[]);
  useEffect(()=>{
    if (current.query===current.q) return;
    const timer=window.setTimeout(()=>{
      setFilters(old=>({...old,[tab]:{...old[tab],q:current.query.trim(),offset:0}}));
    },250);
    return ()=>window.clearTimeout(timer);
  },[tab,current.query,current.q]);
  useEffect(()=>{
    const other=archived?'active':'archived';
    const path=billListPath(other,defaultBillFilters(archived?'today':'all'),today);
    if (path) void resourceCache.ensure(path);
  },[archived,today]);
  function switchTab(event:{preventDefault:()=>void}, href:string) {
    event.preventDefault();
    if (window.location.pathname!==href) window.history.pushState(null,'',href);
  }
  function choosePeriod(value:string) {
    update({period:value as BillPeriod,offset:0,
      month:current.month || today.slice(0,7),from:current.from || today,to:current.to || today});
  }
  function openMore() {
    setDraft({min:current.min,max:current.max,sort:current.sort});
    setDraftError('');setMoreOpen(true);
  }
  function applyMore() {
    const min=draft.min.trim(), max=draft.max.trim();
    if (!validBillAmounts(min,max)) {
      setDraftError('Enter valid amounts with up to two decimal places. Minimum must not exceed maximum.');
      return;
    }
    update({min,max,sort:draft.sort,offset:0});setMoreOpen(false);
  }
  const path=billListPath(tab,current,today);
  const bills=useResource<BillPage>(path);
  useBillListReturn(pathname,Boolean(bills.data),setFilters);
  const extraFilters=Boolean(current.min || current.max || current.sort!=='newest');
  const offset=current.offset;
  return <div className="stack bill-screen-enter"><h1>{archived?'Archived bills':'My bills'}</h1>
    <div className="segments bill-segments">
      <Link href="/bills" prefetch={false} onNavigate={e=>switchTab(e,'/bills')} className={!archived?'selected':''} aria-current={!archived?'page':undefined}>My bills</Link>
      <Link href="/bills/archived" prefetch={false} onNavigate={e=>switchTab(e,'/bills/archived')} className={archived?'selected':''} aria-current={archived?'page':undefined}>Archived</Link>
    </div>
    <small>{archived?'Swipe left to restore a bill.':'Swipe right to archive a bill.'}</small>
    <input placeholder="Customer or RS bill number" aria-label="Search bills" maxLength={150}
      value={current.query} onChange={e=>update({query:e.target.value})}/>
    <SelectField label="Date range" value={current.period}
      options={billPeriods.map(([value,label])=>({value,label}))} onChange={choosePeriod}/>
    {current.period==='month' && <label>Month<input type="month" value={current.month}
      onChange={e=>update({month:e.target.value,offset:0})}/></label>}
    {current.period==='dates' && <div className="field-grid">
      <label>From<input type="date" value={current.from} onChange={e=>update({from:e.target.value,offset:0})}/></label>
      <label>To<input type="date" value={current.to} onChange={e=>update({to:e.target.value,offset:0})}/></label>
    </div>}
    <div className="between bill-filter-actions">
      <button className="secondary" onClick={openMore}>More filters{extraFilters?' •':''}</button>
      <button className="filter-reset" onClick={()=>setFilters(old=>({...old,[tab]:defaultBillFilters(archived?'all':'today')}))}>Reset</button>
    </div>
    {!today?<LoadingSkeleton kind="list"/>:!path?<p className="card muted" role="status">Choose a valid date range.</p>
      :bills.data?<>{bills.data.items.length?<BillList bills={bills.data.items}
        onOpen={href=>rememberBillList(pathname,href,filters)} onChanged={()=>{
        if (bills.data?.items.length===1 && offset>0) update({offset:offset-20});
        else bills.reload();
      }}/>:<p className="card muted">{archived?'No archived bills found.':'No active bills found.'}</p>}<div className="between">
        <button className="secondary" disabled={!offset} onClick={()=>update({offset:Math.max(0,offset-20)})}>Previous</button>
        <small>{bills.data.total} bills</small>
        <button className="secondary" disabled={offset+20>=bills.data.total} onClick={()=>update({offset:offset+20})}>Next</button>
      </div></>:<Status error={bills.error} retry={bills.reload}/>}
    {moreOpen && <Modal title="More filters" onClose={()=>setMoreOpen(false)}>
      <label>Minimum amount (₹)<input inputMode="decimal" placeholder="No minimum" value={draft.min}
        onChange={e=>setDraft(old=>({...old,min:e.target.value}))}/></label>
      <label>Maximum amount (₹)<input inputMode="decimal" placeholder="No maximum" value={draft.max}
        onChange={e=>setDraft(old=>({...old,max:e.target.value}))}/></label>
      <SelectField label="Sort by" value={draft.sort} options={billSorts.map(([value,label])=>({value,label}))}
        onChange={value=>setDraft(old=>({...old,sort:value as BillSort}))}/>
      {draftError && <p className="error" role="alert">{draftError}</p>}
      <button className="primary" onClick={applyMore}>Apply</button>
      <button className="secondary" onClick={()=>setDraft({min:'',max:'',sort:'newest'})}>Clear</button>
    </Modal>}
  </div>;
}
function Invoice({ id }: { id:string }) {
  const router=useRouter();
  const bill=useResource<Bill>('/bills/'+encodeURIComponent(id));
  useEffect(()=>{attachBillOrigin(id);},[id]);
  const b=bill.data;
  return <div className="stack bill-screen-enter">
    <button type="button" className="text-button invoice-back no-print" onClick={()=>{
      if (hasBillOrigin()) router.back(); else router.push('/bills');
    }}>← Back</button>
    {!b?<Status error={bill.error} retry={bill.reload} kind="invoice"/>:<>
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
    </>}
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
        <h2>Fruit sold</h2><div className="card stack">{d.fruits.length?d.fruits.map(x=><div className="between" key={x.name+x.unit+(x.varietyName || '')}>
          <span><b>{x.name}</b><small>{x.varietyName && !x.name.toLowerCase().includes(x.varietyName.toLowerCase()) ? x.varietyName+' · ':''}{x.quantity} {x.unit}</small></span><b>{formatMoney(x.total)}</b></div>):<small>No fruit sales.</small>}</div>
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
  else if(path==='/bills' || path==='/bills/archived') screen=<History/>;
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
    <main>{screen}</main>
    <BottomNavigation/>
  </div>;
}
