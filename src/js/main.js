import { downloadAll, extensionOf, formatBytes, triggerDownload } from './utils/format.js';
import { checkFile } from './utils/guard.js';
import { setupIntake } from './utils/intake.js';
import { announce, busy } from './utils/session.js';
import './tabs.js';
import './convert/index.js';

// Los compresores (y sus librerías) se cargan recién con el primer archivo que
// los necesita: abrir la página no descarga nada de eso.

const $ = (id) => document.getElementById(id);

const queueList = $('queueList');
const queueEmpty = $('queueEmpty');
const queueCount = $('queueCount');
const clearBtn = $('clearBtn');
const output = $('output');
const outputBody = $('outputBody');
const outputTotal = $('outputTotal');
const downloadAllBtn = $('downloadAllBtn');
const deleteAllBtn = $('deleteAllBtn');
const lastDelta = $('lastDelta');
const lastBefore = $('lastBefore');
const lastAfter = $('lastAfter');
const lastUnit = $('lastUnit');
const presetGroup = $('presetGroup');
const keepFormat = $('keepFormat');

const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp'];
const MEDIA_EXTS = ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac', 'mp4', 'mov', 'webm', 'mkv', 'avi', 'm4v'];
const OFFICE_EXTS = ['docx', 'docm', 'pptx', 'pptm', 'xlsx', 'xlsm', 'odt', 'odp', 'ods', 'epub'];
const ARCHIVE_EXTS = ['zip', 'rar', '7z', 'gz', 'tgz', 'bz2', 'xz'];

// Cada entrada: { id, file, ext, status, result?, reason?, percent?, stage?, cancel? }
// status: 'pending' | 'processing' | 'done' | 'failed'
const entries = [];
let nextId = 0;
let draining = false;
let preset = 'agresivo';

presetGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-preset]');
  if (!btn) return;
  preset = btn.dataset.preset;
  presetGroup.querySelectorAll('[data-preset]').forEach((b) => {
    const activo = b.dataset.preset === preset;
    b.classList.toggle('is-active', activo);
    b.setAttribute('aria-pressed', String(activo));
  });
});

/* --- Entrada de archivos ------------------------------------------------ */

setupIntake({ dropzone: $('dropzone'), input: $('fileInput'), onFiles: addFiles });

// "Vaciar" limpia la cola y "Borrar todo" los resultados. Lo que está en el
// compresor en ese momento se queda: tiene su propio botón de cancelar.
function drop(test) {
  for (let i = entries.length - 1; i >= 0; i--) if (test(entries[i])) entries.splice(i, 1);
  render();
}
clearBtn.addEventListener('click', () => drop((e) => e.status === 'pending' || e.status === 'failed'));
deleteAllBtn.addEventListener('click', () => drop((e) => e.status === 'done'));

downloadAllBtn.addEventListener('click', async () => {
  downloadAllBtn.disabled = true;
  try {
    await downloadAll(entries.filter((e) => e.status === 'done').map((e) => e.result), 'filereduzee.zip');
  } finally {
    render();
  }
});

function addFiles(files) {
  if (files.length === 0) return;
  files.forEach((file) => entries.push({ id: `f${nextId++}`, file, ext: extensionOf(file.name), status: 'pending' }));
  render();
  drain();
}

/* --- Procesamiento ------------------------------------------------------ */

// De a uno: comprimir varios archivos grandes en paralelo dispara el uso de
// memoria del tab sin ganar tiempo real.
async function drain() {
  if (draining) return;
  draining = true;
  busy(true);
  try {
    for (;;) {
      const entry = entries.find((e) => e.status === 'pending');
      if (!entry) break;
      await process(entry);
    }
  } finally {
    draining = false;
    busy(false);
  }
}

async function process(entry) {
  Object.assign(entry, { status: 'processing', percent: null, stage: null, reason: null });
  render();
  try {
    const result = await routeFile(entry, ({ percent, stage }) => {
      entry.percent = percent;
      entry.stage = stage;
      updateProgress(entry);
    });
    if (result.skipped) {
      Object.assign(entry, { status: 'failed', reason: result.skipped, final: true });
    } else {
      entry.status = 'done';
      // Una "compresión" que engorda el archivo no sirve de nada: pasa con lo
      // que ya viene comprimido. En ese caso se devuelve el original intacto.
      entry.result = result.blob.size < entry.file.size
        ? result
        : {
            blob: entry.file,
            filename: entry.file.name,
            note: 'Ya estaba en su mínimo: cualquier otra versión pesaba más, así que se devuelve el original sin tocar.',
          };
    }
  } catch (err) {
    entry.status = 'failed';
    entry.reason = err.cancelled ? 'Cancelado.' : `No se pudo comprimir: ${err.message}`;
    if (!err.cancelled) console.error(err);
  }
  entry.cancel = null;
  announce(entry.status === 'done'
    ? `${entry.file.name}: ${deltaLabel(entry.file.size, entry.result.blob.size)}`
    : `${entry.file.name}: ${entry.reason}`);
  render();
}

async function routeFile(entry, onProgress) {
  const { file, ext } = entry;
  const options = { level: preset, keepFormat: keepFormat.checked };

  // Antes de tocar nada: tamaño, contenido real y dimensiones (utils/guard.js).
  // Audio y vídeo tienen su propio control en el motor de ffmpeg.
  if (IMAGE_EXTS.includes(ext)) {
    await checkFile(file, ext, 'image');
    return (await import('./compressors/image.js')).compressImage(file, options);
  }
  if (ext === 'pdf') {
    await checkFile(file, ext, 'pdf');
    return (await import('./compressors/document.js')).compressDocument(file, options, onProgress);
  }
  if (OFFICE_EXTS.includes(ext)) {
    await checkFile(file, ext, 'document');
    return (await import('./compressors/office.js')).compressOffice(file, options, onProgress);
  }
  if (MEDIA_EXTS.includes(ext)) {
    const { compressMedia, cancelMedia } = await import('./compressors/media.js');
    entry.cancel = cancelMedia;
    render();
    return compressMedia(file, onProgress, preset);
  }
  if (ARCHIVE_EXTS.includes(ext)) {
    return { skipped: `Un .${ext} ya está comprimido: volver a comprimirlo no lo achica. Sácale los archivos y suéltalos acá por separado.` };
  }

  await checkFile(file, null, 'other');
  return (await import('./compressors/generic.js')).compressGeneric(file);
}

/* --- Render ------------------------------------------------------------- */

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text != null) n.textContent = text;
  return n;
}

function button(label, className, title, onClick) {
  const b = el('button', `btn btn-ghost ${className}`, label);
  b.type = 'button';
  b.setAttribute('aria-label', title);
  b.addEventListener('click', onClick);
  return b;
}

function deltaLabel(before, after) {
  // Nunca "100 %": siempre queda algo.
  const pct = before > 0 ? Math.min(99, Math.round((1 - after / before) * 100)) : 0;
  if (pct > 0) return `−${pct}%`;
  return after < before ? '−<1%' : 'sin cambio';
}

function render() {
  renderQueue();
  renderOutput();
  renderLastPass();
}

function renderQueue() {
  // Lo terminado vive en "Salida"; acá queda sólo lo que falta o falló.
  const queue = entries.filter((e) => e.status !== 'done');
  queueCount.textContent = `${queue.length} ${queue.length === 1 ? 'archivo' : 'archivos'}`;
  queueEmpty.hidden = queue.length > 0;
  clearBtn.disabled = !queue.some((e) => e.status !== 'processing');
  queueList.replaceChildren(...queue.map(queueRow));
}

function queueRow(entry) {
  const row = el('li', `queue-row compress-row is-${entry.status}`);
  row.dataset.entry = entry.id;

  const main = el('div', 'queue-main');
  const bar = el('div', 'queue-bar');
  bar.append(el('span', 'queue-bar-fill'));
  main.append(el('span', 'queue-name', entry.file.name), bar, el('span', 'queue-reason'));

  const actions = el('div', 'convert-actions');
  const { name } = entry.file;
  if (entry.status === 'failed' && !entry.final) {
    actions.append(button('Reintentar', 'btn-micro', `Reintentar ${name}`, () => {
      entry.status = 'pending';
      render();
      drain();
    }));
  }
  if (entry.status === 'processing') {
    if (entry.cancel) actions.append(button('Cancelar', 'btn-micro btn-muted', `Cancelar ${name}`, () => entry.cancel?.()));
  } else {
    actions.append(button('Quitar', 'btn-micro btn-muted', `Quitar ${name} de la cola`, () => drop((e) => e === entry)));
  }

  row.append(el('span', 'queue-ext', entry.ext || 'bin'), main, el('span', 'queue-num', formatBytes(entry.file.size)), actions);
  paintProgress(row, entry);
  return row;
}

// El progreso llega decenas de veces por segundo: se toca sólo la fila que
// avanza, sin reconstruir la lista.
function updateProgress(entry) {
  const row = queueList.querySelector(`[data-entry="${entry.id}"]`);
  if (row) paintProgress(row, entry);
}

function paintProgress(row, entry) {
  const real = entry.status === 'processing' && typeof entry.percent === 'number';
  row.classList.toggle('has-progress', real);
  row.querySelector('.queue-bar-fill').style.width = real ? `${entry.percent}%` : '';
  const line = row.querySelector('.queue-reason');
  const stage = entry.stage ?? 'Comprimiendo…';
  line.textContent = entry.status === 'pending' ? 'En cola…'
    : entry.status === 'failed' ? entry.reason
      : real ? `${stage} ${Math.round(entry.percent)}%` : stage;
}

function renderOutput() {
  const done = entries.filter((e) => e.status === 'done');
  output.hidden = done.length === 0;
  downloadAllBtn.disabled = done.length === 0;
  downloadAllBtn.textContent = done.length > 1 ? 'Descargar todo (.zip)' : 'Descargar';

  const before = done.reduce((s, e) => s + e.file.size, 0);
  const after = done.reduce((s, e) => s + e.result.blob.size, 0);
  outputTotal.textContent = done.length > 1 ? `Total: ${formatBytes(before)} → ${formatBytes(after)} (${deltaLabel(before, after)})` : '';

  outputBody.replaceChildren(...done.map((entry) => {
    const { file, result } = entry;
    const label = deltaLabel(file.size, result.blob.size);
    const tr = el('tr');
    const name = el('td');
    name.append(el('span', 'output-name', result.filename), el('span', 'output-note', result.note));
    const actions = el('td', 'num');
    const group = el('div', 'row-actions');
    group.append(
      button('Bajar', 'btn-row', `Descargar ${result.filename}`, () => triggerDownload(result.blob, result.filename)),
      button('Quitar', 'btn-row btn-muted', `Quitar ${result.filename} de la lista`, () => drop((e) => e === entry)),
    );
    actions.append(group);
    tr.append(
      name,
      el('td', 'num output-before', formatBytes(file.size)),
      el('td', 'num output-after', formatBytes(result.blob.size)),
      el('td', `num output-delta${label.startsWith('−') ? '' : ' is-flat'}`, label),
      actions,
    );
    return tr;
  }));
}

function renderLastPass() {
  const last = entries.filter((e) => e.status === 'done').pop();
  const before = last?.file.size;
  const after = last?.result.blob.size;
  const pct = before ? Math.min(99, Math.round((1 - after / before) * 100)) : 0;
  lastDelta.textContent = !last ? '—' : pct > 0 ? `−${pct}` : '0';
  lastUnit.hidden = !last;
  lastBefore.textContent = last ? formatBytes(before) : '—';
  lastAfter.textContent = last ? formatBytes(after) : '—';
}

render();
