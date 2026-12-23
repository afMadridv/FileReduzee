// Formatea bytes con el mismo criterio que el diseño: MB/GB con un decimal,
// KB redondeado a entero, bytes tal cual. (El diseño no contemplaba GB; se
// agregó porque un archivo real puede pasar el giga.)
export function formatBytes(bytes) {
  if (bytes >= 1073741824) return `${(bytes / 1073741824).toFixed(1)} GB`;
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

// Inserta un sufijo antes de la extensión: "foto.png" -> "foto-comprimido.png"
export function withSuffix(name, suffix) {
  const i = name.lastIndexOf('.');
  return i > -1 ? `${name.slice(0, i)}${suffix}${name.slice(i)}` : `${name}${suffix}`;
}

// Agrega un sufijo y, si se pide, cambia la extensión:
//   ("foto.png", "webp", "-comprimido") -> "foto-comprimido.webp"
//   ("foto.png", null,   "-comprimido") -> "foto-comprimido.png"
export function withExtension(name, ext, suffix = '') {
  const i = name.lastIndexOf('.');
  const base = i > -1 ? name.slice(0, i) : name;
  const current = i > -1 ? name.slice(i + 1) : '';
  const final = ext ?? current;
  return final ? `${base}${suffix}.${final}` : `${base}${suffix}`;
}

// Extensión en minúsculas, o '' si el archivo no tiene.
export function extensionOf(name) {
  return name.includes('.') ? name.split('.').pop().toLowerCase() : '';
}

// Dispara la descarga de un Blob con el nombre indicado.
export function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revocar en el mismo tick puede cancelar la descarga en Firefox y Safari,
  // sobre todo con varias seguidas ("Descargar todo").
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// "informe.pdf" repetido -> "informe (2).pdf": dentro de un ZIP, dos entradas
// con el mismo nombre se pisan.
function uniqueNames(items) {
  const used = new Set();
  return items.map(({ filename }) => {
    let name = filename;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = withSuffix(filename, ` (${n})`);
    used.add(name.toLowerCase());
    return name;
  });
}

// Uno se baja suelto; varios, en un solo ZIP (el navegador bloquea o pregunta
// por cada descarga cuando son muchas). Armar el ZIP duplica todo en memoria,
// así que arriba de 500 MB van sueltos.
export async function downloadAll(items, zipName) {
  const total = items.reduce((s, i) => s + i.blob.size, 0);
  if (items.length < 2 || total > 500 * 1048576) {
    items.forEach((i) => triggerDownload(i.blob, i.filename));
    return;
  }
  const { zip } = await import('fflate');
  const names = uniqueNames(items);
  const tree = {};
  for (const [i, item] of items.entries()) tree[names[i]] = new Uint8Array(await item.blob.arrayBuffer());
  const out = await new Promise((resolve, reject) => {
    zip(tree, { level: 0 }, (err, data) => (err ? reject(err) : resolve(data)));
  });
  triggerDownload(new Blob([out], { type: 'application/zip' }), zipName);
}
