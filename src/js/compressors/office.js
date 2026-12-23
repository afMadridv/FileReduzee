// DOCX, PPTX, XLSX y compañía son ZIP con XML e imágenes. Se achican las
// imágenes sin cambiarles el formato (el documento las busca por nombre) y se
// vuelve a empaquetar: sale el mismo tipo de archivo, que abre igual.

import { strFromU8, unzip, zip } from 'fflate';
import { withSuffix } from '../utils/format.js';
import { reencode, repackPng } from './image.js';
import { levelOf } from './levels.js';

const MIN_BYTES = 20 * 1024;

const promisify = (fn, ...args) => new Promise((resolve, reject) => {
  fn(...args, (err, data) => (err ? reject(err) : resolve(data)));
});

async function shrink(bytes, ext, { quality, maxSide }) {
  if (ext === 'png') return repackPng(new Blob([bytes]));
  return reencode(new Blob([bytes], { type: 'image/jpeg' }), 'image/jpeg', quality, maxSide);
}

export async function compressOffice(file, { level } = {}, onProgress = () => {}) {
  onProgress({ percent: null, stage: 'Abriendo el documento…' });
  const files = await promisify(unzip, new Uint8Array(await file.arrayBuffer()));
  const names = Object.keys(files);

  if (names.some((n) => n.startsWith('_xmlsignatures/') || n === 'META-INF/documentsignatures.xml')) {
    return { skipped: 'Este documento tiene una firma digital: comprimirlo la invalidaría, así que no se toca.' };
  }

  const images = names.filter((n) => /\.(png|jpe?g)$/i.test(n) && files[n].length >= MIN_BYTES);
  let changed = 0;
  for (const [i, name] of images.entries()) {
    onProgress({ percent: (i / images.length) * 100, stage: `Imagen ${i + 1} de ${images.length}…` });
    const ext = /\.png$/i.test(name) ? 'png' : 'jpg';
    const blob = await shrink(files[name], ext, levelOf(level)).catch(() => null);
    if (blob && blob.size < files[name].length * 0.95) {
      files[name] = new Uint8Array(await blob.arrayBuffer());
      changed++;
    }
  }

  onProgress({ percent: null, stage: 'Empaquetando…' });
  // Los formatos OpenDocument y EPUB exigen que "mimetype" vaya primero y sin
  // comprimir. Lo que ya viene comprimido tampoco gana nada con otra pasada.
  const entries = names.filter((n) => !n.endsWith('/'));
  entries.sort((a, b) => (b === 'mimetype') - (a === 'mimetype'));
  const tree = Object.fromEntries(entries.map((n) => [n, [files[n], {
    level: n === 'mimetype' || /\.(png|jpe?g|gif|webp|mp4|mp3|m4a|zip)$/i.test(n) ? 0 : 9,
  }]]));
  const out = await promisify(zip, tree);
  const type = files.mimetype ? strFromU8(files.mimetype) : file.type || 'application/octet-stream';

  return {
    blob: new Blob([out], { type }),
    filename: withSuffix(file.name, '-comprimido'),
    note: changed
      ? `${changed} de ${images.length} ${images.length === 1 ? 'imagen optimizada' : 'imágenes optimizadas'} y el contenido reempaquetado. Texto, tablas y formato intactos.`
      : 'Reempaquetado sin pérdida: el contenido es idéntico.',
  };
}
