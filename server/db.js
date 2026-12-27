const crypto = require('crypto');
const mongoose = require('mongoose');
const { VERSION: CONTENT_VERSION, updateContent } = require('./content-update');

const MONGODB_URI = process.env.MONGODB_URI;
const DB_NAME = 'steve-drop';
const COLLECTION_KEY = 'STEVE_DROP_DB_V1';
const AUTH_KEY = 'STEVE_DROP_AUTH_V1';
const CONTENT_KEY = 'STEVE_DROP_CONTENT_VERSION';

// Hash (scrypt) de la clave aleatoria inicial del panel. Solo vale hasta que se cambie desde el panel.
const INITIAL_AUTH = {
  salt: '0fee027b4f7ea638a2750501fded8658',
  hash: '49edf0df26865f43949596612eb1b60d09ac830fd6ea79d94862410dd404a6a7532c4f92364a7e8080160b49cd6c0f48743a4fea249f1b1c0505ebfc9a912c40'
};

// ─── Schema ───────────────────────────────────────────────────────────────────
const kvSchema = new mongoose.Schema({
  key:   { type: String, required: true, unique: true },
  value: { type: mongoose.Schema.Types.Mixed, required: true }
}, { collection: 'kv_store' });

const KVStore = mongoose.models.KVStore || mongoose.model('KVStore', kvSchema);

// ─── In-memory cache (desaparece solo si el proceso se reinicia; se restaura desde Mongo) ─
let inMemoryCache = null;

// ─── Base de datos inicial ────────────────────────────────────────────────────
const INITIAL_DB = {
  settings: {
    contactPhone: "0974804611",
    bankName: "Banco Familiar",
    accountHolder: "Aún no definido"
  },
  hero: {
    badge: "Formación premium · Paraguay",
    subtitle: "Aprende el mismo sistema que me permitió vivir completamente del Dropshipping desde diciembre de 2025 y que ya ayudó a más de 200 alumnos a construir negocios reales."
  },
  plans: [
    {
      id: "inicio",
      name: "Inicio",
      tagline: "Aprende el sistema",
      price: "210.000",
      oldPrice: "",
      badge: "Formación Básica",
      highlight: false,
      active: true,
      displayOrder: 1,
      features: [
        "Curso completo paso a paso",
        "Meta Ads para Paraguay",
        "Configuración de Shopify",
        "Landing Pages de alta conversión",
        "Copywriting persuasivo",
        "Edición de videos publicitarios",
        "Más de 10 horas de respuestas a dudas",
        "30 días de acceso a comunidad",
        "4 mentorías grupales en vivo",
        "Acceso a Steve Candia AI Copy"
      ]
    },
    {
      id: "impulso",
      name: "Impulso",
      tagline: "Acelera tus resultados",
      price: "697.000",
      oldPrice: "",
      badge: "Más Vendido",
      highlight: false,
      active: true,
      displayOrder: 2,
      features: [
        "Todo lo incluido en nivel Inicio",
        "3 meses de acceso a comunidad",
        "30 días de soporte privado 1 a 1",
        "3 mentorías privadas en vivo",
        "Productos ganadores constantemente",
        "Acceso a Steve Candia AI Hunter"
      ]
    },
    {
      id: "elite",
      name: "Elite",
      tagline: "Escala tu negocio",
      price: "1.600.000",
      oldPrice: "",
      badge: "Acompañamiento VIP",
      highlight: true,
      active: true,
      displayOrder: 3,
      features: [
        "Todo lo incluido en nivel Impulso",
        "6 meses de acceso a comunidad",
        "6 meses de soporte prioritario",
        "9 mentorías privadas 1 a 1 en vivo",
        "Catálogo VIP de productos ganadores",
        "Acceso completo a Steve Candia AI Builder"
      ]
    }
  ],
  faqs: [
    { id: "faq1", question: "¿Cuánto tiempo tengo acceso al contenido?", answer: "El acceso al curso es de por vida. La comunidad, soporte y mentorías dependen del nivel que elijas." },
    { id: "faq2", question: "¿Las mentorías son en vivo?", answer: "Sí. Cada nivel incluye mentorías grupales o privadas en vivo, donde resolvemos casos reales." },
    { id: "faq3", question: "¿Funciona en Paraguay?", answer: "Sí. El sistema está adaptado al mercado local, incluyendo pasarela de pago, logística y productos." }
  ],
  youtubeVideo: {
    url: "https://youtu.be/QGSU5sGkmc0?si=-V-v-QFjHICqyuJF",
    title: "🔥 GYM, NEGOCIOS Y DROPSHIPPING: Así fue Steve Drop Experience",
    desc: "De 0 a 100 vendiendo productos físicos en Paraguay. Así vivimos una experiencia diferente de dropshipping y e-commerce con Dropi.",
    badge: "Canal Oficial de YouTube",
    btnText: "Ver Video en YouTube",
    channelUrl: "https://youtube.com/@stevecandia1272?si=565jQKG-pwKS8gj3"
  },
  solicitudes: [],
  members: []
};

// ─── Conexión a MongoDB ───────────────────────────────────────────────────────
let authCache = null; // { salt, hash, secret }
let ready = false;
let markReady;
const readyPromise = new Promise(resolve => { markReady = resolve; });

function setReady() {
  ready = true;
  markReady(true);
}

// Espera a que la base esté cargada; devuelve false si no lo está a tiempo.
function whenReady(timeoutMs) {
  if (ready) return Promise.resolve(true);
  return Promise.race([
    readyPromise,
    new Promise(resolve => setTimeout(() => resolve(false), timeoutMs))
  ]);
}

function newAuth() {
  return { ...INITIAL_AUTH, secret: crypto.randomBytes(32).toString('hex') };
}

function saveDoc(key, value) {
  return KVStore.findOneAndUpdate({ key }, { key, value }, { upsert: true, new: true });
}

async function connectMongo() {
  if (!MONGODB_URI) {
    console.warn('⚠️ MONGODB_URI no está definida: modo de prueba, los datos solo viven en memoria.');
    inMemoryCache = updateContent(INITIAL_DB);
    authCache = newAuth();
    return setReady();
  }
  try {
    if (mongoose.connection.readyState !== 1) await mongoose.connect(MONGODB_URI, { dbName: DB_NAME });
    await initFromMongo();
    console.log('✅ Conectado a MongoDB Atlas correctamente');
    setReady();
  } catch (err) {
    console.error('❌ Error al conectar con MongoDB, se reintenta en 10 s:', err.message);
    setTimeout(connectMongo, 10000);
  }
}

// ─── Carga inicial desde MongoDB ─────────────────────────────────────────────
async function initFromMongo() {
  const [doc, authDoc] = await Promise.all([
    KVStore.findOne({ key: COLLECTION_KEY }).lean(),
    KVStore.findOne({ key: AUTH_KEY }).lean()
  ]);

  if (!authDoc?.value) {
    const auth = newAuth();
    await saveDoc(AUTH_KEY, auth);
    authCache = auth;
  } else {
    authCache = authDoc.value;
  }

  if (doc?.value) {
    inMemoryCache = doc.value;
    console.log(`✅ DB restaurada desde MongoDB. Miembros: ${(doc.value.members || []).length}, Solicitudes: ${(doc.value.solicitudes || []).length}`);
    // La clave antigua se guardaba en texto plano: se elimina.
    if (doc.value.settings && 'adminPassword' in doc.value.settings) {
      delete doc.value.settings.adminPassword;
      await saveDoc(COLLECTION_KEY, doc.value);
    }
  } else {
    console.log('ℹ️ Primera vez: inicializando DB en MongoDB Atlas...');
    await saveDoc(COLLECTION_KEY, INITIAL_DB);
    inMemoryCache = structuredClone(INITIAL_DB);
  }

  const contentDoc = await KVStore.findOne({ key: CONTENT_KEY }).lean();
  const contentVersion = contentDoc?.value || 0;
  if (contentVersion < CONTENT_VERSION) {
    const updated = updateContent(inMemoryCache, contentVersion);
    await saveDoc(COLLECTION_KEY, updated);
    await saveDoc(CONTENT_KEY, CONTENT_VERSION);
    inMemoryCache = updated;
    console.log('✅ Textos de la web actualizados');
  }
}

// Conectar al iniciar el módulo
connectMongo();

// ─── Lectura y escritura ──────────────────────────────────────────────────────
function readDB() {
  return inMemoryCache;
}

// Lanza un error si MongoDB no guarda, para que el panel no diga "guardado" sin estarlo.
async function writeDB(data) {
  // Protección anti-borrado: nunca sobreescribir con 0 miembros si ya había datos
  const currentMembers = (inMemoryCache?.members || []).length;
  const newMembers = (data?.members || []).length;
  if (currentMembers > 0 && newMembers === 0) {
    console.warn(`⚠️ writeDB: se conservan ${currentMembers} miembros frente a una lista vacía.`);
    data.members = inMemoryCache.members;
    data.solicitudes = data.solicitudes?.length > 0 ? data.solicitudes : (inMemoryCache.solicitudes || []);
  }

  inMemoryCache = data;
  if (MONGODB_URI) await saveDoc(COLLECTION_KEY, data);
}

// Valores sueltos que no forman parte de la base que edita el panel
async function readValue(key) {
  if (!MONGODB_URI) return null;
  return (await KVStore.findOne({ key }).lean())?.value || null;
}

async function saveValue(key, value) {
  if (MONGODB_URI) await saveDoc(key, value);
}

function getAuth() {
  return authCache;
}

async function saveAuth(auth) {
  if (MONGODB_URI) await saveDoc(AUTH_KEY, auth);
  authCache = auth;
}

module.exports = { readDB, writeDB, whenReady, readValue, saveValue, getAuth, saveAuth };
