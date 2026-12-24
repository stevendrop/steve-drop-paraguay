// Últimos videos del canal, leídos del feed público de YouTube (no necesita clave).
// Si YouTube falla se conserva la última lista; si nunca respondió, la web usa el video del panel.
const CHANNEL = 'UCYuYWVZqBAI4lAjQKDIlc1g'; // @stevecandia1272
const FEED = 'https://www.youtube.com/feeds/videos.xml?';
// La lista UULF trae solo los videos largos. La del canal incluye Shorts, que se descartan por su enlace.
const SOURCES = [`${FEED}playlist_id=UULF${CHANNEL.slice(2)}`, `${FEED}channel_id=${CHANNEL}`];
const MAX_VIDEOS = 4;
const REFRESH = 30 * 60 * 1000;
const RETRY = 2 * 60 * 1000;

let videos = [];

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" };
const decode = s => s.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, e) => ENTITIES[e]);
const pick = (xml, regex) => decode((xml.match(regex) || [])[1] || '').trim();

function summary(text) {
  const clean = text.replace(/https?:\/\/\S+/g, '').replace(/#[^\s#]+/g, '').replace(/\s+/g, ' ').trim();
  if (clean.length <= 220) return clean;
  return clean.slice(0, 220).replace(/\s+\S*$/, '').replace(/[.,;:\s]+$/, '') + '…';
}

function parseFeed(xml) {
  return xml.split('<entry>').slice(1).map(entry => ({
    id: pick(entry, /<yt:videoId>([\w-]{11})<\/yt:videoId>/),
    title: pick(entry, /<title>([\s\S]*?)<\/title>/),
    desc: summary(pick(entry, /<media:description>([\s\S]*?)<\/media:description>/)),
    published: pick(entry, /<published>([^<]*)<\/published>/),
    short: entry.includes('youtube.com/shorts/')
  })).filter(v => v.id && v.title && !v.short)
    .sort((a, b) => b.published.localeCompare(a.published))
    .slice(0, MAX_VIDEOS)
    .map(({ short, ...v }) => v);
}

async function load() {
  for (const url of SOURCES) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`respuesta ${res.status}`);
      const list = parseFeed(await res.text());
      if (list.length) return list;
    } catch (err) {
      console.warn('⚠️ No se pudieron leer los videos de YouTube:', err.message);
    }
  }
  return null;
}

async function refresh() {
  const list = await load();
  if (list) videos = list;
  setTimeout(refresh, list ? REFRESH : RETRY).unref();
}

refresh();

module.exports = { latestVideos: () => videos, parseFeed };
