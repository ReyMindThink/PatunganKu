// Penyambung: layanan akun dan sesi dengan database dan konfigurasi asli, dipasang di app.js.
import bcrypt from "bcryptjs";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middlewares/auth.js";
import { buatLayananAkun } from "../services/akun.js";
import { buatLayananLedger } from "../services/ledger.js";
import { buatLayananSesi } from "../services/sesi.js";
import { buatRouterAkun } from "./akun.router.js";

const sesi = buatLayananSesi({
  db: prisma,
  ledger: buatLayananLedger({ db: prisma }),
  jwtSecret: env.jwtSecret,
  jwtExpiresIn: env.jwtExpiresIn,
  appBaseUrl: env.appBaseUrl,
  hash: bcrypt.hash,
  bandingkan: bcrypt.compare,
});
const layanan = buatLayananAkun({ db: prisma, jwtSecret: env.jwtSecret, jwtExpiresIn: env.jwtExpiresIn, sesi });
export const { auth: authRouter, me: meRouter } = buatRouterAkun({ layanan, sesi, requireAuth });
