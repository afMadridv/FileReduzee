// WMF y EMF (metarchivos de Windows) -> PNG.
//
// Ningún navegador los dibuja, y Word y PowerPoint los usan mucho: un gráfico
// pegado desde otro programa o un objeto incrustado suele quedar guardado así.
// En la gran mayoría de esos casos el metarchivo no tiene dibujo vectorial:
// es un mapa de bits (DIB) envuelto en un registro de "pegar imagen". Acá se
// busca ese registro y se saca el mapa de bits; el navegador sí sabe leer un
// BMP. Si el metarchivo es dibujo vectorial de verdad, devuelve null y quien
// llama lo marca como imagen no convertible.

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

// DIB (cabecera + paleta + píxeles) -> archivo BMP o, si el DIB ya trae un
// JPEG o PNG adentro, ese archivo tal cual.
function dibToFile(dib) {
  if (dib.length < 12) return null;
  const headerSize = u32(dib, 0);
  let bitCount;
  let compression = 0;
  let colors;
  let entry = 4;
  if (headerSize === 12) {
    bitCount = u16(dib, 10);
    colors = bitCount <= 8 ? 1 << bitCount : 0;
    entry = 3;
  } else if (headerSize >= 40 && dib.length >= 40) {
    bitCount = u16(dib, 14);
    compression = u32(dib, 16);
    colors = u32(dib, 32) || (bitCount <= 8 ? 1 << bitCount : 0);
  } else {
    return null;
  }

  const pixelsAt = headerSize + (headerSize === 40 && compression === 3 ? 12 : 0) + colors * entry;
  if (compression === 4) return { bytes: dib.subarray(pixelsAt), type: 'image/jpeg' };
  if (compression === 5) return { bytes: dib.subarray(pixelsAt), type: 'image/png' };

  const bmp = new Uint8Array(14 + dib.length);
  const view = new DataView(bmp.buffer);
  bmp[0] = 0x42; // 'B'
  bmp[1] = 0x4d; // 'M'
  view.setUint32(2, bmp.length, true);
  view.setUint32(10, 14 + pixelsAt, true);
  bmp.set(dib, 14);
  return { bytes: bmp, type: 'image/bmp' };
}

// Registros de WMF que llevan un DIB, y dónde empieza dentro del registro.
const WMF_DIB = {
  0x0b41: 26, // META_DIBSTRETCHBLT
  0x0f43: 28, // META_STRETCHDIB
  0x0940: 22, // META_DIBBITBLT
  0x0d33: 24, // META_SETDIBTODEV
};

function wmfBitmaps(b) {
  let off = u32(b, 0) === 0x9ac6cdd7 ? 22 : 0; // cabecera "placeable" opcional
  if (b.length < off + 18) return [];
  off += u16(b, off + 2) * 2;
  const out = [];
  while (off + 6 <= b.length) {
    const size = u32(b, off) * 2;
    const fn = u16(b, off + 4);
    if (size < 6 || fn === 0) break;
    const at = WMF_DIB[fn];
    // Los mismos registros existen sin mapa de bits (sólo una operación de
    // color); se reconocen porque son cortos.
    if (at && size > at + 40) out.push(b.subarray(off + at, Math.min(b.length, off + size)));
    off += size;
  }
  return out;
}

// Registros de EMF con mapa de bits: [desplazamiento de offBmi, de offBits].
const EMF_DIB = {
  0x51: [48, 56], // EMR_STRETCHDIBITS
  0x50: [48, 56], // EMR_SETDIBITSTODEVICE
  0x4c: [84, 92], // EMR_BITBLT
  0x4d: [84, 92], // EMR_STRETCHBLT
};

function emfBitmaps(b) {
  if (u32(b, 0) !== 1 || u32(b, 40) !== 0x464d4520) return []; // " EMF"
  const out = [];
  let off = 0;
  while (off + 8 <= b.length) {
    const type = u32(b, off);
    const size = u32(b, off + 4);
    if (size < 8 || off + size > b.length) break;
    const fields = EMF_DIB[type];
    if (fields && size > fields[1] + 8) {
      const offBmi = u32(b, off + fields[0]);
      const cbBmi = u32(b, off + fields[0] + 4);
      const offBits = u32(b, off + fields[1]);
      const cbBits = u32(b, off + fields[1] + 4);
      if (cbBmi && cbBits && offBmi + cbBmi <= size && offBits + cbBits <= size) {
        const dib = new Uint8Array(cbBmi + cbBits);
        dib.set(b.subarray(off + offBmi, off + offBmi + cbBmi), 0);
        dib.set(b.subarray(off + offBits, off + offBits + cbBits), cbBmi);
        out.push(dib);
      }
    }
    if (type === 14) break; // EMR_EOF
    off += size;
  }
  return out;
}

// Un EMF+ (el EMF de Office moderno) suele llevar la imagen original como
// PNG o JPEG completo dentro de un comentario.
function embeddedImage(b) {
  for (let i = 0; i + 8 < b.length; i++) {
    if (b[i] === 0x89 && b[i + 1] === 0x50 && b[i + 2] === 0x4e && b[i + 3] === 0x47 && b[i + 4] === 0x0d && b[i + 5] === 0x0a) {
      for (let j = i + 8; j + 8 <= b.length; j++) {
        if (b[j] === 0x49 && b[j + 1] === 0x45 && b[j + 2] === 0x4e && b[j + 3] === 0x44) {
          return { bytes: b.subarray(i, j + 8), type: 'image/png' };
        }
      }
      return null;
    }
  }
  return null;
}

// bytes del .wmf/.emf -> Blob PNG (o JPEG si ya venía así), o null.
export async function metafileToImage(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const isEmf = b.length > 44 && u32(b, 0) === 1 && u32(b, 40) === 0x464d4520;
  const dibs = isEmf ? emfBitmaps(b) : wmfBitmaps(b);

  // El mapa de bits más grande es la imagen; los chicos suelen ser máscaras.
  const candidates = dibs.map(dibToFile).filter(Boolean).sort((p, q) => q.bytes.length - p.bytes.length);
  const embedded = isEmf ? embeddedImage(b) : null;
  if (embedded) candidates.unshift(embedded);

  for (const c of candidates) {
    try {
      const bitmap = await createImageBitmap(new Blob([c.bytes], { type: c.type }));
      if (c.type !== 'image/bmp') {
        bitmap.close?.();
        return new Blob([c.bytes], { type: c.type });
      }
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext('2d').drawImage(bitmap, 0, 0);
      bitmap.close?.();
      return await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    } catch {
      // Ese candidato no decodifica; se prueba el siguiente.
    }
  }
  return null;
}
