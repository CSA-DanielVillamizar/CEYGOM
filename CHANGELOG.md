# Registro de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). El proyecto aún no tiene versiones publicadas.

## [Sin publicar]

### Cambiado

- Ilustración técnica de línea por familia (`src/components/FamilyIllustration.astro`: bandeja, canaleta, soporte, gabinete eléctrico, multitoma y rack; trazo Grafito sobre gris RAL 7035 y cotas en rojo, sin cifras) en lugar de una foto de otro producto: las 36 fichas con imagen ilustrativa la muestran en el catálogo, el inicio y la página de producto. La etiqueta «Imagen ilustrativa» pasa a un chip debajo de la imagen, sin taparla. Dibujadas por el equipo web como propuesta; el equipo de marca puede reemplazarlas por las suyas sin tocar las páginas.
- Auditoría, segunda parte (títulos, catálogo e imágenes): los títulos de página quedan en 61 caracteres como máximo y no se repiten (el producto lleva su línea cuando cabe: `src/lib/seo.ts`, con prueba para los 50 productos); las descripciones de Empresa y Productos se acortan; en celular el catálogo es una grilla de dos columnas con tarjeta compacta (un solo «Agregar»; «Cotizar solo este» queda para pantallas de 640 px o más) y los chips de línea miden 44 px; las imágenes de tarjetas, inicio, producto y Empresa llevan `srcset` con tres tamaños y el visor ampliado de los renders declara sus dimensiones.
- Auditoría del sitio (30/11/2026), puntos de esfuerzo bajo: en celular la tabla de referencias de cada producto pasa a tarjetas (código con «Copiar», descripción, medidas, cantidad, «Agregar» y WhatsApp a la vista, sin desplazamiento horizontal); el botón de WhatsApp usa el verde `#25D366` con texto Grafito (8,9:1) en el botón flotante, la barra inferior, Contacto y el cotizador; el botón flotante va en `<aside>` y la barra inferior en `<nav>`; la lista de especificaciones deja el título fuera del `<dl>`; los títulos que reciben el foco por programa ya no dibujan recuadro; «consúltala» pasa a «consúltela» y una prueba (`src/data/tono.test.ts`) falla si reaparece cualquier tuteo; el pie tiene cuatro columnas (marca, Productos, Empresa, Contacto con WhatsApp y «Cómo llegar»); las miniaturas de los renders declaran su proporción real. axe: 0 violaciones en 116 vistas (58 páginas en escritorio y celular); Lighthouse accesibilidad 100.

### Añadido

- Generador de fichas técnicas con la nueva marca (`scripts/fichas/`, `npm run fichas:borradores`): una plantilla para los 50 productos, hecha desde los datos del catálogo, con marca de agua «BORRADOR · PARA REVISIÓN», y el paquete de revisión para el cliente (PDF unido y hoja de cálculo con «Dato actual», «Corrección» y «OK»). Es el primer entregable: **ninguna ficha nueva se publica ni se enlaza desde la web** hasta que el cliente la apruebe (`scripts/fichas/estado.json`, `docs/fichas.md`).
- Nueva página Empresa (`/empresa/`) que reemplaza misión, visión y objetivos de calidad: encabezado con ilustración técnica del rack con cotas, cifras del catálogo (misma función que el inicio, `src/lib/catalogTotals.ts`), quiénes somos, cómo trabajamos en 5 pasos, calidad (fichas técnicas), datos para inscribirnos como proveedor, y cierre. Los bloques que dependen del cliente (año de fundación, fotos de planta, RETIE y otras certificaciones, correo comercial, horario, documentos de proveedor, sectores) están ocultos hasta tener el dato y se encienden en `src/data/empresa.ts` (`docs/empresa-pendientes.md`). Datos estructurados `LocalBusiness` + `Organization` compartidos con el inicio (`src/lib/organization.ts`). La página se precarga para el modo sin conexión.
- `ALLOWED_ORIGIN` acepta varias direcciones separadas por coma (la de Azure y el dominio nuevo, con y sin `www`) en el cotizador y en PQRSF, para el periodo de transición del dominio. Una dirección mal escrita hace que la función responda error de configuración en vez de dejar pasar a cualquiera. La guía `docs/cambio-de-dominio.md` suma la validación TXT y el registro `ALIAS`/`A` del dominio raíz en Static Web Apps y una prueba completa de cotización y PQRSF tras el cambio.
- Página `/pqrsf/` (peticiones, quejas, reclamos, sugerencias, felicitaciones y solicitudes sobre datos personales) con radicado `PQRSF-AAAA-XXXXXX`, fecha máxima en días hábiles de Colombia, adjuntos, correo al solicitante y aviso interno. Función `POST /api/pqrsf` que reutiliza el webhook, la hoja, la carpeta privada y el correo del cotizador, con alerta diaria de vencimientos. Lo marcado por validar (correo del canal, responsable, horario, plazo interno, garantías, revisión del abogado) queda sin publicar en `src/data/pqrsf.ts` (ADR-0018, `docs/integraciones/pqrsf.md`). Enlaces desde el pie, Contacto, la política de datos y el correo de cotización.
- La imagen para compartir se entrega como JPEG (antes WebP, que WhatsApp y otras redes no leen siempre) y declara tipo y medidas (1200×630) en las etiquetas `og:image`.
- Entrega del equipo de marca: imagen para compartir diseñada (con logo A, puesta con `scripts/brand/set-share-image.mjs`; la B y la neutra quedan en `docs/marca/og/`), fuentes de Archivo al 118 de 10 KB cada una, borde de las tarjetas con el corte de 14 px y sin Plex Mono ni Plex Sans 500. Respuestas del equipo de marca en `docs/respuestas-rebrand.md`.
- Identidad de marca CEYGOM v1 (ADR-0017): logo nuevo en encabezado, pie, favicon, imagen para compartir, PDF y correo; colores, tipografías alojadas en el sitio (Archivo, IBM Plex Sans y Mono), botones con chaflán, fotos sobre gris RAL 7035, inicio con la promesa "Lo ve en 3D antes de que lo fabriquemos.", menú de celular en una línea con barra inferior (Cotizar, WhatsApp, Llamar), trato de usted en todo el sitio, teléfono (604) 444 6733 y NIT 900.456.873-5. El correo de confirmación sale también en HTML con el estilo de marca. Se retira el logo EMC. No se publica ninguna certificación. El logo se declara en un solo lugar (`src/data/brand.ts`), las fuentes de Archivo son dos instancias estáticas al ancho 118, las tarjetas de línea llevan borde de dos capas, las fotos van sobre tarjeta blanca y el service worker sube a v2 y precarga fuentes, estilos y logos.

- Sitio estático con Astro y Tailwind: inicio, productos, cotizador, empresa, contacto y 404.
- Cotizador multipasos (isla React) con varios productos, resumen en JSON y precarga por producto.
- Función `POST /api/quote` con validación Zod, referencia de cotización, webhook firmado opcional y enlace de WhatsApp.
- Configuración de Static Web Apps: redirecciones 301 de URLs heredadas, 404 real y cabeceras de seguridad.
- Flujo de GitHub Actions para pruebas y despliegue.
- Documentación: ADR, épicas, historias de usuario, guía de contribución y plantillas de PR e issues.

- Datos fiscales en el cotizador: tipo de persona (natural o jurídica), NIT con dígito de verificación o cédula, código CIIU y responsabilidades fiscales, con adjunto opcional del RUT (PDF, JPG o PNG, hasta 5 MB). La API valida el archivo y lo reenvía al webhook; el receptor de ejemplo lo guarda en Drive (ADR-0011, ADR-0012, HU-11).
- El campo opcional `company` del contacto pasa a `businessName`.
- Guía de instalación del receptor de Google Apps Script (`docs/integraciones/google-apps-script.md`) y documentación de `LEADS_WEBHOOK_URL` en el README. El receptor guarda el RUT en una subcarpeta de Drive por cotización y devuelve los errores en el cuerpo JSON.
- El webhook de leads solo se usa por HTTPS, un rechazo `{"ok":false}` del destino cuenta como no entregado, y los fallos quedan como advertencia en el registro con la referencia.
- Página `/privacidad/` con la política de tratamiento de datos personales (Ley 1581 de 2012), enlazada desde el cotizador y el pie de página.
- Documentación del webhook de leads y receptor de Google Apps Script para registrar solicitudes en una hoja de cálculo.

- Catálogo con 49 productos (ADR-0013): una página por producto con foto, referencias leídas de la ficha técnica, ficha en PDF y datos estructurados; mapa del sitio y `robots.txt` generados. Fotos que no son del producto exacto marcadas como "Imagen ilustrativa". Lista de datos pendientes por producto en `docs/catalogo/pendientes.md`.
- Control de presupuesto (`npm run budget`, en el CI) y documento de costos (`docs/finops.md`).
- Aviso por correo de cada cotización (propiedad `NOTIFY_EMAIL` del receptor), sin datos fiscales, y tope diario de archivos RUT guardados (`MAX_RUT_PER_DAY`). Con el tope alcanzado el lead se guarda sin archivo y el cliente ve el aviso de enviar el RUT por WhatsApp.
- `POST /api/quote` exige que `Origin` coincida con `ALLOWED_ORIGIN` cuando está configurado (antes aceptaba peticiones sin `Origin`).

- Identidad e inicio: logo de la empresa, favicon, imagen para compartir en todas las páginas, fotos de producto en el inicio y en las tarjetas de categoría, cifras calculadas desde los datos (369 referencias, 49 productos, 44 fichas), datos estructurados `LocalBusiness` y buscador en la portada. El botón de WhatsApp ya no tapa el pie de página (HU-14).
- Acuse de recibo por correo al cliente con su referencia y productos, sin datos fiscales ni enlace al RUT; con topes diarios, tope por dirección, reserva de cuota e interruptor (`CUSTOMER_ACK`). La política de datos declara la finalidad y la pantalla de éxito lo anuncia (HU-15, ADR-0015). Pruebas del receptor en `api/quote/apps-script.test.ts`.
- Fichas de producto: botón "Consultar disponibilidad por WhatsApp" del producto y de cada referencia (con el código ya escrito y sin datos personales), botón "Copiar" de la referencia, columna de código fija en las tablas al desplazarlas en el móvil y controles de 44 px. "Mi cotización" se puede guardar como PDF desde el diálogo de impresión, con el membrete de la empresa y sin precios ni datos personales (sin librerías nuevas).
- Datos técnicos leídos de las fichas: material, acabado (galvanizado o pintura electrostática en polvo) y tabla de colores en 43 de 44 productos, y medidas por referencia (altura, ancho, longitud, calibre, capacidad) en 9 productos y 88 referencias, solo donde la tabla del PDF se lee con certeza. La ficha del producto los muestra y el catálogo se puede filtrar por acabado. El resto queda como pendiente en `docs/catalogo/pendientes.md`.
- Anexo técnico en el PDF de "Mi cotización": material, acabado, colores, ficha y medidas de cada producto y referencia pedida, tomados de las fichas. Modo sin conexión: lo ya visitado (páginas, fichas PDF, la lista) sigue disponible sin internet, con página `/sin-conexion/` y aviso al perder la señal (ADR-0016).
- Buscador y filtros del catálogo por código de referencia, nombre y categoría, con índice estático que solo se descarga al buscar (HU-13, ADR-0014).
- Lista de cotización ("Mi cotización"): agregar productos y referencias específicas con cantidad desde el catálogo y continuar al cotizador con todo precargado. Campo opcional `reference` por ítem en la solicitud, el webhook, WhatsApp y el aviso por correo (HU-12, ADR-0014).
- El control de presupuesto del CI ahora también limita el JavaScript del inicio, del catálogo y de la lista, y el tamaño del índice del buscador.

- Razón social (Electro Metálicas Ceygom S.A.S.) y NIT (900456873-5) en la política de datos, el pie de página y los datos estructurados del inicio, con una prueba que valida el dígito de verificación.

### Desplegado

- Receptor de Google Apps Script en la cuenta de la empresa y `LEADS_WEBHOOK_URL` configurada en producción. Verificado con un PDF de 5 MB: fila completa en la hoja y archivo en su subcarpeta de Drive.
- Primer despliegue a producción en Azure Static Web Apps (plan Free, Central US). Verificadas las páginas, las redirecciones, el 404, las cabeceras y el endpoint `POST /api/quote`.

### Corregido

- El registro de un fallo del webhook ya no depende del tipo del error lanzado; la respuesta con la referencia y el enlace de WhatsApp se mantiene.
- Etiquetas de acabado del cotizador con mayúscula y tilde.
