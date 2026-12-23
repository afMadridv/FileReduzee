// PDF vía pdf-lib. Casi todo el peso de un PDF grande son sus imágenes: se
// recodifican una por una y se reemplaza sólo la que mejora. Texto, fuentes,
// enlaces y formularios no se tocan: siguen siendo vectoriales y nítidos.
//
// Lo que no se puede recodificar con seguridad se deja como está: CMYK (el
// canvas trabaja en RGB y movería los colores de imprenta), máscaras, imágenes
// de 1 bit, paletas y JPEG 2000.

import { EncryptedPDFError, PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef } from 'pdf-lib';
import { unzlibSync } from 'fflate';
import { formatBytes, withSuffix } from '../utils/format.js';
import { packRows, reencode } from './image.js';
import { levelOf } from './levels.js';
import { unfilter } from './png.js';

const N = (s) => PDFName.of(s);
const MIN_BYTES = 12 * 1024; // más chica que esto, no vale la pena
const MAX_PIXELS = 60_000_000;

// 1 (gris), 3 (RGB) o 0 (otro: no se toca).
function components(dict, context) {
  const cs = dict.lookup(N('ColorSpace'));
  if (cs === N('DeviceRGB') || cs === N('CalRGB')) return 3;
  if (cs === N('DeviceGray') || cs === N('CalGray')) return 1;
  if (cs instanceof PDFArray && cs.size() > 1) {
    const kind = cs.lookup(0);
    if (kind === N('CalRGB')) return 3;
    if (kind === N('CalGray')) return 1;
    if (kind === N('ICCBased')) {
      const n = context.lookup(cs.get(1))?.dict?.lookup(N('N'));
      const value = n instanceof PDFNumber ? n.asNumber() : 0;
      return value === 1 || value === 3 ? value : 0;
    }
  }
  return 0;
}

function filters(dict) {
  const f = dict.lookup(N('Filter'));
  if (f instanceof PDFName) return [f.asString()];
  if (f instanceof PDFArray) return f.asArray().map((x) => (x instanceof PDFName ? x.asString() : '?'));
  return [];
}

// Un visor de PDF ignora la rotación EXIF; el navegador la aplica al
// decodificar. Sin sacarla, una foto de celular quedaría girada.
function stripExif(jpg) {
  if (jpg[0] !== 0xff || jpg[1] !== 0xd8) return jpg;
  const parts = [jpg.subarray(0, 2)];
  let o = 2;
  while (o + 4 <= jpg.length && jpg[o] === 0xff && jpg[o + 1] !== 0xda) {
    const len = 2 + ((jpg[o + 2] << 8) | jpg[o + 3]);
    if (jpg[o + 1] !== 0xe1) parts.push(jpg.subarray(o, o + len));
    o += len;
  }
  parts.push(jpg.subarray(o));
  return new Blob(parts, { type: 'image/jpeg' });
}

// Imagen guardada como píxeles comprimidos (no JPEG) -> los píxeles.
function rawPixels(stream, w, h, comps) {
  const { dict } = stream;
  const bits = dict.lookup(N('BitsPerComponent'));
  if (!(bits instanceof PDFNumber) || bits.asNumber() !== 8) return null;

  let parms = dict.lookup(N('DecodeParms'));
  if (parms instanceof PDFArray) parms = parms.lookup(0);
  const num = (key, def) => {
    const v = parms instanceof PDFDict ? parms.lookup(N(key)) : null;
    return v instanceof PDFNumber ? v.asNumber() : def;
  };
  const predictor = num('Predictor', 1);
  const rowBytes = w * comps;
  const expected = (rowBytes + (predictor >= 10 ? 1 : 0)) * h;

  let data = unzlibSync(stream.contents, { out: new Uint8Array(expected + 64) });
  if (data.length < expected) return null;
  if (predictor >= 10) {
    if (num('Columns', 1) !== w || num('Colors', 1) !== comps) return null;
    data = unfilter(data, rowBytes, h, comps);
  } else if (predictor !== 1) {
    return null;
  }
  if (!data) return null;

  return data.slice(0, rowBytes * h);
}

function toImageData(data, w, h, comps) {
  const img = new ImageData(w, h);
  for (let i = 0, j = 0; j < img.data.length; i += comps, j += 4) {
    img.data[j] = data[i];
    img.data[j + 1] = data[comps === 3 ? i + 1 : i];
    img.data[j + 2] = data[comps === 3 ? i + 2 : i];
    img.data[j + 3] = 255;
  }
  return img;
}

async function shrinkImage(stream, context, { quality, maxSide }) {
  const { dict } = stream;
  if (stream.contents.length < MIN_BYTES) return null;
  // Máscara por color o valores invertidos: dependen de los píxeles exactos.
  if (dict.has(N('Mask')) || dict.has(N('Decode'))) return null;
  const comps = components(dict, context);
  const w = dict.lookup(N('Width'))?.asNumber?.() ?? 0;
  const h = dict.lookup(N('Height'))?.asNumber?.() ?? 0;
  if (!comps || !w || !h || w * h > MAX_PIXELS) return null;

  const chain = filters(dict).join(' ');
  const size = stream.contents.length;
  const replace = (contents, changes) => {
    const next = dict.clone(context);
    next.delete(N('DecodeParms'));
    Object.entries(changes).forEach(([k, v]) => next.set(N(k), v));
    return PDFRawStream.of(next, contents);
  };
  const asJpeg = (bytes) => {
    const k = Math.min(1, maxSide / Math.max(w, h));
    return replace(bytes, {
      Width: PDFNumber.of(Math.max(1, Math.round(w * k))),
      Height: PDFNumber.of(Math.max(1, Math.round(h * k))),
      BitsPerComponent: PDFNumber.of(8),
      Filter: N('DCTDecode'),
      // El canvas siempre escribe tres componentes.
      ...(comps === 1 ? { ColorSpace: N('DeviceRGB') } : {}),
    });
  };

  if (chain === '/DCTDecode') {
    const source = stripExif(stream.contents);
    const blob = source instanceof Blob ? await reencode(source, 'image/jpeg', quality, maxSide) : null;
    // Menos de 10 % de ganancia no justifica otra generación de pérdida.
    return blob && blob.size < size * 0.9 ? asJpeg(new Uint8Array(await blob.arrayBuffer())) : null;
  }

  if (chain === '/FlateDecode') {
    const pixels = rawPixels(stream, w, h, comps);
    if (!pixels) return null;
    // Venía sin pérdida. Una captura o un gráfico se reempaqueta sin pérdida;
    // sólo si como JPEG pesa menos de la mitad (es una foto) se pasa a JPEG.
    const blob = await reencode(toImageData(pixels, w, h, comps), 'image/jpeg', Math.max(quality, 0.85), maxSide);
    if (blob && blob.size < size * 0.25) return asJpeg(new Uint8Array(await blob.arrayBuffer()));
    const packed = await packRows(pixels, w * comps, h, comps);
    const lossless = packed && packed.length < size ? packed : null;
    if (blob && blob.size < (lossless?.length ?? size) * 0.5) return asJpeg(new Uint8Array(await blob.arrayBuffer()));
    return lossless && replace(lossless, {
      Filter: N('FlateDecode'),
      DecodeParms: context.obj({ Predictor: 15, Colors: comps, BitsPerComponent: 8, Columns: w }),
    });
  }
  return null;
}

function isSigned(pdf) {
  const form = pdf.catalog.lookup(N('AcroForm'));
  const flags = form instanceof PDFDict ? form.lookup(N('SigFlags')) : null;
  return flags instanceof PDFNumber && (flags.asNumber() & 1) === 1;
}

export async function compressDocument(file, { level } = {}, onProgress = () => {}) {
  let pdf;
  try {
    pdf = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  } catch (err) {
    if (err instanceof EncryptedPDFError) throw new Error('el PDF está protegido con contraseña; quítasela antes de comprimirlo.');
    throw new Error('el PDF está dañado o no se puede leer.');
  }
  if (isSigned(pdf)) {
    return { skipped: 'Este PDF tiene una firma digital: comprimirlo la invalidaría, así que no se toca.' };
  }

  const { context } = pdf;
  const objects = context.enumerateIndirectObjects();
  const images = objects.filter(([, o]) => o instanceof PDFRawStream && o.dict.lookup(N('Subtype')) === N('Image'));
  // Las máscaras de transparencia también son imágenes, pero en gris exacto.
  const masks = new Set(images.map(([, o]) => o.dict.get(N('SMask'))).filter((r) => r instanceof PDFRef).map(String));

  let changed = 0;
  let saved = 0;
  for (const [i, [ref, stream]] of images.entries()) {
    onProgress({ percent: (i / images.length) * 100, stage: `Imagen ${i + 1} de ${images.length}…` });
    if (masks.has(String(ref))) continue;
    try {
      const next = await shrinkImage(stream, context, levelOf(level));
      if (!next) continue;
      saved += stream.contents.length - next.contents.length;
      context.assign(ref, next);
      changed++;
    } catch (err) {
      // Una imagen rara no arruina el resto: queda como estaba.
      console.warn('Imagen del PDF sin tocar:', err);
    }
  }

  pdf.setProducer('');
  pdf.setCreator('');
  onProgress({ percent: null, stage: 'Guardando…' });
  const bytes = await pdf.save({ useObjectStreams: true });

  return {
    blob: new Blob([bytes], { type: 'application/pdf' }),
    filename: withSuffix(file.name, '-comprimido'),
    note: changed
      ? `${changed} de ${images.length} ${images.length === 1 ? 'imagen optimizada' : 'imágenes optimizadas'} (−${formatBytes(saved)}). Pérdida leve sólo en las fotos; el texto sigue siendo texto.`
      : 'Sin pérdida: se reescribieron los objetos internos. No había imágenes que se pudieran achicar.',
  };
}
