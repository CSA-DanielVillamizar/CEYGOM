/**
 * Receptor de PQRSF (peticiones, quejas, reclamos, sugerencias, felicitaciones y solicitudes sobre datos personales).
 *
 * Es un archivo MÁS del mismo proyecto de Apps Script del cotizador (apps-script-leads.gs): comparte la hoja de cálculo,
 * la carpeta privada de Drive, el token del webhook, los topes diarios de correo y el estilo del correo de confirmación.
 * doPost() del cotizador reconoce lead.kind === 'pqrsf' y entrega aquí (handlePqrsf_). Guía: docs/integraciones/pqrsf.md
 *
 * Propiedades del script (además de las del cotizador: WEBHOOK_TOKEN, RUT_FOLDER_ID, NOTIFY_EMAIL, SITE_URL):
 *   PQRSF_NOTIFY_EMAIL  Responsable de PQRSF: recibe cada radicado y la alerta diaria. Si falta, usa NOTIFY_EMAIL.
 *   PQRSF_CC_EMAIL      (opcional) Gerencia: copia de quejas y reclamos.
 *   PQRSF_REPLY_TO      (opcional) Buzón pqrsf@ cuando exista: "responder a" de los correos al solicitante.
 *                       Si falta, usa NOTIFY_EMAIL.
 *   MAX_PQRSF_PER_DAY   (opcional, 100 por defecto) Tope diario de radicados. Pasado el tope responde { ok:false,
 *                       error:'daily_limit' } y la página le dice a la persona que no se pudo radicar.
 *   MAX_PQRSF_FILES_PER_DAY (opcional, 200 por defecto) Tope diario de adjuntos guardados en Drive.
 *   PQRSF_ACK           (opcional) "off" desactiva el correo de confirmación al solicitante.
 *
 * Los adjuntos van a la carpeta privada del cotizador (RUT_FOLDER_ID), en PQRSF/AAAA/<radicado>/. No se crean enlaces
 * públicos: el acceso es el de la carpeta (responsable y gerencia).
 */
var PQRSF_SHEET_NAME = 'PQRSF';
var PQRSF_DEFAULT_MAX_PER_DAY = 100;
var PQRSF_DEFAULT_MAX_FILES_PER_DAY = 200;
var PQRSF_ALERT_DAYS = 3;       // la alerta diaria incluye lo que vence en 3 días hábiles o menos y lo vencido
var PQRSF_GREEN_ABOVE = 5;      // semáforo: verde si faltan más de 5 días hábiles; amarillo si 5 o menos; rojo si vencida
var PQRSF_TIMEZONE = 'America/Bogota';
var PQRSF_STATES = ['Radicada', 'En revisión', 'Requiere información del solicitante', 'Respondida', 'Cerrada', 'Prorrogada'];
var PQRSF_CLOSED_STATES = ['Respondida', 'Cerrada'];
var PQRSF_HEADERS = [
  'Radicado', 'Fecha radicación', 'Tipo', 'Subtipo / motivo', 'Persona', 'Nombre', 'Documento', 'Correo', 'Celular',
  'Relación', 'Asunto', 'Descripción', 'N.º factura / pedido', 'N.º cotización', 'Referencia', 'Adjuntos (enlace)',
  'Fecha vencimiento', 'Estado', 'Responsable', 'Fecha respuesta', 'Días hábiles usados', 'Resumen de la respuesta',
  'Causa raíz', 'Acción de mejora', 'Autorización de datos', 'Días hábiles para vencer (automático)'
];
// Posiciones (1 = A) de las columnas que el script vuelve a leer o escribir.
var PQRSF_COL = { REF: 1, TYPE: 3, EMAIL: 8, SUBJECT: 11, DUE: 17, STATE: 18, OWNER: 19, LEFT: 26 };
var PQRSF_TYPE_LABEL = {
  peticion: 'Petición', queja: 'Queja', reclamo: 'Reclamo', sugerencia: 'Sugerencia',
  felicitacion: 'Felicitación', datos: 'Mis datos personales'
};
var PQRSF_TYPE_IN_SENTENCE = {
  peticion: 'petición', queja: 'queja', reclamo: 'reclamo', sugerencia: 'sugerencia',
  felicitacion: 'felicitación', datos: 'solicitud sobre sus datos personales'
};
var PQRSF_EXTENSIONS = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic' };

// ---------------------------------------------------------------------------------------------------------------------
// Entrada desde doPost()
// ---------------------------------------------------------------------------------------------------------------------

function handlePqrsf_(lead) {
  var reference = '';
  try {
    var r = lead && lead.request;
    if (!/^PQRSF-\d{4}-[A-Z0-9]{6}$/.test(lead.reference || '') || !r || !PQRSF_TYPE_LABEL[r.type] || !lead.createdAt || !lead.filedOn) {
      return json_({ ok: false, error: 'invalid_payload' });
    }
    reference = lead.reference;
    var attachments = r.attachments || [];

    var attachmentsSaved = true;
    var filesUrl = '';
    var rowNumber = 0;
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      var sheet = getPqrsfSheet_();
      if (alreadyStored_(sheet, reference)) return json_({ ok: true, duplicate: true, attachmentsSaved: true });
      if (!pqrsfQuotaLeft_('PQRSF_COUNT', 'MAX_PQRSF_PER_DAY', PQRSF_DEFAULT_MAX_PER_DAY)) {
        console.error('PQRSF ' + reference + ': daily limit reached, not stored');
        return json_({ ok: false, error: 'daily_limit' });
      }

      // Primero los archivos: si fallan, no queda una fila sin sus adjuntos y la Azure Function lo ve como no entregado.
      // Con el tope diario alcanzado se registra la solicitud sin archivos, para proteger la cuota de Drive.
      if (attachments.length > 0) {
        if (pqrsfQuotaLeft_('PQRSF_FILES_COUNT', 'MAX_PQRSF_FILES_PER_DAY', PQRSF_DEFAULT_MAX_FILES_PER_DAY, attachments.length)) {
          filesUrl = savePqrsfFiles_(reference, lead.filedOn, attachments);
          pqrsfCount_('PQRSF_FILES_COUNT', attachments.length);
        } else {
          attachmentsSaved = false;
          filesUrl = 'NO GUARDADO: límite diario de archivos';
          console.error('PQRSF ' + reference + ': daily file limit reached, attachments not stored');
        }
      }
      pqrsfCount_('PQRSF_COUNT', 1);

      var detail = r.detail || {};
      var person = r.personKind === 'empresa' ? 'Empresa' : r.personKind === 'natural' ? 'Persona natural' : '';
      var name = (r.name || '') + (r.contactName ? ' (contacto: ' + r.contactName + ')' : '');
      var document = r.docNumber ? (r.docType || '') + ' ' + r.docNumber : '';
      var consent = r.acceptsDataPolicy === true ? 'Sí, ' + formatBogota_(lead.createdAt, 'yyyy-MM-dd HH:mm') : 'No aplica (sin datos personales)';
      sheet.appendRow([
        reference,
        formatBogota_(lead.createdAt, 'yyyy-MM-dd HH:mm'),
        PQRSF_TYPE_LABEL[r.type],
        pqrsfSubtype_(r),
        person,
        name,
        document ? "'" + document : '',
        r.email || '',
        r.phone ? "'" + r.phone : '',
        r.relation || '',
        r.subject,
        r.description,
        detail.facturaPedido || '',
        detail.cotizacion || '',
        detail.referencia || '',
        filesUrl,
        lead.dueOn ? "'" + lead.dueOn : '',
        'Radicada',
        '', '', '', '', '', '',
        consent,
        ''
      ]);
      rowNumber = sheet.getLastRow();
      refreshPqrsfRow_(sheet, rowNumber, pqrsfTodayIso_());
    } finally {
      lock.releaseLock();
    }
    // Fuera del candado: enviar correo es lento y un fallo suyo nunca debe perder la solicitud.
    notifyPqrsf_(lead, filesUrl, attachmentsSaved, rowNumber);
    acknowledgePqrsf_(lead, attachmentsSaved);
    return json_({ ok: true, attachmentsSaved: attachmentsSaved });
  } catch (err) {
    // Solo el radicado y el mensaje del error: nunca datos del solicitante.
    console.error('PQRSF ' + (reference || '?') + ' not stored: ' + (err && err.message));
    return json_({ ok: false, error: 'internal' });
  }
}

function pqrsfSubtype_(r) {
  var d = r.detail || {};
  if (r.type === 'reclamo') return d.motivo || '';
  if (r.type === 'queja') return d.area || '';
  if (r.type === 'peticion') return d.solicita || '';
  if (r.type === 'datos') return (d.solicitudDatos || '') + (d.esRepresentante ? ' (representante o causahabiente)' : '');
  return '';
}

// ---------------------------------------------------------------------------------------------------------------------
// Hoja "PQRSF": estados, semáforo y vencimientos
// ---------------------------------------------------------------------------------------------------------------------

function getPqrsfSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(PQRSF_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(PQRSF_SHEET_NAME);
    sheet.appendRow(PQRSF_HEADERS);
    sheet.setFrozenRows(1);
    styleSheet_(sheet);
  } else if (sheet.getLastRow() === 0) {
    sheet.appendRow(PQRSF_HEADERS);
    sheet.setFrozenRows(1);
    styleSheet_(sheet);
  }
  return sheet;
}

// Estados desplegables y semáforo. Es presentación: si algo falla aquí, la solicitud se registra igual.
function styleSheet_(sheet) {
  try {
    sheet.getRange(1, 1, 1, PQRSF_HEADERS.length).setFontWeight('bold');
    var stateRule = SpreadsheetApp.newDataValidation().requireValueInList(PQRSF_STATES, true).setAllowInvalid(false).build();
    sheet.getRange(2, PQRSF_COL.STATE, 1000, 1).setDataValidation(stateRule);
    var open = 'AND($R2<>"Respondida",$R2<>"Cerrada",$Z2<>"")';
    var due = sheet.getRange(2, PQRSF_COL.DUE, 1000, 1);
    var rule = function (formula, color) {
      return SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(formula).setBackground(color).setRanges([due]).build();
    };
    sheet.setConditionalFormatRules([
      rule('=AND(' + open + ',$Z2<0)', '#F4B6B9'),                                   // rojo: vencida
      rule('=AND(' + open + ',$Z2>=0,$Z2<=' + PQRSF_GREEN_ABOVE + ')', '#FBE3A6'),     // amarillo: 5 o menos
      rule('=AND(' + open + ',$Z2>' + PQRSF_GREEN_ABOVE + ')', '#C9E4CF')              // verde: más de 5
    ]);
  } catch (err) {
    console.error('PQRSF sheet styling failed: ' + (err && err.message));
  }
}

// Escribe "días hábiles para vencer" (columna Z) de una fila abierta; deja vacía la de una cerrada o sin vencimiento.
function refreshPqrsfRow_(sheet, row, todayIso) {
  var values = sheet.getRange(row, 1, 1, PQRSF_HEADERS.length).getValues()[0];
  var state = String(values[PQRSF_COL.STATE - 1] || '');
  var due = pqrsfDateIso_(values[PQRSF_COL.DUE - 1]);
  var left = '';
  if (due && PQRSF_CLOSED_STATES.indexOf(state) < 0) left = businessDaysUntil_(todayIso, due);
  sheet.getRange(row, PQRSF_COL.LEFT).setValue(left);
  return { state: state, due: due, left: left, values: values };
}

function pqrsfDateIso_(value) {
  if (!value) return '';
  if (Object.prototype.toString.call(value) === '[object Date]') return Utilities.formatDate(value, PQRSF_TIMEZONE, 'yyyy-MM-dd');
  var m = String(value).match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function pqrsfTodayIso_() {
  return Utilities.formatDate(new Date(), PQRSF_TIMEZONE, 'yyyy-MM-dd');
}

function formatBogota_(iso, pattern) {
  return Utilities.formatDate(new Date(iso), PQRSF_TIMEZONE, pattern);
}

// ---------------------------------------------------------------------------------------------------------------------
// Días hábiles de Colombia (mismo cálculo que packages/shared/pqrsf-dates.ts; una prueba compara ambos)
// ---------------------------------------------------------------------------------------------------------------------

function isoToUtc_(iso) {
  var p = iso.split('-');
  return new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
}
function utcToIso_(d) {
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
}
function addUtcDays_(d, n) {
  return new Date(d.getTime() + n * 86400000);
}
function nextMonday_(d) {
  return addUtcDays_(d, (8 - d.getUTCDay()) % 7);
}

function easterSunday_(year) {
  var a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
  var f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  var i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  var month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

var PQRSF_HOLIDAY_CACHE_ = {};
function colombianHolidays_(year) {
  if (PQRSF_HOLIDAY_CACHE_[year]) return PQRSF_HOLIDAY_CACHE_[year];
  function fixed(m, d) { return new Date(Date.UTC(year, m - 1, d)); }
  var easter = easterSunday_(year);
  var list = [
    fixed(1, 1), nextMonday_(fixed(1, 6)), nextMonday_(fixed(3, 19)),
    addUtcDays_(easter, -3), addUtcDays_(easter, -2),
    fixed(5, 1), nextMonday_(addUtcDays_(easter, 39)), nextMonday_(addUtcDays_(easter, 60)), nextMonday_(addUtcDays_(easter, 68)),
    nextMonday_(fixed(6, 29)), fixed(7, 20), fixed(8, 7), nextMonday_(fixed(8, 15)), nextMonday_(fixed(10, 12)),
    nextMonday_(fixed(11, 1)), nextMonday_(fixed(11, 11)), fixed(12, 8), fixed(12, 25)
  ];
  var out = {};
  list.forEach(function (d) { out[utcToIso_(d)] = true; });
  PQRSF_HOLIDAY_CACHE_[year] = out;
  return out;
}

function isBusinessDay_(iso) {
  var d = isoToUtc_(iso);
  var dow = d.getUTCDay();
  return dow !== 0 && dow !== 6 && !colombianHolidays_(d.getUTCFullYear())[iso];
}

// Días hábiles entre hoy y el vencimiento: 0 si vence hoy, negativo si ya venció.
function businessDaysUntil_(todayIso, dueIso) {
  if (todayIso === dueIso) return 0;
  var forward = todayIso < dueIso;
  var d = isoToUtc_(forward ? todayIso : dueIso);
  var end = isoToUtc_(forward ? dueIso : todayIso);
  var n = 0;
  while (d < end) {
    d = addUtcDays_(d, 1);
    if (isBusinessDay_(utcToIso_(d))) n++;
  }
  return forward ? n : -n;
}

// ---------------------------------------------------------------------------------------------------------------------
// Adjuntos y topes diarios
// ---------------------------------------------------------------------------------------------------------------------

// Guarda los adjuntos en <carpeta privada>/PQRSF/<año>/<radicado>/ y devuelve los enlaces (uno por línea).
function savePqrsfFiles_(reference, filedOn, attachments) {
  var parentId = PropertiesService.getScriptProperties().getProperty('RUT_FOLDER_ID');
  if (!parentId) throw new Error('RUT_FOLDER_ID is not configured');
  var folder = DriveApp.getFolderById(parentId);
  [ 'PQRSF', filedOn.slice(0, 4), reference ].forEach(function (name) {
    var existing = folder.getFoldersByName(name);
    folder = existing.hasNext() ? existing.next() : folder.createFolder(name);
  });
  var urls = [];
  attachments.forEach(function (a, i) {
    var ext = PQRSF_EXTENSIONS[a.mimeType];
    if (!ext) throw new Error('Unsupported mime type');
    var safe = String(a.fileName || 'archivo').replace(/[^\w.\- ]+/g, '_').slice(0, 80);
    var blob = Utilities.newBlob(Utilities.base64Decode(a.contentBase64), a.mimeType, reference + '-' + (i + 1) + '-' + safe);
    urls.push(folder.createFile(blob).getUrl());
  });
  return urls.join('\n');
}

function pqrsfCounter_(key) {
  var today = pqrsfTodayIso_();
  var raw = PropertiesService.getScriptProperties().getProperty(key);
  var saved = raw ? JSON.parse(raw) : null;
  return saved && saved.date === today ? saved : { date: today, count: 0 };
}
function pqrsfQuotaLeft_(key, maxKey, fallback, needed) {
  var max = parseInt(PropertiesService.getScriptProperties().getProperty(maxKey), 10);
  return pqrsfCounter_(key).count + (needed || 1) <= (max > 0 ? max : fallback);
}
function pqrsfCount_(key, n) {
  var c = pqrsfCounter_(key);
  c.count += n;
  PropertiesService.getScriptProperties().setProperty(key, JSON.stringify(c));
}

// ---------------------------------------------------------------------------------------------------------------------
// Correos
// ---------------------------------------------------------------------------------------------------------------------

function pqrsfLongDate_(iso) {
  var months = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var p = iso.split('-');
  return Number(p[2]) + ' de ' + months[Number(p[1]) - 1] + ' de ' + p[0];
}

// Aviso al responsable (y copia a gerencia en quejas y reclamos). Incluye todos los campos, el enlace a la fila de la
// hoja y a la carpeta de adjuntos. "Responder a" es el correo del solicitante, si lo dio.
function notifyPqrsf_(lead, filesUrl, attachmentsSaved, row) {
  try {
    var props = PropertiesService.getScriptProperties();
    var to = props.getProperty('PQRSF_NOTIFY_EMAIL') || props.getProperty('NOTIFY_EMAIL');
    if (!to) {
      console.error('PQRSF ' + lead.reference + ': no PQRSF_NOTIFY_EMAIL or NOTIFY_EMAIL configured, no notification sent');
      return;
    }
    if (MailApp.getRemainingDailyQuota() < 1) {
      console.error('PQRSF ' + lead.reference + ': daily email quota exhausted, no notification sent');
      return;
    }
    var r = lead.request;
    var d = r.detail || {};
    var label = PQRSF_TYPE_LABEL[r.type];
    var sheet = SpreadsheetApp.getActiveSpreadsheet();
    var link = sheet.getUrl() + (row ? '#gid=' + getPqrsfSheet_().getSheetId() + '&range=A' + row : '');
    var lines = [
      'Nuevo radicado ' + lead.reference + ' (' + label + ')',
      '',
      'Radicado el: ' + formatBogota_(lead.createdAt, 'yyyy-MM-dd HH:mm') + ' (hora de Colombia)',
      lead.dueOn ? 'Vence el: ' + lead.dueOn + ' (' + lead.deadlineDays + ' días hábiles)' : 'Sin plazo legal: solo acuse de recibo',
      '',
      'Asunto: ' + r.subject,
      'Subtipo / motivo: ' + pqrsfSubtype_(r),
      '',
      'Solicitante: ' + (r.name || '(no dio datos)') + (r.personKind ? ' - ' + (r.personKind === 'empresa' ? 'empresa' : 'persona natural') : ''),
      r.contactName ? 'Contacto: ' + r.contactName : '',
      r.docNumber ? 'Documento: ' + (r.docType || '') + ' ' + r.docNumber : '',
      'Correo: ' + (r.email || '-'),
      'Celular: ' + (r.phone || '-'),
      'Ciudad: ' + (r.city || '-'),
      'Relación con Ceygom: ' + (r.relation || '-'),
      'Medio de respuesta: ' + (r.responseMedium === 'fisico' ? 'correo físico - ' + (r.postalAddress || '') : 'correo electrónico'),
      d.facturaPedido ? 'Factura / pedido: ' + d.facturaPedido : '',
      d.cotizacion ? 'Cotización: ' + d.cotizacion : '',
      d.referencia ? 'Referencia del producto: ' + d.referencia : '',
      d.fechaEntrega ? 'Fecha de entrega: ' + d.fechaEntrega : '',
      d.espera ? 'Espera que hagamos: ' + d.espera : '',
      d.fechaHechos ? 'Fecha de los hechos: ' + d.fechaHechos : '',
      '',
      'Descripción:',
      r.description,
      '',
      r.attachments && r.attachments.length
        ? (attachmentsSaved ? 'Adjuntos (' + r.attachments.length + '): ' + String(filesUrl).split('\n')[0] : 'Los adjuntos NO se guardaron (límite diario): pídalos al solicitante.')
        : 'Sin adjuntos.',
      'Fila en la hoja: ' + link
    ].filter(function (l) { return l !== ''; });
    var options = {
      to: to,
      name: 'PQRSF Ceygom',
      subject: ('[PQRSF][' + label.toUpperCase() + '] ' + lead.reference + ' · ' + (lead.dueOn ? 'vence ' + lead.dueOn : 'sin vencimiento') + ' · ' + r.subject).replace(/[\r\n]+/g, ' ').slice(0, 150),
      body: lines.join('\n')
    };
    var cc = props.getProperty('PQRSF_CC_EMAIL');
    if (cc && (r.type === 'queja' || r.type === 'reclamo')) options.cc = cc;
    if (r.email) options.replyTo = r.email;
    MailApp.sendEmail(options);
  } catch (err) {
    console.error('PQRSF ' + lead.reference + ': notification failed: ' + (err && err.message));
  }
}

// Confirmación al correo del solicitante: radicado, asunto y fecha máxima de respuesta. Trato de usted; mismo estilo
// del correo de cotización (texto y HTML, logo de 150 px, línea roja de 2 px, Arial). Nunca hace fallar el radicado.
function acknowledgePqrsf_(lead, attachmentsSaved) {
  try {
    var props = PropertiesService.getScriptProperties();
    if (props.getProperty('PQRSF_ACK') === 'off') return;
    var r = lead.request;
    if (!r.email) return;
    if (MailApp.getRemainingDailyQuota() <= ACK_QUOTA_RESERVE) {
      console.error('PQRSF ' + lead.reference + ': email quota low, no acknowledgement sent');
      return;
    }
    if (!claimAck_(r.email)) {
      console.error('PQRSF ' + lead.reference + ': daily acknowledgement limit reached, none sent');
      return;
    }
    var sentence = PQRSF_TYPE_IN_SENTENCE[r.type];
    var firstName = r.personKind === 'empresa' && r.contactName ? r.contactName : (r.name || '');
    var when = pqrsfLongDate_(lead.filedOn) + ' a las ' + formatBogota_(lead.createdAt, 'HH:mm');
    var ackOnly = !lead.dueOn;
    var intro = ackOnly
      ? 'Gracias por su ' + sentence + '. La compartimos con el equipo. Su radicado es ' + lead.reference + '.'
      : 'Recibimos su ' + sentence + ' el ' + when + ' con el radicado ' + lead.reference + '.';
    var subjectLine = 'Asunto: ' + r.subject;
    var dueLine = ackOnly ? '' : 'Fecha máxima de respuesta: ' + pqrsfLongDate_(lead.dueOn) + ' (' + lead.deadlineDays + ' días hábiles)';
    var filesNote = r.attachments && r.attachments.length && !attachmentsSaved
      ? 'No pudimos guardar sus adjuntos: envíelos respondiendo este correo, citando su radicado.' : '';
    var more = 'Si necesita agregar información, responda este correo sin cambiar el asunto.';
    var thanks = 'Gracias por escribirnos.';
    var sign1 = 'Servicio al cliente · Electro Metálicas Ceygom';
    var sign2 = COMPANY_PHONE + ' · ' + ((props.getProperty('SITE_URL') || '').replace(/^https?:\/\//, '').replace(/\/+$/, '') || 'electrometalicasceygom.com');

    var body = [
      'Hola, ' + firstName + ':', '', intro, '', subjectLine, dueLine, filesNote ? '\n' + filesNote : '', '', more, '', thanks, sign1, sign2
    ].filter(function (l, i, a) { return !(l === '' && a[i - 1] === ''); }).join('\n');

    var site = (props.getProperty('SITE_URL') || '').replace(/\/+$/, '');
    var font = 'font-family:Arial,Helvetica,sans-serif;color:#16191D;';
    var strongRef = '<strong style="font-family:Consolas,Courier New,monospace;color:#C8202A">' + esc_(lead.reference) + '</strong>';
    var introHtml = ackOnly
      ? 'Gracias por su ' + esc_(sentence) + '. La compartimos con el equipo. Su radicado es ' + strongRef + '.'
      : 'Recibimos su ' + esc_(sentence) + ' el ' + esc_(when) + ' con el radicado ' + strongRef + '.';
    var htmlBody =
      '<div style="' + font + 'max-width:560px;font-size:15px;line-height:1.5">' +
      (site ? '<img src="' + esc_(site) + '/brand/logo-horizontal.png" width="150" alt="CEYGOM Electro Metálicas" style="display:block;border:0">' : '<strong>CEYGOM Electro Metálicas</strong>') +
      '<div style="border-top:2px solid #C8202A;margin:14px 0"></div>' +
      '<p>Hola, ' + esc_(firstName) + ':</p>' +
      '<p>' + introHtml + '</p>' +
      '<p style="margin:4px 0"><strong>Asunto:</strong> ' + esc_(r.subject) + '</p>' +
      (dueLine ? '<p style="margin:4px 0"><strong>Fecha máxima de respuesta:</strong> ' + esc_(pqrsfLongDate_(lead.dueOn)) + ' (' + lead.deadlineDays + ' días hábiles)</p>' : '') +
      (filesNote ? '<p>' + esc_(filesNote) + '</p>' : '') +
      '<p>' + esc_(more) + '</p>' +
      '<p>' + esc_(thanks) + '<br>' + esc_(sign1) + '<br>' + esc_(sign2) + '</p>' +
      '<div style="border-top:2px solid #C8202A;margin:14px 0 8px"></div>' +
      '<p style="font-size:12px;color:#5B636D;margin:0">' + esc_(COMPANY_LEGAL_NAME + ' - NIT ' + COMPANY_NIT) + '</p>' +
      '</div>';

    var options = {
      to: r.email,
      name: 'Electro Metálicas Ceygom',
      subject: 'Radicado ' + lead.reference + ' · Recibimos su ' + sentence,
      body: body,
      htmlBody: htmlBody
    };
    var replyTo = props.getProperty('PQRSF_REPLY_TO') || props.getProperty('NOTIFY_EMAIL');
    if (replyTo) options.replyTo = replyTo;
    MailApp.sendEmail(options);
  } catch (err) {
    console.error('PQRSF ' + lead.reference + ': acknowledgement failed: ' + (err && err.message));
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Alerta diaria de vencimientos (trigger de las 7:00 a. m., hora de Colombia)
// ---------------------------------------------------------------------------------------------------------------------

// Ejecute esta función UNA vez, a mano, para crear el disparador diario. Es idempotente.
function installPqrsfTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'pqrsfDailyAlert') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('pqrsfDailyAlert').timeBased().everyDays(1).atHour(7).inTimezone(PQRSF_TIMEZONE).create();
}

// Actualiza los días hábiles para vencer de las solicitudes abiertas y avisa de las que vencen en 3 días hábiles o menos
// y de las vencidas. Para probar con otra fecha: pqrsfDailyAlert('2026-12-20') desde el editor.
function pqrsfDailyAlert(simulatedDate) {
  try {
    var today = typeof simulatedDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(simulatedDate) ? simulatedDate : pqrsfTodayIso_();
    var sheet = getPqrsfSheet_();
    var last = sheet.getLastRow();
    var soon = [];
    var overdue = [];
    for (var row = 2; row <= last; row++) {
      var info = refreshPqrsfRow_(sheet, row, today);
      if (info.left === '' || info.due === '') continue;
      var item = info.values[PQRSF_COL.REF - 1] + ' · ' + info.values[PQRSF_COL.TYPE - 1] + ' · vence ' + info.due + ' · ' + info.state + ' · ' + info.values[PQRSF_COL.SUBJECT - 1];
      if (info.left < 0) overdue.push(item + ' (vencida hace ' + (-info.left) + ' días hábiles)');
      else if (info.left <= PQRSF_ALERT_DAYS) soon.push(item + ' (' + (info.left === 0 ? 'vence hoy' : 'faltan ' + info.left + ' días hábiles') + ')');
    }
    if (!soon.length && !overdue.length) return { sent: false, soon: 0, overdue: 0 };

    var props = PropertiesService.getScriptProperties();
    var to = props.getProperty('PQRSF_NOTIFY_EMAIL') || props.getProperty('NOTIFY_EMAIL');
    if (!to) {
      console.error('PQRSF alert: no PQRSF_NOTIFY_EMAIL or NOTIFY_EMAIL configured');
      return { sent: false, soon: soon.length, overdue: overdue.length };
    }
    if (MailApp.getRemainingDailyQuota() < 1) {
      console.error('PQRSF alert: daily email quota exhausted');
      return { sent: false, soon: soon.length, overdue: overdue.length };
    }
    var body = [
      'Resumen de PQRSF al ' + today,
      '',
      overdue.length ? 'VENCIDAS (' + overdue.length + '):\n' + overdue.map(function (l) { return '- ' + l; }).join('\n') : '',
      soon.length ? 'POR VENCER en ' + PQRSF_ALERT_DAYS + ' días hábiles o menos (' + soon.length + '):\n' + soon.map(function (l) { return '- ' + l; }).join('\n') : '',
      '',
      'Hoja: ' + SpreadsheetApp.getActiveSpreadsheet().getUrl()
    ].filter(function (l) { return l !== ''; }).join('\n');
    MailApp.sendEmail({
      to: to,
      name: 'PQRSF Ceygom',
      subject: '[PQRSF] ' + (overdue.length ? overdue.length + ' vencidas, ' : '') + soon.length + ' por vencer · ' + today,
      body: body
    });
    return { sent: true, soon: soon.length, overdue: overdue.length };
  } catch (err) {
    console.error('PQRSF alert failed: ' + (err && err.message));
    return { sent: false, error: true };
  }
}
