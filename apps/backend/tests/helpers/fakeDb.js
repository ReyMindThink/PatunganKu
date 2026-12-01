// Basis data palsu generik di memori untuk tes unit layanan baru. BUKAN bukti SQL Server:
// perilaku kunci, trigger, dan constraint hanya dibuktikan tes integrasi. Mendukung findUnique,
// findFirst, findMany (where, orderBy, take), count, create, createMany, update, updateMany,
// deleteMany, dan $transaction dengan pembatalan penuh bila galat.
const OPERATOR = ["gt", "gte", "lt", "lte", "in", "not", "equals"];
const adalahOperator = (v) => v !== null && typeof v === "object" && !(v instanceof Date) && Object.keys(v).length > 0 && Object.keys(v).every((k) => OPERATOR.includes(k));
const nilai = (v) => (v instanceof Date ? v.getTime() : v);
const sama = (a, b) => nilai(a ?? null) === nilai(b ?? null);

function cocokNilai(aktual, syarat) {
  if (adalahOperator(syarat)) {
    for (const [op, v] of Object.entries(syarat)) {
      const a = nilai(aktual);
      const b = Array.isArray(v) ? v.map(nilai) : nilai(v);
      if (op === "gt" && !(a > b)) return false;
      if (op === "gte" && !(a >= b)) return false;
      if (op === "lt" && !(a < b)) return false;
      if (op === "lte" && !(a <= b)) return false;
      if (op === "in" && !b.includes(a)) return false;
      if (op === "equals" && !sama(aktual, v)) return false;
      if (op === "not" && (v !== null && typeof v === "object" ? cocokNilai(aktual, v) : sama(aktual, v))) return false;
    }
    return true;
  }
  return sama(aktual, syarat);
}

function cocok(baris, where = {}) {
  for (const [k, v] of Object.entries(where)) {
    if (k === "OR") {
      if (!v.some((w) => cocok(baris, w))) return false;
    } else if (k === "AND") {
      if (!v.every((w) => cocok(baris, w))) return false;
    } else if (k.includes("_") && v !== null && typeof v === "object" && !adalahOperator(v)) {
      if (!cocok(baris, v)) return false;
    } else if (!cocokNilai(baris[k], v)) {
      return false;
    }
  }
  return true;
}

// relasi: { model: { namaRelasi: [modelTujuan, kolomKunci] } } untuk select bersarang sederhana.
export function buatFakeDb({ model, relasi = {}, awal = {}, bawaan = {} }) {
  const tabel = Object.fromEntries(model.map((m) => [m, structuredClone(awal[m] ?? [])]));
  const urut = Object.fromEntries(model.map((m) => [m, tabel[m].reduce((x, b) => Math.max(x, b.id ?? 0), 0)]));
  const s = { jam: () => new Date(1700000000000), gagal: new Set() };

  const sel = (m, baris, select) => {
    const hasil = structuredClone(baris);
    for (const [k, v] of Object.entries(select ?? {})) {
      if (v !== null && typeof v === "object" && relasi[m]?.[k]) {
        const [tujuan, kunci] = relasi[m][k];
        const t = tabel[tujuan].find((x) => x.id === baris[kunci]);
        hasil[k] = t ? sel(tujuan, t, v.select) : null;
      }
    }
    return hasil;
  };

  function buatModel(m) {
    const baris = () => tabel[m];
    const urutkan = (daftar, orderBy) => {
      if (!orderBy) return daftar;
      const [[k, arah]] = Object.entries(Array.isArray(orderBy) ? orderBy[0] : orderBy);
      return [...daftar].sort((x, y) => (nilai(x[k]) < nilai(y[k]) ? -1 : nilai(x[k]) > nilai(y[k]) ? 1 : 0) * (arah === "desc" ? -1 : 1));
    };
    return {
      findUnique: async ({ where, select }) => {
        const b = baris().find((x) => cocok(x, where));
        return b ? sel(m, b, select) : null;
      },
      findFirst: async ({ where, orderBy, select } = {}) => {
        const b = urutkan(baris().filter((x) => cocok(x, where)), orderBy)[0];
        return b ? sel(m, b, select) : null;
      },
      findMany: async ({ where, orderBy, take, select } = {}) => {
        const h = urutkan(baris().filter((x) => cocok(x, where)), orderBy);
        return (take === undefined ? h : h.slice(0, take)).map((b) => sel(m, b, select));
      },
      count: async ({ where } = {}) => baris().filter((x) => cocok(x, where)).length,
      create: async ({ data, select }) => {
        if (s.gagal.has(m + ".create")) throw new Error("gagal " + m + ".create");
        const b = { id: ++urut[m], createdAt: s.jam(), ...(bawaan[m] ?? {}), ...structuredClone(data) };
        baris().push(b);
        return sel(m, b, select ?? {});
      },
      createMany: async ({ data }) => {
        for (const d of data) baris().push({ id: ++urut[m], createdAt: s.jam(), ...(bawaan[m] ?? {}), ...structuredClone(d) });
        return { count: data.length };
      },
      update: async ({ where, data, select }) => {
        const b = baris().find((x) => cocok(x, where));
        if (!b) throw new Error("tidak ada baris untuk diubah di " + m);
        Object.assign(b, data);
        return sel(m, b, select);
      },
      updateMany: async ({ where, data }) => {
        const h = baris().filter((x) => cocok(x, where));
        for (const b of h) Object.assign(b, data);
        return { count: h.length };
      },
      deleteMany: async ({ where } = {}) => {
        const sisa = baris().filter((x) => !cocok(x, where));
        const n = baris().length - sisa.length;
        tabel[m] = sisa;
        return { count: n };
      },
    };
  }

  const db = Object.fromEntries(model.map((m) => [m, buatModel(m)]));
  db.$transaction = async (fn) => {
    const foto = structuredClone(tabel);
    const fotoUrut = { ...urut };
    try {
      return await fn(db);
    } catch (e) {
      for (const m of model) tabel[m] = foto[m];
      Object.assign(urut, fotoUrut);
      throw e;
    }
  };
  return { db, tabel, s };
}
