// Validación de un archivo antes de tocarlo. Todo corre en la pestaña del
// usuario, así que lo que se valida acá no es para proteger un servidor sino
// para que un archivo raro (o hecho a propósito) no cuelgue la página sin
// explicación:
//
// - Tamaño: cada tipo tiene un techo que la memoria de una pestaña aguanta.
// - Contenido: la extensión la pone quien nombra el archivo. Se miran los
//   primeros bytes; si un ".pdf" es otra cosa, se dice eso en vez de un error
//   críptico de la librería.
// - Bombas de descompresión: un .docx, .xlsx o .pptx es un ZIP, y uno de
//   pocos KB puede declarar gigas al abrirse. Se lee el índice del ZIP antes.
// - Bombas de píxeles: un PNG de 1 KB puede declarar 50 000 × 50 000 píxeles
//   (10 GB al decodificarlo). Se leen las dimensiones de la cabecera antes.

import { formatBytes } from './format.js';

const MB = 1024 * 1024;

const SIZE_LIMIT = {
  document: 200 * MB,
  pdf: 300 * MB,
  image: 100 * MB,
  sheet: 100 * MB,
  other: 300 * MB,
};
const MAX_UNZIPPED = 1024 * MB;
const MAX_ZIP_ENTRIES = 20000;
const MAX_PIXELS = 100_000_000; // 100 megapíxeles: ~400 MB decodificado

const ZIP_TYPES = new Set(['docx', 'docm', 'pptx', 'pptm', 'xlsx', 'xlsm', 'odt', 'odp', 'ods', 'epub']);
const TEXT_TYPES = new Set(['md', 'markdown', 'txt', 'html', 'htm', 'csv', 'tsv', 'json', 'svg']);

const ascii = (b, from, len) => String.fromCharCode(...b.subarray(from, from + len));
const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const u16be = (b, o) => (b[o] << 8) | b[o + 1];
const u32be = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;

// Firma de los primeros bytes -> tipo real.
function sniff(b) {
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && [3, 5, 7].includes(b[2])) return 'zip';
  if (ascii(b, 0, 1024).includes('%PDF-')) return 'pdf';
  if (b[0] === 0x89 && ascii(b, 1, 3) === 'PNG') return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (ascii(b, 0, 4) === 'GIF8') return 'gif';
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'webp';
  if (ascii(b, 0, 2) === 'BM') return 'bmp';
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return 'ico';
  if (ascii(b, 4, 4) === 'ftyp' && /^(avif|avis)/.test(ascii(b, 8, 4))) return 'avif';
  if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) return 'ole';
  // Texto: sin bytes nulos (o UTF-16 con su marca, que sí los tiene).
  if ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff) || !b.subarray(0, 4096).includes(0)) return 'text';
  return 'binary';
}

// Tipo real aceptable para cada extensión. Lo que no está acá no se mira
// (audio y vídeo: ffmpeg los reconoce por su contenido y da su propio error).
const EXPECTED = {
  pdf: ['pdf'],
  png: ['png'],
  jpg: ['jpg'],
  jpeg: ['jpg'],
  gif: ['gif'],
  webp: ['webp'],
  bmp: ['bmp'],
  ico: ['ico'],
  avif: ['avif'],
  xls: ['ole', 'zip', 'text'], // Excel viejo, o HTML/XML con extensión .xls
};
for (const ext of ZIP_TYPES) EXPECTED[ext] = ['zip'];
for (const ext of TEXT_TYPES) EXPECTED[ext] = ['text'];

const NAMES = {
  zip: 'un archivo comprimido (ZIP)',
  pdf: 'un PDF',
  png: 'una imagen PNG',
  jpg: 'una imagen JPG',
  gif: 'una imagen GIF',
  webp: 'una imagen WEBP',
  bmp: 'una imagen BMP',
  ico: 'un ícono ICO',
  avif: 'una imagen AVIF',
  ole: 'un documento de Office antiguo',
  text: 'un archivo de texto',
  binary: 'un archivo binario',
};

// Ancho y alto declarados en la cabecera de una imagen, sin decodificarla.
function imageSize(b, type) {
  try {
    if (type === 'png') return [u32be(b, 16), u32be(b, 20)];
    if (type === 'gif') return [u16(b, 6), u16(b, 8)];
    if (type === 'bmp') return [Math.abs(u32(b, 18) | 0), Math.abs(u32(b, 22) | 0)];
    if (type === 'webp') {
      const chunk = ascii(b, 12, 4);
      if (chunk === 'VP8X') return [1 + (b[24] | (b[25] << 8) | (b[26] << 16)), 1 + (b[27] | (b[28] << 8) | (b[29] << 16))];
      if (chunk === 'VP8L') {
        const bits = u32(b, 21);
        return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
      }
      if (chunk === 'VP8 ') return [u16(b, 26) & 0x3fff, u16(b, 28) & 0x3fff];
    }
    if (type === 'jpg') {
      // Recorre los marcadores hasta el SOF (inicio de cuadro).
      let o = 2;
      while (o + 9 < b.length) {
        if (b[o] !== 0xff) return null;
        const marker = b[o + 1];
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
          return [u16be(b, o + 7), u16be(b, o + 5)];
        }
        o += 2 + u16be(b, o + 2);
      }
    }
  } catch {
    // Cabecera cortada: que lo diga el decodificador.
  }
  return null;
}

// Índice central de un ZIP: cuánto ocupa todo descomprimido, sin
// descomprimir nada.
async function zipStats(file) {
  const tailSize = Math.min(file.size, 66000);
  const tail = new Uint8Array(await file.slice(file.size - tailSize).arrayBuffer());
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (u32(tail, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('el archivo está dañado: no tiene el índice que todo ZIP (docx, xlsx, pptx…) lleva al final.');

  let entries = u16(tail, eocd + 10);
  let cdSize = u32(tail, eocd + 12);
  let cdOffset = u32(tail, eocd + 16);
  // ZIP64: los valores reales están en otro registro, justo antes.
  if (cdOffset === 0xffffffff || cdSize === 0xffffffff || entries === 0xffff) {
    const loc = eocd - 20;
    if (loc < 0 || u32(tail, loc) !== 0x07064b50) throw new Error('el índice del ZIP está dañado.');
    const recOffset = Number(new DataView(tail.buffer).getBigUint64(loc + 8, true));
    const rec = new DataView(await file.slice(recOffset, recOffset + 56).arrayBuffer());
    entries = Number(rec.getBigUint64(32, true));
    cdSize = Number(rec.getBigUint64(40, true));
    cdOffset = Number(rec.getBigUint64(48, true));
  }
  if (entries > MAX_ZIP_ENTRIES) return { entries, total: Infinity };
  if (cdOffset + cdSize > file.size) throw new Error('el índice del ZIP apunta fuera del archivo: está dañado.');

  const cd = new Uint8Array(await file.slice(cdOffset, cdOffset + cdSize).arrayBuffer());
  const view = new DataView(cd.buffer);
  let total = 0;
  for (let o = 0, n = 0; n < entries && o + 46 <= cd.length; n++) {
    if (u32(cd, o) !== 0x02014b50) break;
    if (u16(cd, o + 8) & 1) throw new Error('está protegido con contraseña; quítasela primero.');
    let size = u32(cd, o + 24);
    const nameLen = u16(cd, o + 28);
    const extraLen = u16(cd, o + 30);
    const commentLen = u16(cd, o + 32);
    if (size === 0xffffffff) {
      // Tamaño real en el campo extra ZIP64 (id 0x0001).
      for (let e = o + 46 + nameLen; e + 4 <= o + 46 + nameLen + extraLen;) {
        const id = u16(cd, e);
        const len = u16(cd, e + 2);
        if (id === 1 && len >= 8) {
          size = Number(view.getBigUint64(e + 4, true));
          break;
        }
        e += 4 + len;
      }
    }
    total += size;
    o += 46 + nameLen + extraLen + commentLen;
  }
  return { entries, total };
}

// Lanza un Error con el motivo, en castellano, si el archivo no se debe
// procesar. family: 'document' | 'pdf' | 'image' | 'sheet' | 'other'.
// Audio y vídeo tienen su propio control (ver engine/ffmpeg.js).
export async function checkFile(file, ext, family = 'other') {
  const limit = SIZE_LIMIT[family] ?? SIZE_LIMIT.other;
  if (file.size > limit) {
    throw new Error(`pesa ${formatBytes(file.size)}; para este tipo de archivo el máximo en el navegador es ${formatBytes(limit)}.`);
  }
  if (file.size === 0) throw new Error('el archivo está vacío (0 bytes).');

  const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
  const type = sniff(head);
  const expected = EXPECTED[ext];
  if (type === 'ole' && ZIP_TYPES.has(ext)) {
    // Office cifra el documento metiéndolo en un contenedor del formato viejo.
    throw new Error('está protegido con contraseña, o es un formato de Office anterior a 2007 con la extensión cambiada.');
  }
  if (expected && !expected.includes(type)) {
    throw new Error(`dice ser .${ext} pero por dentro es ${NAMES[type] ?? 'otra cosa'}. Quizás le cambiaron la extensión.`);
  }

  if (ZIP_TYPES.has(ext)) {
    const { entries, total } = await zipStats(file);
    if (entries > MAX_ZIP_ENTRIES || total > MAX_UNZIPPED) {
      throw new Error(`por dentro declara ${Number.isFinite(total) ? formatBytes(total) : `${entries} archivos`} al descomprimirse: demasiado para el navegador. Un documento normal no se acerca a eso.`);
    }
  }

  if (family === 'image') {
    // En un JPG el tamaño viene después de los metadatos (EXIF, miniatura),
    // que pueden pasar los primeros 4 KB.
    let size = imageSize(head, type);
    if (!size && type === 'jpg') size = imageSize(new Uint8Array(await file.slice(0, 262144).arrayBuffer()), type);
    if (size && size[0] * size[1] > MAX_PIXELS) {
      throw new Error(`la imagen mide ${size[0]} × ${size[1]} píxeles: más de ${MAX_PIXELS / 1e6} megapíxeles no entran en la memoria de una pestaña.`);
    }
  }
}
