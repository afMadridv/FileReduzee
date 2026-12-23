// HTML (un documento ya parseado, fuera de la página) -> DOCX real.
//
// No se usa el truco de "altChunk" (meter HTML crudo dentro del .docx): Word
// lo abre, pero LibreOffice y Google Docs muestran una página en blanco. Acá
// se arma el documento con párrafos, listas, tablas e imágenes de verdad.

import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  HeightRule,
  HorizontalPositionRelativeFrom,
  ImageRun,
  LevelFormat,
  LineRuleType,
  Packer,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableBorders,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  TextWrappingType,
  VerticalAlign,
  VerticalPositionRelativeFrom,
  WidthType,
} from 'docx';

const TWIP = 20; // twips por punto

// --- Estilos en línea --------------------------------------------------------
// El HTML que sale de un PDF trae tamaño de letra, fuente, alineación, anchos
// de columna, rellenos y bordes como estilos en línea. Se leen sólo esas
// propiedades, con valores en pt o px; lo demás se ignora.

function css(el) {
  const out = {};
  (el.getAttribute?.('style') || '').split(';').forEach((decl) => {
    const i = decl.indexOf(':');
    if (i > 0) out[decl.slice(0, i).trim().toLowerCase()] = decl.slice(i + 1).trim();
  });
  return out;
}

function points(v) {
  const m = /^(-?\d+(?:\.\d+)?)(pt|px)?$/i.exec(String(v ?? '').trim());
  if (!m) return null;
  return m[2]?.toLowerCase() === 'px' ? Number(m[1]) * 0.75 : Number(m[1]);
}

function hex(v) {
  const m = /^#([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(String(v ?? '').trim());
  if (!m) return null;
  return (m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1]).toUpperCase();
}

function fontFamily(v) {
  const f = String(v ?? '').split(',')[0].trim().replace(/^['"]|['"]$/g, '');
  return /^[A-Za-z][\w ]{0,40}$/.test(f) ? f : null;
}

function fmtFromCss(s, fmt = {}) {
  const next = { ...fmt };
  const size = points(s['font-size']);
  if (size > 0) next.size = Math.max(2, Math.round(size * 2));
  const font = fontFamily(s['font-family']);
  if (font) next.font = font;
  const color = hex(s.color);
  if (color) next.color = color;
  if (/^(bold|[6-9]00)$/.test(s['font-weight'] || '')) next.bold = true;
  if (s['font-style'] === 'italic') next.italics = true;
  return next;
}

const ALIGN = { center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED };

function paragraphFromCss(s) {
  const opts = {};
  if (ALIGN[s['text-align']]) opts.alignment = ALIGN[s['text-align']];
  const left = points(s['margin-left']);
  const first = points(s['text-indent']);
  if (left > 0 || first > 0) {
    opts.indent = {
      ...(left > 0 ? { left: Math.round(left * TWIP) } : {}),
      ...(first > 0 ? { firstLine: Math.round(first * TWIP) } : {}),
    };
  }
  if (points(s.margin) === 0) opts.spacing = { before: 0, after: 0 };
  const top = points(s['margin-top']);
  const bottom = points(s['margin-bottom']);
  if (top != null || bottom != null) {
    opts.spacing = {
      ...(opts.spacing ?? {}),
      ...(top != null ? { before: Math.round(top * TWIP) } : {}),
      ...(bottom != null ? { after: Math.round(bottom * TWIP) } : {}),
    };
  }
  return opts;
}

// "0.7pt solid #000000" | "none" -> borde de celda de Word. Sin declarar, la
// celda hereda el de la tabla.
function cellBorders(s) {
  const out = {};
  for (const side of ['top', 'bottom', 'left', 'right']) {
    const v = s[`border-${side}`];
    if (v == null) continue;
    if (/^none\b/i.test(v)) {
      out[side] = { style: BorderStyle.NONE, size: 0, color: 'auto' };
      continue;
    }
    const [w, , color] = v.split(/\s+/);
    out[side] = {
      style: BorderStyle.SINGLE,
      size: Math.min(96, Math.max(2, Math.round((points(w) ?? 0.5) * 8))), // octavos de punto
      color: hex(color) ?? '000000',
    };
  }
  return Object.keys(out).length ? out : null;
}

const HEADINGS = {
  H1: HeadingLevel.HEADING_1,
  H2: HeadingLevel.HEADING_2,
  H3: HeadingLevel.HEADING_3,
  H4: HeadingLevel.HEADING_4,
  H5: HeadingLevel.HEADING_5,
  H6: HeadingLevel.HEADING_6,
};

const INLINE = new Set([
  'A', 'ABBR', 'B', 'BDI', 'BDO', 'BR', 'CITE', 'CODE', 'DATA', 'DFN', 'DEL', 'EM', 'FONT', 'I', 'IMG',
  'INS', 'KBD', 'LABEL', 'MARK', 'Q', 'S', 'SAMP', 'SMALL', 'SPAN', 'STRIKE', 'STRONG', 'SUB', 'SUP',
  'TIME', 'U', 'VAR',
]);

const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED', 'HEAD', 'META', 'LINK', 'svg']);

// Ancho y alto útiles de una página A4 con márgenes normales, en twips.
const DEFAULT_CONTENT_WIDTH = 9026;
const DEFAULT_CONTENT_HEIGHT = 13958;

function isInline(node) {
  return node.nodeType === Node.TEXT_NODE || (node.nodeType === Node.ELEMENT_NODE && INLINE.has(node.tagName));
}

function dataUrlToImage(src) {
  const m = /^data:image\/(png|jpe?g|gif|bmp);base64,(.+)$/i.exec(src || '');
  if (!m) return null;
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const kind = m[1].toLowerCase();
  return { data: bytes, type: kind === 'jpeg' ? 'jpg' : kind };
}

class Builder {
  constructor(contentWidth = DEFAULT_CONTENT_WIDTH, contentHeight = DEFAULT_CONTENT_HEIGHT) {
    this.listInstance = 0;
    this.contentWidth = contentWidth; // twips
    this.maxImageWidth = Math.floor(contentWidth / 15); // 15 twips = 1 px
    // Una imagen más alta que la hoja no entra en ninguna: Word la corta.
    this.maxImageHeight = Math.floor((contentHeight / 15) * 0.92);
    this.pageBreak = false;
  }

  // --- Contenido en línea -> TextRun / ExternalHyperlink / ImageRun ---------

  runs(node, fmt = {}, out = []) {
    if (node.nodeType === Node.TEXT_NODE) {
      let text = node.textContent;
      if (!fmt.pre) text = text.replace(/\s+/g, ' ');
      if (!text) return out;

      if (fmt.pre) {
        // El salto final de un bloque de código no es una línea vacía más.
        text.replace(/\n$/, '').split('\n').forEach((line, i) => {
          out.push(new TextRun({ text: line, break: i > 0 ? 1 : 0, font: 'Consolas', size: 20 }));
        });
        return out;
      }

      const run = new TextRun({
        text,
        bold: fmt.bold,
        italics: fmt.italics,
        underline: fmt.underline ? {} : undefined,
        strike: fmt.strike,
        superScript: fmt.sup,
        subScript: fmt.sub,
        highlight: fmt.mark ? 'yellow' : undefined,
        font: fmt.code ? 'Consolas' : fmt.font,
        size: fmt.size,
        color: fmt.color,
        style: fmt.link ? 'Hyperlink' : undefined,
      });
      out.push(fmt.link ? new ExternalHyperlink({ link: fmt.link, children: [run] }) : run);
      return out;
    }

    if (node.nodeType !== Node.ELEMENT_NODE || SKIP.has(node.tagName)) return out;

    const tag = node.tagName;
    if (tag === 'BR') {
      out.push(new TextRun({ text: '', break: 1 }));
      return out;
    }
    if (tag === 'IMG') {
      const img = this.image(node);
      if (img) out.push(img);
      return out;
    }

    const next = fmtFromCss(css(node), fmt);
    if (tag === 'B' || tag === 'STRONG') next.bold = true;
    if (tag === 'I' || tag === 'EM' || tag === 'CITE' || tag === 'DFN' || tag === 'VAR') next.italics = true;
    if (tag === 'U' || tag === 'INS') next.underline = true;
    if (tag === 'S' || tag === 'DEL' || tag === 'STRIKE') next.strike = true;
    if (tag === 'CODE' || tag === 'KBD' || tag === 'SAMP') next.code = true;
    if (tag === 'SUP') next.sup = true;
    if (tag === 'SUB') next.sub = true;
    if (tag === 'MARK') next.mark = true;
    if (tag === 'A') {
      const href = node.getAttribute('href') || '';
      // Sólo enlaces reales: nada de javascript: ni anclas internas rotas.
      if (/^(https?:|mailto:)/i.test(href)) next.link = href;
    }

    node.childNodes.forEach((c) => this.runs(c, next, out));
    return out;
  }

  image(el) {
    const img = dataUrlToImage(el.getAttribute('src'));
    if (!img) return null;
    let w = Number(el.getAttribute('width')) || Number(el.dataset.w) || 300;
    let h = Number(el.getAttribute('height')) || Number(el.dataset.h) || 200;
    const fit = Math.min(1, this.maxImageWidth / w, this.maxImageHeight / h);
    w = Math.max(1, Math.round(w * fit));
    h = Math.max(1, Math.round(h * fit));
    // Imagen flotante dentro de una celda (firma o sello que desborda en el
    // PDF): posición relativa a la celda, sin empujar el texto.
    const fx = points(el.dataset.floatX);
    const fy = points(el.dataset.floatY);
    const floating = fx != null && fy != null ? {
      floating: {
        horizontalPosition: { relative: HorizontalPositionRelativeFrom.COLUMN, offset: Math.round((fx - 2) * 12700) },
        verticalPosition: { relative: VerticalPositionRelativeFrom.PARAGRAPH, offset: Math.round(fy * 12700) },
        wrap: { type: TextWrappingType.NONE },
        allowOverlap: true,
        layoutInCell: true,
      },
    } : {};
    return new ImageRun({ data: img.data, type: img.type, transformation: { width: w, height: h }, ...floating });
  }

  // Un salto de página pendiente (página nueva del PDF) lo toma el primer
  // párrafo que venga.
  paragraph(runs, opts = {}) {
    const brk = this.pageBreak ? { pageBreakBefore: true } : {};
    this.pageBreak = false;
    return new Paragraph({ children: runs, ...opts, ...brk });
  }

  // --- Bloques ---------------------------------------------------------------

  blocks(node, ctx = {}) {
    const out = [];
    let inline = [];

    const flush = () => {
      if (inline.length === 0) return;
      const runs = [];
      inline.forEach((n) => this.runs(n, ctx.fmt ?? {}, runs));
      const hasContent = inline.some((n) => (n.textContent || '').trim() || n.nodeName === 'IMG' || n.querySelector?.('img'));
      if (hasContent) out.push(this.paragraph(runs, ctx.paragraph));
      inline = [];
    };

    node.childNodes.forEach((child) => {
      if (isInline(child)) {
        inline.push(child);
        return;
      }
      flush();
      if (child.nodeType === Node.ELEMENT_NODE && !SKIP.has(child.tagName)) {
        out.push(...this.block(child, ctx));
      }
    });
    flush();
    return out;
  }

  block(el, ctx) {
    const tag = el.tagName;

    if (HEADINGS[tag]) {
      const s = css(el);
      return [this.paragraph(this.runs(el, fmtFromCss(s)), { heading: HEADINGS[tag], ...paragraphFromCss(s) })];
    }

    if (tag === 'P') {
      const s = css(el);
      return [this.paragraph(this.runs(el, fmtFromCss(s, ctx.fmt ?? {})), { ...ctx.paragraph, ...paragraphFromCss(s) })];
    }

    if (el.hasAttribute('data-page-break')) {
      this.pageBreak = true;
      return [];
    }

    if (tag === 'UL' || tag === 'OL') return this.list(el, ctx, 0);

    if (tag === 'PRE') {
      return [this.paragraph(this.runs(el, { pre: true }), {
        shading: { fill: 'F2F2F2' },
        spacing: { before: 120, after: 120 },
      })];
    }

    if (tag === 'BLOCKQUOTE') {
      return this.blocks(el, {
        ...ctx,
        fmt: { ...(ctx.fmt ?? {}), italics: true },
        paragraph: { ...(ctx.paragraph ?? {}), indent: { left: 720 } },
      });
    }

    if (tag === 'HR') return [new Paragraph({ thematicBreak: true, children: [] })];

    if (tag === 'TABLE') {
      // Una tabla no puede llevar "salto antes": va un párrafo mínimo con él.
      const brk = this.pageBreak
        ? [this.paragraph([], { spacing: { before: 0, after: 0, line: 20, lineRule: LineRuleType.EXACT } })]
        : [];
      return [...brk, this.table(el)];
    }

    if (tag === 'FIGCAPTION') {
      return [this.paragraph(this.runs(el, { italics: true }), { alignment: AlignmentType.CENTER })];
    }

    // div, section, article, main, header, footer, figure, li suelto, etc.
    return this.blocks(el, ctx);
  }

  list(el, ctx, level) {
    const ordered = el.tagName === 'OL';
    const instance = ordered ? ++this.listInstance : 0;
    const out = [];

    for (const li of el.children) {
      if (li.tagName !== 'LI') continue;

      const nested = [];
      const own = [];
      li.childNodes.forEach((c) => {
        if (c.nodeType === Node.ELEMENT_NODE && (c.tagName === 'UL' || c.tagName === 'OL')) nested.push(c);
        else own.push(c);
      });

      const runs = [];
      own.forEach((c) => {
        // Un <p> dentro de <li> (Markdown "suelto") aporta su texto al ítem.
        if (c.nodeType === Node.ELEMENT_NODE && c.tagName === 'P') {
          if (runs.length) runs.push(new TextRun({ text: '', break: 1 }));
          this.runs(c, ctx.fmt ?? {}, runs);
        } else {
          this.runs(c, ctx.fmt ?? {}, runs);
        }
      });

      out.push(this.paragraph(runs, ordered
        ? { numbering: { reference: 'ordenada', level: Math.min(level, 8), instance } }
        : { bullet: { level: Math.min(level, 8) } }));

      nested.forEach((n) => out.push(...this.list(n, ctx, level + 1)));
    }
    return out;
  }

  table(el) {
    const rows = [...el.querySelectorAll(':scope > tr, :scope > thead > tr, :scope > tbody > tr, :scope > tfoot > tr')];

    // Con <colgroup> de anchos fijos (tablas sacadas de un PDF) la tabla se
    // arma a medida: columnas, alto de filas, bordes y relleno de cada celda.
    // Si no entra en la página se achica entera, en proporción.
    let cols = [...el.querySelectorAll(':scope > colgroup > col')].map((c) => points(css(c).width));
    const fixed = cols.length > 0 && cols.every((w) => w > 0);
    if (fixed) {
      cols = cols.map((w) => Math.max(1, Math.round(w * TWIP)));
      const total = cols.reduce((s, w) => s + w, 0);
      if (total > this.contentWidth) cols = cols.map((w) => Math.max(1, Math.floor((w * this.contentWidth) / total)));
    }

    // Columna en la que arranca cada celda, contando las que bajan desde
    // filas anteriores (rowspan): hace falta para el ancho de cada celda.
    const taken = [];
    const tableRows = rows.map((tr, r) => {
      taken[r] ??= new Set();
      let col = 0;
      const cells = [...tr.children].filter((c) => c.tagName === 'TD' || c.tagName === 'TH');
      const height = points(css(tr).height);
      return new TableRow({
        // docx escribe <w:tblHeader/> si la propiedad existe, aunque valga
        // false: sólo se pasa cuando la fila de verdad es encabezado.
        ...(tr.parentElement?.tagName === 'THEAD' ? { tableHeader: true } : {}),
        ...(fixed && height > 0 ? { height: { value: Math.round(height * TWIP), rule: HeightRule.ATLEAST } } : {}),
        children: cells.map((cell) => {
          const columnSpan = Number(cell.getAttribute('colspan')) || 1;
          const rowSpan = Number(cell.getAttribute('rowspan')) || 1;
          while (taken[r].has(col)) col++;
          for (let rr = r; rr < r + rowSpan; rr++) {
            taken[rr] ??= new Set();
            for (let cc = col; cc < col + columnSpan; cc++) taken[rr].add(cc);
          }
          const width = fixed ? cols.slice(col, col + columnSpan).reduce((s, w) => s + w, 0) : 0;
          col += columnSpan;

          const s = css(cell);
          const content = this.blocks(cell, cell.tagName === 'TH' ? { fmt: { bold: true } } : {});
          const fill = hex(s['background-color'] ?? s.background);
          const borders = cellBorders(s);
          return new TableCell({
            columnSpan,
            rowSpan,
            // Una celda de Word sin párrafo es un archivo corrupto.
            children: content.length ? content : [new Paragraph({ children: [], spacing: { before: 0, after: 0 } })],
            ...(width ? { width: { size: width, type: WidthType.DXA } } : {}),
            ...(fill ? { shading: { fill, type: ShadingType.CLEAR, color: 'auto' } } : {}),
            ...(borders ? { borders } : {}),
            ...(s['vertical-align'] === 'middle' ? { verticalAlign: VerticalAlign.CENTER } : {}),
            ...(s['vertical-align'] === 'bottom' ? { verticalAlign: VerticalAlign.BOTTOM } : {}),
            ...(fixed ? { margins: { top: 0, bottom: 0, left: 40, right: 40 } } : {}),
          });
        }),
      });
    });

    const body = tableRows.length ? tableRows : [new TableRow({ children: [new TableCell({ children: [new Paragraph('')] })] })];
    if (!fixed) return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: body });
    return new Table({
      rows: body,
      columnWidths: cols,
      layout: TableLayoutType.FIXED,
      width: { size: cols.reduce((s, w) => s + w, 0), type: WidthType.DXA },
      // Una tabla sacada de un PDF trae sus bordes celda por celda; donde no
      // hay, no se inventan.
      ...(el.hasAttribute('data-pdf') ? { borders: TableBorders.NONE } : {}),
    });
  }
}

// En HTML los espacios y saltos del código fuente no se ven; en Word, un
// espacio al principio de un párrafo queda como sangría fantasma. Se colapsan
// y se recortan en los bordes de cada bloque, salvo dentro de <pre>.
function tidyWhitespace(root) {
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts = [];
  while (walker.nextNode()) texts.push(walker.currentNode);
  for (const t of texts) {
    if (!t.parentElement?.closest('pre')) t.textContent = t.textContent.replace(/\s+/g, ' ');
  }

  const edgeText = (el, last) => {
    const w = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let found = null;
    while (w.nextNode()) {
      if (w.currentNode.parentElement?.closest('pre')) continue;
      if (!last) return w.currentNode;
      found = w.currentNode;
    }
    return found;
  };

  root.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li,td,th,figcaption,blockquote').forEach((b) => {
    const first = edgeText(b, false);
    if (first) first.textContent = first.textContent.replace(/^\s+/, '');
    const last = edgeText(b, true);
    if (last) last.textContent = last.textContent.replace(/\s+$/, '');
  });
}

// Tamaño de página, márgenes y letra base, si el documento los trae (un PDF
// sí: <body data-page-width data-page-height data-margins data-font-…>).
function pageSetup(body) {
  const d = body.dataset;
  const width = Number(d.pageWidth);
  const height = Number(d.pageHeight);
  const margins = (d.margins || '').split(',').map(Number);
  const font = fontFamily(d.fontFamily) ?? 'Calibri';
  const size = Number(d.fontSize) > 0 ? Math.max(2, Math.round(Number(d.fontSize) * 2)) : 22;
  if (!(width > 0 && height > 0 && margins.length === 4 && margins.every((m) => m >= 0))) {
    return { font, size, page: null, contentWidth: DEFAULT_CONTENT_WIDTH, contentHeight: DEFAULT_CONTENT_HEIGHT };
  }
  const [top, right, bottom, left] = margins.map((m) => Math.round(m * TWIP));
  // docx da vuelta ancho y alto cuando la orientación es apaisada.
  const landscape = width > height;
  return {
    font,
    size,
    page: {
      size: {
        width: Math.round(Math.min(width, height) * TWIP),
        height: Math.round(Math.max(width, height) * TWIP),
        orientation: landscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
      },
      margin: { top, right, bottom, left },
    },
    contentWidth: Math.round(width * TWIP) - left - right,
    contentHeight: Math.round(height * TWIP) - top - bottom,
  };
}

export async function htmlDocToDocx(doc, title = '') {
  tidyWhitespace(doc.body);
  const setup = pageSetup(doc.body);
  const builder = new Builder(setup.contentWidth, setup.contentHeight);
  const children = builder.blocks(doc.body);
  // Word siempre pone un párrafo después de una tabla final. Con el tamaño
  // normal, en una página llena se va solo a una hoja nueva en blanco.
  if (children[children.length - 1] instanceof Table) {
    children.push(new Paragraph({
      children: [],
      spacing: { before: 0, after: 0, line: 20, lineRule: LineRuleType.EXACT },
      run: { size: 2 },
    }));
  }

  // Un documento sacado de un PDF trae el tamaño de cada título; el estilo de
  // título de Word sólo aporta la estructura (navegación, índice), sin su
  // azul ni su fuente, que el original no tenía.
  const plainHeadings = setup.page
    ? Object.keys(HEADINGS).map((tag, i) => ({
      id: `Heading${i + 1}`,
      name: `Heading ${i + 1}`,
      basedOn: 'Normal',
      next: 'Normal',
      quickFormat: true,
      run: { bold: true, color: '000000' },
      paragraph: { spacing: { before: 120, after: 60 }, keepNext: true },
    }))
    : [];

  const document = new Document({
    title,
    creator: 'FileReduzee',
    styles: {
      default: {
        document: { run: { font: setup.font, size: setup.size } },
      },
      paragraphStyles: plainHeadings,
    },
    numbering: {
      config: [{
        reference: 'ordenada',
        levels: Array.from({ length: 9 }, (_, i) => ({
          level: i,
          format: [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN][i % 3],
          text: `%${i + 1}.`,
          alignment: AlignmentType.START,
          style: { paragraph: { indent: { left: 720 * (i + 1), hanging: 360 } } },
        })),
      }],
    },
    sections: [{
      ...(setup.page ? { properties: { page: setup.page } } : {}),
      children: children.length ? children : [new Paragraph('')],
    }],
  });

  return Packer.toBlob(document);
}
