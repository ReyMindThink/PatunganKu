// Ringkasan hasil verifikasi struk untuk layar detail transaksi (api-contract 9.1). Murni.
// Admin yang mengonfirmasi perlu tahu kenapa AI gagal membaca dan apakah nominal yang diajukan
// berbeda dari total yang terbaca, karena nominal boleh dikoreksi pembayar setelah verifikasi.
//
// Peringatan amount-differs sengaja dihitung ulang di sini, bukan dibaca dari rawJson: nominal
// bisa berubah setelah verifikasi, sehingga peringatan yang tersimpan saat itu bisa basi.

const ALASAN = {
  "not-a-receipt": "Foto ini tidak dikenali sebagai struk.",
  "low-confidence": "AI tidak cukup yakin foto ini struk.",
  "total-unreadable": "Total pada struk tidak terbaca.",
  "possible-duplicate": "Isi struk mirip dengan struk lain di grup ini.",
  ok: "Struk terbaca.",
};

// ekstraksi: baris ReceiptExtraction terakhir atau null. amount: nominal transaksi sekarang.
export function objekEkstraksiStruk(ekstraksi, amount) {
  if (ekstraksi === null || ekstraksi === undefined) return null;
  let keputusan = null;
  try {
    keputusan = JSON.parse(ekstraksi.rawJson ?? "{}").decision ?? null;
  } catch {
    keputusan = null;
  }
  const reason = keputusan === null ? null : (keputusan.reason ?? null);
  const warnings = [];
  if (ekstraksi.total !== null && ekstraksi.total !== undefined && ekstraksi.total !== amount) {
    warnings.push({ code: "amount-differs", receiptTotal: ekstraksi.total, amount });
  }
  if (reason === "possible-duplicate") warnings.push({ code: "possible-duplicate" });
  return {
    version: ekstraksi.version,
    source: ekstraksi.source,
    decision: keputusan === null ? null : (keputusan.status ?? null),
    reason,
    reasonText: reason === null ? null : (ALASAN[reason] ?? null),
    detected: {
      total: ekstraksi.total ?? null,
      merchant: ekstraksi.merchant ?? null,
      purchasedAt: ekstraksi.purchasedAt ?? null,
      confidence: ekstraksi.confidence ?? null,
    },
    warnings,
    aiModel: ekstraksi.aiModel ?? null,
    promptVersion: ekstraksi.promptVersion ?? null,
    checkedAt: ekstraksi.createdAt,
  };
}
