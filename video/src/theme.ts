import { continueRender, delayRender, staticFile } from 'remotion';

// Mismas fuentes y colores que la app (diseño "Nocturne", src/css/style.css
// de FileReduzee): el video tiene que verse como el producto. Las fuentes van
// en public/fonts (las mismas woff2 que sirve la app) y el render espera a
// que carguen: sin eso, los primeros cuadros saldrían con otra letra.
const FACES: [string, string, string][] = [
  ['Inter', '400', 'inter-latin-400-normal.woff2'],
  ['Inter', '500', 'inter-latin-500-normal.woff2'],
  ['Inter', '600', 'inter-latin-600-normal.woff2'],
  ['Inter', '700', 'inter-latin-700-normal.woff2'],
  ['JetBrains Mono', '400', 'jetbrains-mono-latin-400-normal.woff2'],
  ['JetBrains Mono', '500', 'jetbrains-mono-latin-500-normal.woff2'],
];

if (typeof document !== 'undefined') {
  const handle = delayRender('Cargando fuentes');
  Promise.all(
    FACES.map(([family, weight, file]) => {
      const face = new FontFace(family, `url(${staticFile(`fonts/${file}`)}) format('woff2')`, { weight });
      // FontFaceSet es un Set en el navegador, pero el lib de TS no tipa add().
      (document.fonts as unknown as Set<FontFace>).add(face);
      return face.load();
    }),
  ).then(() => continueRender(handle), () => continueRender(handle));
}

export const FONT = {
  display: "'Inter', system-ui, sans-serif",
  body: "'Inter', system-ui, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, monospace",
};

export const C = {
  bg: '#0e1018',
  bg2: '#161826',
  panel: '#1b1e2e',
  line: 'rgba(233, 233, 237, 0.10)',
  text: '#e9e9ed',
  muted: '#8d8fa3',
  accent: '#9184d9',
  accent200: '#e7e5fe',
  accent300: '#d2cefd',
  accent600: '#796cbf',
  ok: '#5fd3a0',
  warn: '#f2b84b',
  bad: '#ef6b73',
  // Paleta por familia de archivo (chips de formatos).
  doc: '#7aa2ff',
  img: '#f2b84b',
  sheet: '#5fd3a0',
  media: '#ef6b73',
};

export const FPS = 30;
