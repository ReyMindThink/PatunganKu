// Header pengaman dasar untuk API yang hanya mengirim JSON (docs/security-audit.md, bagian 5).
// Dipasang paling awal di app.js supaya ikut pada respons galat dan 404. Tidak memerlukan paket
// tambahan. HSTS sengaja tidak dikirim dari sini: header itu hanya benar bila disajikan lewat HTTPS
// dan pemasangnya adalah reverse proxy (infra/Caddyfile).
export const HEADER_AMAN = Object.freeze({
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  // Jawaban API memuat data pribadi; rute yang perlu nilai lain (bukti pelunasan) menimpanya sendiri.
  "Cache-Control": "no-store",
});

export function buatHeaderAman() {
  return function headerAman(req, res, next) {
    // Express memasang X-Powered-By sebelum middleware ini berjalan: dicabut agar tidak
    // mengumumkan teknologi yang dipakai.
    res.removeHeader("X-Powered-By");
    for (const [nama, nilai] of Object.entries(HEADER_AMAN)) res.setHeader(nama, nilai);
    next();
  };
}
