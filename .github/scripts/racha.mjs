import crypto from 'node:crypto';
import fs from 'node:fs';
import webpush from 'web-push';

const SITE = 'https://hd6vpgyj85-rgb.github.io/mi-musica/';
const P = JSON.parse(fs.readFileSync('public.json', 'utf8'));
const { VAPID_PUBLIC, VAPID_PRIVATE } = process.env;
if (!VAPID_PRIVATE) { console.log('Falta el secreto VAPID_PRIVATE'); process.exit(0); }
webpush.setVapidDetails(SITE, VAPID_PUBLIC, VAPID_PRIVATE);

const enc = s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const hmac = (k, d) => crypto.createHmac('sha256', k).update(d).digest();
function sign(key, extra = {}) {
  const host = P.endpoint, region = host.split('.')[1];
  const now = new Date().toISOString().replace(/[:-]|\.\d{3}/g, ''), date = now.slice(0, 8), scope = `${date}/${region}/s3/aws4_request`;
  const q = { 'X-Amz-Algorithm': 'AWS4-HMAC-SHA256', 'X-Amz-Credential': `${P.keyID}/${scope}`, 'X-Amz-Date': now, 'X-Amz-Expires': '600', 'X-Amz-SignedHeaders': 'host', ...extra };
  const qs = Object.keys(q).sort().map(k => enc(k) + '=' + enc(q[k])).join('&');
  const path = '/' + P.bucket + (key ? '/' + key.split('/').map(enc).join('/') : '');
  const canon = `GET\n${path}\n${qs}\nhost:${host}\n\nhost\nUNSIGNED-PAYLOAD`;
  const sts = `AWS4-HMAC-SHA256\n${now}\n${scope}\n${crypto.createHash('sha256').update(canon).digest('hex')}`;
  let k = hmac('AWS4' + P.applicationKey, date); k = hmac(k, region); k = hmac(k, 's3'); k = hmac(k, 'aws4_request');
  return `https://${host}${path}?${qs}&X-Amz-Signature=${hmac(k, sts).toString('hex')}`;
}

async function list(prefix) {
  const keys = []; let tok = '';
  for (let i = 0; i < 20; i++) {
    const q = { 'list-type': '2', prefix }; if (tok) q['continuation-token'] = tok;
    const r = await fetch(sign('', q)); if (!r.ok) throw new Error('Lista HTTP ' + r.status);
    const x = await r.text();
    keys.push(...[...x.matchAll(/<Key>([^<]*)<\/Key>/g)].map(m => m[1]));
    const t = x.match(/<NextContinuationToken>([^<]*)</); if (!t) break; tok = t[1];
  }
  return keys;
}

const dayOf = t => new Date(t).toISOString().slice(0, 10);
const diff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const dias = n => n === 1 ? 'día' : 'días';

function message(s, today) {
  const gap = s.last ? diff(s.last, today) - 1 : 0;
  if (gap > 7) return null;
  const left = (s.frz || 0) - Math.max(0, gap), n = s.n || 0;
  if (n > 0 && left >= 0) return {
    title: `🔥 Tu racha de ${n} ${dias(n)} está en juego`,
    body: left > 0 ? `Escucha una canción antes de medianoche. Si no, se usará 1 de tus ${left} congeladores.` : 'Escucha una canción antes de medianoche o la perderás. Ya no te quedan congeladores.'
  };
  return { title: '🎵 ¿Una canción para hoy?', body: 'Escucha algo hoy y empieza una nueva racha.' };
}

const keys = (await list('pedidos/push/')).filter(k => k.endsWith('.json'));
let sent = 0, gone = 0;
for (const key of keys) {
  let s;
  try { const r = await fetch(sign(key)); if (!r.ok) continue; s = await r.json(); } catch { continue; }
  if (!s || s.off || !s.sub || !s.sub.endpoint) continue;
  const local = Date.now() + (Number(s.tz) || 0) * 60000, hour = new Date(local).getUTCHours(), today = dayOf(local);
  if (hour !== Number(s.h ?? 20) || s.last === today) continue;
  const m = message(s, today); if (!m) continue;
  try { await webpush.sendNotification(s.sub, JSON.stringify({ ...m, tag: 'racha', url: SITE }), { TTL: 4 * 3600, urgency: 'high' }); sent++; }
  catch (e) { if (e.statusCode === 404 || e.statusCode === 410) gone++; else console.log('Error', key, e.statusCode || e.message); }
}
console.log(`Suscripciones: ${keys.length} · Enviados: ${sent} · Vencidas: ${gone}`);
