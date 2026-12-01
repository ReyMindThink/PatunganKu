import { z } from "zod";
import { idParam } from "./common.js";

export const grupParams = idParam("groupId");
export const anggotaParams = idParam("groupId", "userId");
// OWNER tidak dapat diberikan lewat peran: hanya lewat serah terima (kontrak 11.5).
export const ubahPeranSchema = z.object({ role: z.enum(["ADMIN", "MEMBER"], { error: "role harus ADMIN atau MEMBER" }) });
export const serahTerimaSchema = z.object({ toUserId: z.number({ error: "toUserId wajib diisi" }).int().positive() });
export const keluarkanSchema = z.object({
  reason: z.string().trim().max(500, "Alasan maksimal 500 karakter").optional(),
  overrideBalance: z.boolean().default(false),
});
export const ubahNamaGrupSchema = z.object({
  name: z.string().trim().min(1, "Nama grup wajib diisi").max(100, "Nama grup maksimal 100 karakter"),
});
