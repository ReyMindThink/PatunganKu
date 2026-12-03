# Panduan integrasi frontend PatunganKu

Untuk Aqidatul. Disusun per layar yang disepakati kelompok, dan isinya diturunkan langsung dari kode backend di branch `main` (2 Desember 2026), bukan dari rancangan. Semua yang tertulis di sini sudah berjalan dan sudah diuji: 823 tes unit dan 147 tes integrasi terhadap SQL Server sungguhan.

Satu catatan sebelum mulai: `docs/api-contract.md` dan `docs/frontend-brief.md` adalah dokumen rancangan lama yang ditulis sebelum backend dibangun. Isinya berbeda dari backend yang berjalan sekarang. Pakai dokumen ini sebagai acuan.

## 1. Aturan dasar

Delapan hal ini berlaku di seluruh aplikasi dan menentukan bentuk modul API-nya.

**1.1 Alamat dan bungkus respons.** Semua rute berawalan `/api`, basis pengembangan `http://localhost:4000`. Setiap respons sukses dibungkus:

```json
{ "data": { ... } }
```

Daftar yang bisa panjang memakai kursor dan membawa `page`:

```json
{ "data": [ ... ], "page": { "nextCursor": "...", "hasMore": true } }
```

`nextCursor` bernilai `null` bila sudah habis. Isinya jangan ditafsirkan, cukup dikirim balik apa adanya di query `cursor`.

**1.2 Error.** Berformat `application/problem+json`. Logika klien memakai `code`, teks untuk pengguna memakai `detail`. Validasi gagal (`code` bernilai `validation-failed`) membawa `errors` berisi `{ field, message }` sehingga bisa ditempel ke kolom yang salah.

**1.3 Autentikasi.** Semua endpoint selain `/api/auth/*` menuntut header `Authorization: Bearer <accessToken>`.

**1.4 Id berupa angka.** Semua id bertipe bilangan bulat, jadi `id: number` yang sudah dipakai di `src/types/index.ts` sudah benar. Walaupun angkanya berurutan, jangan menurunkan makna darinya: jangan mengurutkan dengan id, jangan menebak id berikutnya, dan jangan menampilkannya ke pengguna.

**1.5 Uang berupa bilangan bulat rupiah.** Tidak ada pecahan. Pemisah ribuan diformat di klien. Angka saldo selalu diambil dari server, jangan dihitung sendiri.

**1.6 Gambar perlu header, jadi tidak bisa lewat `src`.** Foto struk, bukti pelunasan, dan foto grup dikirim sebagai byte gambar dan menuntut `Authorization`. Atribut `src` pada `<img>` tidak mengirim header, jadi:

```ts
const r = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
const blobUrl = URL.createObjectURL(await r.blob());
// pakai blobUrl, lalu URL.revokeObjectURL(blobUrl) saat komponen dilepas
```

**1.7 Idempotency-Key.** Kirim UUID v4 di header `Idempotency-Key` pada setiap endpoint tulis selain endpoint auth. Satu niat aksi memakai satu kunci: percobaan ulang karena jaringan putus atau dobel tap memakai kunci yang sama, sehingga transaksi tidak tercatat dua kali. Niat baru memakai kunci baru.

**1.8 Pembaruan layar.** Ambil ulang data lewat REST saat layar dibuka dan setelah setiap aksi tulis. Untuk grup sebesar yang kita tangani, itu sudah cukup.

## 2. Masuk dan sesi

`POST /api/auth/login` mengembalikan:

```json
{ "data": {
  "user": { "id": 1, "name": "Rasyid", "email": "rasyid@example.com" },
  "accessToken": "...",
  "refreshToken": null,
  "refreshMode": "NONE",
  "expiresIn": 3600
} }
```

Baca `refreshMode` dan ikuti nilainya: `NONE` berarti tidak ada pembaruan token, jadi saat token kedaluwarsa pengguna diminta masuk lagi; `BODY` berarti simpan `refreshToken` dan kirimkan di body saat memanggil `POST /api/auth/refresh`.

## 3. Peta layar ke endpoint

Awalan `/api/groups/:groupId` disingkat **G**, dan `G/transactions/:transactionId` disingkat **T**.

### 3.1 Daftar akun dan masuk

| Aksi | Endpoint |
|---|---|
| Daftar | `POST /api/auth/register` |
| Masuk | `POST /api/auth/login` |
| Keluar | `POST /api/auth/logout` |
| Lupa kata sandi | `POST /api/auth/password/forgot` |
| Reset kata sandi | `POST /api/auth/password/reset` |

Alur lupa kata sandi butuh pengiriman email yang belum dipasang, jadi untuk sekarang endpoint-nya menjawab 503. Layarnya boleh dibuat, tapi jangan dijadikan jalur utama saat demo.

### 3.2 Profil

Halaman profil yang disepakati memuat metode pembayaran, riwayat struk, rincian utang, dan status pembayaran masuk. Semuanya dari endpoint berikut.

| Bagian layar | Endpoint |
|---|---|
| Data diri | `GET /api/me`, `PATCH /api/me` |
| Ganti kata sandi | `POST /api/me/password` |
| Ganti email | `POST /api/me/email/change`, lalu `POST /api/auth/email/confirm` |
| Ringkasan untuk beranda | `GET /api/me/summary` |
| Saldo di semua grup | `GET /api/me/balances` |
| Metode pembayaran | lihat 3.3 |
| Riwayat struk | lihat 3.10 |
| Hapus akun | `POST /api/me/deletion` |

### 3.3 Metode pembayaran

| Aksi | Endpoint | Catatan |
|---|---|---|
| Daftar metode saya | `GET /api/me/payment-methods` | |
| Tambah metode | `POST /api/me/payment-methods` | `kind` bernilai `BANK`, `EWALLET`, atau `CASH` |
| Ubah metode | `PATCH /api/me/payment-methods/:methodId` | |
| Nonaktifkan metode | `DELETE /api/me/payment-methods/:methodId` | bisa ditolak 409, lihat 5.2 |
| Rekening anggota lain | `GET G/members/:userId/payment-methods` | dipakai layar pelunasan untuk menampilkan nomor tujuan |

Nomor rekening disimpan terenkripsi di server dan dikembalikan dalam bentuk tersamar.

### 3.4 Beranda

| Aksi | Endpoint |
|---|---|
| Daftar grup saya | `GET /api/groups` |
| Ringkasan lintas grup | `GET /api/me/summary` |
| Jumlah notifikasi belum dibaca | `GET /api/notifications/unread-count` |

### 3.5 Buat grup dan gabung grup

| Aksi | Endpoint | Catatan |
|---|---|---|
| Buat grup | `POST /api/groups` | respons memuat `code` yang dibagikan ke calon anggota |
| Gabung grup | `POST /api/groups/join` | body berisi `code`; **periksa metode pembayaran dulu**, lihat 5.2 |

### 3.6 Detail grup

Halaman ini berbentuk umpan notifikasi dengan empat tab: anggota, transaksi, saldo, dan tugas.

| Tab atau aksi | Endpoint | Catatan |
|---|---|---|
| Umpan notifikasi | `GET /api/notifications` | lihat 3.14 untuk daftar jenisnya |
| Anggota | `GET G/members` | peran bernilai `OWNER`, `ADMIN`, atau `MEMBER` |
| Transaksi | `GET G/transactions` | query `month`, `status`, `limit`, `cursor` |
| Saldo | `GET G/balances` | sebagian angka disamarkan, lihat 5.1 |
| Tugas | `GET G/tasks` | bentuknya di bawah |
| Pengaturan grup | `PATCH G` | |
| Foto grup | `PUT G/photo`, `GET G/photo`, `DELETE G/photo` | gambar, lihat 1.6 |
| Ubah peran anggota | `PUT G/members/:userId/role` | hanya admin |
| Keluarkan anggota | `POST G/members/:userId/remove` | hanya admin, hanya anggota biasa, dan hanya bila saldo anggota itu 0. Bila tidak, 409 `leave-blocked` dengan `blockers` |
| Keluar dari grup | `POST G/leave` | hanya bila saldo 0 dan bukan pemilik. Bila tidak, 409 `leave-blocked` dengan `blockers` (`OWNER` atau `BALANCE`) |
| Alihkan kepemilikan | `POST G/ownership/transfer` | hanya pemilik |

Tab tugas dipakai untuk badge dan penyaring "apa yang perlu saya kerjakan". `GET G/tasks` mengembalikan:

```json
{ "data": {
  "myRole": "ADMIN",
  "isAdmin": true,
  "approvalsToVote": 2,
  "transactionsAwaitingAdmin": 1,
  "complaintsOpen": 0,
  "incomingPayments": { "pending": 1, "total": 20000 },
  "myBalance": 15000
} }
```

### 3.7 Unggah struk dan verifikasi

| Aksi | Endpoint | Catatan |
|---|---|---|
| Buat transaksi | `POST G/transactions` | hasilnya `DRAFT`, hanya pembuatnya yang melihat |
| Unggah foto struk | `POST T/receipt` | multipart, field bernama `receipt`, maksimal 5 MB |
| Verifikasi | `POST T/receipt/verify` | memanggil modul AI |
| Baca hasilnya | `GET T` | hasil ada di field `receipt` |

Layar hasil verifikasi punya **dua jalur**, sesuai kesepakatan:

1. **AI berhasil membaca.** Tampilkan total dan nama toko yang terbaca, lalu minta pengguna memastikan.
2. **AI gagal membaca.** Tampilkan alasannya dari field `receipt` dalam bahasa Indonesia (bukan struk, keyakinan rendah, total tak terbaca, dugaan struk ganda), lalu **tetap beri tombol lanjut** supaya pengguna bisa mengisi sendiri. Jangan membuat pengguna berhenti di layar ini.

Field `receipt` selalu berisi bacaan AI yang asli, walaupun pembayar sudah menyuntingnya, sehingga admin tetap bisa membandingkan saat menyetujui.

### 3.8 Daftar nota dan suntingannya

| Aksi | Endpoint | Catatan |
|---|---|---|
| Lihat daftar barang | `GET T/receipt/items` | |
| Simpan daftar barang | `PUT T/receipt/items` | hanya selama transaksi `DRAFT` |

`GET T/receipt/items` mengembalikan `{ source, version, savedAt, items, itemsTotal, amount, difference }`. `source` bernilai `PAYER` bila pembayar sudah menyunting, atau `AI` bila masih bacaan asli.

Empat hal yang menentukan layar ini:

- **Tombol hapus** bekerja dengan mengirim ulang seluruh daftar tanpa baris itu lewat `PUT`. Tidak ada endpoint hapus per baris.
- **`difference`** adalah selisih antara nominal transaksi dan jumlah seluruh baris, yaitu `amount - itemsTotal`.
- Selisih itu **tidak menghalangi pengiriman transaksi**, dan pada struk sungguhan nilainya memang jarang nol. Dari empat struk asli yang kami uji, **keempatnya** punya baris di luar daftar barang: pajak PB1, diskon menu, dan pembulatan. Jadi tampilkan selisihnya sebagai keterangan, misalnya "pajak, diskon, dan pembulatan", bukan sebagai kesalahan yang harus diperbaiki pengguna lebih dulu.
- Nominal yang dipakai membagi tagihan selalu `amount`, bukan jumlah baris. Daftar barang sifatnya keterangan, bukan dasar perhitungan.

Satu batasan yang perlu diketahui saat merancang layarnya: subtotal sebuah baris tidak boleh negatif, jadi diskon tidak bisa dimasukkan sebagai baris tersendiri.

### 3.9 Pembagian dan kirim

| Aksi | Endpoint | Catatan |
|---|---|---|
| Ubah draf | `PATCH T` | mengubah nominal tidak membatalkan verifikasi struk (selisih hanya peringatan) |
| Hapus draf | `DELETE T` | |
| Kirim | `POST T/submit` | hasilnya `ACTIVE` atau `PENDING_APPROVAL` |

Mode pembagian yang dipakai ada dua: `EQUAL_ALL` membagi rata ke semua anggota, dan `CUSTOM` membawa daftar `participants` berisi bagian rupiah tiap orang. Jumlah seluruh bagian harus sama persis dengan nominal transaksi.

Status transaksi yang mungkin muncul, semuanya huruf besar: `DRAFT`, `PENDING_APPROVAL`, `ACTIVE`, `REJECTED`, `EXPIRED`, `WITHDRAWN`, `TAKEN_DOWN`.

### 3.10 Riwayat struk

| Aksi | Endpoint | Catatan |
|---|---|---|
| Daftar transaksi per bulan | `GET G/transactions?month=2026-12` | |
| Detail satu transaksi | `GET T` | memuat `receipt` dan daftar peserta |
| **Foto struknya** | `GET T/receipt` | byte gambar, lihat 1.6 |

Foto struk tetap tersimpan setelah transaksi selesai, jadi layar riwayat bisa menampilkannya kapan saja.

### 3.11 Persetujuan

| Aksi | Endpoint | Catatan |
|---|---|---|
| Daftar persetujuan | `GET G/approvals?status=OPEN` | |
| Detail | `GET G/approvals/:approvalId` | |
| Beri suara | `POST G/approvals/:approvalId/votes` | body `vote` bernilai `APPROVE` atau `REJECT` |

Tombol setuju dan tolak ditampilkan berdasarkan flag `canVote` dan `myVote` dari server, bukan diturunkan sendiri dari peran pengguna.

### 3.12 Saldo dan utang

| Aksi | Endpoint |
|---|---|
| Saldo semua anggota | `GET G/balances` |
| Rincian satu anggota | `GET G/balances/:userId` |
| Utang dan piutang saya | `GET G/debts` |

Bentuk dan aturan tampilannya ada di 5.1. Bagian ini yang paling berbeda dari data karangan, jadi baca dulu sebelum membuat layarnya.

### 3.13 Pelunasan

| Aksi | Endpoint | Catatan |
|---|---|---|
| Ajukan pelunasan | `POST G/payments` | multipart bila menyertakan bukti transfer |
| Daftar pelunasan | `GET G/payments` | |
| Detail | `GET G/payments/:paymentId` | |
| Lihat bukti | `GET G/payments/:paymentId/proof` | gambar, lihat 1.6 |
| Konfirmasi uang sudah masuk | `POST G/payments/:paymentId/confirm` | yang menekan adalah penerima |
| Tolak | `POST G/payments/:paymentId/reject` | |
| Batalkan pengajuan | `POST G/payments/:paymentId/cancel` | yang menekan adalah pembayar |

Status pelunasan: `PENDING`, `CONFIRMED`, `REJECTED`, `CANCELLED`.

Bagian "user telah membayar ke anda" di profil diisi dari `GET G/payments` yang berstatus `PENDING` dengan penerima pengguna itu sendiri, dan angka ringkasnya ada di `incomingPayments` pada `GET G/tasks`.

### 3.14 Komplain

| Aksi | Endpoint | Catatan |
|---|---|---|
| Ajukan komplain atas transaksi | `POST T/complaints` | body `message`, 5 sampai 500 karakter |
| Daftar komplain | `GET G/complaints?status=OPEN` | |
| Detail | `GET G/complaints/:complaintId` | |
| Putusan admin | `POST G/complaints/:complaintId/decision` | hanya admin |

Status komplain: `OPEN`, `ACCEPTED`, `REJECTED`.

Bila admin menerima komplain, backend membatalkan transaksinya: statusnya menjadi `TAKEN_DOWN` dan seluruh tanggungan anggota dibalik otomatis. Jadi layar putusan admin cukup dua tombol, terima dan tolak, ditambah kolom alasan yang wajib diisi saat menerima. Transaksi penggantinya dibuat baru seperti biasa.

Satu hal yang masih perlu diputuskan kelompok: apakah admin boleh menyunting langsung transaksi yang sudah berjalan, bukan membatalkannya. Sekarang backend hanya mendukung pembatalan, jadi jangan dulu membuat layar sunting untuk admin sampai ada keputusan.

### 3.15 Notifikasi

| Aksi | Endpoint |
|---|---|
| Daftar | `GET /api/notifications?limit=20` |
| Jumlah belum dibaca | `GET /api/notifications/unread-count` |
| Tandai satu dibaca | `POST /api/notifications/:notificationId/read` |
| Tandai semua dibaca | `POST /api/notifications/read-all` |

Dua belas jenis notifikasi yang dikirim backend, dan ini yang mengisi umpan di halaman detail grup:

`APPROVAL_REQUEST`, `APPROVAL_DECIDED`, `TRANSACTION_ACTIVE`, `TRANSACTION_TAKEN_DOWN`, `PAYMENT_REQUEST`, `PAYMENT_DECIDED`, `COMPLAINT_FILED`, `COMPLAINT_DECIDED`, `MEMBER_JOINED`, `MEMBER_LEFT`, `MEMBERSHIP_CHANGED`, `GROUP_UPDATED`.

Abaikan jenis yang belum dikenali klien, jangan sampai menimbulkan error, supaya penambahan jenis baru di backend tidak merusak aplikasi yang sudah jalan.

## 4. Bentuk body endpoint tulis

Semua dibaca langsung dari validator di `src/validators/`, jadi sudah pasti.

**Gabung grup** — `POST /api/groups/join`

```json
{ "code": "ABC123" }
```

**Tambah metode pembayaran** — `POST /api/me/payment-methods`

```json
{ "kind": "BANK", "provider": "BCA", "accountNo": "1234567890", "accountName": "Nama Pemilik" }
```

Untuk `CASH`, kirim **hanya** `{ "kind": "CASH" }`; field lain ditolak. `accountNo` harus angka semua.

**Buat transaksi** — `POST G/transactions`

```json
{ "description": "Belanja bulanan", "amount": 100000, "mode": "EQUAL_ALL" }
```

Mode `CUSTOM` wajib membawa `participants`, dan jumlah seluruh `amount` di dalamnya harus sama persis dengan `amount` transaksi:

```json
{ "description": "Makan malam", "amount": 50000, "mode": "CUSTOM",
  "participants": [ { "userId": 1, "amount": 30000 }, { "userId": 2, "amount": 20000 } ] }
```

Untuk mode `EQUAL_ALL`, mengirim `participants` justru ditolak.

**Unggah struk** — `POST T/receipt`

Multipart dengan field bernama `receipt`, satu berkas, maksimal 5 MB.

**Simpan daftar barang** — `PUT T/receipt/items`

```json
{ "items": [
  { "name": "Beras 5kg", "qty": 1, "unitPrice": 65000, "subtotal": 65000 },
  { "name": "Minyak goreng 2L", "qty": 1, "unitPrice": 35000, "subtotal": 35000 }
] }
```

**Beri suara persetujuan** — `POST G/approvals/:approvalId/votes`

```json
{ "vote": "APPROVE" }
```

**Ajukan pelunasan** — `POST G/payments`

```json
{ "receiverId": 1, "amount": 20000, "methodType": "BANK", "methodId": 3, "note": "transfer BCA" }
```

Untuk `methodType` bernilai `CASH`, `methodId` tidak dikirim. Untuk `BANK` dan `EWALLET`, `methodId` wajib dan harus metode aktif **milik penerima**, diambil dari `GET G/members/:userId/payment-methods`. Bukti transfer dikirim sebagai bagian multipart.

**Tolak pelunasan** — `POST G/payments/:paymentId/reject`

```json
{ "reason": "Uang belum masuk" }
```

**Ajukan komplain** — `POST T/complaints`

```json
{ "message": "Nominalnya tidak sesuai struk" }
```

**Putusan komplain** — `POST G/complaints/:complaintId/decision`

```json
{ "decision": "ACCEPTED", "reason": "Struk tidak cocok dengan nominal" }
```

`reason` wajib diisi saat `ACCEPTED`, maksimal 500 karakter.

## 5. Dua aturan yang mengubah tampilan

### 5.1 Utang bersifat privat

Kesepakatan kelompok: siapa berutang ke siapa hanya diketahui orang yang bersangkutan. Anggota lain hanya melihat total plus-minus uangnya.

Pada `GET G/balances`, untuk anggota lain `owes` dan `owed` bernilai `null` dan hanya `balance` yang terisi. Untuk diri sendiri ketiganya terisi. Pada rincian, `counterparties` bernilai `null` untuk orang lain.

`GET G/debts` berbentuk:

```json
{ "data": {
  "members": [ ... ],
  "myDebts": [ { "to": { "id": 2, "name": "Qiqi" }, "amount": 25000 } ],
  "myReceivables": [ { "from": { "id": 3, "name": "Bintang" }, "amount": 40000 } ],
  "myBalance": 15000
} }
```

Aturan tampilannya: **jangan pernah menampilkan `null` sebagai `0`.** `null` berarti tidak boleh tahu, `0` berarti lunas. Dua hal itu berbeda dan tidak boleh tertukar di layar.

### 5.2 Wajib punya metode transfer sebelum gabung grup

Kesepakatan kelompok: pengguna harus sudah mengisi metode pembayaran yang bisa ditransfer beserta nomor rekeningnya sebelum bisa bergabung.

`POST /api/groups/join` menolak dengan 409 dan `code` bernilai `payment-method-required` bila pengguna belum punya metode pembayaran aktif apa pun (`BANK`, `EWALLET`, atau `CASH`). Metode `CASH` saja sudah cukup.

Yang perlu dibuat di layar: sebelum kolom kode grup bisa dikirim, periksa `GET /api/me/payment-methods`. Bila belum ada metode transfer, arahkan ke layar tambah metode pembayaran dulu. Tampilkan sebagai langkah yang memang harus dilalui, bukan sebagai pesan error.

Aturan yang sama berlaku terbalik: `DELETE /api/me/payment-methods/:methodId` menolak dengan 409 yang sama bila itu metode transfer terakhir dan pengguna masih anggota aktif suatu grup.

## 6. Tipe sekarang dibanding respons sungguhan

| Tipe di `src/types/index.ts` | Yang perlu disesuaikan |
|---|---|
| semua field `id: number` | sudah benar |
| `GroupRole` | sudah benar: `OWNER`, `ADMIN`, `MEMBER` |
| `Group.members: string` | tidak ada padanannya; pakai panjang `memberList` |
| `Transaction.status: string` | enum huruf besar, lihat 3.9 |
| `TransactionItem.quantity: string` | `qty: number` |
| `TransactionItem.price: number` | `unitPrice` dan `subtotal`, keduanya bilangan bulat |
| `TransactionComplaint.status` huruf kecil | `OPEN`, `ACCEPTED`, `REJECTED` |
| `ReceiptSubmission.status` huruf kecil | status transaksi, lihat 3.9 |
| `ReceiptSubmission.imageUrl` | tidak ada URL; ambil byte dari `GET T/receipt`, lihat 1.6 |
| `PaymentSubmission.status` huruf kecil | `PENDING`, `CONFIRMED`, `REJECTED`, `CANCELLED` |
| `PaymentRecipient.account` | dikembalikan tersamar, bukan nomor penuh |

## 7. Urutan kerja yang disarankan

1. Satu modul klien API: alamat dasar, header `Authorization`, `Idempotency-Key`, pembacaan bungkus `{ data }`, dan penguraian `problem+json` menjadi pesan yang bisa ditampilkan. Satu berkas, belum menyentuh layar.
2. Tipe TypeScript mengikuti bagian 3 dan 6, menggantikan `src/types/index.ts`. Nama field dan nilai enum harus sama persis.
3. Daftar akun dan masuk. Ini membuktikan modul nomor 1 benar dengan permintaan paling sederhana.
4. Metode pembayaran, lalu buat dan gabung grup. Urutannya begitu karena aturan 5.2.
5. Transaksi: buat draf, unggah struk, verifikasi, sunting daftar nota, kirim.
6. Saldo dan pelunasan.
7. Persetujuan, notifikasi, komplain.

Saran teknis: biarkan `src/data/mockData.ts` tetap ada selama nomor 1 sampai 3 dikerjakan, lalu ganti sumber data layar satu per satu. Mencabut semua data karangan sekaligus membuat seluruh aplikasi rusak bersamaan dan sulit dilacak.

## 8. Alat bantu

`docs/postman/PatunganKu.postman_collection.json` berisi 70 request siap pakai dalam 12 folder, urutannya mengikuti alur di bagian 3. Jalankan backend lalu kirim satu per satu untuk melihat bentuk respons sungguhan sebelum menulis tipenya. Ini cara tercepat memastikan dokumen ini dan kode benar-benar sama.
