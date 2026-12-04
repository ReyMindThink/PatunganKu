// Layanan notifikasi dalam aplikasi (api-contract 6.2). Pabrik murni: db disuntik. buat menerima tx
// supaya notifikasi ter-commit atau batal bersama kejadian pemicunya. Muatan (payload) hanya memuat
// id, nama, dan nominal: tidak pernah email, nomor rekening, atau alasan pengeluaran.
import { NOTIFIKASI } from "../config/constants.js";
import { ambilHalaman } from "../utils/pagination.js";
import { kursorTransaksiSkema } from "../validators/transaksi.validator.js";

const objek = (n) => ({ id: n.id, type: n.type, groupId: n.groupId ?? null, payload: JSON.parse(n.payload), read: n.readAt != null, readAt: n.readAt ?? null, createdAt: n.createdAt });

export function buatLayananNotifikasi({ db }) {
  // userIds dideduplikasi; penerima kosong tidak menulis apa pun. Tipe tak dikenal adalah galat pemrogram.
  async function buat(tx, { userIds, groupId = null, type, payload = {} }) {
    if (NOTIFIKASI.TIPE.includes(type) === false) throw new Error("notifikasi: tipe tidak dikenal: " + type);
    const penerima = [...new Set(userIds)].filter((id) => Number.isInteger(id) && id > 0);
    if (penerima.length === 0) return { count: 0 };
    const teks = JSON.stringify(payload);
    return tx.notification.createMany({ data: penerima.map((userId) => ({ userId, groupId, type, payload: teks })) });
  }

  async function daftar(userId, { limit, cursor, unread, groupId }) {
    const where = { userId };
    if (unread === true) where.readAt = null;
    if (Number.isInteger(groupId)) where.groupId = groupId;
    const hasil = await ambilHalaman({
      limit,
      kursor: cursor,
      skemaKursor: kursorTransaksiSkema,
      ambil: ({ take, kursor }) =>
        db.notification.findMany({
          where: kursor === null ? where : { ...where, AND: [{ OR: [{ createdAt: { lt: new Date(kursor.t) } }, { createdAt: new Date(kursor.t), id: { lt: kursor.id } }] }] },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take,
        }),
      buatKursor: (n) => ({ t: n.createdAt.toISOString(), id: n.id }),
    });
    const data = hasil.data.map(objek);
    // Nama dalam muatan adalah salinan saat kejadian; ganti dengan nama pengguna sekarang supaya
    // pengguna yang mengganti nama langsung terbaca dengan nama barunya.
    const idPenalang = [...new Set(data.map((n) => n.payload?.payerId).filter((id) => Number.isInteger(id)))];
    if (idPenalang.length > 0 && db.user?.findMany) {
      const nama = new Map((await db.user.findMany({ where: { id: { in: idPenalang } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
      for (const n of data) if (nama.has(n.payload?.payerId)) n.payload.payerName = nama.get(n.payload.payerId);
    }
    return { data, nextCursor: hasil.nextCursor, hasMore: hasil.hasMore };
  }

  const jumlahBelumDibaca = async (userId) => ({ count: await db.notification.count({ where: { userId, readAt: null } }) });

  // Aman diulang. Notifikasi milik orang lain tidak berubah dan tidak dibedakan dari yang tidak ada.
  async function tandaiBaca(userId, notificationId) {
    await db.notification.updateMany({ where: { id: notificationId, userId, readAt: null }, data: { readAt: new Date() } });
  }

  async function tandaiSemua(userId, { groupId } = {}) {
    const where = { userId, readAt: null };
    if (Number.isInteger(groupId)) where.groupId = groupId;
    await db.notification.updateMany({ where, data: { readAt: new Date() } });
  }

  return { buat, daftar, jumlahBelumDibaca, tandaiBaca, tandaiSemua };
}

// Pemanggil opsional (layanan lain): tanpa notifikasi terpasang, kejadian berjalan tanpa notifikasi.
export const tanpaNotifikasi = { buat: async () => ({ count: 0 }) };
