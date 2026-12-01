import { z } from "zod";
import { idSkema, limitSkema, kursorSkema } from "./common.js";

export const daftarNotifikasiQuery = z.object({
  limit: limitSkema,
  cursor: kursorSkema,
  unread: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  groupId: idSkema.optional(),
});
export const notifikasiParams = z.object({ notificationId: idSkema });
export const tandaiSemuaSchema = z.object({ groupId: z.number().int().positive().optional() });
