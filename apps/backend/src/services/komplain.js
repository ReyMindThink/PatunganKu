// Layanan komplain transaksi (K57). Pabrik murni: db, ledger, dan notifikasi disuntik. Fungsi tulis
// menerima tx dari pembungkus idempotensi sehingga komplain, riwayat, perubahan ledger, dan
// notifikasi ter-commit atau batal bersama.
//
// Dua aturan yang perlu diingat saat membaca kode ini:
// 1. Ledger tambah-saja, jadi komplain yang diterima tidak mengubah entri lama. Transaksi
//    diturunkan ke TAKEN_DOWN dan tanggungannya dibalik dengan entri REVERSAL. Bila sebagian
//    utang sudah dilunasi, pelunasannya tetap berdiri, sehingga saldo pembayar berbalik menjadi
//    piutang: itu memang utang penalang untuk mengembalikan uang.
// 2. Isi komplain tidak pernah masuk muatan notifikasi; penerima membukanya lewat endpoint ini.
import { GROUP_ROLE } from "../config/constants.js";
import { catatAudit } from "../utils/audit.js";
import { HttpError } from "../utils/httpError.js";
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
  // dari pembagian juga perlu jalan untuk melapor.
  async function ajukan(tx, ctx, transactionId, { message }) {
    const t = await tx.transaction.findFirst({ where: { id: transactionId, groupId: ctx.groupId }, select: PILIH_TRANSAKSI });
    if (t === null) throw new HttpError(404, "not-found", "Transaksi tidak ditemukan.");
    if (t.status !== "ACTIVE") throw konflik("Hanya transaksi yang sudah dikonfirmasi admin yang dapat dikomplain.");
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

  async function putuskan(tx, ctx, complaintId, { decision, reason }) {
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

    const keputusan = { status: decision, decidedBy: ctx.userId, decidedAt: waktu(), decisionNote: reason ?? null };
    const klaim = await tx.complaint.updateMany({ where: { id: k.id, status: "OPEN" }, data: keputusan });
    if (klaim.count !== 1) throw konflik("Komplain ini sudah diputuskan.");

    if (decision === "ACCEPTED") {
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
