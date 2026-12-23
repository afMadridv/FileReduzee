# Seguridad

FileReduzee no tiene servidor, base de datos ni cuentas: los archivos se
procesan en el navegador y nunca salen de él. Eso deja fuera buena parte de
los riesgos de una aplicación web. Los que quedan están cubiertos así.

## Reportar una vulnerabilidad

Por el reporte privado de GitHub: pestaña **Security → Report a
vulnerability** de este repositorio. No abrir un issue público.

## Lista de control, aplicada a este proyecto

Los 20 puntos habituales antes de publicar una app. Los que dependen de tener
servidor, usuarios o base de datos no aplican, y se dice por qué en vez de
fingir una medida.

| # | Punto | Estado | Cómo |
|---|---|---|---|
| 1 | Ocultar claves de API | No hay | El proyecto no usa ninguna. `.env*`, `*.pem` y `*.key` están en `.gitignore` por si algún día hace falta. |
| 2 | Secretos en el historial de Git | Revisado | Historial completo escaneado (claves de AWS, GitHub, OpenAI, Anthropic, Google, Slack, llaves privadas, JWT): cero hallazgos. |
| 3 | Clave pública para la base de datos | No aplica | No hay base de datos. |
| 4 | Row-Level Security | No aplica | No hay base de datos ni usuarios. |
| 5 | Cifrar datos sensibles | No aplica | No se guarda nada: ni servidor, ni `localStorage`, ni cookies. Los archivos viven en la memoria de la pestaña y desaparecen al cerrarla. |
| 6 | Forzar la autenticación | No aplica | Herramienta pública, sin cuentas. |
| 7 | Restringir el acceso a registros | No aplica | No hay registros de nadie. |
| 8 | Bloquear la manipulación de campos | No aplica | No hay estado en un servidor que un cliente pueda alterar. |
| 9 | Cookies de sesión | No aplica | No hay sesión ni cookies. |
| 10 | Hashear contraseñas | No aplica | No hay contraseñas. |
| 11 | Límite de peticiones | No aplica | No hay API. El sitio es estático, servido por la CDN de Vercel con su protección contra ataques de volumen. |
| 12 | Protección contra bots | No aplica | No hay formularios ni endpoints que abusar. |
| 13 | Consultas parametrizadas | No aplica | No hay consultas. |
| 14 | Validar la entrada | Sí | [`src/js/utils/guard.js`](src/js/utils/guard.js), antes de abrir cualquier archivo: tamaño máximo por tipo; el contenido real tiene que coincidir con la extensión; en DOCX, XLSX, PPTX y ODS se lee el índice del ZIP y se rechaza lo que declara más de 1 GB descomprimido (bombas de descompresión); en imágenes se leen las dimensiones de la cabecera y se rechaza lo que pasa de 100 megapíxeles. pdf.js no decodifica imágenes internas de más de 100 megapíxeles. Audio y vídeo, tope de 1 GB. |
| 15 | Sanitizar el contenido | Sí | Todo HTML (de un .html, un Markdown, un Word o reconstruido de un PDF) pasa por DOMPurify con lista cerrada, dentro de un `DOMParser`, nunca en la página: fuera scripts, eventos, enlaces `javascript:`, formularios, marcos y recursos que se carguen solos al abrir el resultado. pdf.js corre con `isEvalSupported: false`. En la interfaz, los nombres de archivo se escriben con `textContent`. |
| 16 | Restringir los archivos | Sí | El selector de la pestaña Convertir ofrece sólo formatos convertibles; lo que no coincide con lo que dice ser se rechaza con el motivo. Un SVG nunca sale como `.svg` suelto, que podría llevar scripts: en DOCX, PDF, Markdown e imágenes se pasa a PNG, y en HTML va dentro de `<img>`, donde el navegador no ejecuta nada. |
| 17 | Devolver sólo los datos necesarios | Sí | No hay API. La página no hace ningún pedido a terceros: las fuentes se sirven desde el propio sitio (antes venían de Google Fonts). |
| 18 | Cabeceras de seguridad | Sí | [`vercel.json`](vercel.json): CSP restrictiva (`default-src 'self'`; `wasm-unsafe-eval` sólo porque ffmpeg.wasm compila WebAssembly; sin `unsafe-eval`), HSTS, `nosniff`, `frame-ancestors 'none'` y `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP y CORP. `npm run preview` usa las mismas, para probarlas antes de desplegar. |
| 19 | Forzar HTTPS | Sí | Vercel responde 308 de HTTP a HTTPS; HSTS por dos años y `upgrade-insecure-requests` en la CSP. |
| 20 | Escanear las dependencias | Sí | `npm audit` en CI en cada push, en cada PR y una vez por semana ([`.github/workflows/seguridad.yml`](.github/workflows/seguridad.yml)); Dependabot semanal. Estado en diciembre de 2026: cero vulnerabilidades conocidas. |

## Para activar en GitHub

Dos protecciones gratuitas que se activan en **Settings → Code security** y
no se pueden configurar desde el repositorio:

- **Secret scanning** y **push protection**: bloquean un push que traiga una
  clave.
- **Dependabot alerts** y **security updates**: avisan y proponen el arreglo
  cuando se publica una vulnerabilidad en una dependencia.
