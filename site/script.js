/* ============ EDIT DI SINI SAJA ============ */
const SITE = {
  repoUrl: "https://github.com/ReyMindThink/PatunganKu",
  liveUrl: "https://patunganku.eastasia.cloudapp.azure.com",
  // Tempel link YouTube biasa (watch, youtu.be, atau shorts); otomatis diubah jadi embed. Kosong = tampil placeholder.
  videoUrl: "https://youtu.be/01QWDiATzmU",
  // Tambah/hapus/ubah urutan screenshot: taruh file di site/assets/screenshots/ lalu edit daftar ini.
  screenshots: [
    { src: "assets/screenshots/halaman-awal.png", caption: "Halaman awal: masuk atau gabung dengan akun baru." },
    { src: "assets/screenshots/detail-grup.png", caption: "Detail grup: anggota, riwayat transaksi, saldo, dan tugas dalam satu halaman." },
    { src: "assets/screenshots/saldo-grup.png", caption: "Saldo: siapa berutang kepada siapa, dihitung per pasangan anggota." },
    { src: "assets/screenshots/pelunasan-tugas.png", caption: "Pelunasan menunggu konfirmasi penerima sebelum saldo berkurang." },
    { src: "assets/screenshots/komplain-tugas.png", caption: "Komplain transaksi muncul di tab Tugas untuk diputuskan anggota." }
  ]
};
/* ========================================== */

document.querySelectorAll("[data-repo]").forEach(a => a.href = SITE.repoUrl + (a.dataset.repo || ""));
document.querySelectorAll("[data-live]").forEach(a => a.href = SITE.liveUrl);

const gal = document.getElementById("gallery");
SITE.screenshots.forEach(s => {
  const f = document.createElement("figure");
  f.innerHTML = `<img src="${s.src}" alt="${s.caption}" loading="lazy"><figcaption>${s.caption}</figcaption>`;
  gal.appendChild(f);
});

function toEmbed(url) {
  const m = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/);
  return m ? "https://www.youtube-nocookie.com/embed/" + m[1] : url;
}
const vb = document.getElementById("video-box");
if (SITE.videoUrl) {
  vb.innerHTML = `<iframe src="${toEmbed(SITE.videoUrl)}" title="Video demo PatunganKu" allow="accelerometer; encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen loading="lazy"></iframe>`;
  vb.classList.add("has-video");
}
