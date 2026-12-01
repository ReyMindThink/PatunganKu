// Penyambung: layanan notifikasi dengan database asli, dipasang di app.js.
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middlewares/auth.js";
import { buatLayananNotifikasi } from "../services/notifikasi.js";
import { buatRouterNotifikasi } from "./notifikasi.router.js";

export const layananNotifikasi = buatLayananNotifikasi({ db: prisma });
export default buatRouterNotifikasi({ layanan: layananNotifikasi, requireAuth });
