import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buatPembacaStrukLokal } from "../../src/lib/pembacaStrukLokal.js";

const JAWABAN = {
  versi: { deteksi: "2026-12-01-r2", pipeline: "2026-12-02-p1" },
  is_struk: true,
  yolo: { skor: 0.74, ambang: 0.3, terdeteksi: true },
  ocr: { sumber: "potongan", valid: true },
  hasil: {
    nama_toko: "Indomaret",
    items: [{ nama: "Nasi Goreng", qty: 1, harga: 25000 }],
    total: 44000,
    subtotal: 40000,
    selisih_dari_item: 4000,
    peringatan: ["jumlah item 40000 berbeda dari total 44000"],
  },
  waktu_detik: { total: 1.83 },
};

const buat = (balas, opsi = {}) => {
  const panggilan = [];
  const fetchFn = async (url, init) => {
    panggilan.push({ url, init });
    return balas;
  };
  return { verifikasi: buatPembacaStrukLokal({ baseUrl: "http://10.0.0.4:8000", fetchFn, catat: () => {}, ...opsi }), panggilan };
};
const sukses = (data) => ({ ok: true, status: 200, json: async () => data });
const buffer = Buffer.from([1, 2, 3]);

describe("pembacaStrukLokal", () => {
  it("memetakan jawaban modul ke bentuk yang dipakai layanan struk", async () => {
    const { verifikasi } = buat(sukses(JAWABAN));
    assert.deepEqual(await verifikasi(buffer, "image/jpeg"), {
      isReceipt: true,
      total: 44000,
      confidence: 1,
      merchant: "Indomaret",
      purchasedAt: null,
      items: [{ name: "Nasi Goreng", qty: 1, subtotal: 25000 }],
      aiModel: "2026-12-01-r2",
      promptVersion: "2026-12-02-p1",
    });
  });

  it("merapikan item: baris tanpa nama atau harga tidak sah dibuang, qty tak sah jadi 1", async () => {
    const jawaban = {
      ...JAWABAN,
      hasil: {
        ...JAWABAN.hasil,
        items: [
          { nama: "  Kopi  ", qty: 2, harga: 30000 },
          { nama: "", qty: 1, harga: 5000 },
          { nama: "Mie", qty: 0, harga: 20000 },
          { nama: "Rusak", qty: 1, harga: 12.5 },
          { nama: "Negatif", qty: 1, harga: -1 },
        ],
      },
    };
    const { verifikasi } = buat(sukses(jawaban));
    const hasil = await verifikasi(buffer, "image/jpeg");
    assert.deepEqual(hasil.items, [
      { name: "Kopi", qty: 2, subtotal: 30000 },
      { name: "Mie", qty: 1, subtotal: 20000 },
    ]);
  });

  it("tanpa daftar item di jawaban modul, items berupa daftar kosong", async () => {
    const { verifikasi } = buat(sukses({ ...JAWABAN, hasil: { nama_toko: "X", total: 1000 } }));
    assert.deepEqual((await verifikasi(buffer, "image/jpeg")).items, []);
  });

  it("mengirim multipart ke /baca-struk pada alamat yang diberikan", async () => {
    const { verifikasi, panggilan } = buat(sukses(JAWABAN));
    await verifikasi(buffer, "image/png");
    assert.equal(panggilan[0].url, "http://10.0.0.4:8000/baca-struk");
    assert.equal(panggilan[0].init.method, "POST");
    assert.ok(panggilan[0].init.body instanceof FormData);
    assert.equal(panggilan[0].init.body.get("file").type, "image/png");
  });

  it("garis miring berlebih di akhir alamat tidak menggandakan pemisah", async () => {
    const { verifikasi, panggilan } = buat(sukses(JAWABAN), { baseUrl: "http://10.0.0.4:8000///" });
    await verifikasi(buffer, "image/jpeg");
    assert.equal(panggilan[0].url, "http://10.0.0.4:8000/baca-struk");
  });

  it("bukan struk: hasil null, confidence 0, dan total null", async () => {
    const { verifikasi } = buat(sukses({ versi: JAWABAN.versi, is_struk: false, hasil: null }));
    const h = await verifikasi(buffer, "image/jpeg");
    assert.deepEqual([h.isReceipt, h.confidence, h.total, h.merchant], [false, 0, null, null]);
  });

  it("total tidak terbaca tetap null, bukan nol", async () => {
    const { verifikasi } = buat(sukses({ ...JAWABAN, hasil: { ...JAWABAN.hasil, total: null } }));
    assert.equal((await verifikasi(buffer, "image/jpeg")).total, null);
  });

  it("total di luar batas wajar atau bukan bilangan bulat diabaikan", async () => {
    for (const total of [0, -5000, 2000000001, 44000.5]) {
      const { verifikasi } = buat(sukses({ ...JAWABAN, hasil: { ...JAWABAN.hasil, total } }));
      assert.equal((await verifikasi(buffer, "image/jpeg")).total, null, "total " + total);
    }
  });

  it("nama toko kosong menjadi null dan yang panjang dipotong 200 karakter", async () => {
    const { verifikasi } = buat(sukses({ ...JAWABAN, hasil: { ...JAWABAN.hasil, nama_toko: "   " } }));
    assert.equal((await verifikasi(buffer, "image/jpeg")).merchant, null);
    const panjang = buat(sukses({ ...JAWABAN, hasil: { ...JAWABAN.hasil, nama_toko: "T".repeat(260) } }));
    assert.equal((await panjang.verifikasi(buffer, "image/jpeg")).merchant.length, 200);
  });

  it("tanpa blok versi tetap jalan dengan penanda bawaan", async () => {
    const { verifikasi } = buat(sukses({ is_struk: true, hasil: { total: 10000 } }));
    const h = await verifikasi(buffer, "image/jpeg");
    assert.deepEqual([h.aiModel, h.promptVersion], ["struk-lokal", "pipeline-?"]);
  });

  it("status bukan 2xx menjadi 502 upstream-error", async () => {
    const { verifikasi } = buat({ ok: false, status: 500, json: async () => ({}) });
    await assert.rejects(() => verifikasi(buffer, "image/jpeg"), (e) => e.status === 502 && e.code === "upstream-error");
  });

  it("jawaban tanpa is_struk ditolak sebagai respons tidak sah", async () => {
    const { verifikasi } = buat(sukses({ hasil: { total: 1000 } }));
    await assert.rejects(() => verifikasi(buffer, "image/jpeg"), (e) => e.status === 502);
  });

  it("batas waktu dan gagal terhubung menjadi 502 dengan pesan berbeda", async () => {
    const habis = buatPembacaStrukLokal({
      baseUrl: "http://x",
      fetchFn: async () => {
        const e = new Error("habis");
        e.name = "TimeoutError";
        throw e;
      },
      catat: () => {},
    });
    await assert.rejects(() => habis(buffer, "image/jpeg"), (e) => e.status === 502 && e.message.includes("tepat waktu"));
    const putus = buatPembacaStrukLokal({
      baseUrl: "http://x",
      fetchFn: async () => {
        throw new TypeError("gagal");
      },
      catat: () => {},
    });
    await assert.rejects(() => putus(buffer, "image/jpeg"), (e) => e.status === 502 && e.message.includes("dihubungi"));
  });

  it("alamat kosong adalah kesalahan konfigurasi, bukan galat layanan luar", async () => {
    const tanpa = buatPembacaStrukLokal({ baseUrl: "", fetchFn: async () => sukses(JAWABAN), catat: () => {} });
    await assert.rejects(() => tanpa(buffer, "image/jpeg"), /STRUK_READER_URL belum diisi/);
  });

  it("rincian galat tidak memuat alamat layanan di pesan untuk pengguna", async () => {
    const dicatat = [];
    const { verifikasi } = buat({ ok: false, status: 503, json: async () => ({}) }, { catat: (p) => dicatat.push(p) });
    await assert.rejects(() => verifikasi(buffer, "image/jpeg"), (e) => e.message.includes("10.0.0.4") === false);
    assert.ok(dicatat[0].includes("HTTP 503"));
  });
});
