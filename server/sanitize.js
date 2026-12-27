// Las solicitudes llegan de visitantes anónimos y el panel las muestra como HTML:
// se limpian aquí para que nadie pueda inyectar código en la sesión del administrador.
const RECEIPT = /^data:(?:image\/(?:png|jpe?g|webp|gif|bmp|avif|hei[cf])|application\/pdf);base64,[A-Za-z0-9+/=]+$/;

function text(value, max = 120) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value).replace(/'/g, '’').replace(/[<>"`\\\u0000-\u001f]/g, '').trim().slice(0, max);
}

function id(value, prefix) {
  const clean = String(value ?? '').replace(/[^\w-]/g, '').slice(0, 60);
  return clean || prefix + Date.now();
}

function date(value) {
  const d = new Date(value);
  return isNaN(d) ? new Date().toISOString() : d.toISOString();
}

function person(item) {
  return {
    firstName: text(item.firstName), lastName: text(item.lastName),
    phone: text(item.phone, 40), gmail: text(item.gmail, 160),
    planName: text(item.planName, 60), price: text(item.price, 40)
  };
}

function solicitud(item) {
  return {
    id: id(item.id, 'sol_'), ...person(item),
    receiptImage: typeof item.receiptImage === 'string' && RECEIPT.test(item.receiptImage) ? item.receiptImage : null,
    createdAt: date(item.createdAt), status: 'pending'
  };
}

// Comprueba el contenido real del archivo, no solo el tipo que declara.
function hasReceipt(item) {
  if (typeof item.receiptImage !== 'string' || !RECEIPT.test(item.receiptImage)) return false;
  const start = item.receiptImage.indexOf(',') + 1;
  const head = Buffer.from(item.receiptImage.slice(start, start + 24), 'base64').toString('latin1');
  return /^(\xff\xd8\xff|\x89PNG|GIF8|BM|%PDF-|RIFF[\s\S]{4}WEBP|[\s\S]{4}ftyp)/.test(head);
}

function isObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

// Base completa para el panel: sin contraseñas y con los datos de personas limpios.
function database(db) {
  const { admin, ...rest } = db;
  const { adminPassword, ...settings } = isObject(db.settings) ? db.settings : {};
  return {
    ...rest,
    settings,
    solicitudes: (Array.isArray(db.solicitudes) ? db.solicitudes : []).filter(isObject).map(solicitud),
    members: (Array.isArray(db.members) ? db.members : []).filter(isObject)
      .map(m => ({
        ...m, ...person(m), id: id(m.id, 'mem_'),
        approvedAt: date(m.approvedAt), expiresAt: date(m.expiresAt), durationDays: Number(m.durationDays) || 30
      }))
  };
}

module.exports = { text, solicitud, database, hasReceipt, isObject };
