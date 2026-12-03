// Layanan struk (api-contract 9.3): unggah dan verifikasi. Pabrik murni: penyimpanan blob,
// pemverifikasi (layanan pembaca struk), dan pembaca transaksi disuntik; fungsi menerima tx dari pembungkus
// idempotensi. Panggilan ke layanan luar dilakukan SEBELUM penulisan apa pun di transaksi itu,
// jadi tidak menahan kunci baris. Klaim baris transaksi mendahului penulisan ekstraksi karena
// (transactionId, version) unik: yang kedua menunggu yang pertama commit lalu membaca versi terbaru.
import { STRUK } from "../config/constants.js";
import { HttpError } from "../utils/httpError.js";
import { detectImageType } from "../utils/imageType.js";
import { putuskanStruk } from "../utils/keputusanStruk.js";
import { muatTransaksi } from "../utils/muatTransaksi.js";
import { fingerprintStruk, sha256Hex } from "../utils/sidikStruk.js";

const PILIH = { id: true, groupId: true, payerId: true, amount: true, status: true, receiptUrl: true, receiptStatus: true, imageSha256: true };
const konflik = (pesan) => new HttpError(409, "invalid-state", pesan);
const hulu = (pesan) => new HttpError(502, "upstream-error", pesan);

// Tipe yang kita unggah sendiri; selain itu blob dilayani sebagai octet-stream supaya browser
// tidak menebak-nebak isinya.
const TIPE_GAMBAR = ["image/jpeg", "image/png", "image/webp"];
const PILIH_BARANG = { id: true, name: true, qty: true, unitPrice: true, subtotal: true };
const PILIH_EKSTRAKSI_BARANG = { id: true, version: true, source: true, createdAt: true, items: { select: PILIH_BARANG, orderBy: { id: "asc" } } };

// unitPrice hanya pelengkap: yang menentukan adalah subtotal (total baris), sama seperti keluaran
// modul AI. Bila pemanggil tidak mengirimnya, diisi hasil bagi yang pas, selain itu 0.
const hargaSatuan = (b) => (Number.isInteger(b.unitPrice) ? b.unitPrice : (b.subtotal % b.qty === 0 ? b.subtotal / b.qty : 0));

// amount adalah nominal transaksi, dan itulah angka yang menentukan. Jumlah harga baris boleh
// berbeda darinya: selisihnya adalah pajak, biaya layanan, atau diskon, bukan kesalahan.
function objekBarang(e, amount) {
  const items = e === null || e === undefined ? [] : e.items;
  const itemsTotal = items.reduce((jumlah, b) => jumlah + b.subtotal, 0);
  return {
    source: e === null || e === undefined ? null : e.source,
    version: e === null || e === undefined ? null : e.version,
    savedAt: e === null || e === undefined ? null : e.createdAt,
    items,
    itemsTotal,
    amount,
    difference: amount - itemsTotal,
  };
}

export function buatLayananStruk({ db = null, penyimpanan, pemverif, bacaTransaksi }) {
  async function unggah(tx, ctx, transactionId, { buffer }) {
    const t = await muatTransaksi(tx, ctx, transactionId, { tulis: true, pilih: PILIH });
    if ((t.status === "DRAFT") === false) throw konflik("Struk hanya dapat diunggah pada transaksi DRAFT.");
    const tipe = detectImageType(buffer);
    if (tipe === null) throw new HttpError(415, "unsupported-media-type", "Format gambar harus JPEG, PNG, atau WebP.");
    if (buffer.length > STRUK.UKURAN_MAKS) throw new HttpError(413, "payload-too-large", "Ukuran berkas maksimal 5 MB.");

    const sha = sha256Hex(buffer);
    const kembar = await tx.transaction.findFirst({
      where: { groupId: ctx.groupId, imageSha256: sha, status: { in: STRUK.STATUS_DUPLIKAT }, id: { not: transactionId } },
      select: { id: true },
    });
    if (kembar) {
      throw new HttpError(409, "duplicate-receipt", "Gambar struk ini sudah dipakai pada transaksi lain di grup.", undefined, { existingTransactionId: kembar.id });
    }

    const nama = await penyimpanan.simpan(buffer, tipe);
    try {
      const hasil = await tx.transaction.updateMany({
        where: { id: transactionId, groupId: ctx.groupId, payerId: ctx.userId, status: "DRAFT" },
        data: { receiptUrl: nama, imageSha256: sha, receiptStatus: "PENDING", fingerprint: null },
      });
      if (hasil.count === 0) throw konflik("Transaksi sudah tidak berstatus DRAFT.");
    } catch (e) {
      try {
        await penyimpanan.hapus(nama);
      } catch {
        // Sisa blob dibersihkan job pembersih (Tahap 4); galat asli lebih penting.
      }
      throw e;
    }
    return bacaTransaksi(tx, ctx, transactionId);
  }

  async function verifikasi(tx, ctx, transactionId) {
    const t = await muatTransaksi(tx, ctx, transactionId, { tulis: true, pilih: PILIH });
    if ((t.status === "DRAFT") === false) throw konflik("Struk hanya dapat diverifikasi pada transaksi DRAFT.");
    if (Boolean(t.receiptUrl) === false) throw konflik("Struk belum diunggah.");

    let buffer;
    try {
      buffer = await penyimpanan.baca(t.receiptUrl);
    } catch {
      throw hulu("Penyimpanan struk tidak tersedia.");
    }
    const tipe = detectImageType(buffer);
    if (tipe === null) throw hulu("Berkas struk tidak dapat dibaca.");
    const hasil = await pemverif(buffer, tipe);

    const fingerprint = fingerprintStruk({ merchant: hasil.merchant, purchasedAt: hasil.purchasedAt, total: hasil.total });
    const mirip =
      fingerprint === null
        ? null
        : await tx.transaction.findFirst({
            where: { groupId: ctx.groupId, fingerprint, status: { in: STRUK.STATUS_DUPLIKAT }, id: { not: transactionId } },
            select: { id: true },
          });
    const keputusan = putuskanStruk({ hasil, nominal: t.amount, duplikatId: mirip ? mirip.id : null });

    const klaim = await tx.transaction.updateMany({
      where: { id: transactionId, groupId: ctx.groupId, payerId: ctx.userId, status: "DRAFT", imageSha256: t.imageSha256 },
      data: { receiptStatus: keputusan.status, fingerprint },
    });
    if (klaim.count === 0) throw konflik("Struk atau status transaksi berubah selama verifikasi.");

    const terakhir = await tx.receiptExtraction.findFirst({ where: { transactionId }, orderBy: { version: "desc" }, select: { version: true } });
    await tx.receiptExtraction.create({
      data: {
        transactionId,
        version: (terakhir ? terakhir.version : 0) + 1,
        source: "AI",
        createdBy: ctx.userId,
        merchant: hasil.merchant,
        purchasedAt: hasil.purchasedAt,
        total: hasil.total,
        confidence: hasil.confidence,
        rawJson: JSON.stringify({
          isReceipt: hasil.isReceipt, total: hasil.total, confidence: hasil.confidence, merchant: hasil.merchant,
          purchasedAt: hasil.purchasedAt ? hasil.purchasedAt.toISOString() : null, decision: { status: keputusan.status, reason: keputusan.reason },
        }),
        aiModel: hasil.aiModel,
        promptVersion: hasil.promptVersion,
        // Daftar barang bacaan AI disimpan di versi ini supaya layar periksa dapat menampilkannya;
        // suntingan penalang tetap menang karena tersimpan sebagai versi PAYER yang lebih baru.
        ...(Array.isArray(hasil.items) && hasil.items.length > 0
          ? { items: { create: hasil.items.map((b) => ({ name: b.name, qty: b.qty, unitPrice: hargaSatuan(b), subtotal: b.subtotal })) } }
          : {}),
      },
    });
    return { transaction: await bacaTransaksi(tx, ctx, transactionId), decision: keputusan, detected: { total: hasil.total, confidence: hasil.confidence } };
  }

  // Daftar barang hasil suntingan penalang disimpan sebagai versi ekstraksi baru bersumber PAYER.
  // Bacaan AI yang asli tetap utuh sebagai versi sebelumnya, sehingga admin yang mengonfirmasi dapat
  // membandingkan apa yang dibaca AI dengan apa yang diubah penalang. Tidak ada baris audit
  // tersendiri: ekstraksi itu sendiri tambah-saja dan sudah membawa createdBy serta waktunya.
  async function simpanBarang(tx, ctx, transactionId, { items, merchant }) {
    const t = await muatTransaksi(tx, ctx, transactionId, { tulis: true, pilih: PILIH });
    if ((t.status === "DRAFT") === false) throw konflik("Daftar barang hanya dapat diubah selama transaksi masih DRAFT.");
    const terakhir = await tx.receiptExtraction.findFirst({
      where: { transactionId },
      orderBy: { version: "desc" },
      select: { version: true, merchant: true },
    });
    const jumlahBaris = items.reduce((jumlah, b) => jumlah + b.subtotal, 0);
    const e = await tx.receiptExtraction.create({
      data: {
        transactionId,
        version: (terakhir === null ? 0 : terakhir.version) + 1,
        source: "PAYER",
        createdBy: ctx.userId,
        merchant: merchant === undefined ? (terakhir === null ? null : terakhir.merchant) : merchant,
        total: t.amount,
        arithmeticOk: jumlahBaris === t.amount,
        items: { create: items.map((b) => ({ name: b.name, qty: b.qty, unitPrice: hargaSatuan(b), subtotal: b.subtotal })) },
      },
      select: PILIH_EKSTRAKSI_BARANG,
    });
    return objekBarang(e, t.amount);
  }

  // Suntingan penalang selalu menang atas bacaan AI, termasuk ketika ia mengosongkan daftarnya.
  // Aturan siapa boleh membaca mengikuti muatTransaksi: draf hanya penalangnya, selain itu anggota.
  async function barang(ctx, transactionId) {
    if (db === null) throw new Error("layanan struk: db belum disuntikkan");
    const t = await muatTransaksi(db, ctx, transactionId, { pilih: PILIH });
    const suntingan = await db.receiptExtraction.findFirst({
      where: { transactionId, source: "PAYER" },
      orderBy: { version: "desc" },
      select: PILIH_EKSTRAKSI_BARANG,
    });
    const dipakai =
      suntingan ??
      (await db.receiptExtraction.findFirst({
        where: { transactionId, items: { some: {} } },
        orderBy: { version: "desc" },
        select: PILIH_EKSTRAKSI_BARANG,
      }));
    return objekBarang(dipakai, t.amount);
  }

  // Foto struk untuk riwayat, layar konfirmasi admin, dan layar komplain. Aturan siapa boleh
  // melihat mengikuti muatTransaksi: draf hanya penalangnya, transaksi lain seluruh anggota.
  // Alamat blob tidak pernah keluar dari backend; yang dikirim hanya isinya.
  async function foto(ctx, transactionId) {
    if (db === null) throw new Error("layanan struk: db belum disuntikkan");
    const t = await muatTransaksi(db, ctx, transactionId, { pilih: PILIH });
    if (t.receiptUrl === null) throw new HttpError(404, "not-found", "Transaksi ini belum memiliki foto struk.");
    let isi;
    try {
      isi = await penyimpanan.unduh(t.receiptUrl);
    } catch (e) {
      if (Boolean(e) && e.statusCode === 404) throw new HttpError(404, "not-found", "Berkas foto struk tidak ditemukan.");
      throw e;
    }
    return { buffer: isi.buffer, tipe: TIPE_GAMBAR.includes(isi.tipe) ? isi.tipe : "application/octet-stream" };
  }

  return { unggah, verifikasi, simpanBarang, barang, foto };
}
