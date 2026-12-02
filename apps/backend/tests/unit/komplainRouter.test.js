import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mulaiAplikasi } from "../helpers/http.js";
import { buatAkses } from "../../src/middlewares/access.js";
import { buatRequireAuth } from "../../src/middlewares/requireAuth.js";
import { buatRouterKomplain } from "../../src/routes/komplain.router.js";

const SECRET = "rahasia-uji-router-komplain-yang-cukup-panjang";
const token = (id) => jwt.sign({ sub: String(id) }, SECRET, { algorithm: "HS256", expiresIn: "1h" });
const tabel = { "7:1": { role: "OWNER", status: "ACTIVE" }, "7:2": { role: "MEMBER", status: "ACTIVE" }, "7:3": { role: "MEMBER", status: "LEFT" } };
const dbPalsu = { groupMember: { findUnique: async ({ where }) => tabel[where.groupId_userId.groupId + ":" + where.groupId_userId.userId] ?? null } };

describe("router komplain", async () => {
  const panggilan = [];
  const layanan = new Proxy({}, {
    get: (_, n) => async (...args) => {
      panggilan.push({ n, args });
      return n === "daftar" ? { data: [{ id: 9 }], nextCursor: "kursor", hasMore: true } : { n };
    },
  });
  const idempoten = (aksi) => async (req, res) => {
    const h = await aksi(req, {});
    return res.status(h.status).json(h.body);
  };
  const r = buatRouterKomplain({ layanan, requireAuth: buatRequireAuth({ secret: SECRET }), requireActiveMember: buatAkses({ db: dbPalsu }).requireActiveMember, idempoten });
  const server = await mulaiAplikasi((app) => app.use("/api/groups", r));
  after(() => server.tutup());
  const minta = async (metode, path, userId, body) => {
    const headers = Number.isInteger(userId) ? { authorization: "Bearer " + token(userId) } : {};
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await fetch(server.url + "/api/groups" + path, { method: metode, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const bersih = () => {
    panggilan.length = 0;
  };

  it("semua rute memakai requireActiveMember: tanpa token 401, bukan anggota atau mantan 403", async () => {
    const daftar = [
      ["POST", "/7/transactions/5/complaints", { message: "salah hitung" }],
      ["GET", "/7/complaints"],
      ["GET", "/7/complaints/9"],
      ["POST", "/7/complaints/9/decision", { decision: "REJECTED" }],
    ];
    for (const [m, p, b] of daftar) {
      assert.equal((await minta(m, p, undefined, b)).status, 401, m + p + " tanpa token");
      assert.equal((await minta(m, p, 9, b)).status, 403, m + p + " bukan anggota");
      assert.equal((await minta(m, p, 3, b)).status, 403, m + p + " mantan anggota");
    }
    assert.deepEqual(panggilan, []);
  });

  it("validasi badan: pesan terlalu pendek, terlalu panjang, dan keputusan tak dikenal ditolak 400", async () => {
    bersih();
    assert.equal((await minta("POST", "/7/transactions/5/complaints", 1, { message: "ok" })).status, 400);
    assert.equal((await minta("POST", "/7/transactions/5/complaints", 1, { message: "x".repeat(501) })).status, 400);
    assert.equal((await minta("POST", "/7/transactions/5/complaints", 1, {})).status, 400);
    assert.equal((await minta("POST", "/7/complaints/9/decision", 1, { decision: "MAYBE" })).status, 400);
    assert.deepEqual(panggilan, []);
  });

  it("menerima komplain wajib beralasan; menolak boleh tanpa alasan", async () => {
    bersih();
    const tanpa = await minta("POST", "/7/complaints/9/decision", 1, { decision: "ACCEPTED" });
    assert.equal(tanpa.status, 400);
    assert.equal(tanpa.body.errors[0].field, "reason");
    assert.equal((await minta("POST", "/7/complaints/9/decision", 1, { decision: "ACCEPTED", reason: "Struk salah" })).status, 200);
    assert.equal((await minta("POST", "/7/complaints/9/decision", 1, { decision: "REJECTED" })).status, 200);
    assert.deepEqual(panggilan.map((p) => p.n), ["putuskan", "putuskan"]);
  });

  it("id tak sah di path ditolak 400 tanpa memanggil layanan", async () => {
    bersih();
    assert.equal((await minta("POST", "/7/transactions/abc/complaints", 1, { message: "salah hitung" })).status, 400);
    assert.equal((await minta("GET", "/7/complaints/abc", 1)).status, 400);
    assert.equal((await minta("GET", "/abc/complaints", 1)).status, 400);
    assert.deepEqual(panggilan, []);
  });

  it("ajukan menjawab 201 dan meneruskan transactionId sebagai angka", async () => {
    bersih();
    const res = await minta("POST", "/7/transactions/5/complaints", 2, { message: "Porsi saya dihitung dua kali" });
    assert.equal(res.status, 201);
    assert.deepEqual(panggilan[0].args[2], 5);
    assert.deepEqual(panggilan[0].args[3], { message: "Porsi saya dihitung dua kali" });
    assert.deepEqual(panggilan[0].args[1], { userId: 2, groupId: 7, role: "MEMBER" });
  });

  it("status pada query disaring: nilai tak dikenal 400", async () => {
    bersih();
    assert.equal((await minta("GET", "/7/complaints?status=OPEN", 1)).status, 200);
    assert.equal((await minta("GET", "/7/complaints?status=SALAH", 1)).status, 400);
    assert.deepEqual(panggilan.map((p) => p.n), ["daftar"]);
  });

  it("tanpa query, limit bawaan tetap terisi supaya paginasi tidak menerima undefined", async () => {
    bersih();
    assert.equal((await minta("GET", "/7/complaints", 1)).status, 200);
    assert.deepEqual(panggilan[0].args[1], { limit: 20 });
  });

  it("daftar memakai amplop paginasi yang sama dengan endpoint berkursor lain", async () => {
    bersih();
    const h = await minta("GET", "/7/complaints", 1);
    assert.deepEqual(h.body, { data: [{ id: 9 }], page: { nextCursor: "kursor", hasMore: true } });
  });

  it("limit di atas batas ditolak 400, bukan dipotong diam-diam", async () => {
    bersih();
    assert.equal((await minta("GET", "/7/complaints?limit=101", 1)).status, 400);
    assert.equal((await minta("GET", "/7/complaints?limit=100", 1)).status, 200);
    assert.equal(panggilan[0].args[1].limit, 100);
  });
});
