import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { invoiceFruitArt, invoiceFruitSvg } from '../fruit-art.mjs';

test('invoice SVG matches the vector artwork used in PDFs', async () => {
  const svg=await readFile(new URL('../../../apps/web/public/invoice-fruits.svg',import.meta.url),'utf8');
  assert.equal(svg,invoiceFruitSvg());
  assert.equal(invoiceFruitArt.width,200);
  assert.ok(invoiceFruitArt.shapes.length>20);
  assert.ok(!svg.includes('<image'));
});
