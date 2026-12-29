const test = require('node:test');
const assert = require('node:assert');
require('../js/core.js');
const { Core } = globalThis;

const CV = `Rani Wulandari
Warehouse Supervisor
Bandung, Indonesia | +62 812 5550 1234 | rani@example.com

SUMMARY
Warehouse supervisor with experience in logistics.

WORK EXPERIENCE
Warehouse Supervisor | Mar 2021 – Present
PT Sinar Logistik, Bandung
• Led 14 warehouse staff across two shifts
• Cut picking time from 9 to 5 minutes by redesigning the rack layout
Warehouse Admin | 2018 - 2021
CV Maju Bersama
• Responsible for stock records

EDUCATION
Bachelor of Industrial Engineering, Universitas Pasundan | 2018

SKILLS
Excel, SAP, C++`;

test('parser membaca kontak, pekerjaan, tanggal, dan poin', () => {
  const r = Core.parse(CV);
  assert.equal(r.name, 'Rani Wulandari');
  assert.equal(r.contact.email, 'rani@example.com');
  assert.equal(r.contact.phone, '+62 812 5550 1234');
  assert.equal(r.experience.length, 2);
  assert.deepEqual([r.experience[0].role, r.experience[0].company, r.experience[0].start, r.experience[0].end], ['Warehouse Supervisor', 'PT Sinar Logistik', 'Mar 2021', 'Present']);
  assert.equal(r.experience[0].bullets.length, 2);
  assert.equal(r.experience[1].company, 'CV Maju Bersama');
  assert.equal(r.education[0].end, '2018');
});

test('kerangka isian terbaca tanpa AI', () => {
  const r = Core.parse(`Nama: Budi\nPosisi target: Analis\nLokasi: Medan\nEmail dan telepon: b@example.com 0812-5550-1234\n\nPengalaman Kerja\nAnalis Data, PT Satu, Medan | Jan 2022 – Sekarang\n- Membuat laporan\n\nPendidikan\nS1 Statistika, USU | 2015 – 2019\n\nKeahlian\nExcel, SQL`);
  assert.deepEqual([r.name, r.title, r.contact.location, r.contact.email], ['Budi', 'Analis', 'Medan', 'b@example.com']);
  assert.deepEqual([r.experience[0].role, r.experience[0].company, r.experience[0].location, r.experience[0].end], ['Analis Data', 'PT Satu', 'Medan', 'Sekarang']);
  assert.deepEqual([r.education[0].school, r.education[0].start], ['USU', '2015']);
  assert.equal(r.skills[0].items, 'Excel, SQL');
});

test('angka karangan ditandai, angka pengguna tidak', () => {
  const f = 'pegang empat belas orang, tiga gudang, budget 1,2 miliar, hemat 15%, 1.200 pesanan';
  assert.deepEqual(Core.unsupportedNumbers('Managed three warehouses and IDR 1.2 billion, saving 15% on 1,200 orders', f), []);
  assert.deepEqual(Core.unsupportedNumbers('Raised output 28% with five people', f), ['28', 'five']);
});

test('perusahaan karangan ditandai', () => {
  const r = Core.normalize({ experience: [{ role: 'PM', company: 'PT Maju Digital' }, { role: 'PM', company: 'Google Indonesia' }] });
  const a = Core.audit(r, 'kerja di maju digital');
  assert.deepEqual(a.map(x => x.values[0]), ['Google Indonesia']);
});

test('kata kunci dicocokkan sebagai kata utuh', () => {
  assert.ok(Core.hasTerm('Pakai C++ dan SQL', 'C++'));
  assert.ok(!Core.hasTerm('JavaScript', 'Java'));
  assert.ok(!Core.hasTerm('C++', 'C'));
  assert.ok(Core.hasTerm('KPIs and problem-solving', 'KPI') && Core.hasTerm('problem-solving', 'Problem Solving'));
});

test('pemeriksa membedakan CV rapi dan CV bermasalah', () => {
  const good = Core.check(CV), bad = Core.check('Tentang\n' + 'saya rajin bekerja keras dan jujur sekali '.repeat(8) + '\nAgama: X\nTanggal lahir: 1 Jan 1990', { kind: 'pdf', columns: true });
  assert.ok(good.score > bad.score + 25, `${good.score} vs ${bad.score}`);
  assert.equal(bad.items.find(i => i.id === 'personal').level, 'warn');
  assert.equal(Core.check('', { kind: 'pdf' }).score, null);
});

test('jawaban model yang berantakan tetap aman', () => {
  const r = Core.normalize(Core.extractJson('```json\n{"name":"A","experience":[{"bullets":["x",null]}],"skills":["SQL"],"contact":null}\n```'));
  assert.equal(r.experience[0].bullets.length, 1);
  assert.equal(r.skills[0].items, 'SQL');
  assert.ok(Core.toText(r).startsWith('A'));
});

test('teks hasil terbaca ulang oleh parser', () => {
  const r = Core.parse(CV), again = Core.parse(Core.toText(r));
  assert.deepEqual(again.experience.map(e => [e.role, e.company, e.bullets.length]), r.experience.map(e => [e.role, e.company, e.bullets.length]));
});

test('poin yang terpotong baris tidak menjadi pekerjaan baru', () => {
  const r = Core.parse(`Work Experience\nManager\nPT A, Jakarta | Feb 2021 – Present\n• Delivered five projects on schedule, coordinating with many people across the wider\nbusiness to keep scope in line\nCoordinator\nPT B | Jul 2018 – Jan 2021\n• Built it`);
  assert.deepEqual(r.experience.map(e => [e.role, e.company, e.start, e.bullets.length]), [['Manager', 'PT A', 'Feb 2021', 1], ['Coordinator', 'PT B', 'Jul 2018', 1]]);
});
