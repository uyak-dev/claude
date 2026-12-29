const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { generateKeyPairSync } = require('node:crypto');
const { mkdtempSync } = require('node:fs');

const DIR = path.join(__dirname, '..'), PORT = 18231, O = `http://localhost:${PORT}`;
let mode = 'ok', up, srv, log = '';
const sse = (r, t, d) => r.write(`event: ${t}\ndata: ${JSON.stringify({ type: t, ...d })}\n\n`);

test.before(async () => {
  up = http.createServer((q, r) => {
    q.resume(); q.on('end', () => {
      if (mode === 'fail') { r.writeHead(400, { 'content-type': 'application/json' }); return r.end('{"type":"error","error":{"type":"invalid_request_error","message":"credit"}}'); }
      r.writeHead(200, { 'content-type': 'text/event-stream' });
      sse(r, 'message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 1 } } });
      sse(r, 'content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
      sse(r, 'content_block_delta', { index: 0, delta: { type: 'text_delta', text: '{"text":"ok"}' } });
      sse(r, 'content_block_stop', { index: 0 });
      sse(r, 'message_delta', { delta: { stop_reason: mode === 'refusal' ? 'refusal' : 'end_turn', stop_sequence: null }, usage: { output_tokens: mode === 'mahal' ? 230000 : 1000 } });
      sse(r, 'message_stop', {}); r.end();
    });
  }).listen(18232);
  const p8 = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' });
  srv = spawn('node', ['--no-warnings', '--import', path.join(__dirname, 'mock-oidc.mjs'), 'server/server.js'], { cwd: DIR, env: {
    PATH: process.env.PATH, PORT, PUBLIC_URL: O, DATA_DIR: mkdtempSync('/tmp/lamar-'), ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: 'http://localhost:18232', ADMIN_EMAILS: 'admin@example.com',
    GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gs', APPLE_CLIENT_ID: 'aid', APPLE_TEAM_ID: 'T', APPLE_KEY_ID: 'K', APPLE_PRIVATE_KEY: p8.replace(/\n/g, '\\n') } });
  srv.stderr.on('data', d => { log += d; });
  await new Promise((ok, no) => { srv.stdout.on('data', d => { log += d; ok(); }); srv.on('exit', () => no(new Error(log))); });
});
test.after(() => { srv.kill(); up.close(); });

async function login(provider, claims, tamper = {}) {
  const a = await fetch(`${O}/auth/${provider}`, { redirect: 'manual' });
  const u = new URL(a.headers.get('location')), ck = a.headers.get('set-cookie').split(';')[0];
  const code = Buffer.from(JSON.stringify({ iss: provider === 'google' ? 'https://accounts.google.com' : 'https://appleid.apple.com', aud: provider === 'google' ? 'gid' : 'aid', exp: Date.now() / 1000 + 60, nonce: u.searchParams.get('nonce'), email_verified: true, ...claims })).toString('base64url');
  const q = new URLSearchParams({ code, state: tamper.state || u.searchParams.get('state') });
  const cb = `${O}/auth/${provider}/callback`;
  const r = await fetch(provider === 'google' ? cb + '?' + q : cb, { redirect: 'manual', headers: tamper.noCookie ? {} : { cookie: ck }, ...(provider === 'apple' ? { method: 'POST', body: q } : {}) });
  const sid = r.headers.getSetCookie().find(c => c.startsWith('__Host-lamar='));
  return { to: r.headers.get('location'), cookie: sid?.split(';')[0], flags: sid };
}
const me = async cookie => (await (await fetch(O + '/api/status', { headers: { cookie } })).json()).user;
const post = (url, cookie, body = {}, h = {}) => fetch(O + url, { method: 'POST', headers: { 'content-type': 'application/json', origin: O, ...(cookie ? { cookie } : {}), ...h }, body: JSON.stringify(body) });
const bullet = { op: 'bullet', args: { text: 'x' } }, write = { op: 'write', args: { raw: 'x' } };

test('masuk Google dan Apple memberi kredit uji coba', async () => {
  const g = await login('google', { sub: '1', email: 'a@example.com', name: 'Ani' });
  assert.equal(g.to, '/'); assert.match(g.flags, /HttpOnly; Secure; SameSite=Lax/);
  assert.deepEqual([(await me(g.cookie)).credits, (await me(g.cookie)).name], [15, 'Ani']);
  const a = await login('apple', { sub: '1', email: 'x@privaterelay.appleid.com', email_verified: 'true' });
  assert.equal((await me(a.cookie)).credits, 15);
});
test('masuk ditolak jika state, cookie, nonce, atau aud salah', async () => {
  for (const r of [await login('google', { sub: '9' }, { state: 'palsu' }), await login('google', { sub: '9' }, { noCookie: true }), await login('google', { sub: '9', nonce: 'x' }), await login('google', { sub: '9', aud: 'lain' }), await login('google', { sub: '9', exp: 1 })]) {
    assert.equal(r.to, '/#gagal-masuk'); assert.equal(r.cookie, undefined);
  }
});
test('kredit dipotong, dikembalikan saat gagal, dan berhenti di nol', async () => {
  const { cookie } = await login('google', { sub: '2', email: 'b@example.com' });
  assert.equal((await post('/api/ai', cookie, bullet)).status, 200);
  assert.match(await (await post('/api/ai', cookie, bullet)).text(), /"done":true/);
  assert.equal((await me(cookie)).credits, 13);
  mode = 'fail'; assert.equal((await (await post('/api/ai', cookie, write)).json()).error, 'setup');
  mode = 'refusal'; assert.match(await (await post('/api/ai', cookie, write)).text(), /refused/);
  mode = 'ok'; assert.equal((await me(cookie)).credits, 13);
  await (await post('/api/ai', cookie, write)).text(); await (await post('/api/ai', cookie, write)).text();
  const r = await post('/api/ai', cookie, write);
  assert.deepEqual([r.status, (await r.json()).error, (await me(cookie)).credits], [402, 'no_credit', 3]);
});
test('dua permintaan bersamaan dari satu akun ditolak', async () => {
  const { cookie } = await login('google', { sub: '3' });
  const s = (await Promise.all([1, 2, 3].map(() => post('/api/ai', cookie, bullet)))).map(r => r.status).sort();
  assert.equal(s[0], 200); assert.ok(s.includes(429));
});
test('tanpa masuk, dari situs lain, dan berkas server ditolak', async () => {
  assert.equal((await post('/api/ai', '', write)).status, 401);
  const { cookie } = await login('google', { sub: '4' });
  assert.equal((await post('/api/ai', cookie, write, { origin: 'https://jahat.example' })).status, 403);
  assert.equal((await post('/api/admin/users', cookie)).status, 403);
  for (const f of ['/server/plans.json', '/server/data/lamar.db', '/README.md']) assert.equal((await fetch(O + f)).status, 404);
});
test('hapus akun menghapus sesi dan tidak memberi uji coba kedua', async () => {
  const a = await login('google', { sub: '5' });
  await post('/api/account/delete', a.cookie);
  assert.equal(await me(a.cookie), null);
  assert.equal((await me((await login('google', { sub: '5' })).cookie)).credits, 0);
});
test('pengelola menambah kredit; email tak terverifikasi bukan pengelola', async () => {
  assert.equal((await me((await login('google', { sub: '6', email: 'admin@example.com', email_verified: false })).cookie)).admin, false);
  const { cookie } = await login('google', { sub: '7', email: 'admin@example.com' });
  const { users } = await (await post('/api/admin/users', cookie, { search: 'b@example' })).json();
  assert.equal(users.length, 1);
  assert.equal((await post('/api/admin/grant', cookie, { id: users[0].id, extra: 7 })).status, 200);
  assert.equal((await (await post('/api/admin/users', cookie, { search: 'b@example' })).json()).users[0].credits, 10);
  assert.equal((await post('/api/admin/grant', cookie, { id: users[0].id, plan: 'toString' })).status, 400);
});
test('level bulanan terisi ulang lalu berakhir', async () => {
  const { openStore, config } = await import('../server/store.js');
  config.plans.uji = { name: 'Uji', credits: 50, period: 'month', ops: ['write'] };
  const s = openStore(':memory:'), t = 1e12, D = 86400000;
  const id = s.login({ provider: 'google', sub: 'z' }, t), tok = s.newSession(id, t + 300 * D);
  s.grant(id, { plan: 'uji', months: 2, extra: 4 }, t);
  s.db.exec('UPDATE users SET credits=1');
  assert.equal(s.view(s.bySession(tok, t + 29 * D)).credits, 5);
  assert.equal(s.view(s.bySession(tok, t + 31 * D)).credits, 54);
  const end = s.bySession(tok, t + 61 * D);
  assert.deepEqual([end.plan, s.view(end).credits], ['coba', 4]);
  config.plans.paket = { name: 'Paket', credits: 8, period: 'pass', days: 60, ops: ['write'] };
  s.grant(id, { plan: 'paket', months: 1 }, t);
  assert.equal(s.view(s.bySession(tok, t + 59 * D)).credits, 12);
  assert.equal(s.view(s.bySession(tok, t + 60 * D)).credits, 4);
});
test('batas biaya bulanan menghentikan AI untuk semua', async () => {
  const { cookie } = await login('google', { sub: '8' });
  mode = 'mahal'; await (await post('/api/ai', cookie, bullet)).text(); mode = 'ok';
  const r = await post('/api/ai', cookie, bullet);
  assert.deepEqual([(await r.json()).error, (await me(cookie)).credits], ['site_limit', 14]);
  assert.ok(!log.includes('example.com'), 'log tidak memuat email');
});
