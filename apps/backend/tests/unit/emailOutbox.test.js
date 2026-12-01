import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buatFakeDb } from "../helpers/fakeDb.js";
import { buatPekerjaEmail } from "../../src/lib/pekerjaEmail.js";
import { buatPengirimEmail } from "../../src/lib/pengirimEmail.js";
import { susunEmail, TEMPLATE_DIKENAL } from "../../src/utils/templateEmail.js";
import { hashToken, samarkanEmail, buatTokenMentah } from "../../src/utils/tokenAkun.js";

const baris = (id, ekstra = {}) => ({ id, toUserId: null, toEmail: "a@example.com", template: "PASSWORD_RESET", payload: JSON.stringify({ link: "https://x/#token=RAHASIA" + id }), status: "PENDING", attempts: 0, ...ekstra });
const siap = (awal) => buatFakeDb({ model: ["emailOutbox"], awal: { emailOutbox: awal } });

describe("pekerja outbox email (K48)", () => {
  it("mengirim baris PENDING berurutan, menandai SENT, dan mengosongkan payload", async () => {
    const f = siap([baris(1), baris(2)]);
    const terkirim = [];
    const p = buatPekerjaEmail({ db: f.db, kirim: async (m) => terkirim.push(m), sekarang: () => 5 });
    assert.deepEqual(await p.jalankanSekali(), { terkirim: 2, gagal: 0 });
    assert.deepEqual(terkirim.map((m) => m.payload.link), ["https://x/#token=RAHASIA1", "https://x/#token=RAHASIA2"]);
    assert.ok(f.tabel.emailOutbox.every((b) => b.status === "SENT" && b.payload === "{}" && b.sentAt.getTime() === 5));
    assert.deepEqual(await p.jalankanSekali(), { terkirim: 0, gagal: 0 });
  });

  it("gagal kirim: tetap PENDING dengan payload sampai percobaan terakhir, lalu FAILED dan payload kosong; log tanpa isi email", async () => {
    const f = siap([baris(1)]);
    const log = [];
    const p = buatPekerjaEmail({ db: f.db, kirim: async () => { throw new Error("SMTP mati"); }, log: (x) => log.push(x), maksPercobaan: 3 });
    await p.jalankanSekali();
    await p.jalankanSekali();
    assert.deepEqual([f.tabel.emailOutbox[0].status, f.tabel.emailOutbox[0].attempts], ["PENDING", 2]);
    assert.ok(f.tabel.emailOutbox[0].payload.includes("RAHASIA1"));
    await p.jalankanSekali();
    assert.deepEqual([f.tabel.emailOutbox[0].status, f.tabel.emailOutbox[0].payload], ["FAILED", "{}"]);
    assert.equal(log.length, 3);
    assert.equal(log.join(" ").includes("RAHASIA"), false);
    assert.equal(log.join(" ").includes("a@example.com"), false);
    assert.deepEqual(await p.jalankanSekali(), { terkirim: 0, gagal: 0 });
  });

  it("putaran yang tumpang tindih dilewati sehingga satu email tidak terkirim dua kali", async () => {
    const f = siap([baris(1)]);
    let jumlah = 0;
    let lepas;
    const tahan = new Promise((r) => { lepas = r; });
    const p = buatPekerjaEmail({ db: f.db, kirim: async () => { jumlah += 1; await tahan; } });
    const a = p.jalankanSekali();
    const b = await p.jalankanSekali();
    assert.deepEqual(b, { terkirim: 0, gagal: 0 });
    lepas();
    await a;
    assert.equal(jumlah, 1);
  });
});

describe("pengirim email dan templat", () => {
  it("memuat nodemailer malas satu kali dan mengirim dengan subjek dan teks dari templat", async () => {
    const dikirim = [];
    let dimuat = 0;
    const kirim = buatPengirimEmail({
      smtpUrl: "smtp://localhost:1025",
      dari: "PatunganKu <no-reply@x>",
      muat: async () => ({ default: { createTransport: (url) => { dimuat += 1; assert.equal(url, "smtp://localhost:1025"); return { sendMail: async (m) => dikirim.push(m) }; } } }),
    });
    assert.equal(dimuat, 0);
    await kirim({ toEmail: "a@example.com", template: "PASSWORD_RESET", payload: { link: "https://x/reset#token=abc" } });
    await kirim({ toEmail: "a@example.com", template: "PASSWORD_CHANGED", payload: {} });
    assert.equal(dimuat, 1);
    assert.equal(dikirim[0].from, "PatunganKu <no-reply@x>");
    assert.ok(dikirim[0].text.includes("https://x/reset#token=abc"));
    assert.throws(() => buatPengirimEmail({ smtpUrl: "", dari: "x" }));
  });

  it("semua templat terdaftar dapat disusun dan tidak memuat password; templat tak dikenal ditolak", () => {
    for (const t of TEMPLATE_DIKENAL) {
      const { subject, text } = susunEmail(t, { link: "https://x/y", newEmailMasked: "b***@example.com" });
      assert.ok(subject.length > 0 && text.length > 0);
      assert.equal(/password:|kata sandi:/i.test(text), false);
    }
    assert.throws(() => susunEmail("TIDAK_ADA", {}));
  });

  it("token: 32 byte base64url (43 karakter), hash SHA-256 heksadesimal, samar email", () => {
    assert.match(buatTokenMentah(), /^[A-Za-z0-9_-]{43}$/);
    assert.notEqual(buatTokenMentah(), buatTokenMentah());
    assert.match(hashToken("abc"), /^[0-9a-f]{64}$/);
    assert.equal(hashToken("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    assert.equal(samarkanEmail("budi@example.com"), "b***@example.com");
    assert.equal(samarkanEmail("rusak"), "***");
  });
});
