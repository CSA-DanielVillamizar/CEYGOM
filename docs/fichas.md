# Fichas técnicas con la nueva marca

Especificación del equipo de marca (v1, 29/11/2026). **Primer entregable: los borradores de los 50 productos con marca de agua y la hoja de revisión para el cliente.** Ninguna ficha nueva se publica ni se enlaza desde la web hasta que el cliente la apruebe; mientras tanto el sitio sigue con las fichas anteriores (`/fichas/<línea>/<producto>.pdf`).

## Generar los borradores

```powershell
npm run fichas:borradores        # equivale a: node scripts/fichas/build.mjs --out build/fichas
```

Necesita Chrome o Edge (o `CHROME_PATH`) y `pip install pypdf openpyxl`. Tarda unos tres minutos. Escribe en `build/fichas/` (ignorado por git, **nunca** en `public/`):

| Archivo | Qué es |
|---|---|
| `borradores/<producto>.pdf` | Cada borrador, con título "Ficha técnica · [producto]", autor "Electro Metálicas Ceygom S.A.S." e idioma `es-CO` |
| `Paquete-revision-fichas.pdf` | Portada + los 50 borradores, con marcadores, para el cliente |
| `Hoja-revision-fichas.xlsx` | La hoja de revisión (abajo) |
| `modelos.json` | Lo que dice cada ficha, campo por campo, con su fuente |

## Cómo se construye

- `scripts/fichas/model.mjs`: arma el modelo de cada ficha **desde los mismos datos que las páginas de producto** (`packages/shared/catalog*.ts`, `src/data/legal.ts`). Cada campo lleva su `fuente` y un indicador `verificado`.
- `scripts/fichas/template.mjs`: plantilla HTML con CSS de impresión (carta vertical, banda grafito, foto, especificaciones, tabla de referencias, recuadro "A medida" con QR, pie rojo). Logo desde `src/data/brand.ts` (si el cliente elige el logo B, se regeneran todas); NIT, dirección y teléfono desde `LEGAL`. Texto real, fuentes incrustadas (Archivo, IBM Plex Sans y Mono).
- `scripts/fichas/paquete.py`: metadatos, paquete unido y hoja de revisión.
- `scripts/fichas/estado.json`: estado de revisión por producto (`revision`, `fechaRevision`, `revisadoPor`, `aprobada`). **Todas en `false`.**

**Regla de los datos:** una fila sin dato no se muestra (no se inventa nada). Un borrador imprime lo que tenemos, con su fuente, para que el cliente lo revise; **una ficha final solo imprime campos `verificado`**. Hoy ninguno está verificado, así que el generador solo produce borradores.

## La hoja de revisión (`Hoja-revision-fichas.xlsx`)

- **Instrucciones**: cómo corregir.
- **Campos**: una fila por dato (13 campos × 50 productos): «Dato actual», «Fuente», «Corrección» y «OK» (Sí/No).
- **Referencias**: una fila por referencia (365): descripción y medidas actuales, «Corrección» y «OK».
- **Productos**: una fila por producto: línea, número de referencias, tipo de imagen, si tenía ficha anterior, «Ficha aprobada», iniciales, fecha y comentarios.

## La imagen de cada ficha

Una ficha nunca muestra la imagen de otro producto. Va en el mismo orden que la web (`pickPhoto` en `model.mjs`, igual a `visualFor` de `src/lib/productImages.ts`):

1. **Foto real recortada**, si existe (`src/assets/recortes/<foto>.png`, entrega de fotos de marca).
2. **Imagen de su propia ficha de 2009–2011** (`scripts/fichas/imagenes-fichas/<slug>.png`, entrega `imagenes-fichas`; se prepara con `node scripts/fichas/imagenes-fichas/preparar.mjs <carpeta>`: PNG transparente recortado al producto).
3. **Dibujo de su familia** (`scripts/fichas/familias/<familia>.svg`) con la etiqueta «Imagen ilustrativa». Solo aplica a curva horizontal 90° (bandeja) y rack abierto de pared.

Se usan los PNG transparentes sobre el blanco de la hoja (no los JPG con fondo gris RAL) y la imagen ocupa más alto cuanto menos filas tiene la tabla (entre 36 y 105 mm). `scripts/fichas/renders/index.json` queda vacío: un render 3D solo entra si una entrada lo pide, con la leyenda «Render ilustrativo, medidas según ficha». En `modelos.json`, `photo` trae `kind` (`foto`, `ficha`, `render`, `dibujo`), `file` e `illustrative` (solo `true` en `dibujo`).

## Medidas de las referencias

Los dibujos de las fichas llevan cotas (A, H, L), así que la tabla trae esos valores. Donde el catálogo no tiene columnas de medida, se leen de la ficha de 2009–2011 (`public/fichas/…`):

1. `python scripts/fichas/medidas/extraer-medidas.py` lee la tabla de cada PDF y pone cada valor en la columna bajo la que está impreso (`crudo.json`). Una celda en blanco queda vacía; no se rellena.
2. `node scripts/fichas/medidas/unir-medidas.mjs` cruza esas filas con las referencias del catálogo y escribe `medidas.json` (fuente «ficha 2009–2011», `verified: false`). Donde el catálogo no tiene referencias, se usan las filas de la ficha.
3. Las celdas que la ficha no trae salen como «—» en el PDF y se listan en la pestaña «Medidas por confirmar» de la hoja de revisión.

Las 8 fichas cuyo catálogo ya tenía columnas de medida conservan las del catálogo. Las fichas de Equipo de medida y protección, Gabinetes de contadores y ML de protección no traen medidas (dependen del cliente y de los circuitos).

## Publicadas en el sitio

Por decisión de 05/12/2026 las 50 fichas están **publicadas para la revisión del cliente**: el cliente las ve en el sitio y dice qué cambiar. Siguen **sin aprobar** (`aprobada: false` en `estado.json`; `publicada` guarda la fecha).

```powershell
npm run fichas:publicar          # equivale a: node scripts/fichas/publicar.mjs [--qr <dirección>]
```

- Construye las 50 fichas en modo `publicada`: los mismos datos que el borrador, **sin marca de agua** y con pie «[FT-MYV-xx ·] Rev. 02 · fecha». `publicar.py` pone el título y el idioma y se detiene si queda texto de borrador.
- Las copia a `public/fichas/<línea>/<producto>.pdf`, la dirección que ya usaban la página de producto y los enlaces viejos (`scripts/legacy-redirects.mjs`), y actualiza el tamaño que muestra la página en `packages/shared/catalog-details.ts`. Los 5 productos que no tenían ficha (gabinete de gas, gabinete de incendio, bandeja de fibra óptica, multitoma grado hospitalario y rack abierto de pared) ya la tienen.
- **Revisión:** la ficha de 2009–2011 era la versión 01 de su documento (código FT-MYV-xx, que se conserva); la publicada es la **02**. Los 5 productos sin documento anterior empiezan en 01.
- **Fichas anteriores:** quedan en `docs/fichas-2009-2011/` (ya no están en `public/`). De ahí salen las medidas (`scripts/fichas/medidas/`). `npm run catalog:import` borra `public/fichas`: no volver a correrlo sin antes mover las fichas nuevas.
- **QR:** apunta al sitio que funciona hoy (la dirección de Azure) y el pie imprime el dominio de la marca. **Al cambiar el dominio hay que volver a publicar** con la dirección nueva: `npm run fichas:publicar -- --qr https://electrometalicasceygom.com` (paso en `docs/cambio-de-dominio.md`).
- **Cambios que pida el cliente:** se corrigen en los datos (catálogo, `scripts/fichas/medidas/`, imágenes), se vuelve a correr `fichas:publicar` y se une el PR. Cuando el cliente apruebe una ficha, se llena `revisadoPor` y `fechaRevision` en `estado.json` y el pie la muestra como revisada.
- **Qué no sale en las fichas** mientras el cliente no lo confirme (igual que en los borradores): lo que está marcado por validar, la certificación RETIE, tolerancias, carga máxima y advertencias de seguridad. Las medidas leídas de las fichas viejas salen como están en ellas; donde la ficha vieja no las trae, la celda dice «—» y la lista está en la hoja de revisión.

## Qué falta para el siguiente paso

1. El cliente revisa en el sitio (y en la hoja) y corrige; se cargan las correcciones en los datos, se marca cada ficha como `aprobada` con fecha e iniciales y se vuelve a publicar (`/fichas/<producto>.pdf`, con la revisión dentro del documento).
2. ~~Enlazar las aprobadas~~: hecho el 05/12/2026 para todas, para la revisión del cliente (arriba).
3. **Planos acotados:** las imágenes de las fichas viejas ya traen las cotas (A, H, L); los planos nuevos del cliente, cuando existan, las reemplazan.
4. Notas que esperan validación y no se imprimen: tolerancias, "imágenes de referencia" (abogado), certificación RETIE (número, organismo y productos cubiertos), carga máxima, advertencias de seguridad. Antes de cambiar el formato de las fichas de productos certificados, confirmar con el cliente si el organismo certificador lo permite.
5. Anexo técnico de «Mi cotización» con los mismos componentes; impresión en blanco y negro en papel.

El código QR apunta a la página del producto en el sitio que funciona hoy; hay que volver a publicar al cambiar el dominio.
