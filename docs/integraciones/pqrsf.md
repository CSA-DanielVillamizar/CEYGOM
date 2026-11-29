# Guía: canal PQRSF (`/pqrsf/`)

Canal formal para peticiones, quejas, reclamos, sugerencias, felicitaciones y solicitudes sobre datos personales. Especificación del equipo de marca (v1, 29/11/2026). Decisión: [ADR-0018](../adr/0018-canal-pqrsf-reutiliza-el-receptor-del-cotizador.md).

Reutiliza lo que ya existe: el mismo proyecto de Google Apps Script, la misma hoja de cálculo, la misma carpeta privada de Drive, el mismo token del webhook, los topes de correo y el estilo del correo de confirmación. No hay servicio nuevo.

## Cómo funciona

```
/pqrsf/ (formulario, isla React)
   │  POST /api/pqrsf  (JSON, adjuntos en Base64, hasta ~20 MB)
   ▼
Azure Function ── valida con Zod ── genera el radicado PQRSF-AAAA-XXXXXX ── calcula la fecha máxima (días hábiles de Colombia)
   │  POST LEADS_WEBHOOK_URL  { kind: "pqrsf", ... }   (hasta 35 s con adjuntos)
   ▼
Google Apps Script (mismo Web App del cotizador)
   ├─► Hoja:   pestaña "PQRSF" (estado, semáforo, vencimiento)
   ├─► Drive:  <carpeta privada>/PQRSF/AAAA/<radicado>/<archivos>
   ├─► Correo: al solicitante (acuse) y al responsable (aviso, copia a gerencia en quejas y reclamos)
   └─► Alerta diaria a las 7:00 (vencidas y por vencer)
```

**Diferencia con el cotizador:** una cotización se acepta aunque el receptor falle (el cliente sigue por WhatsApp). Una PQRSF es un trámite formal: si no quedó guardada, la función responde 502 y la página lo dice ("No pudimos radicar..."), conserva lo escrito y ofrece llamar. Nunca se entrega un radicado de algo que no se guardó. Sin conexión, el borrador queda en el dispositivo y se envía solo cuando vuelve la señal.

## Instalación (una vez, en la cuenta de la empresa)

1. En el mismo proyecto de Apps Script del cotizador, **agregue un archivo** (`+` > Secuencia de comandos) con el contenido de [`apps-script-pqrsf.gs`](apps-script-pqrsf.gs).
2. **Reemplace** el contenido de `Código.gs` por el nuevo [`apps-script-leads.gs`](apps-script-leads.gs) (solo cambia `doPost`, que ahora entrega las PQRSF al archivo nuevo, y la última línea del correo de cotización).
3. **Propiedades del script** (las del cotizador se mantienen):

   | Propiedad | Valor |
   |---|---|
   | `PQRSF_NOTIFY_EMAIL` | Responsable de PQRSF `[VALIDAR]`. Si falta, se usa `NOTIFY_EMAIL` |
   | `PQRSF_CC_EMAIL` | (opcional) Gerencia: copia de quejas y reclamos `[VALIDAR]` |
   | `PQRSF_REPLY_TO` | (opcional) Buzón `pqrsf@` cuando exista `[VALIDAR]`. Si falta, se usa `NOTIFY_EMAIL` |
   | `MAX_PQRSF_PER_DAY` | (opcional, 100) Tope diario de radicados |
   | `MAX_PQRSF_FILES_PER_DAY` | (opcional, 200) Tope diario de adjuntos en Drive |
   | `PQRSF_ACK` | (opcional) `off` desactiva el correo al solicitante |

   `RUT_FOLDER_ID` y `SITE_URL` ya existen: los adjuntos van a `PQRSF/AAAA/<radicado>/` dentro de esa misma carpeta privada, sin enlaces públicos. **Revise que la carpeta siga privada** (solo responsable y gerencia).
4. **Implementar > Administrar implementaciones > Editar (lápiz) > Versión nueva > Implementar.** La URL no cambia, así que `LEADS_WEBHOOK_URL` sigue igual.
5. **Disparador diario**: en el editor, elija la función `installPqrsfTrigger` y pulse **Ejecutar** una vez (pide permisos). Crea el disparador de las 7:00 a. m. (hora de Colombia) y es repetible sin duplicarse.
6. Pestaña `PQRSF`: la crea el script con la primera radicación (estados desplegables y semáforo en la fecha de vencimiento: verde más de 5 días hábiles, amarillo 5 o menos, rojo vencida). El responsable actualiza **Estado**, **Responsable**, **Fecha respuesta** y las columnas de seguimiento a mano.

La función de Azure no necesita configuración nueva: usa `LEADS_WEBHOOK_URL`, `LEADS_WEBHOOK_SECRET` y `ALLOWED_ORIGIN` del cotizador. Sin `LEADS_WEBHOOK_URL` la página responde `SERVER_MISCONFIGURED` en vez de aceptar solicitudes que no se guardarían.

## Lo marcado `[VALIDAR]` queda sin publicar

Todo lo que la especificación deja para el cliente o su abogado está apagado y se enciende en **un solo archivo**, [`src/data/pqrsf.ts`](../../src/data/pqrsf.ts) (`PQRSF_PENDING`), más las propiedades del script. Mientras falte, la página lo omite (no inventa ni lo reemplaza por otro dato).

| Pendiente | Hoy | Para encenderlo |
|---|---|---|
| Correo `pqrsf@electrometalicasceygom.com` (debe existir) | No se muestra; el texto de autorización y las respuestas de ayuda dicen "los canales de contacto" o el teléfono | `PQRSF_PENDING.email`, propiedad `PQRSF_REPLY_TO`; actualizar `LEGAL.privacyEmail` en `src/data/legal.ts` y la política de datos |
| Responsable de PQRSF y quién recibe copia | Los avisos van a `NOTIFY_EMAIL` | Propiedades `PQRSF_NOTIFY_EMAIL`, `PQRSF_CC_EMAIL` |
| Horario de atención | No se muestra | `PQRSF_PENDING.schedule` |
| "Normalmente respondemos en menos tiempo" (plazo interno de 5 días hábiles) | No se muestra | `PQRSF_PENDING.fasterThanLegal = true` cuando el cliente se comprometa |
| Política de garantías | Sin enlace; "Sí, radíquela como Reclamo" | `PQRSF_PENDING.warrantyUrl` |
| Plazos legales (Ley 1755 de 2015 y Ley 1581 de 2012) | Aplicados como dice la especificación; **revisión del abogado pendiente** | Ajustar `pqrsfDeadlineDays` en `packages/shared/pqrsf.schema.ts` si el abogado cambia algo |
| Texto de autorización de datos | Texto de la especificación; revisión del abogado pendiente | `consentText()` en `src/data/pqrsf.ts` |
| Identidad del titular: documento y soporte solo si no se puede validar por el correo registrado | La página pide el documento siempre; no exige soporte de identidad | Decisión del abogado |
| Conservación de registros de datos personales | Sin plazo; los registros no se borran solos | Plazo que indique el abogado |
| Estatuto del Consumidor (Ley 1480 de 2011) y política de garantías | Sin cambios | Revisión del abogado |
| Reglas de falta de información (Ley 1755 art. 17 y Ley 1581 art. 15) | No automatizadas: el responsable pide la información a mano | Plantilla de correo cuando el abogado confirme |

Una discrepancia de la especificación a resolver con el abogado: la tarjeta de Petición dice "10 días hábiles si pide documentos **o información**" y el detalle del formulario habla solo de "Copia de documentos". Se aplicó la tarjeta (10 días para Información y para Copia de documentos; 15 para Otra actuación), que coincide con el art. 14 de la Ley 1755.

## Probar sin tocar la cuenta real

Las pruebas (`npm test`) corren el **código real** del receptor (`apps-script-leads.gs` + `apps-script-pqrsf.gs`) sobre simulaciones de Hojas, Drive y Gmail y recorren una radicación completa: fila, adjunto en la carpeta privada, correo al solicitante y correo interno, fecha máxima con festivos, alerta diaria con fecha simulada, topes y fallos. No reemplazan **una radicación real** contra el script ya implementado: haga una antes de publicar.

Vista previa local (página + función + receptor simulado; nada sale del equipo):

```powershell
$env:PUBLIC_WHATSAPP_NUMBER = "573105127314"; npm run build
cd api; node -e "require('esbuild').buildSync({entryPoints:['pqrsf/preview-server.ts'],bundle:true,platform:'node',format:'cjs',target:'node22',outfile:'pqrsf/preview-server.cjs',nodePaths:[process.cwd()+'/node_modules'],external:['@azure/functions'],banner:{js:'var __u=require(\"url\").pathToFileURL(__filename).href;'},define:{'import.meta.url':'__u'}})"; cd ..
node api/pqrsf/preview-server.cjs 4400 dist
```

`http://localhost:4400/pqrsf/` es la página y `http://localhost:4400/__preview/` muestra lo que guardó el receptor simulado (fila, archivos, correos).

### Prueba real en la cuenta de la empresa (lista de aceptación)

Use datos identificados como prueba (nombre "PRUEBA Ceygom", factura `PRUEBA-0001`) y bórrelos al terminar: fila de la hoja, carpeta `PQRSF/AAAA/<radicado>/` y correos.

- [ ] Reclamo con foto adjunta: llega la fila, la carpeta, el correo al solicitante y el aviso interno con copia a gerencia.
- [ ] Sugerencia sin datos: queda la fila, solo el aviso interno.
- [ ] Radicación un viernes anterior a un festivo: la fecha máxima salta el fin de semana largo.
- [ ] `pqrsfDailyAlert('2026-12-23')` desde el editor: llega el resumen con lo que vence.
- [ ] Android y iPhone reales: tarjetas, adjuntar foto desde la cámara y enviar.
- [ ] Sin señal (modo avión) y luego con señal: el borrador no se pierde y se envía.
