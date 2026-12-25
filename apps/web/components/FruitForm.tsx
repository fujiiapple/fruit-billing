'use client';
import { useState } from 'react';
import { UNITS } from '@fruit/billing';
import { Fruit, write } from './types';
import { varietyLabel, type FruitGroup } from './fruitCatalog';
import FruitVarietyEditor, { type VarietyDraft } from './FruitVarietyEditor';
import SelectField from './SelectField';

async function readPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve,reject) => { image.onload=()=>resolve(); image.onerror=()=>reject(new Error('Could not read photo.')); image.src=url; });
    const scale = Math.min(1,800/Math.max(image.width,image.height));
    const c = document.createElement('canvas');
    c.width=Math.max(1,Math.round(image.width*scale)); c.height=Math.max(1,Math.round(image.height*scale));
    const ctx=c.getContext('2d'); if (!ctx) throw new Error('Could not prepare photo.');
    ctx.fillStyle='#fff'; ctx.fillRect(0,0,c.width,c.height); ctx.drawImage(image,0,0,c.width,c.height);
    return c.toDataURL('image/jpeg',0.78);
  } finally { URL.revokeObjectURL(url); }
}
export default function FruitForm({ group, onSaved, onCancel, onBusyChange }: {
  group?:FruitGroup; onSaved:(f:Fruit)=>void; onCancel:()=>void; onBusyChange:(busy:boolean)=>void;
}) {
  const fruit=group?.base;
  const [name,setName]=useState(group?.name || '');
  const [unit,setUnit]=useState(fruit?.unit || 'kg');
  const [common,setCommon]=useState(group?.common ?? true);
  const [photo,setPhoto]=useState<string | undefined>(undefined);
  const [varieties,setVarieties]=useState<VarietyDraft[]>(()=>group
    ? group.items.filter(f=>varietyLabel(f,group)!=='Regular').map(f=>({key:f.id,id:f.id,name:f.name}))
    : []);
  const [deletedVarieties,setDeletedVarieties]=useState<VarietyDraft[]>([]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [photoLoading,setPhotoLoading]=useState(false);
  return <form className="stack" onSubmit={async e => {
    e.preventDefault();
    if (busy || photoLoading) return;
    const names=new Set([name,'Regular',...(group?.aliases || [])].map(n=>n.trim().toLowerCase()));
    for (const c of varieties) {
      const key=c.name.trim().toLowerCase();
      if (!key || names.has(key)) {setError('Enter a unique name for each variety.'); return;}
      names.add(key);
    }
    setBusy(true); onBusyChange(true); setError('');
    try {
      const f=await write<Fruit>('/fruit-editor','POST',{
        ...(group ? {id:group.id} : {}), name,unit,isCommon:common,
        ...(photo !== undefined ? {photo} : {}),
        varieties:varieties.map(({id,name})=>({...(id?{id}:{}),name})),
        ...(deletedVarieties.length ? {deletedVarietyIds:deletedVarieties.map(c=>c.id!)} : {})
      });
      onSaved(f);
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); onBusyChange(false); }
  }}>
    <FruitVarietyEditor varieties={varieties} deletedVarieties={deletedVarieties} onChange={setVarieties} disabled={busy}
      onDelete={variety=>setDeletedVarieties(old=>[...old,variety])}
      onRestore={variety=>{
        setVarieties(old=>[...old,variety]);
        setDeletedVarieties(old=>old.filter(c=>c.key!==variety.key));
      }}/>
    <label>Fruit name<input required maxLength={100} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Apple" disabled={busy}/></label>
    <SelectField label="Default unit" value={unit} onChange={setUnit} disabled={busy} options={UNITS.map(u=>({value:u,label:u}))}/>
    <label className="check-label"><input type="checkbox" checked={common} onChange={e=>setCommon(e.target.checked)} disabled={busy}/> Show in common fruits</label>
    <label>Photo (optional)<input type="file" accept="image/*" disabled={busy || photoLoading} onChange={async e=>{
      const file=e.target.files?.[0]; if (!file) return;
      setPhotoLoading(true); onBusyChange(true);
      try { setPhoto(await readPhoto(file)); setError(''); } catch (err) { setError((err as Error).message); }
      finally { setPhotoLoading(false); onBusyChange(false); }
    }}/></label>
    {photoLoading?<span role="status" className="skeleton photo-preview"><span className="sr-only">Loading photo…</span></span>
      :(photo === undefined ? fruit?.photo : photo) && <img className="photo-preview" src={photo ?? fruit?.photo} alt="Fruit preview"/>}
    {fruit?.photo && <button type="button" className="secondary" disabled={busy} onClick={()=>setPhoto('')}>Remove photo</button>}
    {error && <p role="alert" className="error">{error}</p>}
    <button className="primary" aria-busy={busy} disabled={busy || photoLoading}>{busy?'Saving…':'Save'}</button>
    <button type="button" className="secondary" disabled={busy || photoLoading} onClick={onCancel}>Cancel</button>
  </form>;
}
