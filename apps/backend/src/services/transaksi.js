// Layanan transaksi (api-contract 9.1-9.2), jalur minimum T1.7a: mode EQUAL_ALL, struk wajib
// terverifikasi saat submit. Pabrik murni: db, ledger, dan jam disuntik. Fungsi tulis menerima
// tx dari pembungkus idempotensi sehingga perubahan, share, CHARGE, dan audit satu atomik.
// ctx = { userId, groupId, role } berasal dari token dan keanggotaan, bukan dari body.
import { TRANSAKSI } from "../config/constants.js";
import { penghalangAjukan } from "../utils/aturanKomplain.js";
import { catatAudit } from "../utils/audit.js";
import { rentangBulanWib } from "../utils/bulanWib.js";
import { HttpError } from "../utils/httpError.js";
import { muatTransaksi } from "../utils/muatTransaksi.js";
import { objekApproval } from "../utils/objekApproval.js";
import { objekEkstraksiStruk } from "../utils/objekEkstraksi.js";
import { objekTransaksi } from "../utils/objekTransaksi.js";
import { pilihAturan } from "../utils/aturanPersetujuan.js";
import { bagiMerata } from "../utils/pembagian.js";
import { ambilHalaman } from "../utils/pagination.js";
import { kursorTransaksiSkema } from "../validators/transaksi.validator.js";
import { tanpaNotifikasi } from "./notifikasi.js";

const HARI_MS = 24 * 60 * 60 * 1000;
const PILIH = {
  id: true, groupId: true, payerId: true, description: true, amount: true, mode: true, status: true,
  receiptUrl: true, receiptStatus: true, version: true, expiresAt: true, createdAt: true,
  payer: { select: { id: true, name: true } },
};
const PILIH_EKSTRAKSI = {
  version: true, source: true, merchant: true, purchasedAt: true, total: true,
  confidence: true, rawJson: true, aiModel: true, promptVersion: true, createdAt: true,
};
const konflik = (pesan) => new HttpError(409, "invalid-state", pesan);

export function buatLayananTransaksi({ db, ledger, notifikasi = tanpaNotifikasi, persetujuanSemua = TRANSAKSI.PERSETUJUAN_SEMUA, sekarang = Date.now }) {
  const muat = (klien, ctx, transactionId, opsi) => muatTransaksi(klien, ctx, transactionId, { ...opsi, pilih: PILIH });

  // Detail membawa ringkasan verifikasi struk terakhir supaya admin yang mengonfirmasi tahu
  // alasan kegagalan AI dan selisih nominal, tanpa panggilan kedua.
  async function bacaDetail(klien, ctx, transactionId) {
    const t = await klien.transaction.findFirst({
      where: { id: transactionId, groupId: ctx.groupId },
      select: {
        ...PILIH,
        shares: { select: { userId: true, amount: true, consent: true, user: { select: { id: true, name: true } } }, orderBy: { userId: "asc" } },
        // Hanya bacaan AI: versi suntingan penalang (source PAYER) tidak boleh menutup alasan
        // kegagalan AI yang perlu dibaca admin saat mengonfirmasi.
        extractions: { where: { source: "AI" }, select: PILIH_EKSTRAKSI, orderBy: { version: "desc" }, take: 1 },
      },
    });
    const terakhir = (t.extractions ?? [])[0] ?? null;
    // Layar tahu lebih dulu apakah pemanggil boleh mengomplain (dan alasannya), supaya tombolnya
    // tidak mengantar pengguna mengetik komplain yang pasti ditolak server.
    let komplain = { allowed: false, reason: null };
    if (t.status === "ACTIVE") {
      const ikut = await klien.approvalVote.findFirst({
        where: { userId: ctx.userId, approval: { subjectType: "TRANSACTION", subjectId: transactionId, groupId: ctx.groupId } },
        select: { id: true },
      });
      const bagian = (t.shares ?? []).some((s) => s.userId === ctx.userId && s.amount > 0);
      const h = penghalangAjukan({ transaksi: t, userId: ctx.userId, punyaBagian: bagian, ikutMengonfirmasi: ikut !== null });
      komplain = { allowed: h === null, reason: h === null ? null : h.message };
    }
    return { ...objekTransaksi(t, ctx, { rinci: true }), receipt: objekEkstraksiStruk(terakhir, t.amount), complaint: komplain };
  }

  const tidakValid = (field, pesan) => new HttpError(400, "validation-failed", "Data yang dikirim tidak valid.", [{ field, message: pesan }]);
  const jumlahBagian = (daftar) => daftar.reduce((a, p) => a + p.amount, 0);

  // Mode CUSTOM: bagian peserta disimpan sebagai draf di TransactionShare (consent PENDING) dan hanya
  // peserta yang masih anggota ACTIVE yang sah. Pembagian lama diganti seluruhnya.
  async function tulisPeserta(tx, ctx, transactionId, peserta) {
    const aktif = await tx.groupMember.findMany({ where: { groupId: ctx.groupId, status: "ACTIVE" }, select: { userId: true } });
    const sah = new Set(aktif.map((a) => a.userId));
    if (peserta.every((p) => sah.has(p.userId)) === false) throw tidakValid("participants", "Semua peserta harus anggota aktif grup ini.");
    await tx.transactionShare.deleteMany({ where: { transactionId } });
    for (const p of peserta) await tx.transactionShare.create({ data: { transactionId, userId: p.userId, amount: p.amount } });
  }

  async function buat(tx, ctx, { description, amount, mode, participants }) {
    const t = await tx.transaction.create({ data: { groupId: ctx.groupId, payerId: ctx.userId, description, amount, mode }, select: PILIH });
    if (mode === "CUSTOM") {
      await tulisPeserta(tx, ctx, t.id, participants);
      return bacaDetail(tx, ctx, t.id);
    }
    return objekTransaksi({ ...t, shares: [] }, ctx, { rinci: true });
  }

  async function ubah(tx, ctx, transactionId, perubahan) {
    const t = await muat(tx, ctx, transactionId, { tulis: true });
    if (t.status === "DRAFT") {
      const { participants, ...kolom } = perubahan;
      const modeBaru = kolom.mode ?? t.mode;
      const nominalBaru = Number.isInteger(kolom.amount) ? kolom.amount : t.amount;
      if (modeBaru === "CUSTOM") {
        if (participants === undefined && t.mode !== "CUSTOM") throw tidakValid("participants", "Wajib diisi untuk mode CUSTOM.");
        if (participants !== undefined && jumlahBagian(participants) !== nominalBaru) throw tidakValid("participants", "Jumlah bagian peserta harus sama dengan nominal.");
      } else if (participants !== undefined) {
        throw tidakValid("participants", "Hanya untuk mode CUSTOM.");
      }
      // Pembayar boleh mengoreksi nominal hasil baca AI: status verifikasi struk tidak direset. Selisih
      // nominal dengan total struk dibaca admin saat mengonfirmasi (peringatan amount-differs).
      if (Object.keys(kolom).length > 0) {
        const hasil = await tx.transaction.updateMany({ where: { id: transactionId, groupId: ctx.groupId, payerId: ctx.userId, status: "DRAFT" }, data: kolom });
        if (hasil.count === 0) throw konflik("Transaksi sudah tidak berstatus DRAFT.");
      }
      if (modeBaru === "CUSTOM" && participants !== undefined) await tulisPeserta(tx, ctx, transactionId, participants);
      if (modeBaru !== "CUSTOM" && t.mode === "CUSTOM") await tx.transactionShare.deleteMany({ where: { transactionId } });
      return bacaDetail(tx, ctx, transactionId);
    }
    throw konflik("Hanya transaksi berstatus DRAFT yang dapat diubah.");
  }

  async function hapus(tx, ctx, transactionId) {
    const t = await muat(tx, ctx, transactionId, { tulis: true });
    if ((t.status === "DRAFT") === false) throw konflik("Hanya transaksi berstatus DRAFT yang dapat dihapus.");
    // Hasil ekstraksi struk tambah-saja (tidak dapat dihapus), jadi draft yang sudah punya tidak dihapus fisik.
    const ekstraksi = await tx.receiptExtraction.count({ where: { transactionId } });
    if (ekstraksi > 0) throw konflik("Draft dengan hasil verifikasi struk tidak dapat dihapus.");
    // Draf CUSTOM menyimpan bagian peserta; baris itu dihapus lebih dulu (kunci asing).
    if (t.mode === "CUSTOM") await tx.transactionShare.deleteMany({ where: { transactionId } });
    const hasil = await tx.transaction.deleteMany({ where: { id: transactionId, groupId: ctx.groupId, payerId: ctx.userId, status: "DRAFT" } });
    if (hasil.count === 0) throw konflik("Transaksi sudah tidak berstatus DRAFT.");
  }

  async function daftar(ctx, { limit, cursor, month, status, mode, payerId }) {
    const where = { groupId: ctx.groupId };
    if (status === "DRAFT") {
      where.status = "DRAFT";
      where.payerId = ctx.userId;
    } else {
      where.status = status ?? { not: "DRAFT" };
      if (Number.isInteger(payerId)) where.payerId = payerId;
    }
    if (typeof mode === "string") where.mode = mode;
    if (typeof month === "string") {
      const { dari, sampai } = rentangBulanWib(month);
      where.createdAt = { gte: dari, lt: sampai };
    }
    const hasil = await ambilHalaman({
      limit,
      kursor: cursor,
      skemaKursor: kursorTransaksiSkema,
      ambil: ({ take, kursor }) =>
        db.transaction.findMany({
          where: kursor === null ? where : { ...where, AND: [{ OR: [{ createdAt: { lt: new Date(kursor.t) } }, { createdAt: new Date(kursor.t), id: { lt: kursor.id } }] }] },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take,
          select: { ...PILIH, shares: { where: { userId: ctx.userId }, select: { userId: true, amount: true, consent: true } }, _count: { select: { shares: true } } },
        }),
      buatKursor: (t) => ({ t: t.createdAt.toISOString(), id: t.id }),
    });
    return { data: hasil.data.map((t) => objekTransaksi({ ...t, jumlahShare: t._count.shares }, ctx)), nextCursor: hasil.nextCursor, hasMore: hasil.hasMore };
  }

  async function detail(ctx, transactionId) {
    await muat(db, ctx, transactionId);
    return bacaDetail(db, ctx, transactionId);
  }

  // Submit: DRAFT menjadi PENDING_APPROVAL dengan Approval (alur baru: semua transaksi menunggu admin,
  // juga yang struknya VERIFIED). Dengan persetujuanSemua false (perilaku lama) struk VERIFIED langsung
  // ACTIVE dan CHARGE ditulis. Klaim status dilakukan lebih dulu
  // supaya submit serentak: satu menang, yang lain 409 tanpa menulis apa pun.
  async function submit(tx, ctx, transactionId) {
    const t = await muat(tx, ctx, transactionId, { tulis: true });
    if ((t.status === "DRAFT") === false) throw konflik("Transaksi ini sudah dikirim.");
    if (TRANSAKSI.MODE_DIDUKUNG.includes(t.mode) === false) throw new HttpError(400, "validation-failed", "Data yang dikirim tidak valid.", [{ field: "mode", message: "Mode ini belum didukung." }]);
    if (Boolean(t.receiptUrl) === false) throw new HttpError(400, "validation-failed", "Data yang dikirim tidak valid.", [{ field: "receipt", message: "Foto struk wajib diunggah dan diverifikasi sebelum dikirim." }]);
    if (t.receiptStatus === "PENDING") throw konflik("Verifikasi struk belum dijalankan.");

    // K26: penalang wajib punya minimal satu metode pembayaran aktif (jenis apa pun, termasuk tunai)
    // supaya penerima pelunasan tahu ke mana membayar. Dibaca tanpa kunci: menonaktifkan metode
    // terakhir sudah dikunci di layanan metode, dan submit hanya membaca.
    const metodeAktif = await tx.paymentMethod.count({ where: { userId: ctx.userId, isActive: true } });
    if (metodeAktif === 0) throw new HttpError(409, "payment-method-required", "Tambahkan minimal satu metode pembayaran aktif sebelum mengirim transaksi.");

    // Alur baru: semua transaksi menunggu konfirmasi admin, termasuk yang struknya lolos AI.
    const aktif = t.receiptStatus === "VERIFIED" && persetujuanSemua === false;
    const status = aktif ? "ACTIVE" : "PENDING_APPROVAL";
    const kedaluwarsa = aktif ? null : new Date(sekarang() + TRANSAKSI.KEDALUWARSA_HARI * HARI_MS);
    const klaim = await tx.transaction.updateMany({
      where: { id: transactionId, groupId: ctx.groupId, payerId: ctx.userId, status: "DRAFT" },
      data: { status, expiresAt: kedaluwarsa },
    });
    if (klaim.count === 0) throw konflik("Transaksi ini sudah dikirim.");

    const anggota = await tx.groupMember.findMany({ where: { groupId: ctx.groupId, status: "ACTIVE" }, select: { userId: true, role: true } });
    // CUSTOM: bagian sudah tersimpan sebagai draf. Diperiksa ulang di sini karena nominal dan anggota
    // dapat berubah sejak draf ditulis. Galat di sini membatalkan seluruh transaksi database (klaim ikut batal).
    let bagian;
    if (t.mode === "CUSTOM") {
      const draf = await tx.transactionShare.findMany({ where: { transactionId }, select: { userId: true, amount: true }, orderBy: { userId: "asc" } });
      if (draf.length === 0) throw tidakValid("participants", "Bagian peserta belum diisi.");
      if (jumlahBagian(draf) !== t.amount) throw tidakValid("participants", "Jumlah bagian peserta harus sama dengan nominal.");
      const sah = new Set(anggota.map((a) => a.userId));
      if (draf.every((d) => sah.has(d.userId)) === false) throw tidakValid("participants", "Ada peserta yang sudah bukan anggota aktif grup ini.");
      bagian = draf.map((d) => ({ userId: d.userId, amount: d.amount }));
    } else {
      bagian = bagiMerata(t.amount, anggota.map((a) => a.userId));
    }


    // Struk FAILED atau NEEDS_REVIEW: pilih aturan persetujuan (T1.8). Tanpa pemilih sama
    // sekali (mis. grup satu anggota) transaksi langsung berlaku dan dicatat di audit.
    let statusAkhir = status;
    let barisApproval = null;
    let tanpaPemilih = false;
    if (aktif === false) {
      const aturan = pilihAturan({ pengajuId: ctx.userId, pengajuRole: ctx.role, anggota });
      if (aturan === null) {
        const langsung = await tx.transaction.updateMany({
          where: { id: transactionId, groupId: ctx.groupId, payerId: ctx.userId, status: "PENDING_APPROVAL" },
          data: { status: "ACTIVE", expiresAt: null },
        });
        if (langsung.count === 0) throw konflik("Transaksi ini sudah dikirim.");
        statusAkhir = "ACTIVE";
        tanpaPemilih = true;
      } else {
        barisApproval = await tx.approval.create({
          data: { groupId: ctx.groupId, subjectType: "TRANSACTION", subjectId: transactionId, rule: aturan.rule, requestedBy: ctx.userId, eligibleCount: aturan.eligibleCount, required: aturan.required, expiresAt: kedaluwarsa },
          select: { id: true, groupId: true, subjectType: true, subjectId: true, rule: true, requestedBy: true, eligibleCount: true, required: true, status: true, expiresAt: true, decidedAt: true, createdAt: true },
        });
      }
    }

    if (t.mode === "CUSTOM") {
      await tx.transactionShare.updateMany({ where: { transactionId }, data: { consent: "ACCEPTED", consentAt: new Date(sekarang()) } });
    } else {
      for (const b of bagian) {
        await tx.transactionShare.create({ data: { transactionId, userId: b.userId, amount: b.amount, consent: "ACCEPTED", consentAt: new Date(sekarang()) } });
      }
    }
    if (statusAkhir === "ACTIVE") {
      await ledger.catatTanggungan(tx, { groupId: ctx.groupId, transactionId, penalangId: ctx.userId, bagian, kategori: "GROUP", createdBy: ctx.userId });
    }
    const nilaiAudit = { status: statusAkhir, amount: t.amount, mode: t.mode, receiptStatus: t.receiptStatus, participantCount: bagian.length };
    if (barisApproval === null) {
      if (tanpaPemilih) nilaiAudit.approval = "NO_VOTERS";
    } else {
      nilaiAudit.approvalId = barisApproval.id;
      nilaiAudit.approvalRule = barisApproval.rule;
    }
    await catatAudit(tx, {
      groupId: ctx.groupId, actorId: ctx.userId, transactionId, entity: "Transaction", entityId: transactionId, action: "TRANSACTION_SUBMIT",
      newValue: nilaiAudit,
    });
    // Pemberitahuan ke grup: admin diminta mengonfirmasi, atau (tanpa pemilih) seluruh anggota diberi tahu.
    const lainnya = anggota.filter((a) => a.userId !== ctx.userId);
    if (barisApproval !== null) {
      const admin = lainnya.filter((a) => a.role === "OWNER" || a.role === "ADMIN").map((a) => a.userId);
      await notifikasi.buat(tx, { userIds: admin, groupId: ctx.groupId, type: "APPROVAL_REQUEST", payload: { transactionId, approvalId: barisApproval.id, amount: t.amount, payerId: ctx.userId, payerName: t.payer.name } });
    } else if (statusAkhir === "ACTIVE") {
      await notifikasi.buat(tx, { userIds: lainnya.map((a) => a.userId), groupId: ctx.groupId, type: "TRANSACTION_ACTIVE", payload: { transactionId, amount: t.amount, payerId: ctx.userId, payerName: t.payer.name } });
    }
    const approval =
      barisApproval === null
        ? null
        : objekApproval(
            { ...barisApproval, requester: { id: t.payer.id, name: t.payer.name }, votes: [] },
            { id: transactionId, description: t.description, amount: t.amount, mode: t.mode, receiptStatus: t.receiptStatus },
            ctx,
            sekarang(),
          );
    return { transaction: await bacaDetail(tx, ctx, transactionId), approval };
  }

  return { buat, ubah, hapus, daftar, detail, submit, bacaDetail };
}
