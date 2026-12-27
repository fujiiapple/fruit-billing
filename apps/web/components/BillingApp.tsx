'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { amountInWords, billDisplayId, businessDate, formatBillTime, formatBillTimestamp, formatMoney, isBillId, isUuid, PAYMENT_METHODS } from '@fruit/billing';
import { write, Bill, BillPage, BillSummary, CustomerDetail, Fruit, PaymentMethod, Sales, Shop, displayDate } from './types';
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
import CustomersScreen from './CustomersScreen';
import CustomerDetailScreen from './CustomerDetailScreen';
import PaymentsScreen from './PaymentsScreen';
import LoginScreen, { type AuthUser } from './LoginScreen';
import { api } from '../lib/api-client';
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
      <span className="grow"><b>{b.customer}</b><small>{billDisplayId(b)} · {displayDate(b.date)} · {formatBillTime(b.createdAt)} IST</small>
      <span className="pill-row">
        <span className={'status-pill status-'+b.paymentStatus}>
          {b.paymentStatus==='paid'?'Paid':b.paymentStatus==='partial'?'Partial · Due '+formatMoney(b.balance):'Unpaid'}
        </span>
      </span></span>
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
    <div className="quick quick-4">
      <Link href="/bills/new"><Icon name="plus"/>New bill</Link>
      <Link href="/customers"><Icon name="users"/>Customers</Link>
      <Link href="/payments"><Icon name="cash"/>Payments</Link>
      <Link href="/fruits"><Icon name="fruit"/>Fruits</Link>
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
function CustomerNewBill({ customerId, fruits }: { customerId:string; fruits:Fruit[] }) {
  const router=useRouter();
  const detail=useResource<CustomerDetail>('/customers/'+encodeURIComponent(customerId));
  const [params,setParams]=useState<{baseBillId?:string; newChain:boolean}>({newChain:false});
  useEffect(()=>{
    const qs=new URLSearchParams(window.location.search);
    const base=qs.get('baseBillId') || undefined;
    const isNew=qs.get('newChain')==='1';
    setParams({baseBillId:base,newChain:isNew});
  },[]);
  const c=detail.data;
  if (!c) return <Status error={detail.error} retry={detail.reload} kind="bill-editor"/>;
  const targetChain=params.baseBillId
    ? c.chains.find(ch=>ch.baseBillId===params.baseBillId)
    : (!params.newChain && c.chains.length===1 ? c.chains[0] : undefined);
  if (params.baseBillId && !targetChain) {
    return <div className="stack">
      <Link href={'/customers/'+c.id} className="text-button invoice-back">← {c.name}</Link>
      <div className="card stack"><p role="alert" className="error">Bill ID {params.baseBillId} was not found for this customer.</p></div>
    </div>;
  }
  if (targetChain?.latestArchived) {
    return <div className="stack">
      <Link href={'/customers/'+c.id} className="text-button invoice-back">← {c.name}</Link>
      <div className="card stack notice-banner">
        <p>Latest bill {targetChain.baseBillId} #{targetChain.latestVersion} is archived. Restore it before creating a new version.</p>
        <Link href={'/bills/'+targetChain.latestBillId} className="secondary link-button">Open archived bill</Link>
      </div>
    </div>;
  }
  const carryPaise=targetChain?Math.round(Number(targetChain.balanceDue || 0)*100):0;
  return <div className="stack">
    <Link href={'/customers/'+c.id} className="text-button invoice-back">← {c.name}</Link>
    <BillEditor
      key={(targetChain?.baseBillId || 'new-chain')+'-'+c.id}
      fruits={fruits}
      customerContext={{
        id:c.id,
        name:c.name,
        ...(targetChain ? { baseBillId: targetChain.baseBillId } : { startNewChain: true }),
        latestVersion:targetChain?.latestVersion || 0,
        carryForward:targetChain?.balanceDue || '0.00',
        carryForwardPaise:carryPaise,
      }}
      onSaved={b=>router.push('/bills/'+b.id)}
    />
  </div>;
}
function Invoice({ id, isAdmin = false }: { id:string; isAdmin?:boolean }) {
  const router=useRouter();
  const [activeId,setActiveId]=useState(id);
  const [lastBill,setLastBill]=useState<Bill|null>(null);
  const bill=useResource<Bill>('/bills/'+encodeURIComponent(activeId));
  const [paying,setPaying]=useState(false);
  const [editingPay,setEditingPay]=useState<{id:string; amount:string; method:PaymentMethod; note:string}|null>(null);
  const [payAmount,setPayAmount]=useState('');
  const [payMethod,setPayMethod]=useState<PaymentMethod>('cash');
  const [payNote,setPayNote]=useState('');
  const [payBusy,setPayBusy]=useState(false);
  const [payError,setPayError]=useState('');
  const [deletePayId,setDeletePayId]=useState<string|null>(null);
  const [confirmDeleteBill,setConfirmDeleteBill]=useState(false);

  useEffect(()=>{ setActiveId(id); },[id]);
  useEffect(()=>{ attachBillOrigin(activeId); },[activeId]);
  useEffect(()=>{
    function onPop() {
      const m=window.location.pathname.match(/^\/bills\/([^/]+)$/);
      if (m && isBillId(m[1])) setActiveId(m[1]);
    }
    window.addEventListener('popstate',onPop);
    return ()=>window.removeEventListener('popstate',onPop);
  },[]);
  useEffect(()=>{
    if (bill.data) setLastBill(bill.data);
  },[bill.data]);
  // Silently prefetch nearby sibling versions so switching chips is instant with no flicker.
  useEffect(()=>{
    const versions=bill.data?.versions;
    if (!versions || versions.length<=1) return;
    const idx=versions.findIndex(v=>v.id===activeId);
    const ordered=idx>=0
      ? [...versions.slice(Math.max(0,idx-2),idx),...versions.slice(idx+1,idx+4)]
      : versions.slice(0,5);
    ordered.forEach(v=>void resourceCache.ensure('/bills/'+encodeURIComponent(v.id)));
  },[bill.data?.versions,activeId]);

  // Keep showing the previous sibling version while an uncached sibling loads (no skeleton flash).
  const isSiblingFallback=Boolean(
    !bill.data && lastBill && lastBill.versions.some(v=>v.id===activeId)
  );
  const b=bill.data || (isSiblingFallback ? lastBill : null);
  const isSwitching=Boolean(isSiblingFallback && bill.refreshing);
  const latestVersion=b?.versions.find(v=>v.isLatest);

  function switchVersion(event:{preventDefault:()=>void}, versionId:string) {
    event.preventDefault();
    if (versionId===activeId) return;
    setPayError('');
    setPaying(false);
    setDeletePayId(null);
    setActiveId(versionId);
    const nextUrl='/bills/'+encodeURIComponent(versionId);
    if (window.location.pathname!==nextUrl) {
      window.history.replaceState(window.history.state,'',nextUrl);
    }
  }

  async function submitPayment(e:React.FormEvent) {
    e.preventDefault();
    if (!b || payBusy) return;
    setPayBusy(true); setPayError('');
    try {
      const requestId=typeof crypto.randomUUID==='function'?crypto.randomUUID():undefined;
      await write<Bill>('/bills/'+encodeURIComponent(b.id)+'/payments','POST',{
        amount:payAmount.trim(),method:payMethod,note:payNote.trim(),...(requestId?{requestId}:{})
      });
      setPaying(false); setPayAmount(''); setPayNote('');
    } catch (err) { setPayError((err as Error).message); }
    finally { setPayBusy(false); }
  }
  async function submitEditPayment(e:React.FormEvent) {
    e.preventDefault();
    if (!b || !editingPay || payBusy) return;
    setPayBusy(true); setPayError('');
    try {
      await write<Bill>('/bills/'+encodeURIComponent(b.id)+'/payments/'+encodeURIComponent(editingPay.id),'PATCH',{
        amount:editingPay.amount.trim(),method:editingPay.method,note:editingPay.note.trim()
      });
      setEditingPay(null);
    } catch (err) { setPayError((err as Error).message); }
    finally { setPayBusy(false); }
  }
  async function removePayment(paymentId:string) {
    if (!b || payBusy) return;
    setPayBusy(true); setPayError('');
    try {
      await write<Bill>('/bills/'+encodeURIComponent(b.id)+'/payments/'+encodeURIComponent(paymentId),'DELETE');
      setDeletePayId(null);
    } catch (err) { setPayError((err as Error).message); }
    finally { setPayBusy(false); }
  }
  async function removeBill() {
    if (!b || payBusy) return;
    setPayBusy(true); setPayError('');
    try {
      const res=await write<{deleted:true; promotedBillId:string|null; customerId:string|null}>('/bills/'+encodeURIComponent(b.id),'DELETE');
      setConfirmDeleteBill(false);
      if (res.promotedBillId) router.push('/bills/'+res.promotedBillId);
      else if (res.customerId) router.push('/customers/'+res.customerId);
      else router.push('/bills');
    } catch (err) { setPayError((err as Error).message); setPayBusy(false); }
  }

  return <div className="stack bill-screen-enter">
    <button type="button" className="text-button invoice-back no-print" onClick={()=>{
      if (hasBillOrigin()) router.back();
      else if (b?.customerId) router.push('/customers/'+b.customerId);
      else router.push('/bills');
    }}>← Back</button>
    {!b?<Status error={bill.error} retry={bill.reload} kind="invoice"/>:<>
    <div className="between no-print">
      <h1>Invoice</h1>
      <span className="pill-row">
        {b.customerId && <span className={'status-pill '+(b.isLatest?'status-effective':'status-superseded')}>
          #{b.version} · {b.isLatest?'Effective':'Superseded'}
        </span>}
        <span className="badge">{b.archivedAt?'Archived':'Saved'}</span>
      </span>
    </div>
    {b.versions.length>1 && (
      <div className="version-chips no-print" aria-label="Bill versions">
        {b.versions.map(v=><Link
          key={v.id}
          href={'/bills/'+v.id}
          prefetch={false}
          aria-current={v.id===activeId?'page':undefined}
          onMouseEnter={()=>void resourceCache.ensure('/bills/'+encodeURIComponent(v.id))}
          onFocus={()=>void resourceCache.ensure('/bills/'+encodeURIComponent(v.id))}
          onNavigate={e=>switchVersion(e,v.id)}
          className={'version-chip'+(v.id===activeId?' is-active':'')}>
          #{v.version}{v.isLatest?' · Latest':''}
        </Link>)}
      </div>
    )}
    <div className={'stack version-panel'+(isSwitching?' is-switching':'')} aria-busy={isSwitching || undefined}>
    {bill.error && isSiblingFallback && (
      <div className="card stack">
        <p role="alert" className="error">{bill.error}</p>
        <button type="button" className="secondary" onClick={bill.reload}>Try again</button>
      </div>
    )}
    {b.customerId && !b.isLatest && latestVersion && (
      <div className="card stack notice-banner no-print">
        <p>This bill (version #{b.version}) has been superseded by version #{latestVersion.version}. View the latest bill to record payments or add new items.</p>
        <Link href={'/bills/'+latestVersion.id} prefetch={false} onNavigate={e=>switchVersion(e,latestVersion.id)} className="secondary link-button">View latest version #{latestVersion.version}</Link>
      </div>
    )}
    <article className="invoice">
      <header className="invoice-header">
        <div><h2>{b.shop.name}</h2><p>{b.shop.vendor}</p>{b.shop.address && <p>{b.shop.address}</p>}
          {b.shop.phone && <p>Phone {b.shop.phone}</p>}</div>
        <img className="invoice-fruit-art" src="/invoice-fruits.svg" width={200} height={90} alt="" aria-hidden="true"/>
      </header>
      <div className="invoice-meta">
        <div>
          <small>Billed to</small>
          <b>{b.customer}</b>
          {b.customerSnapshot?.address && <small>{b.customerSnapshot.address}</small>}
          {b.customerSnapshot?.phone && <small>Phone {b.customerSnapshot.phone}</small>}
        </div>
        <div>
          <small>Bill created</small>
          <small>{formatBillTimestamp(b.createdAt)}</small>
          <b>{billDisplayId(b)}</b>
          {b.customerId && !b.isLatest && <small>Superseded</small>}
        </div>
      </div>
      <table><thead><tr><th>#</th><th>Fruit</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
        <tbody>{b.items.map((i,n)=><tr key={n}><td>{n+1}</td><td>{i.name}</td><td>{i.quantity} {i.unit}</td>
          <td>{formatMoney(i.rate)}</td><td>{formatMoney(i.amount)}</td></tr>)}</tbody></table>
      {b.carriedUnpaid && Number(b.previousBalance)>0 && (
        <div className="invoice-carry">
          <div className="between"><small>New items subtotal</small><b>{formatMoney(b.itemsTotal)}</b></div>
          <div className="between">
            <small>Previous unpaid ({b.baseBillId || b.carriedUnpaid.fromBillId} #{b.carriedUnpaid.fromVersion} · {displayDate(b.carriedUnpaid.fromDate)})</small>
            <b>{formatMoney(b.carriedUnpaid.unpaid)}</b>
          </div>
          <small>
            Prior total {formatMoney(b.carriedUnpaid.billTotal)} · Paid {formatMoney(b.carriedUnpaid.paid)}
            {b.carriedUnpaid.previousCarried ? ' · Earlier carry-forward '+formatMoney(b.carriedUnpaid.previousCarried) : ''}
          </small>
          {b.carriedUnpaid.items.length>0 && <small>
            {b.carriedUnpaid.items.map(i=>i.name+' ('+i.quantity+' '+i.unit+')').join(', ')}
          </small>}
        </div>
      )}
      <div className="grand"><b>Grand total</b><strong>{formatMoney(b.total)}</strong></div>
      <div className="invoice-balance-box">
        <span>Paid till date: <b>{formatMoney(b.paid)}</b></span>
        <span>{b.paymentStatus==='paid'?<b>Fully settled</b>:<>Balance due: <b>{formatMoney(b.balance)}</b></>}</span>
      </div>
      <p className="words">{amountInWords(b.total)}</p>
      <div className="invoice-bottom">
        <div><small>Total items</small><b>{b.items.length}</b></div>
        <div className="invoice-sign">{b.shop.signature && <img src={b.shop.signature} alt="Shop signature"/>}
          <small>Authorised signature</small></div>
      </div>
      <footer>Thank you, visit again!</footer>
    </article>

    <div className="card stack no-print">
      <div className="between">
        <h2>Payment history</h2>
        <span className={'status-pill status-'+b.paymentStatus}>
          {b.paymentStatus==='paid'?'Fully settled':b.paymentStatus==='partial'?'Partially paid':'Unpaid'}
        </span>
      </div>
      <div className="between">
        <small>Paid till date: <b>{formatMoney(b.paid)}</b> of {formatMoney(b.total)}</small>
        <b>Due {formatMoney(b.balance)}</b>
      </div>
      {b.isLatest && !b.archivedAt && Number(b.balance)>0 && (
        <button type="button" className="primary" onClick={()=>{
          setPayError(''); setPayAmount(b.balance); setPayMethod('cash'); setPayNote(''); setPaying(true);
        }}><Icon name="cash" size={18}/> Record payment</button>
      )}
      {b.payments.length>0 ? (
        <div>
          {b.payments.map(p=><div className="payment-row" key={p.id}>
            <div className="grow">
              <div>
                {p.entryNumber && <span className="bill-line-number">#{p.entryNumber}</span>}{' '}
                <span className="method-badge">{p.method}</span>
                <b>{formatMoney(p.amount)}</b>
              </div>
              <small>
                {formatBillTimestamp(p.paidAt)}{p.note?' · '+p.note:''}
                {p.paidTillDate?' · Paid till date '+formatMoney(p.paidTillDate):''}
                {p.balanceAfter!==undefined?(Number(p.balanceAfter)===0?' · Settled':' · Due '+formatMoney(p.balanceAfter)):''}
              </small>
            </div>
            {isAdmin && b.isLatest && !b.archivedAt && (
              <span className="pill-row">
                <button type="button" className="icon-button" aria-label="Edit payment"
                  onClick={()=>{setPayError(''); setEditingPay({id:p.id,amount:p.amount,method:p.method,note:p.note});}}><Icon name="edit" size={16}/></button>
                <button type="button" className="icon-button" aria-label="Delete payment"
                  onClick={()=>{setPayError(''); setDeletePayId(p.id);}}><Icon name="close" size={16}/></button>
              </span>
            )}
          </div>)}
        </div>
      ) : <small>No payments recorded on this bill yet.</small>}
      {payError && !paying && !editingPay && !deletePayId && !confirmDeleteBill && <p role="alert" className="error">{payError}</p>}
    </div>

    <div className="stack no-print">
      {b.customerId && b.isLatest && !b.archivedAt && (
        <Link href={'/customers/'+b.customerId+'/bills/new?baseBillId='+encodeURIComponent(b.baseBillId || b.id)} className="secondary link-button">
          <Icon name="plus" size={18}/> Create version #{b.version+1} of {b.baseBillId || b.id}
        </Link>
      )}
      {b.customerId && (
        <Link href={'/customers/'+b.customerId} className="secondary link-button">
          <Icon name="users" size={18}/> Customer profile
        </Link>
      )}
      <DownloadInvoice key={b.id} id={b.id} customer={b.customer}/>
      <button className="secondary" onClick={()=>window.print()}>Print invoice</button>
      {isAdmin && b.isLatest && (
        <button type="button" className="text-button variety-delete" onClick={()=>{setPayError(''); setConfirmDeleteBill(true);}}>
          {b.customerId && b.version>1 ? 'Delete version #'+b.version : 'Delete bill'}
        </button>
      )}
    </div>
    </div>

    {editingPay && (
      <Modal title="Edit payment" onClose={()=>setEditingPay(null)} canClose={!payBusy}>
        <form className="stack" onSubmit={e=>void submitEditPayment(e)}>
          <label>Amount (₹)
            <input required inputMode="decimal" placeholder="0.00" value={editingPay.amount}
              onChange={e=>setEditingPay(p=>p?{...p,amount:e.target.value}:p)}/>
          </label>
          <SelectField label="Payment method" value={editingPay.method}
            options={PAYMENT_METHODS.map(m=>({value:m,label:m.toUpperCase()}))}
            onChange={v=>setEditingPay(p=>p?{...p,method:v as PaymentMethod}:p)}/>
          <label>Note (optional)
            <input maxLength={250} value={editingPay.note}
              onChange={e=>setEditingPay(p=>p?{...p,note:e.target.value}:p)}/>
          </label>
          {payError && <p role="alert" className="error">{payError}</p>}
          <button className="primary" aria-busy={payBusy} disabled={payBusy}>{payBusy?'Saving…':'Save changes'}</button>
        </form>
      </Modal>
    )}
    {confirmDeleteBill && (
      <Modal title={b.customerId && b.version>1 ? 'Delete version #'+b.version+'?' : 'Delete bill?'} onClose={()=>setConfirmDeleteBill(false)} canClose={!payBusy}>
        <p>
          Permanently delete <b>{billDisplayId(b)}</b> and its payment records?
          {b.customerId && b.version>1 ? ' Version #'+(b.version-1)+' will become the effective bill again.' : ''}
        </p>
        {payError && <p role="alert" className="error">{payError}</p>}
        <button className="primary" aria-busy={payBusy} disabled={payBusy} onClick={()=>void removeBill()}>
          {payBusy?'Deleting…':'Delete permanently'}
        </button>
        <button className="secondary" disabled={payBusy} onClick={()=>setConfirmDeleteBill(false)}>Cancel</button>
      </Modal>
    )}

    {paying && (
      <Modal title="Record payment" onClose={()=>setPaying(false)} canClose={!payBusy}>
        <form className="stack" onSubmit={e=>void submitPayment(e)}>
          <div className="between"><small>Remaining balance</small><b>{formatMoney(b.balance)}</b></div>
          <label>Amount (₹)
            <input required inputMode="decimal" placeholder="0.00" value={payAmount}
              onChange={e=>setPayAmount(e.target.value)}/>
          </label>
          <button type="button" className="secondary" onClick={()=>setPayAmount(b.balance)}>
            Fill full balance ({formatMoney(b.balance)})
          </button>
          <SelectField label="Payment method" value={payMethod}
            options={PAYMENT_METHODS.map(m=>({value:m,label:m.toUpperCase()}))}
            onChange={v=>setPayMethod(v as PaymentMethod)}/>
          <label>Note (optional)
            <input maxLength={250} placeholder="e.g. Advance paid" value={payNote}
              onChange={e=>setPayNote(e.target.value)}/>
          </label>
          {payError && <p role="alert" className="error">{payError}</p>}
          <button className="primary" aria-busy={payBusy} disabled={payBusy}>{payBusy?'Saving…':'Save payment'}</button>
        </form>
      </Modal>
    )}
    {deletePayId && (
      <Modal title="Remove payment?" onClose={()=>setDeletePayId(null)} canClose={!payBusy}>
        <p>Remove this payment record? The remaining balance due will be updated accordingly.</p>
        {payError && <p role="alert" className="error">{payError}</p>}
        <button className="primary" aria-busy={payBusy} disabled={payBusy} onClick={()=>void removePayment(deletePayId)}>
          {payBusy?'Removing…':'Remove payment'}
        </button>
        <button className="secondary" disabled={payBusy} onClick={()=>setDeletePayId(null)}>Cancel</button>
      </Modal>
    )}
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
function AccountSettings({ user, onSignedOut }: { user:AuthUser; onSignedOut:()=>void }) {
  const [changing,setChanging]=useState(false);
  const [currentPassword,setCurrentPassword]=useState('');
  const [newPassword,setNewPassword]=useState('');
  const [confirmPassword,setConfirmPassword]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [status,setStatus]=useState('');

  async function submitPassword(e:React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (newPassword.length<10) { setError('New password must be at least 10 characters.'); return; }
    if (newPassword!==confirmPassword) { setError('New passwords do not match.'); return; }
    setBusy(true); setError('');
    try {
      await api('/auth/change-password',{method:'POST',body:JSON.stringify({currentPassword,newPassword})});
      setChanging(false); setCurrentPassword(''); setNewPassword(''); setConfirmPassword('');
      setStatus('Password updated. Other devices have been signed out.');
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  async function signOut() {
    setBusy(true);
    try { await api('/auth/logout',{method:'POST'}); } catch { /* Clear client state regardless. */ }
    finally { setBusy(false); onSignedOut(); }
  }
  return <div className="card stack">
    <h2>Account</h2>
    <div className="between">
      <div className="stack tight">
        <b>{user.name || user.email}</b>
        <small>{user.email}</small>
      </div>
      <span className="badge">{user.role==='admin'?'Admin':'Staff'}</span>
    </div>
    <button type="button" className="secondary" onClick={()=>{setStatus('');setError('');setCurrentPassword('');setNewPassword('');setConfirmPassword('');setChanging(true);}}>
      <Icon name="lock" size={18}/> Change password
    </button>
    <button type="button" className="secondary variety-delete" disabled={busy} onClick={()=>void signOut()}>
      <Icon name="logout" size={18}/> {busy?'Signing out…':'Sign out'}
    </button>
    {status && <p role="status" className="success">{status}</p>}
    {changing && <Modal title="Change password" onClose={()=>setChanging(false)} canClose={!busy}>
      <form className="stack" onSubmit={e=>void submitPassword(e)}>
        <label>Current password
          <input required type="password" autoComplete="current-password" value={currentPassword}
            onChange={e=>setCurrentPassword(e.target.value)}/>
        </label>
        <label>New password (min 10 characters)
          <input required type="password" autoComplete="new-password" minLength={10} value={newPassword}
            onChange={e=>setNewPassword(e.target.value)}/>
        </label>
        <label>Confirm new password
          <input required type="password" autoComplete="new-password" minLength={10} value={confirmPassword}
            onChange={e=>setConfirmPassword(e.target.value)}/>
        </label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="primary" aria-busy={busy} disabled={busy}>{busy?'Updating…':'Update password'}</button>
      </form>
    </Modal>}
  </div>;
}
function AuthenticatedApp({
  path, user, dark, setDark, color, setColor, onSignedOut,
}: {
  path:string; user:AuthUser; dark:boolean; setDark:(v:boolean)=>void;
  color:BrandColor; setColor:(v:BrandColor)=>void; onSignedOut:()=>void;
}) {
  const router=useRouter();
  const fruits=useResource<Fruit[]>('/fruits');
  const shop=useResource<Shop>('/shop');
  let screen;
  const customerNewMatch=path.match(/^\/customers\/([^/]+)\/bills\/new$/);
  const customerDetailMatch=path.match(/^\/customers\/([^/]+)$/);
  if(path==='/') screen=<Home/>;
  else if(path==='/customers') screen=<CustomersScreen/>;
  else if(path==='/payments') screen=<PaymentsScreen/>;
  else if(customerNewMatch && isUuid(customerNewMatch[1])) screen=fruits.data?<CustomerNewBill customerId={customerNewMatch[1]} fruits={fruits.data}/>:<Status error={fruits.error} retry={fruits.reload} kind="bill-editor"/>;
  else if(customerDetailMatch && isUuid(customerDetailMatch[1])) screen=<CustomerDetailScreen id={customerDetailMatch[1]} isAdmin={user.role==='admin'}/>;
  else if(path==='/fruits') screen=fruits.data?<Fruits fruits={fruits.data} refresh={fruits.reload}/>:<Status error={fruits.error} retry={fruits.reload} kind="fruits"/>;
  else if(path==='/bills/new') screen=fruits.data?<BillEditor fruits={fruits.data} onSaved={b=>router.push('/bills/'+b.id)}/>:<Status error={fruits.error} retry={fruits.reload} kind="bill-editor"/>;
  else if(path==='/bills' || path==='/bills/archived') screen=<History/>;
  else if(path.startsWith('/bills/') && isBillId(path.slice('/bills/'.length))) screen=<Invoice id={path.slice('/bills/'.length)} isAdmin={user.role==='admin'}/>;
  else if(path==='/reports') screen=<Reports/>;
  else if(path==='/settings') screen=<div className="stack"><ShopSettings onSaved={shop.reload}/>
    <div className="card stack"><h2>Colour theme</h2><div className="segments">
      {brandColors.map(c=><button key={c} className={color===c?'selected':''} onClick={()=>{setColor(c);localStorage.setItem('fruit-color',c);}}>{c}</button>)}
    </div></div>
    <AccountSettings user={user} onSignedOut={onSignedOut}/>
  </div>;
  else screen=<div className="card"><h1>Page not found</h1><Link href="/">Go home</Link></div>;
  return <div className="shell">
    <header className="top no-print">
      <Link href="/" className="logo" aria-label="Home"><img src={brandAsset(color,dark,'mark.svg')} width="44" height="44" alt=""/></Link>
      <div className="brand grow"><b>{shop.data?.name || 'Gupta Fruit Center'}</b><small>{shop.data?.vendor || 'RS Fruits'}</small></div>
      <Link href="/customers" className="icon-button" aria-label="Customers"><Icon name="users"/></Link>
      <Link href="/settings" className="icon-button" aria-label="Shop settings"><Icon name="shop"/></Link>
      <button className="icon-button" aria-label="Switch light or dark mode" onClick={()=>{setDark(!dark);localStorage.setItem('fruit-theme',!dark?'dark':'light');}}><Icon name={dark?'sun':'moon'}/></button>
    </header>
    <main>{screen}</main>
    <BottomNavigation/>
  </div>;
}
export default function BillingApp({ path }: { path:string }) {
  const [dark,setDark]=useState(false);
  const [color,setColor]=useState<BrandColor>('berry');
  const [authState,setAuthState]=useState<'checking'|'signed-out'|'signed-in'>('checking');
  const [user,setUser]=useState<AuthUser|null>(null);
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
  useEffect(()=>{
    let cancelled=false;
    api<{user:AuthUser}>('/auth/me')
      .then(res=>{ if(!cancelled){ setUser(res.user); setAuthState('signed-in'); } })
      .catch(()=>{ if(!cancelled){ setUser(null); setAuthState('signed-out'); } });
    function onExpired() {
      resourceCache.invalidate(()=>true);
      setUser(null);
      setAuthState('signed-out');
    }
    window.addEventListener('fruit-auth-expired',onExpired);
    return ()=>{ cancelled=true; window.removeEventListener('fruit-auth-expired',onExpired); };
  },[]);

  function handleAuthenticated(nextUser:AuthUser) {
    resourceCache.invalidate(()=>true);
    setUser(nextUser);
    setAuthState('signed-in');
  }
  function handleSignedOut() {
    resourceCache.invalidate(()=>true);
    setUser(null);
    setAuthState('signed-out');
  }

  return <>
    <PwaRegistration/>
    <BrandThemeAssets color={color} dark={dark}/>
    {authState==='checking'
      ? <div className="shell"><main><LoadingSkeleton kind="page"/></main></div>
      : authState==='signed-out' || !user
        ? <LoginScreen color={color} dark={dark} onAuthenticated={handleAuthenticated}/>
        : <AuthenticatedApp path={path} user={user} dark={dark} setDark={setDark} color={color} setColor={setColor} onSignedOut={handleSignedOut}/>
    }
  </>;
}
