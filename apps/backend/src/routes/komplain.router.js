// Router komplain transaksi (K57), dipasang di /api/groups. Semua rute memakai requireActiveMember
// dan Idempotency-Key untuk aksi tulis. Pembatasan siapa melihat apa dilakukan layanan.
import { Router } from "express";
import { validate } from "../middlewares/validate.js";
import { halaman, kirim } from "../utils/respond.js";
import { ajukanKomplainSchema, daftarKomplainQuery, komplainGrupParams, komplainParams, komplainTransaksiParams, putusanKomplainSchema } from "../validators/komplain.validator.js";

const ctxDari = (req) => ({ userId: req.user.id, groupId: req.membership.groupId, role: req.membership.role });

export function buatRouterKomplain({ layanan, requireAuth, requireActiveMember, idempoten }) {
  const r = Router();
  r.use(requireAuth);
  const anggota = requireActiveMember("groupId");

  r.post(
    "/:groupId/transactions/:transactionId/complaints",
    anggota,
    validate({ params: komplainTransaksiParams, body: ajukanKomplainSchema }),
    idempoten(async (req, tx) => ({
      status: 201,
      body: { data: await layanan.ajukan(tx, ctxDari(req), req.valid.params.transactionId, req.body) },
    })),
  );

  r.get("/:groupId/complaints", anggota, validate({ params: komplainGrupParams, query: daftarKomplainQuery }), async (req, res) => {
    const hasil = await layanan.daftar(ctxDari(req), req.valid.query);
    halaman(res, hasil.data, { nextCursor: hasil.nextCursor, hasMore: hasil.hasMore });
  });

  r.get("/:groupId/complaints/:complaintId", anggota, validate({ params: komplainParams }), async (req, res) => {
    kirim(res, await layanan.detail(ctxDari(req), req.valid.params.complaintId));
  });

  r.post(
    "/:groupId/complaints/:complaintId/decision",
    anggota,
    validate({ params: komplainParams, body: putusanKomplainSchema }),
    idempoten(async (req, tx) => ({
      status: 200,
      body: { data: await layanan.putuskan(tx, ctxDari(req), req.valid.params.complaintId, req.body) },
    })),
  );

  return r;
}
