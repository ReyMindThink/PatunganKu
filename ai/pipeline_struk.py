"""
PatunganKu - pipeline_struk.py: penghubung antara deteksi_struk.py (r2) dan parser_struk_v2.py.

Satu fungsi untuk layanan: foto (PIL RGB) -> JSON akhir.
    foto -> YOLO -> OCR (dengan koordinat) -> validator r2 -> parser (item, total, nama toko) -> JSON

Aturan keputusan struk atau bukan DIAMBIL dari deteksi_struk.py tanpa diubah (fungsi `periksa`).
Berkas ini hanya menyimpan koordinat kotak OCR (yang tidak disimpan skrip r2) supaya parser bisa bekerja.

Pemakaian:
    import pipeline_struk
    pipeline_struk.muat_model()                       # sekali saat layanan start
    img = pipeline_struk.buka_gambar("/path/foto.jpg")
    hasil = pipeline_struk.proses(img)                # dict siap di-JSON-kan

Baris perintah:
    STRUK_MODEL=/path/struk_v4_best.pt python pipeline_struk.py foto1.jpg foto2.png
"""
import json
import sys
import time

import numpy as np

import deteksi_struk as ds
import parser_struk_v2 as ps

VERSI_PIPELINE = "2026-12-02-p1"


def muat_model():
    ds._muat_model()


def buka_gambar(path):
    return ds.buka_gambar(path)


def _ocr_kotak(im):
    """OCR dengan koordinat. Praproses sama dengan ds.baca_baris (sisi terpanjang 1024 px)."""
    im = im.copy()
    im.thumbnail((ds.OCR_MAX_SIDE, ds.OCR_MAX_SIDE))
    arr = np.ascontiguousarray(np.array(im)[:, :, ::-1])  # BGR
    res, _ = ds._ocr(arr)
    return [{"t": x[1], "box": x[0], "conf": float(x[2])} for x in (res or [])]


def proses(img, parse_walau_ditolak=False, sertakan_teks=False):
    """img: PIL.Image RGB.
    parse_walau_ditolak: kalau True, parser tetap dijalankan walau validator menolak (is_struk tetap False);
        hasilnya hanya untuk UI yang ingin menampilkan saran "mungkin struk". Bawaan False.
    sertakan_teks: kalau True, `ocr.teks_baris` ikut dikeluarkan. Bawaan False (teks bisa memuat data pribadi)."""
    muat_model()
    t_awal = time.time()

    t0 = time.time()
    r = ds._yolo.predict(img, conf=0.01, imgsz=640, device="cpu", verbose=False)[0]
    t_yolo = time.time() - t0
    conf, box, crop = 0.0, None, None
    if len(r.boxes):
        i = int(r.boxes.conf.argmax())
        conf = float(r.boxes.conf[i])
        x1, y1, x2, y2 = r.boxes.xyxy[i].tolist()
        box = [round(x1, 1), round(y1, 1), round(x2, 1), round(y2, 1)]
        mx, my = ds.MARGIN_POTONG * (x2 - x1), ds.MARGIN_POTONG * (y2 - y1)
        crop = img.crop((max(0, x1 - mx), max(0, y1 - my),
                         min(img.width, x2 + mx), min(img.height, y2 + my)))
    yolo_deteksi = conf >= ds.YOLO_AMBANG and crop is not None
    sumber = "potongan_yolo" if yolo_deteksi else "foto_utuh"

    t0 = time.time()
    kotak = _ocr_kotak(crop if yolo_deteksi else img)
    t_ocr = time.time() - t0
    baris = [k["t"] for k in kotak]
    valid, fitur = ds.periksa(baris)          # validator r2, tidak diubah

    hasil = None
    t0 = time.time()
    if valid or parse_walau_ditolak:
        p = ps.parse(kotak)
        jumlah = p["ringkasan"]["jumlah_item"]
        hasil = {
            "nama_toko": p["nama_toko"], "nama_toko_sumber": p["nama_toko_sumber"],
            "items": p["items"],                       # [{nama, qty, harga}], harga = total baris
            "total": p["total"],                       # null kalau tidak ditemukan (bukan 0)
            "subtotal": p["subtotal"],                 # opsional, null kalau tidak tercetak
            "selisih_dari_item": (p["total"] - jumlah) if (p["total"] is not None and p["items"]) else None,
            "ringkasan": p["ringkasan"],
            "peringatan": p["peringatan"],
        }
    t_parse = time.time() - t0

    out = {
        "versi": {"deteksi": ds.VERSI, "pipeline": VERSI_PIPELINE},
        "is_struk": bool(valid),
        "yolo": {"skor": round(conf, 3), "ambang": ds.YOLO_AMBANG,
                 "terdeteksi": bool(yolo_deteksi), "kotak_xyxy": box},
        "ocr": {"sumber": sumber, "valid": bool(valid), "fitur": fitur},
        "hasil": hasil,
        "waktu_detik": {"yolo": round(t_yolo, 2), "ocr": round(t_ocr, 2),
                        "parser": round(t_parse, 3), "total": round(time.time() - t_awal, 2)},
    }
    if sertakan_teks:
        out["ocr"]["teks_baris"] = baris
    return out


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(0)
    muat_model()
    for path in sys.argv[1:]:
        try:
            h = proses(buka_gambar(path))
        except Exception as e:  # noqa: BLE001
            h = {"error": repr(e)}
        print(json.dumps({"berkas": path, **h}, ensure_ascii=False))
