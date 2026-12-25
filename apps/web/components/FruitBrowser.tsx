'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Fruit } from './types';
import { groupFruits, orderedFruits, type FruitGroup } from './fruitCatalog';
import FruitIcon from './FruitIcon';

type Props = {
  fruits:Fruit[]; query:string; onQuery:(q:string)=>void;
  onChoose:(g:FruitGroup)=>void; selected?:Set<string>;
  onSearchEnter?:(groups:FruitGroup[])=>void; scrollPosition?:React.RefObject<number>;
};
export default function FruitBrowser({ fruits,query,onQuery,onChoose,selected,onSearchEnter,scrollPosition }:Props) {
  const [all,setAll]=useState(false);
  const carousel=useRef<HTMLDivElement>(null);
  const groups=useMemo(()=>orderedFruits(groupFruits(fruits),query,all),[fruits,query,all]);
  useEffect(()=>{ if(carousel.current && scrollPosition) carousel.current.scrollLeft=scrollPosition.current; },[query,all,scrollPosition]);
  function resetScroll() { if(scrollPosition)scrollPosition.current=0; if(carousel.current)carousel.current.scrollLeft=0; }
  return <div className="card stack">
    <label>Search fruits<input id="fruit-search" value={query} placeholder="Search fruits" enterKeyHint="next"
      onChange={e=>{resetScroll();onQuery(e.target.value);}}
      onKeyDown={e=>{if(e.key==='Enter' && onSearchEnter){e.preventDefault();e.stopPropagation();onSearchEnter(groups);}}}/></label>
    <div className="between"><small>Fruits · Swipe sideways</small>
      {query?<button type="button" className="text-button" onClick={()=>{resetScroll();onQuery('');}}>Clear</button>
        :<button type="button" className="text-button" onClick={()=>{resetScroll();setAll(v=>!v);}}>{all?'Common':'All fruits'}</button>}</div>
    <div className="fruit-carousel" ref={carousel} onScroll={e=>{if(scrollPosition)scrollPosition.current=e.currentTarget.scrollLeft;}}>
      {groups.map(g=><button type="button" key={g.id} title={g.name} className={'choice'+(selected?.has(g.id)?' chosen':'')}
        aria-pressed={selected?selected.has(g.id):undefined} onClick={()=>onChoose(g)}>
        <FruitIcon fruit={g.base} name={g.name}/><span>{g.name}</span>{selected?.has(g.id) && <span aria-hidden="true">✓</span>}
      </button>)}
    </div>
    {!groups.length && <small>No matching fruits.</small>}
  </div>;
}
