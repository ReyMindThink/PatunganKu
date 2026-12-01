import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { utangPasangan } from "../../src/utils/saldo.js";
import { buatLayananSaldo } from "../../src/services/saldoGrup.js";

const charge = (debtor, creditor, amount, sign = 1) => ({ type: "CHARGE", sign, amount: BigInt(amount), debtorUserId: debtor, creditorUserId: creditor, category: "GROUP" });

describe("utangPasangan", () => {
  it("menetto per pasangan, menyembunyikan saldo nol, urut terbesar dulu", () => {
    const e = [charge(2, 1, 30000), charge(1, 2, 10000), charge(3, 1, 5000), charge(3, 4, 1000), charge(4, 3, 1000)];
    assert.deepEqual(utangPasangan(e), [
      { debtorId: 2, creditorId: 1, amount: 20000 },
      { debtorId: 3, creditorId: 1, amount: 5000 },
    ]);
  });
  it("pelunasan mengurangi dan reversal membatalkan", () => {
    const e = [charge(2, 1, 9000), { type: "SETTLEMENT", sign: -1, amount: 4000n, debtorUserId: 2, creditorUserId: 1 }, charge(3, 1, 500), charge(3, 1, 500, -1)];
    assert.deepEqual(utangPasangan(e), [{ debtorId: 2, creditorId: 1, amount: 5000 }]);
  });
});

describe("saldoGrup.utangGrup", () => {
  const anggota = [1, 2, 3].map((id) => ({ userId: id, status: id === 3 ? "LEFT" : "ACTIVE", user: { name: "N" + id } }));
  const db = { groupMember: { findMany: async () => anggota } };
  const ledger = { utang: async () => [{ debtorId: 2, creditorId: 1, amount: 20000 }, { debtorId: 2, creditorId: 3, amount: 5000 }, { debtorId: 3, creditorId: 1, amount: 1000 }] };
  const l = buatLayananSaldo({ db, ledger });

  it("anggota aktif melihat siapa berutang ke siapa, termasuk total per pengutang", async () => {
    const r = await l.utangGrup({ groupId: 10, userId: 1, status: "ACTIVE" });
    assert.equal(r.debts.length, 3);
    assert.deepEqual(r.debts[0], { debtor: { kind: "USER", id: 2, name: "N2", membership: "ACTIVE" }, creditor: { kind: "USER", id: 1, name: "N1", membership: "ACTIVE" }, amount: 20000 });
    assert.deepEqual(r.debtors.map((d) => [d.party.id, d.totalOwes]), [[2, 25000], [3, 1000]]);
  });
  it("mantan anggota ditolak 403", async () => {
    await assert.rejects(() => l.utangGrup({ groupId: 10, userId: 3, status: "LEFT" }), (e) => e.status === 403);
  });
});
