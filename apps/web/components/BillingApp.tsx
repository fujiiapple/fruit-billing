'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { amountInWords, businessDate, formatMoney } from '@fruit/billing';
import { api, write, Bill, BillPage, BillSummary, Fruit, Sales, Shop, displayDate, offsetDate } from './types';
import Icon from './Icon';
import BillEditor from './BillEditor';
import FruitForm from './FruitForm';
import Signature from './Signature';
import FruitBrowser from './FruitBrowser';
import Modal from './Modal';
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
  return { data:state.path===path?state.data:null, error:state.path===path?state.error:'', reload:()=>setVersion(v=>v+1) };
}
function Status({ error, retry }: { error:string; retry:()=>void }) {
  return error?<div className="card stack"><p role="alert" className="error">{error}</p><button className="secondary" onClick={retry}>Try again</button></div>
    :<p className="card muted" role="status">Loading…</p>;
}
function BillList({ bills }: { bills:BillSummary[] }) {
  return <div className="stack">{bills.length?bills.map(b=><Link className="card bill-link" href={'/bills/'+b.id} key={b.id}>
    <span className="avatar">{b.customer[0]?.toUpperCase() || 'B'}</span>
    <span className="grow"><b>{b.customer}</b><small>{b.id} · {displayDate(b.date)}</small></span>
    <b>{formatMoney(b.total)}</b>
  </Link>):<p className="card muted">No bills found.</p>}</div>;
}
function Home() {
  const [today,setToday]=useState('');
  useEffect(()=>setToday(businessDate()),[]);
  const bills=useResource<BillPage>('/bills?limit=5');
  const sales=useResource<Sales>(today?'/reports/sales?from=1900-01-01&to='+today:null);
  return <div className="stack">
    {sales.data?<div className="hero"><small>Total billed</small><h1>{formatMoney(sales.data.total)}</h1><span>{sales.data.bills} saved bills</span></div>
      :<Status error={sales.error} retry={sales.reload}/>}
    <div className="quick">
      <Link href="/bills/new"><Icon name="plus"/>New bill</Link>
      <Link href="/fruits"><Icon name="fruit"/>Fruits</Link>
      <Link href="/bills"><Icon name="search"/>Find bill</Link>
    </div>
    <h2>Recent bills</h2>
    {bills.data?<BillList bills={bills.data.items}/>:<Status error={bills.error} retry={bills.reload}/>}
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
  const [query,setQuery]=useState('');
  const [q,setQ]=useState('');
  const [from,setFrom]=useState('');
  const [to,setTo]=useState('');
  const [offset,setOffset]=useState(0);
  useEffect(()=>{const t=setTimeout(()=>{setQ(query);setOffset(0);},250);return ()=>clearTimeout(t);},[query]);
  const params=new URLSearchParams({q,limit:'20',offset:String(offset)});
  if(from)params.set('from',from);if(to)params.set('to',to);
  const bills=useResource<BillPage>('/bills?'+params.toString());
  return <div className="stack"><h1>Saved bills</h1>
    <input placeholder="Customer or RS bill number" aria-label="Search bills" value={query} onChange={e=>setQuery(e.target.value)}/>
    <div className="field-grid">
      <label>From<input type="date" value={from} onChange={e=>{setFrom(e.target.value);setOffset(0);}}/></label>
      <label>To<input type="date" value={to} onChange={e=>{setTo(e.target.value);setOffset(0);}}/></label>
    </div>
    {bills.data?<><BillList bills={bills.data.items}/><div className="between">
      <button className="secondary" disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-20))}>Previous</button>
      <small>{bills.data.total} bills</small>
      <button className="secondary" disabled={offset+20>=bills.data.total} onClick={()=>setOffset(offset+20)}>Next</button>
    </div></>:<Status error={bills.error} retry={bills.reload}/>}
  </div>;
}
function Invoice({ id }: { id:string }) {
  const bill=useResource<Bill>('/bills/'+encodeURIComponent(id));
  const b=bill.data;
  if(!b)return <Status error={bill.error} retry={bill.reload}/>;
  return <div className="stack">
    <div className="between no-print"><h1>Invoice</h1><span className="badge">Saved</span></div>
    <article className="invoice">
      <header className="invoice-header">
        <div><h2>{b.shop.name}</h2><p>{b.shop.vendor}</p>{b.shop.address && <p>{b.shop.address}</p>}
          {b.shop.phone && <p>Phone {b.shop.phone}</p>}</div>
        <img className="invoice-fruit-art" src="/invoice-fruits.svg" width={200} height={90} alt="" aria-hidden="true"/>
      </header>
      <div className="invoice-meta"><div><small>Billed to</small><b>{b.customer}</b></div>
        <div><small>{displayDate(b.date)}</small><b>{b.id}</b></div></div>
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
      <a className="primary link-button" href={'/api/bills/'+b.id+'/pdf'}><Icon name="down" size={18}/>Download PDF</a>
      <button className="secondary" onClick={()=>window.print()}>Print invoice</button>
    </div>
  </div>;
}
function Reports() {
  const [today,setToday]=useState('');
  const [range,setRange]=useState(7);
  const [customFrom,setCustomFrom]=useState('');
  const [customTo,setCustomTo]=useState('');
  useEffect(()=>setToday(businessDate()),[]);
  const from=range===0?customFrom:today?range===99999?'1900-01-01':offsetDate(today,1-range):'';
  const to=range===0?customTo:today;
  const sales=useResource<Sales>(from && to && from<=to?'/reports/sales?from='+from+'&to='+to:null);
  const d=sales.data;
  const max=Math.max(1,...(d?.daily || []).map(x=>Number(x.total)));
  return <div className="stack"><h1>Sales reports</h1>
    <div className="segments">{[[1,'Today'],[7,'7 days'],[30,'30 days'],[99999,'All'],[0,'Dates']].map(([n,label])=>
      <button key={n} className={range===n?'selected':''} onClick={()=>setRange(Number(n))}>{label}</button>)}</div>
    {range===0 && <div className="field-grid">
      <label>From<input type="date" value={customFrom} onChange={e=>setCustomFrom(e.target.value)}/></label>
      <label>To<input type="date" value={customTo} onChange={e=>setCustomTo(e.target.value)}/></label></div>}
    {range===0 && (!from || !to || from>to)?<p className="card muted">Choose a valid date range.</p>
      :d?<><div className="hero"><small>Sales in period</small><h1>{formatMoney(d.total)}</h1><span>{d.bills} bills · {d.customers} customers</span></div>
        <div className="field-grid"><div className="card"><small>Average bill</small><h2>{formatMoney(d.bills?Number(d.total)/d.bills:0)}</h2></div>
          <div className="card"><small>Bills</small><h2>{d.bills}</h2></div></div>
        <h2>Daily sales</h2><div className="card stack">{d.daily.length?d.daily.map(x=><div className="stack tight" key={x.date}>
          <div className="between"><small>{displayDate(x.date)}</small><b>{formatMoney(x.total)}</b></div>
          <div className="track"><i style={{width:Math.max(1,Number(x.total)/max*100)+'%'}}/></div></div>):<small>No sales in this period.</small>}</div>
        <h2>Fruit sold</h2><div className="card stack">{d.fruits.length?d.fruits.map(x=><div className="between" key={x.name+x.unit+(x.categoryName || '')}>
          <span><b>{x.name}</b><small>{x.categoryName && !x.name.toLowerCase().includes(x.categoryName.toLowerCase()) ? x.categoryName+' · ':''}{x.quantity} {x.unit}</small></span><b>{formatMoney(x.total)}</b></div>):<small>No fruit sales.</small>}</div>
        <h2>Top customers</h2><div className="card stack">{d.customersList.length?d.customersList.map(x=><div className="between" key={x.name}>
          <b>{x.name}</b><b>{formatMoney(x.total)}</b></div>):<small>No customers yet.</small>}</div>
      </>:<Status error={sales.error} retry={sales.reload}/>}
  </div>;
}
function ShopSettings({ onSaved }: { onSaved:()=>void }) {
  const shop=useResource<Shop>('/shop');
  const [editing,setEditing]=useState(false);
  const [saving,setSaving]=useState(false);
  const [saved,setSaved]=useState(false);
  if(!shop.data)return <Status error={shop.error} retry={shop.reload}/>;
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
    <button className="primary" disabled={busy}>{busy?'Saving…':'Save details'}</button>
  </form>;
}
const nav=[['/','home','Home'],['/fruits','fruit','Fruits'],['/bills/new','plus','New bill'],['/bills','bills','Bills'],['/reports','chart','Reports']];
export default function BillingApp({ path }: { path:string }) {
  const router=useRouter();
  const fruits=useResource<Fruit[]>('/fruits');
  const shop=useResource<Shop>('/shop');
  const [dark,setDark]=useState(false);
  const [color,setColor]=useState('navy');
  useEffect(()=>{
    setDark(localStorage.getItem('fruit-theme')==='dark');
    setColor(localStorage.getItem('fruit-color') || 'navy');
  },[]);
  useEffect(()=>{document.documentElement.dataset.theme=dark?'dark':'light';document.documentElement.dataset.color=color;},[dark,color]);
  let screen;
  if(path==='/') screen=<Home/>;
  else if(path==='/fruits') screen=fruits.data?<Fruits fruits={fruits.data} refresh={fruits.reload}/>:<Status error={fruits.error} retry={fruits.reload}/>;
  else if(path==='/bills/new') screen=fruits.data?<BillEditor fruits={fruits.data} onSaved={b=>router.push('/bills/'+b.id)}/>:<Status error={fruits.error} retry={fruits.reload}/>;
  else if(path==='/bills') screen=<History/>;
  else if(/^\/bills\/RS-\d{6,}$/.test(path)) screen=<Invoice id={path.split('/')[2]}/>;
  else if(path==='/reports') screen=<Reports/>;
  else if(path==='/settings') screen=<div className="stack"><ShopSettings onSaved={shop.reload}/>
    <div className="card stack"><h2>Colour theme</h2><div className="segments">
      {['navy','orange','plum','berry','ocean'].map(c=><button key={c} className={color===c?'selected':''} onClick={()=>{setColor(c);localStorage.setItem('fruit-color',c);}}>{c}</button>)}
    </div></div></div>;
  else screen=<div className="card"><h1>Page not found</h1><Link href="/">Go home</Link></div>;
  return <div className="shell">
    <header className="top no-print">
      <Link href="/" className="logo" aria-label="Home"><Icon name="fruit" size={25}/></Link>
      <div className="brand grow"><b>{shop.data?.name || 'Gupta Fruit Center'}</b><small>{shop.data?.vendor || 'RS Fruits'}</small></div>
      <Link href="/settings" className="icon-button" aria-label="Shop settings"><Icon name="shop"/></Link>
      <button className="icon-button" aria-label="Switch light or dark mode" onClick={()=>{setDark(!dark);localStorage.setItem('fruit-theme',!dark?'dark':'light');}}><Icon name={dark?'sun':'moon'}/></button>
    </header>
    <main key={path}>{screen}</main>
    <nav className="bottom-nav no-print" aria-label="Main navigation">{nav.map(([href,icon,label])=>
      <Link key={href} href={href} className={(path===href || href==='/bills' && path.startsWith('/bills/RS-'))?'active':''}>
        <span className={icon==='plus'?'nav-plus':''}><Icon name={icon}/></span>{label}</Link>)}</nav>
  </div>;
}
