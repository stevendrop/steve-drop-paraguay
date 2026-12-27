// Página de captación (/regalo): configuración, contactos y rutas.
// Los contactos van en su propia colección: el panel guarda la base completa de una vez
// y pisaría a quien se registre mientras hay una edición abierta.
const express = require('express');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const auth = require('./auth');
const rateLimit = require('./rate-limit');
const { text, isObject } = require('./sanitize');
const { readValue, saveValue } = require('./db');
const systeme = require('./systeme');

const CONFIG_KEY = 'STEVE_DROP_LEAD_PAGE_V1';
const MAX_LISTED = 10000;
const PAGE = path.join(__dirname, 'pages', 'regalo.html');

const DEFAULTS = {
  enabled: false,
  whatsapp: '',
  giftName: '',
  giftUrl: '',
  videoUrl: '',
  headline: 'Empieza a vender por internet sin stock',
  highlight: 'y cobrando contra entrega.',
  subtitle: 'Te regalo el material para dar tus primeros pasos con Dropi. Déjame tus datos y te lo llevas gratis.',
  items: []
};

const Lead = mongoose.models.Lead || mongoose.model('Lead', new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  name: String, email: String, phone: String, source: String,
  test: Boolean, createdAt: Date, lastAt: Date,
  sync: String, syncError: String // envío a systeme.io: pending, ok o error
}, { collection: 'leads', versionKey: false }));

const memory = new Map(); // solo en modo de prueba, sin MongoDB
const usesMongo = () => !!process.env.MONGODB_URI;

let config = null;
async function getConfig() {
  if (!config) config = { ...DEFAULTS, ...(await readValue(CONFIG_KEY)) };
  return config;
}

function httpsUrl(value) {
  try {
    const url = new URL(String(value || '').trim());
    return url.protocol === 'https:' ? url.href.slice(0, 500) : '';
  } catch { return ''; }
}

function youtubeId(value) {
  const m = String(value || '').match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/);
  return m ? m[1] : '';
}

// Devuelve { value } o { error } con un texto para mostrar en el panel.
function cleanConfig(body) {
  const value = {
    enabled: body.enabled === true,
    whatsapp: String(body.whatsapp || '').replace(/\D/g, '').slice(0, 15),
    giftName: text(body.giftName, 80),
    giftUrl: httpsUrl(body.giftUrl),
    videoUrl: httpsUrl(body.videoUrl),
    headline: text(body.headline, 120) || DEFAULTS.headline,
    highlight: text(body.highlight, 120),
    subtitle: text(body.subtitle, 300),
    items: (Array.isArray(body.items) ? body.items : []).map(i => text(i, 60)).filter(Boolean).slice(0, 12)
  };
  if (body.giftUrl && !value.giftUrl) return { error: 'El enlace del regalo tiene que empezar con https://' };
  if (body.videoUrl && !youtubeId(value.videoUrl)) return { error: 'El video tiene que ser un enlace de YouTube.' };
  if (value.whatsapp && !/^[1-9]\d{9,14}$/.test(value.whatsapp)) {
    return { error: 'Escribe el WhatsApp con el código de país. Ejemplo: 595981123456' };
  }
  if (value.enabled) {
    const missing = [
      !value.whatsapp && 'el número de WhatsApp',
      !value.giftName && 'el nombre del regalo',
      !value.items.length && 'lo que incluye el regalo'
    ].filter(Boolean);
    if (missing.length) return { error: 'Antes de activar la página falta: ' + missing.join(', ') + '.' };
  }
  return { value };
}

function cleanLead(body) {
  const name = text(body.name, 80);
  const email = text(body.email, 160).toLowerCase();
  const country = String(body.country || '').replace(/\D/g, '').slice(0, 4);
  const local = String(body.phone || '').replace(/\D/g, '').replace(/^0+/, '');
  if (name.length < 2) return { error: 'Escribe tu nombre.' };
  if (!/^[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}$/.test(email)) return { error: 'Revisa tu correo, parece incompleto.' };
  // Si ya escribió el código de país, no se repite
  let phone = country && local.startsWith(country) && local.length >= country.length + 8 ? local : country + local;
  // WhatsApp pide un 9 después del código de Argentina
  if (/^54[^9]\d{9}$/.test(phone)) phone = '549' + phone.slice(2);
  if (local.length < 7 || phone.length < 9 || phone.length > 15) return { error: 'Revisa tu número de WhatsApp.' };
  return { value: { name, email, phone, source: text(body.source, 60) } };
}

async function saveLead(lead, test) {
  const key = `${lead.email}|${lead.phone}`;
  const now = new Date();
  if (!usesMongo()) {
    const old = memory.get(key);
    memory.set(key, { _id: old?._id || String(now.getTime()) + memory.size, key, ...lead, sync: old?.sync || 'pending', createdAt: old?.createdAt || now, lastAt: now, test: old ? old.test && test : test });
    return;
  }
  const { source, ...person } = lead;
  const first = { createdAt: now, source, sync: 'pending' };
  const always = { ...person, lastAt: now };
  // Una prueba del panel nunca convierte en prueba a un contacto real
  if (test) first.test = true; else always.test = false;
  try {
    await Lead.updateOne({ key }, { $set: always, $setOnInsert: first }, { upsert: true });
  } catch (err) {
    if (err.code !== 11000) throw err; // doble envío simultáneo: ya quedó guardado
  }
}

const listLeads = () => usesMongo()
  ? Lead.find({}).sort({ createdAt: -1 }).limit(MAX_LISTED).lean()
  : Promise.resolve([...memory.values()].reverse());

const pendingLeads = () => usesMongo()
  ? Lead.find({ sync: 'pending' }).sort({ createdAt: 1 }).limit(100).lean()
  : Promise.resolve([...memory.values()].filter(l => l.sync === 'pending'));

async function markSync(lead, sync, syncError = '') {
  if (usesMongo()) return Lead.updateOne({ key: lead.key }, { $set: { sync, syncError } });
  Object.assign(memory.get(lead.key) || {}, { sync, syncError });
}

// ─── Envío a systeme.io ───────────────────────────────────────────────────────
// Va aparte del registro: si systeme.io falla, la persona igual recibe su regalo y se reintenta.
let syncing = null;
let syncProblem = '';
async function syncAll() {
  if (!(await systeme.isConnected())) return;
  for (let batch; (batch = await pendingLeads()).length;) {
    for (const lead of batch) {
      try {
        await systeme.sendContact(lead);
        await markSync(lead, 'ok');
        syncProblem = '';
      } catch (err) {
        if (err.kind !== 'data') { syncProblem = err.kind ? err.message : 'No se pudo completar el envío.'; return; }
        await markSync(lead, 'error', err.message);
      }
    }
  }
}
// Un solo envío a la vez; quien llega durante otro espera su turno para no quedar afuera
function sync() {
  const run = (syncing || Promise.resolve()).then(syncAll).catch(err => console.error('systeme.io:', err.message));
  syncing = run;
  return run;
}

async function deleteLead(id) {
  if (usesMongo()) return Lead.deleteOne({ _id: id });
  for (const [key, lead] of memory) if (lead._id === id) memory.delete(key);
}

function publicView(c, draft) {
  return {
    draft, giftName: c.giftName, headline: c.headline, highlight: c.highlight, subtitle: c.subtitle,
    items: c.items, videoId: youtubeId(c.videoUrl)
  };
}

module.exports = function leadRoutes(app, { needsDB, noStore, wrap }) {
  setInterval(sync, 10 * 60 * 1000).unref();
  const small = express.json({ limit: '10kb' });

  // Apagada, la página solo la ve quien tiene la sesión del panel abierta.
  app.get('/regalo', needsDB, (req, res, next) => {
    getConfig().then(c => {
      const draft = !c.enabled;
      if (draft && !auth.hasSession(req)) return next();
      const data = JSON.stringify(publicView(c, draft)).replace(/</g, '\\u003c');
      res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
      res.type('html').send(fs.readFileSync(PAGE, 'utf8').replace('"__DATA__"', () => data));
    }).catch(next);
  });

  app.post('/api/leads', noStore, rateLimit(30, 60 * 60 * 1000), small, needsDB, wrap(async (req, res) => {
    const c = await getConfig();
    const test = !c.enabled;
    if (test && !auth.hasSession(req)) return res.status(404).json({ error: 'No encontrado' });
    if (!isObject(req.body)) return res.status(400).json({ error: 'Faltan tus datos.' });
    if (req.body.consent !== true) return res.status(400).json({ error: 'Marca la casilla para poder enviarte el regalo.' });
    const lead = cleanLead(req.body);
    if (lead.error) return res.status(400).json({ error: lead.error });
    // Campo invisible: solo lo completan los robots
    if (!req.body.website) await saveLead(lead.value, test);
    res.json({ success: true, giftUrl: c.giftUrl, whatsapp: c.whatsapp });
    if (!req.body.website) sync();
  }));

  app.get('/api/admin/leads', auth.requireAdmin, wrap(async (req, res) => {
    const leads = await listLeads();
    res.json({
      config: await getConfig(),
      mail: { connected: await systeme.isConnected(), tag: systeme.TAG, problem: syncProblem },
      leads: leads.map(l => ({ id: String(l._id), name: l.name, email: l.email, phone: l.phone, source: l.source || '', test: !!l.test, createdAt: l.createdAt, sync: l.sync || 'pending', syncError: l.syncError || '' }))
    });
  }));
  app.post('/api/admin/leads/config', auth.requireAdmin, small, wrap(async (req, res) => {
    if (!isObject(req.body)) return res.status(400).json({ error: 'Datos inválidos' });
    const clean = cleanConfig(req.body);
    if (clean.error) return res.status(400).json({ error: clean.error });
    await saveValue(CONFIG_KEY, clean.value);
    config = clean.value;
    res.json({ success: true, config });
  }));
  app.post('/api/admin/leads/systeme', auth.requireAdmin, small, wrap(async (req, res) => {
    const apiKey = String(req.body?.apiKey || '').trim();
    if (!/^[\x21-\x7e]{20,300}$/.test(apiKey)) return res.status(400).json({ error: 'Pega la clave completa de systeme.io.' });
    try {
      await systeme.connect(apiKey);
    } catch (err) {
      if (!err.kind) throw err;
      return res.status(400).json({ error: 'No se pudo conectar: ' + err.message });
    }
    syncProblem = '';
    await sync();
    res.json({ success: true });
  }));
  app.delete('/api/admin/leads/systeme', auth.requireAdmin, wrap(async (req, res) => {
    await systeme.disconnect();
    syncProblem = '';
    res.json({ success: true });
  }));
  app.post('/api/admin/leads/sync', auth.requireAdmin, wrap(async (req, res) => {
    for (const lead of await listLeads()) if (lead.sync !== 'ok') await markSync(lead, 'pending');
    await sync();
    res.json({ success: true });
  }));
  app.delete('/api/admin/leads/:id', auth.requireAdmin, wrap(async (req, res) => {
    if (!/^[a-f0-9]{1,40}$/i.test(req.params.id)) return res.status(400).json({ error: 'Contacto inválido' });
    await deleteLead(req.params.id);
    res.json({ success: true });
  }));
};
