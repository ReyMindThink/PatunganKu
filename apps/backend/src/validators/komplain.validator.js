import { z } from "zod";
import { KOMPLAIN } from "../config/constants.js";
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

// Alasan wajib bila komplain diterima: transaksi diturunkan, dan riwayat takedown mensyaratkan alasan.
export const putusanKomplainSchema = z
  .object({
    decision: z.enum(KOMPLAIN.KEPUTUSAN, { error: "decision harus ACCEPTED atau REJECTED" }),
    reason: z.string().trim().max(KOMPLAIN.ALASAN_MAKS, "Alasan maksimal " + KOMPLAIN.ALASAN_MAKS + " karakter").optional(),
  })
  .superRefine((v, ctx) => {
    if (v.decision === "ACCEPTED" && (v.reason === undefined || v.reason === "")) {
      ctx.addIssue({ code: "custom", path: ["reason"], message: "Alasan wajib diisi saat komplain diterima" });
    }
  });

// limit dan cursor memakai skema bersama: limitSkema sudah membawa nilai bawaan, dan tanpa itu
// layanan menerima limit undefined yang ditolak ambilHalaman.
export const daftarKomplainQuery = z.object({
  status: z.enum(KOMPLAIN.STATUS).optional(),
  limit: limitSkema,
  cursor: kursorSkema,
});
