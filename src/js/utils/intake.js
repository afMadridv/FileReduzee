// Entrada de archivos, igual para las dos pestañas: clic, teclado, soltar en
// cualquier parte de la página y pegar (una captura de pantalla, por ejemplo).

const intakes = [];
const active = () => intakes.find((i) => !i.panel.hidden);
const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');

export function setupIntake({ dropzone, input, onFiles }) {
  const panel = dropzone.closest('[role="tabpanel"]');
  intakes.push({ panel, dropzone, onFiles });

  dropzone.addEventListener('click', () => input.click());
  // El clic que abre el selector sube hasta la zona y lo abriría de nuevo.
  input.addEventListener('click', (e) => e.stopPropagation());
  dropzone.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    input.click();
  });
  input.addEventListener('change', () => {
    onFiles([...input.files]);
    input.value = '';
  });
}

// Sin esto, soltar un archivo un centímetro afuera del recuadro hace que el
// navegador lo abra en lugar de la página, y se pierde todo lo hecho.
let depth = 0;
const mark = (on) => intakes.forEach((i) => i.dropzone.classList.toggle('is-dragging', on && i === active()));

window.addEventListener('dragenter', (e) => {
  if (!hasFiles(e)) return;
  depth++;
  mark(true);
});
window.addEventListener('dragleave', (e) => {
  if (!hasFiles(e)) return;
  depth = Math.max(0, depth - 1);
  if (!depth) mark(false);
});
window.addEventListener('dragover', (e) => {
  if (hasFiles(e)) e.preventDefault();
});
window.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  depth = 0;
  mark(false);
  active()?.onFiles([...e.dataTransfer.files]);
});
window.addEventListener('paste', (e) => {
  const files = [...(e.clipboardData?.files ?? [])];
  if (!files.length) return;
  e.preventDefault();
  active()?.onFiles(files);
});
