import { z } from "zod";
import { GRUP, TRANSAKSI } from "../config/constants.js";
import { idSkema, limitSkema, kursorSkema } from "./common.js";

// userId di badan JSON adalah angka, berbeda dengan id di path yang berupa teks.
const idSkemaAngka = z.number({ error: "userId harus angka" }).int().positive();

const deskripsi = z.string().trim().min(1, "Deskripsi wajib diisi").max(TRANSAKSI.DESKRIPSI_MAKS);
const nominal = z.number().int().min(1, "Nominal minimal Rp1").max(TRANSAKSI.NOMINAL_MAKS, "Nominal maksimal Rp100.000.000");
const mode = z.enum(TRANSAKSI.MODE).refine((m) => TRANSAKSI.MODE_DIDUKUNG.includes(m), "Mode ini belum didukung.");

// Mode CUSTOM: tiap peserta membawa bagian rupiahnya. Jumlah semua bagian harus sama dengan nominal
// (diperiksa di sini bila nominal ikut dikirim, dan lagi oleh layanan saat submit).
const bagianPeserta = z.object({ userId: idSkemaAngka, amount: z.number().int().min(1, "Bagian minimal Rp1").max(TRANSAKSI.NOMINAL_MAKS) });
export const pesertaSkema = z
  .array(bagianPeserta)
  .min(1, "Minimal satu peserta")
  .max(GRUP.BATAS_ANGGOTA, "Maksimal " + GRUP.BATAS_ANGGOTA + " peserta")
  .refine((d) => new Set(d.map((p) => p.userId)).size === d.length, "Peserta tidak boleh kembar");
const jumlahBagian = (peserta) => peserta.reduce((a, p) => a + p.amount, 0);
const SELISIH = "Jumlah bagian peserta harus sama dengan nominal.";

export const buatTransaksiSchema = z
  .object({ description: deskripsi, amount: nominal, mode: mode.default("EQUAL_ALL"), participants: pesertaSkema.optional() })
  .superRefine((d, ctx) => {
    if (d.mode === "CUSTOM") {
      if (d.participants === undefined) ctx.addIssue({ code: "custom", path: ["participants"], message: "Wajib diisi untuk mode CUSTOM." });
      else if (jumlahBagian(d.participants) !== d.amount) ctx.addIssue({ code: "custom", path: ["participants"], message: SELISIH });
    } else if (d.participants !== undefined) {
      ctx.addIssue({ code: "custom", path: ["participants"], message: "Hanya untuk mode CUSTOM." });
    }
  });

const kosong = (v) => v === undefined;
export const ubahTransaksiSchema = z
  .object({ description: deskripsi.optional(), amount: nominal.optional(), mode: mode.optional(), participants: pesertaSkema.optional() })
  .refine((d) => [d.description, d.amount, d.mode, d.participants].every(kosong) === false, "Minimal satu field harus diubah.")
  .superRefine((d, ctx) => {
    if (d.mode !== undefined && d.mode !== "CUSTOM" && d.participants !== undefined) {
      ctx.addIssue({ code: "custom", path: ["participants"], message: "Hanya untuk mode CUSTOM." });
    }
    if (d.amount !== undefined && d.participants !== undefined && jumlahBagian(d.participants) !== d.amount) {
      ctx.addIssue({ code: "custom", path: ["participants"], message: SELISIH });
    }
  });

// Isi kursor daftar transaksi: posisi baris terakhir (createdAt ISO dan id), terbaru lebih dulu.
export const kursorTransaksiSkema = z.object({
  t: z.string().refine((s) => Number.isNaN(Date.parse(s)) === false),
  id: z.number().int().positive(),
});

export const daftarTransaksiQuery = z.object({
  limit: limitSkema,
  cursor: kursorSkema,
  month: z.string().regex(/^20[0-9]{2}-(0[1-9]|1[0-2])$/, "Format YYYY-MM").optional(),
  status: z.enum(TRANSAKSI.STATUS).optional(),
  mode: z.enum(TRANSAKSI.MODE).optional(),
  payerId: idSkema.optional(),
});
