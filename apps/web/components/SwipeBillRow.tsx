'use client';

import { useId, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import Link from 'next/link';

export default function SwipeBillRow({ href, archived, disabled, leaving, onAction, onOpen, children }: {
  href:string; archived:boolean; disabled:boolean; leaving:boolean;
  onAction:()=>void; onOpen?:()=>void; children:ReactNode;
}) {
  const gesture=useRef<{id:number; x:number; y:number; dragging:boolean}|null>(null);
  const suppressClick=useRef(false);
  const hintId=useId();
  const [offset,setOffset]=useState(0);
  const action=archived?'Restore':'Archive';
  const direction=archived?-1:1;

  function start(e:PointerEvent<HTMLDivElement>) {
    suppressClick.current=false;
    if (disabled || !e.isPrimary || e.button!==0) return;
    gesture.current={id:e.pointerId,x:e.clientX,y:e.clientY,dragging:false};
  }
  function move(e:PointerEvent<HTMLDivElement>) {
    const g=gesture.current;
    if (!g || g.id!==e.pointerId) return;
    const dx=e.clientX-g.x, dy=e.clientY-g.y;
    const distance=dx*direction;
    if (!g.dragging && distance>8 && distance>Math.abs(dy)*1.25) {
      g.dragging=true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (g.dragging) setOffset(direction*Math.max(0,Math.min(e.currentTarget.clientWidth,distance)));
  }
  function finish(e:PointerEvent<HTMLDivElement>, cancelled=false) {
    const g=gesture.current;
    if (!g || g.id!==e.pointerId) return;
    gesture.current=null;
    if (g.dragging) {
      suppressClick.current=!cancelled;
      const threshold=Math.min(110,Math.max(65,e.currentTarget.clientWidth*.28));
      if (!cancelled && (e.clientX-g.x)*direction>=threshold && !disabled) onAction();
    }
    setOffset(0);
  }
  const lift=Math.min(3,Math.abs(offset)/30);
  const rotation=Math.max(-5,Math.min(5,offset/25));
  return <div className={'swipe-bill'+(archived?' is-archived':'')+(leaving?' is-leaving':'')}
    onPointerDown={start} onPointerMove={move} onPointerUp={e=>finish(e)}
    onPointerCancel={e=>finish(e,true)}
    onClickCapture={e=>{
      if (leaving || (suppressClick.current && e.detail!==0)) {e.preventDefault();e.stopPropagation();}
      suppressClick.current=false;
    }}>
    <div className="swipe-clip"><div className="swipe-stage">
      <div className="swipe-reveal" aria-hidden="true">
        {archived?<><span>←</span> {action}</>:<><span>→</span> {action}</>}
      </div>
      <div className={'swipe-content'+(offset?' is-dragging':'')}
        style={leaving?undefined:{transform:'translate3d('+offset+'px,'+(-lift)+'px,0) rotate('+rotation+'deg)'}}
        aria-busy={leaving}>
        <Link className="bill-link" href={href} draggable={false} onNavigate={onOpen}
          aria-describedby={hintId} aria-keyshortcuts={archived?'ArrowLeft':'ArrowRight'}
          onKeyDown={e=>{
            if (!disabled && e.key===(archived?'ArrowLeft':'ArrowRight')) {
              e.preventDefault();onAction();
            }
          }}>{children}</Link>
        <span id={hintId} className="sr-only">Swipe {archived?'left':'right'} or press the {archived?'left':'right'} arrow key to {action.toLowerCase()} this bill.</span>
      </div>
    </div></div>
  </div>;
}
