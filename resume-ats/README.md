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
node --test resume-ats/tests/*.test.js   # tes server perlu `npm ci` di server/
```

Sebagai artifact di claude.ai, AI memakai akun Claude pengunjung (kapabilitas `sample` dan `downloads`), tanpa API key.

## Memasang di server sendiri

`server/server.js` menyajikan halaman dan meneruskan empat tugas AI ke Claude. Prompt disusun di server, jadi alamat ini tidak bisa dipakai sebagai proxy Claude bebas. `deploy/docker-compose.yml` siap untuk VPS dengan Traefik.

| Environment | Isi |
| --- | --- |
| `REV` | SHA commit repo ini yang dipasang |
| `APP_HOST` | Nama domain |
| `ANTHROPIC_API_KEY` | Rahasia. Tanpa ini fitur AI mati, fitur lain tetap jalan |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Rahasia. Klien OAuth jenis Web application |
| `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` | Rahasia. Services ID, Team ID, Key ID, isi berkas .p8 (baris baru boleh ditulis `\n`) |
| `ADMIN_EMAILS` | Email pengelola, dipisah koma. Membuka `/admin.html` setelah masuk |
| `CONTACT_URL` | Tautan `https://` atau `mailto:` untuk meminta naik level |
| `MONTHLY_BUDGET_USD` | Batas perkiraan biaya Claude seluruh situs per bulan (UTC), bawaan 5 |
| `CLAUDE_MODEL` | Bawaan `claude-opus-5-6` |

Alamat callback yang didaftarkan: `https://DOMAIN/auth/google/callback` dan `https://DOMAIN/auth/apple/callback`. AI menyala hanya jika ada API key dan minimal satu cara masuk.

### Level dan kredit

Semua angka ada di `server/plans.json`: `costs` (kredit per tugas), `signup` (level akun baru), dan `plans`. `period` bernilai `once` (tanpa akhir), `pass` (berlaku `days` hari), atau `month` (terisi ulang tiap 30 hari). Belum ada pembayaran otomatis; pengelola memberi level dan kredit di `/admin.html`. Kredit kembali jika permintaan gagal.

### Data

Akun, sesi, saldo, dan catatan biaya disimpan di SQLite pada `DATA_DIR`. Isi CV tidak disimpan atau dicatat oleh server ini. Batas biaya memakai perkiraan, jadi pasang juga batas belanja di Console Anthropic. Model bawaan, Claude Opus 5.6, mensyaratkan retensi data 30 hari di Anthropic.
