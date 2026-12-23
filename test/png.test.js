// node --test · El optimizador promete píxeles idénticos: se comprueba
// decodificando lo que sale y comparándolo con lo que entró.
import assert from 'node:assert/strict';
import test from 'node:test';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { optimizePng, unfilter } from '../src/js/compressors/png.js';

const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function chunk(name, data) {
  const body = Buffer.concat([Buffer.from(name), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

function encode(w, h, type, bits, raw, extra = []) {
  const rowBytes = raw.length / h;
  const rows = Buffer.alloc((rowBytes + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(raw).copy(rows, y * (rowBytes + 1) + 1, y * rowBytes, (y + 1) * rowBytes);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = bits;
  ihdr[9] = type;
  return new Uint8Array(Buffer.concat([SIG, chunk('IHDR', ihdr), ...extra, chunk('IDAT', deflateSync(rows, { level: 1 })), chunk('IEND', Buffer.alloc(0))]));
}

// Decodificador de referencia: todo a RGBA. Verifica también los CRC.
function decode(png) {
  const b = Buffer.from(png);
  const c = {};
  const idat = [];
  for (let o = 8; o < b.length;) {
    const len = b.readUInt32BE(o);
    const name = b.toString('latin1', o + 4, o + 8);
    assert.equal(b.readUInt32BE(o + 8 + len), crc32(b.subarray(o + 4, o + 8 + len)), `CRC de ${name}`);
    const data = b.subarray(o + 8, o + 8 + len);
    if (name === 'IDAT') idat.push(data); else c[name] = data;
    o += 12 + len;
  }
  const w = c.IHDR.readUInt32BE(0);
  const h = c.IHDR.readUInt32BE(4);
  const bits = c.IHDR[8];
  const type = c.IHDR[9];
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  const rowBytes = Math.ceil((w * ch * bits) / 8);
  const raw = unfilter(inflateSync(Buffer.concat(idat)), rowBytes, h, Math.max(1, (ch * bits) >> 3));
  const px = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (type === 3) {
        const bit = x * bits;
        const i = (raw[y * rowBytes + (bit >> 3)] >> (8 - bits - (bit & 7))) & ((1 << bits) - 1);
        px.push(...c.PLTE.subarray(i * 3, i * 3 + 3), c.tRNS?.[i] ?? 255);
      } else {
        const p = y * rowBytes + x * ch;
        px.push(raw[p], raw[p + 1], raw[p + 2], ch === 4 ? raw[p + 3] : 255);
      }
    }
  }
  return { w, h, type, bits, px };
}

const make = (n, fn) => Uint8Array.from({ length: n }, (_, i) => fn(i));
const noise = (i) => (Math.imul(i + 1, 2654435761) >>> 13) & 255;

function same(png, type) {
  const out = optimizePng(png);
  const a = decode(png);
  const b = decode(out);
  assert.deepEqual([b.w, b.h, b.type], [a.w, a.h, type]);
  assert.deepEqual(b.px, a.px);
  return out;
}

test('RGBA con transparencia parcial: píxeles idénticos', () => {
  same(encode(37, 23, 6, 8, make(37 * 23 * 4, noise)), 6);
});
test('RGBA opaco pasa a RGB', () => {
  same(encode(40, 20, 6, 8, make(40 * 20 * 4, (i) => (i % 4 === 3 ? 255 : noise(i)))), 2);
});
for (const colors of [2, 4, 16, 200, 256]) {
  test(`${colors} colores pasan a paleta`, () => {
    const raw = make(33 * 31 * 4, (i) => {
      const id = ((i >> 2) * 7) % colors;
      return [id, 255 - id, (id * 3) & 255, id === 1 ? 90 : 255][i % 4];
    });
    same(encode(33, 31, 6, 8, raw), 3);
  });
}
test('conserva el perfil de color y tira los metadatos', () => {
  const png = encode(8, 8, 2, 8, make(192, noise), [chunk('gAMA', Buffer.from([0, 0, 177, 143])), chunk('tEXt', Buffer.from('Author\0yo'))]);
  const text = Buffer.from(optimizePng(png)).toString('latin1');
  assert.ok(text.includes('gAMA'));
  assert.ok(!text.includes('tEXt'));
});
test('no toca animados, entrelazados ni archivos cortados', () => {
  const ok = encode(8, 8, 2, 8, make(192, noise));
  assert.equal(optimizePng(encode(8, 8, 2, 8, make(192, noise), [chunk('acTL', Buffer.alloc(8))])), null);
  const inter = ok.slice();
  inter[28] = 1;
  assert.equal(optimizePng(inter), null);
  assert.equal(optimizePng(ok.slice(0, 60)), null);
  assert.equal(optimizePng(new Uint8Array(50)), null);
});
