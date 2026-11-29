/**
 * Receptor de leads del cotizador para Google Sheets y Google Drive (Google Apps Script).
 *
 * Guía de instalación: docs/integraciones/google-apps-script.md
 * Las PQRSF (página /pqrsf) usan este mismo receptor: ver apps-script-pqrsf.gs y docs/integraciones/pqrsf.md
 *
 * Propiedades del script (Configuración del proyecto > Propiedades del script):
 *   WEBHOOK_TOKEN   Valor secreto; debe coincidir con el parámetro ?token= de LEADS_WEBHOOK_URL.
 *   RUT_FOLDER_ID   Id de la carpeta de Drive donde se crea una subcarpeta por cotización. Debe ser una
 *                   carpeta privada, compartida solo con el personal de facturación.
 *   NOTIFY_EMAIL    (opcional) Correo que recibe un aviso por cada cotización. Si falta, no se envía aviso.
 *   MAX_RUT_PER_DAY (opcional, 100 por defecto) Tope diario de archivos RUT guardados en Drive. Pasado el
 *                   tope la solicitud se registra igualmente, pero sin archivo.
 *   CUSTOMER_ACK    (opcional) "off" desactiva el correo de confirmación al cliente. Por defecto está activo.
 *   MAX_ACK_PER_DAY (opcional, 50 por defecto) Tope diario de confirmaciones enviadas a clientes.
 *   SITE_URL        (opcional) Dirección del sitio, para enlazar la política de datos y mostrar el logo en la confirmación.
 * El script debe estar vinculado a la hoja de cálculo (Extensiones > Apps Script desde la hoja).
 *
 * Apps Script no permite fijar el código HTTP de la respuesta, así que todo resultado se informa en el cuerpo
 * JSON: { ok: true } o { ok: false, error: "<código>" }. Si el lead trae RUT y no se pudo guardar, responde
 * { ok: true, rutSaved: false }. La Azure Function trata ambos casos como no entregado (el cliente verá el
 * aviso de enviar el RUT por WhatsApp).
 */
var SHEET_NAME = 'Leads';
var DEFAULT_MAX_RUT_PER_DAY = 100;
// Confirmación al cliente: una cuenta gratuita de Gmail solo permite 100 destinatarios por día, así que los avisos
// al equipo van primero. La confirmación solo se envía mientras queden más de estos envíos disponibles...
var ACK_QUOTA_RESERVE = 10;
// ...y tiene un tope diario total y por dirección, porque el formulario es público y la dirección la escribe el visitante.
var DEFAULT_MAX_ACK_PER_DAY = 50;
var MAX_ACK_PER_ADDRESS_PER_DAY = 3;
// Datos de la empresa que van en la confirmación (manual de marca: teléfono (604), NIT con puntos).
var COMPANY_LEGAL_NAME = 'Electro Metálicas Ceygom S.A.S.';
var COMPANY_NIT = '900.456.873-5';
var COMPANY_PHONE = '(604) 444 6733';
var COMPANY_ADDRESS = 'Calle 28 nro 57-13, Unidad Industrial de Belén, Medellín';
var HEADERS = [
  'Referencia', 'Fecha (UTC)', 'Productos', 'Ciudad', 'Fecha requerida', 'Entorno',
  'Notas del proyecto', 'Tipo de persona', 'Razón social', 'Nombre', 'NIT / cédula', 'DV',
  'CIIU', 'Responsabilidades fiscales', 'Correo', 'Celular', 'RUT (Drive)'
];

// Permite comprobar en el navegador que el despliegue responde. No devuelve ningún dato.
function doGet() {
  return json_({ ok: true, service: 'ceygom-leads' });
}

function doPost(e) {
  var reference = '';
  try {
    var expected = PropertiesService.getScriptProperties().getProperty('WEBHOOK_TOKEN');
    if (!expected || !e || !e.parameter || e.parameter.token !== expected) {
      return json_({ ok: false, error: 'unauthorized' });
    }

    var lead;
    try {
      lead = JSON.parse(e.postData.contents);
    } catch (err) {
      return json_({ ok: false, error: 'invalid_json' });
    }
    // Las PQRSF llegan por el mismo webhook y se procesan en apps-script-pqrsf.gs (mismo proyecto de Apps Script).
    if (lead && lead.kind === 'pqrsf') return handlePqrsf_(lead);
    if (!lead || !/^COT-\d{4}-[A-Z0-9]{6}$/.test(lead.reference || '') || !lead.request || !lead.request.contact) {
      return json_({ ok: false, error: 'invalid_payload' });
    }
    reference = lead.reference;

    var rutUrl = '';
    var rutSaved = true;
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      var sheet = getSheet_();
      if (alreadyStored_(sheet, reference)) {
        return json_({ ok: true, duplicate: true });
      }
      var r = lead.request;
      var c = r.contact;
      var items = (r.items || []).map(function (it) {
        var dims = [it.widthMm, it.heightMm, it.depthMm].filter(Boolean).join('x');
        return it.quantity + ' x ' + (it.productSlug || it.category) + (it.reference ? ' (' + it.reference + ')' : '') +
          (dims ? ' (' + dims + ' mm)' : '') + (it.finish ? ' [' + it.finish + ']' : '') +
          (it.notes ? ' - ' + it.notes : '');
      }).join('\n');

      // Primero el archivo: si falla, no queda una fila sin su RUT y la Azure Function lo ve como no entregado.
      // Con el tope diario alcanzado la solicitud se registra sin archivo, para proteger la cuota de Drive.
      if (r.rutFile) {
        if (rutQuotaLeft_()) {
          rutUrl = saveRut_(reference, r.rutFile);
          countRut_();
        } else {
          rutSaved = false;
          rutUrl = 'NO GUARDADO: límite diario de archivos';
          console.error('Lead ' + reference + ': daily RUT limit reached, file not stored');
        }
      }

      sheet.appendRow([
        reference, lead.createdAt, items,
        r.project.city, r.project.neededBy || '', r.project.environment || '', r.project.notes || '',
        c.personType, c.businessName || '', c.fullName, "'" + c.taxId, c.taxIdCheckDigit || '',
        "'" + c.ciiuCode, (c.fiscalResponsibilities || []).join(', '), c.email, "'" + c.phone, rutUrl
      ]);
    } finally {
      lock.releaseLock();
    }
    // Fuera del candado: enviar el correo es lento y un fallo suyo nunca debe perder el lead.
    notify_(lead, rutUrl, rutSaved);
    acknowledge_(lead, rutSaved);
    return json_({ ok: true, rutSaved: rutSaved });
  } catch (err) {
    // Solo la referencia y el mensaje del error: nunca datos del cliente.
    console.error('Lead ' + (reference || '?') + ' not stored: ' + (err && err.message));
    return json_({ ok: false, error: 'internal' });
  }
}

// Guarda el RUT en una subcarpeta privada con el nombre de la cotización. Devuelve la URL del archivo.
function saveRut_(reference, rut) {
  var parentId = PropertiesService.getScriptProperties().getProperty('RUT_FOLDER_ID');
  if (!parentId) throw new Error('RUT_FOLDER_ID is not configured');
  var extension = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' }[rut.mimeType];
  if (!extension) throw new Error('Unsupported mime type');

  var parent = DriveApp.getFolderById(parentId);
  var existing = parent.getFoldersByName(reference);
  var folder = existing.hasNext() ? existing.next() : parent.createFolder(reference);
  var blob = Utilities.newBlob(Utilities.base64Decode(rut.contentBase64), rut.mimeType, reference + '-RUT.' + extension);
  return folder.createFile(blob).getUrl();
}

// Archivos RUT guardados hoy (zona horaria del script). Se llama con el candado tomado.
function rutCounter_() {
  var today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var raw = PropertiesService.getScriptProperties().getProperty('RUT_COUNT');
  var saved = raw ? JSON.parse(raw) : null;
  return saved && saved.date === today ? saved : { date: today, count: 0 };
}

function rutQuotaLeft_() {
  var max = parseInt(PropertiesService.getScriptProperties().getProperty('MAX_RUT_PER_DAY'), 10);
  return rutCounter_().count < (max > 0 ? max : DEFAULT_MAX_RUT_PER_DAY);
}

function countRut_() {
  var c = rutCounter_();
  c.count += 1;
  PropertiesService.getScriptProperties().setProperty('RUT_COUNT', JSON.stringify(c));
}

// Aviso por correo a NOTIFY_EMAIL. No incluye NIT, CIIU ni responsabilidades fiscales: esos datos quedan en la
// hoja. El campo "responder a" es el correo del cliente, para contestarle directamente.
function notify_(lead, rutUrl, rutSaved) {
  try {
    var to = PropertiesService.getScriptProperties().getProperty('NOTIFY_EMAIL');
    if (!to) return;
    if (MailApp.getRemainingDailyQuota() < 1) {
      console.error('Lead ' + lead.reference + ': daily email quota exhausted, no notification sent');
      return;
    }
    var r = lead.request;
    var c = r.contact;
    var who = (c.businessName ? c.businessName + ' - ' : '') + c.fullName;
    var items = (r.items || []).map(function (it) {
      return '- ' + it.quantity + ' x ' + (it.productSlug || it.category) + (it.reference ? ' (' + it.reference + ')' : '') + (it.notes ? ' - ' + it.notes : '');
    }).join('\n');
    var rutLine = !r.rutFile ? 'No adjuntó RUT.' : rutSaved ? 'RUT guardado en Drive: ' + rutUrl : 'El RUT NO se guardó (límite diario): pídaselo al cliente.';
    var body = [
      'Nueva solicitud de cotización ' + lead.reference,
      '',
      'Cliente: ' + who,
      'Teléfono: ' + c.phone,
      'Correo: ' + c.email,
      'Ciudad: ' + r.project.city + (r.project.neededBy ? ' - requerida para el ' + r.project.neededBy : ''),
      '',
      'Productos:',
      items,
      r.project.notes ? '\nNotas: ' + r.project.notes : '',
      '',
      rutLine,
      'Todos los datos (incluida la información fiscal): ' + SpreadsheetApp.getActiveSpreadsheet().getUrl()
    ].join('\n');
    MailApp.sendEmail({
      to: to,
      replyTo: c.email,
      name: 'Cotizador Ceygom',
      subject: ('Nueva cotización ' + lead.reference + ' - ' + who).replace(/[\r\n]+/g, ' ').slice(0, 120),
      body: body
    });
  } catch (err) {
    // Solo la referencia y el mensaje del error: nunca datos del cliente.
    console.error('Lead ' + lead.reference + ': notification failed: ' + (err && err.message));
  }
}

// Confirmación enviada al correo del propio cliente. Nunca incluye datos fiscales ni el enlace al RUT, y nunca hace
// fallar el lead. "Responder a" es el correo del equipo (NOTIFY_EMAIL), para que la respuesta llegue a la empresa.
// Trato de usted. Va en texto y en HTML (manual de marca 07.4: sin imágenes de fondo, logo de 150 px, línea roja de 2 px,
// datos en Arial porque las fuentes web no se ven en el correo).
function acknowledge_(lead, rutSaved) {
  try {
    var props = PropertiesService.getScriptProperties();
    if (props.getProperty('CUSTOMER_ACK') === 'off') return;
    var r = lead.request;
    var c = r.contact;
    if (!c.email) return;
    if (MailApp.getRemainingDailyQuota() <= ACK_QUOTA_RESERVE) {
      console.error('Lead ' + lead.reference + ': email quota low, no customer acknowledgement sent');
      return;
    }
    if (!claimAck_(c.email)) {
      console.error('Lead ' + lead.reference + ': daily acknowledgement limit reached, none sent');
      return;
    }

    var lines = (r.items || []).map(function (it) {
      var label = String(it.productSlug || it.category).replace(/-/g, ' ');
      label = label.charAt(0).toUpperCase() + label.slice(1);
      return it.quantity + ' x ' + label + (it.reference ? ' (' + it.reference + ')' : '');
    });
    var rutNote = !r.rutFile ? '' : rutSaved ? 'Recibimos su RUT.' : 'No pudimos guardar su RUT: envíelo por WhatsApp indicando su referencia.';
    var site = (props.getProperty('SITE_URL') || '').replace(/\/+$/, '');
    var policyUrl = site ? site + '/privacidad/' : '';
    var intro = 'Recibimos su solicitud de cotización. Su referencia es ' + lead.reference + ': guárdela para cualquier consulta.';
    var closing = 'Un asesor revisará su solicitud y le responderá con una cotización formal. Este mensaje solo confirma la recepción: no es una cotización ni un compromiso de precio.';
    var contact = 'Si necesita algo, responda este correo o llámenos al ' + COMPANY_PHONE + '. ' + COMPANY_ADDRESS + '.';
    var pqrsfUrl = site ? site + '/pqrsf/' : '';
    var pqrsfLine = pqrsfUrl ? 'Si necesita radicar una petición, queja, reclamo o sugerencia, hágalo aquí: ' + pqrsfUrl : '';
    var privacy = 'Usamos sus datos únicamente para atender su solicitud, según nuestra política de tratamiento de datos personales';
    var legal = COMPANY_LEGAL_NAME + ' - NIT ' + COMPANY_NIT;

    var body = [
      'Hola ' + c.fullName + ',',
      '',
      intro,
      '',
      'Esto fue lo que pidió:',
      lines.map(function (l) { return '- ' + l; }).join('\n'),
      'Ciudad: ' + r.project.city,
      rutNote ? rutNote + '\n' : '',
      closing,
      '',
      contact,
      '',
      privacy + (policyUrl ? ': ' + policyUrl : '.'),
      pqrsfLine ? '\n' + pqrsfLine : '',
      '',
      legal
    ].join('\n');

    var font = 'font-family:Arial,Helvetica,sans-serif;color:#16191D;';
    var htmlBody =
      '<div style="' + font + 'max-width:560px;font-size:15px;line-height:1.5">' +
      (site ? '<img src="' + esc_(site) + '/brand/logo-horizontal.png" width="150" alt="CEYGOM Electro Metálicas" style="display:block;border:0">' : '<strong>CEYGOM Electro Metálicas</strong>') +
      '<div style="border-top:2px solid #C8202A;margin:14px 0"></div>' +
      '<p>Hola ' + esc_(c.fullName) + ',</p>' +
      '<p>Recibimos su solicitud de cotización. Su referencia es <strong style="font-family:Consolas,Courier New,monospace;color:#C8202A">' + esc_(lead.reference) + '</strong>: guárdela para cualquier consulta.</p>' +
      '<p style="margin-bottom:4px">Esto fue lo que pidió:</p>' +
      '<ul style="margin-top:0;padding-left:20px">' + lines.map(function (l) { return '<li>' + esc_(l) + '</li>'; }).join('') + '</ul>' +
      '<p>Ciudad: ' + esc_(r.project.city) + '</p>' +
      (rutNote ? '<p>' + esc_(rutNote) + '</p>' : '') +
      '<p>' + esc_(closing) + '</p>' +
      '<p>' + esc_(contact) + '</p>' +
      (pqrsfUrl ? '<p style="font-size:13px;color:#5B636D">Si necesita radicar una petición, queja, reclamo o sugerencia, <a href="' + esc_(pqrsfUrl) + '" style="color:#C8202A">hágalo aquí</a>.</p>' : '') +
      '<p style="font-size:13px;color:#5B636D">' + esc_(privacy) + (policyUrl ? ': <a href="' + esc_(policyUrl) + '" style="color:#C8202A">' + esc_(policyUrl) + '</a>' : '.') + '</p>' +
      '<div style="border-top:2px solid #C8202A;margin:14px 0 8px"></div>' +
      '<p style="font-size:12px;color:#5B636D;margin:0">' + esc_(legal) + '</p>' +
      '</div>';

    var options = {
      to: c.email,
      name: 'Electro Metálicas Ceygom',
      subject: 'Recibimos su solicitud de cotización ' + lead.reference,
      body: body,
      htmlBody: htmlBody
    };
    var replyTo = props.getProperty('NOTIFY_EMAIL');
    if (replyTo) options.replyTo = replyTo;
    MailApp.sendEmail(options);
  } catch (err) {
    // Solo la referencia y el mensaje del error: nunca datos del cliente.
    console.error('Lead ' + lead.reference + ': acknowledgement failed: ' + (err && err.message));
  }
}

// Todo texto que escribió el cliente se escapa antes de ir dentro del HTML del correo.
function esc_(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Reserva una confirmación para esta dirección dentro de los topes diarios. Los contadores viven en una propiedad del script.
function claimAck_(email) {
  var props = PropertiesService.getScriptProperties();
  var today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var max = parseInt(props.getProperty('MAX_ACK_PER_DAY'), 10);
  max = max > 0 ? max : DEFAULT_MAX_ACK_PER_DAY;
  var key = String(email).trim().toLowerCase();

  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var raw = props.getProperty('ACK_LOG');
    var log = raw ? JSON.parse(raw) : null;
    if (!log || log.date !== today) log = { date: today, total: 0, byAddress: {} };
    if (log.total >= max || (log.byAddress[key] || 0) >= MAX_ACK_PER_ADDRESS_PER_DAY) return false;
    log.total += 1;
    log.byAddress[key] = (log.byAddress[key] || 0) + 1;
    props.setProperty('ACK_LOG', JSON.stringify(log));
    return true;
  } finally {
    lock.releaseLock();
  }
}

function getSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// La referencia es única por solicitud, así que una entrega repetida se ignora.
function alreadyStored_(sheet, reference) {
  var last = sheet.getLastRow();
  if (last < 2) return false;
  var refs = sheet.getRange(2, 1, last - 1, 1).getValues();
  return refs.some(function (row) { return row[0] === reference; });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
