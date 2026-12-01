// Penyelesaian otomatis saat seseorang keluar, dikeluarkan, atau akunnya dihapus (architecture K31).
// Murni selain tx. Semua baris riwayat bertanda actorId kosong (dilakukan sistem). Pemanggil menulis
// baris riwayat keanggotaannya sendiri (MEMBER_LEAVE atau MEMBER_REMOVE) dan memeriksa penghalang
// lebih dulu. Ledger tidak berubah: mantan anggota tetap tampil selama saldonya tidak nol.
import { catatAudit } from "./audit.js";

// status: "LEFT" atau "REMOVED". alasan: penyebab singkat untuk kolom leftReason dan riwayat.
export async function selesaikanKeluar(tx, { userId, groupId, status, alasan, waktu = new Date() }) {
  const milik = await tx.transaction.findMany({ where: { groupId, payerId: userId, status: { in: ["DRAFT", "PENDING_APPROVAL"] } }, select: { id: true, status: true } });
  for (const t of milik) {
    if (t.status === "DRAFT") {
      const ekstraksi = await tx.receiptExtraction.count({ where: { transactionId: t.id } });
      await tx.transactionShare.deleteMany({ where: { transactionId: t.id } });
      if (ekstraksi === 0) {
        await tx.transaction.deleteMany({ where: { id: t.id, status: "DRAFT" } });
      } else {
        // Ekstraksi tambah-saja menahan penghapusan fisik: draf ditarik, tidak dihapus.
        await tx.transaction.updateMany({ where: { id: t.id, status: "DRAFT" }, data: { status: "WITHDRAWN" } });
      }
      await catatAudit(tx, {
        groupId, actorId: null, transactionId: ekstraksi === 0 ? null : t.id, entity: "Transaction", entityId: t.id, action: "TRANSACTION_WITHDRAW",
        oldValue: { status: "DRAFT" }, newValue: { status: ekstraksi === 0 ? "DELETED" : "WITHDRAWN", cause: alasan },
      });
    } else {
      await tx.transaction.updateMany({ where: { id: t.id, status: "PENDING_APPROVAL" }, data: { status: "WITHDRAWN" } });
      await tx.approval.updateMany({ where: { groupId, subjectType: "TRANSACTION", subjectId: t.id, status: "OPEN" }, data: { status: "CANCELLED", decidedAt: waktu } });
      await catatAudit(tx, {
        groupId, actorId: null, transactionId: t.id, entity: "Transaction", entityId: t.id, action: "TRANSACTION_WITHDRAW",
        oldValue: { status: "PENDING_APPROVAL" }, newValue: { status: "WITHDRAWN", cause: alasan },
      });
    }
  }
  const hasil = await tx.groupMember.updateMany({ where: { groupId, userId, status: "ACTIVE" }, data: { status, leftAt: waktu, leftReason: alasan } });
  return { berubah: hasil.count === 1, transaksiDitarik: milik.length };
}
