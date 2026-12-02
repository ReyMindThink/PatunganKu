import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buatLayananStruk } from "../../src/services/struk.js";

// Database palsu di memori khusus daftar barang struk. BUKAN bukti SQL Server.
function buatDunia(awal = {}) {
  const s = {
    transaksi: { 5: { id: 5, groupId: 7, payerId: 1, amount: 70000, status: "DRAFT", receiptUrl: "blob-1.bin", receiptStatus: "VERIFIED", imageSha256: "a" } },
    ekstraksi: [],
    ...awal,
  };
  const log = [];
  let nomor = 100;
  const bentuk = (e) => ({ id: e.id, version: e.version, source: e.source, createdAt: e.createdAt, items: e.items.map((b, i) => ({ id: e.id * 100 + i, ...b })) });
  const db = {
    log,
    keadaan: s,
    transaction: {
      findFirst: async (arg) => {
        log.push({ nama: "transaction.findFirst", arg });
        const t = s.transaksi[arg.where.id];
        return t === undefined || t.groupId !== arg.where.groupId ? null : { ...t };
      },
    },
    receiptExtraction: {
      findFirst: async (arg) => {
        log.push({ nama: "receiptExtraction.findFirst", arg });
        let sama = s.ekstraksi.filter((e) => e.transactionId === arg.where.transactionId);
        if (arg.where.source !== undefined) sama = sama.filter((e) => e.source === arg.where.source);
        if (arg.where.items !== undefined) sama = sama.filter((e) => e.items.length > 0);
        if (sama.length === 0) return null;
        const terbaru = sama.reduce((a, b) => (b.version > a.version ? b : a));
        return arg.select.items === undefined ? { version: terbaru.version, merchant: terbaru.merchant } : bentuk(terbaru);
      },
      create: async ({ data }) => {
        log.push({ nama: "receiptExtraction.create", data });
        const e = { ...data, id: nomor++, createdAt: new Date(1700000000000), items: data.items.create };
        s.ekstraksi.push(e);
        return bentuk(e);
      },
    },
  };
  return { db, log, keadaan: s };
}

const layananDari = (db, penyimpanan = {}) => buatLayananStruk({ db, penyimpanan, pemverif: async () => ({}), bacaTransaksi: async () => ({}) });
const galat404Blob = () => {
  const e = new Error("blob hilang");
  e.statusCode = 404;
  return e;
};
const penalang = { userId: 1, groupId: 7, role: "OWNER" };
const anggota = { userId: 2, groupId: 7, role: "MEMBER" };
const galat = (status, code) => (e) => e.status === status && e.code === code;
const baris = (nama, qty, subtotal, lebih = {}) => ({ name: nama, qty, subtotal, ...lebih });
const ekstraksiAi = (lebih = {}) => ({
  transactionId: 5, version: 1, source: "AI", merchant: "Warung Sedap", total: 63636, createdAt: new Date(1699999999000), id: 9,
  items: [{ name: "Nasi Goreng", qty: 1, unitPrice: 25000, subtotal: 25000 }],
  ...lebih,
});

describe("struk.simpanBarang", () => {
  it("menyimpan versi ekstraksi baru bersumber PAYER dan mengembalikan daftarnya", async () => {
    const { db, keadaan } = buatDunia({ ekstraksi: [ekstraksiAi()] });
    const hasil = await layananDari(db).simpanBarang(db, penalang, 5, {
      items: [baris("Nasi Goreng", 1, 25000), baris("Es Teh", 2, 10000), baris("Kerupuk", 1, 5000)],
    });
    const ditulis = keadaan.ekstraksi.at(-1);
    assert.equal(ditulis.source, "PAYER");
    assert.equal(ditulis.version, 2);
    assert.equal(ditulis.createdBy, 1);
    assert.equal(hasil.source, "PAYER");
    assert.deepEqual(hasil.items.map((b) => [b.name, b.qty, b.subtotal]), [["Nasi Goreng", 1, 25000], ["Es Teh", 2, 10000], ["Kerupuk", 1, 5000]]);
  });

  it("jumlah baris boleh berbeda dari nominal: selisihnya dilaporkan sebagai pajak atau biaya lain", async () => {
    const { db } = buatDunia();
    const hasil = await layananDari(db).simpanBarang(db, penalang, 5, { items: [baris("Paket", 1, 63636)] });
    assert.deepEqual([hasil.itemsTotal, hasil.amount, hasil.difference], [63636, 70000, 6364]);
  });

  it("arithmeticOk menandai apakah jumlah baris sama persis dengan nominal", async () => {
    const pas = buatDunia();
    await layananDari(pas.db).simpanBarang(pas.db, penalang, 5, { items: [baris("Paket", 1, 70000)] });
    assert.equal(pas.keadaan.ekstraksi.at(-1).arithmeticOk, true);
    const beda = buatDunia();
    await layananDari(beda.db).simpanBarang(beda.db, penalang, 5, { items: [baris("Paket", 1, 63636)] });
    assert.equal(beda.keadaan.ekstraksi.at(-1).arithmeticOk, false);
  });

  it("harga satuan diturunkan dari total baris bila membagi pas, selain itu nol, dan dipakai bila dikirim", async () => {
    const { db, keadaan } = buatDunia();
    await layananDari(db).simpanBarang(db, penalang, 5, {
      items: [baris("Es Teh", 2, 10000), baris("Gorengan", 3, 10000), baris("Paket", 2, 30000, { unitPrice: 12000 })],
    });
    assert.deepEqual(keadaan.ekstraksi.at(-1).items.map((b) => b.unitPrice), [5000, 0, 12000]);
  });

  it("nama toko dibawa dari versi sebelumnya bila tidak dikirim, dan dapat diganti atau dikosongkan", async () => {
    const bawa = buatDunia({ ekstraksi: [ekstraksiAi()] });
    await layananDari(bawa.db).simpanBarang(bawa.db, penalang, 5, { items: [] });
    assert.equal(bawa.keadaan.ekstraksi.at(-1).merchant, "Warung Sedap");
    const ganti = buatDunia({ ekstraksi: [ekstraksiAi()] });
    await layananDari(ganti.db).simpanBarang(ganti.db, penalang, 5, { items: [], merchant: "Kedai Kopi" });
    assert.equal(ganti.keadaan.ekstraksi.at(-1).merchant, "Kedai Kopi");
    const kosong = buatDunia({ ekstraksi: [ekstraksiAi()] });
    await layananDari(kosong.db).simpanBarang(kosong.db, penalang, 5, { items: [], merchant: null });
    assert.equal(kosong.keadaan.ekstraksi.at(-1).merchant, null);
  });

  it("transaksi yang sudah dikirim tidak dapat diubah daftarnya", async () => {
    for (const status of ["PENDING_APPROVAL", "ACTIVE", "TAKEN_DOWN"]) {
      const { db, keadaan } = buatDunia();
      keadaan.transaksi[5].status = status;
      await assert.rejects(() => layananDari(db).simpanBarang(db, penalang, 5, { items: [baris("X", 1, 1000)] }), galat(409, "invalid-state"));
      assert.equal(keadaan.ekstraksi.length, 0);
    }
  });

  it("bukan penalang ditolak: draf 404, dan anggota lain tidak dapat menulis", async () => {
    const { db, keadaan } = buatDunia();
    await assert.rejects(() => layananDari(db).simpanBarang(db, anggota, 5, { items: [] }), galat(404, "not-found"));
    keadaan.transaksi[5].status = "ACTIVE";
    await assert.rejects(() => layananDari(db).simpanBarang(db, anggota, 5, { items: [] }), galat(403, "forbidden"));
  });

  it("transaksi grup lain 404 tanpa menulis", async () => {
    const { db, keadaan } = buatDunia();
    await assert.rejects(() => layananDari(db).simpanBarang(db, { ...penalang, groupId: 8 }, 5, { items: [] }), galat(404, "not-found"));
    assert.equal(keadaan.ekstraksi.length, 0);
  });
});

describe("struk.barang", () => {
  it("tanpa ekstraksi sama sekali: daftar kosong dan nominal tetap dilaporkan", async () => {
    const { db } = buatDunia();
    assert.deepEqual(await layananDari(db).barang(penalang, 5), {
      source: null, version: null, savedAt: null, items: [], itemsTotal: 0, amount: 70000, difference: 70000,
    });
  });

  it("hanya bacaan AI: dipakai apa adanya", async () => {
    const { db } = buatDunia({ ekstraksi: [ekstraksiAi()] });
    const hasil = await layananDari(db).barang(penalang, 5);
    assert.equal(hasil.source, "AI");
    assert.deepEqual(hasil.items.map((b) => b.name), ["Nasi Goreng"]);
  });

  it("suntingan penalang menang atas bacaan AI", async () => {
    const { db } = buatDunia({ ekstraksi: [ekstraksiAi()] });
    const l = layananDari(db);
    await l.simpanBarang(db, penalang, 5, { items: [baris("Mie Ayam", 1, 20000)] });
    const hasil = await l.barang(penalang, 5);
    assert.deepEqual([hasil.source, hasil.version], ["PAYER", 2]);
    assert.deepEqual(hasil.items.map((b) => b.name), ["Mie Ayam"]);
  });

  it("penalang mengosongkan daftar: hasilnya kosong, bukan kembali ke bacaan AI", async () => {
    const { db } = buatDunia({ ekstraksi: [ekstraksiAi()] });
    const l = layananDari(db);
    await l.simpanBarang(db, penalang, 5, { items: [] });
    const hasil = await l.barang(penalang, 5);
    assert.deepEqual([hasil.source, hasil.items, hasil.itemsTotal], ["PAYER", [], 0]);
  });

  it("draf hanya terbaca penalangnya; setelah aktif, anggota lain boleh membaca", async () => {
    const { db, keadaan } = buatDunia({ ekstraksi: [ekstraksiAi()] });
    await assert.rejects(() => layananDari(db).barang(anggota, 5), galat(404, "not-found"));
    keadaan.transaksi[5].status = "ACTIVE";
    assert.equal((await layananDari(db).barang(anggota, 5)).source, "AI");
  });

  it("tanpa db disuntikkan adalah kesalahan pemrogram, bukan galat pengguna", async () => {
    const layanan = buatLayananStruk({ penyimpanan: {}, pemverif: async () => ({}), bacaTransaksi: async () => ({}) });
    await assert.rejects(() => layanan.barang(penalang, 5), /db belum disuntikkan/);
  });
});

describe("struk.foto", () => {
  const penyimpanan = (isi) => ({ unduh: async () => isi });

  it("mengembalikan isi dan tipe berkas apa adanya untuk tipe gambar yang kita unggah", async () => {
    for (const tipe of ["image/jpeg", "image/png", "image/webp"]) {
      const { db } = buatDunia();
      const hasil = await layananDari(db, penyimpanan({ buffer: Buffer.from("isi"), tipe })).foto(penalang, 5);
      assert.deepEqual([hasil.buffer.toString(), hasil.tipe], ["isi", tipe]);
    }
  });

  it("tipe tak dikenal dilayani sebagai octet-stream, bukan ditebak browser", async () => {
    const { db } = buatDunia();
    const hasil = await layananDari(db, penyimpanan({ buffer: Buffer.from("isi"), tipe: "text/html" })).foto(penalang, 5);
    assert.equal(hasil.tipe, "application/octet-stream");
  });

  it("transaksi tanpa struk: 404, dan penyimpanan tidak disentuh", async () => {
    const { db, keadaan } = buatDunia();
    keadaan.transaksi[5].receiptUrl = null;
    let disentuh = false;
    const p = { unduh: async () => { disentuh = true; return {}; } };
    await assert.rejects(() => layananDari(db, p).foto(penalang, 5), galat(404, "not-found"));
    assert.equal(disentuh, false);
  });

  it("blob yang hilang menjadi 404, bukan 500", async () => {
    const { db } = buatDunia();
    const p = { unduh: async () => { throw galat404Blob(); } };
    await assert.rejects(() => layananDari(db, p).foto(penalang, 5), galat(404, "not-found"));
  });

  it("galat penyimpanan lain tidak disamarkan menjadi 404", async () => {
    const { db } = buatDunia();
    const p = { unduh: async () => { throw new Error("azurite mati"); } };
    await assert.rejects(() => layananDari(db, p).foto(penalang, 5), /azurite mati/);
  });

  it("draf hanya terlihat penalangnya; setelah aktif, anggota lain boleh melihat", async () => {
    const { db, keadaan } = buatDunia();
    const p = penyimpanan({ buffer: Buffer.from("isi"), tipe: "image/jpeg" });
    await assert.rejects(() => layananDari(db, p).foto(anggota, 5), galat(404, "not-found"));
    keadaan.transaksi[5].status = "ACTIVE";
    assert.equal((await layananDari(db, p).foto(anggota, 5)).tipe, "image/jpeg");
  });
});
