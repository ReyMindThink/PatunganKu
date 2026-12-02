// Penyambung: layanan struk dengan database, penyimpanan blob, pembaca struk, dan pemeriksa akses
// asli. Pembaca dipilih lewat environment: STRUK_READER_URL mengarahkan ke layanan pembaca milik
// tim, dan tanpa itu verifikasi memakai Gemini.
import "dotenv/config";
import { STRUK } from "../config/constants.js";
import { prisma } from "../lib/prisma.js";
import { deleteReceipt, readReceiptBuffer, readReceiptFile, uploadReceipt } from "../lib/blob.js";
import { buatPembacaStrukLokal } from "../lib/pembacaStrukLokal.js";
import { buatPemverifGemini } from "../lib/pemverifGemini.js";
import { requireActiveMember, requireAuth } from "../middlewares/auth.js";
import { idempoten } from "../middlewares/idempoten.js";
import { buatLayananLedger } from "../services/ledger.js";
import { buatLayananStruk } from "../services/struk.js";
import { buatLayananTransaksi } from "../services/transaksi.js";
import { buatIdempotensi } from "../utils/idempotency.js";
import { buatRouterStruk } from "./struk.router.js";

const transaksi = buatLayananTransaksi({ db: prisma, ledger: buatLayananLedger({ db: prisma }) });
const alamatPembaca = process.env.STRUK_READER_URL;
const pemverif = alamatPembaca
  ? buatPembacaStrukLokal({ baseUrl: alamatPembaca })
  : buatPemverifGemini({ apiKey: process.env.GEMINI_API_KEY, model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite" });
const layanan = buatLayananStruk({
  db: prisma,
  penyimpanan: { simpan: uploadReceipt, baca: readReceiptBuffer, unduh: readReceiptFile, hapus: deleteReceipt },
  pemverif,
  bacaTransaksi: transaksi.bacaDetail,
});
// Verifikasi memanggil Gemini (maks STRUK.GEMINI_TIMEOUT_MS): batas transaksinya lebih panjang dari bawaan.
const idempotenVerifikasi = buatIdempotensi({ db: prisma, opsiTransaksi: { timeout: STRUK.TX_VERIFIKASI_TIMEOUT_MS, maxWait: 5000 } }).idempoten;

export default buatRouterStruk({ layanan, requireAuth, requireActiveMember, idempoten, idempotenVerifikasi });
