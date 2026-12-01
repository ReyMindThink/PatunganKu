// Pekerja outbox email (architecture 6.4): membaca baris PENDING EmailOutbox dan mengirimnya.
// Murni: db, pengirim, jam, dan pencatat disuntik. Payload dikosongkan setelah SENT atau FAILED
// akhir (K48) dan tidak pernah ditulis ke log; galat pengiriman hanya dicatat sebagai pesan singkat.
import { EMAIL } from "../config/constants.js";

export function buatPekerjaEmail({ db, kirim, sekarang = Date.now, log = () => {}, maksPercobaan = EMAIL.MAKS_PERCOBAAN, batch = EMAIL.BATCH }) {
  let berjalan = false;

  // Satu putaran. Aman dipanggil bersamaan: putaran yang tumpang tindih dilewati.
  async function jalankanSekali() {
    if (berjalan) return { terkirim: 0, gagal: 0 };
    berjalan = true;
    let terkirim = 0;
    let gagal = 0;
    try {
      const baris = await db.emailOutbox.findMany({ where: { status: "PENDING" }, orderBy: { id: "asc" }, take: batch });
      for (const b of baris) {
        // Klaim: hanya satu pekerja yang menaikkan percobaan baris ini pada satu waktu.
        const klaim = await db.emailOutbox.updateMany({ where: { id: b.id, status: "PENDING", attempts: b.attempts }, data: { attempts: b.attempts + 1 } });
        if (klaim.count !== 1) continue;
        try {
          await kirim({ toEmail: b.toEmail, template: b.template, payload: JSON.parse(b.payload) });
          await db.emailOutbox.updateMany({ where: { id: b.id }, data: { status: "SENT", sentAt: new Date(sekarang()), payload: "{}" } });
          terkirim += 1;
        } catch (galat) {
          gagal += 1;
          const akhir = b.attempts + 1 >= maksPercobaan;
          log("email #" + b.id + " (" + b.template + ") gagal dikirim, percobaan " + (b.attempts + 1) + ": " + String(galat?.message ?? galat).slice(0, 120));
          if (akhir) await db.emailOutbox.updateMany({ where: { id: b.id }, data: { status: "FAILED", payload: "{}" } });
        }
      }
    } finally {
      berjalan = false;
    }
    return { terkirim, gagal };
  }

  function mulai(jedaMs = EMAIL.JEDA_MS, { setJeda = setInterval } = {}) {
    const timer = setJeda(() => {
      jalankanSekali().catch((g) => log("pekerja email galat: " + String(g?.message ?? g).slice(0, 120)));
    }, jedaMs);
    if (typeof timer?.unref === "function") timer.unref();
    return () => clearInterval(timer);
  }

  return { jalankanSekali, mulai };
}
