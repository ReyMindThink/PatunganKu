import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buatFakeDb } from "../helpers/fakeDb.js";
import { buatLayananKeanggotaan } from "../../src/services/keanggotaan.js";

const MODEL = ["user", "group", "groupMember", "transaction", "transactionShare", "approval", "receiptExtraction", "auditLog"];
const RELASI = { groupMember: { user: ["user", "userId"] } };
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

function siap({ saldo = {}, anggota } = {}) {
  const f = buatFakeDb({
    model: MODEL,
    relasi: RELASI,
    bawaan: { groupMember: { leftAt: null, leftReason: null } },
    awal: {
      user: [{ id: 1, name: "Rey" }, { id: 2, name: "Ani" }, { id: 3, name: "Budi" }, { id: 4, name: "Cici" }],
      group: [{ id: 10, name: "Kos", photoUrl: null }],
      groupMember: anggota ?? [
        { id: 1, groupId: 10, userId: 1, role: "OWNER", status: "ACTIVE", joinedAt: new Date(1) },
        { id: 2, groupId: 10, userId: 2, role: "ADMIN", status: "ACTIVE", joinedAt: new Date(2) },
        { id: 3, groupId: 10, userId: 3, role: "MEMBER", status: "ACTIVE", joinedAt: new Date(3) },
        { id: 4, groupId: 10, userId: 4, role: "MEMBER", status: "ACTIVE", joinedAt: new Date(4) },
      ],
    },
  });
  const notif = [];
  const blob = { simpan: async () => "foto-baru.png", hapus: async () => {}, unduh: async () => ({ buffer: PNG, tipe: "image/png" }) };
  const layanan = buatLayananKeanggotaan({
    db: f.db,
    ledger: { rincian: async (g, u) => saldo[u] ?? { owes: 0, owed: 0 } },
    penyimpananFoto: blob,
    notifikasi: { buat: async (tx, n) => notif.push(n) },
    sekarang: () => 1_700_000_000_000,
  });
  const baris = (id) => f.tabel.groupMember.find((m) => m.id === id);
  const audit = (a) => f.tabel.auditLog.filter((x) => x.action === a);
  return { l: layanan, f, notif, baris, audit, tx: f.db };
}
const owner = { userId: 1, groupId: 10, role: "OWNER" };
const admin = { userId: 2, groupId: 10, role: "ADMIN" };
const anggotaBiasa = { userId: 3, groupId: 10, role: "MEMBER" };
const kode = async (p) => p.then(() => null, (e) => ({ status: e.status, code: e.code, blockers: e.extra?.blockers }));

describe("keanggotaan: ubah peran", () => {
  it("OWNER mengangkat anggota menjadi ADMIN, dicatat, dan anggota diberi tahu", async () => {
    const s = siap();
    const r = await s.l.ubahPeran(s.tx, owner, 3, "ADMIN");
    assert.equal(r.role, "ADMIN");
    assert.equal(s.baris(3).role, "ADMIN");
    assert.equal(s.audit("ROLE_CHANGE").length, 1);
    assert.deepEqual(s.notif[0].userIds, [3]);
    assert.equal(s.notif[0].type, "MEMBERSHIP_CHANGED");
  });
  it("OWNER menurunkan ADMIN menjadi MEMBER", async () => {
    const s = siap();
    assert.equal((await s.l.ubahPeran(s.tx, owner, 2, "MEMBER")).role, "MEMBER");
  });
  it("selain OWNER ditolak 403; diri sendiri dan OWNER 409; sasaran bukan anggota aktif 409", async () => {
    const s = siap();
    assert.equal((await kode(s.l.ubahPeran(s.tx, admin, 3, "ADMIN"))).status, 403);
    assert.equal((await kode(s.l.ubahPeran(s.tx, owner, 1, "ADMIN"))).status, 409);
    assert.equal((await kode(s.l.ubahPeran(s.tx, owner, 99, "ADMIN"))).status, 409);
    s.baris(4).status = "LEFT";
    assert.equal((await kode(s.l.ubahPeran(s.tx, owner, 4, "ADMIN"))).status, 409);
    assert.equal(s.audit("ROLE_CHANGE").length, 0);
  });
  it("peran sama tidak menulis riwayat", async () => {
    const s = siap();
    await s.l.ubahPeran(s.tx, owner, 2, "ADMIN");
    assert.equal(s.audit("ROLE_CHANGE").length, 0);
  });
});

describe("keanggotaan: serah terima OWNER", () => {
  it("OWNER lama menjadi ADMIN dan ADMIN sasaran menjadi OWNER", async () => {
    const s = siap();
    const r = await s.l.serahTerima(s.tx, owner, 2);
    assert.deepEqual(r, { owner: { id: 2, name: "Ani" } });
    assert.equal(s.baris(1).role, "ADMIN");
    assert.equal(s.baris(2).role, "OWNER");
    assert.equal(s.f.tabel.groupMember.filter((m) => m.role === "OWNER" && m.status === "ACTIVE").length, 1);
    assert.equal(s.audit("OWNERSHIP_TRANSFER").length, 1);
  });
  it("sasaran harus ADMIN aktif, pemanggil harus OWNER, bukan diri sendiri", async () => {
    const s = siap();
    assert.equal((await kode(s.l.serahTerima(s.tx, owner, 3))).status, 409);
    assert.equal((await kode(s.l.serahTerima(s.tx, owner, 1))).status, 409);
    assert.equal((await kode(s.l.serahTerima(s.tx, admin, 2))).status, 403);
    assert.equal(s.baris(1).role, "OWNER");
  });
});

describe("keanggotaan: keluar sendiri", () => {
  it("anggota tanpa saldo keluar; status LEFT, riwayat, dan admin diberi tahu", async () => {
    const s = siap();
    await s.l.keluar(s.tx, anggotaBiasa);
    assert.equal(s.baris(3).status, "LEFT");
    assert.equal(s.baris(3).leftReason, "SELF_LEAVE");
    assert.equal(s.audit("MEMBER_LEAVE").length, 1);
    assert.deepEqual(s.notif[0].userIds.sort(), [1, 2]);
    assert.equal(s.notif[0].type, "MEMBER_LEFT");
  });
  it("OWNER tidak bisa keluar (blocker OWNER)", async () => {
    const s = siap();
    const e = await kode(s.l.keluar(s.tx, owner));
    assert.equal(e.code, "leave-blocked");
    assert.deepEqual(e.blockers.map((b) => b.code), ["OWNER"]);
    assert.equal(s.baris(1).status, "ACTIVE");
  });
  it("saldo tidak nol menghalangi keluar (blocker BALANCE)", async () => {
    const s = siap({ saldo: { 3: { owes: 5000, owed: 0 } } });
    const e = await kode(s.l.keluar(s.tx, anggotaBiasa));
    assert.equal(e.status, 409);
    assert.deepEqual(e.blockers.map((b) => b.code), ["BALANCE"]);
    assert.equal(s.baris(3).status, "ACTIVE");
  });
  it("draf milik yang keluar ikut diselesaikan", async () => {
    const s = siap();
    s.f.tabel.transaction.push({ id: 1, groupId: 10, payerId: 3, status: "DRAFT" });
    await s.l.keluar(s.tx, anggotaBiasa);
    assert.equal(s.f.tabel.transaction.length, 0);
  });
});

describe("keanggotaan: dikeluarkan admin", () => {
  it("ADMIN mengeluarkan anggota biasa: REMOVED, riwayat memuat alasan, notifikasi tanpa alasan", async () => {
    const s = siap();
    await s.l.keluarkan(s.tx, admin, 3, { reason: "Tidak aktif", overrideBalance: false });
    assert.equal(s.baris(3).status, "REMOVED");
    assert.equal(s.audit("MEMBER_REMOVE")[0].reason, "Tidak aktif");
    assert.equal(JSON.stringify(s.notif).includes("Tidak aktif"), false);
    assert.deepEqual(s.notif[0].userIds, [3]);
  });
  it("anggota biasa 403; OWNER 403; ADMIN 409; diri sendiri 400; bukan anggota 404", async () => {
    const s = siap();
    const o = { reason: undefined, overrideBalance: false };
    assert.equal((await kode(s.l.keluarkan(s.tx, anggotaBiasa, 4, o))).status, 403);
    assert.equal((await kode(s.l.keluarkan(s.tx, admin, 1, o))).status, 403);
    assert.equal((await kode(s.l.keluarkan(s.tx, owner, 2, o))).status, 409);
    assert.equal((await kode(s.l.keluarkan(s.tx, owner, 1, o))).status, 400);
    assert.equal((await kode(s.l.keluarkan(s.tx, owner, 99, o))).status, 404);
  });
  it("saldo menghalangi kecuali override dengan alasan; override ditulis OVERRIDE_LEAVE", async () => {
    const s = siap({ saldo: { 3: { owes: 0, owed: 7000 } } });
    assert.equal((await kode(s.l.keluarkan(s.tx, admin, 3, { overrideBalance: false }))).code, "leave-blocked");
    assert.equal((await kode(s.l.keluarkan(s.tx, admin, 3, { overrideBalance: true }))).status, 400);
    assert.equal(s.baris(3).status, "ACTIVE");
    await s.l.keluarkan(s.tx, admin, 3, { overrideBalance: true, reason: "Sudah disepakati" });
    assert.equal(s.baris(3).status, "REMOVED");
    assert.equal(s.audit("OVERRIDE_LEAVE").length, 1);
  });
});

describe("keanggotaan: profil grup", () => {
  it("nama diubah oleh admin saja", async () => {
    const s = siap();
    assert.deepEqual(await s.l.ubahNama(s.tx, admin, { name: "Kos Baru" }), { id: 10, name: "Kos Baru" });
    assert.equal(s.f.tabel.group[0].name, "Kos Baru");
    assert.equal((await kode(s.l.ubahNama(s.tx, anggotaBiasa, { name: "X" }))).status, 403);
  });
  it("foto: format salah 415, terlalu besar 413, anggota biasa 403, admin berhasil", async () => {
    const s = siap();
    assert.equal((await kode(s.l.ubahFoto(s.tx, admin, { buffer: Buffer.from("bukan gambar") }))).status, 415);
    assert.equal((await kode(s.l.ubahFoto(s.tx, admin, { buffer: Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]) }))).status, 413);
    assert.equal((await kode(s.l.ubahFoto(s.tx, anggotaBiasa, { buffer: PNG }))).status, 403);
    assert.deepEqual(await s.l.ubahFoto(s.tx, admin, { buffer: PNG }), { id: 10, hasPhoto: true });
    assert.equal(s.f.tabel.group[0].photoUrl, "foto-baru.png");
    assert.deepEqual(await s.l.foto({ groupId: 10 }), { buffer: PNG, tipe: "image/png" });
    assert.deepEqual(await s.l.hapusFoto(s.tx, admin), { id: 10, hasPhoto: false });
    assert.equal((await kode(s.l.foto({ groupId: 10 }))).status, 404);
  });
});
