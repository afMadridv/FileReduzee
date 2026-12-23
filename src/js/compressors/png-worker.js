// Aparte del hilo principal: una captura 4K son 33 MB de píxeles y varios
// segundos de trabajo, con la página congelada si no.
import { zlibSync } from 'fflate';
import { filterRows, optimizePng } from './png.js';

self.onmessage = ({ data: { id, bytes, rows } }) => {
  let out = null;
  try {
    // rows: píxeles sueltos (los de una imagen de PDF) en vez de un PNG.
    out = rows
      ? zlibSync(filterRows(bytes, rows.rowBytes, rows.height, rows.bpp), { level: bytes.length > 4e6 ? 6 : 9 })
      : optimizePng(bytes);
  } catch {
    // PNG dañado: quien pidió decide qué hacer con null.
  }
  self.postMessage({ id, out }, out ? [out.buffer] : []);
};
