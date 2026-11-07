// Todo el texto y los números del video, en un solo lugar. Los números son
// mediciones reales hechas con la app (ver GUION.md, "De dónde sale cada cifra").

export const BRAND = {
  name: 'FILEREDUZEE',
  version: 'v0.6 · wasm',
  claim: 'Comprime y convierte. Sin subir nada.',
  url: 'filereduzee.vercel.app',
  author: 'Andres Madrid',
  authorUrl: 'andresmadrid.vercel.app',
};

// Grabaciones reales de la interfaz. Se ponen en public/grabaciones/ y se
// marca `listo: true`. Mientras falten, el video usa la interfaz recreada en
// código (components/mocks.tsx), así siempre se puede renderizar.
export const CLIPS = {
  comprimirH: { archivo: 'comprimir-escritorio.mp4', listo: false, desde: 0 },
  comprimirV: { archivo: 'comprimir-celular.mp4', listo: false, desde: 0 },
  convertirH: { archivo: 'convertir-escritorio.mp4', listo: false, desde: 0 },
  convertirV: { archivo: 'convertir-celular.mp4', listo: false, desde: 0 },
  wordH: { archivo: 'word-resultado.mp4', listo: false, desde: 0 },
} as const;

export type ClipId = keyof typeof CLIPS;

// Cola de la pestaña Comprimir.
export const COLA = [
  { nombre: 'presentacion.png', ext: 'png', antes: '4.8 MB', despues: '672 KB', delta: 86 },
  { nombre: 'formulario.pdf', ext: 'pdf', antes: '97 KB', despues: '94 KB', delta: 3 },
  { nombre: 'video-whatsapp.mp4', ext: 'mp4', antes: '48 MB', despues: '22 MB', delta: 54 },
];

// Conversiones que se ven pasar en la escena de formatos.
export const CONVERSIONES = [
  ['PDF', 'DOCX'], ['DOCX', 'PDF'], ['MD', 'PDF'], ['PNG', 'ICO'], ['CSV', 'XLSX'],
  ['MP4', 'MP3'], ['PPTX', 'DOCX'], ['SVG', 'PNG'], ['XLSX', 'JSON'], ['GIF', 'MP4'], ['WAV', 'OPUS'],
] as const;

export const FAMILIAS = [
  { nombre: 'Documentos', color: 'doc', formatos: ['DOCX', 'PDF', 'MD', 'HTML', 'TXT', 'PPTX'] },
  { nombre: 'Imágenes', color: 'img', formatos: ['PNG', 'JPG', 'WEBP', 'AVIF', 'BMP', 'ICO', 'SVG', 'GIF'] },
  { nombre: 'Hojas', color: 'sheet', formatos: ['XLSX', 'XLS', 'ODS', 'CSV', 'TSV', 'JSON'] },
  { nombre: 'Audio y vídeo', color: 'media', formatos: ['MP4', 'MOV', 'WEBM', 'MKV', 'MP3', 'WAV', 'M4A', 'OGG', 'FLAC'] },
] as const;

// Cosas que la app rechaza a propósito (utils/guard.js).
export const ESCUDOS = [
  { titulo: 'Extensión falsa', texto: 'dice ser .pdf pero por dentro es texto' },
  { titulo: 'Bomba ZIP', texto: 'declara 4 GB al descomprimirse' },
  { titulo: 'Bomba de píxeles', texto: '50 000 × 50 000 px: rechazada' },
  { titulo: 'HTML hostil', texto: 'scripts y javascript: eliminados' },
];
