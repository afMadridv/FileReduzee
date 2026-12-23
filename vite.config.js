import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// Las mismas cabeceras de seguridad que Vercel pone en producción
// (vercel.json), también en `npm run preview`: la política se prueba antes de
// desplegar y no hay dos copias que mantener. upgrade-insecure-requests se
// saca sólo acá: en http://localhost mandaría todo a https y nada cargaría.
const vercel = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8'));
const securityHeaders = Object.fromEntries(
  vercel.headers
    .find((rule) => rule.source === '/(.*)')
    .headers.map(({ key, value }) => [key, key === 'Content-Security-Policy' ? value.replace(/;\s*upgrade-insecure-requests/, '') : value]),
);

export default defineConfig({
  preview: {
    headers: securityHeaders,
  },
  optimizeDeps: {
    // @ffmpeg/ffmpeg arranca su worker con
    //   new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
    // y el pre-bundling de esbuild reescribe ese import.meta.url, con lo que el
    // worker deja de resolverse en dev. Excluirlo lo deja como módulo suelto y
    // la URL se resuelve bien.
    exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util'],
    // Los conversores se cargan con import() recién al usarlos. Sin listarlos
    // acá, en dev Vite los descubre en ese momento y recarga la página a mitad
    // de una conversión. (En producción no pasa: todo sale empaquetado.)
    include: [
      'mammoth/mammoth.browser.min.js',
      'pdfjs-dist',
      'pdfmake/build/pdfmake',
      'pdfmake/build/vfs_fonts',
      'html-to-pdfmake',
      'docx',
      'dompurify',
      'marked',
      'turndown',
      'turndown-plugin-gfm',
      'xlsx',
      'fflate',
    ],
  },
});
