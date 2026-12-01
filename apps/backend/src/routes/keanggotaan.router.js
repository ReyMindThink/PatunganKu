// Router keanggotaan dan profil grup (api-contract 11.4 sampai 11.6), dipasang di /api/groups.
// Semua rute ber-groupId memakai requireActiveMember (diuji introspeksi) dan Idempotency-Key.
// Isi multipart tidak ikut ke req.body, jadi sidik berkas dimasukkan ke body supaya kunci yang sama
// dengan berkas lain ditolak.
import { Router } from "express";
import multer from "multer";
import { FOTO_GRUP } from "../config/constants.js";
import { validate } from "../middlewares/validate.js";
import { HttpError } from "../utils/httpError.js";
import { sha256Hex } from "../utils/sidikStruk.js";
import { anggotaParams, grupParams, keluarkanSchema, serahTerimaSchema, ubahNamaGrupSchema, ubahPeranSchema } from "../validators/keanggotaan.validator.js";

const ctxDari = (req) => ({ userId: req.user.id, groupId: req.membership.groupId, role: req.membership.role });

export function buatUnggahFoto() {
  return multer({ storage: multer.memoryStorage(), limits: { fileSize: FOTO_GRUP.UKURAN_MAKS, files: 1 } }).single("photo");
}

function wajibFoto(req, res, next) {
  if (req.file === undefined) {
    return next(new HttpError(400, "validation-failed", "Data yang dikirim tidak valid.", [{ field: "photo", message: "Kirim satu berkas gambar di field 'photo'." }]));
  }
  req.body = { photoSha256: sha256Hex(req.file.buffer) };
  return next();
}

export function buatRouterKeanggotaan({ layanan, requireAuth, requireActiveMember, idempoten, unggah = buatUnggahFoto() }) {
  const r = Router();
  r.use(requireAuth);
  const anggota = requireActiveMember("groupId");
  const pGrup = validate({ params: grupParams });
  const pAnggota = validate({ params: anggotaParams });

  r.patch("/:groupId", anggota, pGrup, validate({ body: ubahNamaGrupSchema }), idempoten(async (req, tx) => ({
    status: 200,
    body: { data: await layanan.ubahNama(tx, ctxDari(req), req.body) },
  })));
  r.put("/:groupId/members/:userId/role", anggota, pAnggota, validate({ body: ubahPeranSchema }), idempoten(async (req, tx) => ({
    status: 200,
    body: { data: await layanan.ubahPeran(tx, ctxDari(req), req.valid.params.userId, req.body.role) },
  })));
  r.post("/:groupId/ownership/transfer", anggota, pGrup, validate({ body: serahTerimaSchema }), idempoten(async (req, tx) => ({
    status: 200,
    body: { data: await layanan.serahTerima(tx, ctxDari(req), req.body.toUserId) },
  })));
  r.post("/:groupId/leave", anggota, pGrup, idempoten(async (req, tx) => {
    await layanan.keluar(tx, ctxDari(req));
    return { status: 204 };
  }));
  r.post("/:groupId/members/:userId/remove", anggota, pAnggota, validate({ body: keluarkanSchema }), idempoten(async (req, tx) => {
    await layanan.keluarkan(tx, ctxDari(req), req.valid.params.userId, req.body);
    return { status: 204 };
  }));

  r.put("/:groupId/photo", anggota, pGrup, unggah, wajibFoto, idempoten(async (req, tx) => ({
    status: 200,
    body: { data: await layanan.ubahFoto(tx, ctxDari(req), { buffer: req.file.buffer }) },
  })));
  r.delete("/:groupId/photo", anggota, pGrup, idempoten(async (req, tx) => ({
    status: 200,
    body: { data: await layanan.hapusFoto(tx, ctxDari(req)) },
  })));
  r.get("/:groupId/photo", anggota, pGrup, async (req, res) => {
    const { buffer, tipe } = await layanan.foto(ctxDari(req));
    res.set({ "Content-Type": tipe, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
    res.send(buffer);
  });

  return r;
}
