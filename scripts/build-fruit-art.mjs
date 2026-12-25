import { writeFile } from 'node:fs/promises';
import { invoiceFruitSvg } from '../packages/shared/fruit-art.mjs';
await writeFile(new URL('../apps/web/public/invoice-fruits.svg',import.meta.url),invoiceFruitSvg());
