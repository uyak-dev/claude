// Akun, sesi, kredit, dan catatan biaya di SQLite. Isi CV tidak pernah masuk ke sini.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import path from 'node:path';

export const config = JSON.parse(readFileSync(new URL('./plans.json', import.meta.url), 'utf8'));
const plan = id => config.plans[id] || config.plans[config.signup];
const DAY = 86_400_000;
const sha = s => createHash('sha256').update(s).digest('hex');

// Harga USD per sejuta token [masuk, keluar]; model lain dihitung dengan harga tertinggi agar batas tidak bocor.
const PRICE = { 'claude-opus-5-6': [4, 20], 'claude-opus-5-5': [4, 20], 'claude-opus-4-8': [5, 25], 'claude-sonnet-5-6': [2, 10], 'claude-haiku-5-5': [0.5, 2.5] };
export const usd = (model, i, o) => { const [a, b] = PRICE[model] || [10, 50]; return (i * a + o * b) / 1e6; };

export function openStore(dir) {
  if (dir !== ':memory:') mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(dir === ':memory:' ? dir : path.join(dir, 'lamar.db'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT, name TEXT, plan TEXT NOT NULL, plan_until INTEGER, renew_at INTEGER, credits INTEGER NOT NULL, extra INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS identities(provider TEXT, sub TEXT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY(provider, sub));
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS usage(id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, ts INTEGER NOT NULL, op TEXT, model TEXT, tin INTEGER, tout INTEGER, usd REAL NOT NULL);
    CREATE INDEX IF NOT EXISTS usage_ts ON usage(ts);
    CREATE TABLE IF NOT EXISTS trials(who TEXT PRIMARY KEY);`);
  const q = Object.fromEntries(Object.entries({
    user: 'SELECT * FROM users WHERE id=?',
    ident: 'SELECT user_id FROM identities WHERE provider=? AND sub=?',
    addUser: 'INSERT INTO users(email,name,plan,credits,created) VALUES(?,?,?,?,?)',
    addIdent: 'INSERT INTO identities VALUES(?,?,?)',
    setPlan: 'UPDATE users SET plan=?, plan_until=?, renew_at=?, credits=? WHERE id=?',
    take: 'UPDATE users SET credits=credits-?, extra=extra-? WHERE id=?',
    spent: 'SELECT COALESCE(SUM(usd),0) s FROM usage WHERE ts>=?',
  }).map(([k, s]) => [k, db.prepare(s)]));
  const tx = fn => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };

  // Perpanjang jatah bulanan atau akhiri keanggotaan yang lewat, dihitung saat akun dipakai.
  function settle(u, now = Date.now()) {
    if (!u) return null;
    if (u.plan_until && u.plan_until <= now) q.setPlan.run(config.signup, null, null, 0, u.id);
    else if (u.renew_at && u.renew_at <= now) {
      let next = u.renew_at; while (next <= now) next += 30 * DAY;
      q.setPlan.run(u.plan, u.plan_until, next, plan(u.plan).credits, u.id);
    } else return u;
    return q.user.get(u.id);
  }

  const S = {
    login({ provider, sub, email, name }, now = Date.now()) {
      return tx(() => {
        const found = q.ident.get(provider, sub);
        if (found) { db.prepare('UPDATE users SET email=COALESCE(?,email), name=COALESCE(?,name) WHERE id=?').run(email || null, name || null, found.user_id); return found.user_id; }
        // Kredit uji coba hanya sekali per akun Google/Apple, juga setelah akunnya dihapus.
        const first = db.prepare('INSERT OR IGNORE INTO trials VALUES(?)').run(sha(provider + ':' + sub)).changes === 1;
        const id = Number(q.addUser.run(email || null, name || null, config.signup, first ? plan(config.signup).credits : 0, now).lastInsertRowid);
        q.addIdent.run(provider, sub, id);
        return id;
      });
    },
    newSession(userId, now = Date.now()) {
      const t = randomBytes(32).toString('base64url');
      db.prepare('DELETE FROM sessions WHERE expires<?').run(now);
      db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(t), userId, now + 30 * DAY);
      return t;
    },
    bySession(t, now = Date.now()) {
      if (!t) return null;
      const s = db.prepare('SELECT user_id FROM sessions WHERE token=? AND expires>?').get(sha(t), now);
      return s ? settle(q.user.get(s.user_id), now) : null;
    },
    endSession: t => db.prepare('DELETE FROM sessions WHERE token=?').run(sha(t || '')),
    remove: id => db.prepare('DELETE FROM users WHERE id=?').run(id),
    view: u => ({ email: u.email, name: u.name, plan: u.plan, planName: plan(u.plan).name, until: u.plan_until, renews: u.renew_at, credits: u.credits + u.extra }),
    allowed: (u, op) => plan(u.plan).ops.includes(op),

    // Kredit dipotong sebelum memanggil Claude; hasilnya fungsi untuk mengembalikan jika gagal.
    charge(id, op) {
      const cost = config.costs[op];
      return tx(() => {
        const u = settle(q.user.get(id));
        if (!u || u.credits + u.extra < cost) return null;
        const a = Math.min(cost, u.credits), b = cost - a;
        q.take.run(a, b, id);
        let done = false;
        return () => { if (!done) { done = true; q.take.run(-a, -b, id); } };
      });
    },
    record: (id, op, model, i, o) => db.prepare('INSERT INTO usage(user_id,ts,op,model,tin,tout,usd) VALUES((SELECT id FROM users WHERE id=?),?,?,?,?,?,?)').run(id, Date.now(), op, model, i, o, usd(model, i, o)),
    spentThisMonth() { const d = new Date(); return q.spent.get(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).s; },

    // ---- Pengelola ----
    list(search = '') {
      const s = `%${search.replace(/[%_\\]/g, '\\$&')}%`;
      return db.prepare(`SELECT u.*, (SELECT COALESCE(SUM(usd),0) FROM usage WHERE user_id=u.id) usd, (SELECT group_concat(provider) FROM identities WHERE user_id=u.id) via
        FROM users u WHERE COALESCE(email,'')||' '||COALESCE(name,'') LIKE ? ESCAPE '\\' ORDER BY created DESC LIMIT 200`).all(s)
        .map(u => ({ id: u.id, ...S.view(u), created: u.created, usd: u.usd, via: u.via }));
    },
    grant(id, { plan: p, months, extra }, now = Date.now()) {
      return tx(() => {
        if (!q.user.get(id)) return false;
        if (p !== undefined) {
          // period: once = tanpa akhir, pass = berlaku sekian hari tanpa isi ulang, month = terisi ulang tiap 30 hari.
          const def = config.plans[p], monthly = def.period === 'month', days = monthly ? months * 30 : def.days;
          q.setPlan.run(p, days ? now + days * DAY : null, monthly ? now + 30 * DAY : null, def.credits, id);
        }
        if (extra) db.prepare('UPDATE users SET extra=MAX(0,extra+?) WHERE id=?').run(extra, id);
        return true;
      });
    },
    db,
  };
  return S;
}
