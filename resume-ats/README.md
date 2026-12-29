# Lamar: resume ramah ATS

Aplikasi web statis (tanpa build) berbahasa Indonesia. Pengguna menulis riwayat kerja apa adanya, Claude menyusunnya menjadi resume satu kolom, lalu hasilnya diedit langsung dan diunduh sebagai PDF atau Word.

| Tab | Fungsi | Perlu AI |
| --- | --- | --- |
| Buat resume | Cerita bebas atau CV lama menjadi resume Inggris/Indonesia, pertanyaan untuk angka yang belum ada, edit di tempat | Ya, dengan cadangan tanpa AI |
| Cek ATS | Unggah PDF/DOCX/TXT, periksa format, lihat teks yang diterima mesin | Tidak |
| Cocokkan lowongan | Kata kunci yang ada dan belum ada, lalu menyesuaikan resume | Ya, dengan daftar kata kunci bawaan sebagai cadangan |

## Struktur

- `js/core.js`: logika murni (parser, penjaga fakta, pemeriksa, pencocokan). Diuji di `tests/`.
- `js/ai.js`: semua prompt dan sambungan ke Claude, dipakai browser dan server.
- `js/files.js`: baca PDF/DOCX, tulis PDF/DOCX. Pustaka dari jsDelivr dengan versi terkunci.
- `server/`, `deploy/`: untuk hosting sendiri.
- `js/app.js`: antarmuka dan penyimpanan di `localStorage`.

## Kebenaran isi

Prompt melarang mengarang. Selain itu `Core.audit` membandingkan setiap angka, tanggal, dan nama perusahaan di hasil dengan tulisan pengguna, lalu menandai yang tidak ada sumbernya. Klaim tanpa angka tidak bisa diperiksa otomatis, jadi pengguna tetap harus membaca hasilnya.

## Menjalankan

```
npx serve resume-ats
node --test resume-ats/tests/core.test.js
```

Sebagai artifact di claude.ai, AI memakai akun Claude pengunjung (kapabilitas `sample` dan `downloads`), tanpa API key.

## Memasang di server sendiri

`server/server.js` menyajikan halaman dan meneruskan empat tugas AI ke Claude. Prompt disusun di server, jadi alamat ini tidak bisa dipakai sebagai proxy Claude bebas. `deploy/docker-compose.yml` siap untuk VPS dengan Traefik.

| Environment | Isi |
| --- | --- |
| `REV` | SHA commit repo ini yang dipasang |
| `APP_HOST` | Nama domain |
| `ANTHROPIC_API_KEY` | Rahasia. Tanpa ini fitur AI mati, fitur lain tetap jalan |
| `ACCESS_CODE` | Rahasia, minimal 8 karakter. Diminta sebelum memakai AI |
| `OPEN_ACCESS` | `true` agar siapa pun boleh memakai AI tanpa kode |
| `DAILY_LIMIT` | Batas permintaan AI per hari untuk seluruh situs, bawaan 100 |

Batas dihitung di memori dan mulai dari nol saat server dimulai ulang, jadi pasang juga batas belanja di Console Anthropic. Isi CV tidak disimpan atau dicatat oleh server ini. Model bawaan, Claude Opus 5.6, mensyaratkan retensi data 30 hari di Anthropic.
