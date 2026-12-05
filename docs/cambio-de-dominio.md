# Día del cambio de dominio: `electrometalicasceygom.com` pasa a este sitio

Hoy el dominio responde con el sitio anterior y este sitio vive en `thankful-sky-016632b10.1.azurestaticapps.net`. El cambio es intencional y se hace **cuando el cliente lo apruebe**. Esta guía deja todo preparado y marca lo que, si se olvida, rompe el sitio. Los pasos de DNS siguen la documentación de Microsoft ([dominios personalizados](https://learn.microsoft.com/azure/static-web-apps/custom-domain), [dominio raíz con proveedor externo](https://learn.microsoft.com/azure/static-web-apps/apex-domain-external)); revíselos contra ella el día del cambio, porque el portal de Azure cambia.

## Ya está preparado en el código

- **Las 6 páginas viejas (`.html`)** redirigen con 301: `/index.html`, `/empresa.html`, `/productos.html`, `/desarrollos.html` (a `/productos/#a-medida`), `/ubicacion.html` y `/contacto.html` (ADR-0007).
- **Las 45 fichas PDF del sitio anterior** (`/Fichas tecnicas/<carpeta>/<archivo>.pdf`) redirigen con 301 a la ficha nueva de cada producto, generadas por `scripts/legacy-redirects.mjs`. `npm test` falla si una ficha vieja se queda sin redirección. Cualquier otra ruta `/Fichas…` cae en `/productos/`.
- **`ALLOWED_ORIGIN` acepta varias direcciones separadas por coma**, para que durante la transición el sitio responda a la vez en la dirección de Azure y en el dominio nuevo (con y sin `www`). Una dirección mal escrita (sin `https://`, con ruta) hace que la función responda error de configuración en vez de dejar pasar a cualquiera.
- **Qué no se redirige:** las fotos viejas (`/productos/*.png`): las nuevas tienen nombres con huella y no hay equivalencia 1 a 1.

## Decisiones antes del día

- **Dirección principal: con o sin `www`.** Se recomienda el dominio raíz (`https://electrometalicasceygom.com`), que es el que ya usa la gente. Ese valor va en `PUBLIC_SITE_URL` (paso 6). La otra variante también servirá el sitio, pero las etiquetas canónicas apuntan a la principal. Static Web Apps no redirige una variante a la otra por sí solo: si se quiere que `www` lleve a la raíz, se configura el reenvío en el registrador.
- **Quién maneja el DNS** (registrador o Azure DNS). Cambia el registro del dominio raíz (paso 4). Algunos registradores (por ejemplo GoDaddy y Squarespace) **no admiten registros `ALIAS` ni `ANAME`**: en ese caso usar Azure DNS, reenviar el dominio raíz a `www`, o un registro `A` (con la salvedad del paso 4).

## Dos o tres días antes (sin cortar nada)

1. **Bajar el TTL** de los registros actuales del dominio a 300 segundos, para poder volver atrás rápido. Los cambios del dominio raíz pueden tardar hasta 72 horas en propagarse.
2. **Anotar los registros DNS actuales** (captura o exportación): son el plan de vuelta atrás.
3. **Validar la propiedad del dominio con el registro TXT, sin mover el tráfico.** Se usa la [migración sin tiempo de inactividad de Microsoft](https://learn.microsoft.com/azure/static-web-apps/custom-domain#zero-downtime-migration): el TXT solo demuestra que el dominio es suyo y **no** cambia a dónde apunta el sitio, así que el sitio anterior sigue sirviendo. En el portal de Azure:
   1. Static Web App `swa-ceygom-prd` > **Custom domains** > **+ Add**.
   2. En "Enter domain" escribir el dominio raíz, `electrometalicasceygom.com` (sin subdominio), y **Next**.
   3. En "Validate + Configure": "Domain name" igual al anterior y "Hostname record type" = **TXT**. Pulsar **Generate code**, esperar un minuto y **copiar el código**.
   4. En el DNS del registrador crear un registro **TXT** con el código pegado, pero **no con el host `@` que muestra el portal**: Microsoft indica, para esta migración, escribir el host así:

      | Tipo | Host | Valor |
      |---|---|---|
      | `TXT` | `_dnsauth.www.electrometalicasceygom.com` | el código que generó el portal |

      (Algunos registradores piden el host sin el dominio, es decir `_dnsauth.www`; se usa la forma que acepte el panel del registrador, siempre la misma ruta de nombre.)
   5. Guardar y esperar la validación en el portal (puede tardar; el TXT se propaga como cualquier registro).
   6. Después de validado, el dominio raíz **sigue** apuntando al sitio anterior hasta el paso 2 del día del cambio, en el que se cambia el registro `ALIAS`/`A`.
   7. Para `www` no hace falta TXT: se valida con el `CNAME` del día del cambio (paso 3 de "El día").
4. Confirmar que el sitio nuevo, en su dirección de Azure, tiene lo que el cliente aprobó, incluidas `/cotizador/` y `/pqrsf/`.

## El día, en este orden

1. **Preparar `ALLOWED_ORIGIN` primero** (portal de Azure > la Static Web App > Environment variables / Configuration > Application settings). Con la transición en marcha, el valor es la lista de las tres direcciones, separadas por coma y sin espacios obligatorios:

   ```
   https://thankful-sky-016632b10.1.azurestaticapps.net,https://electrometalicasceygom.com,https://www.electrometalicasceygom.com
   ```

   Así el cotizador y PQRSF funcionan en la dirección de Azure, en el dominio raíz y en `www` **a la vez**, antes, durante y después del cambio. Si este valor se deja como está (solo la dirección de Azure), **todos los envíos del cotizador y de PQRSF fallan** en el dominio nuevo con "No pudimos radicar" o error de origen. Guardar y esperar a que se aplique. **Verificarlo sin crear solicitudes:**

   ```powershell
   node scripts/verify-origins.mjs https://thankful-sky-016632b10.1.azurestaticapps.net
   ```

   Debe dar 200 (respuesta señuelo, no se guarda nada) para los tres orígenes y 403 para los no permitidos, en el cotizador y en PQRSF. No se usa OPTIONS porque Static Web Apps responde 204 a cualquier origen sin pasar por la función.
2. **Dominio raíz: registro `ALIAS` (o `ANAME` / `CNAME` aplanado).** En el DNS del registrador, cambiar el registro del dominio raíz por:

   | Tipo | Host | Valor |
   |---|---|---|
   | `ALIAS` (o `ANAME`) | `@` | `thankful-sky-016632b10.1.azurestaticapps.net` (la **URL** de la Overview de la Static Web App, **sin `https://`**) |

   Si el registrador **no admite `ALIAS`/`ANAME`/CNAME aplanado**, opciones, de mejor a peor: (a) pasar el DNS a Azure DNS; (b) reenviar el dominio raíz a `www` desde el registrador (configurar el reenvío **solo** del dominio raíz); (c) registro **`A`** con la IP de `stableInboundIP` (Overview > JSON View). El registro `A` lleva todo el tráfico a un único anfitrión regional: el sitio pierde la distribución global y, si Azure cambia esa IP, hay que actualizarlo. Se desaconseja salvo que no haya otra salida.
3. **`www`: registro `CNAME`.** Host `www`, valor `thankful-sky-016632b10.1.azurestaticapps.net`. Luego, en el portal: Custom domains > **+ Add** > **Custom domain on other DNS** > escribir `www.electrometalicasceygom.com` > "Hostname record type" = **CNAME** > **Add**. Azure valida el registro y crea el certificado HTTPS gratuito.
4. **Esperar la propagación y el certificado.** Abrir el dominio y confirmar que sale el sitio nuevo con candado (`https`). Los cambios del dominio raíz pueden tardar hasta 72 horas; con el TTL en 300 segundos suele ser mucho menos.
5. **`PUBLIC_SITE_URL`** (variable del repositorio en GitHub: Settings > Secrets and variables > Actions > Variables): la dirección principal, por ejemplo `https://electrometalicasceygom.com`. Define las direcciones canónicas, el mapa del sitio y la imagen para compartir. **Volver a desplegar** después (ejecución manual del flujo en `main`).
6. **Apps Script, propiedad `SITE_URL`:** la dirección principal. De ahí salen el logo y los enlaces a la política de datos y a PQRSF en los correos de cotización y de PQRSF. No hace falta publicar una versión nueva: se lee en cada envío.
7. **Comprobar las redirecciones contra el dominio real:**

   ```powershell
   node scripts/verify-legacy-redirects.mjs https://electrometalicasceygom.com
   node scripts/verify-legacy-redirects.mjs https://www.electrometalicasceygom.com
   ```

   Deben salir 51 de 51 en `OK` (6 páginas y 45 fichas).

## Prueba completa justo después del cambio

Hacerla **el mismo día**, cuando el dominio ya muestre el sitio nuevo, con datos marcados como **PRUEBA** (nombre "PRUEBA Ceygom (borrar)", factura `PRUEBA-0001`) y un correo de la empresa como solicitante. Repetir la parte de envíos en el dominio raíz y en `www` (y una vez en la dirección de Azure, que sigue permitida).

**Cotización**
- [ ] Agregar un producto desde su página, abrir "Mi cotización" y enviarla desde `/cotizador/` con los datos fiscales de prueba y un RUT de prueba adjunto (PDF diminuto).
- [ ] La pantalla da una referencia `COT-AAAA-XXXXXX` y el botón de WhatsApp abre el chat con ese texto.
- [ ] Llega la fila a la pestaña **Leads** y el RUT queda en la carpeta privada, en la subcarpeta con esa referencia.
- [ ] Llegan el aviso interno y el acuse al correo de prueba, con el **logo visible** y los enlaces (política de datos y PQRSF) apuntando al **dominio nuevo**.

**PQRSF**
- [ ] Un **reclamo** con un PDF adjunto: la pantalla da `PQRSF-AAAA-XXXXXX` y la fecha máxima de respuesta correcta (días hábiles, con festivos).
- [ ] Una **sugerencia sin datos personales**: se radica y solo llega el aviso interno.
- [ ] Llegan la fila en la pestaña **PQRSF** (con el semáforo), la carpeta `PQRSF/AAAA/<radicado>/` en la carpeta privada, el acuse al solicitante y el aviso interno (con copia a gerencia si ya está configurada).

**Transversal**
- [ ] Ninguno de los envíos da "No pudimos radicar" ni error de origen. Si falla: casi seguro es `ALLOWED_ORIGIN` (paso 1).
- [ ] Probar al menos un envío desde un celular real (Android o iPhone), con una foto adjunta desde la cámara.
- [ ] `/cotizador/`, `/pqrsf/`, `/privacidad/` y la página de un producto abren sin errores en la consola.

**Al terminar:** borrar las pruebas (filas de **Leads** y **PQRSF**, carpetas de Drive y correos). Pedir autorización antes de borrar y listar las referencias exactas.

### Fichas técnicas: volver a publicar con el dominio nuevo

Los códigos QR de las 50 fichas (`public/fichas/`) apuntan a la dirección de Azure. Justo después del cambio:

```powershell
npm run fichas:publicar -- --qr https://electrometalicasceygom.com
```

Eso reemplaza los PDF y el tamaño en el catálogo; se une como cualquier PR (`docs/fichas.md`).

## Después (en los días siguientes)

- **Google Search Console:** verificar la propiedad del dominio (si aún no está), enviar `https://electrometalicasceygom.com/sitemap-index.xml` y revisar que las páginas viejas aparezcan como redirigidas y no como 404.
- **Estrechar `ALLOWED_ORIGIN`** cuando todo esté estable (por ejemplo, tras una semana): quitar la dirección de Azure y dejar solo el dominio raíz y `www`. No es obligatorio: conservarla no abre nada que no estuviera abierto, pero se evita aceptar envíos desde una dirección que ya nadie usa.
- **Subir el TTL** del DNS a su valor normal.

## Si algo sale mal

- **Volver atrás:** restaurar los registros DNS anotados antes del día. Con el TTL en 300 segundos, el sitio anterior vuelve en minutos.
- **Solo fallan los formularios:** `ALLOWED_ORIGIN` (paso 1). Una dirección mal escrita (sin `https://`, con ruta) hace que la función responda error de configuración: revisar el valor.
- **Los correos salen con el logo roto o enlaces a otra dirección:** la propiedad `SITE_URL` del script (paso 6).
- **El portal no valida el dominio:** el TXT no se ve todavía (propagación) o se escribió en el host equivocado; comparar con lo que muestra el portal.
- **Una ficha vieja no responde 301:** pegar la línea `FALLO` del verificador en un issue; el generador (`scripts/legacy-redirects.mjs`) y su prueba indican qué ruta falta.
