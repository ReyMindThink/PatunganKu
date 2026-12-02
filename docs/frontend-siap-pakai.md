# Endpoint yang sudah berjalan — panduan integrasi frontend

Dokumen ini diturunkan dari kode di branch `main` (commit `428d6e6`, 2 Desember 2026), bukan dari rancangan. Yang tertulis di sini sudah ada, sudah berjalan, dan sudah diuji: 823 tes unit dan 147 tes integrasi terhadap SQL Server sungguhan.

## 1. Kenapa dokumen ini perlu ada

`docs/api-contract.md` dan `docs/frontend-brief.md` adalah dokumen **rancangan**. Keduanya ditulis sebelum backend dibangun dan memuat banyak endpoint yang sampai hari ini belum dibuat: Socket.IO, chat, dana kelompok, mode ITEMIZED, revisi, pengingat utang. `frontend-brief.md` sendiri menulisnya terus terang di bagian 1 ("Status: rancangan Tahap 0"), tapi kalimat itu mudah terlewat ketika dokumennya dipakai sebagai acuan harian.

Akibatnya nyata: kalau frontend ditulis dari dua dokumen itu, sebagian pekerjaannya akan membangun hal yang tidak punya pasangan di backend, dan baru ketahuan saat integrasi.

Dokumen ini memuat satu hal saja: **apa yang bisa dipanggil hari ini.** Bila berbeda dari dua dokumen tersebut, untuk keadaan sekarang dokumen ini yang benar.

## 2. Keadaan frontend sekarang

Per pemeriksaan berkas per berkas di `apps/frontend`:

| Yang diperiksa | Hasil |
|---|---|
| Pemanggilan HTTP (`fetch`, `axios`, `useQuery`, `swr`) | 0 |
| `dependencies` | hanya `react` dan `react-dom` |
| Sumber data layar | `src/data/mockData.ts`, 284 baris data karangan |
| `src/types/index.ts` | tipe buatan sendiri, bukan bentuk respons API |
| `git log -S"fetch("` pada `apps/frontend` | kosong, belum pernah ada |

Jadi tidak ada lapisan API yang rusak atau terhapus; lapisan itu belum pernah dibuat. Commit yang berjudul "tambah folder frontend dan integrasi API" isinya folder `.figma/make/`, yaitu hasil ekspor Figma Make.

Kesimpulan yang penting untuk ketenangan kerja: **belum ada apa pun yang bisa "salah pas integrasi"**, karena sambungannya belum ada. Yang dihadapi bukan memperbaiki bug integrasi, melainkan menulis satu lapisan API baru. Itu pekerjaan yang batasnya jelas dan kontraknya ada di bawah ini.

## 3. Lima aturan yang menentukan seluruh lapisan API

**3.1 Alamat dan bungkus respons.** Semua rute berawalan `/api`, basis pengembangan `http://localhost:4000`. Setiap respons sukses dibungkus:

```json
{ "data": { ... } }
```

Daftar yang bisa panjang memakai kursor dan membawa `page`:

```json
{ "data": [ ... ], "page": { "nextCursor": "...", "hasMore": true } }
```

`nextCursor` bernilai `null` bila sudah habis. Jangan membaca `response.data` langsung sebagai isi; isinya selalu satu tingkat di dalam.

**3.2 Error.** Format `application/problem+json`. Logika klien memakai `code`, teks untuk pengguna memakai `detail`. Validasi gagal (`code: "validation-failed"`) membawa `errors` berisi `{ field, message }`. Bentuk `{ error, message }` tidak dipakai.

**3.3 Id adalah bilangan bulat.** Semua id di basis data bertipe `Int @id @default(autoincrement())`, jadi di JSON id dikirim sebagai angka, bukan string. Tipe `id: number` yang sudah dipakai di `src/types/index.ts` sudah benar dan tidak perlu diubah.

Dua hal yang perlu diperhatikan. Pertama, `userId` di dalam body JSON juga angka, sedangkan id di jalur URL ditulis sebagai angka dalam bentuk teks seperti biasa. Kedua, walaupun id-nya angka berurutan, jangan menurunkan makna apa pun darinya: jangan mengurutkan dengan `id`, jangan menebak id berikutnya, jangan menampilkan id ke pengguna. `cursor` pada pagination memang string buram, dan itu memang tidak boleh ditafsirkan isinya.

**3.4 Uang selalu bilangan bulat rupiah.** Tidak ada pecahan. Pemisah ribuan diformat di klien. Angka saldo selalu diambil dari server, tidak dihitung sendiri di klien.

**3.5 Gambar tidak bisa lewat `src`.** Tiga endpoint gambar (foto struk, bukti pelunasan, foto grup) mengembalikan byte gambar dan menuntut header `Authorization`. Atribut `src` pada `<img>` tidak mengirim header, jadi harus:

```ts
const r = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
const blobUrl = URL.createObjectURL(await r.blob());
// pakai blobUrl, lalu URL.revokeObjectURL(blobUrl) saat komponen dilepas
```

Responsnya juga `Cache-Control: private, no-store`, jadi jangan diandalkan ikut cache browser.

**3.6 Idempotency-Key.** Kirim UUID v4 di header `Idempotency-Key` pada setiap endpoint tulis selain endpoint auth. Satu niat aksi satu kunci: percobaan ulang karena jaringan putus atau dobel tap memakai kunci yang sama, sehingga transaksi tidak dobel. Niat baru pakai kunci baru.

## 4. Login dan sesi

`POST /api/auth/login` mengembalikan:

```json
{ "data": {
  "user": { "id": "...", "name": "...", "email": "..." },
  "accessToken": "...",
  "refreshToken": null,
  "refreshMode": "NONE",
  "expiresIn": 3600
} }
```

`refreshMode` yang dikirim server sekarang hanya `NONE` atau `BODY`, tergantung tabel sesi. Mode `COOKIE` ada di rancangan tapi belum dibuat, jadi belum perlu didukung. Selama `refreshMode` bernilai `NONE`, token kedaluwarsa berarti pengguna login ulang.

Semua endpoint selain `/api/auth/*` menuntut header `Authorization: Bearer <accessToken>`.

## 5. Endpoint yang sudah ada (67)

### 5.1 Kesehatan layanan

| Metode | Jalur |
|---|---|
| GET | `/api/health` |
| GET | `/api/health/ready` |

### 5.2 Autentikasi

| Metode | Jalur | Catatan |
|---|---|---|
| POST | `/api/auth/register` | |
| POST | `/api/auth/login` | |
| POST | `/api/auth/refresh` | hanya berguna bila `refreshMode` = `BODY` |
| POST | `/api/auth/logout` | |
| POST | `/api/auth/password/forgot` | 503 bila `SMTP_URL` belum diisi |
| POST | `/api/auth/password/reset` | |
| POST | `/api/auth/email/confirm` | |

### 5.3 Akun saya

| Metode | Jalur | Catatan |
|---|---|---|
| GET | `/api/me` | profil |
| PATCH | `/api/me` | ubah profil |
| POST | `/api/me/password` | ganti kata sandi |
| POST | `/api/me/email/change` | 503 tanpa SMTP |
| POST | `/api/me/deletion` | |
| GET | `/api/me/summary` | ringkasan untuk beranda |
| GET | `/api/me/balances` | saldo lintas grup |
| GET | `/api/me/payment-methods` | |
| POST | `/api/me/payment-methods` | |
| PATCH | `/api/me/payment-methods/:methodId` | |
| DELETE | `/api/me/payment-methods/:methodId` | bisa 409, lihat 6.2 |

### 5.4 Grup dan keanggotaan

| Metode | Jalur | Catatan |
|---|---|---|
| POST | `/api/groups` | buat grup |
| GET | `/api/groups` | daftar grup saya |
| POST | `/api/groups/join` | body berisi kode grup, lihat 6.2 |
| GET | `/api/groups/:groupId` | |
| PATCH | `/api/groups/:groupId` | ubah nama dan pengaturan |
| GET | `/api/groups/:groupId/members` | |
| GET | `/api/groups/:groupId/tasks` | ringkasan tugas, baru |
| PUT | `/api/groups/:groupId/members/:userId/role` | |
| POST | `/api/groups/:groupId/members/:userId/remove` | |
| POST | `/api/groups/:groupId/leave` | |
| POST | `/api/groups/:groupId/ownership/transfer` | |
| PUT | `/api/groups/:groupId/photo` | multipart |
| GET | `/api/groups/:groupId/photo` | byte gambar, lihat 3.5 |
| DELETE | `/api/groups/:groupId/photo` | |
| GET | `/api/groups/:groupId/members/:userId/payment-methods` | nomor rekening tujuan transfer |

### 5.5 Transaksi

| Metode | Jalur | Catatan |
|---|---|---|
| POST | `/api/groups/:groupId/transactions` | hasilnya DRAFT, hanya pembuatnya yang melihat |
| GET | `/api/groups/:groupId/transactions` | query `month`, `status`, `limit`, `cursor` |
| GET | `/api/groups/:groupId/transactions/:transactionId` | memuat `receipt`, lihat 6.3 |
| PATCH | `/api/groups/:groupId/transactions/:transactionId` | DRAFT saja; mengubah nominal membatalkan verifikasi |
| DELETE | `/api/groups/:groupId/transactions/:transactionId` | DRAFT saja |
| POST | `/api/groups/:groupId/transactions/:transactionId/submit` | jadi ACTIVE atau PENDING_APPROVAL |

Status yang mungkin: `DRAFT`, `PENDING_APPROVAL`, `ACTIVE`, `REJECTED`, `EXPIRED`, `WITHDRAWN`, `TAKEN_DOWN`. Semuanya huruf besar.

Mode pembagian yang **didukung backend** hanya `EQUAL_ALL` dan `CUSTOM`. Nilai `EQUAL_SUBSET` dan `ITEMIZED` ada di daftar tapi ditolak, jadi jangan dibuat layarnya.

### 5.6 Struk

| Metode | Jalur | Catatan |
|---|---|---|
| POST | `/api/groups/:groupId/transactions/:transactionId/receipt` | multipart, maksimal 5 MB |
| POST | `.../receipt/verify` | memanggil modul AI, lihat 6.3 |
| GET | `.../receipt` | **byte foto struk**, baru; lihat 3.5 |
| PUT | `.../receipt/items` | pembayar menyunting daftar barang, baru; lihat 6.4 |
| GET | `.../receipt/items` | daftar barang terbaru, baru |

Endpoint `GET .../extraction` yang tertulis di dokumen rancangan **tidak ada**. Hasil baca struk sekarang menempel di respons detail transaksi sebagai field `receipt`.

### 5.7 Persetujuan

| Metode | Jalur | Catatan |
|---|---|---|
| GET | `/api/groups/:groupId/approvals` | |
| GET | `/api/groups/:groupId/approvals/:approvalId` | pakai flag `canVote` dan `myVote` dari server |
| POST | `/api/groups/:groupId/approvals/:approvalId/votes` | body `vote`: `APPROVE` atau `REJECT` |

### 5.8 Saldo dan utang

| Metode | Jalur | Catatan |
|---|---|---|
| GET | `/api/groups/:groupId/balances` | ringkasan anggota, sebagian disamarkan |
| GET | `/api/groups/:groupId/balances/:userId` | rincian satu anggota |
| GET | `/api/groups/:groupId/debts` | **bentuknya berubah**, lihat 6.1 |

### 5.9 Pelunasan

| Metode | Jalur | Catatan |
|---|---|---|
| POST | `/api/groups/:groupId/payments` | ajukan pelunasan dengan bukti |
| GET | `/api/groups/:groupId/payments` | |
| GET | `/api/groups/:groupId/payments/:paymentId` | |
| GET | `/api/groups/:groupId/payments/:paymentId/proof` | byte gambar bukti, lihat 3.5 |
| POST | `.../confirm` | penerima menyatakan uang sudah masuk |
| POST | `.../reject` | |
| POST | `.../cancel` | pembayar membatalkan pengajuannya |

### 5.10 Komplain

| Metode | Jalur | Catatan |
|---|---|---|
| POST | `/api/groups/:groupId/transactions/:transactionId/complaints` | 201; body `message` 5 sampai 500 karakter |
| GET | `/api/groups/:groupId/complaints` | query `status`, `limit`, `cursor` |
| GET | `/api/groups/:groupId/complaints/:complaintId` | |
| POST | `/api/groups/:groupId/complaints/:complaintId/decision` | body `decision` dan `reason` |

### 5.11 Notifikasi

| Metode | Jalur |
|---|---|
| GET | `/api/notifications` |
| GET | `/api/notifications/unread-count` |
| POST | `/api/notifications/read-all` |
| POST | `/api/notifications/:notificationId/read` |

### 5.12 Bentuk body untuk endpoint tulis utama

Semua di bawah ini dibaca langsung dari validator zod di `src/validators/`, jadi sudah pasti.

**Gabung grup** — `POST /api/groups/join`

```json
{ "code": "ABC123" }
```

Kode dijadikan huruf besar oleh server, maksimal 20 karakter.

**Tambah metode pembayaran** — `POST /api/me/payment-methods`

```json
{ "kind": "BANK", "provider": "BCA", "accountNo": "1234567890", "accountName": "Nama Pemilik" }
```

`kind` bernilai `BANK`, `EWALLET`, atau `CASH`. Untuk `CASH`, kirim **hanya** `{ "kind": "CASH" }`; field lain ditolak. `accountNo` harus angka semua. Ingat bahwa `CASH` saja tidak cukup untuk bisa gabung grup (lihat 6.2).

**Buat transaksi** — `POST /api/groups/:groupId/transactions`

```json
{ "description": "Belanja bulanan", "amount": 100000, "mode": "EQUAL_ALL" }
```

Mode `CUSTOM` wajib membawa `participants`, dan jumlah seluruh `amount` di dalamnya harus sama persis dengan `amount` transaksi:

```json
{ "description": "Makan malam", "amount": 50000, "mode": "CUSTOM",
  "participants": [ { "userId": 1, "amount": 30000 }, { "userId": 2, "amount": 20000 } ] }
```

Untuk mode selain `CUSTOM`, mengirim `participants` justru ditolak. Perhatikan namanya `participants` berisi objek, bukan `participantIds` berisi angka.

**Unggah struk** — `POST .../receipt`

Multipart dengan field bernama **`receipt`**, satu berkas, maksimal 5 MB.

**Ajukan komplain** — `POST .../transactions/:transactionId/complaints`

```json
{ "message": "Nominalnya tidak sesuai struk" }
```

Panjang 5 sampai 500 karakter.

**Putuskan komplain** — `POST .../complaints/:complaintId/decision`

```json
{ "decision": "ACCEPTED", "reason": "Struk tidak cocok dengan nominal" }
```

`decision` bernilai `ACCEPTED` atau `REJECTED`. `reason` wajib diisi saat `ACCEPTED`, maksimal 500 karakter.

**Beri suara persetujuan** — `POST .../approvals/:approvalId/votes`

```json
{ "vote": "APPROVE" }
```

Hanya `APPROVE` atau `REJECT`, dan tidak boleh ada field lain.

**Ajukan pelunasan** — `POST /api/groups/:groupId/payments`

```json
{ "receiverId": 1, "amount": 20000, "methodType": "BANK", "methodId": 3, "note": "transfer BCA" }
```

Untuk `methodType` bernilai `CASH`, `methodId` tidak dikirim. Untuk `BANK` dan `EWALLET`, `methodId` wajib dan harus metode aktif **milik penerima** — ambil dari `GET /api/groups/:groupId/members/:userId/payment-methods`. Berkas bukti dikirim sebagai bagian multipart, bukan field teks.

**Tolak pelunasan** — `POST .../payments/:paymentId/reject`

```json
{ "reason": "Uang belum masuk" }
```

## 6. Empat perubahan yang mematahkan tipe lama

### 6.1 Utang jadi privat

Keputusan rapat: siapa berutang ke siapa hanya diketahui orang yang bersangkutan; anggota lain hanya melihat total plus-minus uangnya sendiri.

Akibatnya pada `GET /groups/:groupId/balances`: untuk anggota lain, `owes` dan `owed` bernilai `null`, hanya `balance` yang terisi. Untuk diri sendiri ketiganya terisi. Pada rincian, `counterparties` bernilai `null` untuk orang lain.

`GET /groups/:groupId/debts` berganti bentuk sama sekali:

```json
{ "data": {
  "members": [ ... ],
  "myDebts": [ { "to": { ... }, "amount": 25000 } ],
  "myReceivables": [ { "from": { ... }, "amount": 40000 } ],
  "myBalance": 15000
} }
```

Aturan UI yang mengikuti: jangan pernah menampilkan nilai `null` sebagai `0`. `null` berarti "tidak boleh tahu", dan `0` berarti "lunas". Dua hal itu beda dan tidak boleh tertukar di layar.

### 6.2 Wajib punya metode transfer sebelum gabung grup

`POST /groups/join` menolak dengan 409 `code: "transfer-method-required"` bila pengguna belum punya metode pembayaran aktif berjenis `BANK` atau `EWALLET`. Alasannya, anggota yang tidak bisa ditransfer membuat pelunasan mustahil.

Dampak ke layar: alur gabung grup harus memeriksa dulu `GET /me/payment-methods`, dan kalau kosong, arahkan ke layar tambah metode pembayaran sebelum kolom kode grup bisa dikirim. Jangan menampilkan error 409 ini sebagai kegagalan teknis; itu langkah yang memang harus dilalui.

Aturan yang sama berlaku terbalik di `DELETE /me/payment-methods/:methodId`: menonaktifkan metode transfer terakhir ditolak 409 selama pengguna masih anggota aktif suatu grup.

### 6.3 Hasil baca struk dan jalur gagalnya

`GET /groups/:groupId/transactions/:transactionId` membawa field `receipt` yang isinya keputusan AI beserta alasannya dalam bahasa Indonesia. Alasan yang mungkin: bukan struk, keyakinan rendah, total tak terbaca, dugaan struk ganda, dan aman.

Layar hasil verifikasi harus punya **dua jalur**, sesuai keputusan rapat: ketika AI gagal, pengguna tetap diberi pilihan melanjutkan dengan mengisi sendiri, bukan dibuat berhenti. Field `receipt` selalu menampilkan bacaan AI yang asli walaupun pembayar sudah menyuntingnya, sehingga admin tetap bisa membandingkan.

Satu hal teknis yang perlu diketahui: modul AI tidak mengirim angka keyakinan, jadi adapter di backend mengisinya 1 atau 0. Ambang 0,6 yang pernah disebut tidak lagi memutuskan apa pun. Jangan menampilkan persentase keyakinan di layar, karena angkanya bukan ukuran sungguhan.

### 6.4 Pembayar boleh menyunting daftar barang

`PUT .../receipt/items` menyimpan daftar barang versi pembayar, dan hanya selama transaksi masih `DRAFT`. Bacaan AI tidak ditimpa; tersimpan sebagai versi terpisah.

`GET .../receipt/items` mengembalikan `{ source, version, savedAt, items, itemsTotal, amount, difference }`. `source` bernilai `PAYER` atau `AI`. `difference` adalah selisih antara jumlah baris dan nominal transaksi, dan nilainya **harus 0** sebelum transaksi dikirim; tampilkan selisih itu di layar supaya pengguna tahu apa yang belum cocok. Tombol hapus di daftar nota bekerja dengan mengirim ulang daftar tanpa baris itu, bukan dengan endpoint hapus tersendiri.

## 7. Yang ada di dokumen rancangan tapi belum dibuat

Jangan dikerjakan sekarang. Masing-masing sudah saya periksa di kode.

**Dibatalkan — tidak akan dibuat, jadi hapus layarnya dari rencana:**

| Hal | Apa itu | Keterangan |
|---|---|---|
| Chat grup | ruang obrolan di dalam grup | Diganti umpan notifikasi di halaman detail grup. Folder `src/features/chat` sudah tidak terpakai. |
| Pengingat utang | tombol "tagih" yang mengirim pengingat ke yang berutang | Dibatalkan. |
| Dana kelompok | kas bersama milik grup, dipakai menalangi lalu diganti anggota | Dibatalkan. |

**Belum dibuat — mungkin menyusul, tapi jangan dikerjakan sekarang:**

| Hal | Apa itu | Bukti bahwa belum ada |
|---|---|---|
| Socket.IO | sambungan yang membuat layar ikut berubah sendiri saat anggota lain melakukan sesuatu, tanpa perlu muat ulang | `socket.io` bukan dependensi backend dan tidak ada di `src/` |
| Mode ITEMIZED | pembagian per barang: tiap orang mencentang barang yang dia ambil dari daftar nota | `MODE_DIDUKUNG` hanya `EQUAL_ALL` dan `CUSTOM` |
| Mode EQUAL_SUBSET | dibagi rata, tapi hanya ke sebagian anggota yang dipilih | sama seperti di atas |
| Revisi transaksi | pengaju memperbaiki transaksi yang sudah dikirim, lalu disetujui ulang | tidak ada endpoint; pembatalan sekarang lewat komplain yang diterima admin, transaksinya jadi `TAKEN_DOWN` |
| Tarik pengajuan dan takedown sebagai endpoint sendiri | membatalkan transaksi yang sedang menunggu persetujuan | tidak ada; jalurnya lewat komplain |
| `GET /me/history` | riwayat pribadi lintas grup | tidak ada |
| `GET .../extraction` | hasil baca struk sebagai endpoint terpisah | tidak ada; diganti field `receipt` di detail transaksi |
| Email produksi | pengiriman email sungguhan untuk reset sandi dan ganti email | 503 selama `SMTP_URL` kosong |
| `refreshMode: "COOKIE"` | token disimpan di cookie, bukan di body | server hanya mengirim `NONE` atau `BODY` |

Karena Socket.IO belum ada, layar yang perlu terbarui sendiri harus mengambil ulang data lewat REST: saat layar dibuka, dan setelah setiap aksi tulis. Itu sudah cukup untuk demo dan untuk pemakaian sungguhan pada skala grup kecil; yang hilang hanya kesan "langsung berubah" tanpa aksi apa pun dari pengguna.

## 8. Tipe mock sekarang dibanding respons sungguhan

| Tipe di `src/types/index.ts` | Yang perlu berubah |
|---|---|
| `Group.members: string` | tidak ada padanannya; pakai panjang `memberList` |
| `Transaction.status: string` | enum huruf besar, lihat 5.5 |
| `TransactionItem.quantity: string` | `qty: number` |
| `TransactionItem.price: number` | `unitPrice` dan `subtotal`, keduanya bilangan bulat |
| `TransactionComplaint.status: "pending" \| "accepted" \| "rejected"` | `"OPEN" \| "ACCEPTED" \| "REJECTED"` |
| `ReceiptSubmission.status: "pending" \| ...` | status transaksi, lihat 5.5 |
| `ReceiptSubmission.imageUrl: string \| null` | tidak ada URL; ambil byte dari `GET .../receipt`, lihat 3.5 |
| `PaymentSubmission.status: "pending" \| "confirmed" \| "rejected"` | `"PENDING" \| "CONFIRMED" \| "REJECTED" \| "CANCELLED"` |
| `PaymentRecipient.account` | nomor rekening tersimpan terenkripsi dan dikembalikan tersamar |
| `GroupRole` | sudah benar: `OWNER`, `ADMIN`, `MEMBER` |
| semua field `id: number` | sudah benar, id memang bilangan bulat |

## 9. Urutan kerja yang saya sarankan

1. Satu modul klien API: alamat dasar, header `Authorization`, `Idempotency-Key`, pembacaan bungkus `{ data }`, dan penguraian `problem+json` jadi pesan yang bisa ditampilkan. Satu berkas, tanpa menyentuh layar.
2. Tipe TypeScript yang mengikuti bagian 5 dan 8, menggantikan `src/types/index.ts`. Nama field dan nilai enum harus sama persis.
3. Login dan daftar akun. Ini membuktikan modul nomor 1 benar dengan permintaan paling sederhana.
4. Metode pembayaran, lalu buat dan gabung grup. Urutannya begitu karena aturan 6.2.
5. Transaksi: buat DRAFT, unggah struk, verifikasi, sunting barang, kirim.
6. Saldo dan pelunasan.
7. Persetujuan, notifikasi, komplain.

Satu saran teknis: biarkan `src/data/mockData.ts` tetap ada selama nomor 1 sampai 3 dikerjakan, lalu ganti sumber data layar satu per satu. Jangan mencabut semua data karangan sekaligus, karena itu membuat seluruh aplikasi rusak bersamaan dan sulit dilacak.

## 10. Alat bantu

`docs/postman/PatunganKu.postman_collection.json` berisi request siap pakai. Jalankan backend lalu kirim satu per satu untuk melihat bentuk respons sungguhan sebelum menulis tipenya. Ini cara tercepat memastikan dokumen ini dan kode benar-benar sama.
