// Masuk dengan Google dan Apple (OpenID Connect, authorization code). Penyedia aktif hanya jika kuncinya lengkap.
import { createHash, createPrivateKey, randomBytes, sign, timingSafeEqual } from 'node:crypto';

const b64 = v => Buffer.from(v).toString('base64url');
const rnd = () => randomBytes(24).toString('base64url');
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };

export function providers(env, origin) {
  const P = {};
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) P.google = {
    id: env.GOOGLE_CLIENT_ID, issuers: ['https://accounts.google.com', 'accounts.google.com'],
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token',
    extra: { scope: 'openid email profile', prompt: 'select_account' }, secret: () => env.GOOGLE_CLIENT_SECRET,
  };
  if (env.APPLE_CLIENT_ID && env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_PRIVATE_KEY) {
    // Kunci .p8 boleh ditempel dengan \n atau dalam base64 satu baris.
    const raw = env.APPLE_PRIVATE_KEY.replace(/\\n/g, '\n');
    try {
      const key = createPrivateKey(raw.includes('BEGIN') ? raw : Buffer.from(raw, 'base64'));
      P.apple = {
        id: env.APPLE_CLIENT_ID, issuers: ['https://appleid.apple.com'],
        authorize: 'https://appleid.apple.com/auth/authorize', token: 'https://appleid.apple.com/auth/token',
        extra: { scope: 'name email', response_mode: 'form_post' },
        secret: () => {
          const now = Math.floor(Date.now() / 1000);
          const body = b64(JSON.stringify({ alg: 'ES256', kid: env.APPLE_KEY_ID })) + '.' + b64(JSON.stringify({ iss: env.APPLE_TEAM_ID, iat: now, exp: now + 300, aud: 'https://appleid.apple.com', sub: env.APPLE_CLIENT_ID }));
          return body + '.' + sign('sha256', Buffer.from(body), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
        },
      };
    } catch { console.error('APPLE_PRIVATE_KEY tidak terbaca; masuk dengan Apple dimatikan.'); }
  }
  const back = n => `${origin}/auth/${n}/callback`;

  return {
    names: Object.keys(P),
    has: n => Object.hasOwn(P, n),
    begin(n) {
      const p = P[n], s = { n, state: rnd(), nonce: rnd(), v: rnd() + rnd() };
      const url = p.authorize + '?' + new URLSearchParams({ client_id: p.id, redirect_uri: back(n), response_type: 'code', state: s.state, nonce: s.nonce, code_challenge: createHash('sha256').update(s.v).digest('base64url'), code_challenge_method: 'S256', ...p.extra });
      return { url, cookie: b64(JSON.stringify(s)) };
    },
    async finish(n, params, cookie) {
      const p = P[n];
      let s; try { s = JSON.parse(Buffer.from(cookie || '', 'base64url').toString()); } catch { s = null; }
      if (!s || s.n !== n || !params.state || !same(params.state, s.state)) throw new Error('state');
      if (!params.code) throw new Error('cancelled');
      const r = await fetch(p.token, { method: 'POST', signal: AbortSignal.timeout(15_000), body: new URLSearchParams({ grant_type: 'authorization_code', code: params.code, redirect_uri: back(n), client_id: p.id, client_secret: p.secret(), code_verifier: s.v }) });
      const t = await r.json().catch(() => ({}));
      if (!r.ok || !t.id_token) throw new Error('token ' + r.status + ' ' + String(t.error || '').slice(0, 60));
      // id_token datang langsung dari penyedia lewat TLS, jadi cukup klaimnya yang diperiksa (OIDC Core 3.1.3.7).
      const c = JSON.parse(Buffer.from(t.id_token.split('.')[1], 'base64url').toString());
      const aud = [].concat(c.aud);
      if (!p.issuers.includes(c.iss) || aud.length !== 1 || aud[0] !== p.id || !(c.exp * 1000 > Date.now()) || !same(c.nonce, s.nonce) || !c.sub) throw new Error('claims');
      let name = c.name;
      // Apple mengirim nama hanya pada pendaftaran pertama, di luar id_token.
      if (n === 'apple' && params.user) { try { const u = JSON.parse(params.user).name; name = [u.firstName, u.lastName].filter(Boolean).join(' '); } catch { /* nama boleh kosong */ } }
      const verified = c.email_verified === true || c.email_verified === 'true';
      return { provider: n, sub: String(c.sub), email: verified ? String(c.email || '').slice(0, 254) : '', verified, name: String(name || '').slice(0, 100) };
    },
  };
}
