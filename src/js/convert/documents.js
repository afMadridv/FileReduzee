// Documentos: DOCX, PDF, Markdown, HTML, TXT y PPTX.
//
// Todo pasa por un documento HTML intermedio, parseado con DOMParser y nunca
// insertado en la página: un DOMParser no ejecuta scripts ni descarga
// imágenes, así que un HTML o un Markdown hostil no puede hacer nada acá.
// Cada formato sabe leerse a HTML y cada destino sabe escribirse desde HTML;
// con 6 lectores y 5 escritores se cubre la matriz completa.

import DOMPurify from 'dompurify';
import { escapeHtml, readText, textBlob } from './text.js';
import { MIME } from './registry.js';

// --- Lectores: archivo -> { doc, title, note } -------------------------------

// Todo HTML pasa por DOMPurify antes de usarse, venga de donde venga: lo que
// sale de acá termina dentro de un .html, .docx o .pdf que alguien va a
// abrir. Fuera scripts, eventos, enlaces javascript: (también los escritos
// con trucos de codificación), formularios, marcos y cualquier recurso que
// se cargue solo al abrir el resultado (un style con url() avisaría a un
// tercero que el archivo se abrió).
const PURIFY = {
  FORBID_TAGS: ['style', 'form', 'input', 'button', 'select', 'textarea', 'iframe', 'frame', 'object', 'embed',
    'link', 'meta', 'base', 'template', 'noscript', 'svg', 'math', 'video', 'audio', 'source', 'track'],
  FORBID_ATTR: ['srcset', 'action', 'formaction', 'background', 'poster', 'ping'],
  ALLOW_DATA_ATTR: true,
};

function parse(html, title = '') {
  const clean = DOMPurify.sanitize(html, PURIFY);
  const doc = new DOMParser().parseFromString(
    `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body>${clean}</body></html>`,
    'text/html',
  );
  doc.querySelectorAll('[style]').forEach((el) => {
    if (/url\s*\(|expression\s*\(|@import/i.test(el.getAttribute('style'))) el.removeAttribute('style');
  });
  return doc;
}

function baseName(name) {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(0, i) : name;
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

// WMF/EMF (gráficos pegados, objetos incrustados) -> data URL PNG, o null.
async function metafileDataUrl(bytes) {
  const { metafileToImage } = await import('./metafile.js');
  const image = await metafileToImage(bytes);
  return image ? blobToDataUrl(image) : null;
}

// "120pt", "1.5in", "3cm", "200px" -> píxeles.
function cssPixels(v) {
  const m = /^([\d.]+)\s*(pt|in|cm|mm|px)?$/i.exec(String(v ?? '').trim());
  if (!m) return 0;
  const k = { pt: 4 / 3, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, px: 1 }[(m[2] || 'px').toLowerCase()];
  return Math.round(Number(m[1]) * k);
}

// Tamaño con que Word muestra cada imagen. mammoth no lo expone, así que
// antes de pasarle el archivo se anota en el texto alternativo de cada
// imagen ("__frz:ANCHOxALTO__ texto original") y se lee de ahí al
// convertirla. Sin esto una foto de 4000 px sale a lo ancho de la hoja
// aunque en el Word fuera una miniatura.
const SIZE_TAG = /^__frz:(\d+)x(\d+)__ ?/;

async function tagImageSizes(buffer) {
  const { unzipSync, zipSync, strFromU8, strToU8 } = await import('fflate');
  let files;
  try {
    files = unzipSync(new Uint8Array(buffer));
  } catch {
    return buffer; // que mammoth dé el error de archivo dañado
  }
  const path = 'word/document.xml';
  if (!files[path]) return buffer;
  let xml = strFromU8(files[path]);

  // DrawingML: <wp:extent cx cy> en EMU (9525 por píxel).
  xml = xml.replace(/<wp:(inline|anchor)\b[\s\S]*?<\/wp:\1>/g, (block) => {
    const cx = Number(/<wp:extent\b[^>]*\bcx="(\d+)"/.exec(block)?.[1]);
    const cy = Number(/<wp:extent\b[^>]*\bcy="(\d+)"/.exec(block)?.[1]);
    if (!(cx > 0 && cy > 0)) return block;
    return block.replace(/<wp:docPr\b([^>]*?)(\/?)>/, (_tag, attrs, close) => {
      const descr = /\bdescr="([^"]*)"/.exec(attrs)?.[1] ?? '';
      const title = /\btitle="([^"]*)"/.exec(attrs)?.[1] ?? '';
      const rest = attrs.replace(/\s+descr="[^"]*"/, '');
      return `<wp:docPr${rest} descr="__frz:${Math.round(cx / 9525)}x${Math.round(cy / 9525)}__ ${descr.trim() ? descr : title}"${close}>`;
    });
  });

  // VML (imágenes viejas y objetos incrustados): style="width:..;height:..".
  xml = xml.replace(/<v:shape\b([^>]*)>([\s\S]*?)<\/v:shape>/g, (block, attrs) => {
    const style = /\bstyle="([^"]*)"/.exec(attrs)?.[1] ?? '';
    const w = cssPixels(/(?:^|;)\s*width:\s*([^;]+)/.exec(style)?.[1]);
    const h = cssPixels(/(?:^|;)\s*height:\s*([^;]+)/.exec(style)?.[1]);
    if (!(w > 0 && h > 0)) return block;
    return block.replace(/<v:imagedata\b([^>]*?)(\/?)>/, (_tag, a, close) => {
      const title = /\bo:title="([^"]*)"/.exec(a)?.[1] ?? '';
      return `<v:imagedata${a.replace(/\s+o:title="[^"]*"/, '')} o:title="__frz:${w}x${h}__ ${title}"${close}>`;
    });
  });

  files[path] = strToU8(xml);
  return zipSync(files).buffer;
}

async function fromDocx(file) {
  const mod = await import('mammoth/mammoth.browser.min.js');
  const mammoth = mod.default ?? mod;
  const arrayBuffer = await tagImageSizes(await file.arrayBuffer());

  const convertImage = mammoth.images.imgElement(async (image) => {
    const alt = image.altText ?? '';
    const size = SIZE_TAG.exec(alt);
    const attrs = { alt: size ? alt.slice(size[0].length).trim() : alt };
    if (size) {
      attrs.width = size[1];
      attrs.height = size[2];
    }
    const type = image.contentType || 'application/octet-stream';
    const b64 = await image.read('base64');
    if (/wmf|emf/i.test(type)) {
      const url = await metafileDataUrl(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
      // Si no se puede, queda con su tipo original: más adelante se marca
      // como imagen no convertible en vez de desaparecer sin aviso.
      attrs.src = url ?? `data:${type};base64,${b64}`;
    } else {
      attrs.src = `data:${type};base64,${b64}`;
    }
    return attrs;
  });

  const res = await mammoth.convertToHtml({ arrayBuffer }, { convertImage });
  return { doc: parse(res.value, baseName(file.name)) };
}

async function fromMarkdown(file) {
  const { marked } = await import('marked');
  const html = await marked.parse(await readText(file), { gfm: true });
  return { doc: parse(html, baseName(file.name)) };
}

async function fromHtml(file) {
  const src = new DOMParser().parseFromString(await readText(file), 'text/html');
  const title = src.title || baseName(file.name);
  return { doc: parse(src.body?.innerHTML ?? '', title) };
}

async function fromTxt(file) {
  const text = (await readText(file)).replace(/\r\n?/g, '\n');
  // Líneas en blanco separan párrafos; un salto simple se respeta como salto.
  const html = text.split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
    .join('\n');
  return { doc: parse(html, baseName(file.name)) };
}

async function fromPdf(file, onProgress) {
  const { extractLayout } = await import('./pdf.js');
  const { html, page, font, stats } = await extractLayout(file, onProgress);
  const doc = parse(html, baseName(file.name));

  // Para que el DOCX tenga el mismo tamaño de hoja, márgenes y letra base.
  doc.body.dataset.pageWidth = String(page.width);
  doc.body.dataset.pageHeight = String(page.height);
  doc.body.dataset.margins = page.margins.map((m) => m.toFixed(1)).join(',');
  doc.body.dataset.fontSize = String(font.size);
  if (font.family) doc.body.dataset.fontFamily = font.family;

  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const found = [
    stats.tables && plural(stats.tables, 'tabla', 'tablas'),
    stats.images && plural(stats.images, 'imagen', 'imágenes'),
  ].filter(Boolean).join(' y ');

  return {
    doc,
    scanned: stats.chars === 0,
    note: stats.chars === 0
      ? 'PDF escaneado: no tiene texto, sólo imágenes de las páginas, que van tal cual. Para texto editable hace falta OCR.'
      : `Texto con su formato${found ? `, ${found}` : ''}, reconstruidos desde el PDF. Las tablas sin bordes dibujados salen como texto.`,
  };
}

// --- PPTX ----------------------------------------------------------------------
// Cada diapositiva es un árbol de formas con posición: cuadros de texto,
// imágenes, tablas y grupos. Se recorre, se ordena por posición (de arriba
// abajo, de izquierda a derecha) y cada forma pasa a su equivalente HTML. El
// diseño (fondos, posiciones exactas, animaciones) no tiene equivalente en un
// documento y no se traslada.

const PNS = {
  a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  p: 'http://schemas.openxmlformats.org/presentationml/2006/main',
  r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  rel: 'http://schemas.openxmlformats.org/package/2006/relationships',
};
const MEDIA_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp' };

const kids = (el, ns, name) => [...(el?.children ?? [])].filter((c) => c.namespaceURI === ns && (!name || c.localName === name));
const kid = (el, ns, name) => kids(el, ns, name)[0] ?? null;
const desc = (el, ns, name) => (el ? el.getElementsByTagNameNS(ns, name)[0] ?? null : null);

function pptxRuns(p, rels) {
  let html = '';
  for (const node of p.children) {
    if (node.namespaceURI !== PNS.a) continue;
    if (node.localName === 'br') {
      html += '<br>';
      continue;
    }
    if (node.localName !== 'r' && node.localName !== 'fld') continue;
    const text = kid(node, PNS.a, 't')?.textContent ?? '';
    if (!text) continue;
    const pr = kid(node, PNS.a, 'rPr');
    let h = escapeHtml(text);
    if (pr?.getAttribute('b') === '1') h = `<b>${h}</b>`;
    if (pr?.getAttribute('i') === '1') h = `<i>${h}</i>`;
    if (pr?.getAttribute('u') && pr.getAttribute('u') !== 'none') h = `<u>${h}</u>`;
    const link = rels.get(desc(pr, PNS.a, 'hlinkClick')?.getAttributeNS(PNS.r, 'id') ?? '');
    if (link?.external && /^(https?:|mailto:)/i.test(link.target)) h = `<a href="${escapeHtml(link.target)}">${h}</a>`;
    html += h;
  }
  return html;
}

// Párrafos de un cuadro de texto. Las viñetas se reconocen por buChar o
// buAutoNum; en un marcador de contenido del diseño, por defecto llevan.
function pptxParagraphs(txBody, rels, bulletsByDefault) {
  const out = [];
  let list = null;
  const close = () => {
    if (list) out.push(`<${list.tag}>${list.items.join('')}</${list.tag}>`);
    list = null;
  };
  for (const p of kids(txBody, PNS.a, 'p')) {
    const inner = pptxRuns(p, rels);
    const text = p.textContent.trim();
    if (!text) {
      close();
      continue;
    }
    const pPr = kid(p, PNS.a, 'pPr');
    const numbered = Boolean(kid(pPr, PNS.a, 'buAutoNum'));
    const bullet = numbered || Boolean(kid(pPr, PNS.a, 'buChar'))
      || (bulletsByDefault && !kid(pPr, PNS.a, 'buNone'));
    if (bullet) {
      const tag = numbered ? 'ol' : 'ul';
      if (list?.tag !== tag) close();
      list ??= { tag, items: [] };
      list.items.push(`<li>${inner}</li>`);
      continue;
    }
    close();
    const algn = pPr?.getAttribute('algn');
    const align = algn === 'ctr' ? ' style="text-align:center"' : algn === 'r' ? ' style="text-align:right"' : '';
    out.push(`<p${align}>${inner}</p>`);
  }
  close();
  return out.join('\n');
}

function pptxTable(tbl, rels) {
  const cols = kids(kid(tbl, PNS.a, 'tblGrid'), PNS.a, 'gridCol').map((c) => Number(c.getAttribute('w')) / 12700);
  const rows = kids(tbl, PNS.a, 'tr').map((tr) => {
    const cells = kids(tr, PNS.a, 'tc')
      .filter((tc) => tc.getAttribute('hMerge') !== '1' && tc.getAttribute('vMerge') !== '1')
      .map((tc) => {
        const span = `${Number(tc.getAttribute('gridSpan')) > 1 ? ` colspan="${tc.getAttribute('gridSpan')}"` : ''}${Number(tc.getAttribute('rowSpan')) > 1 ? ` rowspan="${tc.getAttribute('rowSpan')}"` : ''}`;
        const fill = kid(kid(kid(tc, PNS.a, 'tcPr'), PNS.a, 'solidFill'), PNS.a, 'srgbClr')?.getAttribute('val');
        const style = /^[0-9a-f]{6}$/i.test(fill ?? '') ? ` style="background-color:#${fill}"` : '';
        return `<td${span}${style}>${pptxParagraphs(kid(tc, PNS.a, 'txBody'), rels, false)}</td>`;
      });
    return `<tr>${cells.join('')}</tr>`;
  });
  const colgroup = cols.length && cols.every((w) => w > 0)
    ? `<colgroup>${cols.map((w) => `<col style="width:${w.toFixed(1)}pt">`).join('')}</colgroup>`
    : '';
  return `<table>${colgroup}<tbody>${rows.join('')}</tbody></table>`;
}

// Transformación afín simple de un grupo: hijo -> diapositiva.
const identity = (x, y) => [x, y];

// Imagen de un relleno (a:blipFill / p:blipFill), recortada como se ve en la
// diapositiva. srcRect recorta la imagen original; fillRect la estira o la
// encoge respecto de la forma (en milésimas de porcentaje, negativo = se
// sale de la forma y queda cortada). Sin recortes, va el archivo tal cual.
async function pptxPicture(blipFill, frame, ctx) {
  const embed = desc(blipFill, PNS.a, 'blip')?.getAttributeNS(PNS.r, 'embed');
  const target = ctx.rels.get(embed ?? '')?.target;
  const bytes = target ? ctx.files[target] : null;
  if (!bytes) return null;

  const ext = target.split('.').pop().toLowerCase();
  let blob = null;
  if (MEDIA_TYPES[ext]) blob = new Blob([bytes], { type: MEDIA_TYPES[ext] });
  else if (ext === 'emf' || ext === 'wmf') blob = await (await import('./metafile.js')).metafileToImage(bytes);
  if (!blob) return { src: null };

  const w = Math.round(frame.w / 9525);
  const h = Math.round(frame.h / 9525);
  const pct = (el, a) => Number(el?.getAttribute(a) ?? 0) / 100000;
  const src = kid(blipFill, PNS.a, 'srcRect');
  const fill = desc(kid(blipFill, PNS.a, 'stretch'), PNS.a, 'fillRect');
  const cropped = ['l', 't', 'r', 'b'].some((a) => pct(src, a) || pct(fill, a));
  if (!cropped || !(w > 0 && h > 0)) return { src: await blobToDataUrl(blob), w, h };

  try {
    const bitmap = await createImageBitmap(blob);
    // Lo visible, a resolución razonable: no más de 2000 px de lado.
    const k = Math.min(1, 2000 / Math.max(w, h)) * Math.max(1, Math.min(2, bitmap.width / w));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * k));
    canvas.height = Math.max(1, Math.round(h * k));
    const sx = bitmap.width * pct(src, 'l');
    const sy = bitmap.height * pct(src, 't');
    const sw = bitmap.width * (1 - pct(src, 'l') - pct(src, 'r'));
    const sh = bitmap.height * (1 - pct(src, 't') - pct(src, 'b'));
    const dx = canvas.width * pct(fill, 'l');
    const dy = canvas.height * pct(fill, 't');
    const dw = canvas.width * (1 - pct(fill, 'l') - pct(fill, 'r'));
    const dh = canvas.height * (1 - pct(fill, 't') - pct(fill, 'b'));
    canvas.getContext('2d').drawImage(bitmap, sx, sy, sw, sh, dx, dy, dw, dh);
    bitmap.close?.();
    const type = blob.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
    return { src: canvas.toDataURL(type, 0.9), w, h };
  } catch {
    return { src: await blobToDataUrl(blob), w, h };
  }
}

function frameOf(xfrm, toSlide) {
  const off = kid(xfrm, PNS.a, 'off');
  const ext = kid(xfrm, PNS.a, 'ext');
  if (!off) return null;
  const [x, y] = toSlide(Number(off.getAttribute('x')), Number(off.getAttribute('y')));
  const [x2, y2] = toSlide(
    Number(off.getAttribute('x')) + Number(ext?.getAttribute('cx') ?? 0),
    Number(off.getAttribute('y')) + Number(ext?.getAttribute('cy') ?? 0),
  );
  return { x, y, w: Math.abs(x2 - x), h: Math.abs(y2 - y) };
}

async function pptxShapes(container, ctx, toSlide, out) {
  for (let node of container.children) {
    // Contenido alternativo (por ejemplo, SVG con PNG de respaldo): el
    // respaldo es lo que cualquier lector entiende.
    if (node.localName === 'AlternateContent') {
      node = [...node.children].find((c) => c.localName === 'Fallback')?.firstElementChild
        ?? [...node.children].find((c) => c.localName === 'Choice')?.firstElementChild;
      if (!node) continue;
    }
    if (node.namespaceURI !== PNS.p) continue;

    if (node.localName === 'grpSp') {
      const xfrm = desc(kid(node, PNS.p, 'grpSpPr'), PNS.a, 'xfrm');
      const off = kid(xfrm, PNS.a, 'off');
      const ext = kid(xfrm, PNS.a, 'ext');
      const chOff = kid(xfrm, PNS.a, 'chOff');
      const chExt = kid(xfrm, PNS.a, 'chExt');
      let inner = toSlide;
      if (off && ext && chOff && chExt) {
        const n = (el, a) => Number(el.getAttribute(a));
        const kx = n(chExt, 'cx') ? n(ext, 'cx') / n(chExt, 'cx') : 1;
        const ky = n(chExt, 'cy') ? n(ext, 'cy') / n(chExt, 'cy') : 1;
        inner = (x, y) => toSlide(n(off, 'x') + (x - n(chOff, 'x')) * kx, n(off, 'y') + (y - n(chOff, 'y')) * ky);
      }
      await pptxShapes(node, ctx, inner, out);
      continue;
    }

    // Una imagen puede ser una p:pic o el relleno de una forma (así exportan
    // Canva y otros las fotos recortadas).
    const picture = async (blipFill, frame) => {
      const pic = await pptxPicture(blipFill, frame, ctx);
      if (!pic) return;
      // Una foto a toda la diapositiva, en un documento, ocuparía una hoja
      // entera: se encaja en un recuadro de media hoja.
      const k = Math.min(1, 600 / pic.w, 420 / pic.h);
      const size = pic.w > 0 && pic.h > 0 ? ` width="${Math.round(pic.w * k)}" height="${Math.round(pic.h * k)}"` : '';
      out.push({
        ...frame,
        html: pic.src ? `<p><img src="${pic.src}"${size} alt=""></p>` : '<p>[imagen no convertible]</p>',
      });
      if (pic.src) ctx.images++;
    };

    if (node.localName === 'sp') {
      const spPr = kid(node, PNS.p, 'spPr');
      const frame = frameOf(desc(spPr, PNS.a, 'xfrm'), toSlide) ?? { x: 0, y: -1, w: 0, h: 0 };
      const fill = kid(spPr, PNS.a, 'blipFill');
      if (fill) await picture(fill, frame);

      const txBody = kid(node, PNS.p, 'txBody');
      if (!txBody || !txBody.textContent.trim()) continue;
      const ph = desc(kid(node, PNS.p, 'nvSpPr'), PNS.p, 'ph');
      const phType = ph?.getAttribute('type') ?? (ph ? 'body' : null);
      out.push({
        ...frame,
        title: phType === 'title' || phType === 'ctrTitle',
        text: txBody.textContent.trim(),
        html: pptxParagraphs(txBody, ctx.rels, phType === 'body' || phType === 'obj'),
      });
      continue;
    }

    if (node.localName === 'pic') {
      const frame = frameOf(desc(kid(node, PNS.p, 'spPr'), PNS.a, 'xfrm'), toSlide) ?? { x: 0, y: 0, w: 0, h: 0 };
      await picture(kid(node, PNS.p, 'blipFill'), frame);
      continue;
    }

    if (node.localName === 'graphicFrame') {
      const frame = frameOf(kid(node, PNS.p, 'xfrm'), toSlide) ?? { x: 0, y: 0 };
      const data = desc(node, PNS.a, 'graphicData');
      const tbl = kid(data, PNS.a, 'tbl');
      if (tbl) {
        out.push({ ...frame, html: pptxTable(tbl, ctx.rels) });
        ctx.tables++;
      } else if (/chart/.test(data?.getAttribute('uri') ?? '')) {
        out.push({ ...frame, html: '<p>[gráfico no convertible]</p>' });
      } else if (/diagram/.test(data?.getAttribute('uri') ?? '')) {
        out.push({ ...frame, html: '<p>[diagrama SmartArt no convertible]</p>' });
      }
    }
  }
}

async function fromPptx(file) {
  const { unzipSync, strFromU8 } = await import('fflate');
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (f) => /^ppt\/slides\/(_rels\/)?slide\d+\.xml(\.rels)?$/.test(f.name)
      || /^ppt\/media\/[^/]+\.(png|jpe?g|gif|bmp|webp|emf|wmf)$/i.test(f.name),
  });
  const slides = Object.keys(files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => Number(a.match(/(\d+)\.xml$/)[1]) - Number(b.match(/(\d+)\.xml$/)[1]));

  if (slides.length === 0) throw new Error('no se encontraron diapositivas: el archivo no parece un .pptx válido');

  const xml = (path) => new DOMParser().parseFromString(strFromU8(files[path]), 'application/xml');
  const ctx = { files, rels: null, images: 0, tables: 0 };
  const html = [];

  for (const [i, path] of slides.entries()) {
    // Relaciones de la diapositiva: rId -> archivo de ppt/media o enlace.
    ctx.rels = new Map();
    const relsPath = path.replace(/slides\/(slide\d+\.xml)$/, 'slides/_rels/$1.rels');
    if (files[relsPath]) {
      for (const rel of xml(relsPath).getElementsByTagNameNS(PNS.rel, 'Relationship')) {
        const external = rel.getAttribute('TargetMode') === 'External';
        const target = rel.getAttribute('Target') ?? '';
        ctx.rels.set(rel.getAttribute('Id'), {
          external,
          target: external ? target : decodeURIComponent(new URL(target, `https://x/${path}`).pathname.slice(1)),
        });
      }
    }

    const tree = desc(xml(path), PNS.p, 'spTree');
    const shapes = [];
    if (tree) await pptxShapes(tree, ctx, identity, shapes);
    // Orden de lectura: por filas de arriba abajo (con tolerancia, ~1 cm),
    // y dentro de una fila de izquierda a derecha.
    shapes.sort((a, b) => (Math.abs(a.y - b.y) > 360000 ? a.y - b.y : a.x - b.x));

    const titleShape = shapes.find((s) => s.title) ?? shapes.find((s) => s.text);
    const title = titleShape?.text.replace(/\s+/g, ' ').slice(0, 160);
    html.push(`${i > 0 ? '<div data-page-break></div>\n' : ''}<h2>${escapeHtml(`Diapositiva ${i + 1}${title ? ` — ${title}` : ''}`)}</h2>`);
    shapes.filter((s) => s !== titleShape).forEach((s) => html.push(s.html));
  }

  const found = [
    ctx.images && `${ctx.images} ${ctx.images === 1 ? 'imagen' : 'imágenes'}`,
    ctx.tables && `${ctx.tables} ${ctx.tables === 1 ? 'tabla' : 'tablas'}`,
  ].filter(Boolean).join(' y ');
  return {
    doc: parse(html.join('\n'), baseName(file.name)),
    note: `Texto${found ? `, ${found}` : ''} de ${slides.length} diapositiva${slides.length === 1 ? '' : 's'}, en orden, una por página. El diseño de la diapositiva (fondos, posiciones, animaciones) no se traslada.`,
  };
}

const READERS = {
  docx: fromDocx,
  md: fromMarkdown,
  markdown: fromMarkdown,
  html: fromHtml,
  htm: fromHtml,
  txt: fromTxt,
  pdf: fromPdf,
  pptx: fromPptx,
};

// --- Imágenes embebidas ------------------------------------------------------

// Decodifica una imagen embebida. createImageBitmap no acepta SVG en Chrome;
// para ese caso, un <img> fuera de la página (un SVG cargado como imagen no
// ejecuta scripts ni pide nada afuera).
async function decodeImage(blob) {
  if (blob.type !== 'image/svg+xml') {
    const bitmap = await createImageBitmap(blob);
    return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close?.() };
  }
  const url = URL.createObjectURL(blob);
  const el = new Image();
  el.src = url;
  try {
    await el.decode();
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
  return { source: el, width: el.naturalWidth || 300, height: el.naturalHeight || 150, close: () => URL.revokeObjectURL(url) };
}

// Imagen -> PNG. Un SVG se dibuja al doble del tamaño en que se muestra
// (hasta 2000 px): es vectorial, puede quedar nítido.
async function rasterize(img, decoded) {
  const svg = decoded.source instanceof HTMLImageElement;
  const shown = Number(img.getAttribute('width')) || decoded.width;
  const k = svg ? Math.min(2000 / Math.max(decoded.width, decoded.height), Math.max(1, (shown * 2) / decoded.width)) : 1;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(decoded.width * k));
  c.height = Math.max(1, Math.round(decoded.height * k));
  c.getContext('2d').drawImage(decoded.source, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}

// PDF y DOCX sólo aceptan PNG o JPEG. Lo demás (GIF, WebP, SVG embebidos) se
// pasa a PNG. Lo que apunte afuera se descarta: no se sale a internet a buscar
// nada, esa es la promesa de la app.
async function normalizeImages(doc) {
  for (const img of [...doc.querySelectorAll('img')]) {
    const src = img.getAttribute('src') || '';
    if (!src.startsWith('data:image/')) {
      img.remove();
      continue;
    }
    try {
      const decoded = await decodeImage(await (await fetch(src)).blob());
      let { width, height } = decoded;
      if (!/^data:image\/(png|jpe?g);/i.test(src)) img.setAttribute('src', await rasterize(img, decoded));
      decoded.close();

      const attrW = Number(img.getAttribute('width'));
      if (attrW > 0) {
        height = Math.round(height * (attrW / width));
        width = attrW;
      }
      img.setAttribute('width', String(width));
      img.setAttribute('height', String(height));
    } catch {
      // Formato que el navegador no decodifica (EMF/WMF de Word, por ejemplo).
      img.replaceWith(doc.createTextNode('[imagen no convertible]'));
    }
  }
}

// --- Escritores: doc -> Blob --------------------------------------------------

// Una imagen incrustada que ningún navegador muestra (un WMF/EMF que no se
// pudo pasar a PNG) queda marcada en el texto, no como un recuadro roto.
function markUnsupportedImages(doc) {
  doc.querySelectorAll('img').forEach((img) => {
    const src = img.getAttribute('src') || '';
    if (src.startsWith('data:') && !/^data:image\/(png|jpe?g|gif|webp|bmp|avif|svg\+xml);/i.test(src)) {
      img.replaceWith(doc.createTextNode('[imagen no convertible]'));
    }
  });
}

function toStandaloneHtml(doc) {
  markUnsupportedImages(doc);
  const title = escapeHtml(doc.title || 'Documento');
  // Un documento que viene de un PDF trae su letra y su ancho de página.
  const d = doc.body.dataset;
  const family = /^[A-Za-z][\w ]{0,40}$/.test(d.fontFamily || '') ? `"${d.fontFamily}", ` : '';
  const size = Number(d.fontSize) > 0 ? `${Number(d.fontSize)}pt` : '16px';
  const margins = (d.margins || '').split(',').map(Number);
  const width = Number(d.pageWidth) > 0 && margins.length === 4
    ? `${Math.round(Number(d.pageWidth) - margins[1] - margins[3])}pt`
    : '46rem';
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  body { max-width: ${width}; margin: 2.5rem auto; padding: 0 1.25rem; font: ${size}/1.5 ${family}system-ui, -apple-system, "Segoe UI", sans-serif; color: #1d1f27; }
  h1, h2, h3, h4 { line-height: 1.25; margin: 1.6em 0 .5em; }
  img { max-width: 100%; height: auto; }
  table { border-collapse: collapse; width: 100%; margin: 1em 0; }
  th, td { border: 1px solid #d0d3de; padding: .45em .6em; text-align: left; vertical-align: top; }
  th { background: #f3f4f8; }
  table[data-pdf] { width: auto; table-layout: fixed; margin: 0; }
  table[data-pdf] td { border: 0; padding: 1px 3px; }
  table[data-pdf] p { margin: 0; }
  div[data-page-break] { border-top: 1px dashed #d0d3de; margin: 2.5rem 0; }
  pre { background: #f3f4f8; padding: 1em; overflow-x: auto; }
  code { font-family: ui-monospace, Consolas, monospace; font-size: .92em; }
  blockquote { margin: 1em 0; padding-left: 1em; border-left: 3px solid #d0d3de; color: #4a4e5c; }
  @media print { div[data-page-break] { border: 0; margin: 0; break-after: page; } }
</style>
</head>
<body>
${doc.body.innerHTML}
</body>
</html>
`;
}

// Word guarda cada celda como uno o más párrafos. Para texto plano y Markdown
// una celda tiene que ser una sola línea: los párrafos internos se unen con
// un salto, que Markdown escribe como <br>.
function flattenCells(doc) {
  doc.querySelectorAll('td, th').forEach((cell) => {
    const paras = [...cell.querySelectorAll(':scope > p')];
    paras.forEach((p, i) => {
      const frag = doc.createDocumentFragment();
      if (i > 0) frag.append(doc.createElement('br'));
      frag.append(...p.childNodes);
      p.replaceWith(frag);
    });
  });
}

// Markdown no tiene celdas combinadas: la celda que abarcaba varias queda en
// la primera posición y las demás van vacías, así la grilla no se corre.
function expandSpans(doc) {
  doc.querySelectorAll('table').forEach((table) => {
    const rows = [...table.querySelectorAll(':scope > tr, :scope > * > tr')];
    const grid = rows.map(() => []);
    rows.forEach((tr, r) => {
      let c = 0;
      [...tr.children].filter((n) => n.tagName === 'TD' || n.tagName === 'TH').forEach((cell) => {
        while (grid[r][c]) c++;
        const cs = Math.max(1, Number(cell.getAttribute('colspan')) || 1);
        const rs = Math.max(1, Math.min(rows.length - r, Number(cell.getAttribute('rowspan')) || 1));
        for (let i = 0; i < rs; i++) {
          for (let j = 0; j < cs; j++) grid[r + i][c + j] = i === 0 && j === 0 ? cell : cell.tagName;
        }
        cell.removeAttribute('colspan');
        cell.removeAttribute('rowspan');
        c += cs;
      });
    });
    const width = Math.max(0, ...grid.map((g) => g.length));
    rows.forEach((tr, r) => {
      const cells = Array.from({ length: width }, (_, c) => {
        const v = grid[r][c];
        return v instanceof Element ? v : doc.createElement(v === 'TH' ? 'th' : 'td');
      });
      tr.replaceChildren(...cells);
    });
  });
}

// Markdown (GFM) sólo tiene tablas con fila de encabezado. Word no marca
// encabezados, así que la primera fila pasa a serlo; si no, turndown deja la
// tabla como HTML crudo en medio del .md.
function ensureHeaderRows(doc) {
  doc.querySelectorAll('table').forEach((table) => {
    if (table.querySelector('thead, th')) return;
    const first = table.querySelector('tr');
    if (!first) return;
    first.querySelectorAll('td').forEach((td) => {
      const th = doc.createElement('th');
      th.append(...td.childNodes);
      td.replaceWith(th);
    });
    const thead = doc.createElement('thead');
    first.parentElement.insertBefore(thead, first);
    thead.append(first);
  });
}

// Texto plano respetando bloques: un párrafo por línea, ítems con viñeta,
// celdas separadas por tabulación.
function toPlainText(doc) {
  flattenCells(doc);
  const out = [];
  const BLOCK = /^(P|DIV|H[1-6]|LI|TR|BLOCKQUOTE|PRE|SECTION|ARTICLE|HEADER|FOOTER|TABLE|UL|OL|FIGURE|FIGCAPTION|HR)$/;

  const walk = (node, line) => {
    node.childNodes.forEach((c) => {
      if (c.nodeType === Node.TEXT_NODE) {
        line.text += c.parentElement?.closest('pre') ? c.textContent : c.textContent.replace(/\s+/g, ' ');
        return;
      }
      if (c.nodeType !== Node.ELEMENT_NODE) return;
      const tag = c.tagName;
      // Un salto dentro de una celda rompería la fila en dos.
      if (tag === 'BR') { line.text += c.closest('td,th') ? ' ' : '\n'; return; }
      // Que se note que ahí había algo, aunque un .txt no pueda mostrarlo.
      if (tag === 'IMG') { line.text += line.text && !/\s$/.test(line.text) ? ' [imagen]' : '[imagen]'; return; }
      if (tag === 'TD' || tag === 'TH') {
        if (line.cells++ > 0) line.text += '\t';
        walk(c, line);
        return;
      }
      if (BLOCK.test(tag)) {
        flush(line);
        if (tag === 'HR') { out.push(''); return; }
        const child = { text: '', cells: 0 };
        if (tag === 'LI') {
          const ol = c.parentElement?.tagName === 'OL';
          const idx = [...c.parentElement.children].indexOf(c) + 1;
          child.text = ol ? `${idx}. ` : '• ';
          child.marker = child.text;
        }
        walk(c, child);
        flush(child);
        if (/^(P|H[1-6]|BLOCKQUOTE|PRE|TABLE|UL|OL)$/.test(tag)) out.push('');
        return;
      }
      walk(c, line);
    });
  };

  // Un ítem de lista vacío deja sólo su viñeta: eso no es una línea. (Antes
  // se descartaba toda línea de dígitos y puntos, y con ella las filas de
  // tablas que sólo tienen números.)
  const flush = (line) => {
    const t = line.text.replace(/[ \t]+\n/g, '\n').trimEnd();
    if (t.trim() && t.trim() !== line.marker?.trim()) out.push(t.replace(/^ +/, ''));
    line.text = '';
    line.cells = 0;
    line.marker = undefined;
  };

  const root = { text: '', cells: 0 };
  walk(doc.body, root);
  flush(root);
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

function base64Bytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Un .md no puede llevar imágenes adentro (en base64 queda ilegible y de
// varios MB). Si el documento las tiene, van en una carpeta imagenes/ junto
// al .md, enlazadas con ruta relativa, y todo sale en un ZIP: así lo abre
// cualquier editor de Markdown.
async function toMarkdown(doc) {
  flattenCells(doc);
  expandSpans(doc);
  ensureHeaderRows(doc);
  markUnsupportedImages(doc);

  // Un SVG incrustado se entrega como PNG: un .svg suelto puede llevar
  // scripts y se abriría como página.
  for (const img of [...doc.querySelectorAll('img[src^="data:image/svg+xml"]')]) {
    try {
      const decoded = await decodeImage(await (await fetch(img.getAttribute('src'))).blob());
      img.setAttribute('src', await rasterize(img, decoded));
      decoded.close();
    } catch {
      img.replaceWith(doc.createTextNode('[imagen no convertible]'));
    }
  }

  const images = [];
  doc.querySelectorAll('img').forEach((img) => {
    const m = /^data:image\/(png|jpe?g|gif|webp|bmp);base64,(.+)$/i.exec(img.getAttribute('src') || '');
    if (!m) return; // una imagen con URL externa queda enlazada tal cual
    const type = m[1].toLowerCase();
    const ext = type === 'jpeg' ? 'jpg' : type;
    const name = `imagenes/imagen-${String(images.length + 1).padStart(2, '0')}.${ext}`;
    images.push({ name, data: base64Bytes(m[2]) });
    img.setAttribute('src', name);
  });

  const [{ default: TurndownService }, { gfm }] = await Promise.all([
    import('turndown'),
    import('turndown-plugin-gfm'),
  ]);
  const td = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
    emDelimiter: '*',
  });
  td.use(gfm);
  td.addRule('saltoDePagina', {
    filter: (n) => n.nodeName === 'DIV' && n.hasAttribute('data-page-break'),
    replacement: () => '\n\n---\n\n',
  });
  const md = `${td.turndown(doc.body.innerHTML).trim()}\n`;
  if (images.length === 0) return textBlob(md, MIME.md);

  const { zipSync, strToU8 } = await import('fflate');
  const base = (doc.title || 'documento').replace(/[\\/:*?"<>|]/g, '_').trim() || 'documento';
  const files = { [`${base}.md`]: strToU8(md) };
  images.forEach(({ name, data }) => { files[name] = data; });
  return {
    // Las imágenes ya vienen comprimidas: no tiene sentido recomprimirlas.
    blob: new Blob([zipSync(files, { level: 0 })], { type: MIME.zip }),
    ext: 'zip',
    suffix: '-md',
    note: `${images.length} ${images.length === 1 ? 'imagen va' : 'imágenes van'} en la carpeta imagenes/, junto al .md, dentro de un ZIP.`,
  };
}

async function toPdf(doc) {
  await normalizeImages(doc);
  // Sin esto cada celda arrastra el margen de sus párrafos y las filas salen
  // el doble de altas.
  flattenCells(doc);

  const [{ default: pdfMake }, vfsMod, { default: htmlToPdfmake }] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
    import('html-to-pdfmake'),
  ]);
  pdfMake.addVirtualFileSystem(vfsMod.default ?? vfsMod);

  const content = htmlToPdfmake(doc.body.innerHTML, { window });

  // Área útil de A4 con estos márgenes: 515 × 746 pt. Una imagen más grande
  // se saldría de la hoja.
  const fitImages = (node) => {
    if (Array.isArray(node)) { node.forEach(fitImages); return; }
    if (!node || typeof node !== 'object') return;
    if (node.image) {
      const w = Number(node.width) || 515;
      const h = Number(node.height) || 0;
      const k = Math.min(1, 515 / w, h ? 700 / h : 1);
      if (k < 1) {
        node.width = Math.floor(w * k);
        if (h) node.height = Math.floor(h * k);
      }
    }
    ['stack', 'columns', 'ul', 'ol', 'text'].forEach((k) => node[k] && fitImages(node[k]));
    if (node.table?.body) node.table.body.forEach(fitImages);
  };
  fitImages(content);

  const definition = {
    info: { title: doc.title || 'Documento', creator: 'FileReduzee' },
    pageSize: 'A4',
    pageMargins: [40, 48, 40, 48],
    content,
    defaultStyle: { font: 'Roboto', fontSize: 11, lineHeight: 1.3 },
    styles: {
      'html-h1': { fontSize: 22, bold: true, marginTop: 10, marginBottom: 6 },
      'html-h2': { fontSize: 17, bold: true, marginTop: 10, marginBottom: 5 },
      'html-h3': { fontSize: 14, bold: true, marginTop: 8, marginBottom: 4 },
      'html-h4': { fontSize: 12, bold: true, marginTop: 6, marginBottom: 3 },
      'html-p': { marginBottom: 6 },
      'html-pre': { fontSize: 9, background: '#f3f4f8', preserveLeadingSpaces: true },
      'html-code': { background: '#f3f4f8' },
      'html-blockquote': { italics: true, color: '#4a4e5c', marginLeft: 14 },
      'html-th': { bold: true, fillColor: '#f3f4f8' },
      'html-a': { color: '#3b5bdb', decoration: 'underline' },
    },
  };

  return pdfMake.createPdf(definition).getBlob();
}

async function toDocx(doc) {
  await normalizeImages(doc);
  const { htmlDocToDocx } = await import('./html-to-docx.js');
  return htmlDocToDocx(doc, doc.title);
}

// Cada escritor devuelve un Blob, o { blob, ext, suffix, note } cuando el
// resultado no es un archivo suelto del formato pedido (Markdown + imágenes).
const WRITERS = {
  html: async (doc) => textBlob(toStandaloneHtml(doc), MIME.html),
  txt: async (doc) => textBlob(toPlainText(doc), MIME.txt),
  md: toMarkdown,
  pdf: toPdf,
  docx: toDocx,
};

const TARGET_NOTES = {
  pdf: 'Conserva texto, títulos, listas, tablas e imágenes. No reproduce la maquetación exacta del original (márgenes, columnas, encabezados y pies de página).',
  docx: 'Documento Word editable con títulos, listas, tablas, enlaces e imágenes.',
  md: 'Markdown con tablas estilo GitHub.',
  html: 'Página HTML autónoma, con las imágenes incrustadas.',
  txt: 'Texto plano: se pierde el formato; se conserva el orden, las tablas van separadas por tabulaciones y cada imagen queda marcada como [imagen].',
};

export async function convertDocument(file, ext, target, onProgress) {
  const read = READERS[ext];
  const write = WRITERS[target];
  if (!read || !write) throw new Error(`no hay conversión de ${ext.toUpperCase()} a ${target.toUpperCase()}`);

  onProgress({ percent: null, stage: 'Leyendo el documento…' });
  const { doc, note, scanned } = await read(file, onProgress);

  const hasText = Boolean(doc.body.textContent.trim());
  if (!hasText && !doc.querySelector('img')) {
    throw new Error('el documento está vacío: no hay texto que convertir');
  }
  if (!hasText && target === 'txt') {
    throw new Error(scanned
      ? 'el PDF es escaneado: no tiene texto, sólo imágenes. Conviértelo a DOCX o a PNG; sacar el texto requiere OCR.'
      : 'el documento sólo tiene imágenes: no hay texto que pasar a TXT.');
  }

  onProgress({ percent: null, stage: `Escribiendo ${target.toUpperCase()}…` });
  const out = await write(doc);
  const result = out instanceof Blob ? { blob: out } : out;

  return {
    blob: result.blob,
    ext: result.ext,
    suffix: result.suffix,
    // Si el origen ya perdió cosas al leerse, esa es la nota que importa; la
    // del destino prometería lo que no vino.
    notes: [note ?? TARGET_NOTES[target], result.note],
  };
}
