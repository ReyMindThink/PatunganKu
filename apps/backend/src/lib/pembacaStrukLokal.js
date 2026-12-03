// Klien layanan pembaca struk milik tim (YOLO + OCR + parser aturan) lewat HTTP. Pabrik murni:
// alamat, fetch, dan batas waktu disuntik, jadi dapat dites tanpa jaringan. Antarmukanya
// berupa fungsi verifikasi(buffer, mimeType) yang disuntikkan ke layanan struk.
//
// Dua perbedaan kontrak yang diselesaikan di sini:
// 1. Modul tim memutuskan struk atau bukan dengan aturan (is_struk), bukan peluang, dan tidak
//    mengirim nilai keyakinan. confidence diisi 1 saat diterima dan 0 saat ditolak, sehingga
//    ambang STRUK.MIN_CONFIDENCE tidak ikut memutuskan apa pun pada jalur ini.
// 2. Modul tim tidak membaca tanggal transaksi, jadi purchasedAt selalu null.
//
// Kegagalan layanan luar (jaringan, batas waktu, status bukan 2xx, bentuk JSON tak terduga)
// menjadi 502 upstream-error dengan pesan generik; rinciannya hanya ke log.
import { z } from "zod";
import { STRUK, STRUK_ITEM, TRANSAKSI } from "../config/constants.js";
import { HttpError } from "../utils/httpError.js";

const hasilSkema = z.object({
  versi: z.object({ deteksi: z.string().nullish(), pipeline: z.string().nullish() }).nullish(),
  is_struk: z.boolean(),
  hasil: z
    .object({
      nama_toko: z.string().nullish(),
      total: z.number().nullish(),
      subtotal: z.number().nullish(),
      selisih_dari_item: z.number().nullish(),
      items: z.array(z.object({ nama: z.string().nullish(), qty: z.number().nullish(), harga: z.number().nullish() })).nullish(),
    })
    .nullish(),
});

const teksPendek = (nilai, batas) => (typeof nilai === "string" && nilai.trim().length > 0 ? nilai.trim().slice(0, batas) : null);

// Item hasil bacaan AI: {nama, qty, harga} dengan harga = total baris. Baris yang tidak masuk akal
// (tanpa nama, harga bukan bilangan bulat rupiah) dibuang; sisanya dirapikan ke bentuk simpanan.
export function rapikanItem(daftar) {
  if (Array.isArray(daftar) === false) return [];
  const hasil = [];
  for (const b of daftar) {
    const nama = teksPendek(b.nama, STRUK_ITEM.NAMA_MAKS);
    const harga = b.harga;
    if (nama === null || Number.isInteger(harga) === false || harga < 0 || harga > TRANSAKSI.NOMINAL_MAKS) continue;
    const qty = Number.isInteger(b.qty) && b.qty >= 1 && b.qty <= STRUK_ITEM.QTY_MAKS ? b.qty : 1;
    hasil.push({ name: nama, qty, subtotal: harga });
    if (hasil.length >= STRUK_ITEM.MAKS_BARIS) break;
  }
  return hasil;
}

export function buatPembacaStrukLokal({
  baseUrl,
  fetchFn = fetch,
  timeoutMs = STRUK.PEMBACA_LOKAL_TIMEOUT_MS,
  catat = (pesan) => console.error(pesan),
}) {
  const gagal = (pesan, rincian) => {
    catat("Pembaca struk: " + rincian);
    return new HttpError(502, "upstream-error", pesan);
  };

  return async function verifikasi(buffer, mimeType) {
    if (Boolean(baseUrl) === false) throw new Error("STRUK_READER_URL belum diisi");
    const badan = new FormData();
    badan.append("file", new Blob([buffer], { type: mimeType }), "struk");

    let res;
    try {
      res = await fetchFn(baseUrl.replace(/\/+$/, "") + "/baca-struk", {
        method: "POST",
        body: badan,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      const habisWaktu = e?.name === "TimeoutError" || e?.name === "AbortError";
      throw gagal(
        habisWaktu ? "Layanan verifikasi struk tidak merespons tepat waktu." : "Layanan verifikasi struk tidak dapat dihubungi.",
        habisWaktu ? "batas waktu " + timeoutMs + " ms terlewati" : "gagal terhubung (" + (e?.name ?? "galat") + ")",
      );
    }
    if (res.ok === false) throw gagal("Layanan verifikasi struk menolak permintaan.", "HTTP " + res.status);

    let hasil;
    try {
      hasil = hasilSkema.parse(await res.json());
    } catch (e) {
      throw gagal("Hasil verifikasi struk tidak dapat dibaca.", "respons tidak sah (" + (e?.name ?? "galat") + ")");
    }

    const isi = hasil.hasil ?? null;
    const mentah = isi === null ? null : (isi.total ?? null);
    const total = Number.isInteger(mentah) && mentah > 0 && mentah <= STRUK.TOTAL_MAKS ? mentah : null;
    return {
      isReceipt: hasil.is_struk,
      total,
      confidence: hasil.is_struk ? 1 : 0,
      merchant: isi === null ? null : teksPendek(isi.nama_toko, 200),
      purchasedAt: null,
      items: isi === null ? [] : rapikanItem(isi.items),
      aiModel: teksPendek(hasil.versi?.deteksi, 60) ?? "struk-lokal",
      promptVersion: teksPendek(hasil.versi?.pipeline, 30) ?? "pipeline-?",
    };
  };
}
