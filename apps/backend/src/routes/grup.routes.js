// Penyambung: layanan grup dengan database dan pemeriksa akses asli, dipasang di app.js.
import { prisma } from "../lib/prisma.js";
import { requireActiveMember, requireAuth } from "../middlewares/auth.js";
import { idempoten } from "../middlewares/idempoten.js";
import { buatLayananGrup } from "../services/grup.js";
import { buatLayananLedger } from "../services/ledger.js";
import { layananNotifikasi } from "./notifikasi.routes.js";
import { buatLayananTugasGrup } from "../services/tugasGrup.js";
import { layananApproval } from "./approval.routes.js";
import { buatRouterGrup } from "./grup.router.js";

const ledger = buatLayananLedger({ db: prisma });
const layananTugas = buatLayananTugasGrup({ db: prisma, ledger, approval: layananApproval });
export default buatRouterGrup({
  layanan: buatLayananGrup({ db: prisma, ledger, notifikasi: layananNotifikasi }),
  layananTugas,
  requireAuth,
  requireActiveMember,
  idempoten,
});
