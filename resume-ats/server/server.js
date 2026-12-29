// Menyajikan halaman Lamar dan meneruskan empat tugas AI ke Claude. API key hanya ada di sini.
import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { createHash, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import '../js/ai.js';

const { PROMPTS, LANG } = globalThis.AI;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;
const PORT = Number(env.PORT) || 8080;
const KEY = (env.ANTHROPIC_API_KEY || '').trim();
const CODE = (env.ACCESS_CODE || '').trim();
const OPEN = env.OPEN_ACCESS === 'true'; // true: siapa pun boleh memakai AI tanpa kode
const DAILY = Number(env.DAILY_LIMIT) || 100;
const PER_HOUR = Number(env.HOURLY_LIMIT_PER_IP) || 20;
const MODEL = env.CLAUDE_MODEL || 'claude-opus-5-6';
// Tanpa key, atau tanpa kode dan tanpa izin terbuka yang tegas, fitur AI mati.
const AI_ON = !!KEY && (OPEN || CODE.length >= 8);
const client = AI_ON ? new Anthropic({ apiKey: KEY, timeout: 5 * 60_000 }) : null;

const PUBLIC = /^\/(?:index\.html|css\/[\w.-]+\.css|js\/[\w.-]+\.js|fonts\/[\w.-]+\.ttf)$/;
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', ttf: 'font/ttf' };
const HEADERS = {
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
  'strict-transport-security': 'max-age=31536000',
  'content-security-policy': "default-src 'self'; script-src 'self' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
};

const json = (res, status, body) => { res.writeHead(status, { ...HEADERS, 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
const err = (status, code) => Object.assign(new Error(code), { status, code });

// ---- Batas pemakaian (di memori; mulai dari nol saat server dimulai ulang) ----
const seen = new Map();
let day = '', used = 0;
setInterval(() => { const t = Date.now(); for (const [k, v] of seen) if (v.until < t) seen.delete(k); }, 600_000).unref();
function count(key, max, add = 1) {
  const t = Date.now();
  let e = seen.get(key);
  if (!e || e.until < t) { e = { n: 0, until: t + 3_600_000 }; seen.set(key, e); }
  if (e.n >= max) return false;
  e.n += add;
  return true;
}
// Traefik menambahkan alamat pengunjung di ujung X-Forwarded-For; bagian sebelumnya bisa dipalsukan.
const ipOf = req => String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress;
const sha = s => createHash('sha256').update(s).digest();

function authorize(req) {
  if (OPEN) return;
  let given = '';
  try { given = decodeURIComponent(String(req.headers['x-access-code'] || '')); } catch { /* dianggap kosong */ }
  if (!given) throw err(401, 'code_required');
  const k = 'salah:' + ipOf(req);
  if (!count(k, 10, 0)) throw err(429, 'too_many');
  if (!timingSafeEqual(sha(given), sha(CODE))) { count(k, 10); throw err(401, 'code_wrong'); }
}

// ---- Masukan ----
const text = (v, max) => { const s = typeof v === 'string' ? v : ''; if (s.length > max) throw err(413, 'too_long'); return s; };
const lang = v => (typeof v === 'string' && Object.hasOwn(LANG, v) ? v : 'en');
const CLEAN = {
  write: a => ({ raw: text(a.raw, 40_000), target: text(a.target, 300), lang: lang(a.lang) }),
  bullet: a => ({ text: text(a.text, 2_000), question: text(a.question, 1_000), answer: text(a.answer, 2_000), role: text(a.role, 300), facts: text(a.facts, 60_000), lang: lang(a.lang) }),
  terms: a => ({ job: text(a.job, 30_000) }),
  tailor: a => {
    const resume = a.resume && typeof a.resume === 'object' ? a.resume : {};
    text(JSON.stringify(resume), 60_000);
    return {
      resume, job: text(a.job, 30_000), facts: text(a.facts, 60_000), lang: lang(a.lang),
      claims: (Array.isArray(a.claims) ? a.claims : []).slice(0, 40).map(c => ({ term: text(c?.term, 200), detail: text(c?.detail, 1_000) })),
      missing: (Array.isArray(a.missing) ? a.missing : []).slice(0, 40).map(m => text(m, 200)),
    };
  },
};

async function body(req) {
  const parts = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > 400_000) throw err(413, 'too_long'); parts.push(c); }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')) || {}; } catch { throw err(400, 'bad_request'); }
}

async function ai(req, res) {
  if (!AI_ON) throw err(503, 'setup');
  if (!String(req.headers['content-type']).startsWith('application/json')) throw err(415, 'bad_request');
  authorize(req);
  const { op, args } = await body(req);
  if (typeof op !== 'string' || !Object.hasOwn(CLEAN, op)) throw err(400, 'bad_request');
  const prompt = PROMPTS[op](CLEAN[op](args && typeof args === 'object' ? args : {}));
  if (!count('pakai:' + ipOf(req), PER_HOUR)) throw err(429, 'rate_limited');
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) { day = today; used = 0; }
  if (used >= DAILY) throw err(429, 'daily_limit');
  used++;

  const stream = client.beta.messages.stream({
    model: MODEL, max_tokens: 32_000,
    thinking: { type: 'adaptive' }, output_config: { effort: 'medium' },
    betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    messages: [{ role: 'user', content: prompt }],
  });
  res.on('close', () => { if (!res.writableEnded) stream.abort(); });
  const send = o => { if (!res.headersSent) res.writeHead(200, { ...HEADERS, 'content-type': 'application/x-ndjson', 'cache-control': 'no-store', 'x-accel-buffering': 'no' }); res.write(JSON.stringify(o) + '\n'); };
  // Tanda hidup selama Claude berpikir, agar sambungan tidak dianggap mati.
  const beat = setInterval(() => send({}), 15_000);
  try {
    stream.on('text', d => send({ d }));
    const m = await stream.finalMessage();
    if (m.stop_reason === 'refusal') send({ error: 'refused' }); else send({ done: true, truncated: m.stop_reason === 'max_tokens' });
    console.log(JSON.stringify({ op, model: m.model, stop: m.stop_reason, in: m.usage.input_tokens, out: m.usage.output_tokens, today: used }));
    res.end();
  } finally { clearInterval(beat); }
}

const upstream = e => {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError || e instanceof Anthropic.NotFoundError) return 'setup';
  if (e instanceof Anthropic.RateLimitError) return 'rate_limited';
  // Kredit habis dan salah konfigurasi datang sebagai 400.
  if (e instanceof Anthropic.BadRequestError) return 'setup';
  return 'server';
};

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x').pathname;
    if (url === '/api/status' && req.method === 'GET') return json(res, 200, { ai: AI_ON, code: !OPEN });
    if (url === '/api/ai' && req.method === 'POST') return await ai(req, res);
    const file = url === '/' ? '/index.html' : url;
    if (!['GET', 'HEAD'].includes(req.method) || !PUBLIC.test(file)) return json(res, 404, { error: 'not_found' });
    const full = path.join(ROOT, file), st = statSync(full, { throwIfNoEntry: false });
    if (!st?.isFile()) return json(res, 404, { error: 'not_found' });
    res.writeHead(200, { ...HEADERS, 'content-type': TYPES[file.split('.').pop()], 'content-length': st.size, 'cache-control': file.endsWith('.ttf') ? 'public, max-age=604800' : 'no-cache' });
    if (req.method === 'HEAD') return res.end();
    createReadStream(full).on('error', () => res.destroy()).pipe(res);
  } catch (e) {
    const code = e.status && e.code && !(e instanceof Anthropic.APIError) ? e.code : upstream(e);
    // Isi CV tidak pernah dicatat.
    if (code === 'server' || code === 'setup') console.error(JSON.stringify({ error: code, name: e.name, status: e.status, type: e.error?.error?.type }));
    if (res.destroyed) return;
    if (res.headersSent) { res.end(JSON.stringify({ error: code }) + '\n'); return; }
    json(res, e instanceof Anthropic.APIError || !e.status ? 502 : e.status, { error: code });
  }
}).listen(PORT, () => console.log(`Lamar siap di port ${PORT}. AI: ${AI_ON ? MODEL : 'mati'}. Akses: ${OPEN ? 'terbuka' : 'dengan kode'}. Batas harian: ${DAILY}.`));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(0));
