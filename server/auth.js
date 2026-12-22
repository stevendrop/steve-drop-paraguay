const crypto = require('crypto');
const { promisify } = require('util');
const { getAuth, saveAuth } = require('./db');

const scrypt = promisify(crypto.scrypt);
const COOKIE = 'sd_admin';
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_PASSWORD = 10;

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = (await scrypt(password, salt, 64)).toString('hex');
  return { salt, hash };
}

async function verifyPassword(password) {
  if (typeof password !== 'string' || !password || password.length > 200) return false;
  const { salt, hash } = getAuth();
  const candidate = await scrypt(password, salt, 64);
  return crypto.timingSafeEqual(candidate, Buffer.from(hash, 'hex'));
}

// Cambiar la clave renueva el secreto, así que cierra todas las sesiones abiertas.
async function changePassword(password) {
  await saveAuth({ ...(await hashPassword(password)), secret: crypto.randomBytes(32).toString('hex') });
}

function sign(value) {
  return crypto.createHmac('sha256', getAuth().secret).update(value).digest('hex');
}

function isHttps(req) {
  return String(req.headers['x-forwarded-proto'] || '').startsWith('https');
}

function startSession(req, res) {
  const expires = String(Date.now() + SESSION_MS);
  res.cookie(COOKIE, `${expires}.${sign(expires)}`, {
    httpOnly: true, sameSite: 'strict', secure: isHttps(req), maxAge: SESSION_MS, path: '/'
  });
}

function endSession(req, res) {
  res.clearCookie(COOKIE, { httpOnly: true, sameSite: 'strict', secure: isHttps(req), path: '/' });
}

function hasSession(req) {
  const match = String(req.headers.cookie || '').match(/(?:^|;\s*)sd_admin=(\d+)\.([a-f0-9]{64})(?:;|$)/);
  if (!match || Number(match[1]) < Date.now()) return false;
  return crypto.timingSafeEqual(Buffer.from(match[2], 'hex'), Buffer.from(sign(match[1]), 'hex'));
}

function requireAdmin(req, res, next) {
  if (!hasSession(req)) return res.status(401).json({ error: 'Sesión no válida' });
  next();
}

module.exports = { MIN_PASSWORD, verifyPassword, changePassword, startSession, endSession, hasSession, requireAdmin };
