import { z } from "zod";
import { KOMPLAIN, TRANSAKSI } from "../config/constants.js";
import { pesertaSkema } from "./transaksi.validator.js";
import { idParam, kursorSkema, limitSkema } from "./common.js";

export const komplainGrupParams = idParam("groupId");
export const komplainTransaksiParams = idParam("groupId", "transactionId");
export const komplainParams = idParam("groupId", "complaintId");

export const ajukanKomplainSchema = z.object({
  message: z
    .string({ error: "message wajib diisi" })
    .trim()
    .min(5, "Jelaskan komplain minimal 5 karakter")
    .max(KOMPLAIN.PESAN_MAKS, "Komplain maksimal " + KOMPLAIN.PESAN_MAKS + " karakter"),
});

// Koreksi opsional saat komplain diterima: admin memperbaiki nominal, deskripsi, atau pembagian
// transaksi itu sendiri (tagihan lama dibalik, tagihan baru ditulis). Tanpa koreksi, komplain
// yang diterima menurunkan transaksi (TAKEN_DOWN). Alasan wajib karena riwayat mensyaratkannya.
export const koreksiKomplainSchema = z
  .object({
    description: z.string().trim().min(1, "Deskripsi wajib diisi").max(TRANSAKSI.DESKRIPSI_MAKS).optional(),
    amount: z.number().int().min(1, "Nominal minimal Rp1").max(TRANSAKSI.NOMINAL_MAKS, "Nominal maksimal Rp100.000.000").optional(),
    participants: pesertaSkema.optional(),
  })
  .refine((d) => d.description !== undefined || d.amount !== undefined || d.participants !== undefined, "Koreksi minimal mengubah satu hal.")
  .refine(
    (d) => d.participants === undefined || d.amount === undefined || d.participants.reduce((a, p) => a + p.amount, 0) === d.amount,
    { path: ["participants"], message: "Jumlah bagian peserta harus sama dengan nominal." },
  );

export const putusanKomplainSchema = z
  .object({
    decision: z.enum(KOMPLAIN.KEPUTUSAN, { error: "decision harus ACCEPTED atau REJECTED" }),
    reason: z.string().trim().max(KOMPLAIN.ALASAN_MAKS, "Alasan maksimal " + KOMPLAIN.ALASAN_MAKS + " karakter").optional(),
    correction: koreksiKomplainSchema.optional(),
  })
  .superRefine((v, ctx) => {
    if (v.decision === "ACCEPTED" && (v.reason === undefined || v.reason === "")) {
      ctx.addIssue({ code: "custom", path: ["reason"], message: "Alasan wajib diisi saat komplain diterima" });
    }
    if (v.decision === "REJECTED" && v.correction !== undefined) {
      ctx.addIssue({ code: "custom", path: ["correction"], message: "Koreksi hanya untuk komplain yang diterima." });
    }
  });

// limit dan cursor memakai skema bersama: limitSkema sudah membawa nilai bawaan, dan tanpa itu
// layanan menerima limit undefined yang ditolak ambilHalaman.
export const daftarKomplainQuery = z.object({
  status: z.enum(KOMPLAIN.STATUS).optional(),
  limit: limitSkema,
  cursor: kursorSkema,
});
