import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const apiRequire = createRequire(new URL('../apps/api/package.json', import.meta.url));
const webRequire = createRequire(new URL('../apps/web/package.json', import.meta.url));
const nextRequire = createRequire(webRequire.resolve('next/package.json'));
const sharp = nextRequire('sharp');
const fontkit = apiRequire('@pdf-lib/fontkit');
const font = fontkit.create(await readFile(apiRequire.resolve(
  '@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff'
)));
const palettes = JSON.parse(await readFile(new URL('../apps/web/brand-themes.json', import.meta.url), 'utf8'));
const output = new URL('../apps/web/public/', import.meta.url);

function outline(text, x, baseline, size, tracking = 0) {
  const run = font.layout(text);
  const scale = size / font.unitsPerEm;
  let cursor = x;
  return run.glyphs.map((glyph, i) => {
    const position = run.positions[i];
    const path = glyph.path.toSVG();
    const transform = 'translate(' + (cursor + position.xOffset * scale).toFixed(3) + ' ' +
      (baseline - position.yOffset * scale).toFixed(3) + ') scale(' + scale + ' ' + -scale + ')';
    cursor += position.xAdvance * scale + tracking;
    return path ? '<path d="' + path + '" transform="' + transform + '"/>' : '';
  }).join('\n    ');
}

function artwork(background, fruit) {
  return [
    '<path d="M30 26a5 5 0 0 1 5-5h43a5 5 0 0 1 5 5v68l-8-4-8 4-8-4-8 4-8-4-8 4-5-3z" fill="#f9f6ed"/>',
    '<path d="M40 36h32M40 46h26M40 56h18" fill="none" stroke="#8393b4" stroke-width="4" stroke-linecap="round"/>',
    '<path d="M88 75c-6-7-15-8-23-2-10 7-12 19-7 30 5 11 11 17 18 17 6 0 10-4 15-4s10 4 15 4c8 0 15-9 19-20 5-12 2-23-7-30-8-6-20-5-30 5z" transform="translate(5 8) scale(.86)" fill="' + fruit + '" stroke="' + background + '" stroke-width="5" stroke-linejoin="round"/>',
    '<path d="M82 75c0-10 4-17 12-23" fill="none" stroke="#8bcc91" stroke-width="4" stroke-linecap="round"/>',
    '<path d="M87 65c2-12 13-19 27-17-4 12-13 18-27 17z" fill="#8bcc91"/>',
    '<path d="M61 87c1-4 4-8 8-10" fill="none" stroke="#ffe0b2" stroke-width="3.5" stroke-linecap="round"/>'
  ].join('\n  ');
}

function svg(viewBox, content, title) {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + viewBox + '" role="img" aria-labelledby="title">\n' +
    '  <title id="title">' + title + '</title>\n  ' + content + '\n</svg>\n';
}

function ico(images) {
  const header = Buffer.alloc(6 + images.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, i) => {
    const at = 6 + i * 16;
    header[at] = size;
    header[at + 1] = size;
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(data.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map(image => image.data)]);
}

const defaults = {};
for (const [color, palette] of Object.entries(palettes)) {
  for (const dark of [false, true]) {
    const id = color + (dark ? '-dark' : '');
    const background = dark ? palette.darkBackground : palette.background;
    const fruit = dark ? palette.darkFruit : palette.fruit;
    const ink = dark ? palette.darkText : palette.text;
    const art = artwork(background, fruit);
    const mark = svg('0 0 128 128', '<rect width="128" height="128" rx="29" fill="' + background + '"/>\n  ' + art, 'Gupta Fruit Center mark');
    const square = svg('0 0 128 128', '<rect width="128" height="128" fill="' + background + '"/>\n  <g transform="translate(12.8 12.8) scale(.8)">' + art + '</g>', 'Gupta Fruit Center icon');
    const logo = svg('0 0 560 144', [
      '<g transform="translate(0 4) scale(1.0625)"><rect width="128" height="128" rx="29" fill="' + background + '"/>' + art + '</g>',
      '<g fill="' + ink + '">' + outline('Gupta Fruit Center', 164, 70, 40) + '</g>',
      '<g fill="' + ink + '">' + outline('BILLING', 166, 104, 17, 3) + '</g>',
      '<path d="M279 98h39" stroke="' + fruit + '" stroke-width="4" stroke-linecap="round"/>'
    ].join('\n  '), 'Gupta Fruit Center Billing');
    const mask = svg('0 0 128 128', [
      '<path fill="#000" fill-rule="evenodd" d="M30 26a5 5 0 0 1 5-5h43a5 5 0 0 1 5 5v35l-9 4-10 16-8 10-8-4-8 4-10-4z M40 34h32v4H40z M40 44h26v4H40z M40 54h18v4H40z"/>',
      '<path fill="#000" d="M80 76c-6-7-16-8-24-2-10 8-12 20-7 31 5 10 11 16 18 16 6 0 10-4 15-4s10 4 15 4c8 0 15-9 19-20 5-12 2-23-7-30-8-6-20-5-29 5z M83 70c2-12 13-19 27-17-4 12-13 18-27 17z"/>'
    ].join('\n  '), 'Gupta Fruit Center pinned tab');
    const manifest = JSON.stringify({
      id: '/', name: 'Gupta Fruit Center Billing', short_name: 'Fruit Billing',
      description: 'Fruit shop billing and sales reports', start_url: '/', scope: '/',
      display: 'standalone', background_color: dark ? '#10141e' : '#f5f6f9', theme_color: background,
      icons: [
        { src: '/brand/' + id + '/mark.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        { src: '/brand/' + id + '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/brand/' + id + '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: '/brand/' + id + '/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
      ]
    }, null, 2) + '\n';
    const png = (source, size) => sharp(Buffer.from(source)).resize(size, size).png().toBuffer();
    const [icon192, icon512, maskable, apple, fav32, fav48] = await Promise.all([
      png(mark, 192), png(mark, 512), png(square, 512), png(square, 180), png(mark, 32), png(mark, 48)
    ]);
    const files = {
      'mark.svg': mark, 'logo.svg': logo, 'mask-icon.svg': mask, 'manifest.webmanifest': manifest,
      'icon-192.png': icon192, 'icon-512.png': icon512, 'maskable-512.png': maskable,
      'apple-touch-icon.png': apple, 'favicon-32.png': fav32, 'favicon.ico': ico([{ size: 32, data: fav32 }, { size: 48, data: fav48 }])
    };
    const dir = new URL('brand/' + id + '/', output);
    await mkdir(dir, { recursive: true });
    await Promise.all(Object.entries(files).map(([name, data]) => writeFile(new URL(name, dir), data)));
    if (id === 'berry') Object.assign(defaults, {
      'fruit-billing-mark.svg': mark, 'fruit-billing-logo.svg': logo, 'app-icon.svg': mark,
      'app-icon-192.png': icon192, 'app-icon-512.png': icon512, 'app-icon-maskable-512.png': maskable,
      'apple-touch-icon.png': apple, 'favicon.ico': files['favicon.ico'], 'manifest.webmanifest': manifest
    });
  }
}
await Promise.all(Object.entries(defaults).map(([name, data]) => writeFile(new URL(name, output), data)));
