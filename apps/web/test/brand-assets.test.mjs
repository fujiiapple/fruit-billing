import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const palettes = JSON.parse(await readFile(new URL('../brand-themes.json', import.meta.url), 'utf8'));
const publicDir = new URL('../public/', import.meta.url);
const read = path => readFile(new URL(path.replace(/^\//, ''), publicDir));

test('default app assets use the Berry theme', async () => {
  const manifest=JSON.parse(await read('manifest.webmanifest'));
  assert.equal(manifest.theme_color,palettes.berry.background);
  assert.deepEqual(await read('fruit-billing-mark.svg'),await read('brand/berry/mark.svg'));
  assert.deepEqual(await read('app-icon-512.png'),await read('brand/berry/icon-512.png'));
});

test('every theme has matching logos, manifest and install icons', async () => {
  for (const [color, palette] of Object.entries(palettes)) {
    for (const dark of [false, true]) {
      const id = color + (dark ? '-dark' : '');
      const base = 'brand/' + id + '/';
      const background = dark ? palette.darkBackground : palette.background;
      const manifest = JSON.parse(await read(base + 'manifest.webmanifest'));
      assert.equal(manifest.id, '/');
      assert.equal(manifest.theme_color, background);
      for (const file of ['mark.svg', 'logo.svg']) {
        assert.ok((await read(base + file)).toString().includes(background));
      }
      assert.ok(manifest.icons.some(icon => icon.purpose === 'maskable'));
      for (const icon of manifest.icons) {
        assert.ok(icon.src.startsWith('/' + base));
        const bytes = await read(icon.src);
        if (icon.type === 'image/png') {
          assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
          const [width, height] = icon.sizes.split('x').map(Number);
          assert.equal(bytes.readUInt32BE(16), width);
          assert.equal(bytes.readUInt32BE(20), height);
        }
      }
      const apple = await read(base + 'apple-touch-icon.png');
      assert.equal(apple.readUInt32BE(16), 180);
      assert.equal(apple.readUInt32BE(20), 180);
      const favicon = await read(base + 'favicon.ico');
      assert.equal(favicon.readUInt16LE(2), 1);
    }
  }
});
