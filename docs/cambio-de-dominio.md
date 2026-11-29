# Día del cambio de dominio: `electrometalicasceygom.com` pasa a este sitio

Hoy el dominio responde con el sitio anterior y este sitio vive en `thankful-sky-016632b10.1.azurestaticapps.net`. El cambio es intencional y se hace **cuando el cliente lo apruebe**. Esta lista deja todo preparado y marca lo que, si se olvida, rompe el sitio.

## Ya está preparado en el código

- **Las 6 páginas viejas (`.html`)** redirigen con 301: `/index.html`, `/empresa.html`, `/productos.html`, `/desarrollos.html` (a `/productos/#a-medida`), `/ubicacion.html` y `/contacto.html` (ADR-0007).
- **Las 45 fichas PDF del sitio anterior** (`/Fichas tecnicas/<carpeta>/<archivo>.pdf`) redirigen con 301 a la ficha nueva de cada producto. Las generó `scripts/legacy-redirects.mjs` desde el manifiesto del catálogo; `npm test` falla si una ficha vieja se queda sin redirección o si un destino no existe. Cualquier otra ruta que empiece por `/Fichas` cae en `/productos/`.
- **Qué no se redirige:** las fotos viejas (`/productos/*.png`) y cualquier archivo que el sitio anterior sirviera fuera de esas páginas y fichas. Las fotos nuevas tienen nombres con huella y no hay equivalencia 1 a 1.

## Antes del día (24 a 48 horas)

1. Bajar el TTL del registro DNS actual a 300 segundos, para poder volver atrás rápido.
2. Anotar los registros DNS actuales (captura o exportación): son el plan de vuelta atrás.
3. Confirmar que el sitio nuevo en su dirección de Azure tiene lo que el cliente aprobó, incluidas las páginas `/cotizador/` y `/pqrsf/`.

## El día, en este orden

1. **Azure Static Web Apps (`swa-ceygom-prd`) > Dominios personalizados > Agregar.** Agregar `electrometalicasceygom.com` y, si se usa, `www.`. Azure muestra el registro que hay que crear y valida el dominio.
2. **DNS.** Crear el registro que indica Azure (CNAME para `www`; para el dominio raíz, ALIAS/ANAME o el registro TXT de validación que pida Azure). Esperar la validación y el certificado HTTPS automático.
3. **`ALLOWED_ORIGIN` (Configuración de la aplicación de Azure): cambiarlo a `https://electrometalicasceygom.com`.** Es el paso que más se olvida y el que más rompe: la función del cotizador y la de PQRSF solo aceptan peticiones de ese origen. Con el valor viejo, **todos los envíos del cotizador y de PQRSF fallan** en el dominio nuevo.
4. **`PUBLIC_SITE_URL`** (variable del repositorio en GitHub: Settings > Secrets and variables > Actions > Variables): `https://electrometalicasceygom.com`. Define las direcciones canónicas, el mapa del sitio y la imagen para compartir. Hay que **volver a desplegar** después de cambiarla (por ejemplo, con una ejecución manual del flujo en `main`).
5. **Apps Script, propiedad `SITE_URL`:** `https://electrometalicasceygom.com`. De ahí salen el logo y los enlaces a la política de datos y a PQRSF dentro de los correos de cotización y de PQRSF.
6. **Comprobar las redirecciones contra el dominio real:**

   ```powershell
   node scripts/verify-legacy-redirects.mjs https://electrometalicasceygom.com
   ```

   Deben salir todas en `OK` (6 páginas y 45 fichas). Cada línea con `FALLO` indica la ruta y el destino esperado.
7. **Prueba de punta a punta en el dominio real**, con datos marcados como PRUEBA: una cotización y una PQRSF, y comprobar la fila, la carpeta y los correos. Después borrar esas pruebas.
8. **Google Search Console:** verificar la propiedad del dominio (si aún no está), enviar `https://electrometalicasceygom.com/sitemap-index.xml` y revisar en unos días que las páginas viejas aparezcan como redirigidas y no como errores 404.

## Si algo sale mal

- Volver atrás: restaurar los registros DNS anotados antes del día. Con el TTL en 300 segundos, el sitio anterior vuelve en minutos.
- Si solo fallan los formularios: es casi seguro `ALLOWED_ORIGIN` (paso 3).
- Si los correos salen con el logo roto o con enlaces a otra dirección: es la propiedad `SITE_URL` del script (paso 5).
- Si las redirecciones de una ficha no responden 301: pegar la línea `FALLO` del verificador en un issue; el generador (`scripts/legacy-redirects.mjs`) y la prueba indican qué ruta falta.
