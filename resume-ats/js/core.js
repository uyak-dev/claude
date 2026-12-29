// Logika murni: tanpa DOM, tanpa jaringan. Dipakai browser (globalThis.Core) dan tes Node.
(() => {
  const HEAD = {
    en: { summary: 'Summary', experience: 'Work Experience', projects: 'Projects', education: 'Education', skills: 'Skills', certifications: 'Certifications', languages: 'Languages' },
    id: { summary: 'Ringkasan', experience: 'Pengalaman Kerja', projects: 'Proyek', education: 'Pendidikan', skills: 'Keahlian', certifications: 'Sertifikasi', languages: 'Bahasa' },
  };

  // Judul bagian yang lazim dikenali parser, Indonesia dan Inggris.
  const SECTION_WORDS = {
    summary: ['summary', 'professional summary', 'career summary', 'executive summary', 'profile', 'professional profile', 'objective', 'about me', 'ringkasan', 'ringkasan profesional', 'profil', 'profil profesional', 'profil singkat', 'tentang saya'],
    experience: ['experience', 'work experience', 'professional experience', 'employment history', 'work history', 'employment', 'pengalaman', 'pengalaman kerja', 'pengalaman profesional', 'riwayat pekerjaan', 'riwayat kerja'],
    education: ['education', 'academic background', 'pendidikan', 'riwayat pendidikan', 'latar belakang pendidikan'],
    skills: ['skills', 'technical skills', 'core skills', 'key skills', 'core competencies', 'keahlian', 'keterampilan', 'kemampuan', 'kompetensi', 'skill'],
    certifications: ['certifications', 'certification', 'licenses & certifications', 'certificates', 'training', 'sertifikasi', 'sertifikat', 'pelatihan', 'pelatihan & sertifikasi', 'pelatihan dan sertifikasi'],
    projects: ['projects', 'selected projects', 'key projects', 'proyek', 'portofolio', 'portfolio'],
    languages: ['languages', 'language', 'bahasa', 'kemampuan bahasa'],
    other: ['references', 'referensi', 'hobbies', 'hobi', 'interests', 'awards', 'penghargaan', 'volunteer', 'organisasi', 'pengalaman organisasi', 'publications', 'data pribadi', 'informasi pribadi', 'kontak', 'contact'],
  };
  const SECTION_OF = {};
  for (const [k, list] of Object.entries(SECTION_WORDS)) for (const w of list) SECTION_OF[w] = k;

  const RE_EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
  const RE_PHONE = /(?:\+|\b0|\(0?)\d[\d\s().-]{7,17}\d/;
  const RE_LINKEDIN = /(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/[\w\-/%.]+/i;
  const MON = '(?:jan(?:uar[iy])?|feb(?:ruar[iy])?|mar(?:et|ch)?|apr(?:il)?|ma[iy]|jun[ie]?|jul[iy]?|agu(?:stus)?|aug(?:ust)?|sep(?:t(?:ember)?)?|o[kc]t(?:ober)?|nov(?:ember)?|de[sc](?:ember)?)\\.?';
  const DATE = `(?:${MON}\\s+(?:19|20)\\d{2}|(?:0?[1-9]|1[0-2])\\/(?:19|20)\\d{2}|(?:19|20)\\d{2})`;
  const NOW = '(?:present|current|now|today|sekarang|saat ini|kini)';
  const RE_RANGE = new RegExp(`(${DATE})\\s*(?:-|–|—|to|s\\/d|sampai|hingga)\\s*(${DATE}|${NOW})`, 'i');
  const RE_BULLET = /^\s*(?:[•●▪◦‣·*–—-]|\uF0B7|\d{1,2}[.)])\s+/;

  const str = v => (v == null ? '' : String(v)).replace(/\s+/g, ' ').trim();
  const arr = v => (Array.isArray(v) ? v : []);

  const emptyResume = (lang = 'en') => ({
    lang, name: '', title: '', contact: { phone: '', email: '', location: '', linkedin: '', website: '' },
    summary: '', experience: [], projects: [], education: [], skills: [], certifications: [], languages: '',
  });

  // Jawaban model tidak dipercaya bentuknya: paksa ke struktur yang dikenal.
  function normalize(x, lang = 'en') {
    x = x && typeof x === 'object' ? x : {};
    const c = x.contact || {};
    const bullet = b => (typeof b === 'string' ? { text: str(b), ask: '' } : { text: str(b?.text), ask: str(b?.ask), ...(b?.ok ? { ok: true } : {}) });
    const entry = (e, a, b) => ({
      [a]: str(e?.[a]), [b]: str(e?.[b]), location: str(e?.location), start: str(e?.start), end: str(e?.end),
      bullets: arr(e?.bullets).map(bullet).filter(q => q.text), ...(e?.ok ? { ok: true } : {}),
    });
    return {
      lang: x.lang === 'id' || x.lang === 'en' ? x.lang : lang,
      name: str(x.name), title: str(x.title),
      contact: { phone: str(c.phone), email: str(c.email), location: str(c.location), linkedin: str(c.linkedin), website: str(c.website) },
      summary: str(x.summary), ...(x.summaryOk ? { summaryOk: true } : {}),
      experience: arr(x.experience).map(e => entry(e, 'role', 'company')),
      projects: arr(x.projects).map(e => entry(e, 'role', 'company')),
      education: arr(x.education).map(e => ({ degree: str(e?.degree), school: str(e?.school), location: str(e?.location), start: str(e?.start), end: str(e?.end), detail: str(e?.detail) })),
      skills: arr(x.skills).map(s => (typeof s === 'string' ? { group: '', items: str(s) } : { group: str(s?.group), items: Array.isArray(s?.items) ? s.items.map(str).filter(Boolean).join(', ') : str(s?.items) })).filter(s => s.items),
      certifications: arr(x.certifications).map(s => ({ text: str(typeof s === 'string' ? s : s?.text) })).filter(s => s.text),
      languages: Array.isArray(x.languages) ? x.languages.map(l => str(typeof l === 'string' ? l : l?.text)).filter(Boolean).join(', ') : str(x.languages),
    };
  }

  const range = e => [e.start, e.end].filter(Boolean).join(' – ');

  // Satu daftar blok berurutan untuk PDF, Word, dan teks, sehingga urutan baca ketiganya selalu sama.
  function layout(r) {
    const H = HEAD[r.lang] || HEAD.en, out = [], c = r.contact;
    const add = (t, text) => text && out.push({ t, text });
    // Tanggal sengaja sebaris dengan nama perusahaan. Tanggal rata kanan rapi di mata, tetapi sebagian
    // parser membacanya sebagai kolom terpisah dan melepasnya dari pekerjaannya.
    const entry = (e, top, org) => { add('row', top || org); add('sub', [top && org, range(e)].filter(Boolean).join(' | ')); };
    add('name', r.name); add('title', r.title);
    add('contact', [c.location, c.phone, c.email, c.linkedin, c.website].filter(Boolean).join(' | '));
    if (r.summary) { add('h', H.summary); add('p', r.summary); }
    for (const key of ['experience', 'projects']) {
      const list = r[key].filter(e => e.role || e.company || e.bullets.some(b => b.text));
      if (!list.length) continue;
      add('h', H[key]);
      for (const e of list) {
        entry(e, e.role, [e.company, e.location].filter(Boolean).join(', '));
        for (const b of e.bullets) add('li', b.text);
      }
    }
    const edu = r.education.filter(e => e.degree || e.school);
    if (edu.length) {
      add('h', H.education);
      for (const e of edu) {
        entry(e, e.degree, [e.school, e.location].filter(Boolean).join(', '));
        add('p', e.detail);
      }
    }
    if (r.skills.some(s => s.items)) { add('h', H.skills); for (const s of r.skills) if (s.items) add('p', (s.group ? s.group + ': ' : '') + s.items); }
    if (r.certifications.some(s => s.text)) { add('h', H.certifications); for (const s of r.certifications) add('li', s.text); }
    if (r.languages) { add('h', H.languages); add('p', r.languages); }
    return out;
  }

  const toText = r => layout(r).map(b => (b.t === 'h' ? '\n' + b.text.toUpperCase() : b.t === 'li' ? '- ' + b.text : b.text)).join('\n').trim();

  // ---- Pembaca CV sederhana (meniru cara parser membaca teks) ----
  function headingOf(line) {
    const s = line.replace(/[:：]\s*$/, '').replace(/^[#*\s]+|[*\s]+$/g, '').toLowerCase().replace(/\s+/g, ' ');
    return SECTION_OF[s] || null;
  }
  function splitOrg(s) {
    const parts = s.split(/\s+\|\s+|\s+[–—-]\s+|\s+(?:di|at)\s+|,\s+/).map(str).filter(Boolean);
    return [parts[0] || '', parts[1] || '', parts.slice(2).join(', ')];
  }
  function parse(text, lang) {
    const r = emptyResume(lang || guessLang(text));
    const lines = String(text || '').replace(/\r/g, '').split('\n').map(l => l.replace(/\t+/g, ' ').trimEnd());
    const all = lines.join('\n');
    r.contact.email = (all.match(RE_EMAIL) || [''])[0];
    r.contact.phone = str((all.match(RE_PHONE) || [''])[0]);
    r.contact.linkedin = (all.match(RE_LINKEDIN) || [''])[0];
    let sec = 'top', cur = null;
    const sections = [];
    const labels = { nama: 'name', 'nama lengkap': 'name', name: 'name', 'posisi target': 'title', 'target posisi': 'title', posisi: 'title', 'target role': 'title', lokasi: 'loc', domisili: 'loc', location: 'loc' };
    for (let n = 0; n < lines.length; n++) {
      let line = lines[n];
      if (!line.trim()) { if (cur && cur.bullets?.length) cur = null; continue; }
      let bare = line.replace(RE_BULLET, '').trim();
      const h = headingOf(bare);
      if (h) { sec = h; cur = null; sections.push(h); continue; }
      const lab = bare.match(/^([A-Za-z& ]{3,28})\s*:\s*(.+)$/);
      if (lab) {
        const k = lab[1].trim().toLowerCase();
        if (labels[k]) {
          const v = lab[2].trim();
          if (labels[k] === 'loc') r.contact.location = v; else r[labels[k]] = str(v.replace(/\(.*\)$/, ''));
          continue;
        }
        const s2 = SECTION_OF[k];
        if (s2) { sec = s2; cur = null; sections.push(s2); line = bare = lab[2]; }
      }
      const isB = RE_BULLET.test(line);
      if (sec === 'top') {
        const clean = str(bare.replace(RE_EMAIL, '').replace(RE_LINKEDIN, '').replace(RE_PHONE, '').replace(/[|•·,;()]+/g, ' '));
        const hadContact = RE_EMAIL.test(bare) || RE_PHONE.test(bare) || RE_LINKEDIN.test(bare);
        if (!clean) continue;
        if (hadContact) {
          const loc = bare.split(/\s*[|•·]\s*/).map(str).find(p => p && !RE_EMAIL.test(p) && !RE_PHONE.test(p) && !RE_LINKEDIN.test(p) && !/https?:|www\./.test(p));
          if (loc && !r.contact.location && r.name) r.contact.location = loc;
          else if (!r.name) r.name = clean;
        } else if (!r.name) r.name = str(bare);
        else if (!r.title && bare.length < 80) r.title = str(bare);
        else r.summary = str(r.summary + ' ' + bare);
      } else if (sec === 'summary') r.summary = str(r.summary + ' ' + bare);
      else if (sec === 'experience' || sec === 'projects') {
        const d = bare.match(RE_RANGE);
        const list = r[sec], prev = lines[n - 1] || '';
        // Sambungan poin yang terpotong ke baris berikutnya, lazim pada teks dari PDF.
        if (!isB && !d && cur?.bullets.length && (/^[^\p{Lu}]/u.test(bare) || (prev.length > 75 && !RE_RANGE.test(lines[n + 1] || '')))) {
          cur.bullets.at(-1).text += ' ' + str(bare); continue;
        }
        if (d || !cur || (!isB && cur.bullets.length)) {
          const rest = str(bare.replace(RE_RANGE, '').replace(/[|(),–—-]+\s*$/, '').replace(/\(\s*\)/, ''));
          if (d && cur && !cur.start && !cur.bullets.length) {
            cur.start = str(d[1]); cur.end = str(d[2]);
            if (rest && !cur.company) [cur.company, cur.location] = splitOrg(rest);
            continue;
          }
          const [a, b, c] = splitOrg(rest);
          cur = { role: a, company: b, location: c, start: d ? str(d[1]) : '', end: d ? str(d[2]) : '', bullets: [] };
          list.push(cur);
        } else if (isB) cur.bullets.push({ text: str(bare), ask: '' });
        else if (!cur.company) { const [a, b, c] = splitOrg(bare); cur.company = a; cur.location = [b, c].filter(Boolean).join(', '); }
        else cur.bullets.push({ text: str(bare), ask: '' });
      } else if (sec === 'education') {
        const d = bare.match(RE_RANGE), y = !d && bare.match(/\b(?:19|20)\d{2}\b/);
        const rest = str(bare.replace(RE_RANGE, '').replace(y ? y[0] : /$^/, '').replace(/\(\s*\)/, '').replace(/[|(),–—-]+\s*$/, ''));
        if (cur && !cur.school && rest) { cur.school = rest; if (d) { cur.start = d[1]; cur.end = d[2]; } else if (y && !cur.end) cur.end = y[0]; }
        else if (cur && !d && !y) cur.detail = str(cur.detail + ' ' + rest);
        else if (rest || d) { const [a, b, c] = splitOrg(rest); cur = { degree: a, school: b, location: c, start: d ? d[1] : '', end: d ? d[2] : y ? y[0] : '', detail: '' }; r.education.push(cur); }
      } else if (sec === 'skills') {
        const g = bare.match(/^([^:]{2,30}):\s*(.+)$/);
        r.skills.push(g ? { group: str(g[1]), items: str(g[2]) } : { group: '', items: str(bare) });
      } else if (sec === 'certifications') r.certifications.push({ text: str(bare) });
      else if (sec === 'languages') r.languages = [r.languages, str(bare)].filter(Boolean).join(', ');
    }
    if (r.skills.length > 1 && r.skills.every(s => !s.group)) r.skills = [{ group: '', items: r.skills.map(s => s.items).join(', ') }];
    return Object.assign(r, { sections });
  }

  function guessLang(t) {
    const w = String(t).toLowerCase().match(/[a-z]+/g) || [];
    const n = set => w.filter(x => set.has(x)).length;
    return n(new Set(['dan', 'di', 'yang', 'untuk', 'dengan', 'dari', 'tahun', 'saya', 'pengalaman', 'pada'])) >=
      n(new Set(['and', 'the', 'of', 'for', 'with', 'in', 'to', 'years', 'experience', 'a'])) ? 'id' : 'en';
  }

  // ---- Penjaga fakta: apa pun yang tidak ada di cerita pengguna ditandai ----
  const WORDNUM = { satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10, sebelas: 11, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, setengah: 50, half: 50, double: 2, doubled: 2, triple: 3, tripled: 3 };
  const digits = s => s.replace(/[.,](?=\d)/g, '').replace(/\D/g, '');
  function numbers(text) {
    const t = String(text || ''), out = [];
    for (const m of t.matchAll(/\d+(?:[.,]\d+)*/g)) out.push({ raw: m[0], key: digits(m[0]) });
    return out;
  }
  function numberKeys(text) {
    const s = new Set(numbers(text).flatMap(n => [n.key, String(+n.key)]));
    for (const w of String(text || '').toLowerCase().match(/[a-z]+/g) || []) if (WORDNUM[w]) s.add(String(WORDNUM[w]));
    return s;
  }
  function unsupportedNumbers(text, facts) {
    const have = numberKeys(facts), bad = [];
    for (const n of numbers(text)) if (!have.has(n.key) && !have.has(String(+n.key))) bad.push(n.raw);
    for (const w of String(text || '').toLowerCase().match(/[a-z]+/g) || []) {
      // "one" dan "satu" terlalu umum untuk dianggap angka
      if (WORDNUM[w] > 1 && !have.has(String(WORDNUM[w]))) bad.push(w);
    }
    return [...new Set(bad)];
  }
  const GENERIC = new Set(['company', 'group', 'indonesia', 'corporation', 'limited', 'university', 'universitas', 'bank', 'persero', 'tbk', 'the', 'and', 'dan', 'institute', 'school']);
  function nameSupported(name, facts) {
    const toks = str(name).toLowerCase().match(/[\p{L}\d]{3,}/gu) || [];
    const key = toks.filter(t => !GENERIC.has(t)), f = String(facts).toLowerCase();
    return (key.length ? key : toks).every(t => f.includes(t));
  }
  function audit(r, facts) {
    const out = [];
    if (!r.summaryOk) { const n = unsupportedNumbers(r.summary, facts); if (n.length) out.push({ at: ['summary'], kind: 'number', values: n, text: r.summary }); }
    for (const key of ['experience', 'projects']) r[key].forEach((e, i) => {
      if (!e.ok) {
        if (e.company && !nameSupported(e.company, facts)) out.push({ at: [key, i], kind: 'company', values: [e.company], text: [e.role, e.company].filter(Boolean).join(', ') });
        const n = unsupportedNumbers(e.start + ' ' + e.end, facts);
        if (n.length) out.push({ at: [key, i], kind: 'date', values: n, text: [e.role, e.company].filter(Boolean).join(', ') });
      }
      e.bullets.forEach((b, j) => { if (b.ok) return; const n = unsupportedNumbers(b.text, facts); if (n.length) out.push({ at: [key, i, j], kind: 'number', values: n, text: b.text }); });
    });
    r.education.forEach((e, i) => { if (!e.ok && e.school && !nameSupported(e.school, facts)) out.push({ at: ['education', i], kind: 'company', values: [e.school], text: e.degree || e.school }); });
    return out;
  }

  function gaps(r) {
    const g = [];
    if (!r.name) g.push('nama lengkap');
    if (!r.contact.email) g.push('email');
    if (!r.contact.phone) g.push('nomor telepon');
    if (!r.contact.location) g.push('kota domisili');
    const nd = r.experience.filter(e => !e.start).length;
    if (nd) g.push(nd === 1 ? 'tanggal pada 1 pekerjaan' : `tanggal pada ${nd} pekerjaan`);
    if (r.education.some(e => !e.end && !e.start)) g.push('tahun pendidikan');
    return g;
  }

  // ---- Pemeriksa format ATS ----
  const WEAK = /^(responsible for|duties included|helped|assisted|worked on|tasked with|in charge of|participated in|involved in|bertanggung jawab|membantu|bertugas|melakukan|mengerjakan|ikut serta|terlibat)\b/i;
  const PERSONAL = [
    [/\b(date of birth|dob|born on|tanggal lahir|tempat[ ,/&]*(?:tanggal|tgl)[ .]*lahir|ttl)\b/i, 'tanggal lahir'],
    [/\b(agama|religion)\b\s*:/i, 'agama'],
    [/\b(marital status|status (?:pernikahan|perkawinan))\b/i, 'status pernikahan'],
    [/\b(gender|sex|jenis kelamin)\b\s*:/i, 'jenis kelamin'],
    [/\b(NIK|no\.? ?ktp|nomor ktp)\b/i, 'nomor KTP'],
    [/\b(tinggi badan|berat badan|height|weight)\b\s*:/i, 'tinggi atau berat badan'],
  ];
  function check(text, meta = {}) {
    text = String(text || '');
    const p = parse(text), words = (text.match(/\S+/g) || []).length;
    const bullets = [...p.experience, ...p.projects].flatMap(e => e.bullets.map(b => b.text));
    const items = [];
    const add = (id, weight, level, title, detail) => items.push({ id, weight, level, title, detail }); // ok | warn | bad
    if (words < 30) {
      return { score: null, words, parsed: p, items: [{ id: 'text', weight: 1, level: 'bad', title: 'Teks tidak terbaca', detail: meta.kind === 'pdf' ? 'PDF ini hampir tidak punya teks. Kemungkinan hasil pindaian atau gambar, sehingga ATS menerima CV kosong. Ekspor ulang dari Word, atau tempel teksnya di sini.' : 'Teksnya terlalu pendek untuk diperiksa.' }] };
    }
    if (meta.kind) {
      const L = [];
      if (meta.columns) L.push('tata letak lebih dari satu kolom');
      if (meta.tables) L.push(`${meta.tables} tabel`);
      if (meta.textboxes) L.push('kotak teks');
      add('layout', 16, L.length ? 'bad' : 'ok', L.length ? 'Tata letak berisiko salah baca' : 'Tata letak satu kolom', L.length ? `Ditemukan ${L.join(', ')}. Sebagian parser menggabungkan kolom menjadi satu baris atau melewatkan isinya.` : 'Tidak ada kolom ganda atau tabel yang terdeteksi.');
      if (meta.images) add('images', 4, 'warn', 'Ada gambar di dokumen', 'ATS tidak membaca isi gambar. Pastikan tidak ada informasi penting yang hanya muncul sebagai ikon atau gambar. Untuk lamaran internasional, foto sebaiknya dihilangkan.');
    }
    add('email', 8, p.contact.email ? 'ok' : 'bad', p.contact.email ? 'Email terbaca' : 'Email tidak ditemukan', p.contact.email || 'Tulis email di badan dokumen, bukan di header atau footer Word.');
    add('phone', 6, p.contact.phone ? 'ok' : 'bad', p.contact.phone ? 'Nomor telepon terbaca' : 'Nomor telepon tidak ditemukan', p.contact.phone ? p.contact.phone + (p.contact.phone.startsWith('+') ? '' : '. Untuk lamaran luar negeri, pakai awalan kode negara seperti +62.') : 'Tulis lengkap dengan kode negara, misalnya +62.');
    const need = [['experience', 'Pengalaman Kerja'], ['education', 'Pendidikan'], ['skills', 'Keahlian']].filter(([k]) => !p.sections.includes(k)).map(x => x[1]);
    add('heads', 16, need.length > 1 ? 'bad' : need.length ? 'warn' : 'ok', need.length ? 'Judul bagian belum lengkap' : 'Judul bagian standar', need.length ? `Tidak ditemukan judul: ${need.join(', ')}. Pakai judul yang umum dan taruh di baris sendiri.` : 'Pengalaman, pendidikan, dan keahlian memakai judul yang umum dikenali.');
    const dated = p.experience.filter(e => e.start).length, ne = p.experience.length;
    add('dates', 10, !ne || !dated ? 'bad' : dated < ne ? 'warn' : 'ok', ne && dated === ne ? 'Periode kerja terbaca' : 'Periode kerja belum jelas', ne ? `${dated} dari ${ne} pekerjaan yang terbaca punya rentang tanggal. Format yang aman: Jan 2022 – Mar 2024.` : 'Riwayat pekerjaan tidak terbaca sebagai entri.');
    if (bullets.length) {
      const num = bullets.filter(b => /\d/.test(b)).length, ratio = num / bullets.length;
      add('impact', 14, ratio >= 0.5 ? 'ok' : ratio >= 0.25 ? 'warn' : 'bad', 'Hasil yang terukur', `${num} dari ${bullets.length} poin memuat angka. ${ratio >= 0.5 ? 'Sudah kuat.' : 'Tambahkan jumlah, nilai, atau persentase yang memang benar.'}`);
      const weak = bullets.filter(b => WEAK.test(b));
      add('verbs', 8, !weak.length ? 'ok' : weak.length > bullets.length / 3 ? 'bad' : 'warn', weak.length ? 'Ada pembuka kalimat yang lemah' : 'Kata kerja pembuka kuat', weak.length ? `${weak.length} poin dibuka seperti daftar tugas, misalnya "${weak[0].slice(0, 70)}".` : 'Tidak ada poin yang dibuka dengan "Bertanggung jawab" atau sejenisnya.');
      const long = bullets.filter(b => b.split(' ').length > 38).length;
      if (long) add('long', 4, 'warn', 'Poin terlalu panjang', `${long} poin lebih dari 38 kata. Idealnya satu sampai dua baris.`);
    } else add('impact', 14, 'bad', 'Poin pencapaian tidak terbaca', 'Tulis pencapaian tiap pekerjaan sebagai daftar poin.');
    const lvl = words < 150 ? 'warn' : words > 1100 ? 'bad' : words > 900 ? 'warn' : 'ok';
    add('length', 8, meta.pages > 2 ? 'warn' : lvl, 'Panjang dokumen', `${words} kata${meta.pages ? `, ${meta.pages} halaman` : ''}. ${words < 150 ? 'Terlalu singkat untuk menunjukkan pengalaman.' : lvl === 'ok' && !(meta.pages > 2) ? 'Masih dalam kisaran satu sampai dua halaman.' : 'Ringkas menjadi satu sampai dua halaman.'}`);
    const per = PERSONAL.filter(([re]) => re.test(text)).map(x => x[1]);
    add('personal', 6, per.length ? 'warn' : 'ok', per.length ? 'Ada data pribadi yang tidak perlu' : 'Bebas data pribadi sensitif', per.length ? `Hapus ${per.join(', ')} untuk lamaran internasional.` : 'Tidak ada tanggal lahir, agama, atau status pernikahan.');
    const odd = [...new Set(text.match(/[\uE000-\uF8FF\uFFFD★☆✆☎✉■◆➤❖]/gu) || [])];
    add('chars', 4, odd.length ? 'warn' : 'ok', odd.length ? 'Ada simbol yang bisa rusak' : 'Karakter aman', odd.length ? 'Ikon atau simbol khusus sering berubah menjadi karakter acak. Ganti dengan teks biasa.' : 'Tidak ada ikon atau simbol yang rawan rusak.');
    const tot = items.reduce((a, i) => a + i.weight, 0);
    const got = items.reduce((a, i) => a + i.weight * (i.level === 'ok' ? 1 : i.level === 'warn' ? 0.5 : 0), 0);
    return { score: Math.round((got / tot) * 100), words, items, parsed: p };
  }

  // ---- Pencocokan kata kunci ----
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function hasTerm(text, term) {
    const t = str(term).toLowerCase();
    if (!t) return false;
    return new RegExp(`(?<![\\p{L}\\d])${esc(t).replace(/[\s-]+/g, '[\\s-]+')}(?:s|es)?(?![\\p{L}\\d+#])`, 'iu').test(text);
  }
  const matchTerms = (terms, text) => terms.map(k => ({ ...k, found: [k.term, ...arr(k.alias)].some(a => hasTerm(text, a)) }));
  function coverage(m) {
    const w = k => (k.must ? 2 : 1), tot = m.reduce((a, k) => a + w(k), 0);
    return tot ? Math.round((m.reduce((a, k) => a + (k.found ? w(k) : 0), 0) / tot) * 100) : 0;
  }
  // Cadangan saat AI tidak tersedia: istilah yang umum muncul di lowongan.
  const DICT = 'JavaScript,TypeScript,Python,Java,Golang,PHP,Laravel,React,Vue,Angular,Next.js,Node.js,SQL,MySQL,PostgreSQL,MongoDB,Docker,Kubernetes,AWS,Google Cloud,Azure,Linux,Git,CI/CD,REST API,Machine Learning,Power BI,Tableau,Looker,Excel,Microsoft Office,Google Analytics,SEO,SEM,Google Ads,Meta Ads,Copywriting,Content Marketing,Social Media,Figma,Photoshop,Illustrator,Canva,UI/UX,CRM,Salesforce,HubSpot,SAP,Oracle,ERP,Jira,Agile,Scrum,Kanban,PMP,Project Management,Product Management,Stakeholder Management,Budgeting,Forecasting,Financial Reporting,Financial Analysis,Accounting,Tax,Audit,IFRS,PSAK,Procurement,Supply Chain,Logistics,Inventory Management,Lean,Six Sigma,ISO 9001,K3,HSE,Quality Control,Recruitment,Payroll,Training,Employee Relations,Negotiation,Business Development,Account Management,Customer Service,Data Analysis,Presentation,Leadership,Communication,Problem Solving,English,Mandarin,AutoCAD,Telecommunication,Fiber Optic,Manajemen Proyek,Manajemen Risiko,Negosiasi,Anggaran,Pelaporan,Kepemimpinan,Komunikasi,Pemasaran,Penjualan,Pengadaan,Akuntansi,Pajak,Rekrutmen,Analisis Data,Bahasa Inggris'.split(',');
  const localTerms = job => DICT.filter(t => hasTerm(job, t)).map(term => ({ term, alias: [], must: false }));

  function extractJson(s) {
    s = String(s || '');
    const a = s.search(/[{[]/);
    if (a < 0) throw new Error('no json');
    const close = s[a] === '{' ? '}' : ']';
    return JSON.parse(s.slice(a, s.lastIndexOf(close) + 1));
  }

  globalThis.Core = { HEAD, emptyResume, normalize, layout, toText, parse, guessLang, unsupportedNumbers, nameSupported, audit, gaps, check, hasTerm, matchTerms, coverage, localTerms, extractJson, range, str };
})();
