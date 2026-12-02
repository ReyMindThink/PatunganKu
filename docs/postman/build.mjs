// Membangun koleksi Postman dari daftar di bawah. Jalankan: node docs/postman/build.mjs
//
// Daftar ini mengikuti rute yang benar-benar terpasang di src/app.js dan src/routes/.
// Bila ada rute baru, tambahkan di sini lalu jalankan ulang, jangan menyunting JSON hasilnya.

import { writeFileSync } from "node:fs";

const json = (body) => ({
  mode: "raw",
  raw: JSON.stringify(body, null, 2),
  options: { raw: { language: "json" } },
});

// Setiap endpoint tulis membawa Idempotency-Key. {{$guid}} dibangkitkan Postman per pengiriman,
// jadi percobaan ulang lewat tombol Send dianggap niat baru. Itu memang yang diinginkan saat
// mencoba manual; klien sungguhan memakai kunci yang sama untuk satu niat.
const KUNCI = { key: "Idempotency-Key", value: "{{$guid}}" };
const JSON_HEADER = { key: "Content-Type", value: "application/json" };

const req = (name, method, path, body, test) => {
  const tulis = method !== "GET";
  const header = [];
  if (body) header.push(JSON_HEADER);
  if (tulis && path.startsWith("/api/auth") === false) header.push(KUNCI);
  return {
    name,
    event: test ? [{ listen: "test", script: { type: "text/javascript", exec: test.split("\n") } }] : [],
    request: {
      method,
      header,
      body: body ? json(body) : undefined,
      url: {
        raw: "{{baseUrl}}" + path,
        host: ["{{baseUrl}}"],
        path: path.replace(/^\//, "").split("/"),
      },
    },
  };
};

// Unggahan berkas: field teks ikut di formdata, bukan di body JSON.
const unggah = (name, path, berkas, teks = []) => ({
  name,
  event: [],
  request: {
    method: "POST",
    header: [KUNCI],
    body: {
      mode: "formdata",
      formdata: [
        { key: berkas, type: "file", src: [] },
        ...teks.map((t) => ({ key: t.key, value: t.value, type: "text" })),
      ],
    },
    url: {
      raw: "{{baseUrl}}" + path,
      host: ["{{baseUrl}}"],
      path: path.replace(/^\//, "").split("/"),
    },
  },
});

// Respons sukses selalu { data }. Dulu skrip ini membaca j.token, yang tidak pernah ada,
// sehingga semua request sesudah login menerima 401.
const simpanToken = `const d = pm.response.json().data;
if (d && d.accessToken) {
  pm.collectionVariables.set("token", d.accessToken);
  if (d.user) pm.collectionVariables.set("userId", d.user.id);
}`;

const simpanGrup = `const d = pm.response.json().data;
if (d) {
  pm.collectionVariables.set("groupId", d.id);
  if (d.code) pm.collectionVariables.set("groupCode", d.code);
}`;

const simpanTransaksi = `const d = pm.response.json().data;
if (d) pm.collectionVariables.set("transactionId", d.id);`;

const simpanPelunasan = `const d = pm.response.json().data;
if (d) pm.collectionVariables.set("paymentId", d.id);`;

const simpanMetode = `const d = pm.response.json().data;
if (d) pm.collectionVariables.set("methodId", d.id);`;

const simpanKomplain = `const d = pm.response.json().data;
if (d) pm.collectionVariables.set("complaintId", d.id);`;

const G = "/api/groups/{{groupId}}";
const T = G + "/transactions/{{transactionId}}";

const collection = {
  info: {
    name: "PatunganKu API",
    description:
      "Request siap pakai untuk backend PatunganKu. Urutan folder mengikuti urutan alur yang masuk akal: " +
      "daftar akun, metode pembayaran (wajib sebelum gabung grup), grup, transaksi, struk, persetujuan, saldo, " +
      "pelunasan, komplain. Semua respons sukses berbentuk { data }.",
    schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
  },
  auth: { type: "bearer", bearer: [{ key: "token", value: "{{token}}", type: "string" }] },
  variable: [
    { key: "baseUrl", value: "http://localhost:4000" },
    { key: "token", value: "" },
    { key: "userId", value: "" },
    { key: "groupId", value: "" },
    { key: "groupCode", value: "" },
    { key: "transactionId", value: "" },
    { key: "paymentId", value: "" },
    { key: "methodId", value: "" },
    { key: "complaintId", value: "" },
  ],
  item: [
    {
      name: "0 Health",
      item: [
        req("Health", "GET", "/api/health"),
        req("Ready", "GET", "/api/health/ready"),
      ],
    },
    {
      name: "1 Auth",
      item: [
        req("Daftar", "POST", "/api/auth/register",
          { email: "rasyid@example.com", password: "rahasia123", name: "Rasyid" }, simpanToken),
        req("Masuk", "POST", "/api/auth/login",
          { email: "rasyid@example.com", password: "rahasia123" }, simpanToken),
        req("Perbarui token", "POST", "/api/auth/refresh", { refreshToken: "" }),
        req("Keluar", "POST", "/api/auth/logout"),
        req("Lupa kata sandi", "POST", "/api/auth/password/forgot", { email: "rasyid@example.com" }),
        req("Reset kata sandi", "POST", "/api/auth/password/reset", { token: "", password: "rahasiabaru123" }),
        req("Konfirmasi ganti email", "POST", "/api/auth/email/confirm", { token: "" }),
      ],
    },
    {
      name: "2 Akun saya",
      item: [
        req("Profil", "GET", "/api/me"),
        req("Ubah profil", "PATCH", "/api/me", { name: "Rasyid Rayhan" }),
        req("Ganti kata sandi", "POST", "/api/me/password",
          { currentPassword: "rahasia123", newPassword: "rahasiabaru123" }),
        req("Minta ganti email", "POST", "/api/me/email/change", { email: "baru@example.com" }),
        req("Ajukan hapus akun", "POST", "/api/me/deletion", { password: "rahasia123" }),
        req("Ringkasan beranda", "GET", "/api/me/summary"),
        req("Saldo lintas grup", "GET", "/api/me/balances"),
      ],
    },
    {
      name: "3 Metode pembayaran",
      description: "Wajib punya minimal satu metode BANK atau EWALLET aktif sebelum bisa gabung grup.",
      item: [
        req("Daftar metode saya", "GET", "/api/me/payment-methods"),
        req("Tambah metode bank", "POST", "/api/me/payment-methods",
          { kind: "BANK", provider: "BCA", accountNo: "1234567890", accountName: "Rasyid Rayhan" }, simpanMetode),
        req("Tambah metode tunai", "POST", "/api/me/payment-methods", { kind: "CASH" }),
        req("Ubah metode", "PATCH", "/api/me/payment-methods/{{methodId}}", { provider: "BNI" }),
        req("Nonaktifkan metode", "DELETE", "/api/me/payment-methods/{{methodId}}"),
        req("Metode milik anggota lain", "GET", G + "/members/{{userId}}/payment-methods"),
      ],
    },
    {
      name: "4 Grup",
      item: [
        req("Buat grup", "POST", "/api/groups", { name: "Kos Mawar" }, simpanGrup),
        req("Gabung grup", "POST", "/api/groups/join", { code: "{{groupCode}}" }),
        req("Daftar grup saya", "GET", "/api/groups"),
        req("Detail grup", "GET", G),
        req("Ubah grup", "PATCH", G, { name: "Kos Mawar 2" }),
        req("Daftar anggota", "GET", G + "/members"),
        req("Ringkasan tugas", "GET", G + "/tasks"),
        req("Ubah peran anggota", "PUT", G + "/members/{{userId}}/role", { role: "ADMIN" }),
        req("Keluarkan anggota", "POST", G + "/members/{{userId}}/remove", { reason: "sudah pindah kos" }),
        req("Keluar dari grup", "POST", G + "/leave"),
        req("Alihkan kepemilikan", "POST", G + "/ownership/transfer", { userId: 2 }),
        unggah("Ganti foto grup", G + "/photo", "photo"),
        req("Foto grup", "GET", G + "/photo"),
        req("Hapus foto grup", "DELETE", G + "/photo"),
      ],
    },
    {
      name: "5 Transaksi",
      item: [
        req("Buat transaksi EQUAL_ALL", "POST", G + "/transactions",
          { description: "Belanja bulanan", amount: 100000, mode: "EQUAL_ALL" }, simpanTransaksi),
        req("Buat transaksi CUSTOM", "POST", G + "/transactions",
          { description: "Makan malam", amount: 50000, mode: "CUSTOM",
            participants: [{ userId: 1, amount: 30000 }, { userId: 2, amount: 20000 }] }, simpanTransaksi),
        req("Daftar transaksi", "GET", G + "/transactions?limit=20"),
        req("Detail transaksi", "GET", T),
        req("Ubah draf", "PATCH", T, { amount: 120000 }),
        req("Hapus draf", "DELETE", T),
        req("Kirim transaksi", "POST", T + "/submit"),
      ],
    },
    {
      name: "6 Struk",
      item: [
        unggah("Unggah struk", T + "/receipt", "receipt"),
        req("Verifikasi struk", "POST", T + "/receipt/verify"),
        req("Ambil foto struk", "GET", T + "/receipt"),
        req("Daftar barang", "GET", T + "/receipt/items"),
        req("Simpan daftar barang", "PUT", T + "/receipt/items",
          { items: [
            { name: "Beras 5kg", qty: 1, unitPrice: 65000, subtotal: 65000 },
            { name: "Minyak goreng 2L", qty: 1, unitPrice: 35000, subtotal: 35000 },
          ] }),
      ],
    },
    {
      name: "7 Persetujuan",
      item: [
        req("Daftar persetujuan", "GET", G + "/approvals?status=OPEN"),
        req("Detail persetujuan", "GET", G + "/approvals/1"),
        req("Beri suara", "POST", G + "/approvals/1/votes", { vote: "APPROVE" }),
      ],
    },
    {
      name: "8 Saldo dan utang",
      item: [
        req("Saldo grup", "GET", G + "/balances"),
        req("Saldo satu anggota", "GET", G + "/balances/{{userId}}"),
        req("Utang saya di grup", "GET", G + "/debts"),
      ],
    },
    {
      name: "9 Pelunasan",
      item: [
        req("Ajukan pelunasan (tunai)", "POST", G + "/payments",
          { receiverId: 1, amount: 20000, methodType: "CASH", note: "dibayar langsung" }, simpanPelunasan),
        unggah("Ajukan pelunasan (transfer, dengan bukti)", G + "/payments", "proof", [
          { key: "receiverId", value: "1" },
          { key: "amount", value: "20000" },
          { key: "methodType", value: "BANK" },
          { key: "methodId", value: "{{methodId}}" },
        ]),
        req("Daftar pelunasan", "GET", G + "/payments"),
        req("Detail pelunasan", "GET", G + "/payments/{{paymentId}}"),
        req("Bukti pelunasan", "GET", G + "/payments/{{paymentId}}/proof"),
        req("Konfirmasi pelunasan", "POST", G + "/payments/{{paymentId}}/confirm"),
        req("Tolak pelunasan", "POST", G + "/payments/{{paymentId}}/reject", { reason: "Uang belum masuk" }),
        req("Batalkan pengajuan", "POST", G + "/payments/{{paymentId}}/cancel"),
      ],
    },
    {
      name: "10 Komplain",
      item: [
        req("Ajukan komplain", "POST", T + "/complaints",
          { message: "Nominalnya tidak sesuai struk" }, simpanKomplain),
        req("Daftar komplain", "GET", G + "/complaints?status=OPEN"),
        req("Detail komplain", "GET", G + "/complaints/{{complaintId}}"),
        req("Putuskan komplain", "POST", G + "/complaints/{{complaintId}}/decision",
          { decision: "ACCEPTED", reason: "Struk tidak cocok dengan nominal" }),
      ],
    },
    {
      name: "11 Notifikasi",
      item: [
        req("Daftar notifikasi", "GET", "/api/notifications?limit=20"),
        req("Jumlah belum dibaca", "GET", "/api/notifications/unread-count"),
        req("Tandai satu dibaca", "POST", "/api/notifications/1/read"),
        req("Tandai semua dibaca", "POST", "/api/notifications/read-all"),
      ],
    },
  ],
};

writeFileSync(
  new URL("./PatunganKu.postman_collection.json", import.meta.url),
  JSON.stringify(collection, null, 2) + "\n",
);
const jumlah = collection.item.reduce((a, f) => a + f.item.length, 0);
console.log("OK: koleksi dibuat, " + jumlah + " request dalam " + collection.item.length + " folder");
