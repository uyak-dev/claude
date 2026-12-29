(() => {
  const $ = id => document.getElementById(id);
  const el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; };
  const post = async (url, b) => { const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); if (!r.ok) throw r.status; return r.json(); };
  const date = t => new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  async function load() {
    let d;
    try { d = await post('api/admin/users', { search: $('q').value }); } catch (s) { $('sum').textContent = s === 401 ? 'Masuk dulu di halaman Lamar.' : s === 403 ? 'Akun ini bukan pengelola.' : 'Data tidak bisa dimuat.'; return; }
    $('sum').textContent = `Biaya Claude bulan ini US$${d.spent.toFixed(2)} dari batas US$${d.budget}.`;
    $('list').replaceChildren(...d.users.map(u => {
      const save = async (b, done) => { try { await post('api/admin/grant', { id: u.id, ...b }); $('msg').textContent = done; load(); } catch { $('msg').textContent = 'Perubahan gagal disimpan. Coba lagi.'; } };
      const plan = el('select', { ariaLabel: 'Level' }, ...d.plans.map(p => el('option', { value: p.id, selected: p.id === u.plan }, p.name)));
      const months = el('input', { type: 'number', min: 1, max: 24, value: 1, ariaLabel: 'Bulan' }), extra = el('input', { type: 'number', value: 10, ariaLabel: 'Kredit tambahan' });
      const who = u.name || u.email || 'Tanpa nama';
      return el('div', { className: 'member' },
        el('div', {}, el('b', {}, who), el('p', { className: 'hint' }, `${u.email || 'email disembunyikan'}, lewat ${u.via}, daftar ${date(u.created)}`), el('p', {}, `${u.planName}${u.until ? ' sampai ' + date(u.until) : ''}, ${u.credits} kredit, biaya US$${u.usd.toFixed(2)}`)),
        el('div', { className: 'row' }, plan, months, el('span', {}, 'bulan'), el('button', { onclick: () => save({ plan: plan.value, months: +months.value }, `Level ${who} diperbarui.`) }, 'Terapkan level')),
        el('div', { className: 'row' }, extra, el('button', { onclick: () => save({ extra: +extra.value }, `Kredit ${who} ditambah.`) }, 'Tambah kredit')));
    }), ...(d.users.length ? [] : [el('p', {}, 'Belum ada anggota.')]));
  }
  let t; $('q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 250); });
  load();
})();
