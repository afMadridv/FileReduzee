# FileReduzee: video de presentación (9:16 y 16:9)

Un solo guion y dos salidas, generadas con Remotion: `Vertical` (1080×1920,
para Reels, Shorts, TikTok y LinkedIn en el celular) y `Horizontal`
(1920×1080, para el portafolio web y YouTube). Dura **65,8 s a 30 fps**.

## 1. Lo que hay que contar

FileReduzee comprime y convierte archivos **dentro del navegador**: no tiene
servidor, no pide cuenta y el archivo nunca sale del equipo. Tiene dos
pestañas:

- **Comprimir.** Se sueltan archivos y se procesan en cola, uno por uno. Para
  imágenes compite WebP contra el formato original y gana el más chico. Los
  PDF se optimizan sin pérdida. Audio y vídeo pasan por ffmpeg.wasm, con dos
  niveles: Equilibrado y Agresivo. **Nunca entrega un archivo más grande que
  el original.**
- **Convertir.** Más de 30 formatos de entrada: documentos, imágenes, hojas de
  cálculo, audio y vídeo. Lo más vistoso es PDF → DOCX, que **reconstruye las
  tablas** (celdas combinadas, rellenos, logo y firmas en su lugar).
- **Por debajo.** Antes de abrir un archivo lo revisa (extensión falsa, bombas
  ZIP y de píxeles), limpia el HTML con DOMPurify y el sitio tiene CSP
  estricta.

**Propuesta de valor, en una línea:** *Comprime y convierte. Sin subir nada.*

**Arco del video:** problema (el archivo no entra) → producto → prueba en la
interfaz real → por qué confiar → amplitud → llamada a la acción.

## 2. Estilo

- Usa el mismo diseño de la app ("Nocturne"): fondo `#0e1018`, violeta
  `#9184d9`, Inter y JetBrains Mono, rejilla y trama diagonal. El video tiene
  que verse como el producto.
- Los gráficos animados (contadores, barras, tarjetas flotantes) explican.
  Las grabaciones reales demuestran. Siempre hay una grabación o una
  animación en pantalla, nunca dos compitiendo.
- **Vertical:** todo apilado. Título arriba, celular al centro, tarjetas
  debajo. Lo importante va entre los 250 y los 1500 px de alto (zona segura
  de Reels y Shorts).
- **Horizontal:** lado a lado. La grabación de escritorio en un marco de
  navegador a la izquierda y las tarjetas a la derecha.
- Transiciones: en vertical se desliza hacia arriba, el gesto de un feed. En
  horizontal se desliza de derecha a izquierda. Cada transición dura 0,6 s.

## 3. Guion segundo a segundo

Los tiempos son los del video final, con las transiciones ya descontadas.
Las cifras salen de mediciones reales con la app (ver sección 7).

### 0:00–0:04 · Gancho (`S1Gancho`)

| Seg. | Qué pasa | Vertical 9:16 | Horizontal 16:9 |
|---|---|---|---|
| 0,0–1,3 | Ícono de archivo y contador que sube a **48 MB**; debajo, `video-whatsapp.mp4` | Ícono y número grandes en el centro | Igual, centrado y más ancho |
| 1,0–2,0 | Una barra se llena y pasa la marca de **límite 25 MB**; el tramo excedido sale en rojo | Barra de 860 px | Barra de 900 px |
| 2,0–2,5 | El archivo tiembla | — | — |
| 2,1–4,0 | Aviso: **"No se pudo adjuntar · El archivo supera el límite de 25 MB"** | Aviso de ancho completo, cae desde arriba | Aviso de 760 px, centrado |

### 0:03–0:08 · Marca (`S2Marca`)

| Seg. | Qué pasa | Vertical | Horizontal |
|---|---|---|---|
| 0,1–1,0 | **FILEREDUZEE** sube letra por letra ("FILE" en blanco, "REDUZEE" en violeta) | 128 px | 170 px |
| 1,0–2,3 | Una línea con degradado se dibuja debajo | 80 % del ancho | 60 % del ancho |
| 1,8 | **"Comprime y convierte. Sin subir nada."** | — | — |
| 1,3 | Etiqueta **"v0.6 · wasm · todo ocurre en tu navegador"**, con punto verde | — | — |

Toda la escena hace un zoom lento de 1 a 1,05.

### 0:08–0:20 · Comprimir, interfaz real (`S3Comprimir`)

**Vertical:** título "Suelta. **Listo.**", celular con la grabación móvil
(50 % del alto) y debajo una tarjeta a la vez.

**Horizontal:** navegador de 1180 px girado –4° con la grabación de
escritorio; a la derecha, el título y las cuatro tarjetas apiladas.

| Seg. de la escena | Grabación (ver guía C1) | Tarjeta flotante |
|---|---|---|
| 0–1 | Pestaña Comprimir vacía. "Reduce / Tu Archivo" | — |
| 1–2 | Se arrastran 3 archivos a la zona de soltar, que se ilumina | — |
| 2–3,7 | `presentacion.png` se procesa y termina: **−86 %** | **PNG −86 %** · misma resolución |
| 3,7–5,3 | `formulario.pdf`: −3 % | **PDF sin pérdida** · fuera metadatos |
| 5,3–6,9 | `video-whatsapp.mp4`: "Recodificando vídeo…" y termina en **−54 %** | **Vídeo −54 %** · ffmpeg en el navegador |
| 8,7–13 | "Porcentaje de reducción" grande y tabla de resultados con "Bajar" | **Nunca más grande** · si no mejora, devuelve el original |

### 0:20–0:28 · Privacidad (`S4Privacidad`)

| Seg. | Qué pasa | Vertical | Horizontal |
|---|---|---|---|
| 0–0,7 | Nube y archivo con candado | Título arriba, animación al centro, contadores abajo | Título y contadores a la izquierda, animación a la derecha |
| 0,7–1,8 | El archivo sube hacia la nube | — | — |
| 1,8–2,7 | La nube se pone roja con una ✕ y el archivo vuelve abajo | — | — |
| 2,8–4 | Contadores: **0** bytes subidos · **0** servidores · **0** pedidos a terceros | — | — |
| 4,7 | Etiquetas: WebAssembly · ffmpeg.wasm · pdf.js · sin cuentas · sin cookies | — | — |

### 0:28–0:43 · Convertir, interfaz real (`S5Convertir`)

Título: "PDF a Word, **con sus tablas.**"

| Seg. de la escena | Grabación (guías C2 y C3) | Vertical | Horizontal |
|---|---|---|---|
| 0–1,5 | Pestaña Convertir; se suelta `formulario-contratista.pdf` | Celular centrado | Navegador de 1100 px |
| 2–3,3 | Se abre el selector: DOCX · editable, TXT, MD, HTML, PNG… | — | — |
| 3,7–5,7 | "Convertir" → "Analizando página 1 de 1…" → **Listo: DOCX · editable** | — | — |
| 6–7,3 | Fila de salida: "Texto con su formato, 1 tabla y 3 imágenes…" · 27 KB · Bajar | — | — |
| 7,3–8,3 | Entra la ventana del documento abierto | El celular se desvanece y queda el documento | El navegador se achica y corre a la izquierda; el documento entra desde la derecha, superpuesto |
| 8,3–16 | El documento: logo, barra azul, grises, filas numeradas, columna combinada. La tabla se arma celda por celda | Debajo, cuatro etiquetas en fila | A la derecha, las mismas etiquetas apiladas |

Etiquetas: Tablas reales · Celdas combinadas · Logo y firmas en su lugar ·
Misma hoja y márgenes.

### 0:43–0:51 · Formatos (`S6Formatos`)

| Seg. | Qué pasa | Vertical | Horizontal |
|---|---|---|---|
| 0–2,3 | Título "De casi cualquier formato, **a otro.**" y contador grande que llega a **29** formatos de entrada | Título y contador apilados | Título a la izquierda, contador a la derecha |
| 0,7–3 | Cuatro tarjetas por familia (Documentos, Imágenes, Hojas, Audio y vídeo) con sus formatos, cada familia en su color | Una columna | Grilla de 2 × 2 |
| 2,7–9 | Carrusel en grande: PDF → DOCX, DOCX → PDF, MD → PDF, PNG → ICO, CSV → XLSX, MP4 → MP3… (una cada 0,6 s) | Centrado | Debajo del título |

### 0:51–0:58 · Seguridad (`S7Escudos`)

Escudo verde y título "Revisa cada archivo **antes de abrirlo.**". Entran
cuatro avisos de rechazo, uno cada 0,7 s:

- Extensión falsa
- Bomba ZIP de 4 GB
- Bomba de píxeles de 50 000 × 50 000
- HTML hostil

Al final, en tipografía mono: "CSP estricta · DOMPurify · npm audit en cada
push".

En vertical va escudo y título arriba y los avisos debajo, a ancho completo.
En horizontal, título a la izquierda y avisos a la derecha.

### 0:58–1:06 · Cierre (`S8Cierre`)

| Seg. | Qué pasa |
|---|---|
| 0,1 | **"Gratis. Sin cuenta. Sin subir nada."** ("Sin subir nada" en violeta) |
| 0,7 | Botón violeta con brillo que late: **filereduzee.vercel.app** |
| 1,3 | "Desarrollado por Andres Madrid · andresmadrid.vercel.app" |
| 7–8 | Fundido a negro, para que el bucle de Reels y Shorts corte limpio |

Es el mismo cierre en los dos formatos; en vertical el texto es un poco más
chico.

## 4. Implementación

```
FileReduzee/video/
  src/
    index.ts            registerRoot
    Root.tsx            composiciones Vertical (1080×1920) y Horizontal (1920×1080)
    Video.tsx           guion: escenas, duraciones y transiciones (TransitionSeries)
    theme.ts            colores y fuentes de la app
    data.ts             textos, cifras y la tabla de grabaciones (CLIPS)
    lib/anim.ts         useLayout (vertical u horizontal), resortes, contadores
    components/
      Clip.tsx          grabación real si existe; si no, la interfaz recreada
      mocks.tsx         Comprimir, Convertir y documento recreados en código
      devices.tsx       marco de navegador (1440×900) y de celular (390×844)
      ui.tsx            fondo, títulos, íconos, barras y avisos flotantes
    scenes/S1…S8        una escena por bloque del guion
  public/grabaciones/   acá van los .mp4 grabados
```

**Un guion, dos formatos.** `FileReduzeeVideo` recibe `vertical`. Cada escena
llama a `useLayout()` y decide la disposición: en vertical apila y usa
`<Phone>`, en horizontal pone lado a lado y usa `<Browser>`. Los tiempos son
los mismos en los dos: un ajuste de ritmo se hace una sola vez.

**Grabaciones intercambiables.** `<Clip id="comprimirH" fallback={…}>` muestra
`public/grabaciones/comprimir-escritorio.mp4` si en `data.ts` está
`listo: true`; si no, la interfaz recreada en `mocks.tsx`. Por eso el video
ya se puede renderizar completo sin grabar nada, y cada grabación entra sin
tocar las escenas. `desde` recorta el inicio del clip (en frames) para
alinearlo con las tarjetas flotantes.

**Comandos:**

```bash
npm install
npm run studio
npm run render
```

`npm run studio` abre la vista previa; ahí se elige `Vertical` u
`Horizontal`. `npm run render` saca los dos MP4 a `out/`. Para uno solo:
`npm run render:vertical` o `npm run render:horizontal`. `npm run miniatura`
saca una portada PNG.

**Otras opciones, si no se quiere Remotion:**

- **Editor de video (CapCut, Premiere o DaVinci Resolve):** se graba igual y
  se arman dos líneas de tiempo. Es más rápido la primera vez, pero cada
  cambio hay que hacerlo dos veces y las cifras se escriben a mano.
- **Motion Canvas:** misma idea que Remotion, también por código, pero con
  menos soporte para insertar video.

Remotion conviene acá porque la interfaz ya es web: los textos y las cifras
viven en `data.ts` y un cambio se aplica a los dos formatos.

## 5. Guía de grabación

### Preparación

1. **Navegador limpio:** perfil nuevo de Chrome, sin extensiones ni
   marcadores, zoom al 100 %. Abre https://filereduzee.vercel.app.
2. **Escritorio (16:9):** ventana de **1440×900** (proporción 16:10, la del
   marco de navegador del video). Graba sólo el área de la página, sin la
   barra del navegador: el video dibuja la suya.
3. **Celular (9:16):** en Chrome, DevTools → modo dispositivo → **390×844**
   (iPhone 14) a escala 100 %. Graba sólo el área de la página. Así la app
   muestra su diseño móvil (≤ 900 px) y encaja exacto en el marco de celular.
4. **Grabador:** OBS con lienzo del tamaño exacto (1440×900 o 780×1688, el
   doble para que se vea nítido), 30 fps, MP4 en H.264. Desactiva el cursor
   grande y los clics resaltados: los gestos los marcan las animaciones.
5. **Archivos de demo** en una carpeta del escritorio, con estos nombres:
   - `presentacion.png`: una captura grande, de unos 4–5 MB.
   - `formulario.pdf`: un PDF chico de texto.
   - `video-whatsapp.mp4`: un video corto de celular. Que dure poco: en la
     app tarda en recodificar, y la espera se recorta después.
   - `formulario-contratista.pdf`: un formulario con logo, tablas, celdas
     grises y firmas.

   Usa archivos sin datos personales: el video va a ser público.

### Clips a grabar

**C1 · Comprimir** (`comprimir-escritorio.mp4` y `comprimir-celular.mp4`, unos
14 s, en los dos formatos).

1. Empieza con la pestaña Comprimir vacía y **Agresivo** activo. Quieto 1 s.
2. Arrastra los 3 archivos juntos a la zona de soltar. En el celular,
   tócala y elígelos.
3. Deja correr la cola sin tocar nada: la barra de cada fila, "Recodificando
   vídeo…" y el porcentaje grande cambiando.
4. Cuando terminen, quédate 2 s en la tabla de resultados.
5. Recorta la espera del vídeo para que cada archivo termine cerca de los
   segundos 3,7 / 5,3 / 6,9 de la escena. Si queda corrido, ajusta `desde`.

**C2 · Convertir** (`convertir-escritorio.mp4` y `convertir-celular.mp4`,
unos 8 s, en los dos formatos).

1. Pasa a la pestaña **Convertir** con un clic visible en la pestaña.
2. Suelta `formulario-contratista.pdf`.
3. Abre el selector de formato, quédate 1 s sobre "DOCX · editable" y
   elígelo.
4. Pulsa **Convertir**. Graba "Analizando página…" y "Listo".
5. Quédate 1,5 s en la fila de salida (nombre, nota, 27 KB, Bajar).

**C3 · El resultado** (`word-resultado.mp4`, unos 8 s, una sola vez; se usa
en los dos formatos).

1. Abre el `.docx` descargado en Word, con zoom de página completa y una
   ventana con proporción 7:9 (por ejemplo, 700×900).
2. Haz un paneo lento: logo y barra azul, celdas grises, filas numeradas,
   columna "RECUERDE…" y firmas.
3. Haz clic en una celda y escribe un nombre: demuestra que es editable.

**C4 (opcional) · Formatos.** En Convertir, suelta un .md, un .csv, un .png y
un .mp4 juntos y abre el selector de cada uno. Sirve para reemplazar el
carrusel de la escena 6 si prefieres interfaz real.

**C5 (opcional) · Seguridad.** Renombra un .txt a `.pdf` y suéltalo: graba
la fila en gris con "dice ser .pdf pero por dentro es un archivo de texto".
Sirve como inserto en la escena 7.

### Al terminar de grabar

1. Copia los `.mp4` a `public/grabaciones/` con los nombres de `data.ts`.
2. En `data.ts` pon `listo: true` en cada clip que ya esté.
3. Corre `npm run studio` y revisa que las tarjetas flotantes caigan cuando
   termina cada archivo. Si no, ajusta `desde`.
4. Corre `npm run render`.

## 6. Publicación

| Destino | Archivo | Detalle |
|---|---|---|
| Reels, Shorts, TikTok | `filereduzee-9x16.mp4` | Sin texto propio de la plataforma encima: la zona segura ya está respetada |
| LinkedIn en el celular | `filereduzee-9x16.mp4` | Primer comentario con el enlace |
| Portafolio web | `filereduzee-16x9.mp4` | `autoplay muted loop playsinline`; portada con `npm run miniatura` |
| YouTube | `filereduzee-16x9.mp4` | Capítulos: 0:00 Problema · 0:08 Comprimir · 0:20 Privacidad · 0:28 Convertir · 0:43 Formatos · 0:51 Seguridad |

El video no lleva voz en off: se entiende sin sonido, que es como se ven la
mayoría de los Reels. Si quieres música, agrega `<Audio src={staticFile('musica.mp3')} />`
en `Video.tsx`.

## 7. De dónde sale cada cifra

- **−86 % en PNG y −54 % en vídeo:** pruebas reales en la pestaña Comprimir.
  Los tamaños exactos (4,8 MB → 672 KB, 48 MB → 22 MB) son de ejemplo:
  cámbialos en `data.ts` por los de tus archivos de demo.
- **PDF de 97 KB a 94 KB (−3 %):** prueba real con el formulario.
- **27 KB del DOCX y "1 tabla y 3 imágenes":** prueba real de PDF → DOCX con
  el formulario.
- **29 formatos:** los que muestran las tarjetas de la escena 6. La app
  acepta algunos más (AVI, M4V, AAC, OPUS); súmalos si quieres el número
  completo.
- **Rechazos:** son los mensajes reales de `utils/guard.js`, probados con
  archivos hechos a propósito.
