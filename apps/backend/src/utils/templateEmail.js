// Isi email per template (architecture K48). Murni. Email tidak memuat password maupun nomor
// rekening. payload memuat tautan (untuk token) atau nilai yang sudah disamarkan.
const TEMPLATE = {
  PASSWORD_RESET: (p) => ({
    subject: "Atur ulang kata sandi PatunganKu",
    text: "Ada permintaan mengatur ulang kata sandi akun PatunganKu Anda.\n\nBuka tautan ini dalam 1 jam:\n" + p.link + "\n\nBila bukan Anda yang meminta, abaikan email ini.",
  }),
  PASSWORD_CHANGED: () => ({
    subject: "Kata sandi PatunganKu diubah",
    text: "Kata sandi akun PatunganKu Anda baru saja diubah dan semua perangkat dikeluarkan.\n\nBila bukan Anda, segera atur ulang kata sandi lewat tautan lupa kata sandi.",
  }),
  EMAIL_CHANGE_CONFIRM: (p) => ({
    subject: "Konfirmasi email baru PatunganKu",
    text: "Ada permintaan mengganti email akun PatunganKu ke alamat ini.\n\nBuka tautan ini dalam 24 jam untuk mengonfirmasi:\n" + p.link + "\n\nBila bukan Anda, abaikan email ini.",
  }),
  EMAIL_CHANGE_NOTICE: (p) => ({
    subject: "Permintaan ganti email PatunganKu",
    text: "Ada permintaan mengganti email akun PatunganKu Anda ke " + p.newEmailMasked + ".\n\nBila bukan Anda, segera ganti kata sandi akun Anda.",
  }),
  EMAIL_CHANGED: (p) => ({
    subject: "Email PatunganKu diganti",
    text: "Email akun PatunganKu Anda telah diganti ke " + p.newEmailMasked + ". Semua perangkat dikeluarkan.\n\nBila bukan Anda, hubungi tim PatunganKu.",
  }),
  ACCOUNT_DELETED: () => ({
    subject: "Akun PatunganKu dihapus",
    text: "Akun PatunganKu Anda telah dihapus. Data pribadi Anda dianonimkan; catatan utang-piutang grup tetap ada tanpa nama Anda.",
  }),
};

export const TEMPLATE_DIKENAL = Object.keys(TEMPLATE);

export function susunEmail(template, payload) {
  const f = TEMPLATE[template];
  if (f === undefined) throw new Error("templateEmail: template tidak dikenal: " + template);
  return f(payload ?? {});
}
