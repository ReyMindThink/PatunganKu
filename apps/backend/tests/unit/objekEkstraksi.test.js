import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { objekEkstraksiStruk } from "../../src/utils/objekEkstraksi.js";

const baris = (lebih = {}) => ({
  version: 1,
  source: "AI",
  merchant: "Indomaret",
  purchasedAt: null,
  total: 50000,
  confidence: 0.85,
  rawJson: JSON.stringify({ decision: { status: "VERIFIED", reason: "ok" } }),
  aiModel: "gemini-3.5-flash-lite",
  promptVersion: "v2-min-2",
  createdAt: new Date(1700000000000),
  ...lebih,
});

describe("objekEkstraksiStruk", () => {
  it("tanpa ekstraksi mengembalikan null", () => {
    assert.equal(objekEkstraksiStruk(null, 50000), null);
    assert.equal(objekEkstraksiStruk(undefined, 50000), null);
  });

  it("struk terbaca dan nominal sama: tanpa peringatan", () => {
    const o = objekEkstraksiStruk(baris(), 50000);
    assert.deepEqual(o.warnings, []);
    assert.deepEqual([o.decision, o.reason], ["VERIFIED", "ok"]);
    assert.deepEqual(o.detected, { total: 50000, merchant: "Indomaret", purchasedAt: null, confidence: 0.85 });
  });

  it("nominal berbeda dari total struk: peringatan amount-differs memuat kedua angka", () => {
    const o = objekEkstraksiStruk(baris(), 100000);
    assert.deepEqual(o.warnings, [{ code: "amount-differs", receiptTotal: 50000, amount: 100000 }]);
  });

  it("alasan kegagalan AI diterjemahkan untuk admin", () => {
    for (const [reason, awalan] of [["not-a-receipt", "Foto ini tidak"], ["low-confidence", "AI tidak cukup"], ["total-unreadable", "Total pada struk"]]) {
      const o = objekEkstraksiStruk(baris({ rawJson: JSON.stringify({ decision: { status: "FAILED", reason } }), total: null }), 100000);
      assert.equal(o.reason, reason);
      assert.ok(o.reasonText.startsWith(awalan), reason);
      assert.deepEqual(o.warnings, []);
    }
  });

  it("total null tidak memicu amount-differs", () => {
    assert.deepEqual(objekEkstraksiStruk(baris({ total: null }), 70000).warnings, []);
  });

  it("struk mirip: peringatan duplikat ikut, bersama selisih nominal", () => {
    const o = objekEkstraksiStruk(baris({ rawJson: JSON.stringify({ decision: { status: "NEEDS_REVIEW", reason: "possible-duplicate" } }) }), 60000);
    assert.deepEqual(o.warnings.map((w) => w.code), ["amount-differs", "possible-duplicate"]);
  });

  it("rawJson rusak atau kosong tidak melempar", () => {
    assert.equal(objekEkstraksiStruk(baris({ rawJson: "bukan json" }), 50000).reason, null);
    assert.equal(objekEkstraksiStruk(baris({ rawJson: null }), 50000).decision, null);
  });

  it("alasan tak dikenal tetap diteruskan apa adanya tanpa teks", () => {
    const o = objekEkstraksiStruk(baris({ rawJson: JSON.stringify({ decision: { status: "FAILED", reason: "alasan-baru" } }) }), 50000);
    assert.deepEqual([o.reason, o.reasonText], ["alasan-baru", null]);
  });
});
