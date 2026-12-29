// Menyajikan halaman Lamar dan meneruskan empat tugas AI ke Claude. API key hanya ada di sini.
import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import '../js/ai.js';
import { config, openStore } from './store.js';
import { providers } from './auth.js';

const { PROMPTS, LANG } = globalThis.AI;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;
const PORT = Number(env.PORT) || 8080;
const KEY = (env.ANTHROPIC_API_KEY || '').trim();
const ORIGIN = (env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const BUDGET = Number(env.MONTHLY_BUDGET_USD ?? 5); // batas biaya Claude seluruh situs per bulan (UTC)
const PER_HOUR = Number(env.HOURLY_LIMIT) || 20;
const MODEL = env.CLAUDE_MODEL || 'claude-opus-5-6';
const ADMINS = new Set((env.ADMIN_EMAILS || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean));
const CONTACT = /^(https:\/\/|mailto:)/.test(env.CONTACT_URL || '') ? env.CONTACT_URL : '';
const store = openStore(env.DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), 'data'));
const auth = providers(env, ORIGIN);
// Tanpa key atau tanpa cara masuk, fitur AI mati dan bagian lain tetap jalan.
const AI_ON = !!KEY && auth.names.length > 0 && BUDGET > 0;
const client = AI_ON ? new Anthropic({ apiKey: KEY, timeout: 5 * 60_000 }) : null;

const PUBLIC = /^\/(?:(?:index|admin|privasi)\.html|css\/[\w.-]+\.css|js\/[\w.-]+\.js|fonts\/[\w.-]+\.ttf)$/;
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', ttf: 'font/ttf' };
const HEADERS = {
  'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'x-frame-options': 'DENY',
  'strict-transport-security': 'max-age=31536000',
  'content-security-policy': "default-src 'self'; script-src 'self' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
};

const json = (res, status, body) => { res.writeHead(status, { ...HEADERS, 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
const err = (status, code) => Object.assign(new Error(code), { status, code });

// ---- Sesi dan batas ----
const cookies = req => Object.fromEntries(String(req.headers.cookie || '').split(/;\s*/).filter(Boolean).map(c => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)]; }));
const setCookie = (name, v, age, site = 'Lax') => `${name}=${v}; Path=/; HttpOnly; Secure; SameSite=${site}; Max-Age=${age}`;
const SID = '__Host-lamar', OAUTH = '__Host-lamar-oauth';
const userOf = req => store.bySession(cookies(req)[SID]);
const isAdmin = u => !!u?.email && ADMINS.has(u.email.toLowerCase());
const hits = new Map(), active = new Set();
let reserved = 0;
const RESERVE = 0.3; // perkiraan biaya terbesar satu permintaan, ditahan selama berjalan
setInterval(() => { const t = Date.now(); for (const [k, v] of hits) if (v.until < t) hits.delete(k); }, 600_000).unref();
function hit(id) {
  const t = Date.now();
  let e = hits.get(id);
  if (!e || e.until < t) hits.set(id, e = { n: 0, until: t + 3_600_000 });
  return ++e.n <= PER_HOUR;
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
  const u = userOf(req);
  if (!u) throw err(401, 'login_required');
  const { op, args } = await body(req);
  if (typeof op !== 'string' || !Object.hasOwn(CLEAN, op)) throw err(400, 'bad_request');
  const prompt = PROMPTS[op](CLEAN[op](args && typeof args === 'object' ? args : {}));
  if (!store.allowed(u, op)) throw err(403, 'plan_op');
  if (active.has(u.id)) throw err(429, 'busy');
  if (!hit(u.id)) throw err(429, 'too_many');
  if (store.spentThisMonth() + reserved + RESERVE > BUDGET) throw err(429, 'site_limit');
  const refund = store.charge(u.id, op);
  if (!refund) throw err(402, 'no_credit');

  active.add(u.id); reserved += RESERVE;
  let sent = 0, billed = false, stream;
  const send = o => { if (res.destroyed) return; if (!res.headersSent) res.writeHead(200, { ...HEADERS, 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' }); res.write(JSON.stringify(o) + '\n'); };
  // Tanda hidup selama Claude berpikir, agar sambungan tidak dianggap mati.
  const beat = setInterval(() => send({}), 15_000);
  try {
    stream = client.beta.messages.stream({
      model: MODEL, max_tokens: 32_000,
      thinking: { type: 'adaptive' }, output_config: { effort: 'medium' },
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      messages: [{ role: 'user', content: prompt }],
    });
    res.on('close', () => { if (!res.writableEnded) stream.abort(); });
    stream.on('text', d => { sent += d.length; send({ d }); });
    const m = await stream.finalMessage();
    billed = true;
    const runs = m.usage.iterations?.length ? m.usage.iterations : [m.usage];
    for (const r of runs) store.record(u.id, op, r.model || m.model, r.input_tokens || 0, r.output_tokens || 0);
    if (m.stop_reason === 'refusal' || m.stop_reason === 'max_tokens') refund();
    if (m.stop_reason === 'refusal') send({ error: 'refused' }); else send({ done: true, truncated: m.stop_reason === 'max_tokens' });
    res.end();
  } catch (e) {
    // Dibatalkan pengguna setelah teks mulai keluar tetap memakai kredit; selain itu dikembalikan.
    if (!res.destroyed || !sent) refund();
    throw e;
  } finally {
    // Biaya permintaan yang terputus tidak dilaporkan API, jadi dicatat dengan perkiraan yang sengaja tinggi.
    if (!billed && (sent || res.destroyed)) store.record(u.id, op, MODEL, Math.ceil(prompt.length / 2), 4000 + Math.ceil(sent / 2));
    clearInterval(beat); active.delete(u.id); reserved = Math.max(0, reserved - RESERVE);
  }
}

// ---- Akun ----
const redirect = (res, to, set = []) => { res.writeHead(303, { ...HEADERS, location: to, 'cache-control': 'no-store', 'set-cookie': set }); res.end(); };
async function callback(req, res, name, url) {
  const clear = setCookie(OAUTH, '', 0, 'None');
  try {
    let params = Object.fromEntries(url.searchParams);
    if (req.method === 'POST') { let s = ''; for await (const c of req) { s += c; if (s.length > 20_000) throw new Error('size'); } params = Object.fromEntries(new URLSearchParams(s)); }
    const who = await auth.finish(name, params, cookies(req)[OAUTH]);
    redirect(res, '/', [clear, setCookie(SID, store.newSession(store.login(who)), 30 * 86400)]);
  } catch (e) {
    if (e.message !== 'cancelled') console.error(JSON.stringify({ error: 'login', provider: name, why: e.message }));
    redirect(res, '/#gagal-masuk', [clear]);
  }
}
function status(req) {
  const u = userOf(req);
  return {
    ai: AI_ON, login: auth.names, user: u ? { ...store.view(u), admin: isAdmin(u) } : null, costs: config.costs, contact: CONTACT,
    plans: Object.entries(config.plans).filter(([, p]) => p.public).map(([id, p]) => ({ id, name: p.name, price: p.price, period: p.period, days: p.days, credits: p.credits, features: p.features })),
  };
}
async function post(req, res, route) {
  // Cegah permintaan dari situs lain memakai sesi pengunjung.
  if (req.headers.origin !== ORIGIN || !String(req.headers['content-type']).startsWith('application/json')) throw err(403, 'bad_request');
  if (route === '/api/ai') return ai(req, res);
  const u = userOf(req);
  if (!u) throw err(401, 'login_required');
  const b = await body(req);
  if (route === '/api/logout') { store.endSession(cookies(req)[SID]); res.setHeader('set-cookie', setCookie(SID, '', 0)); return json(res, 200, { ok: true }); }
  if (route === '/api/account/delete') { store.remove(u.id); res.setHeader('set-cookie', setCookie(SID, '', 0)); return json(res, 200, { ok: true }); }
  if (route.startsWith('/api/admin/') && !isAdmin(u)) throw err(403, 'forbidden');
  if (route === '/api/admin/users') return json(res, 200, { users: store.list(text(b.search, 100)), spent: store.spentThisMonth(), budget: BUDGET, plans: Object.entries(config.plans).map(([id, p]) => ({ id, name: p.name, period: p.period })) });
  if (route === '/api/admin/grant') {
    const int = (v, lo, hi) => { if (!Number.isInteger(v) || v < lo || v > hi) throw err(400, 'bad_request'); return v; };
    const g = {};
    if (b.plan !== undefined) { if (typeof b.plan !== 'string' || !Object.hasOwn(config.plans, b.plan)) throw err(400, 'bad_request'); g.plan = b.plan; g.months = int(b.months ?? 1, 1, 24); }
    if (b.extra !== undefined) g.extra = int(b.extra, -10_000, 10_000);
    return json(res, store.grant(int(b.id, 1, 1e12), g) ? 200 : 404, { ok: true });
  }
  throw err(404, 'not_found');
}

const upstream = e => {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError || e instanceof Anthropic.NotFoundError) return 'setup';
  if (e instanceof Anthropic.RateLimitError) return 'upstream_busy';
  // Kredit habis dan salah konfigurasi datang sebagai 400.
  if (e instanceof Anthropic.BadRequestError) return 'setup';
  return 'server';
};

http.createServer(async (req, res) => {
  try {
    const full_ = new URL(req.url, 'http://x'), url = full_.pathname;
    if (url === '/api/status' && req.method === 'GET') return json(res, 200, status(req));
    if (url.startsWith('/api/') && req.method === 'POST') return await post(req, res, url);
    const a = url.match(/^\/auth\/(google|apple)(\/callback)?$/);
    if (a && auth.has(a[1])) {
      if (a[2] && req.method === (a[1] === 'apple' ? 'POST' : 'GET')) return await callback(req, res, a[1], full_);
      if (!a[2] && req.method === 'GET') { const b = auth.begin(a[1]); return redirect(res, b.url, [setCookie(OAUTH, b.cookie, 600, 'None')]); }
    }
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
}).listen(PORT, () => console.log(`Lamar siap di port ${PORT}. AI: ${AI_ON ? MODEL : 'mati'}. Masuk: ${auth.names.join(', ') || 'belum diatur'}. Batas bulanan: $${BUDGET}.`));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(0));
