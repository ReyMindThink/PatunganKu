// Menguji pembaca struk lokal dengan foto asli, tanpa Express dan tanpa basis data.
// Dipakai untuk melihat keluaran nyata modul AI: hasil pemetaan ke bentuk yang
// dipakai backend, lama proses per foto, dan berapa foto yang ditolak validatornya.
//
//   node scripts/uji-pembaca-struk.mjs foto-struk/
//   node scripts/uji-pembaca-struk.mjs struk1.jpg struk2.png
//
// Alamat layanan diambil dari STRUK_READER_URL, bawaannya http://127.0.0.1:8000.

import { readFile, readdir, stat } from "node:fs/promises";
import { extname, join } from "node:path";
import { buatPembacaStrukLokal } from "../src/lib/pembacaStrukLokal.js";

const JENIS = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

const alamat = process.env.STRUK_READER_URL ?? "http://127.0.0.1:8000";
const rupiah = (n) => (Number.isInteger(n) ? "Rp" + n.toLocaleString("id-ID") : String(n));

async function kumpulkan(argumen) {
  const hasil = [];
  for (const jalur of argumen) {
    const info = await stat(jalur);
    if (info.isDirectory()) {
      for (const nama of (await readdir(jalur)).sort()) {
        if (JENIS[extname(nama).toLowerCase()]) hasil.push(join(jalur, nama));
      }
    } else {
      hasil.push(jalur);
    }
  }
  return hasil;
}

const argumen = process.argv.slice(2);
if (argumen.length === 0) {
  console.error("Pakai: node scripts/uji-pembaca-struk.mjs <berkas-atau-folder> ...");
  console.error("Ekstensi yang dibaca: " + Object.keys(JENIS).join(", "));
  process.exit(1);
}

const berkas = await kumpulkan(argumen);
if (berkas.length === 0) {
  console.error("Tidak ada gambar yang bisa dibaca di: " + argumen.join(", "));
  console.error("Ekstensi yang dikenali: " + Object.keys(JENIS).join(", "));
  console.error("Taruh dulu foto strukmu di folder itu, lalu jalankan lagi.");
  process.exit(1);
}

// Batas waktunya dilonggarkan: muat model pertama kali jauh lebih lambat daripada
// permintaan berikutnya, dan di sini kita memang ingin menunggunya.
const baca = buatPembacaStrukLokal({ baseUrl: alamat, timeoutMs: 180000, catat: () => {} });

console.log("Pembaca : " + alamat);
console.log("Berkas  : " + berkas.length + "\n");

const lama = [];
let dikenali = 0;
let gagal = 0;

for (const jalur of berkas) {
  const jenis = JENIS[extname(jalur).toLowerCase()];
  if (jenis === undefined) {
    console.log("- " + jalur + "\n  dilewati, ekstensi tidak didukung\n");
    continue;
  }

  const bytes = await readFile(jalur);
  const mulai = performance.now();
  try {
    const h = await baca(bytes, jenis);
    const durasi = performance.now() - mulai;
    lama.push(durasi);
    if (h.isReceipt) dikenali += 1;

    console.log("- " + jalur + "  (" + Math.round(bytes.length / 1024) + " KB, " + Math.round(durasi) + " ms)");
    console.log("  dikenali struk : " + h.isReceipt);
    console.log("  total          : " + rupiah(h.total));
    console.log("  nama toko      : " + (h.merchant ?? "-"));
    console.log("  keyakinan      : " + h.confidence + "  (disintesis adapter, modul AI tidak mengirim angka ini)");
    console.log("  versi          : " + h.aiModel + " / " + h.promptVersion);
    console.log("  tanggal beli   : " + (h.purchasedAt === null ? "null, modul tidak mengirimnya" : h.purchasedAt));
    console.log("");
  } catch (e) {
    gagal += 1;
    console.log("- " + jalur + "  (" + Math.round(performance.now() - mulai) + " ms)");
    console.log("  GAGAL: " + (e.code ?? e.name ?? "galat") + " — " + e.message);
    console.log("");
  }
}

if (lama.length > 0) {
  const urut = [...lama].sort((a, b) => a - b);
  const jumlah = urut.reduce((a, b) => a + b, 0);
  console.log("Ringkasan");
  console.log("  dikenali sebagai struk : " + dikenali + " dari " + lama.length + " yang terproses");
  if (gagal > 0) console.log("  gagal diproses         : " + gagal);
  console.log("  rata-rata              : " + Math.round(jumlah / urut.length) + " ms");
  console.log("  tercepat               : " + Math.round(urut[0]) + " ms");
  console.log("  terlambat              : " + Math.round(urut[urut.length - 1]) + " ms");
  console.log("");
  console.log("Catatan: permintaan pertama termasuk pemuatan model, jadi wajar jauh lebih lambat.");
}
