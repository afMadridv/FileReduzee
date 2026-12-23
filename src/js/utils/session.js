// Estado que comparten las dos pestañas: anuncios para lectores de pantalla y
// aviso antes de cerrar con un trabajo a medias.

const live = document.getElementById('live');
export function announce(text) {
  live.textContent = text;
}

let working = 0;
export function busy(on) {
  working += on ? 1 : -1;
}
window.addEventListener('beforeunload', (e) => {
  if (working > 0) e.preventDefault();
});
