# ADR-0018: Canal PQRSF que reutiliza el receptor del cotizador

- **Estado:** Aceptada (los puntos `[VALIDAR]` de la especificación esperan al cliente y a su abogado; ver la guía)
- **Fecha:** 2026-11-29
- **Responsables:** Daniel Villamizar
- **Épicas relacionadas:** EP-03, EP-06

## Contexto

El equipo de marca entregó la especificación de la página `/pqrsf/`: un canal formal para peticiones, quejas, reclamos, sugerencias, felicitaciones y solicitudes sobre datos personales (Ley 1581), con radicado, plazo legal y seguimiento. Pide separar la PQRSF del cotizador y reutilizar el script, la hoja, el correo y la carpeta privada que ya existen, sin sistema nuevo.

## Decisión

- **Función nueva `POST /api/pqrsf`**, con su propio esquema Zod (`packages/shared/pqrsf.schema.ts`) compartido con el formulario. El radicado `PQRSF-AAAA-XXXXXX` se genera en la función (mismo generador que `COT-`), no en el navegador. La fecha máxima se calcula en días hábiles de Colombia (`pqrsf-dates.ts`: fines de semana y festivos con la ley Emiliani, calculados y verificados contra el calendario 2026 y 2027).
- **Mismo webhook y mismo Apps Script.** La función envía el registro con `kind: "pqrsf"` al `LEADS_WEBHOOK_URL` del cotizador; `doPost` lo entrega a `handlePqrsf_`, en un archivo nuevo del mismo proyecto. Misma hoja (pestaña `PQRSF`), misma carpeta privada (`PQRSF/AAAA/<radicado>/`), mismos topes de correo y mismo estilo de correo.
- **Una PQRSF nunca se acepta sin guardarse.** A diferencia del cotizador (200 aunque el receptor falle), aquí un fallo del receptor es 502 y la página lo dice, conserva lo escrito y ofrece el teléfono. Sin conexión, el borrador queda en el dispositivo y se reenvía al volver la señal. Sin webhook configurado, `SERVER_MISCONFIGURED`.
- **Seguimiento en la hoja**: estados, semáforo por días hábiles para vencer y una alerta diaria (disparador de las 7:00) con las vencidas y las que vencen en 3 días hábiles o menos.
- **Antispam**: campo trampa, tiempo mínimo de llenado (3 s), 5 radicados por hora y dispositivo (en memoria de la función: freno aproximado, no exacto) y topes diarios en el receptor.
- **Adjuntos**: hasta 5 archivos de 10 MB (JPG, PNG, PDF, HEIC), con firma verificada en el servidor. Las fotos se reducen en el navegador. **Desvío de la especificación**: se añade un tope de 15 MB en total, porque 5×10 MB en Base64 superan los 30 MB de Static Web Apps.
- **Sin analítica de terceros**: el sitio solo permite su propio origen. `track()` solo empuja a un `dataLayer` si existe, y solo con el tipo y un código de estado, nunca datos personales.
- **Lo marcado `[VALIDAR]` queda apagado** en un solo archivo de configuración (`src/data/pqrsf.ts`): lo que falta se omite de la página en vez de inventarse.

## Consecuencias

- Positivas: sin servicios ni costo nuevos; el responsable ve todo en la hoja que ya usa; cierra el pendiente del canal de la Ley 1581.
- Negativas: el techo práctico de correos sigue siendo el de la cuenta de Google; el límite por hora no es exacto con varias instancias de la función; hay que desplegar el script nuevo en la cuenta de la empresa antes de que el canal funcione (sin eso, la página responde "no pudimos radicar").
- Pendiente (etapa 2 de la especificación, no incluida): consulta de estado en línea por radicado, encuesta de satisfacción, reporte mensual de indicadores.

## Verificación

- Fechas hábiles contra el calendario oficial 2026-2027 y paridad entre los festivos de la web y los del script (`pqrsf-dates.test.ts`, `receiver.test.ts`).
- Esquema, función y receptor (`pqrsf.test.ts`, `handler.test.ts`, `receiver.test.ts`): una radicación completa por el código real del script sobre simulaciones de Hojas, Drive y Gmail; tipos con y sin datos; adjuntos; escape de HTML en el correo; topes; alerta diaria con fecha simulada.
- Prueba manual en el navegador de la página, el formulario, la validación, el envío sin conexión y la vista de celular.
