// Tombol masuk, sisa kredit, dan dialog akun. Hanya muncul di situs dengan server sendiri.
globalThis.LamarAccount = h => {
  const $ = id => document.getElementById(id);
  const LOGO = {
    google: '<path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.66-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.09 3.57-5.16 3.57-8.81z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3a7.17 7.17 0 0 1-10.68-3.77h-4v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.38 14.32a7.2 7.2 0 0 1 0-4.6V6.61h-4a12 12 0 0 0 0 10.8l4-3.09z"/><path fill="#EA4335" d="M12 4.77c1.76 0 3.34.6 4.59 1.79l3.43-3.43A11.97 11.97 0 0 0 1.38 6.61l4 3.1A7.15 7.15 0 0 1 12 4.78z"/>',
    apple: '<path fill="currentColor" d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/>',
  };
  const NAME = { google: 'Google', apple: 'Apple' };
  let st = null, sure = false;
  const date = t => new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  const rupiah = n => (n ? 'Rp' + n.toLocaleString('id-ID') : 'Gratis');
  const post = url => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });

  const buttons = () => h('div', { class: 'login' }, (st?.login || []).map(p => {
    const a = h('a', { class: 'btn', href: 'auth/' + p }), i = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    i.setAttribute('viewBox', '0 0 24 24'); i.setAttribute('aria-hidden', 'true'); i.innerHTML = LOGO[p]; // teks tetap di atas, bukan masukan
    a.append(i, `Lanjutkan dengan ${NAME[p]}`); return a;
  }));

  function dialog() {
    const u = st.user, box = $('acc');
    const costs = st.costs;
    box.replaceChildren(...[
      h('h2', { id: 'acc-title' }, u ? 'Akun Anda' : 'Masuk ke Lamar'),
      u ? h('div', { class: 'facts' }, h('p', {}, h('b', {}, u.name || u.email || 'Pengguna'), u.name && u.email ? h('small', {}, ' ' + u.email) : ''),
        h('p', {}, h('b', { class: 'big' }, String(u.credits)), ' kredit tersisa'),
        h('p', {}, `Level: ${u.planName}` + (u.until ? `, berlaku sampai ${date(u.until)}` : '') + (u.renews && (!u.until || u.renews < u.until) ? `. Kredit terisi lagi ${date(u.renews)}` : '')))
        : h('div', { class: 'facts' }, h('p', {}, 'Akun baru langsung mendapat kredit uji coba untuk memakai penyusun AI.'), buttons()),
      h('p', { class: 'hint' }, `Menyusun atau menyesuaikan resume memakai ${costs.write} kredit, membaca lowongan ${costs.terms} kredit, menulis ulang satu poin ${costs.bullet} kredit. Cek ATS, edit, dan unduhan tidak memakai kredit.`),
      st.plans.length > 1 && h('h3', {}, 'Level keanggotaan'),
      st.plans.length > 1 && h('div', { class: 'plans' }, st.plans.map(p => h('div', { class: 'plan' + (u?.plan === p.id ? ' mine' : '') }, h('b', {}, p.name), h('p', {}, rupiah(p.price) + (p.price && p.period === 'month' ? ' per bulan' : p.days ? ` untuk ${p.days} hari` : '')), h('ul', {}, p.features.map(f => h('li', {}, f)))))),
      st.contact && h('p', {}, h('a', { href: st.contact }, 'Hubungi pengelola untuk naik level atau menambah kredit')),
      h('div', { class: 'row' }, h('button', { onclick: () => box.close() }, 'Tutup'),
        u && h('button', { onclick: async () => { await post('api/logout'); box.close(); refresh(); } }, 'Keluar'),
        u?.admin && h('a', { class: 'btn', href: 'admin.html' }, 'Kelola anggota'),
        u && h('button', { class: 'link', onclick: async e => { if (!sure) { sure = true; e.target.textContent = 'Klik lagi: akun dan sisa kredit hilang permanen'; return; } await post('api/account/delete'); box.close(); refresh(); } }, 'Hapus akun')),
    ].filter(Boolean));
  }
  function open() { if (!st) return; sure = false; dialog(); $('acc').showModal(); }
  async function refresh() {
    st = await AI.status();
    const on = !!st?.login.length;
    $('account').hidden = !on; $('privacy').hidden = !st;
    if (on) $('account').replaceChildren(h('button', { onclick: open }, st.user ? `${st.user.credits} kredit · ${(st.user.name || 'Akun').split(' ')[0]}` : 'Masuk'));
  }
  return { refresh, open, buttons };
};
