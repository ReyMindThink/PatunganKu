// Layanan sesi dan pemulihan akun (api-contract 14.3 dan 14.7 sampai 14.10, architecture K46
// sampai K52): refresh token berotasi, logout, lupa dan reset kata sandi, ganti email, hapus
// akun lewat anonimisasi. Pabrik murni: db, ledger, jam, hash, dan sumber acak disuntik.
// Email tidak dikirim di sini: baris EmailOutbox ditulis satu transaksi dengan kejadiannya.
import jwt from "jsonwebtoken";
import { SESI } from "../config/constants.js";
import { catatAudit } from "../utils/audit.js";
import { HttpError } from "../utils/httpError.js";
import { buatFamilyId, buatTokenMentah, hashToken, samarkanEmail } from "../utils/tokenAkun.js";

const tidakValid = () => new HttpError(401, "invalid-refresh-token", "Sesi tidak valid. Silakan masuk kembali.");
const tokenAkunTidakValid = () => new HttpError(400, "invalid-account-token", "Tautan tidak valid, sudah kedaluwarsa, atau sudah dipakai.");
const emailTerpakai = () => new HttpError(409, "email-taken", "Email sudah terdaftar.");
const salahPassword = (field, pesan) => new HttpError(400, "validation-failed", "Data yang dikirim tidak valid.", [{ field, message: pesan }]);

export function buatLayananSesi({
  db,
  ledger,
  jwtSecret,
  jwtExpiresIn,
  appBaseUrl,
  sekarang = Date.now,
  acak,
  hash,
  bandingkan,
  biayaBcrypt = 10,
}) {
  const waktu = () => new Date(sekarang());
  const token = () => buatTokenMentah(acak);

  // Diperiksa di awal alur yang mengirim tautan, sebelum membaca akun, supaya kegagalan konfigurasi
  // tidak membedakan email terdaftar dari yang tidak.
  function pastikanTautan() {
    if (typeof appBaseUrl !== "string" || appBaseUrl === "") {
      throw new HttpError(503, "service-unavailable", "Fitur ini belum dikonfigurasi di server (APP_BASE_URL kosong).");
    }
  }
  const tautan = (jalur, nilai) => appBaseUrl + jalur + "#token=" + nilai;

  function tokenAkses(userId) {
    const accessToken = jwt.sign({ sub: String(userId) }, jwtSecret, { algorithm: "HS256", expiresIn: jwtExpiresIn });
    const { iat, exp } = jwt.decode(accessToken);
    return { accessToken, expiresIn: exp - iat };
  }

  const keluaran = (userId, refreshToken) => ({ ...tokenAkses(userId), refreshToken, refreshMode: "BODY" });

  // Sesi baru (login, daftar, ganti password): keluarga baru, masa berlaku absolut 30 hari.
  async function mulai(klien, userId) {
    const mentah = token();
    await klien.refreshToken.create({
      data: { userId, familyId: buatFamilyId(), tokenHash: hashToken(mentah), expiresAt: new Date(sekarang() + SESI.REFRESH_TTL_MS) },
    });
    return mentah;
  }

  const cabutSemua = (klien, userId) =>
    klien.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: waktu() } });
  const cabutKeluarga = (klien, familyId) =>
    klien.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: waktu() } });

  async function userAktif(klien, userId) {
    const u = await klien.user.findUnique({ where: { id: userId }, select: { id: true, email: true, deletedAt: true } });
    return u === null || (u.deletedAt ?? null) !== null ? null : u;
  }

  // Keputusan atas token yang sudah usedAt (K49): dalam 10 detik dan penggantinya belum dipakai
  // adalah 409 refresh-conflict tanpa efek; selain itu pemakaian ulang sejati, keluarga dicabut.
  async function putuskanTerpakai(baris) {
    const dekat = sekarang() - baris.usedAt.getTime() <= SESI.REFRESH_TOLERANSI_MS;
    if (dekat && baris.replacedByTokenId !== null && baris.replacedByTokenId !== undefined) {
      const pengganti = await db.refreshToken.findUnique({ where: { id: baris.replacedByTokenId }, select: { usedAt: true, revokedAt: true } });
      if (pengganti !== null && pengganti.usedAt === null && pengganti.revokedAt === null) {
        throw new HttpError(409, "refresh-conflict", "Refresh bersamaan terdeteksi. Baca ulang token tersimpan lalu ulangi sekali.");
      }
    }
    // Dicabut lewat klien utama: galat di bawah ini tidak membatalkannya.
    await cabutKeluarga(db, baris.familyId);
    throw new HttpError(401, "refresh-reuse", "Sesi tidak valid. Silakan masuk kembali.");
  }

  async function refresh({ refreshToken }, { ip } = {}) {
    const h = hashToken(refreshToken);
    const baris = await db.refreshToken.findUnique({ where: { tokenHash: h } });
    if (baris === null || baris.revokedAt !== null || baris.expiresAt.getTime() <= sekarang()) throw tidakValid();
    if (baris.usedAt !== null) return putuskanTerpakai(baris);

    const hasil = await db.$transaction(async (tx) => {
      const user = await userAktif(tx, baris.userId);
      if (user === null) return { tidakValid: true };
      const klaim = await tx.refreshToken.updateMany({
        where: { id: baris.id, usedAt: null, revokedAt: null, expiresAt: { gt: waktu() } },
        data: { usedAt: waktu() },
      });
      if (klaim.count !== 1) return { balapan: true };
      const mentah = token();
      const baru = await tx.refreshToken.create({
        data: { userId: baris.userId, familyId: baris.familyId, tokenHash: hashToken(mentah), expiresAt: baris.expiresAt },
        select: { id: true },
      });
      await tx.refreshToken.updateMany({ where: { id: baris.id }, data: { replacedByTokenId: baru.id } });
      await catatAudit(tx, { groupId: null, actorId: baris.userId, entity: "User", entityId: baris.userId, action: "TOKEN_REFRESH", newValue: { ip: ip ?? null } });
      return { mentah };
    });
    if (hasil.tidakValid === true) throw tidakValid();
    if (hasil.balapan === true) {
      // Pemanggil serentak memenangkan klaim: baca ulang untuk memutuskan konflik atau pemakaian ulang.
      const terbaru = await db.refreshToken.findUnique({ where: { id: baris.id } });
      if (terbaru === null || terbaru.revokedAt !== null) throw tidakValid();
      return putuskanTerpakai(terbaru);
    }
    return keluaran(baris.userId, hasil.mentah);
  }

  // 204 selalu, termasuk untuk token yang tidak dikenal. Mencabut seluruh keluarga token itu.
  async function logout({ refreshToken }, { ip } = {}) {
    const baris = await db.refreshToken.findUnique({ where: { tokenHash: hashToken(refreshToken) } });
    if (baris === null) return;
    await db.$transaction(async (tx) => {
      await cabutKeluarga(tx, baris.familyId);
      await catatAudit(tx, { groupId: null, actorId: baris.userId, entity: "User", entityId: baris.userId, action: "LOGOUT", newValue: { ip: ip ?? null } });
    });
  }

  const masukkanEmail = (tx, { toUserId = null, toEmail, template, payload = {} }) =>
    tx.emailOutbox.create({ data: { toUserId, toEmail, template, payload: JSON.stringify(payload) }, select: { id: true } });

  // K50: selalu menjawab sama. Pengiriman dibatasi diam-diam 3 per jam per akun.
  async function lupaPassword({ email }, { ip } = {}) {
    pastikanTautan();
    const user = await db.user.findUnique({ where: { email }, select: { id: true, email: true, deletedAt: true } });
    if (user === null || (user.deletedAt ?? null) !== null) return { accepted: true };
    const sejam = new Date(sekarang() - 60 * 60 * 1000);
    const terbaru = await db.accountToken.count({ where: { userId: user.id, purpose: "PASSWORD_RESET", createdAt: { gte: sejam } } });
    if (terbaru >= SESI.RESET_EMAIL_MAKS_PER_JAM) return { accepted: true };
    const mentah = token();
    const link = tautan("/reset-password", mentah);
    await db.$transaction(async (tx) => {
      await tx.accountToken.updateMany({ where: { userId: user.id, purpose: "PASSWORD_RESET", usedAt: null, revokedAt: null }, data: { revokedAt: waktu() } });
      await tx.accountToken.create({ data: { userId: user.id, purpose: "PASSWORD_RESET", tokenHash: hashToken(mentah), expiresAt: new Date(sekarang() + SESI.RESET_TTL_MS) } });
      await masukkanEmail(tx, { toUserId: user.id, toEmail: user.email, template: "PASSWORD_RESET", payload: { link } });
      await catatAudit(tx, { groupId: null, actorId: user.id, entity: "User", entityId: user.id, action: "PASSWORD_RESET_REQUEST", newValue: { ip: ip ?? null } });
    });
    return { accepted: true };
  }

  async function bacaTokenAkun(klien, mentah, purpose) {
    const t = await klien.accountToken.findUnique({ where: { tokenHash: hashToken(mentah) } });
    const sah = t !== null && t.purpose === purpose && t.usedAt === null && t.revokedAt === null && t.expiresAt.getTime() > sekarang();
    return sah ? t : null;
  }

  async function resetPassword({ token: mentah, newPassword }, { ip } = {}) {
    const t = await bacaTokenAkun(db, mentah, "PASSWORD_RESET");
    if (t === null) throw tokenAkunTidakValid();
    const passwordHash = await hash(newPassword, biayaBcrypt);
    await db.$transaction(async (tx) => {
      const user = await userAktif(tx, t.userId);
      if (user === null) throw tokenAkunTidakValid();
      const klaim = await tx.accountToken.updateMany({
        where: { id: t.id, usedAt: null, revokedAt: null, expiresAt: { gt: waktu() } },
        data: { usedAt: waktu() },
      });
      if (klaim.count !== 1) throw tokenAkunTidakValid();
      await tx.user.update({ where: { id: t.userId }, data: { passwordHash } });
      await tx.accountToken.updateMany({ where: { userId: t.userId, usedAt: null, revokedAt: null }, data: { revokedAt: waktu() } });
      await cabutSemua(tx, t.userId);
      await masukkanEmail(tx, { toUserId: t.userId, toEmail: user.email, template: "PASSWORD_CHANGED" });
      await catatAudit(tx, { groupId: null, actorId: t.userId, entity: "User", entityId: t.userId, action: "PASSWORD_RESET", newValue: { ip: ip ?? null } });
    });
  }

  async function mintaGantiEmail(userId, { newEmail, password }, { ip } = {}) {
    pastikanTautan();
    const user = await db.user.findUnique({ where: { id: userId }, select: { id: true, email: true, passwordHash: true, deletedAt: true } });
    if (user === null || (user.deletedAt ?? null) !== null) throw new HttpError(401, "unauthorized", "Sesi tidak valid. Silakan masuk kembali.");
    if ((await bandingkan(password, user.passwordHash)) === false) throw salahPassword("password", "Password salah");
    if (newEmail === user.email) throw salahPassword("newEmail", "Email baru sama dengan email sekarang");
    if (await db.user.findUnique({ where: { email: newEmail }, select: { id: true } })) throw emailTerpakai();
    const mentah = token();
    const link = tautan("/confirm-email", mentah);
    await db.$transaction(async (tx) => {
      await tx.accountToken.updateMany({ where: { userId, purpose: "EMAIL_CHANGE", usedAt: null, revokedAt: null }, data: { revokedAt: waktu() } });
      await tx.accountToken.create({ data: { userId, purpose: "EMAIL_CHANGE", tokenHash: hashToken(mentah), newEmail, expiresAt: new Date(sekarang() + SESI.EMAIL_TTL_MS) } });
      await masukkanEmail(tx, { toUserId: null, toEmail: newEmail, template: "EMAIL_CHANGE_CONFIRM", payload: { link } });
      await masukkanEmail(tx, { toUserId: userId, toEmail: user.email, template: "EMAIL_CHANGE_NOTICE", payload: { newEmailMasked: samarkanEmail(newEmail) } });
      await catatAudit(tx, { groupId: null, actorId: userId, entity: "User", entityId: userId, action: "EMAIL_CHANGE_REQUEST", newValue: { ip: ip ?? null } });
    });
    return { accepted: true };
  }

  async function konfirmasiEmail({ token: mentah }, { ip } = {}) {
    const t = await bacaTokenAkun(db, mentah, "EMAIL_CHANGE");
    if (t === null || typeof t.newEmail !== "string") throw tokenAkunTidakValid();
    if (await db.user.findUnique({ where: { email: t.newEmail }, select: { id: true } })) {
      // Dicabut di luar transaksi pemicu galat supaya pencabutan tetap tersimpan (K51).
      await db.accountToken.updateMany({ where: { id: t.id, usedAt: null, revokedAt: null }, data: { revokedAt: waktu() } });
      throw emailTerpakai();
    }
    try {
      await db.$transaction(async (tx) => {
        const user = await userAktif(tx, t.userId);
        if (user === null) throw tokenAkunTidakValid();
        const klaim = await tx.accountToken.updateMany({
          where: { id: t.id, usedAt: null, revokedAt: null, expiresAt: { gt: waktu() } },
          data: { usedAt: waktu() },
        });
        if (klaim.count !== 1) throw tokenAkunTidakValid();
        await tx.user.update({ where: { id: t.userId }, data: { email: t.newEmail } });
        await cabutSemua(tx, t.userId);
        await masukkanEmail(tx, { toUserId: t.userId, toEmail: user.email, template: "EMAIL_CHANGED", payload: { newEmailMasked: samarkanEmail(t.newEmail) } });
        await catatAudit(tx, { groupId: null, actorId: t.userId, entity: "User", entityId: t.userId, action: "EMAIL_CHANGE", newValue: { ip: ip ?? null } });
      });
    } catch (galat) {
      if (galat instanceof HttpError) throw galat;
      // Pendaftar lain menang balapan atas alamat yang sama: dikenali dengan membaca ulang.
      if (await db.user.findUnique({ where: { email: t.newEmail }, select: { id: true } })) throw emailTerpakai();
      throw galat;
    }
  }

  // K52. Penghalang tidak dapat dilewati siapa pun. Dana Kelompok belum ada (Tahap 3), jadi tanpa FUND_HOLDER.
  async function cariPenghalang(klien, userId) {
    const penghalang = [];
    const keanggotaan = await klien.groupMember.findMany({ where: { userId }, select: { groupId: true, role: true, status: true, group: { select: { id: true, name: true } } } });
    for (const k of keanggotaan) {
      if (k.status === "ACTIVE" && k.role === "OWNER") penghalang.push({ code: "OWNER", group: { id: k.group.id, name: k.group.name } });
    }
    const peta = await ledger.ringkasanPerGrup(keanggotaan.map((k) => k.groupId));
    for (const k of keanggotaan) {
      const s = (peta.get(k.groupId) ?? []).find((r) => r.userId === userId);
      if (s !== undefined && (s.owes !== 0 || s.owed !== 0)) {
        penghalang.push({ code: "BALANCE", group: { id: k.group.id, name: k.group.name }, owes: s.owes, owed: s.owed });
      }
    }
    const tertunda = await klien.paymentConfirmation.findMany({
      where: { status: "PENDING", OR: [{ senderId: userId }, { receiverId: userId }] },
      select: { id: true, groupId: true, group: { select: { id: true, name: true } } },
    });
    for (const p of tertunda) penghalang.push({ code: "PENDING_PAYMENT", group: { id: p.group.id, name: p.group.name }, paymentId: p.id });
    return penghalang;
  }

  // Keluar dari satu grup dengan penyelesaian otomatis (K31), semuanya tercatat dengan actorId kosong.
  async function selesaikanKeluar(tx, userId, groupId) {
    const milik = await tx.transaction.findMany({ where: { groupId, payerId: userId, status: { in: ["DRAFT", "PENDING_APPROVAL"] } }, select: { id: true, status: true } });
    for (const t of milik) {
      if (t.status === "DRAFT") {
        const ekstraksi = await tx.receiptExtraction.count({ where: { transactionId: t.id } });
        await tx.transactionShare.deleteMany({ where: { transactionId: t.id } });
        if (ekstraksi === 0) {
          await tx.transaction.deleteMany({ where: { id: t.id, status: "DRAFT" } });
        } else {
          // Ekstraksi tambah-saja menahan penghapusan fisik: draf ditarik, tidak dihapus.
          await tx.transaction.updateMany({ where: { id: t.id, status: "DRAFT" }, data: { status: "WITHDRAWN" } });
        }
        await catatAudit(tx, { groupId, actorId: null, transactionId: ekstraksi === 0 ? null : t.id, entity: "Transaction", entityId: t.id, action: "TRANSACTION_WITHDRAW", oldValue: { status: "DRAFT" }, newValue: { status: ekstraksi === 0 ? "DELETED" : "WITHDRAWN", cause: "MEMBER_LEFT" } });
      } else {
        await tx.transaction.updateMany({ where: { id: t.id, status: "PENDING_APPROVAL" }, data: { status: "WITHDRAWN" } });
        await tx.approval.updateMany({ where: { groupId, subjectType: "TRANSACTION", subjectId: t.id, status: "OPEN" }, data: { status: "CANCELLED", decidedAt: waktu() } });
        await catatAudit(tx, { groupId, actorId: null, transactionId: t.id, entity: "Transaction", entityId: t.id, action: "TRANSACTION_WITHDRAW", oldValue: { status: "PENDING_APPROVAL" }, newValue: { status: "WITHDRAWN", cause: "MEMBER_LEFT" } });
      }
    }
    await tx.groupMember.updateMany({ where: { groupId, userId, status: "ACTIVE" }, data: { status: "LEFT", leftAt: waktu(), leftReason: "ACCOUNT_DELETED" } });
    await catatAudit(tx, { groupId, actorId: null, entity: "Group", entityId: groupId, action: "MEMBER_LEAVE", newValue: { userId, cause: "ACCOUNT_DELETED" } });
  }

  async function hapusAkun(userId, { password, confirm }, { ip } = {}) {
    const user = await db.user.findUnique({ where: { id: userId }, select: { id: true, email: true, passwordHash: true, deletedAt: true } });
    if (user === null || (user.deletedAt ?? null) !== null) throw new HttpError(401, "unauthorized", "Sesi tidak valid. Silakan masuk kembali.");
    if (confirm !== SESI.HAPUS_KONFIRMASI) throw salahPassword("confirm", "Ketik " + SESI.HAPUS_KONFIRMASI + " untuk mengonfirmasi");
    if ((await bandingkan(password, user.passwordHash)) === false) throw salahPassword("password", "Password salah");
    const sandiBuang = await hash(token(), biayaBcrypt);

    await db.$transaction(async (tx) => {
      // Pemeriksaan ulang di dalam transaksi: pelunasan atau tanggungan baru dapat masuk sejak pembacaan awal.
      const penghalang = await cariPenghalang(tx, userId);
      if (penghalang.length > 0) throw new HttpError(409, "delete-blocked", "Akun tidak dapat dihapus.", undefined, { blockers: penghalang });
      const aktif = await tx.groupMember.findMany({ where: { userId, status: "ACTIVE" }, select: { groupId: true } });
      for (const a of aktif) await selesaikanKeluar(tx, userId, a.groupId);
      await masukkanEmail(tx, { toUserId: null, toEmail: user.email, template: "ACCOUNT_DELETED" });
      await tx.user.update({
        where: { id: userId },
        data: { email: "deleted-" + userId + "@deleted.invalid", name: SESI.NAMA_TERHAPUS, passwordHash: sandiBuang, notifyByEmail: false, deletedAt: waktu() },
      });
      await tx.paymentMethod.updateMany({ where: { userId }, data: { isActive: false, accountNo: null, accountName: null, provider: null } });
      await tx.notification.deleteMany({ where: { userId } });
      await tx.emailOutbox.deleteMany({ where: { toUserId: userId, status: "PENDING" } });
      await tx.refreshToken.deleteMany({ where: { userId } });
      await tx.accountToken.deleteMany({ where: { userId } });
      await catatAudit(tx, { groupId: null, actorId: userId, entity: "User", entityId: userId, action: "ACCOUNT_DELETE", newValue: { ip: ip ?? null } });
    });
  }

  return { mulai, cabutSemua, refresh, logout, lupaPassword, resetPassword, mintaGantiEmail, konfirmasiEmail, hapusAkun, keluaran };
}
