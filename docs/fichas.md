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

## Renders mientras no hay fotos

Donde el producto solo tiene una imagen ilustrativa (foto de otro producto) y las medidas salen de la ficha, la ficha muestra un **render 3D** con la leyenda «Render ilustrativo, medidas según ficha» (`scripts/fichas/renders/`, mapa `index.json`). Nunca reemplaza una foto real. Hoy: la bandeja porta cables (modelo del dibujo de la ficha 2011: rieles con pestañas de 16, 12 y 15 mm y travesaños de 30 × 11 mm; la separación de travesaños, el espesor y que «ancho» sea el ancho total son supuestos, indicados en la leyenda de los renders por referencia). Faltan los accesorios (cruz, te, curvas, reducciones) y las canaletas con accesorios, que no tienen modelo.

## Qué falta para el siguiente paso

1. El cliente revisa y corrige en la hoja; se cargan las correcciones en los datos, se marca cada ficha como `aprobada` con fecha e iniciales y se genera la versión final (`/fichas/<producto>.pdf`, con la revisión dentro del documento).
2. Enlazar las aprobadas desde la página de producto (botón «Ficha técnica (PDF)»), con la regla "aprobada → nueva; si no → vieja". **No está hecho a propósito.**
3. **Planos acotados:** pendientes. La plantilla no dibuja cotas sin medidas verificadas; la columna del plano llegará con los planos del cliente o con el recorte de la ficha anterior.
4. Notas que esperan validación y no se imprimen: tolerancias, "imágenes de referencia" (abogado), certificación RETIE (número, organismo y productos cubiertos), carga máxima, advertencias de seguridad. Antes de cambiar el formato de las fichas de productos certificados, confirmar con el cliente si el organismo certificador lo permite.
5. Anexo técnico de «Mi cotización» con los mismos componentes; impresión en blanco y negro en papel.

El código QR apunta a la página del producto en `electrometalicasceygom.com`: funcionará cuando ese dominio apunte a este sitio.
