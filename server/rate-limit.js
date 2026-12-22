// Límite simple por IP, en memoria.
module.exports = function rateLimit(max, windowMs) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [ip, h] of hits) if (h.reset < now) hits.delete(ip);
  }, windowMs).unref();

  return (req, res, next) => {
    const ip = req.headers['cf-connecting-ip'] || req.socket.remoteAddress;
    const now = Date.now();
    let h = hits.get(ip);
    if (!h || h.reset < now) hits.set(ip, h = { count: 0, reset: now + windowMs });
    if (++h.count > max) return res.status(429).json({ error: 'Demasiados intentos. Espera unos minutos.' });
    next();
  };
};
