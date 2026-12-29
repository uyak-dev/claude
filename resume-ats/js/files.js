// Membaca CV yang diunggah dan membuat berkas PDF/Word. Pustaka dimuat hanya saat diperlukan.
(() => {
  const CDN = 'https://cdn.jsdelivr.net/npm/';
  const URLS = {
    jspdf: CDN + 'jspdf@4.2.1/dist/jspdf.umd.min.js',
    docx: CDN + 'docx@9.5.1/dist/index.iife.js',
    mammoth: CDN + 'mammoth@1.13.1/mammoth.browser.min.js',
    pdf: CDN + 'pdfjs-dist@5.4.149/legacy/build/pdf.min.mjs',
    pdfWorker: CDN + 'pdfjs-dist@5.4.149/legacy/build/pdf.worker.min.mjs',
  };
  const loads = {};
  const script = (key, get) => (loads[key] ||= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = URLS[key]; s.onload = () => ok(get()); s.onerror = () => { delete loads[key]; s.remove(); no(new Error('lib')); };
    document.head.append(s);
  }));

  // ---- Baca ----
  async function readPdf(buf) {
    // Worker dijalankan di utas utama: browser menolak Worker dari domain lain.
    const [pdf, worker] = await Promise.all([import(URLS.pdf), import(URLS.pdfWorker)]);
    globalThis.pdfjsWorker = worker;
    const doc = await pdf.getDocument({ data: buf, isEvalSupported: false }).promise;
    let text = '', columns = false, images = 0;
    for (let i = 1; i <= Math.min(doc.numPages, 10); i++) {
      const page = await doc.getPage(i), w = page.getViewport({ scale: 1 }).width;
      const { items } = await page.getTextContent();
      const real = items.filter(t => t.str.trim());
      let last = null;
      for (const t of items) {
        if (t.str) {
          const y = t.transform[5];
          if (last !== null && Math.abs(y - last) > 3 && !text.endsWith('\n')) text += '\n';
          text += t.str; last = y;
        }
        if (t.hasEOL && !text.endsWith('\n')) text += '\n';
      }
      text += '\n';
      columns ||= twoColumns(real.map(t => ({ x: t.transform[4], y: t.transform[5], w: t.width, s: t.str })), w);
      const ops = await page.getOperatorList();
      images += ops.fnArray.filter(f => f === pdf.OPS.paintImageXObject || f === pdf.OPS.paintInlineImageXObject).length;
    }
    return { text: text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(), meta: { kind: 'pdf', pages: doc.numPages, columns, images } };
  }

  // Dua kolom: banyak baris berkalimat yang mulai di titik x kanan yang sama, bersisian dengan teks di kiri.
  function twoColumns(items, width) {
    const starts = {};
    for (const t of items) {
      if (t.x < width * 0.28 || t.s.trim().length < 12 || /^\W*(?:\w+\s+)?(?:19|20)\d{2}/.test(t.s)) continue;
      if (!items.some(o => o !== t && o.x + o.w < t.x - 12 && o.x < width * 0.5 && Math.abs(o.y - t.y) < 14)) continue;
      const k = Math.round(t.x / 6); starts[k] = (starts[k] || 0) + 1;
    }
    return Math.max(0, ...Object.values(starts)) >= 6;
  }

  async function readDocx(buf) {
    const mammoth = await script('mammoth', () => globalThis.mammoth);
    const { value } = await mammoth.convertToHtml({ arrayBuffer: buf });
    const d = new DOMParser().parseFromString(value, 'text/html');
    const text = [...d.body.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6')].map(e => {
      const c = e.cloneNode(true); c.querySelectorAll('p,li,ul,ol').forEach(x => x.remove());
      return (e.tagName === 'LI' ? '- ' : '') + c.textContent.trim();
    }).filter(s => s && s !== '- ').join('\n');
    return { text, meta: { kind: 'docx', tables: d.querySelectorAll('table').length, images: d.querySelectorAll('img').length } };
  }

  async function read(file) {
    if (file.size > 10e6) throw new Error('Berkas lebih besar dari 10 MB.');
    const ext = file.name.split('.').pop().toLowerCase();
    if (ext === 'pdf') return readPdf(new Uint8Array(await file.arrayBuffer()));
    if (ext === 'docx') return readDocx(await file.arrayBuffer());
    if (ext === 'txt') return { text: await file.text(), meta: {} };
    throw new Error(ext === 'doc' ? 'Format .doc lama belum didukung. Simpan ulang sebagai .docx.' : 'Pakai berkas PDF, DOCX, atau TXT.');
  }

  function photo(file) {
    return new Promise((ok, no) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => {
        const c = document.createElement('canvas'); c.width = 354; c.height = 472;
        const k = Math.max(354 / img.width, 472 / img.height), w = img.width * k, h = img.height * k, g = c.getContext('2d');
        g.fillStyle = '#fff'; g.fillRect(0, 0, 354, 472);
        g.drawImage(img, (354 - w) / 2, (472 - h) / 3, w, h);
        URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.86));
      };
      img.onerror = () => { URL.revokeObjectURL(url); no(new Error('Foto tidak bisa dibuka. Pakai JPG atau PNG.')); };
      img.src = url;
    });
  }

  // ---- Tulis ----
  let fonts;
  const b64 = buf => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
  const loadFonts = () => (fonts ||= Promise.all(['Regular', 'Bold'].map(async n => {
    const r = await fetch(`fonts/LiberationSans-${n}.ttf`); if (!r.ok) throw new Error('font'); return b64(await r.arrayBuffer());
  })).catch(() => { fonts = null; return null; }));

  async function toPdf(r, { paper = 'a4', photo } = {}) {
    const { jsPDF } = await script('jspdf', () => globalThis.jspdf);
    const d = new jsPDF({ unit: 'pt', format: paper === 'letter' ? 'letter' : 'a4', compress: true });
    const f = await loadFonts();
    let font = 'helvetica';
    if (f) {
      font = 'LiberationSans';
      d.addFileToVFS('r.ttf', f[0]); d.addFont('r.ttf', font, 'normal');
      d.addFileToVFS('b.ttf', f[1]); d.addFont('b.ttf', font, 'bold');
    }
    d.setProperties({ title: `${r.name} - Resume`, author: r.name, subject: r.title });
    const W = d.internal.pageSize.getWidth(), H = d.internal.pageSize.getHeight(), M = 52;
    let y = M;
    const PW = 68, PH = PW * 4 / 3;
    if (photo) d.addImage(photo, 'JPEG', W - M - PW, M - 8, PW, PH);
    const headW = W - 2 * M - (photo ? PW + 16 : 0);
    const room = n => { if (y + n > H - M) { d.addPage(); y = M; } };
    const put = (text, { size = 10.2, bold = false, x = M, w = W - 2 * M, lead = 1.36 } = {}) => {
      d.setFont(font, bold ? 'bold' : 'normal'); d.setFontSize(size);
      for (const line of d.splitTextToSize(text, w)) { room(size * lead); y += size * lead; d.text(line, x, y - size * 0.32); }
    };
    let head = true;
    for (const b of Core.layout(r)) {
      if (b.t === 'h' && head) { head = false; if (photo) y = Math.max(y, M - 8 + PH); }
      if (b.t === 'name') put(b.text, { size: 20, bold: true, w: headW, lead: 1.2 });
      else if (b.t === 'title') put(b.text, { size: 12, w: headW });
      else if (b.t === 'contact') { y += 2; put(b.text, { size: 9.6, w: headW }); }
      else if (b.t === 'h') {
        room(64); y += 13; put(b.text, { size: 11.5, bold: true });
        d.setDrawColor(90); d.setLineWidth(0.6); d.line(M, y + 1, W - M, y + 1); y += 4;
      } else if (b.t === 'row') {
        room(46); y += 4; put(b.text, { bold: true });
      } else if (b.t === 'li') {
        d.setFont(font, 'normal'); d.setFontSize(10.2);
        const lines = d.splitTextToSize(b.text, W - 2 * M - 12);
        room(Math.min(lines.length, 2) * 13.9); y += 1.5;
        lines.forEach((l, i) => {
          room(13.9); y += 13.9;
          // Tanda poin segaris dengan teksnya, supaya parser membaca satu baris.
          if (!i) d.text("•", M, y - 3.3); d.text(l, M + 12, y - 3.3);
        });
      } else put(b.text);
    }
    return { blob: d.output('blob'), pages: d.getNumberOfPages() };
  }

  async function toDocx(r, { paper = 'a4', photo } = {}) {
    const X = await script('docx', () => globalThis.docx);
    const size = paper === 'letter' ? { width: 12240, height: 15840 } : { width: 11906, height: 16838 };
    const M = 1040;
    const run = (text, o = {}) => new X.TextRun({ text, ...o });
    const kids = Core.layout(r).map(b => {
      if (b.t === 'name') return new X.Paragraph({ heading: X.HeadingLevel.TITLE, children: [run(b.text)] });
      if (b.t === 'title') return new X.Paragraph({ children: [run(b.text, { size: 24 })] });
      if (b.t === 'contact') return new X.Paragraph({ spacing: { after: photo ? 560 : 60 }, children: [run(b.text, { size: 19 })] });
      if (b.t === 'h') return new X.Paragraph({ heading: X.HeadingLevel.HEADING_1, keepNext: true, border: { bottom: { style: X.BorderStyle.SINGLE, size: 5, color: '555555', space: 1 } }, children: [run(b.text)] });
      if (b.t === 'row') return new X.Paragraph({ heading: X.HeadingLevel.HEADING_2, keepNext: true, children: [run(b.text)] });
      if (b.t === 'li') return new X.Paragraph({ numbering: { reference: 'poin', level: 0 }, children: [run(b.text)] });
      return new X.Paragraph({ children: [run(b.text)] });
    });
    if (photo) {
      const data = Uint8Array.from(atob(photo.split(',')[1]), c => c.charCodeAt(0));
      kids[0]?.addChildElement?.(new X.ImageRun({
        type: 'jpg', data, transformation: { width: 84, height: 112 },
        floating: {
          horizontalPosition: { relative: X.HorizontalPositionRelativeFrom.MARGIN, align: X.HorizontalPositionAlign.RIGHT },
          verticalPosition: { relative: X.VerticalPositionRelativeFrom.MARGIN, align: X.VerticalPositionAlign.TOP },
          wrap: { type: X.TextWrappingType.SQUARE, side: X.TextWrappingSide.LEFT },
        },
      }));
    }
    const font = 'Arial', base = { font, color: '000000' };
    const doc = new X.Document({
      title: `${r.name} - Resume`, creator: r.name || 'Resume', description: r.title,
      styles: {
        default: {
          document: { run: { font, size: 20 }, paragraph: { spacing: { line: 264 } } },
          title: { run: { ...base, size: 40, bold: true }, paragraph: { spacing: { after: 20 } } },
          heading1: { run: { ...base, size: 23, bold: true }, paragraph: { spacing: { before: 220, after: 70 } } },
          heading2: { run: { ...base, size: 20, bold: true }, paragraph: { spacing: { before: 90, after: 0 } } },
        },
      },
      numbering: { config: [{ reference: 'poin', levels: [{ level: 0, format: X.LevelFormat.BULLET, text: '•', alignment: X.AlignmentType.LEFT, style: { paragraph: { indent: { left: 260, hanging: 260 } } } }] }] },
      sections: [{ properties: { page: { size, margin: { top: M, bottom: M, left: M, right: M } } }, children: kids }],
    });
    return { blob: await X.Packer.toBlob(doc) };
  }

  let dl;
  async function save(filename, blob) {
    dl ||= (async () => { try { return (await globalThis.claude?.use?.('downloads')) || null; } catch { return null; } })();
    const d = await dl;
    if (d) return d.save({ filename, data: blob });
    if (globalThis.claude) throw new Error('Unduhan tidak tersedia di tampilan ini. Buka halaman langsung di claude.ai, atau pakai Salin teks.');
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  globalThis.Files = { read, photo, toPdf, toDocx, save };
})();
