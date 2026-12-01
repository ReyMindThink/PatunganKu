// Pengirim email lewat SMTP (nodemailer dimuat malas, jadi mengimpor modul ini tidak
// membutuhkannya). Murni: pemuat dan konfigurasi disuntik. Isi email tidak pernah dicatat di log.
import { susunEmail } from "../utils/templateEmail.js";

export function buatPengirimEmail({ smtpUrl, dari, muat = () => import("nodemailer") }) {
  if (typeof smtpUrl !== "string" || smtpUrl === "") throw new Error("pengirimEmail: smtpUrl wajib diisi");
  let transport;

  async function ambilTransport() {
    if (transport === undefined) {
      const modul = await muat();
      const nodemailer = modul.default ?? modul;
      transport = nodemailer.createTransport(smtpUrl);
    }
    return transport;
  }

  return async function kirim({ toEmail, template, payload }) {
    const { subject, text } = susunEmail(template, payload);
    const t = await ambilTransport();
    await t.sendMail({ from: dari, to: toEmail, subject, text });
  };
}
