// Rangkuman tugas di layar detail grup (K58). Pabrik murni: db, ledger, dan layanan approval
// disuntik. Hanya hitungan: daftarnya diambil layar dari endpoint masing-masing, supaya satu
// panggilan ini tetap murah dan tidak menggandakan aturan siapa melihat apa.
//
// Angka komplain mengikuti aturan yang sama dengan daftarnya: admin melihat seluruh grup,
// anggota biasa hanya miliknya sendiri.
import { GROUP_ROLE } from "../config/constants.js";

export function buatLayananTugasGrup({ db, ledger, approval }) {
  async function tugas(ctx) {
    const admin = ctx.role === GROUP_ROLE.OWNER || ctx.role === GROUP_ROLE.ADMIN;
    const approvalsToVote = await approval.jumlahPerluSuaraGrup(ctx.userId, ctx.groupId, ctx.role);
    const transactionsAwaitingAdmin = admin
      ? await db.transaction.count({ where: { groupId: ctx.groupId, status: "PENDING_APPROVAL" } })
      : null;
    const complaintsOpen = await db.complaint.count({
      where: admin ? { groupId: ctx.groupId, status: "OPEN" } : { groupId: ctx.groupId, status: "OPEN", userId: ctx.userId },
    });
    // Transfer yang dikirim anggota lain kepada saya. Yang sudah diputuskan tetap dihitung supaya
    // layar bisa menampilkan riwayatnya, bukan hanya yang menunggu keputusan saya.
    const masukTertunda = await db.paymentConfirmation.count({ where: { groupId: ctx.groupId, receiverId: ctx.userId, status: "PENDING" } });
    const masukSemua = await db.paymentConfirmation.count({ where: { groupId: ctx.groupId, receiverId: ctx.userId } });
    const jumlahMasuk = { pending: masukTertunda, total: masukSemua };
    const saldo = await ledger.rincian(ctx.groupId, ctx.userId);
    return {
      myRole: ctx.role,
      isAdmin: admin,
      approvalsToVote,
      transactionsAwaitingAdmin,
      complaintsOpen,
      incomingPayments: jumlahMasuk,
      myBalance: saldo.owed - saldo.owes,
    };
  }

  return { tugas };
}
