// Optimizador de PNG sin pérdida: los píxeles que salen son exactamente los
// que entran. Trabaja sobre los bytes, no por canvas (que premultiplica el
// alfa y altera los colores semitransparentes).
//
//  1. Se deshacen los filtros y se recuperan los píxeles.
//  2. Se guarda lo mínimo: sin canal alfa si todo es opaco, con paleta si hay
//     256 colores o menos.
//  3. Se elige de nuevo el filtro de cada fila y se comprime al máximo.
//  4. Se tiran los metadatos (texto, fecha, EXIF) y se conserva el color.

import { unzlibSync, zlibSync } from 'fflate';

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const KEEP = ['gAMA', 'cHRM', 'sRGB', 'iCCP', 'pHYs'];

function paeth(a, b, c) {
  const pa = Math.abs(b - c);
  const pb = Math.abs(a - c);
  const pc = Math.abs(a + b - c - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

// Deshace los filtros por fila (los mismos que usan los PDF). null si están mal.
export function unfilter(data, rowBytes, height, bpp) {
  if (data.length < (rowBytes + 1) * height) return null;
  const out = new Uint8Array(rowBytes * height);
  for (let y = 0; y < height; y++) {
    const at = y * (rowBytes + 1);
    const type = data[at];
    if (type > 4) return null;
    const row = y * rowBytes;
    const up = row - rowBytes;
    for (let x = 0; x < rowBytes; x++) {
      const a = x >= bpp ? out[row + x - bpp] : 0;
      const b = y ? out[up + x] : 0;
      const c = y && x >= bpp ? out[up + x - bpp] : 0;
      const add = type === 0 ? 0 : type === 1 ? a : type === 2 ? b : type === 3 ? (a + b) >> 1 : paeth(a, b, c);
      out[row + x] = data[at + 1 + x] + add;
    }
  }
  return out;
}

// Filtro por fila con la heurística clásica: el de menor suma de diferencias.
export function filterRows(raw, rowBytes, height, bpp) {
  const out = new Uint8Array((rowBytes + 1) * height);
  const tries = Array.from({ length: 5 }, () => new Uint8Array(rowBytes));
  const sums = new Float64Array(5);
  for (let y = 0; y < height; y++) {
    const row = y * rowBytes;
    const up = row - rowBytes;
    sums.fill(0);
    for (let x = 0; x < rowBytes; x++) {
      const v = raw[row + x];
      const a = x >= bpp ? raw[row + x - bpp] : 0;
      const b = y ? raw[up + x] : 0;
      const c = y && x >= bpp ? raw[up + x - bpp] : 0;
      tries[0][x] = v;
      tries[1][x] = v - a;
      tries[2][x] = v - b;
      tries[3][x] = v - ((a + b) >> 1);
      tries[4][x] = v - paeth(a, b, c);
      for (let t = 0; t < 5; t++) {
        const d = tries[t][x];
        sums[t] += d < 128 ? d : 256 - d;
      }
    }
    let best = 0;
    for (let t = 1; t < 5; t++) if (sums[t] < sums[best]) best = t;
    out[y * (rowBytes + 1)] = best;
    out.set(tries[best], y * (rowBytes + 1) + 1);
  }
  return out;
}

function noFilter(raw, rowBytes, height) {
  const out = new Uint8Array((rowBytes + 1) * height);
  for (let y = 0; y < height; y++) out.set(raw.subarray(y * rowBytes, (y + 1) * rowBytes), y * (rowBytes + 1) + 1);
  return out;
}

// 8 bits RGB/RGBA -> paleta (≤ 256 colores), RGB (todo opaco) o igual.
function reduce(raw, w, h, channels) {
  const colors = new Map();
  const n = w * h;
  let opaque = true;
  const index = new Uint8Array(n);
  let fits = true;
  for (let i = 0, p = 0; i < n; i++, p += channels) {
    const alpha = channels === 4 ? raw[p + 3] : 255;
    if (alpha !== 255) opaque = false;
    if (fits) {
      const key = ((raw[p] << 24) | (raw[p + 1] << 16) | (raw[p + 2] << 8) | alpha) >>> 0;
      let id = colors.get(key);
      if (id === undefined) {
        id = colors.size;
        if (id === 256) fits = false;
        else colors.set(key, id);
      }
      index[i] = id;
    }
    if (!fits && !opaque) break;
  }

  if (fits) {
    // Los transparentes primero: tRNS sólo guarda hasta el último que lo es.
    const order = [...colors.entries()].sort((a, b) => (a[0] & 255) - (b[0] & 255));
    const remap = new Uint8Array(256);
    const plte = new Uint8Array(order.length * 3);
    const trns = [];
    order.forEach(([key, id], i) => {
      remap[id] = i;
      plte.set([key >>> 24, (key >>> 16) & 255, (key >>> 8) & 255], i * 3);
      if ((key & 255) !== 255) trns.push(key & 255);
    });
    const bits = order.length <= 2 ? 1 : order.length <= 4 ? 2 : order.length <= 16 ? 4 : 8;
    const rowBytes = Math.ceil((w * bits) / 8);
    const data = new Uint8Array(rowBytes * h);
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        const bit = x * bits;
        data[y * rowBytes + (bit >> 3)] |= remap[index[i]] << (8 - bits - (bit & 7));
      }
    }
    return { raw: data, type: 3, bits, rowBytes, bpp: 1, plte, trns: trns.length ? Uint8Array.from(trns) : null };
  }

  if (channels === 4 && opaque) {
    const data = new Uint8Array(n * 3);
    for (let i = 0, p = 0; i < data.length; i += 3, p += 4) {
      data[i] = raw[p];
      data[i + 1] = raw[p + 1];
      data[i + 2] = raw[p + 2];
    }
    return { raw: data, type: 2, bits: 8, rowBytes: w * 3, bpp: 3 };
  }
  return null;
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function chunk(name, data) {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = name.charCodeAt(i);
  out.set(data, 8);
  let crc = 0xffffffff;
  for (let i = 4; i < 8 + data.length; i++) crc = CRC[(crc ^ out[i]) & 255] ^ (crc >>> 8);
  view.setUint32(8 + data.length, (crc ^ 0xffffffff) >>> 0);
  return out;
}

function concat(parts) {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

// Devuelve el PNG optimizado, o null si es de un tipo que no se toca
// (animado, entrelazado) o está dañado.
export function optimizePng(bytes) {
  if (SIGNATURE.some((v, i) => bytes[i] !== v)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const found = {};
  const idat = [];
  for (let o = 8; o + 12 <= bytes.length;) {
    const len = view.getUint32(o);
    const name = String.fromCharCode(...bytes.subarray(o + 4, o + 8));
    if (o + 12 + len > bytes.length) return null;
    const data = bytes.subarray(o + 8, o + 8 + len);
    if (name === 'IDAT') idat.push(data);
    else found[name] = data;
    if (name === 'IEND') break;
    o += 12 + len;
  }
  const head = found.IHDR;
  if (!head || !idat.length || found.acTL) return null;

  const hv = new DataView(head.buffer, head.byteOffset, 13);
  const w = hv.getUint32(0);
  const h = hv.getUint32(4);
  const [bits, type, , , interlaced] = head.subarray(8);
  const channels = CHANNELS[type];
  if (!channels || interlaced || !w || !h) return null;

  const rowBytes = Math.ceil((w * channels * bits) / 8);
  const bpp = Math.max(1, (channels * bits) >> 3);
  const inflated = unzlibSync(concat(idat), { out: new Uint8Array((rowBytes + 1) * h) });
  const raw = unfilter(inflated, rowBytes, h, bpp);
  if (!raw) return null;

  const plans = [{ raw, type, bits, rowBytes, bpp, plte: found.PLTE, trns: found.tRNS }];
  if (bits === 8 && (type === 6 || (type === 2 && !found.tRNS))) {
    const smaller = reduce(raw, w, h, channels);
    if (smaller) plans[0] = smaller;
  }

  const [plan] = plans;
  // Con paleta los filtros casi siempre estorban; se prueban las dos.
  const streams = [filterRows(plan.raw, plan.rowBytes, h, plan.bpp)];
  if (plan.type === 3 || plan.bits < 8) streams.push(noFilter(plan.raw, plan.rowBytes, h));
  const packed = streams.map((s) => zlibSync(s, { level: 9 })).sort((a, b) => a.length - b.length)[0];

  const ihdr = Uint8Array.from(head);
  ihdr[8] = plan.bits;
  ihdr[9] = plan.type;
  return concat([
    Uint8Array.from(SIGNATURE),
    chunk('IHDR', ihdr),
    ...KEEP.filter((k) => found[k]).map((k) => chunk(k, found[k])),
    ...(plan.plte ? [chunk('PLTE', plan.plte)] : []),
    ...(plan.trns ? [chunk('tRNS', plan.trns)] : []),
    chunk('IDAT', packed),
    chunk('IEND', new Uint8Array(0)),
  ]);
}
