const express = require('express');
const cors = require('cors');
const path = require('path');
const { readDB, writeDB, whenReady } = require('./db');
const auth = require('./auth');
const sanitize = require('./sanitize');
const rateLimit = require('./rate-limit');
const { latestVideos } = require('./youtube');
const leadRoutes = require('./leads');

const app = express();
const PORT = process.env.PORT || 3001;
const ROOT = path.join(__dirname, '..');
const MINUTE = 60 * 1000;

app.disable('x-powered-by');

// Hasta que la base real esté cargada no se responde con datos de ejemplo.
const needsDB = async (req, res, next) => {
  if (await whenReady(10000)) return next();
  res.status(503).json({ error: 'Base de datos no disponible. Intenta de nuevo en unos segundos.' });
};
const noStore = (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); };
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

// ─── API pública ──────────────────────────────────────────────────────────────
app.get('/api/public-content', cors(), needsDB, (req, res) => {
  const db = readDB();
  const s = db.settings || {};
  res.json({
    // Solo los datos que la web necesita mostrar
    settings: {
      contactPhone: s.contactPhone,
      bankName: s.bankName,
      accountHolder: s.accountHolder,
      whatsappSupportPhone: s.whatsappSupportPhone
    },
    hero: db.hero,
    plans: (db.plans || []).filter(p => p.active !== false),
    faqs: db.faqs || [],
    aiTools: db.aiTools || {},
    socials: db.socials || {},
    youtubeVideo: db.youtubeVideo || null,
    youtubeLatest: latestVideos()
  });
});

app.options('/api/solicitudes', cors());
app.post('/api/solicitudes', cors(), rateLimit(20, 60 * MINUTE), express.json({ limit: '15mb' }), needsDB, wrap(async (req, res) => {
  if (!sanitize.isObject(req.body)) return res.status(400).json({ error: 'Datos de solicitud requeridos' });
  const solicitud = sanitize.solicitud(req.body);
  if (!solicitud.firstName) return res.status(400).json({ error: 'Datos de solicitud requeridos' });
  if (!sanitize.hasReceipt(req.body)) return res.status(400).json({ error: 'Falta el comprobante de pago. Subí una foto, captura o PDF.' });

  const db = readDB();
  // Un reintento por mala conexión no duplica la solicitud
  if ((db.solicitudes || []).some(s => s.id === solicitud.id)) return res.json({ success: true });
  await writeDB({ ...db, solicitudes: [solicitud, ...(db.solicitudes || [])] });
  res.json({ success: true, message: 'Solicitud registrada correctamente en el servidor' });
}));

// ─── Sesión del administrador ─────────────────────────────────────────────────
app.use(['/api/auth', '/api/admin'], noStore, needsDB);
const passwordLimit = rateLimit(10, 15 * MINUTE);
const smallJson = express.json({ limit: '10kb' });

app.get('/api/auth/me', (req, res) => res.json({ authenticated: auth.hasSession(req) }));

app.post('/api/auth/login', passwordLimit, smallJson, wrap(async (req, res) => {
  if (!await auth.verifyPassword(req.body?.password)) {
    return res.status(401).json({ error: 'Contraseña incorrecta' });
  }
  auth.startSession(req, res);
  res.json({ success: true });
}));

app.post('/api/auth/logout', (req, res) => {
  auth.endSession(req, res);
  res.json({ success: true });
});

app.post('/api/admin/password', auth.requireAdmin, passwordLimit, smallJson, wrap(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!await auth.verifyPassword(currentPassword)) {
    return res.status(403).json({ error: 'La contraseña actual ingresada es incorrecta.' });
  }
  if (typeof newPassword !== 'string' || newPassword.length < auth.MIN_PASSWORD || newPassword.length > 200) {
    return res.status(400).json({ error: `La nueva contraseña debe tener al menos ${auth.MIN_PASSWORD} caracteres.` });
  }
  await auth.changePassword(newPassword);
  auth.startSession(req, res);
  res.json({ success: true });
}));

// ─── Datos del panel (solo con sesión) ────────────────────────────────────────
app.get('/api/admin/db', auth.requireAdmin, (req, res) => res.json(sanitize.database(readDB())));

app.post('/api/admin/db', auth.requireAdmin, express.json({ limit: '50mb' }), wrap(async (req, res) => {
  if (!sanitize.isObject(req.body) || !sanitize.isObject(req.body.settings)) {
    return res.status(400).json({ error: 'Formato de base de datos inválido' });
  }
  await writeDB(sanitize.database(req.body));
  res.json({ success: true, message: 'Base de datos guardada exitosamente' });
}));

// ─── Página de captación (/regalo) y sus contactos ───────────────────────────
leadRoutes(app, { needsDB, noStore, wrap });

app.use('/api', (req, res) => res.status(404).json({ error: 'No encontrado' }));

// ─── Archivos de la web ───────────────────────────────────────────────────────
// El código del servidor y las dependencias no se publican.
app.use((req, res, next) => {
  let p;
  try { p = path.posix.normalize(decodeURIComponent(req.path).replace(/\\/g, '/')); } catch { return res.status(400).end(); }
  if (/^\/+(server|node_modules|src|tools|package(-lock)?\.json|db\.js)(\/|$)/i.test(p) || /\/\.(?!well-known)/.test(p) || /\.jsx$/i.test(p)) return res.status(404).end();
  next();
});

const noFrame = (req, res, next) => { res.set('X-Frame-Options', 'DENY'); next(); };
app.use(['/admin', '/admin.html'], noFrame);
// Los archivos con ?v= cambian de dirección al cambiar de contenido; las páginas siempre se revisan.
const setCache = (res, file) => {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  if (rel.startsWith('assets/')) {
    res.set('Cache-Control', res.req.query.v ? 'public, max-age=31536000, immutable' : 'no-cache');
  } else if (rel.startsWith('img/')) {
    res.set('Cache-Control', 'public, max-age=2592000');
  } else if (rel.startsWith('guias/')) {
    // Regalos descargables: siempre la última versión y fuera de los buscadores.
    res.set({ 'Cache-Control': 'no-cache', 'X-Robots-Tag': 'noindex' });
  } else if (/\.html$/.test(rel)) {
    res.set('Cache-Control', 'no-cache');
  }
};
app.use(express.static(ROOT, { setHeaders: setCache }));
app.get('/admin', (req, res) => res.sendFile(path.join(ROOT, 'admin.html')));
app.get('*', (req, res) => res.sendFile(path.join(ROOT, 'index.html')));

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || 500;
  if (status >= 500) console.error('Error del servidor:', err.message);
  res.status(status).json({ error: status === 413 ? 'El archivo es demasiado grande.' : 'No se pudo completar la operación.' });
});

app.listen(PORT, () => console.log(`🚀 Servidor Steve Drop activo en el puerto ${PORT}`));
