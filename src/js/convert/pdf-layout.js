// PDF -> HTML con estructura: tablas, imágenes y texto con su formato.
//
// Un PDF no guarda "esto es una tabla" ni "esto es un párrafo": guarda letras
// sueltas, rayas y rectángulos en coordenadas. Acá se deduce la estructura de
// esa geometría:
//
// - Tablas: las rayas que se tocan forman una grilla; donde falta la raya
//   entre dos celdas, están combinadas. Cada letra va a la celda que la
//   contiene. Se conservan anchos de columna, alto de filas, relleno y bordes.
// - Imágenes: se sacan tal cual vienen dentro del PDF (no una captura), y van
//   en su lugar, dentro de la celda si están en una tabla.
// - Dibujos vectoriales (logos, gráficos): se recortan del render de la página.
// - Texto: líneas y párrafos con fuente, tamaño, negrita, cursiva, enlaces y
//   alineación.
//
// Lo que no se puede deducir con certeza no se inventa: una tabla dibujada sin
// rayas sale como texto, no como una grilla adivinada.

import { escapeHtml } from './text.js';

const PX = 96 / 72; // puntos -> píxeles CSS
const SNAP = 3; // tolerancia de alineación entre rayas, en puntos

// --- Geometría ---------------------------------------------------------------

// Matrices afines [a b c d e f] con la misma convención que pdf.js.
const mul = (m1, m2) => [
  m1[0] * m2[0] + m1[2] * m2[1],
  m1[1] * m2[0] + m1[3] * m2[1],
  m1[0] * m2[2] + m1[2] * m2[3],
  m1[1] * m2[2] + m1[3] * m2[3],
  m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
  m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
];
const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

function bbox(points) {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const [x, y] of points) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1 };
}

const area = (b) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);

function overlap(a, b) {
  return area({ x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) });
}

const contains = (b, x, y, pad = 0) => x >= b.x0 - pad && x <= b.x1 + pad && y >= b.y0 - pad && y <= b.y1 + pad;

const pt = (n) => String(Math.round(n * 10) / 10);

// --- Colores y fuentes ---------------------------------------------------------

function hexColor(c) {
  if (typeof c === 'string') return c.toLowerCase();
  if (c && c.length >= 3) return `#${[0, 1, 2].map((i) => Math.round(c[i]).toString(16).padStart(2, '0')).join('')}`;
  return null;
}

function lightness(hex) {
  const n = parseInt(hex.slice(1, 7), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

const isWhite = (c) => !c || lightness(c) > 0.97;

// Fuentes de PDF que Word no trae, por su equivalente métrico más cercano.
const FAMILY_ALIASES = {
  Helvetica: 'Arial',
  Times: 'Times New Roman',
  TimesRoman: 'Times New Roman',
  Courier: 'Courier New',
  Carlito: 'Calibri',
  Caladea: 'Cambria',
  Arimo: 'Arial',
  Tinos: 'Times New Roman',
  Cousine: 'Courier New',
};
const FAMILY_PATTERNS = [
  [/^Nimbus ?Rom/i, 'Times New Roman'],
  [/^Nimbus ?San/i, 'Arial'],
  [/^Nimbus ?Mon/i, 'Courier New'],
  [/^Liberation ?Serif/i, 'Times New Roman'],
  [/^Liberation ?Sans/i, 'Arial'],
  [/^Liberation ?Mono/i, 'Courier New'],
  [/^(CMR|CMU|LMRoman|Latin ?Modern)/i, 'Times New Roman'],
];

// "BCDFEE+TimesNewRomanPS-BoldMT" -> { family: "Times New Roman", bold: true }.
// El nombre real sólo está en el objeto de la fuente que pdf.js carga junto con
// la lista de operadores; el texto trae un alias interno ("g_d0_f2").
function fontInfo(page, name, cache) {
  if (cache.has(name)) return cache.get(name);
  let raw = '';
  try {
    raw = page.commonObjs.get(name)?.name ?? '';
  } catch {
    // Fuente todavía no disponible: se usa el estilo genérico.
  }
  raw = raw.replace(/^[A-Z]{6}\+/, '');
  // "Medi" es la negrita de las fuentes Nimbus (las de LaTeX); "Medium" en
  // general es un peso intermedio y se deja normal.
  const bold = /bold|black|heavy|semibold|demi|medi$/i.test(raw);
  const italic = /italic|oblique/i.test(raw);
  let family = raw.split(/[-,]/)[0].replace(/(PSMT|PS|MT)$/, '');
  family = FAMILY_ALIASES[family] ?? family.replace(/([a-z])([A-Z])/g, '$1 $2');
  family = FAMILY_PATTERNS.find(([re]) => re.test(family))?.[1] ?? family;
  if (!/^[A-Za-z][A-Za-z0-9 ]{1,40}$/.test(family) || /^(F\d+|T\d+|C\d+|CIDFont|Font|Symbol|Zapf|Wingdings)/i.test(family)) {
    family = null;
  }
  const info = { bold, italic, family };
  cache.set(name, info);
  return info;
}

// --- Lectura de una página ------------------------------------------------------

// Recorre la lista de operadores siguiendo la matriz de transformación y el
// color vigentes, y junta en coordenadas de página (origen arriba a la
// izquierda, en puntos): rayas, rectángulos rellenos, otras formas e imágenes.
function collectGraphics(OPS, opList, vt) {
  const FILL = new Set([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const STROKE = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);

  const lines = [];
  const boxes = [];
  const shapes = [];
  const images = [];

  let st = { ctm: [1, 0, 0, 1, 0, 0], fill: '#000000', stroke: '#000000', lw: 1, fa: 1, sa: 1 };
  const stack = [];

  const addLine = (dir, pos, a, b, w, color) => {
    if (b - a > 1) lines.push({ dir, pos, a, b, w, color });
  };

  const path = (op, data) => {
    const fill = FILL.has(op) && st.fa > 0 ? st.fill : null;
    const stroke = STROKE.has(op) && st.sa > 0 ? st.stroke : null;
    if (!fill && !stroke) return; // recortes y trazados invisibles
    if (!data || typeof data.length !== 'number') return;

    const m = mul(vt, st.ctm);
    const lw = Math.max(0.1, st.lw * Math.hypot(m[0], m[1]));
    const subs = [];
    let cur = null;
    for (let k = 0; k < data.length;) {
      switch (data[k]) {
        case 0:
          cur = { pts: [apply(m, data[k + 1], data[k + 2])], curved: false, closed: false };
          subs.push(cur);
          k += 3;
          break;
        case 1:
          cur?.pts.push(apply(m, data[k + 1], data[k + 2]));
          k += 3;
          break;
        case 2:
          if (cur) {
            cur.curved = true;
            cur.pts.push(apply(m, data[k + 1], data[k + 2]), apply(m, data[k + 3], data[k + 4]), apply(m, data[k + 5], data[k + 6]));
          }
          k += 7;
          break;
        case 3:
          if (cur) {
            cur.curved = true;
            cur.pts.push(apply(m, data[k + 1], data[k + 2]), apply(m, data[k + 3], data[k + 4]));
          }
          k += 5;
          break;
        case 4:
          if (cur) cur.closed = true;
          k += 1;
          break;
        default:
          return; // codificación desconocida: mejor no adivinar
      }
    }

    for (const sub of subs) {
      const { pts } = sub;
      if (pts.length < 2) continue;
      const b = bbox(pts);
      const w = b.x1 - b.x0;
      const h = b.y1 - b.y0;
      const straight = !sub.curved && pts.every((p, i) => i === 0
        || Math.abs(p[0] - pts[i - 1][0]) < 0.5 || Math.abs(p[1] - pts[i - 1][1]) < 0.5);

      if (!straight) {
        shapes.push({ ...b, color: fill || stroke, curved: sub.curved });
        continue;
      }

      if (fill && pts.length >= 3) {
        if (Math.min(w, h) <= 2.5 && Math.max(w, h) > 1) {
          // Rectángulo finito: así exportan los bordes Excel y Word.
          if (!isWhite(fill)) {
            if (w >= h) addLine('h', (b.y0 + b.y1) / 2, b.x0, b.x1, Math.max(h, 0.25), fill);
            else addLine('v', (b.x0 + b.x1) / 2, b.y0, b.y1, Math.max(w, 0.25), fill);
          }
        } else if (w > 2.5 && h > 2.5) {
          boxes.push({ ...b, color: fill });
        }
      }

      if (stroke && !isWhite(stroke)) {
        const edges = pts.map((p, i) => [p, pts[i + 1] ?? (sub.closed ? pts[0] : null)]).filter(([, q]) => q);
        for (const [p, q] of edges) {
          if (Math.abs(p[1] - q[1]) < 0.5) addLine('h', (p[1] + q[1]) / 2, Math.min(p[0], q[0]), Math.max(p[0], q[0]), lw, stroke);
          else if (Math.abs(p[0] - q[0]) < 0.5) addLine('v', (p[0] + q[0]) / 2, Math.min(p[1], q[1]), Math.max(p[1], q[1]), lw, stroke);
        }
      }
    }
  };

  const image = (src) => {
    const m = mul(vt, st.ctm);
    const b = bbox([apply(m, 0, 0), apply(m, 1, 0), apply(m, 0, 1), apply(m, 1, 1)]);
    if (b.x1 - b.x0 < 3 || b.y1 - b.y0 < 3) return;
    // Sin rotar ni espejar: se puede usar el mapa de bits tal cual viene.
    const upright = Math.abs(m[1]) < 1e-3 && Math.abs(m[2]) < 1e-3 && m[0] > 0 && m[3] < 0;
    images.push({ ...b, ...src, upright });
  };

  // Lo que se dibuja dentro de un grupo de máscara suave no se ve: es la
  // máscara (un degradado, un marco difuso) que se aplica a otra cosa.
  const groups = [];
  let masked = 0;

  const { fnArray, argsArray } = opList;
  for (let i = 0; i < fnArray.length; i++) {
    const args = argsArray[i];
    const fn = fnArray[i];
    if (fn === OPS.beginGroup) {
      const isMask = Boolean(args?.[0]?.smask);
      groups.push(isMask);
      if (isMask) masked++;
      continue;
    }
    if (fn === OPS.endGroup) {
      if (groups.pop()) masked--;
      continue;
    }
    if (masked > 0 && (fn === OPS.constructPath || fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject
      || fn === OPS.paintImageMaskXObject || fn === OPS.paintSolidColorImageMask)) {
      continue;
    }
    switch (fn) {
      case OPS.save:
        stack.push(st);
        st = { ...st };
        break;
      case OPS.restore:
        st = stack.pop() ?? st;
        break;
      case OPS.transform:
        st.ctm = mul(st.ctm, args);
        break;
      case OPS.paintFormXObjectBegin:
        stack.push(st);
        st = { ...st };
        if (args?.[0]) st.ctm = mul(st.ctm, args[0]);
        break;
      case OPS.paintFormXObjectEnd:
        st = stack.pop() ?? st;
        break;
      case OPS.setFillRGBColor:
        st.fill = hexColor(args[0]);
        break;
      case OPS.setFillTransparent:
        st.fill = null;
        break;
      case OPS.setStrokeRGBColor:
        st.stroke = hexColor(args[0]);
        break;
      case OPS.setStrokeTransparent:
        st.stroke = null;
        break;
      case OPS.setLineWidth:
        st.lw = args[0];
        break;
      case OPS.setGState:
        for (const [key, value] of args[0] ?? []) {
          if (key === 'LW') st.lw = value;
          if (key === 'ca') st.fa = value;
          if (key === 'CA') st.sa = value;
        }
        break;
      case OPS.constructPath:
        path(args[0], args[1]?.[0]);
        break;
      case OPS.paintImageXObject:
        image({ id: args[0] });
        break;
      case OPS.paintInlineImageXObject:
        image({ data: args[0] });
        break;
      case OPS.paintImageMaskXObject:
      case OPS.paintSolidColorImageMask:
        image({ mask: true });
        break;
      default:
        break;
    }
  }

  return { lines, boxes, shapes, images };
}

function textItems(page, content, vt, fonts) {
  const out = [];
  for (const it of content.items) {
    if (!('str' in it) || !it.str) continue;
    const m = mul(vt, it.transform);
    const size = Math.hypot(m[2], m[3]);
    if (size < 1) continue;

    const len = Math.hypot(m[0], m[1]) || 1;
    const dx = m[0] / len;
    const dy = m[1] / len;
    const style = content.styles[it.fontName] ?? {};
    const asc = style.ascent > 0 ? style.ascent : 0.8;
    const desc = style.descent < 0 ? -style.descent : 0.2;
    const [x, y] = [m[4], m[5]];
    const end = [x + dx * it.width, y + dy * it.width];
    // "Arriba" del texto, perpendicular a la dirección de escritura.
    const up = [dy, -dx];
    const b = bbox([
      [x + up[0] * size * asc, y + up[1] * size * asc],
      [end[0] + up[0] * size * asc, end[1] + up[1] * size * asc],
      [x - up[0] * size * desc, y - up[1] * size * desc],
      [end[0] - up[0] * size * desc, end[1] - up[1] * size * desc],
    ]);

    out.push({
      str: it.str,
      x0: b.x0,
      x1: Math.max(b.x1, b.x0 + 0.5),
      top: b.y0,
      bottom: b.y1,
      base: Math.abs(dy) < 0.2 ? y : b.y1,
      size,
      font: fontInfo(page, it.fontName, fonts),
    });
  }
  return out;
}

// Campos de formulario rellenados y enlaces: viven en anotaciones, no en el
// contenido de la página, y getTextContent no los ve.
function annotationItems(annotations, vt) {
  const items = [];
  const links = [];
  const rect = (r) => bbox([apply(vt, r[0], r[1]), apply(vt, r[2], r[3])]);

  for (const a of annotations) {
    if (a.subtype === 'Link' && typeof a.url === 'string' && /^(https?:|mailto:)/i.test(a.url)) {
      links.push({ ...rect(a.rect), url: a.url });
      continue;
    }
    if (a.subtype !== 'Widget' || a.hidden) continue;

    let value = null;
    if (a.fieldType === 'Tx' && typeof a.fieldValue === 'string' && a.fieldValue.trim()) value = a.fieldValue;
    else if (a.fieldType === 'Btn' && a.checkBox) value = a.fieldValue && a.fieldValue !== 'Off' ? '☒' : '☐';
    else if (a.fieldType === 'Ch' && a.fieldValue?.length) value = [].concat(a.fieldValue).join(', ');
    if (!value) continue;

    const r = rect(a.rect);
    const size = a.defaultAppearanceData?.fontSize || Math.min(10, Math.max(6, (r.y1 - r.y0) * 0.65));
    value.split(/\r\n?|\n/).forEach((line, k) => {
      if (!line.trim()) return;
      const top = r.y0 + 1 + k * size * 1.2;
      items.push({
        str: line,
        x0: r.x0 + 2,
        x1: Math.min(r.x1, r.x0 + 2 + line.length * size * 0.5),
        top,
        bottom: top + size * 1.1,
        base: top + size * 0.9,
        size,
        font: { bold: false, italic: false, family: null },
      });
    });
  }
  return { items, links };
}

// --- Tablas a partir de las rayas -----------------------------------------------

// Une rayas colineales que se tocan: Excel dibuja un borde por celda, y una
// línea de tabla son decenas de segmentos cortos.
function mergeSegments(lines) {
  const out = { h: [], v: [] };
  for (const dir of ['h', 'v']) {
    const L = lines.filter((l) => l.dir === dir).sort((a, b) => a.pos - b.pos);
    for (let i = 0; i < L.length;) {
      let j = i + 1;
      while (j < L.length && L[j].pos - L[j - 1].pos <= 1.5) j++;
      const group = L.slice(i, j).sort((a, b) => a.a - b.a);
      const pos = group.reduce((s, l) => s + l.pos, 0) / group.length;
      let cur = null;
      for (const g of group) {
        if (cur && g.a <= cur.b + 2.5) {
          cur.b = Math.max(cur.b, g.b);
        } else {
          cur = { dir, pos, a: g.a, b: g.b, w: g.w, color: g.color };
          out[dir].push(cur);
        }
      }
      i = j;
    }
  }
  return out;
}

function clusterValues(values) {
  const v = [...values].sort((a, b) => a - b);
  const out = [];
  let group = [];
  for (const x of v) {
    if (group.length && x - group[group.length - 1] > SNAP) {
      out.push(group.reduce((s, n) => s + n, 0) / group.length);
      group = [];
    }
    group.push(x);
  }
  if (group.length) out.push(group.reduce((s, n) => s + n, 0) / group.length);
  return out;
}

// Qué fracción de [a, b] cubren las rayas que pasan por pos, y cuál es.
function coverage(segs, pos, a, b) {
  const parts = segs
    .filter((s) => Math.abs(s.pos - pos) <= SNAP && s.b > a && s.a < b)
    .sort((p, q) => p.a - q.a);
  let covered = 0;
  let end = a;
  for (const s of parts) {
    const from = Math.max(s.a, end);
    const to = Math.min(s.b, b);
    if (to > from) {
      covered += to - from;
      end = to;
    }
  }
  return { ratio: b > a ? covered / (b - a) : 0, seg: parts[0] ?? null };
}

function components(h, v) {
  const all = [...h, ...v];
  const parent = all.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  h.forEach((hs, i) => v.forEach((vs, j) => {
    if (vs.pos >= hs.a - SNAP && vs.pos <= hs.b + SNAP && hs.pos >= vs.a - SNAP && hs.pos <= vs.b + SNAP) {
      parent[find(i)] = find(h.length + j);
    }
  }));
  const groups = new Map();
  all.forEach((s, i) => {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, { h: [], v: [] });
    groups.get(r)[s.dir].push(s);
  });
  return [...groups.values()];
}

function buildTable(comp, boxes, shapes) {
  if (comp.h.length < 2 || comp.v.length < 2) return null;
  const xs = clusterValues(comp.v.map((s) => s.pos));
  const ys = clusterValues(comp.h.map((s) => s.pos));
  const R = ys.length - 1;
  const C = xs.length - 1;
  if (R < 1 || C < 1 || R * C < 2 || R > 500 || C > 60) return null;

  const box = { x0: xs[0], y0: ys[0], x1: xs[C], y1: ys[R] };
  if (box.x1 - box.x0 < 30 || box.y1 - box.y0 < 10) return null;

  // Un gráfico también tiene rayas (ejes, líneas guía), pero sus barras y
  // trazos las cruzan. El relleno de una celda nunca tiene una raya dibujada
  // pasándole por el medio.
  const crosses = (b) => xs.slice(1, -1).some((x) => b.x0 < x - SNAP && b.x1 > x + SNAP
      && coverage(comp.v, x, Math.max(b.y0, box.y0), Math.min(b.y1, box.y1)).ratio > 0.5)
    || ys.slice(1, -1).some((y) => b.y0 < y - SNAP && b.y1 > y + SNAP
      && coverage(comp.h, y, Math.max(b.x0, box.x0), Math.min(b.x1, box.x1)).ratio > 0.5);
  const marks = [...boxes.filter((b) => !isWhite(b.color)), ...shapes]
    .filter((b) => contains(box, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2) && crosses(b));
  if (marks.length >= 3) return null;

  const vEdge = (r, c) => coverage(comp.v, xs[c], ys[r], ys[r + 1]);
  const hEdge = (r, c) => coverage(comp.h, ys[r], xs[c], xs[c + 1]);

  // Celdas elementales que no tienen raya entre sí están combinadas.
  const id = (r, c) => r * C + c;
  const parent = Array.from({ length: R * C }, (_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      if (c < C - 1 && vEdge(r, c + 1).ratio < 0.6) parent[find(id(r, c))] = find(id(r, c + 1));
      if (r < R - 1 && hEdge(r + 1, c).ratio < 0.6) parent[find(id(r, c))] = find(id(r + 1, c));
    }
  }

  const groups = new Map();
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      const k = find(id(r, c));
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push([r, c]);
    }
  }

  const regions = [];
  const owner = Array.from({ length: R }, () => new Array(C).fill(-1));
  const addRegion = (r0, r1, c0, c1) => {
    const idx = regions.length;
    regions.push({ r0, r1, c0, c1, x0: xs[c0], x1: xs[c1 + 1], y0: ys[r0], y1: ys[r1 + 1], items: [], images: [] });
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) owner[r][c] = idx;
  };

  for (const cells of groups.values()) {
    const r0 = Math.min(...cells.map(([r]) => r));
    const r1 = Math.max(...cells.map(([r]) => r));
    const c0 = Math.min(...cells.map(([, c]) => c));
    const c1 = Math.max(...cells.map(([, c]) => c));
    if (cells.length === (r1 - r0 + 1) * (c1 - c0 + 1)) {
      addRegion(r0, r1, c0, c1);
      continue;
    }
    // Forma de L u otra que una tabla no puede representar: se combina sólo
    // dentro de cada fila.
    for (let r = r0; r <= r1; r++) {
      const cols = cells.filter(([rr]) => rr === r).map(([, c]) => c).sort((a, b) => a - b);
      let start = null;
      cols.forEach((c, i) => {
        if (start === null) start = c;
        if (cols[i + 1] !== c + 1) {
          addRegion(r, r, start, c);
          start = null;
        }
      });
    }
  }
  if (regions.length < 2) return null;

  // Bordes, relleno y alineación vertical de cada región.
  for (const g of regions) {
    const side = (cov) => (cov.ratio >= 0.6 ? { w: cov.seg?.w ?? 0.5, color: cov.seg?.color ?? '#000000' } : null);
    g.borders = {
      top: side(coverage(comp.h, ys[g.r0], g.x0, g.x1)),
      bottom: side(coverage(comp.h, ys[g.r1 + 1], g.x0, g.x1)),
      left: side(coverage(comp.v, xs[g.c0], g.y0, g.y1)),
      right: side(coverage(comp.v, xs[g.c1 + 1], g.y0, g.y1)),
    };
    // El último relleno que cubre la celda es el que se ve.
    const cellArea = area(g);
    const fill = boxes.filter((b) => overlap(b, g) >= cellArea * 0.7).pop();
    g.fill = fill && !isWhite(fill.color) ? fill.color : null;
  }

  // Grosor típico de las rayas: Word lo suma al alto de cada fila.
  const widths = comp.h.map((s) => s.w).sort((a, b) => a - b);
  const lineW = Math.min(2, widths[Math.floor(widths.length / 2)] ?? 0);

  return { xs, ys, regions, owner, box, lineW };
}

function findTables(lines, boxes, shapes, W, H) {
  const { h, v } = mergeSegments(lines);

  // Grupos de rayas que no se tocan pero se superponen (cuadros sueltos
  // dentro del marco de un formulario) son una sola grilla.
  const comps = components(h, v);
  const extent = comps.map((c) => bbox([
    ...c.h.flatMap((s) => [[s.a, s.pos], [s.b, s.pos]]),
    ...c.v.flatMap((s) => [[s.pos, s.a], [s.pos, s.b]]),
  ]));
  const parent = comps.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < comps.length; i++) {
    for (let j = i + 1; j < comps.length; j++) {
      if (overlap(extent[i], extent[j]) > 0) parent[find(i)] = find(j);
    }
  }
  const merged = new Map();
  comps.forEach((c, i) => {
    const k = find(i);
    if (!merged.has(k)) merged.set(k, { h: [], v: [] });
    merged.get(k).h.push(...c.h);
    merged.get(k).v.push(...c.v);
  });

  const tables = [];
  for (const comp of merged.values()) {
    const t = buildTable(comp, boxes, shapes);
    // Un marco alrededor de toda la página no es una tabla.
    if (t && !(area(t.box) > W * H * 0.8 && t.regions.length < 3)) tables.push(t);
  }
  return tables;
}

function cellAt(t, x, y) {
  if (!contains(t.box, x, y, 1)) return null;
  const col = Math.min(t.xs.length - 2, Math.max(0, t.xs.findIndex((v, i) => x >= v && x < (t.xs[i + 1] ?? Infinity))));
  const row = Math.min(t.ys.length - 2, Math.max(0, t.ys.findIndex((v, i) => y >= v && y < (t.ys[i + 1] ?? Infinity))));
  const idx = t.owner[row]?.[col];
  return idx >= 0 ? t.regions[idx] : null;
}

// --- Imágenes -------------------------------------------------------------------

function imageObject(page, id) {
  const objs = id.startsWith('g_') ? page.commonObjs : page.objs;
  return new Promise((resolve) => {
    // Ya debería estar: la lista de operadores espera a sus imágenes. Si no
    // llega, se recorta del render.
    const timer = setTimeout(() => resolve(null), 2000);
    try {
      objs.get(id, (value) => {
        clearTimeout(timer);
        resolve(value);
      });
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

// Mapa de bits de pdf.js -> canvas. Formatos: ImageBitmap, o bytes RGBA,
// RGB o 1 bit por píxel (bit en 1 = blanco).
function objectToCanvas(img) {
  if (!img?.width || !img?.height) return null;
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d');
  if (img.bitmap) {
    ctx.drawImage(img.bitmap, 0, 0);
    return c;
  }
  if (!img.data) return null;
  const out = ctx.createImageData(img.width, img.height);
  const d = out.data;
  const src = img.data;
  if (img.kind === 3) {
    d.set(src.subarray(0, d.length));
  } else if (img.kind === 2) {
    for (let i = 0, j = 0; j < d.length; i += 3, j += 4) {
      d[j] = src[i];
      d[j + 1] = src[i + 1];
      d[j + 2] = src[i + 2];
      d[j + 3] = 255;
    }
  } else if (img.kind === 1) {
    const rowBytes = (img.width + 7) >> 3;
    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < img.width; x++) {
        const v = (src[y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0;
        const j = (y * img.width + x) * 4;
        d[j] = d[j + 1] = d[j + 2] = v;
        d[j + 3] = 255;
      }
    }
  } else {
    return null;
  }
  ctx.putImageData(out, 0, 0);
  return c;
}

// PNG si hay transparencia o es un gráfico chico (bordes nítidos); JPEG para
// fotos. Una imagen mucho más grande de lo que se muestra se achica al doble
// del tamaño en pantalla: nítida, sin inflar el documento.
function encode(canvas, displayW) {
  const maxW = Math.max(320, Math.round(displayW * PX * 2));
  let c = canvas;
  if (canvas.width > maxW * 1.25) {
    c = document.createElement('canvas');
    c.width = maxW;
    c.height = Math.max(1, Math.round(canvas.height * (maxW / canvas.width)));
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, c.width, c.height);
  }
  const pixels = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let alpha = false;
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] < 250) {
      alpha = true;
      break;
    }
  }
  return !alpha && c.width * c.height > 160000 ? c.toDataURL('image/jpeg', 0.88) : c.toDataURL('image/png');
}

async function renderPage(page, scale) {
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  // intent 'print': con el normal pdf.js dibuja al ritmo de
  // requestAnimationFrame y se congela si la pestaña queda de fondo.
  await page.render({ canvas, viewport, background: 'white', intent: 'print' }).promise;
  return canvas;
}

function crop(canvas, scale, b) {
  const x = Math.max(0, Math.floor(b.x0 * scale));
  const y = Math.max(0, Math.floor(b.y0 * scale));
  const w = Math.min(canvas.width - x, Math.ceil((b.x1 - b.x0) * scale));
  const h = Math.min(canvas.height - y, Math.ceil((b.y1 - b.y0) * scale));
  if (w < 2 || h < 2) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d').drawImage(canvas, x, y, w, h, 0, 0, w, h);
  return c;
}

// Rayas oscuras y finas en el render de la página. Hace falta además de las
// vectoriales porque Excel, al exportar, dibuja muchos bordes "por debajo":
// pinta un rectángulo negro y encima el relleno de la celda, un poco más
// chico. Lo que queda a la vista es una raya que no existe como trazo.
// Texto, imágenes y curvas se borran antes de buscar: un "____" de formulario
// no es un borde.
function pixelLines(canvas, scale, erase) {
  const w = canvas.width;
  const h = canvas.height;
  const px = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const dark = new Uint8Array(w * h);
  for (let i = 0, p = 0; p < dark.length; i += 4, p++) {
    dark[p] = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2] < 150 ? 1 : 0;
  }
  for (const b of erase) {
    const x0 = Math.max(0, Math.floor(b.x0 * scale));
    const x1 = Math.min(w, Math.ceil(b.x1 * scale));
    const y0 = Math.max(0, Math.floor(b.y0 * scale));
    const y1 = Math.min(h, Math.ceil(b.y1 * scale));
    for (let y = y0; y < y1; y++) dark.fill(0, y * w + x0, y * w + Math.max(x0, x1));
  }

  const out = [];
  const minLen = Math.round(8 * scale);
  const maxThick = Math.max(2, Math.round(3 * scale));

  // Recorre filas (o columnas): tramos oscuros largos que se apilan en pocas
  // filas seguidas son una raya; si se apilan en muchas, es un relleno.
  const scan = (U, V, on, dir) => {
    let active = [];
    const finish = (s) => {
      const t = s.v1 - s.v0 + 1;
      if (t <= maxThick) out.push({ dir, pos: (s.v0 + s.v1 + 1) / 2 / scale, a: s.a / scale, b: s.b / scale, w: t / scale, color: '#000000' });
    };
    for (let v = 0; v <= V; v++) {
      const runs = [];
      if (v < V) {
        let start = -1;
        for (let u = 0; u <= U; u++) {
          const d = u < U && on(u, v);
          if (d && start < 0) start = u;
          else if (!d && start >= 0) {
            if (u - start >= minLen) runs.push([start, u]);
            start = -1;
          }
        }
      }
      const next = [];
      for (const [a, b] of runs) {
        const seg = active.find((s) => !s.taken && Math.min(b, s.b) - Math.max(a, s.a) > (b - a) * 0.5);
        if (seg) {
          seg.taken = true;
          seg.a = Math.min(seg.a, a);
          seg.b = Math.max(seg.b, b);
          seg.v1 = v;
          next.push(seg);
        } else {
          next.push({ a, b, v0: v, v1: v });
        }
      }
      active.filter((s) => !s.taken).forEach(finish);
      next.forEach((s) => { s.taken = false; });
      active = next;
    }
  };
  scan(w, h, (x, y) => dark[y * w + x], 'h');
  scan(h, w, (y, x) => dark[y * w + x], 'v');
  return out;
}

// Formas vectoriales cercanas forman un dibujo (logo, ícono, gráfico).
function clusterShapes(prims) {
  const parent = prims.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const near = (a, b) => a.x0 <= b.x1 + 3 && b.x0 <= a.x1 + 3 && a.y0 <= b.y1 + 3 && b.y0 <= a.y1 + 3;
  for (let i = 0; i < prims.length; i++) {
    for (let j = i + 1; j < prims.length; j++) {
      if (near(prims[i], prims[j])) parent[find(i)] = find(j);
    }
  }
  const groups = new Map();
  prims.forEach((p, i) => {
    const k = find(i);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(p);
  });
  return [...groups.values()].map((g) => ({ ...bbox(g.flatMap((p) => [[p.x0, p.y0], [p.x1, p.y1]])), count: g.length }));
}

// --- Página completa ----------------------------------------------------------------

export async function analyzePage(pdfjs, page) {
  const viewport = page.getViewport({ scale: 1 });
  const vt = viewport.transform;
  const W = viewport.width;
  const H = viewport.height;

  // La lista de operadores primero: carga las fuentes que fontInfo consulta.
  const opList = await page.getOperatorList();
  const [content, annotations] = await Promise.all([
    page.getTextContent(),
    page.getAnnotations().catch(() => []),
  ]);

  const g = collectGraphics(pdfjs.OPS, opList, vt);
  const fonts = new Map();
  const annot = annotationItems(annotations, vt);
  const items = [...textItems(page, content, vt, fonts), ...annot.items];

  for (const it of items) {
    const cx = (it.x0 + it.x1) / 2;
    const cy = (it.top + it.bottom) / 2;
    it.link = annot.links.find((l) => contains(l, cx, cy, 1))?.url ?? null;
  }

  const chars = items.reduce((n, it) => n + it.str.trim().length, 0);

  // Imagen que tapa casi toda una página con texto: fondo decorativo o el
  // escaneo detrás de una capa de OCR. Repetirla no aporta.
  const pageArea = W * H;
  const pictures = g.images.filter((im) => !(chars > 40 && area(im) > pageArea * 0.85));

  // Mapas de bits tal cual vienen en el PDF. Antes de cualquier render: al
  // terminar uno con intent 'print', pdf.js libera las imágenes de la página.
  // Si no se pueden sacar (rotadas, máscaras), se recortan del render.
  const needsRender = [];
  const visuals = [];
  const cache = new Map();
  for (const im of pictures) {
    let url = null;
    const displayW = im.x1 - im.x0;
    if (im.upright && !im.mask) {
      const key = `${im.id}|${Math.round(displayW)}`;
      if (im.id && cache.has(key)) {
        url = cache.get(key);
      } else {
        const obj = im.id ? await imageObject(page, im.id) : im.data;
        const bitmap = objectToCanvas(obj);
        if (bitmap) {
          url = encode(bitmap, displayW);
          if (im.id) cache.set(key, url);
        }
      }
    }
    const v = { x0: im.x0, y0: im.y0, x1: im.x1, y1: im.y1, top: im.y0, url };
    if (!url) needsRender.push(v);
    visuals.push(v);
  }

  // Un solo render por página, y sólo si hace falta: para rayas pintadas
  // por debajo (hay rellenos oscuros) o para recortar dibujos e imágenes.
  const scale = Math.min(2.5, 4096 / Math.max(W, H));
  let canvas = null;
  const rendered = async () => (canvas ??= await renderPage(page, scale));

  if (g.boxes.some((b) => lightness(b.color) < 0.6)) {
    const erase = [
      ...items.map((i) => ({ x0: i.x0, y0: i.top, x1: i.x1, y1: i.bottom })),
      ...g.images,
      ...g.shapes.filter((s) => s.curved),
    ];
    g.lines.push(...pixelLines(await rendered(), scale, erase));
  }

  const tables = findTables(g.lines, g.boxes, g.shapes, W, H);
  const inTable = (b) => tables.some((t) => contains(t.box, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2));

  // Dibujos vectoriales fuera de las tablas.
  const prims = [
    ...g.shapes,
    ...g.boxes.filter((b) => !isWhite(b.color) && area(b) < pageArea * 0.5),
  ].filter((p) => !inTable(p));
  const drawings = [];
  for (const cl of clusterShapes(prims)) {
    if (cl.x1 - cl.x0 < 8 || cl.y1 - cl.y0 < 8 || area(cl) > pageArea * 0.9) continue;
    if (pictures.some((im) => overlap(im, cl) > Math.min(area(im), area(cl)) * 0.3)) continue;
    const inside = items.filter((it) => contains(cl, (it.x0 + it.x1) / 2, (it.top + it.bottom) / 2));
    if (inside.length === 0) {
      drawings.push({ ...cl, consumes: [] });
    } else if (cl.count >= 12) {
      // Gráfico con rótulos: se recorta entero, rótulos incluidos.
      drawings.push({ ...cl, consumes: inside });
    }
  }
  for (const d of drawings) {
    const v = { x0: d.x0 - 1, y0: d.y0 - 1, x1: d.x1 + 1, y1: d.y1 + 1, top: d.y0, url: null };
    needsRender.push(v);
    visuals.push(v);
  }

  if (needsRender.length) {
    const page2x = await rendered();
    for (const v of needsRender) {
      const c = crop(page2x, scale, v);
      if (c) v.url = encode(c, v.x1 - v.x0);
    }
  }
  if (canvas) canvas.width = canvas.height = 0;

  const consumed = new Set(drawings.flatMap((d) => d.consumes));
  const flow = [];
  for (const it of items) {
    if (consumed.has(it)) continue;
    const cx = (it.x0 + it.x1) / 2;
    const cy = (it.top + it.bottom) / 2;
    const cell = tables.map((t) => cellAt(t, cx, cy)).find(Boolean);
    if (cell) cell.items.push(it);
    else flow.push(it);
  }

  const elements = [];
  for (const v of visuals) {
    if (!v.url) continue;
    const cell = tables.map((t) => cellAt(t, (v.x0 + v.x1) / 2, (v.y0 + v.y1) / 2)).find(Boolean);
    if (cell) cell.images.push(v);
    else elements.push({ kind: 'image', ...v });
  }
  tables.forEach((t) => elements.push({ kind: 'table', table: t, top: t.box.y0, ...t.box }));

  return { W, H, flow, elements, chars, images: visuals.filter((v) => v.url).length, tables: tables.length };
}

// --- Texto: líneas y párrafos ------------------------------------------------------

const BULLET = /^[•●▪◦■□►▸➢➤✓✔]\s*|^[-–—*]\s+/;
const NUMBERED = /^(\d{1,3}([.)]|(\.\d{1,3})+\.?)|[a-zA-Z][.)])\s+/;

function sameFormat(a, b) {
  return a.bold === b.bold && a.italic === b.italic && a.size === b.size && a.family === b.family
    && a.link === b.link && a.script === b.script;
}

function finishLine(raw) {
  const items = raw.sort((a, b) => a.x0 - b.x0);
  const solid = items.filter((i) => i.str.trim());
  if (!solid.length) return null;

  // Tamaño y renglón del texto principal; lo más chico y corrido hacia
  // arriba o abajo es superíndice o subíndice (notas, citas, fórmulas).
  const size = Math.max(...solid.map((i) => i.size));
  const main = solid.filter((i) => i.size >= size * 0.85);
  const base = main.reduce((s, i) => s + i.base, 0) / main.length;
  const script = (it) => {
    if (it.size >= size * 0.85) return null;
    if (it.base < base - size * 0.15) return 'sup';
    if (it.base > base + size * 0.08) return 'sub';
    return null;
  };

  const runs = [];
  let text = '';
  let prev = null;
  for (const it of items) {
    // Negrita simulada imprimiendo dos veces lo mismo, corrido una fracción.
    if (prev && it.str === prev.str && Math.abs(it.x0 - prev.x0) < it.size * 0.3) continue;
    const fmt = {
      bold: it.font.bold,
      italic: it.font.italic,
      size: Math.round(it.size * 2) / 2,
      family: it.font.family,
      link: it.link ?? null,
      script: script(it),
    };
    let s = it.str;
    if (prev && !fmt.script && it.x0 - prev.x1 > it.size * 0.18 && !/\s$/.test(text) && !/^\s/.test(s)) s = ` ${s}`;
    text += s;
    const last = runs[runs.length - 1];
    if (last && (sameFormat(last, fmt) || !s.trim())) last.text += s;
    else runs.push({ ...fmt, text: s });
    prev = prev && prev.x1 > it.x1 ? prev : it;
  }

  runs[0].text = runs[0].text.replace(/^\s+/, '');
  runs[runs.length - 1].text = runs[runs.length - 1].text.replace(/\s+$/, '');
  return {
    runs: runs.filter((r) => r.text),
    text: text.trim(),
    x0: Math.min(...solid.map((i) => i.x0)),
    x1: Math.max(...solid.map((i) => i.x1)),
    top: Math.min(...solid.map((i) => i.top)),
    bottom: Math.max(...solid.map((i) => i.bottom)),
    base,
    size,
    bold: main.every((i) => i.font.bold),
  };
}

// En orden de lectura del PDF (flujo) o por posición (celdas, donde el orden
// interno suele ser arbitrario). Un superíndice no está en el mismo renglón
// exacto, pero sí dentro de la franja de la línea.
function buildLines(items, positional) {
  const src = positional ? [...items].sort((a, b) => a.base - b.base || a.x0 - b.x0) : items;
  const lines = [];
  let cur = null;
  for (const it of src) {
    const tol = Math.max(1.5, Math.min(it.size, cur?.size ?? it.size) * 0.45);
    // Tamaños distintos (uno es índice del otro, antes o después) y las
    // franjas verticales casi superpuestas: mismo renglón.
    const small = cur && Math.min(it.size, cur.size) < Math.max(it.size, cur.size) * 0.85
      && Math.min(it.bottom, cur.bottom) - Math.max(it.top, cur.top) >= Math.min(it.bottom - it.top, cur.bottom - cur.top) * 0.6;
    if (cur && (Math.abs(it.base - cur.base) <= tol || small)) {
      cur.items.push(it);
      if (it.size > cur.size) Object.assign(cur, { size: it.size, base: it.base });
      cur.top = Math.min(cur.top, it.top);
      cur.bottom = Math.max(cur.bottom, it.bottom);
    } else {
      cur = { base: it.base, size: it.size, top: it.top, bottom: it.bottom, items: [it] };
      lines.push(cur);
    }
  }
  return lines.map((l) => finishLine(l.items)).filter(Boolean);
}

function continues(para, line, box) {
  const prev = para.lines[para.lines.length - 1];
  const size = Math.max(prev.size, line.size);
  const gap = line.base - prev.base;
  if (gap <= 0 || gap > size * 1.6) return false;
  if (Math.abs(prev.size - line.size) > 0.6 || prev.bold !== line.bold) return false;
  if (prev.col !== line.col) return false;
  if (BULLET.test(line.text) || NUMBERED.test(line.text)) return false;
  if (/_{3,}\s*$/.test(prev.text)) return false; // renglón de formulario
  // La línea anterior llegaba al borde derecho de su columna: el texto
  // siguió abajo.
  const width = box.x1 - box.x0;
  if (prev.x1 < box.x1 - Math.max(size * 3, width * 0.12)) return false;
  return line.x0 <= para.lines[0].x0 + size * 2.5;
}

// Líneas e imágenes/tablas intercaladas por altura (y por columna, si la
// página tiene dos). Un párrafo nunca cruza por encima de una tabla o imagen.
// boxOf(línea) da la caja de su columna.
function compose(lines, elements, boxOf) {
  const els = [...elements].sort((a, b) => a.top - b.top || a.x0 - b.x0);
  const out = [];
  let para = null;
  const close = () => {
    if (para) out.push(para);
    para = null;
  };
  const sameColumn = (el, line) => el.col == null || line.col == null || el.col === -1 || line.col === -1 || el.col === line.col;
  for (const line of lines) {
    for (let k = 0; k < els.length;) {
      if (els[k].top <= line.top + 1 && sameColumn(els[k], line)) {
        close();
        out.push(...els.splice(k, 1));
      } else {
        k++;
      }
    }
    if (para && continues(para, line, boxOf(line))) {
      para.lines.push(line);
    } else {
      close();
      para = { kind: 'para', lines: [line] };
    }
  }
  close();
  out.push(...els);
  return out;
}

function alignment(lines, box) {
  const tol = Math.max(2.5, (box.x1 - box.x0) * 0.03);
  const left = lines.map((l) => l.x0 - box.x0);
  const right = lines.map((l) => box.x1 - l.x1);
  if (left[0] > tol && lines.every((_, i) => Math.abs(left[i] - right[i]) <= tol)) return 'center';
  if (lines.every((_, i) => right[i] <= tol && left[i] > tol * 3)) return 'right';
  if (lines.length >= 3 && lines.slice(0, -1).every((_, i) => right[i] <= tol)) return 'justify';
  return 'left';
}

function joinRuns(lines) {
  const runs = [];
  lines.forEach((line, i) => {
    line.runs.forEach((r, k) => {
      const run = { ...r };
      if (i > 0 && k === 0) {
        const last = runs[runs.length - 1];
        // Palabra cortada con guion al final de la línea: se vuelve a unir.
        if (last && /[a-záéíóúñü]-$/i.test(last.text) && /^[a-záéíóúñü]/.test(run.text)) last.text = last.text.slice(0, -1);
        else run.text = ` ${run.text}`;
      }
      const last = runs[runs.length - 1];
      if (last && sameFormat(last, run)) last.text += run.text;
      else runs.push(run);
    });
  });
  return runs;
}

function runsHtml(runs, base) {
  return runs.map((r) => {
    let h = escapeHtml(r.text);
    const style = [];
    if (Math.abs(r.size - base.size) >= 0.5) style.push(`font-size:${pt(r.size)}pt`);
    if (r.family && r.family !== base.family) style.push(`font-family:'${r.family}'`);
    if (style.length) h = `<span style="${style.join(';')}">${h}</span>`;
    if (r.italic) h = `<i>${h}</i>`;
    if (r.bold && !base.bold) h = `<b>${h}</b>`;
    if (r.script) h = `<${r.script}>${h}</${r.script}>`;
    if (r.link) h = `<a href="${escapeHtml(r.link)}">${h}</a>`;
    return h;
  }).join('');
}

function dominant(runs, key) {
  const weight = new Map();
  runs.forEach((r) => weight.set(r[key], (weight.get(r[key]) ?? 0) + r.text.length));
  return [...weight.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

// Una fila de imágenes (una sola, o varias lado a lado como en un collage)
// en un párrafo. Si juntas no entran en el ancho, se achican todas por igual.
function imageRowHtml(row, box) {
  const total = row.reduce((s, v) => s + (v.x1 - v.x0), 0) + (row.length - 1) * 4;
  const k = Math.min(1, (box.x1 - box.x0) / total);
  const imgs = row.map((v) => {
    const w = Math.max(1, Math.round((v.x1 - v.x0) * PX * k));
    const h = Math.max(1, Math.round((v.y1 - v.y0) * PX * k));
    return `<img src="${v.url}" width="${w}" height="${h}" alt="">`;
  });
  const x0 = Math.min(...row.map((v) => v.x0));
  const x1 = Math.max(...row.map((v) => v.x1));
  const center = Math.abs((x0 + x1) / 2 - (box.x0 + box.x1) / 2) < (box.x1 - box.x0) * 0.08;
  return `<p style="margin:0${center ? ';text-align:center' : ''}">${imgs.join(' ')}</p>`;
}

// Bloques compuestos -> HTML. doc lleva el tamaño y la fuente del cuerpo del
// documento: sólo se escribe lo que se aparta de eso. boxOf da la caja (la
// columna) contra la que se mide alineación y sangría.
function blocksHtml(blocks, boxOf, doc, inCell) {
  const html = [];
  let list = null;
  const closeList = () => {
    if (list) html.push(`<ul>${list.join('')}</ul>`);
    list = null;
  };

  let row = [];
  const closeRow = () => {
    if (row.length) html.push(imageRowHtml(row.sort((a, b) => a.x0 - b.x0), boxOf(row[0])));
    row = [];
  };

  for (const [i, b] of blocks.entries()) {
    const box = boxOf(b.kind === 'para' ? b.lines[0] : b);
    if (b.kind === 'image') {
      closeList();
      // Lado a lado con las anteriores si comparten la mayor parte de su alto
      // y no se pisan a lo ancho.
      const beside = row.every((v) => Math.min(v.y1, b.y1) - Math.max(v.y0, b.y0) > Math.min(v.y1 - v.y0, b.y1 - b.y0) * 0.5
        && (b.x0 >= v.x1 - 2 || b.x1 <= v.x0 + 2));
      if (!beside) closeRow();
      row.push(b);
      continue;
    }
    closeRow();
    if (b.kind === 'table') {
      closeList();
      html.push(tableHtml(b.table, doc));
      continue;
    }

    const runs = joinRuns(b.lines);
    const size = dominant(runs, 'size') ?? doc.size;
    const family = dominant(runs, 'family') ?? null;
    const bold = runs.every((r) => r.bold);
    const text = runs.map((r) => r.text).join('');
    const ratio = size / doc.size;
    let tag = 'p';
    if (!inCell && text.length < 160 && ratio >= 1.45) tag = 'h1';
    else if (!inCell && text.length < 160 && ratio >= 1.15) tag = 'h2';

    const bullet = BULLET.exec(text);
    if (bullet) runs[0].text = runs[0].text.replace(BULLET, '');

    const style = [];
    if (Math.abs(size - doc.size) >= 0.5 || tag !== 'p') style.push(`font-size:${pt(size)}pt`);
    if (family && family !== doc.family) style.push(`font-family:'${family}'`);
    const align = alignment(b.lines, box);
    if (align !== 'left') style.push(`text-align:${align}`);
    if (inCell) {
      style.push('margin:0');
    } else {
      if (align === 'left' && !bullet) {
        const indent = Math.min(...b.lines.map((l) => l.x0)) - box.x0;
        if (indent > 12) style.push(`margin-left:${pt(indent)}pt`);
      }
      if (align !== 'center' && align !== 'right' && !bullet) {
        const first = b.lines[0].x0 - Math.min(...b.lines.map((l) => l.x0));
        if (b.lines.length > 1 && first > 6) style.push(`text-indent:${pt(first)}pt`);
      }
      // Espacio hasta el bloque siguiente de la misma columna, descontado el
      // interlineado normal: así se separaban los párrafos en el PDF.
      const next = blocks[i + 1];
      const nextTop = next?.kind === 'para' ? next.lines[0].top : next?.y0;
      const last = b.lines[b.lines.length - 1];
      if (next && nextTop > last.bottom && (next.kind !== 'para' || next.lines[0].col === last.col)) {
        const gap = nextTop - last.bottom - size * 0.25;
        style.push(`margin-bottom:${pt(Math.min(24, Math.max(0, gap)))}pt`);
      } else {
        style.push('margin-bottom:4pt');
      }
    }
    // Todo en negrita: un solo <b> por párrafo, no uno por tramo. En un
    // título lo pone el estilo de título.
    const inner = runsHtml(runs.filter((r) => r.text), { size, family, bold });
    const content = bold && tag === 'p' ? `<b>${inner}</b>` : inner;
    const attrs = style.length ? ` style="${style.join(';')}"` : '';

    if (bullet && tag === 'p') {
      list ??= [];
      list.push(`<li${attrs}>${content}</li>`);
      continue;
    }
    closeList();
    html.push(`<${tag}${attrs}>${content}</${tag}>`);
  }
  closeRow();
  closeList();
  return html.join('\n');
}

function borderCss(side, b) {
  return b ? `border-${side}:${pt(Math.min(3, Math.max(0.25, b.w)))}pt solid ${b.color}` : `border-${side}:none`;
}

function tableHtml(t, doc) {
  const cols = t.xs.slice(1).map((x, i) => x - t.xs[i]);
  const rows = t.ys.slice(1).map((y, i) => y - t.ys[i]);
  const out = [`<table data-pdf style="width:${pt(t.box.x1 - t.box.x0)}pt"><colgroup>`];
  cols.forEach((w) => out.push(`<col style="width:${pt(w)}pt">`));
  out.push('</colgroup><tbody>');

  rows.forEach((h, r) => {
    out.push(`<tr style="height:${pt(Math.max(1, h - t.lineW))}pt">`);
    for (let c = 0; c < cols.length; c++) {
      const g = t.regions[t.owner[r][c]];
      if (!g || g.r0 !== r || g.c0 !== c) continue;
      const box = { x0: g.x0 + 1.5, x1: g.x1 - 1.5, y0: g.y0, y1: g.y1 };
      const lines = buildLines(g.items, true);
      // Una firma o un sello suele desbordar su celda, dibujado encima de
      // las rayas. En línea agrandaría la fila; va flotando, en su lugar.
      const fits = (v) => v.y0 >= g.y0 - 1 && v.y1 <= g.y1 + 1;
      const images = g.images.filter(fits).map((v) => ({ kind: 'image', ...v }));
      const floating = g.images.filter((v) => !fits(v)).map((v) => {
        const w = Math.max(1, Math.round((v.x1 - v.x0) * PX));
        const hgt = Math.max(1, Math.round((v.y1 - v.y0) * PX));
        return `<img src="${v.url}" width="${w}" height="${hgt}" alt="" data-float-x="${pt(v.x0 - g.x0)}" data-float-y="${pt(v.y0 - g.y0)}">`;
      });
      // Anclada al primer párrafo de la celda: uno aparte sumaría una línea.
      let body = blocksHtml(compose(lines, images, () => box), () => box, doc, true);
      if (floating.length) {
        body = body.startsWith('<p') ? body.replace(/^<p([^>]*)>/, `<p$1>${floating.join('')}`) : `<p style="margin:0">${floating.join('')}</p>${body}`;
      }

      const style = ['top', 'bottom', 'left', 'right'].map((s) => borderCss(s, g.borders[s]));
      if (g.fill) style.push(`background-color:${g.fill}`);
      const tops = [...lines.map((l) => l.top), ...images.map((v) => v.y0)];
      const bottoms = [...lines.map((l) => l.bottom), ...images.map((v) => v.y1)];
      if (tops.length && !floating.length) {
        const above = Math.min(...tops) - g.y0;
        const below = g.y1 - Math.max(...bottoms);
        if (Math.abs(above - below) <= Math.max(2.5, (g.y1 - g.y0) * 0.12)) style.push('vertical-align:middle');
        else if (below < above) style.push('vertical-align:bottom');
      }
      const span = `${g.c1 > g.c0 ? ` colspan="${g.c1 - g.c0 + 1}"` : ''}${g.r1 > g.r0 ? ` rowspan="${g.r1 - g.r0 + 1}"` : ''}`;
      out.push(`<td${span} style="${style.join(';')}">${body}</td>`);
    }
    out.push('</tr>');
  });
  out.push('</tbody></table>');
  return out.join('');
}

// --- Documento ----------------------------------------------------------------------

// ¿Página a dos columnas? Muchas líneas angostas que empiezan a la izquierda
// y muchas que empiezan pasada la mitad, sin pisarse. Marca cada línea y
// elemento con su columna (0, 1, o -1 si cruza las dos) y devuelve la caja
// de cada una.
function columns(lines, elements, box) {
  const width = box.x1 - box.x0;
  const mid = box.x0 + width / 2;
  const narrow = lines.filter((l) => l.x1 - l.x0 < width * 0.62 && l.text.length > 15);
  const left = narrow.filter((l) => l.x1 <= mid + width * 0.04);
  const right = narrow.filter((l) => l.x0 >= mid - width * 0.04);
  if (narrow.length < 8 || left.length < narrow.length * 0.25 || right.length < narrow.length * 0.25) return null;

  const cols = [
    { x0: Math.min(...left.map((l) => l.x0)), x1: Math.max(...left.map((l) => l.x1)) },
    { x0: Math.min(...right.map((l) => l.x0)), x1: Math.max(...right.map((l) => l.x1)) },
  ];
  if (cols[1].x0 <= cols[0].x1) return null;
  const split = (cols[0].x1 + cols[1].x0) / 2;
  const colOf = (o) => (o.x1 <= split + 2 ? 0 : o.x0 >= split - 2 ? 1 : -1);
  lines.forEach((l) => { l.col = colOf(l); });
  elements.forEach((e) => { e.col = colOf(e); });
  return cols;
}

// pages: resultado de analyzePage por página. Devuelve el HTML del cuerpo y
// los datos de página que el escritor DOCX usa (tamaño, márgenes, letra).
export function layoutToHtml(pages) {
  const allRuns = [];
  pages.forEach((p) => {
    const items = [...p.flow, ...p.elements.filter((e) => e.kind === 'table').flatMap((e) => e.table.regions.flatMap((g) => g.items))];
    items.forEach((it) => allRuns.push({ size: Math.round(it.size * 2) / 2, family: it.font.family, text: it.str }));
  });
  const doc = {
    size: dominant(allRuns, 'size') ?? 11,
    family: dominant(allRuns, 'family') ?? null,
  };

  // Márgenes: lo que deja libre el contenido, en todas las páginas.
  const first = pages[0];
  let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity;
  pages.forEach((p) => {
    [...p.flow.map((i) => ({ x0: i.x0, x1: i.x1, y0: i.top, y1: i.bottom })), ...p.elements].forEach((b) => {
      x0 = Math.min(x0, b.x0);
      x1 = Math.max(x1, b.x1);
      y0 = Math.min(y0, b.y0 ?? b.top);
      y1 = Math.max(y1, b.y1 ?? b.bottom);
    });
  });
  const clampMargin = (m) => Math.min(72, Math.max(14, m - 4));
  const margins = Number.isFinite(x0)
    ? [clampMargin(y0), clampMargin(first.W - x1), clampMargin(first.H - y1), clampMargin(x0)]
    : [56, 56, 56, 56];
  const box = { x0: margins[3], x1: first.W - margins[1] };

  // Cada página del PDF empieza una hoja nueva, salvo que la anterior ya se
  // desborde: lo que en el PDF estaba lado a lado (columnas, tarjetas, texto
  // sobre una foto) en un documento va uno debajo del otro y ocupa más alto.
  // Forzar el salto ahí dejaría una hoja casi vacía en el medio.
  const usable = first.H - margins[0] - margins[2];
  let overflowed = false;
  const body = pages.map((p, i) => {
    const lines = buildLines(p.flow, false);
    const cols = columns(lines, p.elements, box);
    const boxOf = (o) => (cols && o.col >= 0 ? cols[o.col] : box);
    const blocks = compose(lines, p.elements, boxOf);
    const html = blocksHtml(blocks, boxOf, doc, false);
    const brk = i > 0 && !overflowed ? '<div data-page-break></div>\n' : '';
    const stacked = blocks.reduce((s, b) => s + 4 + (b.kind === 'para'
      ? b.lines[b.lines.length - 1].bottom - b.lines[0].top
      : b.y1 - b.y0), 0);
    overflowed = stacked > usable * 0.95;
    return `${brk}${html}`;
  }).join('\n');

  return {
    html: body,
    page: { width: first.W, height: first.H, margins },
    font: { size: doc.size, family: doc.family },
  };
}
