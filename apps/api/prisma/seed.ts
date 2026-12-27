import type { PrismaClient } from '../src/generated/prisma/client.ts';

type FruitSeed = { name: string; unit: string; aliases: string[]; isCommon?: boolean };

export const DEFAULT_SHOP = {
  id: 1,
  name: 'Gupta Fruit Center',
  vendor: 'RS Fruits',
  address: '',
  phone: '',
  signature: '',
} as const;

const UNCOMMON = new Set([
  'blackcurrant',
  'redcurrant',
  'quince',
  'medlar',
  'kumquat',
  'citron',
  'yuzu',
  'calamansi',
  'bergamot',
  'finger lime',
  'breadfruit',
  'kokum',
  'lasora',
  'khirni',
  'longan',
  'mangosteen',
  'salak',
  'langsat',
  'santol',
  'pulasan',
  'abiu',
  'canistel',
  'mamey sapote',
  'black sapote',
  'soursop',
  'cherimoya',
  'feijoa',
  'cape gooseberry',
  'ground cherry',
  'acai berry',
  'aronia berry',
  'elderberry',
  'huckleberry',
  'cloudberry',
  'lingonberry',
  'salmonberry',
  'serviceberry',
  'boysenberry',
  'goji berry',
  'sea buckthorn',
  'barberry',
  'olive',
  'north american pawpaw',
  'tropical almond fruit',
  'jabuticaba',
  'surinam cherry',
  'grumichama',
  'cocona',
  'lucuma',
  'cupuaçu',
  'ackee',
  'tamarillo',
  'horned melon',
  'prickly pear',
  'miracle fruit',
  "governor's plum",
  'ambarella',
  'african star apple',
  'white star apple',
  'velvet tamarind',
  'bignay',
  'whamp',
  'nance',
  'acerola',
  'hog plum',
  'marang',
  'peach palm fruit',
  'velvet apple',
  'lakoocha',
]);

export const FRUIT_SEEDS: FruitSeed[] = [
  ['Apple', 'kg', ['Seb']],
  ['Banana', 'dozen', ['Kela']],
  ['Orange', 'kg', ['Santra']],
  ['Watermelon', 'kg', ['Tarbooz']],
  ['Cherry', 'kg', []],
  ['Mango', 'kg', ['Aam']],
  ['Kiwi', 'piece', []],
  ['Grapes', 'kg', ['Angoor']],
  ['Pineapple', 'piece', ['Ananas']],
  ['Guava', 'kg', ['Amrood']],
  ['Papaya', 'piece', ['Papita']],
  ['Pomegranate', 'kg', ['Anar']],
  ['Pear', 'kg', ['Nashpati']],
  ['Peach', 'kg', []],
  ['Plum', 'kg', ['Aloo bukhara']],
  ['Apricot', 'kg', ['Khubani']],
  ['Strawberry', 'kg', []],
  ['Blueberry', 'kg', []],
  ['Raspberry', 'kg', []],
  ['Blackberry', 'kg', []],
  ['Cranberry', 'kg', []],
  ['Gooseberry', 'kg', []],
  ['Blackcurrant', 'kg', []],
  ['Redcurrant', 'kg', []],
  ['Mulberry', 'kg', ['Shahtoot']],
  ['Fig', 'kg', ['Anjeer']],
  ['Date', 'kg', ['Khajoor']],
  ['Persimmon', 'kg', []],
  ['Quince', 'kg', []],
  ['Loquat', 'kg', []],
  ['Medlar', 'kg', []],
  ['Lemon', 'kg', ['Nimbu']],
  ['Lime', 'kg', []],
  ['Sweet lime', 'kg', ['Mosambi', 'Mausambi']],
  ['Mandarin', 'kg', []],
  ['Grapefruit', 'kg', []],
  ['Pomelo', 'kg', []],
  ['Kumquat', 'kg', []],
  ['Citron', 'kg', []],
  ['Yuzu', 'kg', []],
  ['Calamansi', 'kg', []],
  ['Bergamot', 'kg', []],
  ['Finger lime', 'kg', []],
  ['Muskmelon', 'piece', ['Kharbuja', 'Cantaloupe']],
  ['Avocado', 'piece', []],
  ['Coconut', 'piece', ['Nariyal']],
  ['Jackfruit', 'piece', ['Kathal']],
  ['Breadfruit', 'piece', []],
  ['Custard apple', 'kg', ['Sitaphal', 'Sharifa']],
  ['Sapodilla', 'kg', ['Chikoo', 'Sapota']],
  ['Bael', 'piece', ['Bel']],
  ['Wood apple', 'piece', ['Kaitha']],
  ['Amla', 'kg', ['Indian gooseberry']],
  ['Jamun', 'kg', ['Java plum', 'Indian blackberry']],
  ['Ber', 'kg', ['Indian jujube']],
  ['Karonda', 'kg', ['Karonda berry']],
  ['Phalsa', 'kg', ['Falsa']],
  ['Tamarind', 'kg', ['Imli']],
  ['Kokum', 'kg', []],
  ['Lasora', 'kg', ['Gunda']],
  ['Khirni', 'kg', []],
  ['Litchi', 'kg', ['Lychee']],
  ['Longan', 'kg', []],
  ['Rambutan', 'kg', []],
  ['Mangosteen', 'kg', []],
  ['Durian', 'piece', []],
  ['Dragon fruit', 'piece', ['Pitaya']],
  ['Passion fruit', 'piece', []],
  ['Star fruit', 'kg', ['Carambola']],
  ['Salak', 'kg', ['Snake fruit']],
  ['Langsat', 'kg', []],
  ['Santol', 'kg', []],
  ['Pulasan', 'kg', []],
  ['Abiu', 'kg', []],
  ['Canistel', 'kg', []],
  ['Mamey sapote', 'kg', []],
  ['Black sapote', 'kg', []],
  ['Soursop', 'piece', []],
  ['Cherimoya', 'kg', []],
  ['Feijoa', 'kg', ['Pineapple guava']],
  ['Plantain', 'dozen', []],
  ['Cape gooseberry', 'kg', []],
  ['Ground cherry', 'kg', []],
  ['Acai berry', 'kg', []],
  ['Aronia berry', 'kg', ['Chokeberry']],
  ['Elderberry', 'kg', []],
  ['Huckleberry', 'kg', []],
  ['Cloudberry', 'kg', []],
  ['Lingonberry', 'kg', []],
  ['Salmonberry', 'kg', []],
  ['Serviceberry', 'kg', ['Saskatoon berry']],
  ['Boysenberry', 'kg', []],
  ['Goji berry', 'kg', []],
  ['Sea buckthorn', 'kg', []],
  ['Barberry', 'kg', []],
  ['Olive', 'kg', []],
  ['North American pawpaw', 'kg', ['Asimina']],
  ['Tropical almond fruit', 'kg', []],
  ['Jabuticaba', 'kg', []],
  ['Surinam cherry', 'kg', ['Pitanga']],
  ['Grumichama', 'kg', []],
  ['Cocona', 'kg', []],
  ['Lucuma', 'kg', []],
  ['Cupuaçu', 'piece', []],
  ['Ackee', 'kg', []],
  ['Tamarillo', 'kg', ['Tree tomato']],
  ['Horned melon', 'piece', ['Kiwano']],
  ['Prickly pear', 'kg', []],
  ['Miracle fruit', 'kg', []],
  ["Governor's plum", 'kg', []],
  ['Ambarella', 'kg', ['June plum']],
  ['African star apple', 'kg', []],
  ['White star apple', 'kg', []],
  ['Velvet tamarind', 'kg', []],
  ['Bignay', 'kg', []],
  ['Whamp', 'kg', ['Wampee']],
  ['Nance', 'kg', []],
  ['Acerola', 'kg', ['Barbados cherry']],
  ['Hog plum', 'kg', []],
  ['Marang', 'piece', []],
  ['Peach palm fruit', 'kg', []],
  ['Velvet apple', 'kg', []],
  ['Lakoocha', 'kg', ['Monkey jack']],
].map(([name, unit, aliases]) => ({
  name: name as string,
  unit: unit as string,
  aliases: aliases as string[],
  isCommon: !UNCOMMON.has((name as string).toLowerCase()),
}));

export async function seedDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.shop.upsert({
    where: { id: DEFAULT_SHOP.id },
    update: {},
    create: DEFAULT_SHOP,
  });

  const existingVarieties = await prisma.fruitVariety.findMany({
    include: { fruits: { where: { catalogVisible: true } } },
  });
  const byName = new Map(existingVarieties.map(v => [v.name.trim().toLowerCase(), v]));

  for (const seed of FRUIT_SEEDS) {
    const key = seed.name.toLowerCase();
    let variety = byName.get(key);
    if (!variety) {
      variety = await prisma.fruitVariety.create({
        data: {
          name: seed.name,
          aliases: seed.aliases,
          isCommon: seed.isCommon,
          fruits: {
            create: { name: seed.name, unit: seed.unit },
          },
        },
        include: { fruits: { where: { catalogVisible: true } } },
      });
      byName.set(key, variety);
      continue;
    }

    const reserved = new Set([variety.name, ...variety.aliases, ...seed.aliases].map(n => n.trim().toLowerCase()));
    const hasRegular = variety.fruits.some(f => reserved.has(f.name.trim().toLowerCase()));
    if (!hasRegular) {
      await prisma.fruit.create({
        data: {
          varietyId: variety.id,
          name: variety.name,
          unit: variety.fruits[0]?.unit ?? seed.unit,
        },
      });
    }
    if (!variety.aliases.length && seed.aliases.length) {
      await prisma.fruitVariety.update({
        where: { id: variety.id },
        data: { aliases: seed.aliases },
      });
    }
  }
}

if (import.meta.main) {
  const { createDatabase } = await import('../src/db.ts');
  const { prisma, disconnect } = createDatabase();
  try {
    await seedDatabase(prisma);
    console.log('Seeded shop and ' + FRUIT_SEEDS.length + ' fruit varieties.');
  } finally {
    await disconnect();
  }
}
