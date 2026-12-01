# Mini-audit keamanan backend

Dokumen ini adalah satu halaman keluaran tugas "Security Audit" (Gantt pertemuan 10 dan 11). Tanggal pemeriksaan: 27 November 2026. Objek: backend v2 pada branch `545518`, sesudah commit `0492d6e` ditambah perubahan header pengaman di dokumen ini.

**Batas dokumen ini.** Ini bukan audit penuh dan bukan uji penetrasi. Isinya pemeriksaan dependensi, tinjauan kode terarah, daftar kontrol yang ada beserta buktinya, dan keterbatasan yang diakui. Setiap klaim memuat sumbernya, dan yang belum diperiksa ditulis sebagai belum diketahui.

## 1. Dependensi (`npm audit`)

Metode: `npm audit --omit=dev` dan `npm audit` dijalankan terhadap `apps/backend/package.json`. Lockfile dihasilkan ulang di lingkungan terpisah, sehingga hasil di mesin pengembang bisa berbeda sedikit. Ulangi dengan perintah di bagian 4.

| Paket | Tingkat | Jalur | Advisori | Keputusan |
| --- | --- | --- | --- | --- |
| `effect` (versi 3.22.0 ke bawah) | tinggi (produksi) | `prisma` lalu `@prisma/config` lalu `effect` | GHSA-7589-6fvf-x4pw: ReDoS pada regex `Schema.TemplateLiteral` | Diterima sementara, lihat di bawah |
| `@prisma/config`, `prisma` | tinggi (produksi) | bagian dari rantai yang sama | mewarisi temuan `effect` | Sama |
| `minimatch` (7.0.0 sampai sebelum 11.0.1) | sedang (pengembangan) | `nodemon` lalu `minimatch` | GHSA-g3hv-75wg-m249: DoS lewat penggandaan pola glob | Diterima, paket pengembangan saja |

Alasan menerima temuan `effect` sementara: kode aplikasi tidak pernah mengimpor `effect` (dicari di `src/`), paket itu hanya ada di rantai CLI Prisma (`migrate deploy` dan `generate`) yang dijalankan pengembang atau saat deploy, bukan oleh server saat melayani permintaan, dan masukan yang diproses CLI adalah skema kita sendiri. Paparan praktisnya rendah, tetapi ini penilaian dan bukan pembuktian. Saran perbaikan otomatis `npm audit` adalah menurunkan Prisma ke versi 6, dan itu ditolak karena proyek mengunci Prisma 7.

Tindak lanjut: memantau rilis `@prisma/config` yang memakai `effect` di atas 3.22.0. Opsi `overrides` di `package.json` dinilai sebelum deploy karena mengubah lockfile dan perlu uji `migrate deploy` ulang. `nodemon` tidak dimuat oleh `node src/index.js`.

## 2. Kontrol yang ada dan buktinya

| Area | Kontrol | Bukti |
| --- | --- | --- |
| Rahasia | `.env` diabaikan Git, compose menolak start tanpa kata sandi dari `infra/.env`, kunci Gemini dikirim lewat header `x-goog-api-key` (bukan di URL) | Pemindaian baris tambahan pada setiap commit (kata sandi SA, kunci Gemini, JWT, dan pola awalan kunci Google bernilai 0), pembacaan `src/lib/pemverifGemini.js` |
| Autentikasi | Kata sandi di-hash bcrypt (batas 72 byte dihitung dalam byte), JWT HS256 dipaku eksplisit, masa berlaku 1 jam, batas laju masuk dan daftar | Tes unit dan integrasi akun, latihan demo (token kedaluwarsa terbukti ditolak) |
| Otorisasi | Setiap rute berparameter grup lewat `requireMember` atau `requireActiveMember`; non-anggota 403; pelunasan dan bukti hanya untuk pihak terkait (pihak ketiga 404) | Tes perilaku per router, tes integrasi akses, latihan demo |
| Validasi masukan | Skema zod ketat (kunci asing ditolak), unggahan dicek tipe dari byte dan maksimal 5 MB | Tes validator dan tes unggahan |
| Injeksi SQL | Seluruh akses data lewat Prisma (berparameter). Satu-satunya SQL mentah di `src/` adalah `SELECT 1` konstan tanpa interpolasi untuk `/api/health/ready` | Pencarian `$queryRaw`, `$executeRaw`, dan varian Unsafe di `src/` |
| Eksekusi kode | Tidak ada `eval`, `new Function`, `vm`, atau `child_process` di `src/` | Pencarian di `src/` |
| Integritas data | Ledger dan audit tambah-saja (trigger menolak UPDATE dan DELETE), idempotensi, kunci baris Group untuk pelunasan serentak | Tes skema dan 134 tes integrasi di SQL Server asli |
| Data sensitif | Nomor rekening dienkripsi AES-256-GCM dan terikat ke pemilik, tidak masuk audit maupun respons pihak lain; bukti pelunasan di container privat dan dibaca lewat backend | Tes enkripsi, tes integrasi metode dan bukti pelunasan |
| Konfigurasi | Mode production menolak CORS terbuka, koneksi tanpa enkripsi, kepercayaan sertifikat server tanpa verifikasi, dan kunci enkripsi kosong | Tes `envSchema` |
| Penanganan galat | Galat tak dikenal dijawab 500 generik (detail hanya ke log server), kegagalan Gemini menjadi 502 generik | Tes `errorHandler` dan pemverifikasi Gemini |
| Header HTTP | Lihat bagian 3 | Tes `headerAman` dan pemeriksaan `curl -I` |
| Akun database | Akun aplikasi non-sa (`infra/sql/akun-app-azure.sql`) menjalankan 94 tes integrasi (jumlah saat diuji) tanpa hak DDL | Percobaan lokal pada 19 November 2026 |

## 3. Header HTTP

Middleware `src/middlewares/headerAman.js` dipasang paling awal di `app.js` sehingga ikut pada respons galat dan 404.

| Header | Nilai | Tujuan |
| --- | --- | --- |
| `X-Powered-By` | dicabut | Tidak mengumumkan teknologi yang dipakai |
| `X-Content-Type-Options` | `nosniff` | Mencegah penebakan tipe isi |
| `X-Frame-Options` | `DENY` | Mencegah dibingkai halaman lain |
| `Referrer-Policy` | `no-referrer` | Tidak membocorkan alamat asal |
| `Content-Security-Policy` | `default-src 'none'; frame-ancestors 'none'` | API tidak menyajikan halaman, jadi semua sumber ditolak |
| `Cache-Control` | `no-store` (bawaan) | Jawaban memuat data pribadi. Bukti pelunasan menimpanya dengan `private, no-store` |

Sengaja tidak dipasang di aplikasi: **HSTS**, karena header itu hanya benar bila disajikan lewat HTTPS dan pemasangnya adalah reverse proxy (`infra/Caddyfile`, belum pernah dijalankan, jadi tidak ada klaim); **Cross-Origin-Resource-Policy**, karena berisiko mengganggu frontend lintas origin.

## 4. Mengulang pemeriksaan

```bash
cd apps/backend
npm audit --omit=dev
npm audit
curl -sI http://localhost:4000/api/health
```

## 5. Keterbatasan yang diakui

- Tidak ada refresh token dan pencabutan: token berlaku 1 jam, dan mengganti kata sandi tidak mencabut token lama.
- Pembatas laju hanya di memori satu instance, tidak berlaku lintas instance dan hilang saat server dimulai ulang.
- Belum ada deploy: TLS, HSTS, Caddy, dan koneksi ke Azure SQL atau Azure Blob sungguhan tidak pernah dijalankan. Penyimpanan berkas baru terbukti terhadap Azurite lokal.
- Mode lokal memakai `DB_ENCRYPT=false` dan akun `sa`. Akun non-sa dan enkripsi koneksi hanya terbukti pada percobaan lokal.
- Riwayat Git publik masih memuat nilai kata sandi lama yang sudah tidak berlaku (riwayat tidak ditulis ulang), dan kata sandi CI literal di workflow sengaja publik karena hanya dipakai di CI.
- Blob struk dan bukti yang tertinggal serta kunci idempotensi kedaluwarsa belum dibersihkan (Tahap 4).
- Foto struk yang diverifikasi dikirim ke Google Gemini API, jadi data pada foto keluar dari sistem kita. Kebijakan penyimpanan di sisi Google tidak kita kendalikan.
- Tidak ada pemindaian dependensi otomatis di CI, tidak ada SAST, dan tidak ada uji penetrasi. Tes keamanan yang ada adalah tes perilaku.
- Belum diperiksa: ketahanan terhadap permintaan beruntun yang sangat besar (DoS) di luar pembatas laju yang ada, serta keamanan frontend.
