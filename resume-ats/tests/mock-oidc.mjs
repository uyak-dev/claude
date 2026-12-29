// Dimuat lewat --import saat tes: meniru titik token Google dan Apple.
const real = globalThis.fetch;
globalThis.fetch = async (url, o) => {
  if (!/oauth2\.googleapis\.com\/token|appleid\.apple\.com\/auth\/token/.test(String(url))) return real(url, o);
  // Tes menyelipkan klaim di dalam code.
  const claims = JSON.parse(Buffer.from(new URLSearchParams(o.body).get('code'), 'base64url').toString());
  const secret = new URLSearchParams(o.body).get('client_secret');
  if (/apple/.test(url) && secret.split('.').length !== 3) return Response.json({ error: 'invalid_client' }, { status: 400 });
  return Response.json({ id_token: 'x.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.y' });
};
