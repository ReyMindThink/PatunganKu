# PatunganKu

Aplikasi untuk mencatat, membagi, dan memverifikasi pengeluaran bersama dalam grup (kos, KKN, open trip). Foto struk diverifikasi AI sebelum nominalnya masuk tagihan. PatunganKu bukan payment gateway: aplikasi mencatat siapa berutang kepada siapa dan mengonfirmasi pelunasan, tetapi tidak memindahkan uang.

Senior Project, DTETI FT UGM, Kelompok 12 (Senior Project Jaringan Komputer, Komputasi Awan, dan AI).

## Rumusan masalah dan solusi

**Masalah.** Patungan di grup biasanya dicatat manual. Nominal sering dipertanyakan karena tidak ada bukti, dan setelah banyak transaksi sulit menentukan siapa masih berutang kepada siapa.

**Solusi.** Penalang mengunggah foto struk dan AI memeriksanya: apakah itu struk, apakah totalnya terbaca, apakah total sama dengan nominal yang diinput, dan apakah struk yang sama pernah dipakai. Nominal yang lolos dibagi ke anggota dengan pembulatan yang adil dan dicatat di buku besar (ledger) yang tidak bisa diubah. Saldo dihitung per pasangan anggota, dan pelunasan dikonfirmasi oleh penerimanya. Struk yang gagal diverifikasi tidak ditolak mentah-mentah, tetapi diputuskan anggota lewat persetujuan.

## Status per 3 Desember 2026

| Bagian | Status | Bukti |
| --- | --- | --- |
| Backend v2 | 65 endpoint berjalan (63 domain dan 2 kesehatan) | 818 tes unit lulus tanpa kegagalan (dijalankan 3 Desember 2026); tes integrasi berjalan di SQL Server asli lewat CI |
| Verifikasi struk AI | Terintegrasi penuh. Backend memanggil layanan pembaca milik tim (YOLOv8, OCR, parser aturan) lewat HTTP, dan daftar barang hasil bacaan ikut disimpan sebagai versi ekstraksi | Berjalan di produksi di dalam VM Azure, dipanggil lewat jaringan Docker internal |
| Container | Tiga kontainer produksi (Caddy, backend, layanan AI) berjalan lewat Docker Compose | `docker compose ps` menunjukkan ketiganya `healthy` |
| Penyimpanan berkas | Azure Blob Storage sungguhan, container `receipts` bersifat privat | Unggah dan baca foto struk terbukti di produksi, bukan lagi di emulator |
| Azure | Terpasang dan berjalan tanpa bergantung mesin pengembang | <https://patunganku.eastasia.cloudapp.azure.com>, sertifikat Let's Encrypt otomatis, `GET /api/health/ready` menjawab `database: ok` |
| Frontend | React 19 dan Vite, tersambung penuh ke API, disajikan Caddy dari VM yang sama | Alur daftar, grup, struk, persetujuan, dan pelunasan diuji manual di produksi |
| Model YOLOv8 | Terintegrasi ke backend lewat layanan `ai/layanan.py` | Hasil bacaan dan daftar barang tampil di layar periksa struk |

Branch `main` sudah memuat backend v2 (PR #78). Pekerjaan berjalan ada di branch `545518`.

## Fitur yang berjalan (backend)

| Area | Endpoint (semua di bawah `/api`) |
| --- | --- |
| Kesehatan | `GET /health`, `GET /health/ready` |
| Akun | `POST /auth/register`, `POST /auth/login`, `GET` dan `PATCH /me`, `POST /me/password`, `GET /me/summary` |
| Grup | `POST /groups`, `GET /groups`, `POST /groups/join`, `GET /groups/:groupId`, `GET /groups/:groupId/members` |
| Transaksi | `POST` dan `GET /groups/:groupId/transactions`, `GET`, `PATCH`, `DELETE .../transactions/:transactionId`, `POST .../submit` |
| Struk | `POST .../transactions/:transactionId/receipt` (unggah), `POST .../receipt/verify` |
| Persetujuan | `GET .../approvals`, `GET .../approvals/:approvalId`, `POST .../approvals/:approvalId/votes` |
| Saldo | `GET /me/balances`, `GET /groups/:groupId/balances`, `GET .../balances/:userId` |
| Metode pembayaran | `GET` dan `POST /me/payment-methods`, `PATCH` dan `DELETE /me/payment-methods/:methodId`, `GET /groups/:groupId/members/:userId/payment-methods` |
| Pelunasan | `POST` dan `GET /groups/:groupId/payments`, `GET .../payments/:paymentId`, `GET .../proof`, `POST .../confirm`, `.../reject`, `.../cancel` |
| Sesi dan akun | `POST /auth/refresh`, `/auth/logout`, `/auth/password/forgot`, `/auth/password/reset`, `/auth/email/confirm`, `POST /me/email/change`, `POST /me/deletion` |
| Keanggotaan | `PATCH /groups/:groupId`, `PUT .../members/:userId/role`, `POST .../ownership/transfer`, `POST .../leave`, `POST .../members/:userId/remove`, `PUT`, `DELETE`, dan `GET .../photo` |
| Barang struk | `PUT` dan `GET .../transactions/:transactionId/receipt/items`, `GET .../receipt` |
| Komplain | `POST .../transactions/:transactionId/complaints`, `GET /groups/:groupId/complaints`, `GET .../complaints/:complaintId`, `POST .../complaints/:complaintId/decision` |
| Notifikasi | `GET /notifications`, `GET .../unread-count`, `POST .../read-all`, `POST /notifications/:notificationId/read` |
| Tugas grup | `GET /groups/:groupId/tasks` |

Kontrak lengkap (isi permintaan, respons, kode galat) ada di `docs/api-contract.md`.

## Cara kerja inti

1. Anggota membuat grup lalu teman bergabung dengan kode grup (maksimal 50 anggota).
2. Penalang membuat draft transaksi, mengunggah foto struk, lalu memverifikasinya. Hasilnya `VERIFIED`, `NEEDS_REVIEW`, atau `FAILED` beserta alasannya.
3. Saat dikirim (submit), semua transaksi menunggu konfirmasi admin, termasuk yang struknya lolos verifikasi AI. Pemilih menyetujui atau menolak, dengan kuorum yang dihitung dari jumlah pemilih. Pada grup yang tidak punya pemilih selain pengaju, transaksi langsung berlaku dan dicatat di audit sebagai `NO_VOTERS`.
4. Setiap pembagian ditulis ke ledger. Selisih pembulatan dibagi dengan metode sisa terbesar, misalnya Rp70.000 untuk 3 orang menjadi 23.334, 23.333, dan 23.333.
5. Saldo dihitung per pasangan anggota. Utang A ke B dan B ke A saling mengurangi.
6. Pengutang mengirim pelunasan (tunai, atau transfer dengan foto bukti). Penerima mengonfirmasi, dan baru saat itu saldo berkurang. Nominal pelunasan tidak boleh melebihi sisa utang.

Penalang wajib punya minimal satu metode pembayaran aktif sebelum bisa mengirim transaksi, dan calon anggota wajib punya satu sebelum bergabung ke grup. Jenis tunai sudah memenuhi syarat itu. Nomor rekening disimpan terenkripsi.

## Teknologi

| Bagian | Teknologi |
| --- | --- |
| Backend | Node.js (v22 atau lebih baru), Express 5, JavaScript ESM |
| Database | SQL Server lewat Prisma 7 (Docker untuk lokal, Azure SQL Database serverless di produksi) |
| Penyimpanan berkas | Azure Blob Storage (Azurite untuk lokal) |
| Verifikasi struk | Layanan pembaca milik tim (Python, FastAPI) lewat HTTP |
| Validasi dan keamanan | zod, bcryptjs, jsonwebtoken (HS256), multer |
| Frontend | React 19, TypeScript, Vite, pnpm |
| Kontainer | Docker dan Docker Compose |
| Reverse proxy | Caddy 2, HTTPS otomatis lewat Let's Encrypt |
| CI | GitHub Actions (SQL Server sebagai service container) |

## Arsitektur backend

```
Klien -> app.js -> rute -> layanan -> Prisma -> SQL Server
                    |        |-> lib/blob.js (Azure Blob / Azurite)
                    |        |-> lib/pembacaStrukLokal.js (layanan pembaca struk)
                    |-> middleware: requireAuth, requireMember, validate, idempoten
```

Beberapa keputusan desain yang dibuktikan tes:

- **Ledger tambah-saja.** Tabel `LedgerEntry`, `AuditLog`, dan `ReceiptExtraction` dilindungi trigger yang menolak UPDATE dan DELETE. Koreksi dilakukan dengan entri pembalik.
- **Uang berupa bilangan bulat rupiah.** Nominal ledger memakai BigInt dan pembagian memakai metode sisa terbesar, jadi total selalu persis.
- **Idempotensi.** Endpoint tulis memakai header `Idempotency-Key`. Permintaan yang diulang dengan kunci sama tidak menulis dua kali, dan kegagalan 409 membatalkan seluruh transaksi.
- **Kunci baris Group.** Pelunasan serentak untuk pasangan yang sama berjalan bergiliran, sehingga nominal tidak bisa melebihi utang.
- **Pemeriksaan konfigurasi.** Server menolak start di mode production bila CORS terbuka, koneksi tanpa enkripsi, atau kunci enkripsi nomor rekening belum diisi.

## Struktur repository

```
PatunganKu/
├── apps/
│   ├── backend/
│   │   ├── prisma/        # skema, migration (SQL Server)
│   │   ├── scripts/       # pemeriksa sintaks, penilai verifikasi struk
│   │   ├── src/
│   │   │   ├── config/    # env (divalidasi), konstanta
│   │   │   ├── lib/       # prisma, blob, klien pembaca struk, shutdown
│   │   │   ├── middlewares/
│   │   │   ├── routes/    # pabrik router murni dan penyambungnya
│   │   │   ├── services/  # logika bisnis (pabrik murni, dependensi disuntik)
│   │   │   ├── utils/     # pembagian, saldo, idempotensi, audit, enkripsi
│   │   │   └── validators/
│   │   └── tests/         # unit (tanpa database) dan integrasi (SQL Server)
│   └── frontend/          # prototype React
├── docs/                  # arsitektur, kontrak API, roadmap, panduan demo, deploy
├── infra/                 # compose pengembangan dan produksi, Caddyfile, SQL akun aplikasi
├── site/                  # halaman GitHub Pages kelompok
└── .github/               # workflow CI, template issue dan PR
```

## Menjalankan di lokal

Backend v2 ada di branch `545518`. Panduan lengkap beserta pemecahan masalah ada di `apps/backend/SETUP.md`. Ringkasnya:

```bash
git clone https://github.com/ReyMindThink/PatunganKu.git
cd PatunganKu
git checkout 545518

cd infra
cp .env.example .env            # isi kata sandi kuat di infra/.env
docker compose up -d --wait     # SQL Server dan Azurite

cd ../apps/backend
npm install
cp .env.example .env            # isi kata sandi, JWT_SECRET, dan PAYMENT_ENC_KEY
# buat database patunganku_v2 lalu: npx prisma migrate deploy (lihat SETUP.md bagian 4)
npm run dev
curl http://localhost:4000/api/health
```

Prasyarat: Git, Node.js 22 atau lebih baru, Docker Desktop. Verifikasi struk membutuhkan layanan pembaca di folder `ai/` (Python), lihat `apps/backend/SETUP.md`.

## Tes dan CI

```bash
cd apps/backend
npm run check               # pemeriksaan sintaks semua berkas
npm test                    # 818 tes unit, tanpa database
npm run test:integration    # tes integrasi di SQL Server (DB_NAME harus berakhiran _test)
```

Pada setiap push, GitHub Actions menjalankan pemeriksaan sintaks, tes unit, migrasi ke database kosong, pemeriksaan bahwa skema Prisma sama dengan migration, lalu tes integrasi di SQL Server 2022 asli. Tes integrasi tidak berjalan di CI untuk jalur layanan pembaca struk dan Azure Blob: keduanya memakai pengganti di tes.

## Panduan demo

Langkah demo end-to-end (daftar, grup, struk, saldo, pelunasan) ada di `docs/panduan-demo.md`. Demo membutuhkan satu foto struk milik sendiri dan layanan pembaca struk yang berjalan.

## Dokumentasi

| Berkas | Isi |
| --- | --- |
| `docs/architecture.md` | Keputusan produk, ERD, aturan persetujuan, hak akses, koreksi desain |
| `docs/api-contract.md` | Kontrak API |
| `docs/roadmap.md` | Rencana tahap dan acceptance (status per issue ada di GitHub) |
| `docs/deploy-azure.md` | Panduan jaringan dan deploy Azure (sudah dijalankan sampai produksi) |
| `docs/frontend-brief.md` | Catatan untuk frontend |
| `docs/panduan-demo.md` | Panduan demo |
| `docs/security-audit.md` | Mini-audit keamanan: dependensi, kontrol yang ada, header HTTP, keterbatasan |
| `apps/backend/SETUP.md` | Setup backend dan pemecahan masalah |

Koleksi Postman di `docs/postman/` masih untuk backend v1 dan belum diperbarui.

## Keamanan

- Rahasia tidak ada di repository: `.env` diabaikan Git, compose menolak start tanpa kata sandi dari `infra/.env`, dan kata sandi lama yang pernah bocor sudah tidak berlaku.
- Kata sandi pengguna di-hash dengan bcrypt (batas 72 byte dihitung dalam byte UTF-8), token akses JWT HS256 berlaku 15 menit, refresh token berotasi setiap dipakai (token lama yang dipakai ulang mencabut seluruh keluarga token sesi itu), dan percobaan masuk dibatasi lajunya.
- Nomor rekening dienkripsi AES-256-GCM dan terikat ke pemiliknya. Bukti pelunasan disimpan di container privat dan hanya dibaca lewat backend oleh pihak terkait.
- Akun aplikasi non-sa untuk database (`infra/sql/akun-app-azure.sql`) sudah dipakai di produksi: aplikasi berjalan sebagai `pk_app` dengan hak baca dan tulis data saja, sedangkan migrasi skema memakai akun admin yang terpisah.
- Di produksi, Caddy mengirim HSTS, `X-Content-Type-Options`, `X-Frame-Options`, dan `Referrer-Policy` untuk halaman web; respons API membawa CSP `default-src 'none'; frame-ancestors 'none'` dari backend. Port backend (4000) dan layanan AI (8000) tidak dipublikasikan ke internet, dan SSH dibatasi ke satu alamat IP lewat NSG Azure.

Batas yang diketahui: pembatas laju hanya di memori satu instance, `SMTP_URL` masih kosong sehingga email belum terkirim, CSP belum dipasang untuk halaman web (hanya untuk respons API), `npm audit` belum ditriase, dan riwayat Git publik masih memuat nilai kata sandi lama yang sudah dinonaktifkan.

## Yang sengaja tidak ada

Dana kelompok, chat, real-time (Socket.IO), dan undangan lewat tautan. Pengiriman email sudah ada kodenya tetapi belum diaktifkan karena `SMTP_URL` masih kosong. Semuanya direncanakan di tahap berikutnya pada `docs/roadmap.md` dan dipotong dari jalur minimum Senior Project.

Sudah berjalan dan tidak lagi masuk daftar ini: pembagian kustom per anggota, notifikasi dalam aplikasi, peran admin dan serah terima kepemilikan grup, komplain transaksi, daftar barang per struk, serta refresh token berotasi.

## Anggota

| Nama | NIM | Peran |
| --- | --- | --- |
| Bintang Khalifa Hadianto (Ketua) | 24/534951/TK/59312 | AI Engineer, Software Engineer |
| Aqidatul Izzah | 24/533730/TK/59137 | UI/UX, Software Engineer |
| Rasyid Rayhan Novandy | 24/545518/TK/60688 | Cloud Engineer, Software Engineer |
