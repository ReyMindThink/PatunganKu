import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buatFakeDb } from "../helpers/fakeDb.js";
import { buatLayananNotifikasi } from "../../src/services/notifikasi.js";

function siap() {
  const f = buatFakeDb({ model: ["notification"], bawaan: { notification: { readAt: null } } });
  return { ...f, l: buatLayananNotifikasi({ db: f.db }) };
}

describe("notifikasi", () => {
  it("buat: dedup penerima, tipe tak dikenal galat, penerima kosong tidak menulis", async () => {
    const s = siap();
    assert.deepEqual(await s.l.buat(s.db, { userIds: [1, 1, 2], groupId: 10, type: "MEMBER_JOINED", payload: { userId: 5 } }), { count: 2 });
    assert.equal(s.tabel.notification.length, 2);
    assert.deepEqual(await s.l.buat(s.db, { userIds: [], type: "MEMBER_JOINED" }), { count: 0 });
    await assert.rejects(() => s.l.buat(s.db, { userIds: [1], type: "ACAK" }), /tipe tidak dikenal/);
  });
  it("daftar hanya milik sendiri, urut terbaru, payload di-parse; belum dibaca dihitung", async () => {
    const s = siap();
    await s.l.buat(s.db, { userIds: [1], groupId: 10, type: "TRANSACTION_ACTIVE", payload: { amount: 5000 } });
    await s.l.buat(s.db, { userIds: [2], groupId: 10, type: "TRANSACTION_ACTIVE" });
    const h = await s.l.daftar(1, { limit: 20 });
    assert.equal(h.data.length, 1);
    assert.deepEqual(h.data[0].payload, { amount: 5000 });
    assert.equal(h.data[0].read, false);
    assert.deepEqual(await s.l.jumlahBelumDibaca(1), { count: 1 });
  });
  it("tandaiBaca tidak menyentuh milik orang lain; tandaiSemua menandai milik sendiri saja", async () => {
    const s = siap();
    await s.l.buat(s.db, { userIds: [1, 2], groupId: 10, type: "MEMBER_JOINED" });
    const idMilik2 = s.tabel.notification.find((n) => n.userId === 2).id;
    await s.l.tandaiBaca(1, idMilik2);
    assert.equal(s.tabel.notification.find((n) => n.id === idMilik2).readAt, null);
    await s.l.tandaiSemua(1, {});
    assert.deepEqual(await s.l.jumlahBelumDibaca(1), { count: 0 });
    assert.deepEqual(await s.l.jumlahBelumDibaca(2), { count: 1 });
  });
});
