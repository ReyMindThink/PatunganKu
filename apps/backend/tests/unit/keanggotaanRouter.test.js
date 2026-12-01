import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mulaiAplikasi } from "../helpers/http.js";
import { buatAkses } from "../../src/middlewares/access.js";
import { buatRequireAuth } from "../../src/middlewares/requireAuth.js";
import { buatRouterKeanggotaan } from "../../src/routes/keanggotaan.router.js";

const SECRET = "rahasia-uji-router-keanggotaan-yang-cukup-panjang";
const token = (id) => jwt.sign({ sub: String(id) }, SECRET, { algorithm: "HS256", expiresIn: "1h" });
const tabel = { "7:1": { role: "OWNER", status: "ACTIVE" }, "7:2": { role: "MEMBER", status: "ACTIVE" }, "7:3": { role: "MEMBER", status: "LEFT" } };
const dbPalsu = { groupMember: { findUnique: async ({ where }) => tabel[where.groupId_userId.groupId + ":" + where.groupId_userId.userId] ?? null } };
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);

describe("router keanggotaan", async () => {
  const panggilan = [];
  const layanan = new Proxy({}, { get: (_, n) => async (...args) => { panggilan.push({ n, args }); return n === "foto" ? { buffer: PNG, tipe: "image/png" } : { n }; } });
  // Idempotensi palsu: menjalankan aksi langsung, cukup untuk membuktikan penyambungan rute.
  const idempoten = (aksi) => async (req, res) => {
    const h = await aksi(req, {});
    if (h.status === 204) return res.status(204).end();
    return res.status(h.status).json(h.body);
  };
  const r = buatRouterKeanggotaan({ layanan, requireAuth: buatRequireAuth({ secret: SECRET }), requireActiveMember: buatAkses({ db: dbPalsu }).requireActiveMember, idempoten });
  const server = await mulaiAplikasi((app) => app.use("/api/groups", r));
  after(() => server.tutup());
  const minta = async (metode, path, userId, body) => {
    const headers = Number.isInteger(userId) ? { authorization: "Bearer " + token(userId) } : {};
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await fetch(server.url + "/api/groups" + path, { method: metode, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, tipe: res.headers.get("content-type") };
  };

  it("semua rute bergrup memakai requireActiveMember: tanpa token 401, bukan anggota atau mantan 403", async () => {
    const daftar = [["PATCH", "/7", { name: "X" }], ["PUT", "/7/members/2/role", { role: "ADMIN" }], ["POST", "/7/ownership/transfer", { toUserId: 2 }], ["POST", "/7/leave"], ["POST", "/7/members/2/remove", {}], ["DELETE", "/7/photo"], ["GET", "/7/photo"]];
    for (const [m, p, b] of daftar) {
      assert.equal((await minta(m, p, undefined, b)).status, 401, m + p + " tanpa token");
      assert.equal((await minta(m, p, 9, b)).status, 403, m + p + " bukan anggota");
      assert.equal((await minta(m, p, 3, b)).status, 403, m + p + " mantan anggota");
    }
    assert.deepEqual(panggilan, []);
  });
  it("validasi: peran OWNER lewat jalur peran ditolak, nama kosong ditolak, id tak sah 400", async () => {
    assert.equal((await minta("PUT", "/7/members/2/role", 1, { role: "OWNER" })).status, 400);
    assert.equal((await minta("PATCH", "/7", 1, { name: "   " })).status, 400);
    assert.equal((await minta("POST", "/7/ownership/transfer", 1, { toUserId: "2" })).status, 400);
    assert.equal((await minta("PUT", "/7/members/abc/role", 1, { role: "ADMIN" })).status, 400);
    assert.deepEqual(panggilan, []);
  });
  it("anggota aktif sampai ke layanan: keluar 204, keluarkan 204, ubah peran 200, foto dibaca", async () => {
    assert.equal((await minta("POST", "/7/leave", 2)).status, 204);
    assert.equal((await minta("POST", "/7/members/2/remove", 1, { reason: "x" })).status, 204);
    assert.equal((await minta("PUT", "/7/members/2/role", 1, { role: "ADMIN" })).status, 200);
    const foto = await minta("GET", "/7/photo", 2);
    assert.equal(foto.status, 200);
    assert.equal(foto.tipe, "image/png");
    assert.deepEqual(panggilan.map((p) => p.n), ["keluar", "keluarkan", "ubahPeran", "foto"]);
  });
});
