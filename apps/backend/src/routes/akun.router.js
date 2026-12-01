// Router akun (api-contract 14): /api/auth (daftar, masuk) dan /api/me (profil, password).
// Pabrik murni: layanan, requireAuth, dan pembatas disuntik. Endpoint ini tidak memakai
// Idempotency-Key (14.1). Pembatas laju: K47 dan api-contract 14.5.
import { Router } from "express";
import { validate } from "../middlewares/validate.js";
import { buatPembatas } from "../middlewares/rateLimit.js";
import { dibuat, kirim } from "../utils/respond.js";
import {
  registerSchema, loginSchema, ubahProfilSchema, gantiPasswordSchema, refreshSchema, lupaPasswordSchema,
  resetPasswordSchema, gantiEmailSchema, konfirmasiEmailSchema, hapusAkunSchema,
} from "../validators/auth.validator.js";

const MENIT = 60 * 1000;

// passwordAkun adalah pembatas bersama untuk aksi akun sensitif (ganti password, ganti email,
// dan hapus akun memakai instans yang sama, api-contract 14.5).
export function buatPembatasAkun({ sekarang = Date.now } = {}) {
  const dasar = { sekarang, pesan: "Terlalu banyak percobaan. Coba lagi nanti." };
  return {
    daftar: buatPembatas({ ...dasar, batas: 10, jendelaMs: 60 * MENIT }),
    loginIp: buatPembatas({ ...dasar, batas: 50, jendelaMs: 15 * MENIT }),
    loginPasangan: buatPembatas({ ...dasar, batas: 10, jendelaMs: 15 * MENIT, kunci: (req) => req.ip + "|" + req.body.email }),
    passwordAkun: buatPembatas({ ...dasar, batas: 5, jendelaMs: 15 * MENIT, kunci: (req) => "user:" + req.user.id }),
    refresh: buatPembatas({ ...dasar, batas: 60, jendelaMs: 15 * MENIT }),
    lupaPasangan: buatPembatas({ ...dasar, batas: 3, jendelaMs: 60 * MENIT, kunci: (req) => req.ip + "|" + req.body.email }),
    lupaIp: buatPembatas({ ...dasar, batas: 10, jendelaMs: 60 * MENIT }),
    tokenAkun: buatPembatas({ ...dasar, batas: 10, jendelaMs: 60 * MENIT }),
  };
}

// sesi (opsional): layanan sesi. Hanya bila ada, rute refresh, logout, pemulihan kata sandi, ganti
// email, dan hapus akun dipasang (14.3, 14.8 sampai 14.10).
export function buatRouterAkun({ layanan, sesi = null, requireAuth, pembatas = buatPembatasAkun() }) {
  const auth = Router();
  auth.post("/register", pembatas.daftar, validate(registerSchema), async (req, res) => {
    dibuat(res, await layanan.daftar(req.body, { ip: req.ip }));
  });
  auth.post("/login", pembatas.loginIp, validate(loginSchema), pembatas.loginPasangan, async (req, res) => {
    kirim(res, await layanan.masuk(req.body));
  });

  if (sesi !== null) {
    auth.post("/refresh", pembatas.refresh, validate(refreshSchema), async (req, res) => {
      kirim(res, await sesi.refresh(req.body, { ip: req.ip }));
    });
    auth.post("/logout", pembatas.refresh, validate(refreshSchema), async (req, res) => {
      await sesi.logout(req.body, { ip: req.ip });
      res.status(204).end();
    });
    auth.post("/password/forgot", pembatas.lupaIp, validate(lupaPasswordSchema), pembatas.lupaPasangan, async (req, res) => {
      res.status(202).json({ data: await sesi.lupaPassword(req.body, { ip: req.ip }) });
    });
    auth.post("/password/reset", pembatas.tokenAkun, validate(resetPasswordSchema), async (req, res) => {
      await sesi.resetPassword(req.body, { ip: req.ip });
      res.status(204).end();
    });
    auth.post("/email/confirm", pembatas.tokenAkun, validate(konfirmasiEmailSchema), async (req, res) => {
      await sesi.konfirmasiEmail(req.body, { ip: req.ip });
      res.status(204).end();
    });
  }

  const me = Router();
  me.use(requireAuth);
  me.get("/", async (req, res) => {
    kirim(res, await layanan.profil(req.user.id));
  });
  me.patch("/", validate(ubahProfilSchema), async (req, res) => {
    kirim(res, await layanan.ubahProfil(req.user.id, req.body, { ip: req.ip }));
  });
  me.post("/password", validate(gantiPasswordSchema), pembatas.passwordAkun, async (req, res) => {
    kirim(res, await layanan.gantiPassword(req.user.id, req.body, { ip: req.ip }));
  });

  if (sesi !== null) {
    me.post("/email/change", validate(gantiEmailSchema), pembatas.passwordAkun, async (req, res) => {
      res.status(202).json({ data: await sesi.mintaGantiEmail(req.user.id, req.body, { ip: req.ip }) });
    });
    me.post("/deletion", validate(hapusAkunSchema), pembatas.passwordAkun, async (req, res) => {
      await sesi.hapusAkun(req.user.id, req.body, { ip: req.ip });
      res.status(204).end();
    });
  }

  return { auth, me };
}
