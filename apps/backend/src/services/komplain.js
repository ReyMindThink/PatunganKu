// Layanan komplain transaksi (K57). Pabrik murni: db, ledger, dan notifikasi disuntik. Fungsi tulis
// menerima tx dari pembungkus idempotensi sehingga komplain, riwayat, perubahan ledger, dan
// notifikasi ter-commit atau batal bersama.
//
// Dua aturan yang perlu diingat saat membaca kode ini:
// 1. Ledger tambah-saja, jadi komplain yang diterima tidak mengubah entri lama. Transaksi
//    diturunkan ke TAKEN_DOWN dan tanggungannya dibalik dengan entri REVERSAL. Bila sebagian
//    utang sudah dilunasi, pelunasannya tetap berdiri, sehingga saldo pembayar berbalik menjadi
//    piutang: itu memang utang penalang untuk mengembalikan uang.
//    Bila admin menyertakan koreksi (nominal, deskripsi, atau pembagian baru), transaksi tetap
//    ACTIVE: tanggungan lama dibalik dengan REVERSAL, lalu CHARGE baru ditulis sesuai koreksi.
// 2. Isi komplain tidak pernah masuk muatan notifikasi; penerima membukanya lewat endpoint ini.
import { GROUP_ROLE } from "../config/constants.js";
import { catatAudit } from "../utils/audit.js";
import { HttpError } from "../utils/httpError.js";
import { bagiMerata } from "../utils/pembagian.js";
import { ambilHalaman } from "../utils/pagination.js";
import { kursorTransaksiSkema } from "../validators/transaksi.validator.js";
import { tanpaNotifikasi } from "./notifikasi.js";

const PILIH_TRANSAKSI = { id: true, groupId: true, payerId: true, status: true, description: true, amount: true };
const PILIH = {
  id: true, transactionId: true, status: true, message: true, decisionNote: true, decidedAt: true, createdAt: true,
  user: { select: { id: true, name: true } },
  decider: { select: { id: true, name: true } },
  transaction: { select: { id: true, description: true, amount: true, status: true, payer: { select: { id: true, name: true } } } },
};
const konflik = (pesan) => new HttpError(409, "invalid-state", pesan);
const adalahAdmin = (role) => role === GROUP_ROLE.OWNER || role === GROUP_ROLE.ADMIN;

const objek = (k) => ({
  id: k.id,
  transaction: { id: k.transaction.id, description: k.transaction.description, amount: k.transaction.amount, status: k.transaction.status, payer: k.transaction.payer },
  by: k.user,
  message: k.message,
  status: k.status,
  decidedBy: k.decider ?? null,
  decidedAt: k.decidedAt ?? null,
  decisionNote: k.decisionNote ?? null,
  createdAt: k.createdAt,
});

export function buatLayananKomplain({ db, ledger, notifikasi = tanpaNotifikasi, sekarang = Date.now }) {
  const waktu = () => new Date(sekarang());

  const anggotaLain = async (tx, groupId, kecualiUserId) => {
    const baris = await tx.groupMember.findMany({ where: { groupId, status: "ACTIVE" }, select: { userId: true } });
    return baris.map((b) => b.userId).filter((id) => id !== kecualiUserId);
  };

  // Setiap anggota aktif boleh komplain, bukan hanya yang ditagih: anggota yang justru terlewat
  // dari pembagian juga perlu jalan untuk melapor. Pengecualian: anggota yang ikut memberi suara
  // pada persetujuan struk ini (admin yang mengonfirmasi) tidak mengomplain keputusannya sendiri.
  async function ajukan(tx, ctx, transactionId, { message }) {
    const t = await tx.transaction.findFirst({ where: { id: transactionId, groupId: ctx.groupId }, select: PILIH_TRANSAKSI });
    if (t === null) throw new HttpError(404, "not-found", "Transaksi tidak ditemukan.");
    if (t.status !== "ACTIVE") throw konflik("Hanya transaksi yang sudah dikonfirmasi admin yang dapat dikomplain.");
    const ikutMengonfirmasi = await tx.approvalVote.findFirst({
      where: { userId: ctx.userId, approval: { subjectType: "TRANSACTION", subjectId: transactionId, groupId: ctx.groupId } },
      select: { id: true },
    });
    if (ikutMengonfirmasi !== null) {
      throw new HttpError(409, "confirmer-cannot-complain", "Anda ikut mengonfirmasi struk ini, jadi tidak dapat mengomplainnya.");
    }
    const terbuka = await tx.complaint.findFirst({ where: { transactionId, userId: ctx.userId, status: "OPEN" }, select: { id: true } });
    if (terbuka !== null) throw konflik("Komplain Anda atas transaksi ini masih menunggu keputusan admin.");

    const dibuat = await tx.complaint.create({
      data: { groupId: ctx.groupId, transactionId, userId: ctx.userId, message },
      select: { id: true },
    });
    await catatAudit(tx, {
      groupId: ctx.groupId,
      actorId: ctx.userId,
      transactionId,
      entity: "Complaint",
      entityId: dibuat.id,
      action: "COMPLAINT_FILE",
      newValue: { transactionId },
    });
    await notifikasi.buat(tx, {
      userIds: await anggotaLain(tx, ctx.groupId, ctx.userId),
      groupId: ctx.groupId,
      type: "COMPLAINT_FILED",
      payload: { complaintId: dibuat.id, transactionId, byUserId: ctx.userId },
    });
    const k = await tx.complaint.findUnique({ where: { id: dibuat.id }, select: PILIH });
    return objek(k);
  }

  // Admin melihat seluruh komplain grup; anggota biasa hanya miliknya sendiri.
  async function daftar(ctx, { status, limit, cursor }) {
    const where = { groupId: ctx.groupId };
    if (adalahAdmin(ctx.role) === false) where.userId = ctx.userId;
    if (typeof status === "string") where.status = status;
    const hasil = await ambilHalaman({
      limit,
      kursor: cursor,
      skemaKursor: kursorTransaksiSkema,
      ambil: ({ take, kursor }) =>
        db.complaint.findMany({
          where: kursor === null ? where : { AND: [where, { OR: [{ createdAt: { lt: new Date(kursor.t) } }, { createdAt: new Date(kursor.t), id: { lt: kursor.id } }] }] },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take,
          select: PILIH,
        }),
      buatKursor: (k) => ({ t: k.createdAt.toISOString(), id: k.id }),
    });
    return { data: hasil.data.map(objek), nextCursor: hasil.nextCursor, hasMore: hasil.hasMore };
  }

  async function detail(ctx, complaintId) {
    const k = await db.complaint.findFirst({ where: { id: complaintId, groupId: ctx.groupId }, select: PILIH });
    if (k === null) throw new HttpError(404, "not-found", "Komplain tidak ditemukan.");
    if (adalahAdmin(ctx.role) === false && k.user.id !== ctx.userId) throw new HttpError(403, "forbidden", "Anda hanya dapat melihat komplain milik Anda sendiri.");
    return objek(k);
  }

  // Penalang tidak memutuskan komplain atas transaksinya sendiri selama masih ada admin lain yang
  // aktif. Bila dia satu-satunya admin, keputusannya tetap dijalankan agar komplain tidak macet,
  // tetapi ditandai selfDecided di riwayat.
  async function adminLainAda(tx, groupId, kecualiUserId) {
    const lain = await tx.groupMember.count({
      where: { groupId, status: "ACTIVE", role: { in: [GROUP_ROLE.OWNER, GROUP_ROLE.ADMIN] }, userId: { not: kecualiUserId } },
    });
    return lain > 0;
  }

  // Koreksi transaksi aktif: hitung pembagian baru, balik tanggungan lama, tulis tanggungan baru.
  // Pelunasan yang sudah terkonfirmasi tetap berdiri; selisihnya terlihat di saldo pasangan.
  async function koreksi(tx, ctx, transactionId, perubahan) {
    const t = await tx.transaction.findFirst({
      where: { id: transactionId, groupId: ctx.groupId },
      select: { id: true, payerId: true, status: true, amount: true, description: true, mode: true, shares: { select: { userId: true, amount: true }, orderBy: { userId: "asc" } } },
    });
    if (t === null || t.status !== "ACTIVE") throw konflik("Status transaksi sudah berubah. Muat ulang lalu coba lagi.");
    const tidakValid = (field, pesan) => new HttpError(400, "validation-failed", "Data yang dikirim tidak valid.", [{ field, message: pesan }]);
    const aktif = await tx.groupMember.findMany({ where: { groupId: ctx.groupId, status: "ACTIVE" }, select: { userId: true } });
    const sah = new Set(aktif.map((a) => a.userId));
    const nominal = perubahan.amount ?? t.amount;
    const deskripsi = perubahan.description ?? t.description;

    let mode = t.mode;
    let bagian;
    if (perubahan.participants !== undefined) {
      if (perubahan.participants.reduce((a, p) => a + p.amount, 0) !== nominal) throw tidakValid("participants", "Jumlah bagian peserta harus sama dengan nominal.");
      if (perubahan.participants.every((p) => sah.has(p.userId)) === false) throw tidakValid("participants", "Semua peserta harus anggota aktif grup ini.");
      mode = "CUSTOM";
      bagian = perubahan.participants.map((p) => ({ userId: p.userId, amount: p.amount }));
    } else if (t.mode === "CUSTOM") {
      if (nominal !== t.amount) throw tidakValid("participants", "Nominal berubah pada transaksi CUSTOM: bagian peserta wajib diisi ulang.");
      bagian = t.shares.map((s) => ({ userId: s.userId, amount: s.amount }));
    } else {
      // Pembagian rata di antara peserta semula yang masih aktif (bukan seluruh grup, supaya anggota
      // yang bergabung setelah transaksi tidak tiba-tiba ikut ditagih).
      const peserta = t.shares.map((s) => s.userId).filter((id) => sah.has(id));
      if (peserta.length === 0) throw konflik("Tidak ada peserta aktif untuk dibagi. Turunkan transaksi tanpa koreksi.");
      bagian = bagiMerata(nominal, peserta);
    }

    const sama =
      nominal === t.amount && deskripsi === t.description && mode === t.mode &&
      bagian.length === t.shares.length && bagian.every((b, i) => {
        const lama = [...t.shares].sort((x, y) => x.userId - y.userId)[i];
        return lama.userId === b.userId && lama.amount === b.amount;
      });
    if (sama) throw tidakValid("correction", "Koreksi tidak mengubah apa pun.");

    const ubah = await tx.transaction.updateMany({
      where: { id: transactionId, groupId: ctx.groupId, status: "ACTIVE" },
      data: { amount: nominal, description: deskripsi, mode, version: { increment: 1 } },
    });
    if (ubah.count !== 1) throw konflik("Status transaksi sudah berubah. Muat ulang lalu coba lagi.");
    await ledger.balikTanggungan(tx, { groupId: ctx.groupId, transactionId, createdBy: ctx.userId });
    await tx.transactionShare.deleteMany({ where: { transactionId } });
    const kini = waktu();
    for (const b of [...bagian].sort((x, y) => x.userId - y.userId)) {
      await tx.transactionShare.create({ data: { transactionId, userId: b.userId, amount: b.amount, consent: "ACCEPTED", consentAt: kini } });
    }
    await ledger.catatTanggungan(tx, { groupId: ctx.groupId, transactionId, penalangId: t.payerId, bagian, kategori: "GROUP", createdBy: ctx.userId });
    return { sebelum: { amount: t.amount, description: t.description, mode: t.mode }, sesudah: { amount: nominal, description: deskripsi, mode, participantCount: bagian.length } };
  }

  async function putuskan(tx, ctx, complaintId, { decision, reason, correction }) {
    if (adalahAdmin(ctx.role) === false) throw new HttpError(403, "forbidden", "Aksi ini membutuhkan peran OWNER atau ADMIN.");
    const k = await tx.complaint.findFirst({
      where: { id: complaintId, groupId: ctx.groupId },
      select: { id: true, status: true, userId: true, transactionId: true, transaction: { select: PILIH_TRANSAKSI } },
    });
    if (k === null) throw new HttpError(404, "not-found", "Komplain tidak ditemukan.");
    if (k.status !== "OPEN") throw konflik("Komplain ini sudah diputuskan.");

    const penalangSendiri = k.transaction.payerId === ctx.userId;
    if (penalangSendiri && (await adminLainAda(tx, ctx.groupId, ctx.userId))) {
      throw new HttpError(409, "payer-cannot-decide", "Anda menalangi transaksi ini. Minta admin lain yang memutuskan komplainnya.");
    }

    // Pengaju yang juga admin tidak memutuskan komplainnya sendiri selama masih ada admin lain
    // (selain penalang, yang sudah dilarang di atas) yang dapat memutuskan.
    if (k.userId === ctx.userId) {
      const pemutusLain = await tx.groupMember.count({
        where: { groupId: ctx.groupId, status: "ACTIVE", role: { in: [GROUP_ROLE.OWNER, GROUP_ROLE.ADMIN] }, userId: { notIn: [ctx.userId, k.transaction.payerId] } },
      });
      if (pemutusLain > 0) throw new HttpError(409, "complainant-cannot-decide", "Anda yang mengajukan komplain ini. Minta admin lain yang memutuskannya.");
    }

    const keputusan = { status: decision, decidedBy: ctx.userId, decidedAt: waktu(), decisionNote: reason ?? null };
    const klaim = await tx.complaint.updateMany({ where: { id: k.id, status: "OPEN" }, data: keputusan });
    if (klaim.count !== 1) throw konflik("Komplain ini sudah diputuskan.");

    if (decision === "ACCEPTED" && correction !== undefined) {
      const hasilKoreksi = await koreksi(tx, ctx, k.transactionId, correction);
      // Komplain lain yang masih terbuka atas transaksi yang sama ikut selesai oleh koreksi ini.
      await tx.complaint.updateMany({ where: { transactionId: k.transactionId, status: "OPEN" }, data: keputusan });
      await catatAudit(tx, {
        groupId: ctx.groupId,
        actorId: ctx.userId,
        transactionId: k.transactionId,
        entity: "Transaction",
        entityId: k.transactionId,
        action: "REVISE",
        reason,
        oldValue: hasilKoreksi.sebelum,
        newValue: { ...hasilKoreksi.sesudah, complaintId: k.id, selfDecided: penalangSendiri },
      });
      await notifikasi.buat(tx, {
        userIds: await anggotaLain(tx, ctx.groupId, null),
        groupId: ctx.groupId,
        type: "TRANSACTION_REVISED",
        payload: { transactionId: k.transactionId, complaintId: k.id, amount: hasilKoreksi.sesudah.amount },
      });
    } else if (decision === "ACCEPTED") {
      const turun = await tx.transaction.updateMany({ where: { id: k.transactionId, groupId: ctx.groupId, status: "ACTIVE" }, data: { status: "TAKEN_DOWN" } });
      if (turun.count !== 1) throw konflik("Status transaksi sudah berubah. Muat ulang lalu coba lagi.");
      await ledger.balikTanggungan(tx, { groupId: ctx.groupId, transactionId: k.transactionId, createdBy: ctx.userId });
      // Komplain lain yang masih terbuka atas transaksi yang sama ikut selesai oleh keputusan ini.
      await tx.complaint.updateMany({ where: { transactionId: k.transactionId, status: "OPEN" }, data: keputusan });
      await catatAudit(tx, {
        groupId: ctx.groupId,
        actorId: ctx.userId,
        transactionId: k.transactionId,
        entity: "Transaction",
        entityId: k.transactionId,
        action: "TAKEDOWN",
        reason,
        newValue: { complaintId: k.id, selfDecided: penalangSendiri },
      });
      await notifikasi.buat(tx, {
        userIds: await anggotaLain(tx, ctx.groupId, null),
        groupId: ctx.groupId,
        type: "TRANSACTION_TAKEN_DOWN",
        payload: { transactionId: k.transactionId, complaintId: k.id },
      });
    } else {
      await catatAudit(tx, {
        groupId: ctx.groupId,
        actorId: ctx.userId,
        transactionId: k.transactionId,
        entity: "Complaint",
        entityId: k.id,
        action: "COMPLAINT_DECIDE",
        reason,
        newValue: { decision, selfDecided: penalangSendiri },
      });
      await notifikasi.buat(tx, {
        userIds: [k.userId],
        groupId: ctx.groupId,
        type: "COMPLAINT_DECIDED",
        payload: { complaintId: k.id, transactionId: k.transactionId, decision },
      });
    }
    const akhir = await tx.complaint.findUnique({ where: { id: k.id }, select: PILIH });
    return objek(akhir);
  }

  // Jumlah komplain yang menunggu keputusan, untuk rangkuman tugas admin di detail grup.
  const jumlahTerbuka = (groupId) => db.complaint.count({ where: { groupId, status: "OPEN" } });

  return { ajukan, daftar, detail, putuskan, jumlahTerbuka };
}
