// Conexión con systeme.io: crea el contacto y le pone la etiqueta que inicia los correos.
// La clave se guarda en la base y nunca se devuelve al navegador.
const { readValue, saveValue } = require('./db');

const KEY = 'STEVE_DROP_SYSTEME_V1';
const API = process.env.SYSTEME_API_URL || 'https://api.systeme.io/api';
const TAG = 'regalo-dropi';

let saved = null; // { apiKey, tagId }
const settings = async () => saved || (saved = (await readValue(KEY)) || {});

// kind: 'auth' (clave inválida), 'wait' (reintentar más tarde) o 'data' (systeme.io rechazó el contacto)
class SystemeError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

async function call(apiKey, method, url, body) {
  let res;
  try {
    res = await fetch(API + url, {
      method,
      headers: { 'X-API-Key': apiKey, Accept: 'application/json', ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(15000)
    });
  } catch { throw new SystemeError('wait', 'systeme.io no responde.'); }
  const data = await res.json().catch(() => null);
  if (res.ok) return data;
  if (res.status === 401 || res.status === 403) throw new SystemeError('auth', 'systeme.io no aceptó la clave.');
  if (res.status === 429 || res.status >= 500) throw new SystemeError('wait', 'systeme.io está ocupado.');
  throw new SystemeError('data', String(data?.detail || data?.title || 'Error ' + res.status).slice(0, 200));
}

async function findTag(apiKey) {
  let after = '';
  for (let page = 0; page < 50; page++) {
    const { items = [], hasMore } = (await call(apiKey, 'GET', '/tags?limit=100' + after)) || {};
    const tag = items.find(t => t.name === TAG);
    if (tag) return tag.id;
    if (!hasMore || !items.length) break;
    after = '&startingAfter=' + items[items.length - 1].id;
  }
  return (await call(apiKey, 'POST', '/tags', { name: TAG })).id;
}

async function connect(apiKey) {
  const next = { apiKey, tagId: await findTag(apiKey) };
  await saveValue(KEY, next);
  saved = next;
}

async function disconnect() {
  await saveValue(KEY, { apiKey: '' });
  saved = {};
}

async function findContact(apiKey, email) {
  const { items = [] } = (await call(apiKey, 'GET', '/contacts?email=' + encodeURIComponent(email))) || {};
  return items.find(c => String(c.email).toLowerCase() === email);
}

async function sendContact(lead) {
  const { apiKey, tagId } = await settings();
  // Quien ya está en systeme.io conserva sus datos: solo recibe la etiqueta
  let contact = await findContact(apiKey, lead.email);
  if (!contact) {
    const body = { email: lead.email, locale: 'es', fields: [{ slug: 'first_name', value: lead.name }, { slug: 'phone_number', value: '+' + lead.phone }] };
    try {
      contact = await call(apiKey, 'POST', '/contacts', body);
    } catch (err) {
      if (err.kind !== 'data') throw err;
      // Puede rechazar solo el teléfono: el correo es lo que importa aquí
      contact = await call(apiKey, 'POST', '/contacts', { ...body, fields: body.fields.slice(0, 1) });
    }
  }
  if ((contact.tags || []).some(t => t.id === tagId)) return;
  await call(apiKey, 'POST', `/contacts/${contact.id}/tags`, { tagId });
}

module.exports = { TAG, connect, disconnect, sendContact, isConnected: async () => !!(await settings()).apiKey };
