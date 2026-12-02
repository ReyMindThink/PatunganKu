// Penyambung: layanan persetujuan dengan database, ledger, dan pemeriksa akses asli.
import { prisma } from "../lib/prisma.js";
import { requireActiveMember, requireAuth } from "../middlewares/auth.js";
import { idempoten } from "../middlewares/idempoten.js";
import { buatLayananApproval } from "../services/approval.js";
import { buatLayananLedger } from "../services/ledger.js";
import { layananNotifikasi } from "./notifikasi.routes.js";
import { buatRouterApproval } from "./approval.router.js";

const ledger = buatLayananLedger({ db: prisma });
export const layananApproval = buatLayananApproval({ db: prisma, ledger, notifikasi: layananNotifikasi });
export default buatRouterApproval({ layanan: layananApproval, requireAuth, requireActiveMember, idempoten });
