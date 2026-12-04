import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buatLayananKomplain } from "../../src/services/komplain.js";

// Database palsu di memori yang mencatat urutan panggilan. BUKAN bukti SQL Server.
function buatTx(awal = {}) {
  const s = {
    transaksi: { 5: { id: 5, groupId: 7, payerId: 2, status: "ACTIVE", description: "Makan", amount: 90000 } },
    anggota: [
      { userId: 1, status: "ACTIVE", role: "OWNER" },
      { userId: 2, status: "ACTIVE", role: "MEMBER" },
      { userId: 3, status: "ACTIVE", role: "MEMBER" },
    ],
    komplain: [],
    suara: [],
    bagian: [{ userId: 1, amount: 30000 }, { userId: 2, amount: 30000 }, { userId: 3, amount: 30000 }],
    ...awal,
  };
  const log = [];
  const catat = (nama, arg) => log.push({ nama, arg });
  let nomor = 10;
  const pengguna = (id) => ({ id, name: "N" + id });
  const lengkap = (k) => ({
    ...k,
    user: pengguna(k.userId),
    decider: k.decidedBy === null || k.decidedBy === undefined ? null : pengguna(k.decidedBy),
    transaction: { ...s.transaksi[k.transactionId], payer: pengguna(s.transaksi[k.transactionId].payerId) },
  });
  const tx = {
    log,
    keadaan: s,
    transaction: {
      findFirst: async (arg) => {
        catat("transaction.findFirst", arg);
        const t = s.transaksi[arg.where.id];
        return t === undefined || t.groupId !== arg.where.groupId ? null : { mode: "EQUAL_ALL", ...t, shares: s.bagian.map((b) => ({ ...b })) };
      },
      updateMany: async (arg) => {
        catat("transaction.updateMany", arg);
        const t = s.transaksi[arg.where.id];
        if (t === undefined || t.status !== arg.where.status) return { count: 0 };
        const { version, ...data } = arg.data;
        Object.assign(t, data);
        return { count: 1 };
      },
    },
    complaint: {
      create: async (arg) => {
        catat("complaint.create", arg);
        const k = { id: nomor++, status: "OPEN", decidedBy: null, decidedAt: null, decisionNote: null, createdAt: new Date(1700000000000 + nomor), ...arg.data };
        s.komplain.push(k);
        return { id: k.id };
      },
      findFirst: async (arg) => {
        catat("complaint.findFirst", arg);
        const k = s.komplain.find((x) => Object.entries(arg.where).every(([key, v]) => x[key] === v));
        return k === undefined ? null : lengkap(k);
      },
      findUnique: async (arg) => {
        catat("complaint.findUnique", arg);
        const k = s.komplain.find((x) => x.id === arg.where.id);
        return k === undefined ? null : lengkap(k);
      },
      updateMany: async (arg) => {
        catat("complaint.updateMany", arg);
        const kena = s.komplain.filter((x) => Object.entries(arg.where).every(([key, v]) => x[key] === v));
        for (const k of kena) Object.assign(k, arg.data);
        return { count: kena.length };
      },
    },
    groupMember: {
      findMany: async (arg) => {
        catat("groupMember.findMany", arg);
        const peran = arg.where.role?.in;
        return s.anggota.filter((m) => m.status === "ACTIVE" && (peran === undefined || peran.includes(m.role))).map((m) => ({ userId: m.userId }));
      },
      count: async (arg) => {
        catat("groupMember.count", arg);
        const peran = arg.where.role?.in ?? [];
        const bukan = arg.where.userId?.not;
        const bukanSemua = arg.where.userId?.notIn ?? [];
        return s.anggota.filter((m) => m.status === "ACTIVE" && peran.includes(m.role) && m.userId !== bukan && bukanSemua.includes(m.userId) === false).length;
      },
    },
    approvalVote: {
      findFirst: async (arg) => {
        catat("approvalVote.findFirst", arg);
        const ada = s.suara.find((v) => v.userId === arg.where.userId && v.transactionId === arg.where.approval.subjectId);
        return ada === undefined ? null : { id: 1 };
      },
    },
    transactionShare: {
      findFirst: async (arg) => {
        const ada = s.bagian.find((b) => b.userId === arg.where.userId && b.amount > 0);
        return ada === undefined ? null : { userId: ada.userId };
      },
      deleteMany: async () => {
        s.bagian = [];
        return { count: 1 };
      },
      create: async (arg) => {
        s.bagian.push({ userId: arg.data.userId, amount: arg.data.amount });
        return { id: 1 };
      },
    },
    auditLog: {
      create: async (arg) => {
        catat("auditLog.create", arg);
        return { id: 1 };
      },
    },
  };
  return tx;
}

const dibalik = [];
const ledger = {
  balikTanggungan: async (tx, arg) => {
    tx.log.push({ nama: "ledger.balikTanggungan", arg });
    dibalik.push(arg);
    return { entryIds: [1] };
  },
  catatTanggungan: async (tx, arg) => {
    tx.log.push({ nama: "ledger.catatTanggungan", arg });
    return { entryIds: [2] };
  },
};
const kabar = [];
const notifikasi = {
  buat: async (tx, arg) => {
    tx.log.push({ nama: "notifikasi.buat", arg });
    kabar.push(arg);
    return { count: arg.userIds.length };
  },
};
const layananDari = (tx) => buatLayananKomplain({ db: tx, ledger, notifikasi, sekarang: () => 1700000009000 });
const ambil = (tx, n) => tx.log.filter((l) => l.nama === n);
const galat = (status, code) => (e) => e.status === status && e.code === code;
const audit = (tx) => ambil(tx, "auditLog.create").map((l) => l.arg.data);
const ctx = (userId, role = "MEMBER") => ({ userId, groupId: 7, role });

describe("komplain.ajukan", () => {
  it("menyimpan komplain, menulis riwayat, dan mengabari anggota lain tanpa membocorkan isinya", async () => {
    const tx = buatTx();
    kabar.length = 0;
    const hasil = await layananDari(tx).ajukan(tx, ctx(3), 5, { message: "Porsi saya dihitung dua kali" });
    assert.equal(hasil.status, "OPEN");
    assert.equal(hasil.message, "Porsi saya dihitung dua kali");
    assert.deepEqual(hasil.by, { id: 3, name: "N3" });
    assert.equal(hasil.transaction.id, 5);
    assert.equal(audit(tx)[0].action, "COMPLAINT_FILE");
    assert.equal(audit(tx)[0].transactionId, 5);
    const n = kabar.at(-1);
    assert.deepEqual(n.userIds, [1, 2]);
    assert.equal(n.type, "COMPLAINT_FILED");
    assert.equal(JSON.stringify(n.payload).includes("Porsi"), false);
  });

  it("transaksi yang belum ACTIVE tidak dapat dikomplain", async () => {
    for (const status of ["DRAFT", "PENDING_APPROVAL", "REJECTED", "TAKEN_DOWN"]) {
      const tx = buatTx({ transaksi: { 5: { id: 5, groupId: 7, payerId: 2, status, description: "M", amount: 1000 } } });
      await assert.rejects(() => layananDari(tx).ajukan(tx, ctx(3), 5, { message: "salah hitung" }), galat(409, "invalid-state"));
      assert.equal(ambil(tx, "complaint.create").length, 0);
    }
  });

  it("transaksi grup lain 404 tanpa menulis", async () => {
    const tx = buatTx();
    await assert.rejects(() => layananDari(tx).ajukan(tx, { userId: 3, groupId: 8, role: "MEMBER" }, 5, { message: "salah hitung" }), galat(404, "not-found"));
    assert.equal(ambil(tx, "complaint.create").length, 0);
  });

  it("komplain kedua yang masih terbuka dari orang yang sama ditolak", async () => {
    const tx = buatTx();
    const l = layananDari(tx);
    await l.ajukan(tx, ctx(3), 5, { message: "salah hitung" });
    await assert.rejects(() => l.ajukan(tx, ctx(3), 5, { message: "salah hitung lagi" }), galat(409, "invalid-state"));
    assert.equal(tx.keadaan.komplain.length, 1);
  });

  it("orang lain tetap boleh komplain atas transaksi yang sama", async () => {
    const tx = buatTx();
    const l = layananDari(tx);
    await l.ajukan(tx, ctx(3), 5, { message: "salah hitung" });
    await l.ajukan(tx, ctx(1, "OWNER"), 5, { message: "nominalnya beda dari struk" });
    assert.equal(tx.keadaan.komplain.length, 2);
  });
});

describe("komplain.ajukan: konfirmator", () => {
  it("admin yang ikut memberi suara pada struk ini tidak dapat mengomplainnya", async () => {
    const tx = buatTx({ suara: [{ userId: 1, transactionId: 5 }] });
    await assert.rejects(() => layananDari(tx).ajukan(tx, ctx(1, "OWNER"), 5, { message: "nominalnya beda" }), galat(409, "confirmer-cannot-complain"));
    assert.equal(ambil(tx, "complaint.create").length, 0);
  });

  it("anggota yang tidak ikut mengonfirmasi tetap boleh", async () => {
    const tx = buatTx({ suara: [{ userId: 1, transactionId: 5 }] });
    const hasil = await layananDari(tx).ajukan(tx, ctx(3), 5, { message: "porsi saya dobel" });
    assert.equal(hasil.status, "OPEN");
  });
});

describe("komplain.ajukan: penalang dan non-peserta", () => {
  it("penalang tidak dapat mengomplain transaksinya sendiri", async () => {
    const tx = buatTx();
    await assert.rejects(() => layananDari(tx).ajukan(tx, ctx(2), 5, { message: "salah hitung" }), galat(409, "payer-cannot-complain"));
  });

  it("anggota tanpa bagian pada transaksi itu tidak dapat mengomplain", async () => {
    const tx = buatTx({ bagian: [{ userId: 1, amount: 45000 }, { userId: 2, amount: 45000 }] });
    await assert.rejects(() => layananDari(tx).ajukan(tx, ctx(3), 5, { message: "saya tidak ikut" }), galat(409, "not-participant"));
    assert.equal(ambil(tx, "complaint.create").length, 0);
  });
});

describe("komplain.putuskan", () => {
  const siapkan = async (opsi) => {
    const tx = buatTx(opsi);
    await layananDari(tx).ajukan(tx, ctx(3), 5, { message: "Porsi saya dihitung dua kali" });
    tx.log.length = 0;
    kabar.length = 0;
    dibalik.length = 0;
    return tx;
  };

  it("diterima: transaksi turun ke TAKEN_DOWN, tanggungan dibalik, riwayat TAKEDOWN beralasan", async () => {
    const tx = await siapkan();
    const hasil = await layananDari(tx).putuskan(tx, ctx(1, "OWNER"), 10, { decision: "ACCEPTED", reason: "Struk salah input" });
    assert.equal(hasil.status, "ACCEPTED");
    assert.deepEqual(hasil.decidedBy, { id: 1, name: "N1" });
    assert.equal(tx.keadaan.transaksi[5].status, "TAKEN_DOWN");
    assert.deepEqual(dibalik, [{ groupId: 7, transactionId: 5, createdBy: 1 }]);
    const r = audit(tx)[0];
    assert.deepEqual([r.action, r.reason, r.entity], ["TAKEDOWN", "Struk salah input", "Transaction"]);
    assert.equal(JSON.parse(r.newValue).selfDecided, false);
    assert.equal(kabar.at(-1).type, "TRANSACTION_TAKEN_DOWN");
    assert.deepEqual(kabar.at(-1).userIds, [1, 2, 3]);
  });

  it("diterima: tanggungan dibalik setelah status diklaim, bukan sebelumnya", async () => {
    const tx = await siapkan();
    await layananDari(tx).putuskan(tx, ctx(1, "OWNER"), 10, { decision: "ACCEPTED", reason: "Struk salah" });
    const urut = tx.log.map((l) => l.nama);
    assert.ok(urut.indexOf("transaction.updateMany") < urut.indexOf("ledger.balikTanggungan"));
  });

  it("ditolak: transaksi tidak berubah, ledger tidak disentuh, pengadu dikabari", async () => {
    const tx = await siapkan();
    const hasil = await layananDari(tx).putuskan(tx, ctx(1, "OWNER"), 10, { decision: "REJECTED", reason: "Sudah dicek, sudah benar" });
    assert.equal(hasil.status, "REJECTED");
    assert.equal(tx.keadaan.transaksi[5].status, "ACTIVE");
    assert.deepEqual(dibalik, []);
    assert.equal(audit(tx)[0].action, "COMPLAINT_DECIDE");
    assert.deepEqual(kabar.at(-1).userIds, [3]);
    assert.equal(kabar.at(-1).type, "COMPLAINT_DECIDED");
  });

  it("bukan admin ditolak 403 tanpa membaca komplain", async () => {
    const tx = await siapkan();
    await assert.rejects(() => layananDari(tx).putuskan(tx, ctx(2), 10, { decision: "REJECTED" }), galat(403, "forbidden"));
    assert.equal(ambil(tx, "complaint.findFirst").length, 0);
  });

  it("penalang yang juga admin ditolak selama masih ada admin lain", async () => {
    const tx = await siapkan({
      anggota: [
        { userId: 1, status: "ACTIVE", role: "OWNER" },
        { userId: 2, status: "ACTIVE", role: "ADMIN" },
        { userId: 3, status: "ACTIVE", role: "MEMBER" },
      ],
    });
    await assert.rejects(() => layananDari(tx).putuskan(tx, ctx(2, "ADMIN"), 10, { decision: "REJECTED" }), galat(409, "payer-cannot-decide"));
    assert.equal(tx.keadaan.komplain[0].status, "OPEN");
  });

  it("penalang admin tunggal tetap boleh memutuskan, ditandai selfDecided", async () => {
    const tx = await siapkan({
      anggota: [
        { userId: 2, status: "ACTIVE", role: "OWNER" },
        { userId: 3, status: "ACTIVE", role: "MEMBER" },
      ],
    });
    await layananDari(tx).putuskan(tx, ctx(2, "OWNER"), 10, { decision: "ACCEPTED", reason: "Benar salah input" });
    assert.equal(JSON.parse(audit(tx)[0].newValue).selfDecided, true);
    assert.equal(tx.keadaan.transaksi[5].status, "TAKEN_DOWN");
  });

  it("komplain yang sudah diputuskan tidak dapat diputuskan lagi", async () => {
    const tx = await siapkan();
    const l = layananDari(tx);
    await l.putuskan(tx, ctx(1, "OWNER"), 10, { decision: "REJECTED" });
    await assert.rejects(() => l.putuskan(tx, ctx(1, "OWNER"), 10, { decision: "ACCEPTED", reason: "berubah pikiran" }), galat(409, "invalid-state"));
  });

  it("satu keputusan terima menutup semua komplain terbuka atas transaksi yang sama", async () => {
    const tx = buatTx();
    const l = layananDari(tx);
    await l.ajukan(tx, ctx(3), 5, { message: "salah hitung" });
    await l.ajukan(tx, ctx(1, "OWNER"), 5, { message: "nominal beda" });
    await l.putuskan(tx, ctx(1, "OWNER"), 10, { decision: "ACCEPTED", reason: "Struk salah" });
    assert.deepEqual(tx.keadaan.komplain.map((k) => k.status), ["ACCEPTED", "ACCEPTED"]);
  });

  it("komplain grup lain 404", async () => {
    const tx = await siapkan();
    await assert.rejects(
      () => layananDari(tx).putuskan(tx, { userId: 1, groupId: 8, role: "OWNER" }, 10, { decision: "REJECTED" }),
      galat(404, "not-found"),
    );
  });
});

describe("komplain.daftar dan detail", () => {
  it("anggota biasa hanya melihat komplainnya sendiri; admin melihat semua", async () => {
    const tx = buatTx();
    tx.complaint.findMany = async (arg) => {
      tx.log.push({ nama: "complaint.findMany", arg });
      return [];
    };
    const l = layananDari(tx);
    await l.daftar(ctx(3), { limit: 20 });
    assert.equal(ambil(tx, "complaint.findMany")[0].arg.where.userId, 3);
    await l.daftar(ctx(1, "OWNER"), { limit: 20 });
    assert.equal(ambil(tx, "complaint.findMany")[1].arg.where.userId, undefined);
  });

  it("detail komplain orang lain ditolak 403 untuk anggota biasa", async () => {
    const tx = buatTx();
    await layananDari(tx).ajukan(tx, ctx(3), 5, { message: "salah hitung" });
    await assert.rejects(() => layananDari(tx).detail(ctx(2), 10), galat(403, "forbidden"));
    assert.equal((await layananDari(tx).detail(ctx(1, "OWNER"), 10)).id, 10);
    assert.equal((await layananDari(tx).detail(ctx(3), 10)).id, 10);
  });
});

describe("komplain.putuskan dengan koreksi", () => {
  const siapkan = async (opsi) => {
    const tx = buatTx(opsi);
    await layananDari(tx).ajukan(tx, ctx(3), 5, { message: "Nominal tidak sesuai struk" });
    tx.log.length = 0;
    kabar.length = 0;
    dibalik.length = 0;
    return tx;
  };

  it("nominal dikoreksi: transaksi tetap ACTIVE, tagihan lama dibalik, tagihan baru dibagi rata", async () => {
    const tx = await siapkan();
    const hasil = await layananDari(tx).putuskan(tx, ctx(1, "OWNER"), 10, { decision: "ACCEPTED", reason: "Nominal struk 60000", correction: { amount: 60000 } });
    assert.equal(hasil.status, "ACCEPTED");
    assert.equal(tx.keadaan.transaksi[5].status, "ACTIVE");
    assert.equal(tx.keadaan.transaksi[5].amount, 60000);
    assert.deepEqual(dibalik, [{ groupId: 7, transactionId: 5, createdBy: 1 }]);
    assert.deepEqual(tx.keadaan.bagian, [{ userId: 1, amount: 20000 }, { userId: 2, amount: 20000 }, { userId: 3, amount: 20000 }]);
    const baru = ambil(tx, "ledger.catatTanggungan")[0].arg;
    assert.equal(baru.penalangId, 2);
    assert.deepEqual(baru.bagian, [{ userId: 1, amount: 20000 }, { userId: 2, amount: 20000 }, { userId: 3, amount: 20000 }]);
    const r = audit(tx)[0];
    assert.deepEqual([r.action, r.reason], ["REVISE", "Nominal struk 60000"]);
    assert.equal(kabar.at(-1).type, "TRANSACTION_REVISED");
    assert.deepEqual(kabar.at(-1).userIds, [1, 2, 3]);
  });

  it("pembagian baru (CUSTOM) dengan jumlah salah ditolak 400 tanpa mengubah apa pun", async () => {
    const tx = await siapkan();
    await assert.rejects(
      () => layananDari(tx).putuskan(tx, ctx(1, "OWNER"), 10, { decision: "ACCEPTED", reason: "salah bagi", correction: { participants: [{ userId: 1, amount: 50000 }, { userId: 3, amount: 20000 }] } }),
      (e) => e.status === 400,
    );
    assert.equal(dibalik.length, 0);
  });

  it("koreksi yang tidak mengubah apa pun ditolak", async () => {
    const tx = await siapkan();
    await assert.rejects(
      () => layananDari(tx).putuskan(tx, ctx(1, "OWNER"), 10, { decision: "ACCEPTED", reason: "sama saja", correction: { amount: 90000 } }),
      (e) => e.status === 400,
    );
  });

  it("pengaju admin tidak memutuskan komplainnya sendiri bila ada admin lain selain penalang", async () => {
    const tx = buatTx({
      anggota: [
        { userId: 1, status: "ACTIVE", role: "OWNER" },
        { userId: 2, status: "ACTIVE", role: "MEMBER" },
        { userId: 3, status: "ACTIVE", role: "ADMIN" },
      ],
    });
    await layananDari(tx).ajukan(tx, ctx(3, "ADMIN"), 5, { message: "Nominal tidak sesuai" });
    await assert.rejects(
      () => layananDari(tx).putuskan(tx, ctx(3, "ADMIN"), 10, { decision: "REJECTED", reason: "x" }),
      galat(409, "complainant-cannot-decide"),
    );
  });
});
