import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mulaiAplikasi } from "../helpers/http.js";
import { buatFakeDb } from "../helpers/fakeDb.js";
import { buatLayananAkun } from "../../src/services/akun.js";
import { buatLayananSesi } from "../../src/services/sesi.js";
import { buatPembatasAkun, buatRouterAkun } from "../../src/routes/akun.router.js";
import { buatRequireAuth } from "../../src/middlewares/requireAuth.js";
import { HttpError } from "../../src/utils/httpError.js";

const SECRET = "rahasia-uji-yang-cukup-panjang-32-karakter-abc";
const TOKEN = "t".repeat(43);
const MENIT = 60 * 1000;

describe("router akun: rute sesi dan pemulihan (api-contract 14.3, 14.8 sampai 14.10)", () => {
  const buka = [];
  after(() => Promise.all(buka.map((s) => s.tutup())));

  async function siap() {
    const jam = { t: 1_700_000_000_000 };
    const panggilan = [];
    const rekam = (nama, hasil = undefined) => async (...a) => {
      panggilan.push([nama, ...a]);
      if (hasil instanceof Error) throw hasil;
      return hasil;
    };
    const sesi = {
      refresh: rekam("refresh", { accessToken: "a", refreshToken: "r", refreshMode: "BODY", expiresIn: 900 }),
      logout: rekam("logout"),
      lupaPassword: rekam("lupa", { accepted: true }),
      resetPassword: rekam("reset"),
      konfirmasiEmail: rekam("konfirmasi"),
      mintaGantiEmail: rekam("minta", { accepted: true }),
      hapusAkun: rekam("hapus"),
    };
    const server = await mulaiAplikasi((app) => {
      const { auth, me } = buatRouterAkun({
        layanan: { profil: async () => ({}) },
        sesi,
        requireAuth: buatRequireAuth({ secret: SECRET }),
        pembatas: buatPembatasAkun({ sekarang: () => jam.t }),
      });
      app.use("/api/auth", auth);
      app.use("/api/me", me);
    });
    buka.push(server);
    const kirim = async (path, body, { token } = {}) => {
      const headers = { "content-type": "application/json" };
      if (token) headers.authorization = "Bearer " + token;
      const res = await fetch(server.url + path, { method: "POST", headers, body: JSON.stringify(body) });
      const teks = await res.text();
      return { status: res.status, body: teks === "" ? null : JSON.parse(teks), res };
    };
    return { kirim, panggilan, jam, sesi };
  }

  const jwtSah = async () => (await import("jsonwebtoken")).default.sign({ sub: "7" }, SECRET, { algorithm: "HS256", expiresIn: "5m" });

  it("refresh: 200 dengan bentuk token; body harus berisi refreshToken sah; tanpa Authorization", async () => {
    const { kirim, panggilan } = await siap();
    const r = await kirim("/api/auth/refresh", { refreshToken: TOKEN });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.data, { accessToken: "a", refreshToken: "r", refreshMode: "BODY", expiresIn: 900 });
    assert.deepEqual(panggilan[0][1], { refreshToken: TOKEN });
    for (const buruk of [{}, { refreshToken: "pendek" }, { refreshToken: "spasi " + "x".repeat(40) }]) {
      const g = await kirim("/api/auth/refresh", buruk);
      assert.equal(g.status, 400);
      assert.equal(g.body.code, "validation-failed");
    }
  });

  it("refresh: galat layanan (401 reuse, 409 conflict) diteruskan apa adanya", async () => {
    const s = await siap();
    s.sesi.refresh = async () => {
      throw new HttpError(409, "refresh-conflict", "x");
    };
    // router memegang referensi objek yang sama, jadi penggantian properti berlaku.
    const r = await s.kirim("/api/auth/refresh", { refreshToken: TOKEN });
    assert.deepEqual([r.status, r.body.code], [409, "refresh-conflict"]);
  });

  it("logout: 204 tanpa isi; forgot: selalu 202 dengan { accepted: true }; reset dan confirm: 204", async () => {
    const { kirim, panggilan } = await siap();
    assert.equal((await kirim("/api/auth/logout", { refreshToken: TOKEN })).status, 204);
    const f = await kirim("/api/auth/password/forgot", { email: "  REY@Example.com " });
    assert.deepEqual([f.status, f.body], [202, { data: { accepted: true } }]);
    assert.equal(panggilan.find((p) => p[0] === "lupa")[1].email, "rey@example.com");
    assert.equal((await kirim("/api/auth/password/forgot", { email: "bukan-email" })).status, 400);
    assert.equal((await kirim("/api/auth/password/reset", { token: TOKEN, newPassword: "baru-12345" })).status, 204);
    assert.equal((await kirim("/api/auth/password/reset", { token: TOKEN, newPassword: "pendek" })).status, 400);
    assert.equal((await kirim("/api/auth/email/confirm", { token: TOKEN })).status, 204);
  });

  it("forgot: 3 per jam per pasangan (IP, email) dan 10 per jam per IP dibatasi dengan 429 dan Retry-After", async () => {
    const { kirim } = await siap();
    for (let i = 0; i < 3; i++) assert.equal((await kirim("/api/auth/password/forgot", { email: "a@example.com" })).status, 202);
    const r = await kirim("/api/auth/password/forgot", { email: "a@example.com" });
    assert.deepEqual([r.status, r.body.code], [429, "rate-limited"]);
    assert.ok(Number(r.res.headers.get("retry-after")) > 0);
    // email lain dari IP yang sama masih lolos sampai batas IP (10): 4 permintaan di atas sudah terhitung
    for (let i = 0; i < 6; i++) assert.equal((await kirim("/api/auth/password/forgot", { email: "b" + i + "@example.com" })).status, 202);
    assert.equal((await kirim("/api/auth/password/forgot", { email: "c@example.com" })).status, 429);
  });

  it("email/change dan deletion wajib login; berbagi satu hitungan 5 per 15 menit dengan ganti password", async () => {
    const { kirim, jam } = await siap();
    assert.equal((await kirim("/api/me/email/change", { newEmail: "b@example.com", password: "x" })).status, 401);
    assert.equal((await kirim("/api/me/deletion", { password: "x", confirm: "HAPUS" })).status, 401);
    const token = await jwtSah();
    const e = await kirim("/api/me/email/change", { newEmail: "  B@Example.com", password: "x" }, { token });
    assert.deepEqual([e.status, e.body], [202, { data: { accepted: true } }]);
    assert.equal((await kirim("/api/me/email/change", { newEmail: "salah", password: "x" }, { token })).status, 400);
    assert.equal((await kirim("/api/me/deletion", { password: "x", confirm: "hapus" }, { token })).status, 400);
    assert.equal((await kirim("/api/me/deletion", { password: "x", confirm: "HAPUS" }, { token })).status, 204);
    for (let i = 0; i < 3; i++) await kirim("/api/me/email/change", { newEmail: "c@example.com", password: "x" }, { token });
    const r = await kirim("/api/me/deletion", { password: "x", confirm: "HAPUS" }, { token });
    assert.equal(r.status, 429);
    jam.t += 16 * MENIT;
    assert.equal((await kirim("/api/me/deletion", { password: "x", confirm: "HAPUS" }, { token })).status, 204);
  });

  it("tanpa layanan sesi rute-rute ini tidak ada (404): kompatibel dengan pemasangan lama", async () => {
    const server = await mulaiAplikasi((app) => {
      const { auth } = buatRouterAkun({ layanan: {}, requireAuth: buatRequireAuth({ secret: SECRET }) });
      app.use("/api/auth", auth);
    });
    buka.push(server);
    const res = await fetch(server.url + "/api/auth/refresh", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    assert.equal(res.status, 404);
  });
});

describe("layanan akun dengan sesi: refresh token pada daftar, masuk, dan ganti password", () => {
  function siap() {
    const f = buatFakeDb({
      model: ["user", "refreshToken", "accountToken", "emailOutbox", "auditLog"],
      bawaan: { user: { notifyByEmail: false, deletedAt: null }, refreshToken: { usedAt: null, revokedAt: null, replacedByTokenId: null } },
    });
    const hash = async (p) => "h:" + p;
    const bandingkan = async (p, h) => h === "h:" + p;
    const sesi = buatLayananSesi({ db: f.db, ledger: {}, jwtSecret: SECRET, jwtExpiresIn: "15m", appBaseUrl: "https://a.example.com", hash, bandingkan });
    const akun = buatLayananAkun({ db: f.db, jwtSecret: SECRET, jwtExpiresIn: "15m", hash, bandingkan, sesi });
    return { f, akun, sesi };
  }

  it("daftar dan masuk: refreshMode BODY dengan refresh token; hanya hash tersimpan", async () => {
    const { f, akun } = siap();
    const d = await akun.daftar({ email: "rey@example.com", password: "rahasia-123", name: "Rey" });
    assert.equal(d.refreshMode, "BODY");
    assert.equal(typeof d.refreshToken, "string");
    assert.equal(JSON.stringify(f.tabel.refreshToken).includes(d.refreshToken), false);
    const m = await akun.masuk({ email: "rey@example.com", password: "rahasia-123" });
    assert.equal(m.refreshMode, "BODY");
    assert.equal(f.tabel.refreshToken.length, 2);
    assert.notEqual(f.tabel.refreshToken[0].familyId, f.tabel.refreshToken[1].familyId);
  });

  it("ganti password: semua refresh lama dicabut dan perangkat ini mendapat sesi baru", async () => {
    const { f, akun, sesi } = siap();
    const d = await akun.daftar({ email: "rey@example.com", password: "rahasia-123", name: "Rey" });
    await akun.masuk({ email: "rey@example.com", password: "rahasia-123" });
    const baru = await akun.gantiPassword(d.user.id, { currentPassword: "rahasia-123", newPassword: "baru-12345" });
    assert.equal(baru.refreshMode, "BODY");
    const aktif = f.tabel.refreshToken.filter((r) => r.revokedAt === null);
    assert.equal(aktif.length, 1);
    await assert.rejects(sesi.refresh({ refreshToken: d.refreshToken }), (e) => e.code === "invalid-refresh-token");
    const ok = await sesi.refresh({ refreshToken: baru.refreshToken });
    assert.equal(ok.refreshMode, "BODY");
  });

  it("akun terhapus ditolak /api/me (401 unauthorized) walau token akses masih berlaku", async () => {
    const { f, akun } = siap();
    const d = await akun.daftar({ email: "rey@example.com", password: "rahasia-123", name: "Rey" });
    f.tabel.user[0].deletedAt = new Date();
    await assert.rejects(akun.profil(d.user.id), (e) => e.status === 401 && e.code === "unauthorized");
  });
});
