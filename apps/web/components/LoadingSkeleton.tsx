type SkeletonKind = 'list'|'hero'|'fruits'|'bill-editor'|'invoice'|'reports'|'settings'|'page';

function repeat(count:number, render:(index:number)=>React.ReactNode) {
  return Array.from({length:count},(_,i)=><div className="skeleton-fragment" key={i}>{render(i)}</div>);
}

function Shape({ className='' }: { className?:string }) {
  return <span className={'skeleton '+className}/>;
}

function Hero() {
  return <div className="hero skeleton-hero stack tight">
    <Shape className="sk-line sk-w-30"/><Shape className="sk-title sk-w-55"/><Shape className="sk-line sk-w-40"/>
  </div>;
}

function List() {
  return <div className="stack">{repeat(4,i=><div className="card bill-link">
    <Shape className="sk-avatar"/><div className="grow stack tight">
      <Shape className={'sk-line '+(i%2?'sk-w-55':'sk-w-70')}/><Shape className="sk-line sk-w-90"/>
    </div><Shape className="sk-line sk-w-22"/>
  </div>)}</div>;
}

function Picker() {
  return <div className="card stack">
    <Shape className="sk-line sk-w-30"/><Shape className="sk-input"/>
    <Shape className="sk-line sk-w-40"/>
    <div className="sk-picker">{repeat(6,()=> <div className="sk-choice">
      <Shape className="sk-icon"/><Shape className="sk-line sk-w-55"/>
    </div>)}</div>
  </div>;
}

function Rows() {
  return <div className="card stack">{repeat(3,i=><div className="stack tight">
    <div className="between"><Shape className={'sk-line '+(i%2?'sk-w-40':'sk-w-55')}/><Shape className="sk-line sk-w-22"/></div>
    <Shape className="sk-bar"/>
  </div>)}</div>;
}

export default function LoadingSkeleton({ kind='list' }: { kind?:SkeletonKind }) {
  return <div role="status" className="skeleton-loading">
    <span className="sr-only">Loading…</span>
    <div aria-hidden="true" className="stack">
      {kind==='hero' && <Hero/>}
      {kind==='list' && <List/>}
      {kind==='fruits' && <><Shape className="sk-title sk-w-40"/><Picker/></>}
      {kind==='bill-editor' && <>
        <Shape className="sk-line sk-w-30"/><Shape className="sk-title sk-w-55"/>
        <div className="card stack"><Shape className="sk-line sk-w-30"/><Shape className="sk-input"/><Shape className="sk-input"/></div>
        <Picker/><Shape className="sk-input"/>
      </>}
      {kind==='invoice' && <>
        <Shape className="sk-title sk-w-40"/>
        <div className="card stack">
          <Shape className="sk-title sk-w-70"/><Shape className="sk-line sk-w-40"/>
          <Shape className="sk-bar"/><Shape className="sk-line sk-w-90"/>
          {repeat(4,()=> <div className="between"><Shape className="sk-line sk-w-40"/><Shape className="sk-line sk-w-22"/></div>)}
          <Shape className="sk-input"/>
        </div><Shape className="sk-input"/><Shape className="sk-input"/>
      </>}
      {kind==='reports' && <>
        <Hero/><div className="field-grid">{repeat(2,()=> <div className="card stack">
          <Shape className="sk-line sk-w-55"/><Shape className="sk-title sk-w-70"/>
        </div>)}</div>
        <Shape className="sk-line sk-w-40"/><Rows/><Shape className="sk-line sk-w-40"/><Rows/>
      </>}
      {kind==='settings' && <>
        <Shape className="sk-title sk-w-55"/>
        <div className="card stack"><Shape className="sk-line sk-w-70"/><Shape className="sk-line sk-w-40"/><Shape className="sk-input"/></div>
      </>}
      {kind==='page' && <><Shape className="sk-title sk-w-55"/><Hero/><List/></>}
    </div>
  </div>;
}
