// Penyambung: layanan struk dengan database, penyimpanan blob, pembaca struk, dan pemeriksa akses
// asli. Pembaca adalah layanan milik tim yang alamatnya diambil dari STRUK_READER_URL.
import "dotenv/config";
import { STRUK } from "../config/constants.js";
import { prisma } from "../lib/prisma.js";
import { deleteReceipt, readReceiptBuffer, readReceiptFile, uploadReceipt } from "../lib/blob.js";
import { buatPembacaStrukLokal } from "../lib/pembacaStrukLokal.js";
import { requireActiveMember, requireAuth } from "../middlewares/auth.js";
import { idempoten } from "../middlewares/idempoten.js";
import { buatLayananLedger } from "../services/ledger.js";
import { buatLayananStruk } from "../services/struk.js";
import { buatLayananTransaksi } from "../services/transaksi.js";
import { buatIdempotensi } from "../utils/idempotency.js";
import { buatRouterStruk } from "./struk.router.js";

const transaksi = buatLayananTransaksi({ db: prisma, ledger: buatLayananLedger({ db: prisma }) });
const pemverif = buatPembacaStrukLokal({ baseUrl: process.env.STRUK_READER_URL });
const layanan = buatLayananStruk({
  db: prisma,
  penyimpanan: { simpan: uploadReceipt, baca: readReceiptBuffer, unduh: readReceiptFile, hapus: deleteReceipt },
  pemverif,
  bacaTransaksi: transaksi.bacaDetail,
});
// Verifikasi memanggil layanan pembaca (maks STRUK.PEMBACA_LOKAL_TIMEOUT_MS): batas transaksinya lebih panjang dari bawaan.
const idempotenVerifikasi = buatIdempotensi({ db: prisma, opsiTransaksi: { timeout: STRUK.TX_VERIFIKASI_TIMEOUT_MS, maxWait: 5000 } }).idempoten;

export default buatRouterStruk({ layanan, requireAuth, requireActiveMember, idempoten, idempotenVerifikasi });
