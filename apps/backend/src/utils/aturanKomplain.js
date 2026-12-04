// Aturan siapa boleh mengajukan dan memutuskan komplain atas transaksi aktif (K57). Murni:
// dipakai layanan komplain (penegak aturan) dan detail transaksi (supaya layar tahu lebih dulu).
import { HttpError } from "./httpError.js";

// Mengembalikan { status, code, message } bila pengguna tidak boleh mengomplain, atau null.
// punyaBagian: pengguna tercatat sebagai peserta (bagian lebih dari Rp0).
// ikutMengonfirmasi: pengguna memberi suara pada persetujuan struk transaksi ini.
export function penghalangAjukan({ transaksi, userId, punyaBagian, ikutMengonfirmasi }) {
  if (transaksi.status !== "ACTIVE") {
    return { status: 409, code: "invalid-state", message: "Hanya transaksi yang sudah dikonfirmasi admin yang dapat dikomplain." };
  }
  if (transaksi.payerId === userId) {
    return { status: 409, code: "payer-cannot-complain", message: "Anda penalang transaksi ini, jadi tidak dapat mengomplainnya." };
  }
  if (ikutMengonfirmasi) {
    return { status: 409, code: "confirmer-cannot-complain", message: "Anda ikut mengonfirmasi struk ini, jadi tidak dapat mengomplainnya." };
  }
  if (punyaBagian === false) {
    return { status: 409, code: "not-participant", message: "Anda bukan peserta transaksi ini (tidak ada bagian atas nama Anda), jadi tidak dapat mengomplainnya." };
  }
  return null;
}

export const galatDariPenghalang = (h) => new HttpError(h.status, h.code, h.message);

// Siapa yang boleh memutuskan sebuah komplain. adminIds: semua admin/owner aktif grup.
// Penalang tidak memutuskan komplain atas transaksinya, dan pengaju tidak memutuskan komplainnya
// sendiri, selama masih ada admin lain yang bisa; admin tunggal tetap boleh supaya tidak macet.
export function penghalangPutus({ userId, adalahAdmin, payerId, pengajuId, adminIds }) {
  if (adalahAdmin === false) {
    return { status: 403, code: "forbidden", message: "Aksi ini membutuhkan peran OWNER atau ADMIN." };
  }
  if (payerId === userId && adminIds.some((id) => id !== userId)) {
    return { status: 409, code: "payer-cannot-decide", message: "Anda menalangi transaksi ini. Minta admin lain yang memutuskan komplainnya." };
  }
  if (pengajuId === userId && adminIds.some((id) => id !== userId && id !== payerId)) {
    return { status: 409, code: "complainant-cannot-decide", message: "Anda yang mengajukan komplain ini. Minta admin lain yang memutuskannya." };
  }
  return null;
}
