// Router notifikasi (api-contract 6.2): /api/notifications. Hanya milik pemanggil sendiri.
import { Router } from "express";
import { validate } from "../middlewares/validate.js";
import { halaman, kirim } from "../utils/respond.js";
import { daftarNotifikasiQuery, notifikasiParams, tandaiSemuaSchema } from "../validators/notifikasi.validator.js";

export function buatRouterNotifikasi({ layanan, requireAuth }) {
  const r = Router();
  r.use(requireAuth);
  r.get("/", validate({ query: daftarNotifikasiQuery }), async (req, res) => {
    const hasil = await layanan.daftar(req.user.id, req.valid.query);
    halaman(res, hasil.data, { nextCursor: hasil.nextCursor, hasMore: hasil.hasMore });
  });
  r.get("/unread-count", async (req, res) => {
    kirim(res, await layanan.jumlahBelumDibaca(req.user.id));
  });
  r.post("/read-all", validate(tandaiSemuaSchema), async (req, res) => {
    await layanan.tandaiSemua(req.user.id, req.body);
    res.status(204).end();
  });
  r.post("/:notificationId/read", validate({ params: notifikasiParams }), async (req, res) => {
    await layanan.tandaiBaca(req.user.id, req.valid.params.notificationId);
    res.status(204).end();
  });
  return r;
}
