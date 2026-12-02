"""
PatunganKu - Deteksi struk: YOLOv8s (struk_v4_best.pt) + RapidOCR + validator aturan.

Alur keputusan (per foto):
  1. YOLO mencari kotak struk (skor tertinggi).
  2. Jika skor >= YOLO_AMBANG  -> OCR membaca POTONGAN struk.
     Jika tidak                 -> OCR membaca FOTO UTUH (cadangan).
  3. Validator aturan menilai teks OCR:
       - minimal 2 baris berisi harga (format ribuan Indonesia, tidak diawali 0, atau pola "Rp ..."),
       - ada kata mirip "total" / "subtotal" yang berdekatan (+-2 baris) dengan angka uang,
       - kata khas slip EDC (tid, mid, batch, trace, approval, issuer, acquirer, reff) kurang dari 3,
       - kurang dari 3 keluarga penanda bukti transfer (transfer, penerima, pengirim, rekening, bifast,
         transaksi berhasil, kirim uang),
       - kurang dari 2 keluarga penanda invoice (invoice/faktur, kepada, PO/WO, jatuh tempo).
  4. Valid -> is_struk=True. Tidak valid -> is_struk=False.

Versi aturan: lihat VERSI (r2 menambah penanda bukti transfer dan invoice; r1 = versi sebelum 1 Des 2026 malam).

Catatan batasan (hasil uji internal, bukan akurasi final):
  - Struk harus menjadi subjek utama foto. Pada foto meja penuh kertas (struk kecil), YOLO v4 tidak mendeteksi.
  - Aturan validator disetel dengan melihat set B; angkanya optimis. Uji bersih (set C) belum ada.
  - Parsing item dan total belum ada; `teks_baris` disediakan untuk tahap itu.

Pemakaian:
  python deteksi_struk.py --selftest              # uji validator tanpa model
  python deteksi_struk.py foto1.jpg foto2.png     # keluaran JSON per foto
Environment:
  STRUK_MODEL   path bobot (default: struk_v4_best.pt)
  STRUK_AMBANG  ambang YOLO (default: 0.3)
"""
import difflib
import json
import os
import re
import sys
import time

YOLO_AMBANG = float(os.environ.get("STRUK_AMBANG", "0.3"))
MODEL_PATH = os.environ.get("STRUK_MODEL", "struk_v4_best.pt")
OCR_MAX_SIDE = 1024
MARGIN_POTONG = 0.03

# Bilangan berformat ribuan Indonesia: grup pertama 1-3 digit TIDAK diawali 0
# (jadi "0.654" = desimal, bukan harga), pemisah . atau , lalu 3 digit.
RE_HARGA = re.compile(r"(?<![\d.,])[1-9]\d{0,2}(?:[.,]\d{3})+(?:[.,]\d{1,2})?(?!\d)")
RE_RP = re.compile(r"\brp[\s.:]*[\w.,]{3,}")
KW_TOTAL = ["total", "subtotal"]
KW_EDC = ["tid", "mid", "batch", "trace", "approval", "issuer", "acquirer", "reff"]
VERSI = "2026-12-01-r2"

# Penanda BUKTI TRANSFER / kirim uang (bukan struk). Dicocokkan per baris setelah
# spasi dan tanda baca dibuang, supaya kata yang menempel ("RekeningSumber") tetap kena.
# Ditolak bila >= 3 keluarga penanda berbeda muncul (satu-dua kata saja, mis. "Metode: Transfer"
# atau "Penerima" pada struk pengiriman, tidak cukup).
POLA_TRANSFER = {
    "transfer": r"transfer",
    "penerima": r"penerima",
    "pengirim": r"pengirim(?!an)",          # "pengiriman" (ongkir) bukan penanda
    "rekening": r"rekening|norek",
    "bifast": r"bifast|birtgs|rtgs|sknbi",
    "berhasil": r"transaksiberhasil|transferberhasil|kirimuangberhasil",
    "kirim_uang": r"kirimuang|kirimdana",
}
MIN_TRANSFER = 3

# Penanda INVOICE / faktur tagihan (dianggap bukan struk). Ditolak bila >= 2 keluarga berbeda.
POLA_INVOICE = {
    "invoice": r"invoice|faktur",
    "kepada": r"kepada",
    "po": r"powo|nomorpo|nopo",
}
MIN_INVOICE = 2


def rapikan(s):
    s = s.lower()
    # OCR sering memotong angka di pemisah ribuan: "18. 000" -> "18.000"
    s = re.sub(r"(?<=\d)\s*([.,])\s*(?=\d{3}(?!\d))", r"\1", s)
    return re.sub(r"\s+", " ", s).strip()


def punya_harga(b):
    return bool(RE_HARGA.search(b) or RE_RP.search(b))


def ada_kata(teks, kata, rasio=0.8):
    for tok in re.findall(r"[a-z]+", teks):
        if tok == kata:
            return True
        if len(kata) > 3 and difflib.SequenceMatcher(None, tok, kata).ratio() >= rasio:
            return True
    return False


def ada_kata_total(teks):
    """Kata 'total'/'subtotal', termasuk yang tertempel kata lain karena OCR
    kehilangan spasi (mis. 'TotalPesanan', 'SubtotalPesanan')."""
    if any(ada_kata(teks, k) for k in KW_TOTAL):
        return True
    return any("total" in tok for tok in re.findall(r"[a-z]+", teks))


def _padat(b):
    return re.sub(r"[^a-z0-9]", "", b)


def penanda(bersih, pola):
    """Nama keluarga penanda yang muncul di setidaknya satu baris (cocok pada teks tanpa spasi)."""
    return [nama for nama, rx in pola.items() if any(re.search(rx, _padat(b)) for b in bersih)]


def periksa(baris):
    """Validator aturan. Mengembalikan (valid, fitur)."""
    bersih = [rapikan(b) for b in baris]
    teks = " ".join(bersih)
    n_harga = sum(1 for b in bersih if punya_harga(b))
    idx_total = [i for i, b in enumerate(bersih) if ada_kata_total(b)]
    ada_total = bool(idx_total)
    # kata "total" harus berdekatan (+-2 baris) dengan angka uang, bukan sekadar kepala kolom tabel
    total_dekat_harga = any(
        punya_harga(bersih[j])
        for i in idx_total
        for j in range(max(0, i - 2), min(len(bersih), i + 3))
    )
    kata_edc = [k for k in KW_EDC if ada_kata(teks, k)]
    kata_transfer = penanda(bersih, POLA_TRANSFER)
    kata_invoice = penanda(bersih, POLA_INVOICE)
    # "jatuh tempo": "jatuh" boleh salah baca (mis. OCR "Jotuh"), "tempo" harus persis agar "tempe" tidak ikut
    if ada_kata(teks, "jatuh") and re.search(r"\btempo\b", teks):
        kata_invoice.append("jatuh_tempo")
    bukan_transfer = len(kata_transfer) < MIN_TRANSFER
    bukan_invoice = len(kata_invoice) < MIN_INVOICE
    valid = (n_harga >= 2 and total_dekat_harga and len(kata_edc) < 3
             and bukan_transfer and bukan_invoice)
    return valid, {"n_baris_harga": n_harga, "ada_total": ada_total,
                   "total_dekat_harga": total_dekat_harga, "kata_edc": kata_edc,
                   "kata_transfer": kata_transfer, "kata_invoice": kata_invoice}


# ---------------------------------------------------------------- model (lazy)
_yolo = None
_ocr = None


def _muat_model():
    global _yolo, _ocr
    if _yolo is None:
        from ultralytics import YOLO
        _yolo = YOLO(MODEL_PATH)
    if _ocr is None:
        from rapidocr_onnxruntime import RapidOCR
        _ocr = RapidOCR()


def buka_gambar(path):
    """Buka gambar (jpg/png/heic/tif) sebagai RGB dengan orientasi EXIF benar."""
    from PIL import Image, ImageOps
    try:
        import pillow_heif
        pillow_heif.register_heif_opener()
    except ImportError:
        pass
    try:
        return ImageOps.exif_transpose(Image.open(path)).convert("RGB")
    except Exception:
        import cv2
        arr = cv2.imread(path, cv2.IMREAD_COLOR)
        if arr is None:
            raise ValueError(f"gambar tidak bisa dibuka: {path}")
        return Image.fromarray(cv2.cvtColor(arr, cv2.COLOR_BGR2RGB))


def baca_baris(img, max_side=OCR_MAX_SIDE):
    import numpy as np
    im = img.copy()
    im.thumbnail((max_side, max_side))
    arr = np.ascontiguousarray(np.array(im)[:, :, ::-1])  # BGR
    res, _ = _ocr(arr)
    return [r[1] for r in res] if res else []


def deteksi_struk(img):
    """img: PIL.Image (RGB). Mengembalikan dict hasil (siap di-JSON-kan)."""
    _muat_model()
    t_awal = time.time()

    t0 = time.time()
    r = _yolo.predict(img, conf=0.01, imgsz=640, device="cpu", verbose=False)[0]
    t_yolo = time.time() - t0
    conf, box, crop = 0.0, None, None
    if len(r.boxes):
        i = int(r.boxes.conf.argmax())
        conf = float(r.boxes.conf[i])
        x1, y1, x2, y2 = r.boxes.xyxy[i].tolist()
        box = [round(x1, 1), round(y1, 1), round(x2, 1), round(y2, 1)]
        mx, my = MARGIN_POTONG * (x2 - x1), MARGIN_POTONG * (y2 - y1)
        crop = img.crop((max(0, x1 - mx), max(0, y1 - my),
                         min(img.width, x2 + mx), min(img.height, y2 + my)))

    yolo_deteksi = conf >= YOLO_AMBANG and crop is not None
    sumber = "potongan_yolo" if yolo_deteksi else "foto_utuh"

    t0 = time.time()
    baris = baca_baris(crop if yolo_deteksi else img)
    t_ocr = time.time() - t0
    valid, fitur = periksa(baris)

    return {
        "versi": VERSI,
        "is_struk": bool(valid),
        "yolo": {"skor": round(conf, 3), "ambang": YOLO_AMBANG,
                 "terdeteksi": bool(yolo_deteksi), "kotak_xyxy": box},
        "ocr": {"sumber": sumber, "valid": bool(valid), "fitur": fitur,
                "teks_baris": baris},
        "waktu_detik": {"yolo": round(t_yolo, 2), "ocr": round(t_ocr, 2),
                        "total": round(time.time() - t_awal, 2)},
    }


# ---------------------------------------------------------------- uji tanpa model
def selftest():
    kasus = [
        ("struk jelas", ["Toko Maju", "Nasi Goreng 25.000", "Es Teh 5.000", "TOTAL 30.000"], True),
        ("struk dengan Rp", ["Kopi Rp 18.000", "Roti Rp 12.000", "Total Rp 30.000"], True),
        ("tabel desimal + kata Total (bukan struk)",
         ["Total Poin", "0.654", "0.034", "9.476", "soal 1"], False),
        ("slip EDC", ["TID 1234", "MID 5678", "BATCH 001", "TRACE 22", "Total 150.000", "Sale 150.000", "50.000"], False),
        ("angka terpotong spasi (kasus termal17)",
         ["nasyi.id", "telur sambal matah", "x 1", "18. 000", "lotal", "18. 000", "shopeefood pay", "18. 000", "lunas"], True),
        ("tabel dengan kepala 'Total waktu' tanpa rupiah di dekatnya (kasus multi_bukan1)",
         ["Soal 1", "1. 336", "9. 476", "a", "b", "c", "d", "e", "total waktu (s)"], False),
        ("kata menempel 'TotalPesanan' (kasus digital2)",
         ["PesananSelesai", "SARIROTIJUMBO", "Rp21.000", "Rp21.000", "TotalPesanan:Rp23.000", "ButuhBantuan?"], True),
        ("kata menempel 'SubtotalPesanan' (kasus digital1)",
         ["1xNasiAyamPenyetRp25.000", "+ Tempe", "SubtotalPesanan(2menu)", "Rp31.500", "VoucherDiskon", "-Rp15.000"], True),
        ("tanpa kata total", ["Nasi 25.000", "Teh 5.000"], False),
        ("hanya satu harga", ["Total 30.000", "terima kasih"], False),
        ("teks acak", ["lorem ipsum", "dolor sit amet"], False),
        ("bukti transfer m-banking dengan biaya dan 'Total' (kasus negsulit_12)",
         ["BYOND", "Transaksi Berhasil", "Nominal Transfer", "Rp 100.000", "Nama Penerima", "BankMandiri",
          "RekeningSumber", "MetodeTransfer", "BIFast", "Nominal Transaksi", "Rp100.000",
          "Biaya Transaksi", "Rp2.500", "Total", "Rp102.500", "NomorStruk"], False),
        ("invoice dengan 'Kepada' dan 'PO/WO No.' (kasus negsulit_13)",
         ["INVOICE", "INV/2010/0079", "Kepada Yth,", "PO/WO No.", "Harga", "Jumlah",
          "Barang A 100.000", "Barang B 50.000", "Total 150.000"], False),
        ("invoice dengan 'Jotuh tempo' hasil OCR (kasus negsulit_14)",
         ["Invoice#87", "PELANGGAN", "Jotuh tempo: 08/01/2022", "Nasi 25.000", "Teh 5.000", "SUB TOTAL 30.000"], False),
        ("struk asli: metode transfer + penerima (hanya 2 penanda transfer)",
         ["Nasi Ayam 25.000", "Es Teh 5.000", "Total 30.000", "Metode Pembayaran Transfer", "Nama Penerima Budi"], True),
        ("struk asli dengan 'Tempe' (bukan 'tempo')",
         ["Tempe Goreng 5.000", "Nasi 10.000", "Total 15.000", "Jatuh Cinta Cafe"], True),
        ("struk asli dengan 'Biaya Pengiriman' (bukan penanda transfer)",
         ["Biaya Pengiriman 10.000", "Nasi 25.000", "Total 35.000"], True),
    ]
    gagal = 0
    for nama, baris, harap in kasus:
        valid, fitur = periksa(baris)
        ok = (valid == harap)
        gagal += (not ok)
        print(f"{'OK  ' if ok else 'GAGAL'} {nama}: valid={valid} (harap {harap}) {fitur}")
    print("\nselftest:", "LULUS" if gagal == 0 else f"{gagal} kasus GAGAL")
    return gagal == 0


if __name__ == "__main__":
    args = sys.argv[1:]
    if not args or args == ["--selftest"]:
        sys.exit(0 if selftest() else 1)
    hasil = {}
    for path in args:
        hasil[os.path.basename(path)] = deteksi_struk(buka_gambar(path))
    print(json.dumps(hasil, ensure_ascii=False, indent=2))
