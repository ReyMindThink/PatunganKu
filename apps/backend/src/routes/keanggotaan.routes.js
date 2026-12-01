// Penyambung: layanan keanggotaan dengan database, ledger, penyimpanan foto, dan notifikasi asli.
import { penyimpananFotoGrup } from "../lib/blob.js";
import { prisma } from "../lib/prisma.js";
import { requireActiveMember, requireAuth } from "../middlewares/auth.js";
import { idempoten } from "../middlewares/idempoten.js";
import { buatLayananKeanggotaan } from "../services/keanggotaan.js";
import { buatLayananLedger } from "../services/ledger.js";
import { layananNotifikasi } from "./notifikasi.routes.js";
import { buatRouterKeanggotaan } from "./keanggotaan.router.js";

export const layananKeanggotaan = buatLayananKeanggotaan({
  db: prisma,
  ledger: buatLayananLedger({ db: prisma }),
  penyimpananFoto: penyimpananFotoGrup,
  notifikasi: layananNotifikasi,
});
export default buatRouterKeanggotaan({ layanan: layananKeanggotaan, requireAuth, requireActiveMember, idempoten });
