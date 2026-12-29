# Lamar: resume ramah ATS

Aplikasi web statis (tanpa build) berbahasa Indonesia. Pengguna menulis riwayat kerja apa adanya, Claude menyusunnya menjadi resume satu kolom, lalu hasilnya diedit langsung dan diunduh sebagai PDF atau Word.

| Tab | Fungsi | Perlu AI |
| --- | --- | --- |
| Buat resume | Cerita bebas atau CV lama menjadi resume Inggris/Indonesia, pertanyaan untuk angka yang belum ada, edit di tempat | Ya, dengan cadangan tanpa AI |
| Cek ATS | Unggah PDF/DOCX/TXT, periksa format, lihat teks yang diterima mesin | Tidak |
| Cocokkan lowongan | Kata kunci yang ada dan belum ada, lalu menyesuaikan resume | Ya, dengan daftar kata kunci bawaan sebagai cadangan |

## Struktur

- `js/core.js`: logika murni (parser, penjaga fakta, pemeriksa, pencocokan). Diuji di `tests/`.
- `js/ai.js`: semua prompt dan satu-satunya sambungan ke Claude.
- `js/files.js`: baca PDF/DOCX, tulis PDF/DOCX. Pustaka dari jsDelivr dengan versi terkunci.
- `js/app.js`: antarmuka dan penyimpanan di `localStorage`.

## Kebenaran isi

Prompt melarang mengarang. Selain itu `Core.audit` membandingkan setiap angka, tanggal, dan nama perusahaan di hasil dengan tulisan pengguna, lalu menandai yang tidak ada sumbernya. Klaim tanpa angka tidak bisa diperiksa otomatis, jadi pengguna tetap harus membaca hasilnya.

## Menjalankan

```
npx serve resume-ats
node --test resume-ats/tests/core.test.js
```

Sebagai artifact di claude.ai, AI memakai akun Claude pengunjung (kapabilitas `sample` dan `downloads`), tanpa API key. Di hosting sendiri, `connect()` di `js/ai.js` harus diarahkan ke server Anda yang menyimpan API key Anthropic. Jangan menaruh key di berkas browser, dan pasang batas pemakaian. Tanpa itu, fitur non-AI tetap berjalan.
