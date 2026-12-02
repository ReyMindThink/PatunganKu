// Penyambung: layanan komplain dengan database, ledger, dan notifikasi asli.
import { prisma } from "../lib/prisma.js";
import { requireActiveMember, requireAuth } from "../middlewares/auth.js";
import { idempoten } from "../middlewares/idempoten.js";
import { buatLayananKomplain } from "../services/komplain.js";
import { buatLayananLedger } from "../services/ledger.js";
import { layananNotifikasi } from "./notifikasi.routes.js";
import { buatRouterKomplain } from "./komplain.router.js";

export const layananKomplain = buatLayananKomplain({
  db: prisma,
  ledger: buatLayananLedger({ db: prisma }),
  notifikasi: layananNotifikasi,
});
export default buatRouterKomplain({ layanan: layananKomplain, requireAuth, requireActiveMember, idempoten });
