// Nivel de compresión, común a imágenes, PDF y documentos de Office (audio y
// vídeo tienen sus propios valores en media.js).
//
// maxSide sólo se aplica a imágenes que van DENTRO de un documento, donde el
// tamaño en la hoja lo fija el documento y no los píxeles: 2200 px a lo alto
// de una hoja A4 son ~190 ppp, nítido en pantalla y en papel. Una imagen
// suelta nunca cambia de resolución.
export const LEVELS = {
  equilibrado: { quality: 0.86, maxSide: 3000 },
  agresivo: { quality: 0.76, maxSide: 2200 },
};

export const levelOf = (name) => LEVELS[name] ?? LEVELS.agresivo;
