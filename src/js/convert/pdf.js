// Lectura de PDF con pdf.js: estructura (texto, tablas, imágenes) y render de
// páginas. Se carga bajo demanda; pdf.js y su worker suman ~1.5 MB.

import workerURL from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// Abre el PDF, corre fn y libera el worker siempre, incluso si fn lanza. En
// pdf.js 6 destroy() vive en la tarea de carga, no en el documento.
async function withPdf(file, fn) {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = workerURL;
  const data = new Uint8Array(await file.arrayBuffer());
  // isEvalSupported:false cierra la vía de ejecución de código desde fuentes
  // del PDF: el archivo viene de afuera y no es de fiar. maxImageSize: una
  // imagen interna de más de 100 megapíxeles no se decodifica (colgaría la
  // pestaña); se omite y el resto del PDF sigue.
  const task = pdfjs.getDocument({ data, isEvalSupported: false, maxImageSize: 100_000_000 });
  try {
    return await fn(await task.promise, pdfjs);
  } finally {
    await task.destroy();
  }
}

// Reconstruye el documento: HTML con tablas, imágenes y formato de texto, más
// el tamaño de página y los márgenes del original (ver pdf-layout.js).
export async function extractLayout(file, onProgress = () => {}) {
  return withPdf(file, async (pdf, pdfjs) => {
    const { analyzePage, layoutToHtml } = await import('./pdf-layout.js');
    const pages = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      onProgress({ percent: ((n - 1) / pdf.numPages) * 100, stage: `Analizando página ${n} de ${pdf.numPages}…` });
      const page = await pdf.getPage(n);
      pages.push(await analyzePage(pdfjs, page));
      page.cleanup();
    }

    const stats = {
      pages: pages.length,
      chars: pages.reduce((s, p) => s + p.chars, 0),
      images: pages.reduce((s, p) => s + p.images, 0),
      tables: pages.reduce((s, p) => s + p.tables, 0),
    };
    if (stats.chars === 0 && stats.images === 0) {
      throw new Error('el PDF no tiene texto ni imágenes que se puedan extraer.');
    }
    return { ...layoutToHtml(pages), stats };
  });
}

// Renderiza cada página a una imagen. Escala 2 ≈ 144 ppp: nítido en pantalla
// y legible impreso, sin generar archivos gigantes.
export async function renderPages(file, type, onProgress = () => {}) {
  return withPdf(file, (pdf) => renderAll(pdf, type, onProgress));
}

async function renderAll(pdf, type, onProgress) {
  const out = [];
  const MAX_SIDE = 4096;

  for (let n = 1; n <= pdf.numPages; n++) {
    onProgress({ percent: ((n - 1) / pdf.numPages) * 100, stage: `Dibujando página ${n} de ${pdf.numPages}…` });
    const page = await pdf.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(2, MAX_SIDE / Math.max(base.width, base.height));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);

    // Fondo blanco explícito: sin él un JPG sale con fondo negro donde la
    // página no pinta nada. intent 'print': con el intent normal pdf.js
    // dibuja a ritmo de requestAnimationFrame, que el navegador congela en
    // pestañas de fondo; cambiar de pestaña a mitad de un PDF largo lo dejaba
    // colgado.
    await page.render({ canvas, viewport, background: 'white', intent: 'print' }).promise;

    const blob = await new Promise((r) => canvas.toBlob(r, type, 0.92));
    out.push(new Uint8Array(await blob.arrayBuffer()));

    canvas.width = canvas.height = 0;
    page.cleanup();
  }

  return out;
}
