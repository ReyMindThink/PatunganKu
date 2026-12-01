import { describe, it } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { buatFakeDb } from "../helpers/fakeDb.js";
import { buatLayananSesi } from "../../src/services/sesi.js";
import { hashToken } from "../../src/utils/tokenAkun.js";

const SECRET = "rahasia-uji-yang-cukup-panjang-32-karakter-abc";
const T0 = 1_700_000_000_000;
const DETIK = 1000;
const JAM = 3600 * 1000;
const MODEL = ["user", "refreshToken", "accountToken", "emailOutbox", "auditLog", "groupMember", "group", "transaction", "transactionShare", "approval", "receiptExtraction", "paymentConfirmation", "paymentMethod", "notification"];
const RELASI = { groupMember: { group: ["group", "groupId"] }, paymentConfirmation: { group: ["group", "groupId"] } };

function siap({ appBaseUrl = "https://app.example.com", awal = {}, saldo = new Map() } = {}) {
  const jam = { t: T0 };
  const f = buatFakeDb({
    model: MODEL,
    relasi: RELASI,
    // Seperti Prisma: kolom opsional yang tidak diisi dibaca sebagai null, bukan undefined.
    bawaan: {
      refreshToken: { usedAt: null, revokedAt: null, replacedByTokenId: null },
      accountToken: { usedAt: null, revokedAt: null, newEmail: null },
      emailOutbox: { toUserId: null },
    },
    awal: {
      user: [{ id: 1, email: "rey@example.com", passwordHash: "h:rahasia-123", name: "Rey", notifyByEmail: false, deletedAt: null }, { id: 2, email: "ani@example.com", passwordHash: "h:x", name: "Ani", deletedAt: null }],
      group: [{ id: 10, name: "Kos" }],
      ...awal,
    },
  });
  let n = 0;
  const acak = (len) => {
    const b = Buffer.alloc(len);
    b.writeUInt32BE(++n, 0);
    return b;
  };
  const sesi = buatLayananSesi({
    db: f.db,
    ledger: { ringkasanPerGrup: async (ids) => new Map(ids.map((i) => [i, saldo.get(i) ?? []])) },
    jwtSecret: SECRET,
    jwtExpiresIn: "15m",
    appBaseUrl,
    sekarang: () => jam.t,
    acak,
    hash: async (p) => "h:" + p,
    bandingkan: async (p, h) => h === "h:" + p,
  });
  return { sesi, f, jam };
}

const galat = async (janji) => {
  try {
    await janji;
  } catch (e) {
    return e;
  }
  assert.fail("seharusnya melempar galat");
};

describe("sesi: refresh token berotasi (K46, K49)", () => {
  it("mulai lalu refresh: token baru, keluarga sama, masa berlaku tidak diperpanjang, token akses sah", async () => {
    const { sesi, f, jam } = siap();
    const t1 = await sesi.mulai(f.db, 1);
    const kadaluarsa = f.tabel.refreshToken[0].expiresAt.getTime();
    assert.equal(kadaluarsa, T0 + 30 * 24 * JAM);
    assert.equal(f.tabel.refreshToken[0].tokenHash, hashToken(t1));
    jam.t += 5 * 60 * 1000;
    const h = await sesi.refresh({ refreshToken: t1 }, { ip: "1.2.3.4" });
    assert.equal(h.refreshMode, "BODY");
    assert.notEqual(h.refreshToken, t1);
    assert.equal(jwt.verify(h.accessToken, SECRET, { algorithms: ["HS256"] }).sub, "1");
    assert.equal(h.expiresIn, 900);
    const [lama, baru] = f.tabel.refreshToken;
    assert.equal(baru.familyId, lama.familyId);
    assert.equal(baru.expiresAt.getTime(), kadaluarsa);
    assert.equal(lama.usedAt.getTime(), jam.t);
    assert.equal(lama.replacedByTokenId, baru.id);
    assert.ok(f.tabel.auditLog.some((a) => a.action === "TOKEN_REFRESH" && a.groupId === null));
    assert.equal(JSON.stringify(f.tabel.auditLog).includes(t1), false);
  });

  it("token tidak dikenal, dicabut, atau kedaluwarsa: 401 invalid-refresh-token", async () => {
    const { sesi, f, jam } = siap();
    let e = await galat(sesi.refresh({ refreshToken: "x".repeat(43) }));
    assert.deepEqual([e.status, e.code], [401, "invalid-refresh-token"]);
    const t1 = await sesi.mulai(f.db, 1);
    f.tabel.refreshToken[0].revokedAt = new Date(jam.t);
    e = await galat(sesi.refresh({ refreshToken: t1 }));
    assert.equal(e.code, "invalid-refresh-token");
    f.tabel.refreshToken[0].revokedAt = null;
    jam.t += 31 * 24 * JAM;
    e = await galat(sesi.refresh({ refreshToken: t1 }));
    assert.equal(e.code, "invalid-refresh-token");
  });

  it("akun terhapus tidak dapat refresh dan token tidak terpakai", async () => {
    const { sesi, f } = siap();
    const t1 = await sesi.mulai(f.db, 1);
    f.tabel.user[0].deletedAt = new Date(T0);
    const e = await galat(sesi.refresh({ refreshToken: t1 }));
    assert.equal(e.code, "invalid-refresh-token");
    assert.equal(f.tabel.refreshToken[0].usedAt ?? null, null);
  });

  it("pemakaian ulang dalam 10 detik dan pengganti belum dipakai: 409 refresh-conflict tanpa efek", async () => {
    const { sesi, f, jam } = siap();
    const t1 = await sesi.mulai(f.db, 1);
    await sesi.refresh({ refreshToken: t1 });
    jam.t += 3 * DETIK;
    const sebelum = f.tabel.refreshToken.length;
    const e = await galat(sesi.refresh({ refreshToken: t1 }));
    assert.deepEqual([e.status, e.code], [409, "refresh-conflict"]);
    assert.equal(f.tabel.refreshToken.length, sebelum);
    assert.ok(f.tabel.refreshToken.every((r) => r.revokedAt === null || r.revokedAt === undefined));
  });

  it("pemakaian ulang lewat 10 detik, atau setelah pengganti dipakai: 401 refresh-reuse dan keluarga dicabut", async () => {
    const { sesi, f, jam } = siap();
    const t1 = await sesi.mulai(f.db, 1);
    const h2 = await sesi.refresh({ refreshToken: t1 });
    jam.t += 12 * DETIK;
    let e = await galat(sesi.refresh({ refreshToken: t1 }));
    assert.deepEqual([e.status, e.code], [401, "refresh-reuse"]);
    assert.ok(f.tabel.refreshToken.every((r) => r.revokedAt !== null && r.revokedAt !== undefined));
    e = await galat(sesi.refresh({ refreshToken: h2.refreshToken }));
    assert.equal(e.code, "invalid-refresh-token");

    // Pengganti sudah dipakai: walau dalam 10 detik, token lama dianggap dicuri.
    const b = siap();
    const a1 = await b.sesi.mulai(b.f.db, 1);
    const a2 = await b.sesi.refresh({ refreshToken: a1 });
    await b.sesi.refresh({ refreshToken: a2.refreshToken });
    b.jam.t += 2 * DETIK;
    e = await galat(b.sesi.refresh({ refreshToken: a1 }));
    assert.equal(e.code, "refresh-reuse");
  });

  it("keluarga lain milik pengguna yang sama tidak ikut dicabut saat reuse", async () => {
    const { sesi, f, jam } = siap();
    const perangkatA = await sesi.mulai(f.db, 1);
    const perangkatB = await sesi.mulai(f.db, 1);
    await sesi.refresh({ refreshToken: perangkatA });
    jam.t += 20 * DETIK;
    await galat(sesi.refresh({ refreshToken: perangkatA }));
    const b = f.tabel.refreshToken.find((r) => r.tokenHash === hashToken(perangkatB));
    assert.equal(b.revokedAt ?? null, null);
  });

  it("logout mencabut seluruh keluarga; token tak dikenal tetap selesai tanpa galat", async () => {
    const { sesi, f } = siap();
    const t1 = await sesi.mulai(f.db, 1);
    const h = await sesi.refresh({ refreshToken: t1 });
    await sesi.logout({ refreshToken: h.refreshToken }, { ip: "1.1.1.1" });
    assert.ok(f.tabel.refreshToken.every((r) => r.revokedAt));
    assert.ok(f.tabel.auditLog.some((a) => a.action === "LOGOUT"));
    await sesi.logout({ refreshToken: "y".repeat(43) });
  });
});

describe("sesi: pemulihan kata sandi (K50)", () => {
  it("email tidak dikenal atau akun terhapus: tetap accepted dan tidak ada token maupun email", async () => {
    const { sesi, f } = siap();
    assert.deepEqual(await sesi.lupaPassword({ email: "tidak@ada.com" }), { accepted: true });
    f.tabel.user[1].deletedAt = new Date(T0);
    assert.deepEqual(await sesi.lupaPassword({ email: "ani@example.com" }), { accepted: true });
    assert.equal(f.tabel.accountToken.length + f.tabel.emailOutbox.length, 0);
  });

  it("akun ada: token 1 jam (hanya hash tersimpan), email PASSWORD_RESET bertautan fragmen, token lama dicabut", async () => {
    const { sesi, f, jam } = siap();
    await sesi.lupaPassword({ email: "rey@example.com" }, { ip: "9.9.9.9" });
    jam.t += 10 * 60 * 1000;
    await sesi.lupaPassword({ email: "rey@example.com" });
    assert.equal(f.tabel.accountToken.length, 2);
    assert.ok(f.tabel.accountToken[0].revokedAt);
    assert.equal(f.tabel.accountToken[1].revokedAt ?? null, null);
    assert.equal(f.tabel.accountToken[1].expiresAt.getTime(), jam.t + JAM);
    const mail = f.tabel.emailOutbox[1];
    assert.equal(mail.template, "PASSWORD_RESET");
    assert.equal(mail.toEmail, "rey@example.com");
    const link = JSON.parse(mail.payload).link;
    assert.match(link, /^https:\/\/app\.example\.com\/reset-password#token=[A-Za-z0-9_-]{43}$/);
    const mentah = link.split("#token=")[1];
    assert.equal(f.tabel.accountToken[1].tokenHash, hashToken(mentah));
    assert.equal(JSON.stringify(f.tabel.accountToken).includes(mentah), false);
    assert.equal(JSON.stringify(f.tabel.auditLog).includes(mentah), false);
  });

  it("lebih dari 3 permintaan per jam per akun: tetap accepted tetapi tidak ada email baru", async () => {
    const { sesi, f } = siap();
    for (let i = 0; i < 5; i++) assert.deepEqual(await sesi.lupaPassword({ email: "rey@example.com" }), { accepted: true });
    assert.equal(f.tabel.emailOutbox.length, 3);
  });

  it("APP_BASE_URL kosong: 503 untuk email terdaftar maupun tidak (tidak membedakan)", async () => {
    const { sesi } = siap({ appBaseUrl: null });
    for (const email of ["rey@example.com", "tidak@ada.com"]) {
      const e = await galat(sesi.lupaPassword({ email }));
      assert.deepEqual([e.status, e.code], [503, "service-unavailable"]);
    }
  });

  async function mintaToken(s) {
    await s.sesi.lupaPassword({ email: "rey@example.com" });
    return JSON.parse(s.f.tabel.emailOutbox.at(-1).payload).link.split("#token=")[1];
  }

  it("reset: password diganti, token terpakai, semua refresh dicabut, token akun lain dicabut, email PASSWORD_CHANGED", async () => {
    const s = siap();
    const refresh = await s.sesi.mulai(s.f.db, 1);
    const mentah = await mintaToken(s);
    await s.sesi.lupaPassword({ email: "rey@example.com" }); // token kedua membatalkan yang pertama
    const kedua = JSON.parse(s.f.tabel.emailOutbox.at(-1).payload).link.split("#token=")[1];
    let e = await galat(s.sesi.resetPassword({ token: mentah, newPassword: "baru-12345" }));
    assert.deepEqual([e.status, e.code], [400, "invalid-account-token"]);
    await s.sesi.resetPassword({ token: kedua, newPassword: "baru-12345" }, { ip: "2.2.2.2" });
    assert.equal(s.f.tabel.user[0].passwordHash, "h:baru-12345");
    assert.ok(s.f.tabel.refreshToken.every((r) => r.revokedAt));
    assert.equal(s.f.tabel.emailOutbox.at(-1).template, "PASSWORD_CHANGED");
    assert.ok(s.f.tabel.auditLog.some((a) => a.action === "PASSWORD_RESET"));
    e = await galat(s.sesi.resetPassword({ token: kedua, newPassword: "lain-12345" }));
    assert.equal(e.code, "invalid-account-token");
    e = await galat(s.sesi.refresh({ refreshToken: refresh }));
    assert.equal(e.code, "invalid-refresh-token");
  });

  it("reset: token kedaluwarsa, tak dikenal, atau milik tujuan lain ditolak tanpa mengubah password", async () => {
    const s = siap();
    const mentah = await mintaToken(s);
    s.jam.t += 2 * JAM;
    let e = await galat(s.sesi.resetPassword({ token: mentah, newPassword: "baru-12345" }));
    assert.equal(e.code, "invalid-account-token");
    e = await galat(s.sesi.resetPassword({ token: "z".repeat(43), newPassword: "baru-12345" }));
    assert.equal(e.code, "invalid-account-token");
    s.f.tabel.accountToken[0].purpose = "EMAIL_CHANGE";
    s.jam.t -= 2 * JAM;
    e = await galat(s.sesi.resetPassword({ token: mentah, newPassword: "baru-12345" }));
    assert.equal(e.code, "invalid-account-token");
    assert.equal(s.f.tabel.user[0].passwordHash, "h:rahasia-123");
  });
});

describe("sesi: ganti email (K51)", () => {
  it("password salah, email sama, atau sudah dipakai ditolak; tidak ada token", async () => {
    const { sesi, f } = siap();
    let e = await galat(sesi.mintaGantiEmail(1, { newEmail: "baru@example.com", password: "salah" }));
    assert.deepEqual([e.status, e.code, e.errors[0].field], [400, "validation-failed", "password"]);
    e = await galat(sesi.mintaGantiEmail(1, { newEmail: "rey@example.com", password: "rahasia-123" }));
    assert.equal(e.errors[0].field, "newEmail");
    e = await galat(sesi.mintaGantiEmail(1, { newEmail: "ani@example.com", password: "rahasia-123" }));
    assert.deepEqual([e.status, e.code], [409, "email-taken"]);
    assert.equal(f.tabel.accountToken.length, 0);
  });

  it("permintaan: token 24 jam terikat email baru, konfirmasi ke alamat baru, pemberitahuan tersamar ke alamat lama", async () => {
    const { sesi, f, jam } = siap();
    assert.deepEqual(await sesi.mintaGantiEmail(1, { newEmail: "baru@example.com", password: "rahasia-123" }), { accepted: true });
    const t = f.tabel.accountToken[0];
    assert.deepEqual([t.purpose, t.newEmail, t.expiresAt.getTime()], ["EMAIL_CHANGE", "baru@example.com", jam.t + 24 * JAM]);
    const [konfirmasi, pemberitahuan] = f.tabel.emailOutbox;
    assert.deepEqual([konfirmasi.template, konfirmasi.toEmail, konfirmasi.toUserId ?? null], ["EMAIL_CHANGE_CONFIRM", "baru@example.com", null]);
    assert.match(JSON.parse(konfirmasi.payload).link, /\/confirm-email#token=[A-Za-z0-9_-]{43}$/);
    assert.deepEqual([pemberitahuan.template, pemberitahuan.toEmail], ["EMAIL_CHANGE_NOTICE", "rey@example.com"]);
    assert.equal(JSON.parse(pemberitahuan.payload).newEmailMasked, "b***@example.com");
    assert.equal(pemberitahuan.payload.includes("baru@example.com"), false);
    await sesi.mintaGantiEmail(1, { newEmail: "lain@example.com", password: "rahasia-123" });
    assert.ok(f.tabel.accountToken[0].revokedAt, "permintaan baru mencabut yang lama");
  });

  async function minta(s, newEmail = "baru@example.com") {
    await s.sesi.mintaGantiEmail(1, { newEmail, password: "rahasia-123" });
    return JSON.parse(s.f.tabel.emailOutbox.find((m) => m.template === "EMAIL_CHANGE_CONFIRM" && m.toEmail === newEmail).payload).link.split("#token=")[1];
  }

  it("konfirmasi: email berganti, semua refresh dicabut, EMAIL_CHANGED ke alamat lama, token sekali pakai", async () => {
    const s = siap();
    await s.sesi.mulai(s.f.db, 1);
    const mentah = await minta(s);
    await s.sesi.konfirmasiEmail({ token: mentah }, { ip: "3.3.3.3" });
    assert.equal(s.f.tabel.user[0].email, "baru@example.com");
    assert.ok(s.f.tabel.refreshToken.every((r) => r.revokedAt));
    const selesai = s.f.tabel.emailOutbox.at(-1);
    assert.deepEqual([selesai.template, selesai.toEmail], ["EMAIL_CHANGED", "rey@example.com"]);
    const e = await galat(s.sesi.konfirmasiEmail({ token: mentah }));
    assert.equal(e.code, "invalid-account-token");
  });

  it("konfirmasi: alamat ternyata dipakai akun lain jadi 409 dan token dicabut; kedaluwarsa ditolak", async () => {
    const s = siap();
    const mentah = await minta(s);
    s.f.tabel.user[1].email = "baru@example.com";
    let e = await galat(s.sesi.konfirmasiEmail({ token: mentah }));
    assert.deepEqual([e.status, e.code], [409, "email-taken"]);
    assert.ok(s.f.tabel.accountToken[0].revokedAt);
    assert.equal(s.f.tabel.user[0].email, "rey@example.com");

    const k = siap();
    const m2 = await minta(k, "lain@example.com");
    k.jam.t += 25 * JAM;
    e = await galat(k.sesi.konfirmasiEmail({ token: m2 }));
    assert.equal(e.code, "invalid-account-token");
  });
});

describe("sesi: hapus akun dengan anonimisasi (K52)", () => {
  const dasar = {
    groupMember: [{ id: 1, groupId: 10, userId: 1, role: "MEMBER", status: "ACTIVE" }, { id: 2, groupId: 10, userId: 2, role: "OWNER", status: "ACTIVE" }],
    transaction: [
      { id: 100, groupId: 10, payerId: 1, status: "DRAFT" },
      { id: 101, groupId: 10, payerId: 1, status: "DRAFT" },
      { id: 102, groupId: 10, payerId: 1, status: "PENDING_APPROVAL" },
      { id: 103, groupId: 10, payerId: 2, status: "ACTIVE" },
    ],
    transactionShare: [{ id: 1, transactionId: 101, userId: 1, amount: 5 }],
    receiptExtraction: [{ id: 1, transactionId: 101, version: 1 }],
    approval: [{ id: 1, groupId: 10, subjectType: "TRANSACTION", subjectId: 102, status: "OPEN" }],
    paymentMethod: [{ id: 1, userId: 1, kind: "BANK", provider: "BCA", accountNo: "enc", accountName: "Rey", isActive: true }],
    notification: [{ id: 1, userId: 1, type: "X", payload: "{}" }],
    emailOutbox: [{ id: 1, toUserId: 1, toEmail: "rey@example.com", template: "PASSWORD_RESET", payload: "{}", status: "PENDING" }],
  };

  it("password salah atau konfirmasi bukan HAPUS: 400 tanpa perubahan", async () => {
    const { sesi, f } = siap({ awal: dasar });
    let e = await galat(sesi.hapusAkun(1, { password: "salah", confirm: "HAPUS" }));
    assert.equal(e.errors[0].field, "password");
    e = await galat(sesi.hapusAkun(1, { password: "rahasia-123", confirm: "hapus" }));
    assert.equal(e.errors[0].field, "confirm");
    assert.equal(f.tabel.user[0].deletedAt, null);
  });

  it("penghalang OWNER, BALANCE, dan PENDING_PAYMENT: 409 delete-blocked berisi blockers, tidak ada perubahan", async () => {
    const saldo = new Map([[10, [{ userId: 1, owes: 0, owed: 15000, balance: 15000 }]]]);
    const awal = {
      ...dasar,
      groupMember: [{ id: 1, groupId: 10, userId: 1, role: "OWNER", status: "ACTIVE" }, { id: 2, groupId: 10, userId: 2, role: "MEMBER", status: "ACTIVE" }],
      paymentConfirmation: [{ id: 801, groupId: 10, senderId: 2, receiverId: 1, status: "PENDING" }],
    };
    const { sesi, f } = siap({ awal, saldo });
    const e = await galat(sesi.hapusAkun(1, { password: "rahasia-123", confirm: "HAPUS" }));
    assert.deepEqual([e.status, e.code], [409, "delete-blocked"]);
    assert.deepEqual(e.extra.blockers.map((b) => b.code).sort(), ["BALANCE", "OWNER", "PENDING_PAYMENT"]);
    assert.deepEqual(e.extra.blockers.find((b) => b.code === "BALANCE"), { code: "BALANCE", group: { id: 10, name: "Kos" }, owes: 0, owed: 15000 });
    assert.equal(e.extra.blockers.find((b) => b.code === "PENDING_PAYMENT").paymentId, 801);
    assert.equal(f.tabel.user[0].deletedAt, null);
    assert.equal(f.tabel.groupMember[0].status, "ACTIVE");
  });

  it("lolos: keluar grup dengan penyelesaian otomatis, anonimisasi, metode bayar dikosongkan, token dan notifikasi dihapus", async () => {
    const { sesi, f } = siap({ awal: dasar });
    await sesi.mulai(f.db, 1);
    await sesi.hapusAkun(1, { password: "rahasia-123", confirm: "HAPUS" }, { ip: "4.4.4.4" });
    const u = f.tabel.user[0];
    assert.deepEqual([u.email, u.name, u.notifyByEmail], ["deleted-1@deleted.invalid", "Pengguna terhapus", false]);
    assert.ok(u.deletedAt);
    assert.match(u.passwordHash, /^h:[A-Za-z0-9_-]{43}$/);
    assert.deepEqual([f.tabel.groupMember[0].status, f.tabel.groupMember[0].leftReason], ["LEFT", "ACCOUNT_DELETED"]);
    assert.equal(f.tabel.groupMember[1].status, "ACTIVE");
    // DRAFT tanpa ekstraksi dihapus; DRAFT berekstraksi dan PENDING_APPROVAL ditarik; transaksi aktif orang lain utuh.
    assert.deepEqual(f.tabel.transaction.map((t) => [t.id, t.status]), [[101, "WITHDRAWN"], [102, "WITHDRAWN"], [103, "ACTIVE"]]);
    assert.equal(f.tabel.transactionShare.length, 0);
    assert.equal(f.tabel.approval[0].status, "CANCELLED");
    const pm = f.tabel.paymentMethod[0];
    assert.deepEqual([pm.isActive, pm.accountNo, pm.accountName, pm.provider], [false, null, null, null]);
    assert.equal(f.tabel.notification.length, 0);
    assert.equal(f.tabel.refreshToken.length, 0);
    assert.deepEqual(f.tabel.emailOutbox.map((m) => m.template), ["ACCOUNT_DELETED"]);
    assert.equal(f.tabel.emailOutbox[0].toEmail, "rey@example.com");
    const audit = f.tabel.auditLog.filter((a) => a.groupId === 10 && a.actorId === null);
    assert.ok(audit.length >= 4, "penyelesaian otomatis tercatat dengan actor kosong");
    assert.ok(f.tabel.auditLog.some((a) => a.action === "ACCOUNT_DELETE"));
  });

  it("galat di tengah anonimisasi membatalkan semuanya", async () => {
    const { sesi, f } = siap({ awal: dasar });
    f.s.gagal.add("auditLog.create");
    await galat(sesi.hapusAkun(1, { password: "rahasia-123", confirm: "HAPUS" }));
    assert.equal(f.tabel.user[0].deletedAt, null);
    assert.equal(f.tabel.groupMember[0].status, "ACTIVE");
    assert.equal(f.tabel.transaction.length, 4);
  });
});
