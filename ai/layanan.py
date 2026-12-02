"""Pembungkus HTTP untuk modul pembaca struk.

Backend PatunganKu memanggil POST /baca-struk dengan multipart berisi field "file",
lalu memetakan JSON balasannya (lihat apps/backend/src/lib/pembacaStrukLokal.js).
Modul deteksi, parser, dan pipeline tidak diubah sama sekali oleh berkas ini.

Menjalankan:
    pip install -r requirements.txt
    STRUK_MODEL=/path/absolut/struk_v4_best.pt uvicorn layanan:app --host 127.0.0.1 --port 8000 --workers 1

Satu pekerja saja: OCR memakai CPU penuh, jadi permintaan diantrekan, bukan diparalelkan.

Pengaman masukan ada di sini, bukan di skrip modul, supaya versi modul tetap beku:
byte yang bukan gambar, berkas terlalu besar, gambar terlalu kecil, dan rasio ekstrem
(catatan serah terima bagian 10: gambar 100x5000 piksel memakan sekitar 37 detik).

Teks OCR dan koordinat tidak pernah dicatat di log, dan foto tidak pernah disimpan.
"""

import io
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError

import deteksi_struk
import pipeline_struk

UKURAN_MAKS = 5 * 1024 * 1024
SISI_MIN = 64
SISI_MAKS = 10000
RASIO_MAKS = 15

deteksi_struk.MODEL_PATH = os.environ.get("STRUK_MODEL", "struk_v4_best.pt")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Pemuatan pertama lambat (sekitar 13 detik), jadi dilakukan sekali saat start,
    # bukan pada permintaan pertama.
    try:
        import pillow_heif

        pillow_heif.register_heif_opener()
    except ImportError:
        pass
    pipeline_struk.muat_model()
    yield


app = FastAPI(title="Pembaca struk PatunganKu", lifespan=lifespan)


def _buka(isi: bytes) -> Image.Image:
    if len(isi) == 0:
        raise HTTPException(status_code=400, detail="Berkas kosong.")
    if len(isi) > UKURAN_MAKS:
        raise HTTPException(status_code=413, detail="Ukuran berkas maksimal 5 MB.")
    try:
        gambar = ImageOps.exif_transpose(Image.open(io.BytesIO(isi))).convert("RGB")
    except (UnidentifiedImageError, ValueError, OSError):
        raise HTTPException(status_code=400, detail="Berkas bukan gambar yang dapat dibaca.") from None

    lebar, tinggi = gambar.size
    if min(lebar, tinggi) < SISI_MIN:
        raise HTTPException(status_code=400, detail="Gambar terlalu kecil untuk dibaca.")
    if max(lebar, tinggi) > SISI_MAKS or max(lebar, tinggi) / min(lebar, tinggi) > RASIO_MAKS:
        raise HTTPException(status_code=400, detail="Ukuran atau rasio gambar di luar batas yang diproses.")
    return gambar


@app.post("/baca-struk")
async def baca_struk(file: UploadFile):
    gambar = _buka(await file.read())
    return pipeline_struk.proses(gambar)


@app.get("/sehat")
async def sehat():
    return {"status": "ok", "model": os.path.basename(deteksi_struk.MODEL_PATH)}
