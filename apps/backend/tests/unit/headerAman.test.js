import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { mulaiAplikasi } from "../helpers/http.js";
import { HEADER_AMAN, buatHeaderAman } from "../../src/middlewares/headerAman.js";

const DIHARAPKAN = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
  "cache-control": "no-store",
};

describe("header pengaman", async () => {
  const server = await mulaiAplikasi((app) => {
    app.use(buatHeaderAman());
    app.get("/ok", (req, res) => res.json({ data: 1 }));
    app.get("/galat", () => { throw new Error("rahasia internal"); });
    app.get("/bukti", (req, res) => { res.set("Cache-Control", "private, no-store"); res.send("x"); });
    app.get("/timpa-lain", (req, res) => { res.set("X-Frame-Options", "SAMEORIGIN"); res.send("x"); });
  });
  after(() => server.tutup());
  const ambil = (path, opsi) => fetch(server.url + path, opsi);
  const cek = (res) => { for (const [k, v] of Object.entries(DIHARAPKAN)) assert.equal(res.headers.get(k), v, k); };

  it("daftar header tetap dan tidak dapat diubah", () => {
    assert.deepEqual(Object.fromEntries(Object.entries(HEADER_AMAN).map(([k, v]) => [k.toLowerCase(), v])), DIHARAPKAN);
    assert.equal(Object.isFrozen(HEADER_AMAN), true);
  });

  it("respons sukses memuat semua header dan tidak memuat X-Powered-By", async () => {
    const res = await ambil("/ok");
    assert.equal(res.status, 200);
    cek(res);
    assert.equal(res.headers.get("x-powered-by"), null);
  });

  it("respons galat 500 (isi generik) dan 404 juga memuat semua header tanpa X-Powered-By", async () => {
    const g = await ambil("/galat");
    assert.equal(g.status, 500);
    cek(g);
    assert.equal(g.headers.get("x-powered-by"), null);
    assert.equal((await g.text()).includes("rahasia internal"), false);
    const n = await ambil("/tidak-ada");
    assert.equal(n.status, 404);
    cek(n);
    assert.equal(n.headers.get("x-powered-by"), null);
  });

  it("berlaku untuk semua metode, termasuk OPTIONS dan POST", async () => {
    for (const metode of ["POST", "PUT", "DELETE", "OPTIONS"]) {
      const res = await ambil("/ok", { method: metode });
      cek(res);
      assert.equal(res.headers.get("x-powered-by"), null, metode);
    }
  });

  it("rute yang menetapkan Cache-Control sendiri menang atas bawaan, header lain tetap", async () => {
    const res = await ambil("/bukti");
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("x-frame-options"), "DENY");
  });

  it("rute yang sengaja menimpa header lain dihormati (middleware hanya menetapkan bawaan)", async () => {
    assert.equal((await ambil("/timpa-lain")).headers.get("x-frame-options"), "SAMEORIGIN");
  });

  it("HSTS tidak dikirim dari aplikasi (tugas reverse proxy), begitu pula CORP dan Permissions-Policy", async () => {
    const res = await ambil("/ok");
    for (const nama of ["strict-transport-security", "cross-origin-resource-policy", "permissions-policy"]) assert.equal(res.headers.get(nama), null, nama);
  });

  it("middleware memanggil next tepat sekali dan tidak mengakhiri respons", () => {
    const dipasang = {};
    let next = 0;
    const res = { removeHeader: () => {}, setHeader: (k, v) => { dipasang[k] = v; } };
    buatHeaderAman()({}, res, () => { next += 1; });
    assert.equal(next, 1);
    assert.deepEqual(dipasang, HEADER_AMAN);
  });
});
