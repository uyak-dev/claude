(() => {
  const $ = id => document.getElementById(id);
  const KEY = 'lamar-v1';
  const h = (tag, props = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k in e && typeof v !== 'string') e[k] = v; else if (v != null) e.setAttribute(k, v);
    }
    e.append(...kids.flat().filter(k => k != null && k !== false));
    return e;
  };

  const EXAMPLE_RAW = `Nama: Budi Santoso, Jakarta, budi.santoso@example.com, 0812-5550-1234, linkedin.com/in/budisantoso-contoh
Dari Februari 2021 sampai sekarang saya project manager di PT Maju Digital. Pegang 5 proyek software sekaligus, total nilainya 1,2 miliar, semuanya selesai tepat waktu. Budget bisa dihemat 15% karena saya nego ulang kontrak vendor. Saya juga yang bikin laporan mingguan ke direksi.
Sebelumnya project coordinator di PT Karya Teknologi, Juli 2018 sampai Januari 2021. Koordinasi vendor dan tim internal 12 orang, bikin jadwal, dan pindahin tracking dari Excel ke Jira.
Kuliah S1 Teknik Industri Universitas Indonesia lulus 2018.
Bisa Agile, Scrum, Jira, Microsoft Project, manajemen risiko, negosiasi. Sertifikat Professional Scrum Master I. Bahasa Inggris aktif.`;
  const TEMPLATE = `Nama:
Posisi target:
Lokasi:
Email dan telepon:

Pengalaman Kerja
Jabatan, Nama Perusahaan, Kota | Jan 2022 – Sekarang
- Apa yang Anda kerjakan, dengan cara apa, dan apa hasilnya
-
Jabatan, Nama Perusahaan, Kota | Jan 2019 – Des 2021
-

Pendidikan
Gelar dan jurusan, Nama kampus | 2015 – 2019

Keahlian
Pisahkan dengan koma

Sertifikasi
-

Bahasa
`;
  const DEMO = Core.normalize({
    lang: 'en', name: 'Budi Santoso', title: 'Project Manager',
    contact: { location: 'Jakarta, Indonesia', phone: '+62 812 5550 1234', email: 'budi.santoso@example.com', linkedin: 'linkedin.com/in/budisantoso-contoh' },
    summary: 'Project manager with experience delivering software projects from vendor contract to handover. Runs 5 concurrent projects on schedule and cut budget spend by 15% through contract renegotiation.',
    experience: [
      { role: 'Project Manager', company: 'PT Maju Digital', location: 'Jakarta', start: 'Feb 2021', end: 'Present', bullets: ['Deliver 5 concurrent software projects worth a combined IDR 1.2 billion, all completed on schedule', 'Reduced project spend by 15% by renegotiating vendor contracts', 'Report delivery status, risks and budget to the board of directors every week'] },
      { role: 'Project Coordinator', company: 'PT Karya Teknologi', location: '', start: 'Jul 2018', end: 'Jan 2021', bullets: ['Coordinated vendors and a 12-person internal team across planning, scheduling and delivery', 'Moved project tracking from Excel to Jira, giving the team one shared view of progress'] }],
    education: [{ degree: "Bachelor's Degree in Industrial Engineering", school: 'Universitas Indonesia', end: '2018' }],
    skills: [{ group: 'Methods', items: 'Agile, Scrum, Risk Management, Negotiation' }, { group: 'Tools', items: 'Jira, Microsoft Project, Excel' }],
    certifications: ['Professional Scrum Master I'], languages: 'Indonesian (native), English (professional)',
  });

  // ---- Keadaan ----
  const fresh = () => ({ raw: '', target: '', lang: 'en', facts: '', resume: null, cv: '', cvMeta: {}, cvName: '', src: 'file', job: '', terms: null, jobTitle: '', claims: {}, paper: 'a4', photo: '', editing: true, warn: [] });
  let S = fresh(), history = [], busy = null, checked = false;
  const load = o => { S = { ...fresh(), ...o }; if (S.resume) S.resume = Core.normalize(S.resume, S.lang); };
  let timer;
  const flush = () => { clearTimeout(timer); timer = 0; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* penyimpanan diblokir: aplikasi tetap jalan */ } };
  const save = () => { timer ||= setTimeout(flush, 250); };
  addEventListener('pagehide', () => { if (timer) flush(); });
  const remember = () => { history.push(JSON.stringify([S.resume, S.facts, S.editing, S.warn])); if (history.length > 30) history.shift(); };

  // ---- Status ----
  function say(msg, err, ...extra) { $('status').className = err ? 'err' : ''; $('status').replaceChildren(...(msg ? [h('span', {}, msg)] : []), ...extra); }
  const explain = e => ({
    unavailable: 'Penyusun AI tidak tersedia di tampilan ini.', not_granted: 'Izin memakai Claude belum diberikan.',
    rate_limited: 'Batas pemakaian Claude Anda sedang tercapai. Coba lagi nanti.', truncated: 'Teksnya terlalu panjang untuk sekali proses. Ringkas dulu, lalu coba lagi.',
    code_required: 'Masukkan kode akses untuk memakai penyusun AI.', code_wrong: 'Kode akses salah.', too_many: 'Terlalu banyak percobaan. Coba lagi satu jam lagi.',
    daily_limit: 'Jatah penyusun AI di situs ini sudah habis untuk hari ini. Coba lagi besok.', too_long: 'Teksnya terlalu panjang. Ringkas dulu, lalu coba lagi.',
    refused: 'Claude menolak memproses teks ini. Periksa isinya, lalu coba lagi.', setup: 'Penyusun AI di situs ini belum siap. Hubungi pengelola situs.',
    bad_json: 'Jawaban AI tidak lengkap. Coba sekali lagi.',
  }[e?.code] || 'Permintaan ke Claude gagal. Coba lagi sebentar lagi.');
  // Situs dengan server sendiri bisa meminta kode akses; setelah kode diisi, permintaan yang sama diulang.
  const askCode = wrong => new Promise(ok => {
    const inp = h('input', { id: 'code', type: 'password', autocomplete: 'off' });
    const send = v => { say(''); ok(v); };
    $('status').className = wrong ? 'err' : '';
    $('status').replaceChildren(h('label', { for: 'code' }, wrong ? 'Kode akses salah. Coba lagi.' : 'Kode akses penyusun AI'), inp,
      h('div', { class: 'row' }, h('button', { onclick: () => send(inp.value.trim()) }, 'Lanjutkan'), h('button', { class: 'link', onclick: () => send('') }, 'Batal')));
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') send(inp.value.trim()); });
    inp.focus();
  });
  async function run(label, fn) {
    for (;;) {
      try { return await attempt(label, fn); } catch (e) {
        if (e.code !== 'code_required' && e.code !== 'code_wrong') throw e;
        const c = await askCode(e.code === 'code_wrong');
        if (!c) throw Object.assign(new Error('x'), { code: 'cancel' });
        AI.setCode(c);
      }
    }
  }
  async function attempt(label, fn) {
    if (busy) return null;
    const ac = new AbortController(); busy = ac; lock();
    const span = h('span', {}, label);
    $('status').className = ''; $('status').replaceChildren(span, h('button', { onclick: () => ac.abort() }, 'Batalkan'));
    const onText = ({ text }) => { const n = (text.match(/"(?:text|degree|group)"\s*:/g) || []).length; if (n) span.textContent = `${label} ${n} bagian selesai.`; };
    const stop = new Promise((_, no) => ac.signal.addEventListener('abort', () => no(Object.assign(new Error('x'), { code: 'cancel' }))));
    try { const r = await Promise.race([fn({ signal: ac.signal, onText }), stop]); say(''); return r; }
    catch (e) { if (ac.signal.aborted) { say('Dibatalkan.'); throw Object.assign(new Error('x'), { code: 'cancel' }); } say(explain(e), true); throw e; }
    finally { busy = null; lock(); }
  }
  const lock = () => { for (const b of document.querySelectorAll('.go,.ai')) b.disabled = !!busy; };

  // ---- Lembar resume ----
  const flags = () => (S.resume ? Core.audit(S.resume, S.facts) : []);
  function ed(tag, obj, key, ph, cls = '', onEnter) {
    const demo = !S.resume;
    const e = h(tag, { class: cls, 'data-ph': demo ? '' : ph });
    e.textContent = obj[key];
    if (demo) return e;
    e.setAttribute('contenteditable', 'plaintext-only');
    if (e.contentEditable !== 'plaintext-only') e.contentEditable = 'true';
    e.setAttribute('role', 'textbox'); e.setAttribute('aria-label', ph); e.spellcheck = false;
    let before;
    e.addEventListener('focus', () => { before = e.textContent; });
    e.addEventListener('input', () => { obj[key] = Core.str(e.textContent); save(); });
    e.addEventListener('paste', ev => { ev.preventDefault(); document.execCommand('insertText', false, Core.str(ev.clipboardData.getData('text/plain'))); });
    e.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); e.blur(); onEnter?.(); } });
    e.addEventListener('blur', () => {
      if (e.textContent === before) return;
      if (!Core.str(e.textContent)) e.replaceChildren();
      // Yang diketik sendiri oleh pengguna adalah pernyataan pengguna, jadi masuk ke fakta.
      S.facts += '\n' + obj[key]; e.classList.remove('flag'); save(); review();
    });
    return e;
  }
  const mutate = fn => { remember(); fn(); save(); paint(); };
  const small = (label, fn, aria, cls = '') => h('button', { class: cls, 'aria-label': aria || label, title: aria || label, onclick: fn }, label);

  function sheet() {
    const r = S.resume || DEMO, T = Core.HEAD[r.lang], fl = flags(), box = $('sheet');
    const flagged = (...at) => fl.some(f => f.at.join() === at.join());
    box.className = S.resume ? '' : 'demo';
    const dates = (e, end) => h('span', { class: 'd' }, ed('span', e, 'start', 'Mulai'), S.resume || (e.start && e.end) ? ' – ' : '', ed('span', e, 'end', end));
    const out = [];
    if (S.photo && S.resume) out.push(h('img', { class: 'ph', src: S.photo, alt: 'Pasfoto' }));
    out.push(ed('div', r, 'name', 'Nama lengkap', 'n'), ed('div', r, 'title', 'Jabatan yang dituju', 't'));
    const cs = [['location', 'Kota, Negara'], ['phone', 'Telepon'], ['email', 'Email'], ['linkedin', 'LinkedIn'], ['website', 'Situs']];
    out.push(h('div', { class: 'c' }, cs.filter(([k]) => S.resume || r.contact[k]).map(([k, p]) => ed('span', r.contact, k, p))));
    const head = (k, add, label) => h('h3', {}, T[k], add && small(label, add));
    out.push(head('summary'), ed('div', r, 'summary', 'Ringkasan 2 sampai 3 kalimat', flagged('summary') ? 'flag' : ''));

    for (const key of ['experience', 'projects']) {
      const blank = () => mutate(() => r[key].unshift({ role: '', company: '', location: '', start: '', end: '', bullets: [{ text: '', ask: '' }] }));
      if (!r[key].length && !S.resume) continue;
      out.push(head(key, blank, 'Tambah'));
      r[key].forEach((e, i) => {
        const addB = () => { mutate(() => e.bullets.push({ text: '', ask: '' })); [...box.querySelectorAll(`[data-e="${key}${i}"] li [contenteditable]`)].at(-1)?.focus(); };
        out.push(h('div', { class: 'e', 'data-e': key + i },
          ed('div', e, 'role', key === 'projects' ? 'Nama proyek' : 'Jabatan', 'er'),
          h('div', { class: 'o' + (flagged(key, i) ? ' flag' : '') }, ed('span', e, 'company', key === 'projects' ? 'Klien atau organisasi' : 'Perusahaan'), ed('span', e, 'location', 'Kota'), dates(e, 'Selesai')),
          h('ul', {}, e.bullets.map((b, j) => h('li', {}, h('div', { class: 'lw' }, ed('span', b, 'text', 'Pencapaian', flagged(key, i, j) ? 'flag' : '', addB),
            small('Ubah', () => rewrite(e, b), 'Tulis ulang poin ini dengan AI', 'x ai'), small('×', () => mutate(() => e.bullets.splice(j, 1)), 'Hapus poin ini', 'x'))))),
          h('div', { class: 'tools' }, small('Tambah poin', addB), i > 0 && small('Naikkan', () => mutate(() => r[key].splice(i - 1, 2, r[key][i], r[key][i - 1]))), small('Hapus', () => mutate(() => r[key].splice(i, 1)), 'Hapus entri ini', 'x'))));
      });
    }
    out.push(head('education', () => mutate(() => r.education.unshift({ degree: '', school: '', location: '', start: '', end: '', detail: '' })), 'Tambah'));
    r.education.forEach((e, i) => out.push(h('div', { class: 'e' },
      ed('div', e, 'degree', 'Gelar dan jurusan', 'er'),
      h('div', { class: 'o' }, ed('span', e, 'school', 'Kampus', flagged('education', i) ? 'flag' : ''), ed('span', e, 'location', 'Kota'), dates(e, 'Lulus')),
      ed('div', e, 'detail', 'IPK atau prestasi (boleh kosong)'),
      h('div', { class: 'tools' }, small('Hapus', () => mutate(() => r.education.splice(i, 1)), 'Hapus pendidikan ini', 'x')))));
    out.push(head('skills', () => mutate(() => r.skills.push({ group: '', items: '' })), 'Tambah'));
    r.skills.forEach((s, i) => out.push(h('div', { class: 'g' }, ed('b', s, 'group', 'Kelompok'), ed('span', s, 'items', 'Keahlian, dipisah koma'), small('×', () => mutate(() => r.skills.splice(i, 1)), 'Hapus baris keahlian', 'x'))));
    out.push(head('certifications', () => mutate(() => r.certifications.push({ text: '' })), 'Tambah'));
    if (r.certifications.length) out.push(h('ul', {}, r.certifications.map((c, i) => h('li', {}, h('div', { class: 'lw' }, ed('span', c, 'text', 'Nama sertifikat, penerbit, tahun'), small('×', () => mutate(() => r.certifications.splice(i, 1)), 'Hapus sertifikat', 'x'))))));
    out.push(head('languages'), ed('div', r, 'languages', 'Misalnya Indonesian (native), English (professional)'));
    box.replaceChildren(...out.filter(Boolean));
    $('tag').textContent = S.resume ? 'Klik teks mana pun untuk mengubahnya' : 'Contoh hasil, bukan data asli';
    for (const id of ['copy', 'docx', 'pdf']) $(id).disabled = !S.resume;
    $('undo').hidden = !history.length;
    $('nophoto').hidden = !S.photo; $('phototext').textContent = S.photo ? 'Ganti foto' : 'Tambah pasfoto';
  }

  // ---- Panel tinjauan ----
  const at = p => p.slice(1).reduce((o, k, i) => (i === 1 ? o.bullets[k] : o[k]), S.resume[p[0]]);
  function review() {
    const show = S.resume && !S.editing;
    $('writer').hidden = !!show; $('review').hidden = !show;
    if (!show) { $('make').textContent = S.resume ? 'Susun ulang resume' : 'Susun resume'; return; }
    const r = S.resume, out = [], fl = flags(), miss = Core.gaps(r);
    const asks = ['experience', 'projects'].flatMap(k => r[k].flatMap(e => e.bullets.filter(b => b.ask).map(b => ({ e, b }))));
    out.push(h('h2', {}, fl.length || S.warn.length ? 'Cek dulu sebelum dikirim' : asks.length || miss.length ? 'Resume tersusun, bisa lebih kuat' : 'Resume siap diunduh'));
    for (const t of S.warn) out.push(h('div', { class: 'todo warn' }, h('b', {}, `"${t}" muncul di resume`), h('p', {}, 'Lowongan memintanya, tetapi Anda belum pernah menyebutnya. Hapus dari resume jika Anda tidak menguasainya.'), h('div', { class: 'row' }, h('button', { onclick: () => { S.warn = S.warn.filter(x => x !== t); S.facts += '\n' + t; save(); paint(); } }, 'Saya memang menguasainya'))));
    for (const f of fl) {
      const what = f.kind === 'company' ? 'Nama ini tidak ada di cerita Anda' : f.kind === 'date' ? 'Tanggal ini tidak ada di cerita Anda' : 'Angka ini tidak ada di cerita Anda';
      out.push(h('div', { class: 'todo warn' }, h('b', {}, `${what}: ${f.values.join(', ')}`), h('q', {}, f.text),
        h('div', { class: 'row' }, h('button', { onclick: () => mutate(() => { if (f.at[0] === 'summary') r.summaryOk = true; else at(f.at).ok = true; }) }, 'Sudah benar'),
          f.at.length === 3 && h('button', { onclick: () => mutate(() => r[f.at[0]][f.at[1]].bullets.splice(f.at[2], 1)) }, 'Hapus poin')), h('p', { class: 'hint' }, 'Atau perbaiki langsung di lembar resume, bagian yang ditandai merah.')));
    }
    if (miss.length) out.push(h('div', { class: 'todo' }, h('b', {}, 'Belum terisi'), h('p', {}, `Lengkapi ${miss.join(', ')} langsung di lembar resume.`)));
    if (asks.length) out.push(h('h2', {}, 'Tambahkan bukti'), h('p', { class: 'hint' }, 'Jawab yang Anda tahu pasti. Perkiraan boleh, asal Anda bisa menjelaskannya saat wawancara.'));
    asks.forEach(({ e, b }, i) => {
      const inp = h('input', { id: 'ask' + i, placeholder: 'Jawaban singkat' });
      const go = () => { if (inp.value.trim()) rewrite(e, b, inp.value.trim()); else inp.focus(); };
      inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') go(); });
      out.push(h('div', { class: 'todo' }, h('label', { for: 'ask' + i }, b.ask), h('q', {}, b.text), inp, h('div', { class: 'row' }, h('button', { class: 'ai', onclick: go }, 'Masukkan ke resume'), h('button', { class: 'link', onclick: () => mutate(() => { b.ask = ''; }) }, 'Lewati'))));
    });
    out.push(h('div', { class: 'row' }, h('button', { onclick: () => { S.editing = true; save(); paint(); } }, 'Ubah cerita awal'), h('button', { onclick: () => go('lowongan') }, 'Cocokkan dengan lowongan')));
    $('review').replaceChildren(...out); lock();
  }

  async function rewrite(e, b, answer) {
    const facts = S.facts + (answer ? '\n' + (b.ask + ' ' + answer) : '');
    try {
      const x = await run('Menulis ulang poin…', o => AI.bullet({ text: b.text, question: answer && b.ask, answer, lang: S.resume.lang, role: e.role, facts }, o));
      if (!x || !Core.str(x.text)) return;
      // Resume bisa saja berubah selama menunggu; ubah hanya jika poinnya masih ada.
      if (!['experience', 'projects'].some(k => S.resume?.[k].some(q => q.bullets.includes(b)))) return;
      mutate(() => { b.text = Core.str(x.text); b.ask = Core.str(answer ? '' : x.ask); delete b.ok; if (answer) S.facts = facts; });
    } catch { /* pesan sudah tampil lewat run() */ }
  }

  // ---- Susun ----
  function accept(x, facts, lang) {
    const r = Core.normalize(x, lang === 'auto' ? Core.guessLang(S.raw) : lang);
    if (!r.name && !r.experience.length && !r.education.length && !r.skills.length) { say('Belum ada riwayat yang bisa disusun dari teks itu. Tambahkan pekerjaan, pendidikan, atau keahlian.', true); return false; }
    remember(); S.resume = r; S.facts = facts; S.editing = false; S.src = 'mine'; S.warn = []; save(); paint(); reveal('work'); return true;
  }
  async function make() {
    const raw = S.raw.trim();
    if (raw.length < 40) { say('Tulis dulu riwayat Anda, minimal nama dan satu pengalaman atau pendidikan.', true); $('raw').focus(); return; }
    const manual = h('button', { onclick: () => { if (accept(Core.parse(raw), raw, S.lang)) say('Teks disusun apa adanya, tanpa penguatan kalimat dan tanpa terjemahan.'); } }, 'Susun tanpa AI');
    try {
      const x = await run('Claude sedang menyusun resume, biasanya kurang dari satu menit.', o => AI.write({ raw, target: S.target.trim(), lang: S.lang }, o));
      if (x) accept(x, raw + '\n' + S.target, S.lang);
    } catch (e) { if (e.code !== 'cancel') say(explain(e) + ' Anda masih bisa menyusunnya tanpa AI, lalu mengedit sendiri.', true, manual); }
  }

  // Di layar sempit hasil berada di bawah formulir, jadi antar pengguna ke sana.
  const reveal = id => { if (innerWidth <= 860) $(id).scrollIntoView({ block: 'start' }); };

  // ---- Cek ATS ----
  const useMine = () => S.src === 'mine' && S.resume;
  const cvText = () => (useMine() ? Core.toText(S.resume) : S.cv.trim());
  const LV = { ok: 'Baik', warn: 'Perbaiki', bad: 'Penting' };
  function showCheck() {
    const t = cvText();
    if (!t) { say('Pilih berkas atau tempel teks CV dulu.', true); return; }
    say(''); checked = true;
    const c = Core.check(t, useMine() ? {} : S.cvMeta), order = { bad: 0, warn: 1, ok: 2 };
    const items = [...c.items].sort((a, b) => order[a.level] - order[b.level] || b.weight - a.weight), n = items.filter(i => i.level !== 'ok').length;
    $('result').replaceChildren(
      h('div', { class: 'score' }, h('b', {}, c.score ?? '–'), h('div', {}, h('h2', {}, c.score == null ? 'CV ini tidak terbaca mesin' : n ? `${n} hal perlu diperbaiki` : 'Format aman untuk ATS'), h('p', {}, 'Nilai kesiapan dari 100 menurut daftar periksa di bawah. Tiap ATS bekerja berbeda dan tidak ada nilai resmi.'))),
      h('div', { class: 'card' }, items.map(i => h('div', { class: 'find' }, h('span', { class: 'lv ' + i.level }, LV[i.level]), h('div', {}, h('h3', {}, i.title), h('p', {}, i.detail)))),
        !useMine() && c.score != null && h('button', { class: 'go', onclick: () => { S.raw = t; S.editing = true; go('buat'); fill(); make(); } }, 'Tulis ulang CV ini dengan standar ATS')),
      h('div', { class: 'card' }, h('h2', {}, 'Teks yang diterima mesin'), h('p', { class: 'hint' }, 'Jika urutannya kacau atau ada yang hilang di sini, ATS kemungkinan mengalami hal yang sama.'), h('pre', { tabindex: '0' }, t)));
  }

  // ---- Cocokkan lowongan ----
  async function match() {
    const job = S.job.trim();
    if (!cvText()) { say('Pilih berkas atau tempel teks CV dulu.', true); return; }
    if (job.length < 80) { say('Tempel isi lowongan lengkap, termasuk persyaratannya.', true); $('job').focus(); return; }
    let x, note = '';
    try { x = await run('Claude sedang membaca lowongan.', o => AI.terms({ job }, o)); }
    catch (e) { if (e.code === 'cancel') return; x = { terms: Core.localTerms(job) }; note = explain(e) + ' Kata kunci diambil dari daftar bawaan, jadi mungkin tidak lengkap.'; }
    if (!x) return;
    S.terms = (Array.isArray(x.terms) ? x.terms : []).filter(t => Core.str(t?.term)).slice(0, 30).map(t => ({ term: Core.str(t.term), alias: (Array.isArray(t.alias) ? t.alias : []).map(Core.str).filter(Boolean), must: !!t.must }));
    S.jobTitle = Core.str(x.title); S.claims = {}; save(); say(note); showMatch(); reveal('desk');
  }
  function showMatch() {
    if (!S.terms) return;
    const m = Core.matchTerms(S.terms, cvText()), c = Core.coverage(m), yes = m.filter(k => k.found), no = m.filter(k => !k.found).sort((a, b) => b.must - a.must);
    if (!m.length) { $('result').replaceChildren(h('p', { class: 'empty' }, 'Tidak ada kata kunci yang dikenali dari teks lowongan ini.')); return; }
    $('result').replaceChildren(
      h('div', { class: 'score' }, h('b', {}, c + '%'), h('div', {}, h('h2', {}, `${yes.length} dari ${m.length} kata kunci ada di CV`), h('p', {}, (S.jobTitle ? `Lowongan: ${S.jobTitle}. ` : '') + 'Syarat wajib dihitung dua kali.'))),
      h('div', { class: 'meter', 'aria-hidden': 'true' }, h('i', { style: `width:${c}%` })),
      h('div', { class: 'card' },
        yes.length > 0 && h('h2', {}, 'Sudah ada'), yes.length > 0 && h('ul', { class: 'chips' }, yes.map(k => h('li', {}, k.term))),
        no.length > 0 && h('h2', {}, 'Belum ada'), no.length > 0 && h('p', { class: 'hint' }, 'Centang hanya yang benar-benar Anda kuasai. Yang tidak dicentang tidak akan ditulis.'),
        no.map((k, i) => {
          const c0 = S.claims[k.term];
          const det = h('input', { id: 'claim-d' + i, placeholder: 'Di mana dan untuk apa Anda memakainya?', 'aria-label': `Pengalaman dengan ${k.term}`, hidden: !c0?.on });
          det.value = c0?.detail || '';
          det.addEventListener('input', () => { S.claims[k.term].detail = det.value; save(); });
          const box = h('input', { type: 'checkbox', id: 'claim' + i, checked: !!c0?.on, onchange: () => { S.claims[k.term] = { on: box.checked, detail: det.value }; det.hidden = !box.checked; if (box.checked) det.focus(); save(); } });
          return h('div', { class: 'miss' }, h('label', { for: 'claim' + i }, box, h('span', {}, k.term, ' ', k.must ? h('small', {}, 'wajib') : '')), det);
        }),
        h('button', { class: 'go', onclick: tailor }, 'Sesuaikan resume dengan lowongan ini')));
    lock();
  }
  async function tailor() {
    const src = useMine() ? S.resume : null, text = cvText(), base = src ? S.facts : text;
    const claims = Object.entries(S.claims).filter(([, v]) => v.on).map(([term, v]) => ({ term, detail: v.detail || '' }));
    const missing = Core.matchTerms(S.terms, text).filter(k => !k.found && !claims.some(c => c.term === k.term));
    const facts = [base, ...claims.map(c => `${c.term}: ${c.detail}`)].join('\n');
    const lang = src ? src.lang : S.lang;
    try {
      const x = await run('Claude sedang menyesuaikan resume.', o => AI.tailor({ resume: src || Core.parse(text), job: S.job, facts, claims, missing: missing.map(k => k.term), lang }, o));
      if (!x) return;
      const before = Core.coverage(Core.matchTerms(S.terms, text));
      // Konfirmasi yang sudah diberikan pengguna ikut terbawa karena isinya masuk ke fakta.
      const known = src ? facts + '\n' + Core.toText(src) : facts;
      if (!src && !S.raw) S.raw = text;
      if (!accept(x, known, lang)) return;
      const now = Core.toText(S.resume);
      S.warn = missing.filter(k => Core.hasTerm(now, k.term) && !Core.hasTerm(known, k.term)).map(k => k.term);
      const after = Core.coverage(Core.matchTerms(S.terms, now));
      save(); go('buat'); reveal('work'); say(`Resume disesuaikan. Kata kunci lowongan: ${before}% menjadi ${after}%.`);
    } catch { /* pesan sudah tampil lewat run() */ }
  }

  // ---- Tab ----
  const TABS = ['buat', 'cek', 'lowongan'];
  let tab = 'buat';
  function go(t) { tab = TABS.includes(t) ? t : 'buat'; if (location.hash.slice(1) !== tab) location.hash = tab; say(''); paint(); }
  function paint() {
    for (const t of TABS) { const on = t === tab, b = $('tab-' + t); b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; $('p-' + t).hidden = !on; }
    const make_ = tab === 'buat';
    $('src').hidden = make_; $('sheetwrap').hidden = !make_; $('result').hidden = make_;
    $('srcpick').hidden = !S.resume; $('srcfile').hidden = !!useMine();
    $('src-mine').checked = !!useMine(); $('src-file').checked = !useMine();
    if (make_) { sheet(); review(); }
    else {
      const empty = t => $('result').replaceChildren(h('p', { class: 'empty' }, t));
      if (tab === 'cek') { if (checked && cvText()) showCheck(); else empty('Lihat CV Anda seperti mesin membacanya: apa yang terbaca, apa yang hilang, dan apa yang perlu diperbaiki lebih dulu.'); }
      else if (S.terms && cvText()) showMatch(); else empty('Tempel lowongan untuk melihat kata kunci yang sudah ada di CV Anda dan yang belum.');
    }
    lock();
  }
  function fill() {
    for (const k of ['raw', 'target', 'job']) $(k).value = S[k];
    $('cvtext').value = S.cv; $('fname').textContent = S.cvName || 'PDF, DOCX, atau TXT';
    for (const k of ['lang', 'paper']) $(`${k}-${S[k]}`).checked = true;
  }

  // ---- Peristiwa ----
  TABS.forEach((t, i) => {
    $('tab-' + t).addEventListener('click', () => go(t));
    $('tab-' + t).addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { const n = TABS[(i + d + 3) % 3]; go(n); $('tab-' + n).focus(); } });
  });
  addEventListener('hashchange', () => { if (location.hash.slice(1) !== tab) go(location.hash.slice(1)); });
  for (const k of ['raw', 'target']) $(k).addEventListener('input', () => { S[k] = $(k).value; save(); });
  $('job').addEventListener('input', () => { S.job = $('job').value; S.terms = null; save(); });
  $('cvtext').addEventListener('input', () => { S.cv = $('cvtext').value; S.cvMeta = {}; S.cvName = ''; checked = false; save(); });
  for (const n of ['lang', 'paper']) for (const e of document.getElementsByName(n)) e.addEventListener('change', () => { S[n] = e.value; save(); });
  for (const e of document.getElementsByName('src')) e.addEventListener('change', () => { S.src = e.value; save(); paint(); });
  const setRaw = t => { if (S.raw.trim() && S.raw !== EXAMPLE_RAW && S.raw !== TEMPLATE) { const old = S.raw; say('Cerita Anda diganti.', false, h('button', { onclick: () => { S.raw = old; fill(); save(); say(''); } }, 'Kembalikan')); } S.raw = t; fill(); save(); $('raw').focus(); };
  $('sample').addEventListener('click', () => setRaw(EXAMPLE_RAW));
  $('template').addEventListener('click', () => setRaw(TEMPLATE));
  const pick = h('input', { type: 'file', accept: '.pdf,.docx,.txt' });
  $('import').addEventListener('click', () => pick.click());
  pick.addEventListener('change', async () => { const f = pick.files[0]; pick.value = ''; if (!f) return; const d = await open(f); if (d) setRaw(d.text); });
  async function open(f) {
    say('Membaca berkas…');
    try { const d = await Files.read(f); if (!d.text.trim()) { say('Berkas ini tidak berisi teks yang bisa dibaca. Kemungkinan hasil pindaian atau gambar, dan ATS akan mengalami hal yang sama.', true); return null; } say(''); return d; }
    catch (e) { say(/^(Berkas|Format|Pakai)/.test(e.message) ? e.message : 'Berkas tidak bisa dibuka. Coba simpan ulang, atau tempel teksnya.', true); return null; }
  }
  async function take(f) { if (!f) return; const d = await open(f); if (!d) { S.cv = ''; S.cvMeta = {}; S.cvName = f.name; checked = false; fill(); save(); paint(); return; } S.cv = d.text; S.cvMeta = d.meta; S.cvName = f.name; checked = tab === 'cek'; fill(); save(); paint(); }
  $('file').addEventListener('change', e => { take(e.target.files[0]); e.target.value = ''; });
  for (const t of ['dragenter', 'dragover', 'dragleave', 'drop']) $('drop').addEventListener(t, e => { e.preventDefault(); $('drop').classList.toggle('over', t === 'dragenter' || t === 'dragover'); if (t === 'drop') take(e.dataTransfer.files[0]); });
  $('make').addEventListener('click', make); $('runcheck').addEventListener('click', () => { showCheck(); if (checked) reveal('desk'); }); $('runmatch').addEventListener('click', match);
  $('undo').addEventListener('click', () => { [S.resume, S.facts, S.editing, S.warn] = JSON.parse(history.pop()); if (!S.resume) S.src = 'file'; say(''); save(); paint(); });
  $('photo').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { S.photo = await Files.photo(f); save(); sheet(); if (!S.resume) say('Foto tersimpan dan akan muncul setelah resume disusun.'); } catch (x) { say(x.message, true); } });
  $('nophoto').addEventListener('click', () => { S.photo = ''; save(); sheet(); });

  const fileName = () => (Core.str(S.resume.name).normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-') || 'Resume') + (S.resume.lang === 'id' ? '-CV' : '-Resume');
  for (const [id, fn, ext] of [['pdf', Files.toPdf, 'pdf'], ['docx', Files.toDocx, 'docx']]) $(id).addEventListener('click', async () => {
    say('Menyiapkan berkas…');
    const warn = flags().length + S.warn.length;
    try {
      const r = await fn(S.resume, { paper: S.paper, photo: S.photo });
      await Files.save(`${fileName()}.${ext}`, r.blob);
      say([r.pages > 2 ? `Resume ini ${r.pages} halaman. Idealnya satu sampai dua.` : '', warn ? `Masih ada ${warn} bagian yang perlu Anda cek sebelum dikirim.` : ''].filter(Boolean).join(' ') || 'Berkas siap.');
    } catch (e) { say(/^Unduhan/.test(e.message) ? e.message : e.message === 'lib' ? 'Pembuat berkas gagal dimuat. Periksa koneksi, lalu coba lagi.' : 'Berkas belum tersimpan. Coba lagi dan setujui unduhannya.', true); }
  });
  $('copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(Core.toText(S.resume)); say('Teks resume disalin. Bisa ditempel ke formulir lamaran.'); } catch { say('Browser menolak menyalin. Pilih teks di lembar resume, lalu salin manual.', true); } });
  let sure = 0;
  $('wipe').addEventListener('click', () => {
    if (!sure) { $('wipe').textContent = 'Klik lagi untuk menghapus'; sure = setTimeout(() => { sure = 0; $('wipe').textContent = 'Hapus semua data'; }, 4000); return; }
    clearTimeout(sure); sure = 0; clearTimeout(timer); timer = 0; $('wipe').textContent = 'Hapus semua data'; S = fresh(); history = []; checked = false; try { localStorage.removeItem(KEY); } catch { /* tidak ada yang tersimpan */ } fill(); go('buat');
  });

  function start(d) {
    try { load(d?.raw !== undefined ? d : JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { load({}); }
    fill(); tab = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'buat'; paint();
  }
  const hot = globalThis.claude?.hot;
  hot?.snapshot?.(() => S);
  hot?.ready ? hot.ready(start) : start(hot?.data);
})();
