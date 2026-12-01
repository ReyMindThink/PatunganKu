import { env } from "./config/env.js";
import app from "./app.js";
import { prisma } from "./lib/prisma.js";
import { buatShutdown } from "./lib/shutdown.js";
import { tandaiShutdown } from "./lib/statusServer.js";
import { buatPengirimEmail } from "./lib/pengirimEmail.js";
import { buatPekerjaEmail } from "./lib/pekerjaEmail.js";

const server = app.listen(env.port, () => {
  console.log(`PatunganKu backend running on port ${env.port}`);
});

// Pekerja outbox email hanya berjalan bila SMTP_URL diisi; tanpanya email menumpuk di EmailOutbox.
if (env.smtpUrl === null) {
  console.warn("SMTP_URL kosong: email (reset sandi, ganti email) tidak dikirim dan menumpuk di tabel EmailOutbox.");
} else {
  const pekerja = buatPekerjaEmail({
    db: prisma,
    kirim: buatPengirimEmail({ smtpUrl: env.smtpUrl, dari: env.emailFrom }),
    log: (pesan) => console.warn(pesan),
  });
  pekerja.mulai();
}

const shutdown = buatShutdown({
  server,
  tutupDb: () => prisma.$disconnect(),
  tandai: tandaiShutdown,
  keluar: (kode) => process.exit(kode),
  log: (pesan) => console.log(pesan),
});

for (const sinyal of ["SIGTERM", "SIGINT"]) {
  process.on(sinyal, () => {
    shutdown.mulai(sinyal);
  });
}
