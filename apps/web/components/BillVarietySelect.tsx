'use client';
import { type Fruit } from './types';
import { varietyLabel, type FruitGroup } from './fruitCatalog';
import SelectField from './SelectField';

export default function BillVarietySelect({ group, value, used, id, nextId, onChange }: {
  group:FruitGroup; value:string; used:Set<string>; id:string; nextId:string; onChange:(f:Fruit)=>void;
}) {
  const options=[group.base,...group.items.filter(f=>f.id!==group.base.id)];
  return <SelectField label="Variety" id={id} value={value} nextId={nextId}
    options={options.map((f,index)=>({value:f.id,label:varietyLabel(f,group),prefix:(index+1)+'.',disabled:used.has(f.id) && f.id!==value}))}
    onChange={value=>{const f=options.find(f=>f.id===value); if(f)onChange(f);}}/>;
}
