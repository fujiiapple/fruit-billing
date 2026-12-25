'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { isBillId } from '@fruit/billing';
import Icon from './Icon';

const nav=[['/','home','Home'],['/fruits','fruit','Fruits'],['/bills/new','plus','New bill'],['/bills','bills','My bills'],['/reports','chart','Reports']];

export default function BottomNavigation() {
  const path=usePathname();
  return <nav className="bottom-nav no-print" aria-label="Main navigation">{nav.map(([href,icon,label])=>{
    const active=path===href || href==='/bills' && (path==='/bills/archived' || path.startsWith('/bills/') && isBillId(path.slice('/bills/'.length)));
    return <Link key={href} href={href} className={active?'active':''} aria-current={active?'page':undefined}>
      <span className={'nav-icon'+(icon==='plus'?' nav-plus':'')}><Icon name={icon}/></span>{label}</Link>;
  })}</nav>;
}
