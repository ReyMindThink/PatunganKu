// Layanan keanggotaan grup (api-contract 11.5 dan 11.6, architecture K12, K31): mengubah peran,
// serah terima OWNER, keluar sendiri, dikeluarkan admin, serta profil grup (nama dan foto).
// Pabrik murni: db, ledger, penyimpanan foto, dan notifikasi disuntik. Fungsi tulis menerima tx dari
// pembungkus idempotensi sehingga perubahan, riwayat, dan notifikasi satu atomik.
import { FOTO_GRUP, GROUP_ROLE } from "../config/constants.js";
import { catatAudit } from "../utils/audit.js";
import { HttpError } from "../utils/httpError.js";
import { detectImageType } from "../utils/imageType.js";
import { selesaikanKeluar } from "../utils/keluarGrup.js";
import { tanpaNotifikasi } from "./notifikasi.js";

const konflik = (pesan) => new HttpError(409, "invalid-state", pesan);
const adalahAdmin = (role) => role === GROUP_ROLE.OWNER || role === GROUP_ROLE.ADMIN;
const PILIH_ANGGOTA = { id: true, role: true, status: true, joinedAt: true, user: { select: { id: true, name: true } } };
const objekAnggota = (m, role = m.role) => ({ user: { id: m.user.id, name: m.user.name }, role, joinedAt: m.joinedAt });

export function buatLayananKeanggotaan({ db, ledger, penyimpananFoto = null, notifikasi = tanpaNotifikasi, sekarang = Date.now }) {
  const muatAnggota = (klien, groupId, userId) => klien.groupMember.findUnique({ where: { groupId_userId: { groupId, userId } }, select: PILIH_ANGGOTA });

  async function adminGrup(klien, groupId, kecualiUserId) {
    const baris = await klien.groupMember.findMany({ where: { groupId, status: "ACTIVE", role: { in: [GROUP_ROLE.OWNER, GROUP_ROLE.ADMIN] } }, select: { userId: true } });
    return baris.map((b) => b.userId).filter((id) => id !== kecualiUserId);
  }

  // Saldo tidak nol pada pasangan mana pun menghalangi keluar (K31). Dibaca dari ledger.
  async function penghalangSaldo(groupId, userId) {
    const r = await ledger.rincian(groupId, userId);
    return r.owes !== 0 || r.owed !== 0 ? [{ code: "BALANCE", owes: r.owes, owed: r.owed }] : [];
  }
  const diblokir = (blockers) => new HttpError(409, "leave-blocked", "Tidak dapat keluar dari grup.", undefined, { blockers });

  async function ubahPeran(tx, ctx, targetId, role) {
    if (ctx.role !== GROUP_ROLE.OWNER) throw new HttpError(403, "forbidden", "Aksi ini membutuhkan peran OWNER.");
    if (targetId === ctx.userId) throw konflik("Peran diri sendiri tidak dapat diubah.");
    const m = await muatAnggota(tx, ctx.groupId, targetId);
    if (m === null || m.status !== "ACTIVE") throw konflik("Sasaran bukan anggota aktif grup ini.");
    if (m.role === GROUP_ROLE.OWNER) throw konflik("Peran OWNER hanya berpindah lewat serah terima.");
    if (m.role === role) return objekAnggota(m);
    const klaim = await tx.groupMember.updateMany({ where: { id: m.id, groupId: ctx.groupId, status: "ACTIVE", role: m.role }, data: { role } });
    if (klaim.count !== 1) throw konflik("Peran anggota ini sudah berubah. Muat ulang lalu coba lagi.");
    await catatAudit(tx, { groupId: ctx.groupId, actorId: ctx.userId, entity: "GroupMember", entityId: m.id, action: "ROLE_CHANGE", oldValue: { userId: targetId, role: m.role }, newValue: { userId: targetId, role } });
    await notifikasi.buat(tx, { userIds: [targetId], groupId: ctx.groupId, type: "MEMBERSHIP_CHANGED", payload: { change: "ROLE_CHANGED", role } });
    return objekAnggota(m, role);
  }

  // OWNER lama diturunkan menjadi ADMIN lebih dulu, baru sasaran dinaikkan: urutan ini menjaga indeks
  // unik terfilter satu OWNER aktif per grup (kontrak 11.5).
  async function serahTerima(tx, ctx, toUserId) {
    if (ctx.role !== GROUP_ROLE.OWNER) throw new HttpError(403, "forbidden", "Aksi ini membutuhkan peran OWNER.");
    if (toUserId === ctx.userId) throw konflik("Kepemilikan sudah ada pada Anda.");
    const m = await muatAnggota(tx, ctx.groupId, toUserId);
    if (m === null || m.status !== "ACTIVE" || m.role !== GROUP_ROLE.ADMIN) throw konflik("Serah terima hanya ke anggota aktif yang berperan ADMIN.");
    const turun = await tx.groupMember.updateMany({ where: { groupId: ctx.groupId, userId: ctx.userId, status: "ACTIVE", role: GROUP_ROLE.OWNER }, data: { role: GROUP_ROLE.ADMIN } });
    if (turun.count !== 1) throw konflik("Anda sudah bukan OWNER grup ini.");
    const naik = await tx.groupMember.updateMany({ where: { id: m.id, groupId: ctx.groupId, status: "ACTIVE", role: GROUP_ROLE.ADMIN }, data: { role: GROUP_ROLE.OWNER } });
    if (naik.count !== 1) throw konflik("Peran sasaran sudah berubah. Muat ulang lalu coba lagi.");
    await catatAudit(tx, { groupId: ctx.groupId, actorId: ctx.userId, entity: "Group", entityId: ctx.groupId, action: "OWNERSHIP_TRANSFER", oldValue: { ownerId: ctx.userId }, newValue: { ownerId: toUserId } });
    await notifikasi.buat(tx, { userIds: [toUserId, ctx.userId], groupId: ctx.groupId, type: "MEMBERSHIP_CHANGED", payload: { change: "ROLE_CHANGED" } });
    return { owner: { id: m.user.id, name: m.user.name } };
  }

  async function keluar(tx, ctx) {
    const blockers = [];
    if (ctx.role === GROUP_ROLE.OWNER) blockers.push({ code: "OWNER" });
    blockers.push(...(await penghalangSaldo(ctx.groupId, ctx.userId)));
    if (blockers.length > 0) throw diblokir(blockers);
    const hasil = await selesaikanKeluar(tx, { userId: ctx.userId, groupId: ctx.groupId, status: "LEFT", alasan: "SELF_LEAVE", waktu: new Date(sekarang()) });
    if (hasil.berubah === false) throw konflik("Anda sudah bukan anggota aktif grup ini.");
    await catatAudit(tx, { groupId: ctx.groupId, actorId: ctx.userId, entity: "Group", entityId: ctx.groupId, action: "MEMBER_LEAVE", newValue: { userId: ctx.userId } });
    const saya = await tx.user.findUnique({ where: { id: ctx.userId }, select: { id: true, name: true } });
    await notifikasi.buat(tx, { userIds: await adminGrup(tx, ctx.groupId, ctx.userId), groupId: ctx.groupId, type: "MEMBER_LEFT", payload: { userId: ctx.userId, name: saya?.name ?? null, removed: false } });
  }

  async function keluarkan(tx, ctx, targetId, { reason, overrideBalance }) {
    if (adalahAdmin(ctx.role) === false) throw new HttpError(403, "forbidden", "Aksi ini membutuhkan peran OWNER atau ADMIN.");
    if (targetId === ctx.userId) throw new HttpError(400, "validation-failed", "Data yang dikirim tidak valid.", [{ field: "userId", message: "Gunakan keluar grup untuk keluar sendiri." }]);
    const m = await muatAnggota(tx, ctx.groupId, targetId);
    if (m === null || m.status !== "ACTIVE") throw new HttpError(404, "not-found", "Anggota tidak ditemukan.");
    if (m.role === GROUP_ROLE.OWNER) throw new HttpError(403, "forbidden", "OWNER tidak dapat dikeluarkan.");
    if (m.role === GROUP_ROLE.ADMIN) throw konflik("Turunkan admin ini menjadi anggota biasa lebih dulu.");
    const blockers = await penghalangSaldo(ctx.groupId, targetId);
    const lewati = blockers.length > 0 && overrideBalance === true;
    if (blockers.length > 0 && lewati === false) throw diblokir(blockers);
    if (lewati && (typeof reason !== "string" || reason.trim() === "")) {
      throw new HttpError(400, "validation-failed", "Data yang dikirim tidak valid.", [{ field: "reason", message: "Alasan wajib diisi bila mengeluarkan anggota yang masih punya saldo." }]);
    }
    const hasil = await selesaikanKeluar(tx, { userId: targetId, groupId: ctx.groupId, status: "REMOVED", alasan: "REMOVED", waktu: new Date(sekarang()) });
    if (hasil.berubah === false) throw konflik("Anggota ini sudah tidak aktif.");
    await catatAudit(tx, { groupId: ctx.groupId, actorId: ctx.userId, entity: "Group", entityId: ctx.groupId, action: "MEMBER_REMOVE", newValue: { userId: targetId }, reason });
    if (lewati) {
      await catatAudit(tx, { groupId: ctx.groupId, actorId: ctx.userId, entity: "Group", entityId: ctx.groupId, action: "OVERRIDE_LEAVE", newValue: { userId: targetId, owes: blockers[0].owes, owed: blockers[0].owed }, reason });
    }
    // Alasan hanya masuk riwayat: tidak ada di notifikasi (kontrak 11.6).
    await notifikasi.buat(tx, { userIds: [targetId], groupId: ctx.groupId, type: "MEMBERSHIP_CHANGED", payload: { change: "REMOVED" } });
    await notifikasi.buat(tx, { userIds: await adminGrup(tx, ctx.groupId, ctx.userId), groupId: ctx.groupId, type: "MEMBER_LEFT", payload: { userId: targetId, name: m.user.name, removed: true } });
  }

  async function ubahNama(tx, ctx, { name }) {
    if (adalahAdmin(ctx.role) === false) throw new HttpError(403, "forbidden", "Aksi ini membutuhkan peran OWNER atau ADMIN.");
    const lama = await tx.group.findUnique({ where: { id: ctx.groupId }, select: { id: true, name: true } });
    if (lama === null) throw new HttpError(404, "not-found", "Grup tidak ditemukan.");
    if (lama.name !== name) {
      await tx.group.update({ where: { id: ctx.groupId }, data: { name } });
      await catatAudit(tx, { groupId: ctx.groupId, actorId: ctx.userId, entity: "Group", entityId: ctx.groupId, action: "GROUP_UPDATE", oldValue: { name: lama.name }, newValue: { name } });
    }
    return { id: ctx.groupId, name };
  }

  async function ubahFoto(tx, ctx, { buffer }) {
    if (adalahAdmin(ctx.role) === false) throw new HttpError(403, "forbidden", "Aksi ini membutuhkan peran OWNER atau ADMIN.");
    const tipe = detectImageType(buffer);
    if (tipe === null) throw new HttpError(415, "unsupported-media-type", "Format gambar harus JPEG, PNG, atau WebP.");
    if (buffer.length > FOTO_GRUP.UKURAN_MAKS) throw new HttpError(413, "payload-too-large", "Ukuran foto maksimal 2 MB.");
    const nama = await penyimpananFoto.simpan(buffer, tipe);
    try {
      await tx.group.update({ where: { id: ctx.groupId }, data: { photoUrl: nama } });
      await catatAudit(tx, { groupId: ctx.groupId, actorId: ctx.userId, entity: "Group", entityId: ctx.groupId, action: "GROUP_UPDATE", newValue: { photo: "SET" } });
    } catch (e) {
      try {
        await penyimpananFoto.hapus(nama);
      } catch {
        // Sisa blob dibersihkan job pembersih (Tahap 4); galat asli lebih penting.
      }
      throw e;
    }
    // Blob foto lama sengaja tidak dihapus di sini: transaksi belum commit. Dibersihkan job pembersih.
    return { id: ctx.groupId, hasPhoto: true };
  }

  async function hapusFoto(tx, ctx) {
    if (adalahAdmin(ctx.role) === false) throw new HttpError(403, "forbidden", "Aksi ini membutuhkan peran OWNER atau ADMIN.");
    const g = await tx.group.findUnique({ where: { id: ctx.groupId }, select: { id: true, photoUrl: true } });
    if (g !== null && (g.photoUrl ?? null) !== null) {
      await tx.group.update({ where: { id: ctx.groupId }, data: { photoUrl: null } });
      await catatAudit(tx, { groupId: ctx.groupId, actorId: ctx.userId, entity: "Group", entityId: ctx.groupId, action: "GROUP_UPDATE", newValue: { photo: "REMOVED" } });
    }
    return { id: ctx.groupId, hasPhoto: false };
  }

  const TIPE_FOTO = ["image/jpeg", "image/png", "image/webp"];
  async function foto(ctx) {
    const g = await db.group.findUnique({ where: { id: ctx.groupId }, select: { photoUrl: true } });
    if (g === null || (g.photoUrl ?? null) === null) throw new HttpError(404, "not-found", "Grup ini belum punya foto.");
    try {
      const isi = await penyimpananFoto.unduh(g.photoUrl);
      return { buffer: isi.buffer, tipe: TIPE_FOTO.includes(isi.tipe) ? isi.tipe : "application/octet-stream" };
    } catch (e) {
      if (Boolean(e) && e.statusCode === 404) throw new HttpError(404, "not-found", "Berkas foto tidak ditemukan.");
      throw e;
    }
  }

  return { ubahPeran, serahTerima, keluar, keluarkan, ubahNama, ubahFoto, hapusFoto, foto };
}
