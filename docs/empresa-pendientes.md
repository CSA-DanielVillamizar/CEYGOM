# Página Empresa: lo que depende del cliente

Especificación del equipo de marca (v1, 29/11/2026). Todo lo marcado `[VALIDAR]` está **oculto**: no hay textos de relleno ni marcadores visibles. Cada bloque se enciende llenando su valor en [`src/data/empresa.ts`](../src/data/empresa.ts) (`EMPRESA_PENDING`), sin tocar la página. `src/data/empresa.test.ts` protege la regla: con los datos vacíos todo bloque opcional queda oculto, y uno con datos incompletos tampoco se muestra a medias.

| Bloque | Qué entrega el cliente | Campo | Mientras falte |
|---|---|---|---|
| Cifra "N años" | Año de fundación | `foundingYear` | La franja muestra 3 cifras; el dato estructurado no lleva `foundingDate` |
| Párrafo de historia | 2 o 3 líneas (origen del nombre, un hito) | `history` | No se muestra |
| Foto del encabezado | Foto real de planta | `heroPhoto` | Ilustración técnica del rack con cotas (manual 05.2) |
| Galería "Nuestra planta" | 4 a 6 fotos reales con su pie ("PLEGADO · LÁMINA CR") | `plantPhotos` | **Se oculta la sección completa** |
| Lista de maquinaria | Equipo y capacidad | `machinery` (solo con fotos) | No se muestra |
| Texto del paso 04 "Fabricación" | Procesos reales (corte, plegado, soldadura, pintura, ensamble) | `manufacturingProcesses` | "Producimos en nuestra planta de la Unidad Industrial de Belén, en Medellín." |
| Tarjeta RETIE | Número de certificado, organismo, productos que cubre y PDF | `retie` (los cuatro datos) | No se muestra. Con un dato incompleto tampoco |
| Otras certificaciones | Igual que RETIE | `otherCertifications` | No se muestran |
| Correo comercial | Correo | `commercialEmail` | Fila oculta |
| Horario | Horario | `schedule` | Fila oculta |
| Documentos de proveedor | RUT, cámara de comercio, certificación bancaria vigentes (PDF) | `supplierDocs` | "Solicite los documentos de proveedor al (604) 444 6733"; con correo comercial, "…a correo" |
| Sectores | Los que el cliente confirme de la lista propuesta | `confirmedSectors` | Se oculta la sección |

Los PDF (certificados y documentos de proveedor) se publican en `public/` y se enlazan con su ruta. **No se publica ninguna certificación sin su número, organismo y productos cubiertos.**

## Cifras

Referencias, productos y fichas técnicas salen de `src/lib/catalogTotals.ts`, la misma función que usa el inicio, calculada del catálogo. Ninguna cifra del catálogo se escribe a mano, y `src/lib/catalogTotals.test.ts` lo comprueba. Los números cambian solos cuando cambia el catálogo (hoy: 365 referencias, 50 productos, 45 fichas; la especificación citaba 369, 49 y 44, que ya no corresponden al catálogo).

## Datos de la empresa

Razón social, NIT y teléfono salen de `src/data/legal.ts` (la misma fuente del pie de página). La dirección se escribe como en el pie ("Calle 28 # 57-13", la forma habitual en Colombia y la del equipo de marca), y los datos estructurados `LocalBusiness` + `Organization` se arman con `src/lib/organization.ts`, compartido con el inicio para que ambas páginas describan la misma entidad (`@id` común).
