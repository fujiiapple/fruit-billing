import type { Fruit } from './types';
export type FruitGroup = { id:string; name:string; aliases:string[]; common:boolean; items:Fruit[]; base:Fruit };
export function groupFruits(fruits:Fruit[]):FruitGroup[] {
  const groups=new Map<string,FruitGroup>();
  for (const f of fruits) {
    let group=groups.get(f.categoryId);
    if (!group) {
      group={id:f.categoryId,name:f.categoryName,aliases:f.categoryAliases || [],common:f.categoryCommon !== false,items:[],base:f};
      groups.set(f.categoryId,group);
    }
    group.items.push(f);
    const generic=[group.name,...group.aliases].some(n=>n.trim().toLowerCase()===f.name.trim().toLowerCase());
    if (generic && f.name.toLowerCase()===group.name.toLowerCase()) group.base=f;
    else if (generic && ![group.name,...group.aliases].some(n=>n.toLowerCase()===group!.base.name.toLowerCase())) group.base=f;
  }
  return [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name));
}
const commonOrder=['Apple','Banana','Watermelon','Mango','Orange','Grapes','Pineapple','Guava','Papaya','Pomegranate','Kiwi'];
export function orderedFruits(groups:FruitGroup[], query:string, all:boolean) {
  const q=query.trim().toLocaleLowerCase();
  const rank=(name:string)=>{const i=commonOrder.findIndex(n=>n.toLowerCase()===name.toLowerCase());return i<0?1000:i;};
  return groups.filter(g=>q?[g.name,...g.aliases,...g.items.map(f=>f.name)].some(s=>s.toLocaleLowerCase().includes(q)):all || g.common)
    .sort((a,b)=>rank(a.name)-rank(b.name) || a.name.localeCompare(b.name));
}
export function categoryLabel(f:Fruit, group:FruitGroup) {
  return [group.name,...group.aliases].some(n=>n.trim().toLowerCase()===f.name.trim().toLowerCase())?'Regular':f.name;
}
