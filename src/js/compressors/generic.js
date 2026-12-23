// Cualquier otro archivo: ZIP, sin pérdida. ZIP y no gzip porque Windows,
// macOS y los celulares lo abren con doble clic.
//
// Si el archivo ya viene comprimido el ahorro es nulo y main.js devuelve el
// original.

import { zip } from 'fflate';

export async function compressGeneric(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const out = await new Promise((resolve, reject) => {
    zip({ [file.name]: bytes }, { level: 9 }, (err, data) => (err ? reject(err) : resolve(data)));
  });
  return {
    blob: new Blob([out], { type: 'application/zip' }),
    filename: `${file.name}.zip`,
    note: 'Dentro de un ZIP, sin pérdida: al abrirlo sale el archivo original, idéntico.',
  };
}
