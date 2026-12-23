// PNG / JPG / WEBP.
//
// Estrategia: probar varias recodificaciones y quedarse con la más chica.
// WebP casi siempre gana por bastante frente a PNG y JPG a calidad
// equivalente, y conserva transparencia, así que sirve para los tres. Quien
// necesita el mismo formato (un formulario que sólo acepta .jpg) lo pide con
// "Mantener formato".
//
// Honestidad: WebP y JPG acá son CON pérdida. Los píxeles no quedan idénticos,
// aunque la resolución no se toca. PNG a PNG es sin pérdida.

import { withExtension } from '../utils/format.js';
import { levelOf } from './levels.js';

const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };

// OffscreenCanvas si está: su codificador no se frena cuando la pestaña queda
// de fondo, y toBlob sí.
function makeCanvas(width, height) {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(width, height);
  return Object.assign(document.createElement('canvas'), { width, height });
}

function canvasBlob(canvas, type, quality) {
  if (canvas.convertToBlob) return canvas.convertToBlob({ type, quality });
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

// Recodifica por canvas al tipo pedido, achicando si pasa de maxSide. Devuelve
// null si el navegador no puede leer la imagen o no sabe escribir ese formato
// (toBlob cae a PNG en silencio, de ahí el control del type).
export async function reencode(source, type, quality, maxSide = Infinity) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(source);
  } catch {
    return null;
  }

  const k = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = makeCanvas(Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(bitmap.height * k)));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();

  const blob = await canvasBlob(canvas, type, quality);

  // Liberar el respaldo del canvas: una imagen grande son decenas de MB.
  canvas.width = 0;
  canvas.height = 0;

  return blob && blob.type === type ? blob : null;
}

let worker = null;
let nextId = 0;
const waiting = new Map();

function pngWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./png-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    waiting.get(data.id)?.(data.out);
    waiting.delete(data.id);
  };
  // Si el worker se cae (sin memoria), nadie se queda esperando para siempre.
  worker.onerror = () => {
    waiting.forEach((resolve) => resolve(null));
    waiting.clear();
    worker = null;
  };
  return worker;
}

function askWorker(bytes, rows) {
  const id = nextId++;
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    pngWorker().postMessage({ id, bytes, rows }, [bytes.buffer]);
  });
}

// PNG a PNG sin pérdida (ver png.js). null si no se pudo.
export async function repackPng(source) {
  const out = await askWorker(new Uint8Array(await source.arrayBuffer()));
  return out && new Blob([out], { type: 'image/png' });
}

// Píxeles sueltos -> filtrados y comprimidos como en un PNG, sin pérdida.
// Se queda con el buffer: quien llama no puede volver a usarlo.
export function packRows(pixels, rowBytes, height, bpp) {
  return askWorker(pixels, { rowBytes, height, bpp });
}

export async function compressImage(file, { level, keepFormat = false } = {}) {
  const { quality } = levelOf(level);
  const type = TYPES[file.name.split('.').pop().toLowerCase()];
  const pct = `${Math.round(quality * 100)} %`;
  const candidates = [];

  if (!keepFormat || type === 'image/webp') {
    const blob = await reencode(file, 'image/webp', quality);
    if (blob) {
      candidates.push({
        blob,
        ext: 'webp',
        note: `WebP al ${pct} de calidad, misma resolución. Con pérdida, aunque a simple vista no se distingue.${type === 'image/webp' ? '' : ' El formato cambió a .webp, que abren todos los navegadores actuales.'}`,
      });
    }
  }

  if (type === 'image/jpeg') {
    const blob = await reencode(file, 'image/jpeg', quality);
    if (blob) candidates.push({ blob, ext: null, note: `JPG al ${pct} de calidad, misma resolución. Con pérdida, aunque a simple vista no se distingue.` });
  } else if (type === 'image/png') {
    const blob = await repackPng(file);
    if (blob) candidates.push({ blob, ext: null, note: 'PNG reempaquetado sin pérdida: los píxeles son los mismos.' });
  }

  if (candidates.length === 0) throw new Error('el navegador no pudo leer la imagen; puede estar dañada.');

  const best = candidates.reduce((a, b) => (b.blob.size < a.blob.size ? b : a));
  return { blob: best.blob, filename: withExtension(file.name, best.ext, '-comprimido'), note: best.note };
}
