import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buatLayananTugasGrup } from "../../src/services/tugasGrup.js";

function buat(awal = {}) {
  const s = { menunggu: 3, komplain: 2, masukTertunda: 1, masukSemua: 4, owes: 45000, owed: 5000, perluSuara: 2, ...awal };
  const log = [];
  const db = {
    transaction: {
      count: async (arg) => {
        log.push({ nama: "transaction.count", arg });
        return s.menunggu;
      },
    },
    complaint: {
      count: async (arg) => {
        log.push({ nama: "complaint.count", arg });
        return s.komplain;
      },
    },
    paymentConfirmation: {
      count: async (arg) => {
        log.push({ nama: "paymentConfirmation.count", arg });
        return arg.where.status === "PENDING" ? s.masukTertunda : s.masukSemua;
      },
    },
  };
  const ledger = { rincian: async () => ({ owes: s.owes, owed: s.owed, counterparties: [] }) };
  const approval = { jumlahPerluSuaraGrup: async (...args) => (log.push({ nama: "approval", arg: args }), s.perluSuara) };
  return { layanan: buatLayananTugasGrup({ db, ledger, approval }), log };
}
const ambil = (log, n) => log.filter((l) => l.nama === n);

describe("tugasGrup.tugas", () => {
  it("admin: semua hitungan grup, termasuk struk yang menunggu konfirmasi", async () => {
    const { layanan, log } = buat();
    const hasil = await layanan.tugas({ userId: 1, groupId: 7, role: "OWNER" });
    assert.deepEqual(hasil, {
      myRole: "OWNER",
      isAdmin: true,
      approvalsToVote: 2,
      transactionsAwaitingAdmin: 3,
      complaintsOpen: 2,
      incomingPayments: { pending: 1, total: 4 },
      myBalance: -40000,
    });
    assert.deepEqual(ambil(log, "transaction.count")[0].arg.where, { groupId: 7, status: "PENDING_APPROVAL" });
    assert.deepEqual(ambil(log, "complaint.count")[0].arg.where, { groupId: 7, status: "OPEN" });
    assert.deepEqual(ambil(log, "approval")[0].arg, [1, 7, "OWNER"]);
  });

  it("anggota biasa: tanpa hitungan struk grup, komplain hanya miliknya sendiri", async () => {
    const { layanan, log } = buat();
    const hasil = await layanan.tugas({ userId: 4, groupId: 7, role: "MEMBER" });
    assert.equal(hasil.isAdmin, false);
    assert.equal(hasil.transactionsAwaitingAdmin, null);
    assert.equal(ambil(log, "transaction.count").length, 0);
    assert.deepEqual(ambil(log, "complaint.count")[0].arg.where, { groupId: 7, status: "OPEN", userId: 4 });
  });

  it("ADMIN diperlakukan sama dengan OWNER", async () => {
    const { layanan } = buat();
    assert.equal((await layanan.tugas({ userId: 2, groupId: 7, role: "ADMIN" })).isAdmin, true);
  });

  it("transfer masuk hanya milik saya di grup ini, yang sudah diputuskan tetap dihitung di total", async () => {
    const { layanan, log } = buat({ masukTertunda: 0, masukSemua: 6 });
    const hasil = await layanan.tugas({ userId: 9, groupId: 7, role: "MEMBER" });
    assert.deepEqual(hasil.incomingPayments, { pending: 0, total: 6 });
    assert.deepEqual(ambil(log, "paymentConfirmation.count")[1].arg.where, { groupId: 7, receiverId: 9 });
  });

  it("saldo positif berarti akan menerima", async () => {
    const { layanan } = buat({ owes: 0, owed: 70000 });
    assert.equal((await layanan.tugas({ userId: 1, groupId: 7, role: "MEMBER" })).myBalance, 70000);
  });
});
