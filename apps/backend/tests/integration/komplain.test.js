// Komplain transaksi di SQL Server nyata (K57): tabel Complaint beserta CHECK-nya, router dan
// layanan asli, idempotensi asli, dan pembalikan tanggungan lewat ledger tambah-saja.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { prisma, harusDitolak } from "../helpers/db.js";
import { buatUser, buatGrup, buatAnggota, buatTransaksi, buatLedger } from "../helpers/factories.js";
import { mulaiAplikasi } from "../helpers/http.js";
import { buatAkses } from "../../src/middlewares/access.js";
import { buatRequireAuth } from "../../src/middlewares/requireAuth.js";
import { buatIdempotensi } from "../../src/utils/idempotency.js";
import { buatLayananLedger } from "../../src/services/ledger.js";
import { buatLayananKomplain } from "../../src/services/komplain.js";
import { buatRouterKomplain } from "../../src/routes/komplain.router.js";

const SECRET = "rahasia-integrasi-komplain-yang-cukup-panjang-abcdef";
const token = (id) => jwt.sign({ sub: String(id) }, SECRET, { algorithm: "HS256", expiresIn: "1h" });
const ledger = buatLayananLedger({ db: prisma });

describe("komplain transaksi di SQL Server", () => {
  let server;
  before(async () => {
    const idempoten = buatIdempotensi({ db: prisma }).idempoten;
    server = await mulaiAplikasi((app) => {
      app.use("/api/groups", buatRouterKomplain({
        layanan: buatLayananKomplain({ db: prisma, ledger }),
        requireAuth: buatRequireAuth({ secret: SECRET }),
        requireActiveMember: buatAkses({ db: prisma }).requireActiveMember,
        idempoten,
      }));
    });
  });
  after(async () => {
    await server.tutup();
    await prisma.$disconnect();
  });

  async function kirim(path, { metode = "GET", body, user, kunci } = {}) {
    const headers = { "content-type": "application/json" };
    if (user) headers.authorization = "Bearer " + token(user.id);
    if (kunci) headers["idempotency-key"] = kunci;
    const res = await fetch(server.url + "/api/groups" + path, { method: metode, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const teks = await res.text();
    return { res, status: res.status, teks, body: teks === "" ? null : JSON.parse(teks) };
  }
  const tulis = (path, metode, user, body, kunci = randomUUID()) => kirim(path, { metode, user, body, kunci });

  // Grup: pemilik (admin), penalang, dan satu anggota yang ditagih. Transaksi ACTIVE dengan satu
  // CHARGE: pengadu berutang 30.000 kepada penalang.
  async function buatRuang({ penalangAdmin = false } = {}) {
    const pemilik = await buatUser();
    const penalang = await buatUser();
    const pengadu = await buatUser();
    const grup = await buatGrup(pemilik.id);
    await buatAnggota(grup.id, pemilik.id, { role: "OWNER" });
    await buatAnggota(grup.id, penalang.id, { role: penalangAdmin ? "ADMIN" : "MEMBER" });
    await buatAnggota(grup.id, pengadu.id);
    const transaksi = await buatTransaksi(grup.id, penalang.id, { status: "ACTIVE", amount: 60000 });
    // Hanya peserta (punya bagian) yang boleh komplain.
    for (const u of [penalang, pengadu]) {
      await prisma.transactionShare.create({ data: { transactionId: transaksi.id, userId: u.id, amount: 30000, consent: "ACCEPTED" } });
    }
    await buatLedger(grup.id, {
      type: "CHARGE", sign: 1, amount: 30000n, debtorUserId: pengadu.id, creditorUserId: penalang.id,
      category: "GROUP", transactionId: transaksi.id, createdBy: penalang.id,
    });
    return { pemilik, penalang, pengadu, grup, transaksi, base: "/" + grup.id };
  }
  const saldo = async (grupId, userId) => (await ledger.rincian(grupId, userId)).owes;

  it("mengajukan komplain: tersimpan OPEN, terbaca admin, dan replay Idempotency-Key tidak menggandakan", async () => {
    const r = await buatRuang();
    const kunci = randomUUID();
    const path = r.base + "/transactions/" + r.transaksi.id + "/complaints";
    const h = await tulis(path, "POST", r.pengadu, { message: "Porsi saya dihitung dua kali" }, kunci);
    assert.equal(h.status, 201);
    assert.equal(h.body.data.status, "OPEN");
    assert.equal(h.body.data.by.id, r.pengadu.id);

    const ulang = await tulis(path, "POST", r.pengadu, { message: "Porsi saya dihitung dua kali" }, kunci);
    assert.equal(ulang.res.headers.get("idempotent-replay"), "true");
    assert.equal(await prisma.complaint.count({ where: { transactionId: r.transaksi.id } }), 1);

    const dilihatAdmin = await kirim(r.base + "/complaints", { user: r.pemilik });
    assert.equal(dilihatAdmin.body.data.length, 1);
    assert.deepEqual(dilihatAdmin.body.page, { nextCursor: null, hasMore: false });
    const dilihatPenalang = await kirim(r.base + "/complaints", { user: r.penalang });
    assert.deepEqual(dilihatPenalang.body.data, []);
  });

  it("komplain diterima: transaksi TAKEN_DOWN, CHARGE dibalik REVERSAL, saldo pengadu kembali nol", async () => {
    const r = await buatRuang();
    assert.equal(await saldo(r.grup.id, r.pengadu.id), 30000);
    const k = (await tulis(r.base + "/transactions/" + r.transaksi.id + "/complaints", "POST", r.pengadu, { message: "Saya tidak ikut makan" })).body.data;

    const putus = await tulis(r.base + "/complaints/" + k.id + "/decision", "POST", r.pemilik, { decision: "ACCEPTED", reason: "Pembagian salah" });
    assert.equal(putus.status, 200);
    assert.equal(putus.body.data.status, "ACCEPTED");
    assert.equal(putus.body.data.decidedBy.id, r.pemilik.id);

    assert.equal((await prisma.transaction.findUnique({ where: { id: r.transaksi.id } })).status, "TAKEN_DOWN");
    const balik = await prisma.ledgerEntry.findMany({ where: { transactionId: r.transaksi.id, type: "REVERSAL" } });
    assert.equal(balik.length, 1);
    assert.equal(await saldo(r.grup.id, r.pengadu.id), 0);
    const riwayat = await prisma.auditLog.findMany({ where: { transactionId: r.transaksi.id, action: "TAKEDOWN" } });
    assert.equal(riwayat.length, 1);
    assert.equal(riwayat[0].reason, "Pembagian salah");
  });

  it("komplain ditolak: transaksi tetap ACTIVE dan ledger tidak bertambah", async () => {
    const r = await buatRuang();
    const k = (await tulis(r.base + "/transactions/" + r.transaksi.id + "/complaints", "POST", r.pengadu, { message: "Nominalnya terlalu besar" })).body.data;
    const sebelum = await prisma.ledgerEntry.count({ where: { transactionId: r.transaksi.id } });

    const putus = await tulis(r.base + "/complaints/" + k.id + "/decision", "POST", r.pemilik, { decision: "REJECTED", reason: "Sudah sesuai struk" });
    assert.equal(putus.status, 200);
    assert.equal((await prisma.transaction.findUnique({ where: { id: r.transaksi.id } })).status, "ACTIVE");
    assert.equal(await prisma.ledgerEntry.count({ where: { transactionId: r.transaksi.id } }), sebelum);
    assert.equal(await saldo(r.grup.id, r.pengadu.id), 30000);

    const lagi = await tulis(r.base + "/complaints/" + k.id + "/decision", "POST", r.pemilik, { decision: "ACCEPTED", reason: "Berubah pikiran" });
    assert.equal(lagi.status, 409);
    assert.equal(lagi.body.code, "invalid-state");
  });

  it("penalang yang juga admin tidak memutuskan komplain atas transaksinya sendiri", async () => {
    const r = await buatRuang({ penalangAdmin: true });
    const k = (await tulis(r.base + "/transactions/" + r.transaksi.id + "/complaints", "POST", r.pengadu, { message: "Saya tidak ikut" })).body.data;
    const h = await tulis(r.base + "/complaints/" + k.id + "/decision", "POST", r.penalang, { decision: "REJECTED", reason: "Sudah benar" });
    assert.equal(h.status, 409);
    assert.equal(h.body.code, "payer-cannot-decide");
    assert.equal((await prisma.complaint.findUnique({ where: { id: k.id } })).status, "OPEN");
  });

  it("anggota biasa tidak dapat memutuskan, dan transaksi yang belum ACTIVE tidak dapat dikomplain", async () => {
    const r = await buatRuang();
    const k = (await tulis(r.base + "/transactions/" + r.transaksi.id + "/complaints", "POST", r.pengadu, { message: "Saya tidak ikut" })).body.data;
    const h = await tulis(r.base + "/complaints/" + k.id + "/decision", "POST", r.pengadu, { decision: "ACCEPTED", reason: "Karena saya bilang" });
    assert.equal(h.status, 403);

    const draf = await buatTransaksi(r.grup.id, r.penalang.id, { status: "PENDING_APPROVAL", amount: 1000 });
    const tolak = await tulis(r.base + "/transactions/" + draf.id + "/complaints", "POST", r.pengadu, { message: "Belum dikonfirmasi" });
    assert.equal(tolak.status, 409);
    assert.equal(tolak.body.code, "invalid-state");
  });

  it("CHECK database: status di luar daftar dan keputusan tanpa pemutus ditolak", async () => {
    const r = await buatRuang();
    const dasar = { groupId: r.grup.id, transactionId: r.transaksi.id, userId: r.pengadu.id, message: "uji" };
    // Keputusan diisi lengkap supaya hanya CK_Complaint_status yang mungkin dilanggar: status di luar
    // daftar tanpa pemutus melanggar dua CHECK sekaligus, dan SQL Server bebas melaporkan yang mana saja.
    await harusDitolak(
      () => prisma.complaint.create({ data: { ...dasar, status: "MAYBE", decidedBy: r.pemilik.id, decidedAt: new Date() } }),
      "CK_Complaint_status",
      "status tak dikenal",
    );
    await harusDitolak(() => prisma.complaint.create({ data: { ...dasar, status: "ACCEPTED" } }), "CK_Complaint_decided", "diputuskan tanpa pemutus");
    await harusDitolak(
      () => prisma.complaint.create({ data: { ...dasar, status: "OPEN", decidedBy: r.pemilik.id, decidedAt: new Date() } }),
      "CK_Complaint_decided",
      "OPEN tetapi sudah ada pemutus",
    );
  });
});
