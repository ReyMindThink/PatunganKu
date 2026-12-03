# Modul AI: Pembaca Struk

Modul ini menerima satu foto, memutuskan apakah foto itu struk, lalu mengambil nama toko, daftar item, dan total dalam bentuk JSON. Backend memakainya sebagai isian awal di layar edit, jadi pengguna tetap bisa mengoreksi sebelum membagi tagihan.

Dikerjakan oleh Bintang Khalifa Hadianto (AI Engineer, Kelompok 12).

## Cara kerja

```
foto -> YOLOv8s (cari dan potong struk) -> RapidOCR (baca teks)
     -> validator (struk atau bukan) -> parser (item, total, nama toko) -> JSON
```

- YOLOv8s (`struk_v4_best.pt`) satu kelas, `struk`. Dilatih dari `yolov8s.pt` dengan 1043 gambar (Roboflow versi 4).
- Kalau skor YOLO 0,3 ke atas, OCR membaca potongan struk. Kalau lebih rendah, OCR membaca foto utuh. Ambang ini hanya memilih bagian yang dibaca OCR dan tidak menolak foto.
- RapidOCR (ONNX) memakai model yang sudah jadi, tidak dilatih ulang.
- Validator (`deteksi_struk.py`, versi `2026-12-01-r2`) berupa aturan: harga berformat Indonesia, kata "total", dan penanda slip EDC, bukti transfer, serta invoice. Keputusan `is_struk` selalu berasal dari sini.
- Parser (`parser_struk_v2.py`) berupa aturan yang bekerja pada koordinat kotak OCR.

## Isi folder

- `pipeline_struk.py`: titik masuk, satu panggilan `proses(img)` menghasilkan JSON.
- `deteksi_struk.py`: validator, pembuka gambar, dan pemuat model.
- `parser_struk_v2.py`: parser item, total, subtotal, dan nama toko.
- `struk_v4_best.pt`: bobot YOLOv8s (22,5 MB).
- `layanan.py`: pembungkus HTTP (FastAPI) yang dipanggil backend.
- `Dockerfile`, `requirements.txt`: untuk menjalankan layanan di Docker atau lokal.

## Menjalankan

Python 3.10 atau lebih baru, CPU saja.

```bash
cd ai
python3 -m venv env && source env/bin/activate
pip install -r requirements.txt
STRUK_MODEL=$PWD/struk_v4_best.pt uvicorn layanan:app --host 127.0.0.1 --port 8000 --workers 1
```

Setelah menyala:

- `GET /sehat` memeriksa layanan dan nama model.
- `POST /baca-struk` menerima multipart dengan field `file` dan membalas JSON di bawah.

`--workers 1` disengaja. OCR memakai CPU penuh, jadi permintaan antre, tidak berjalan paralel. Muat model pertama kali memakan sekitar 13 detik.

Tanpa layanan HTTP, modul bisa dipakai langsung:

```python
import pipeline_struk

pipeline_struk.muat_model()                         # sekali saat start
img = pipeline_struk.buka_gambar("/path/foto.jpg")  # PIL RGB, EXIF diputar
hasil = pipeline_struk.proses(img)                  # dict siap dijadikan JSON
```

```bash
STRUK_MODEL=/path/absolut/struk_v4_best.pt python pipeline_struk.py foto1.jpg foto2.png
python deteksi_struk.py --selftest    # harus mencetak "selftest: LULUS"
```

## Keluaran

Contoh bentuk saja, bukan hasil dari foto nyata.

```json
{
  "versi": {"deteksi": "2026-12-01-r2", "pipeline": "2026-12-02-p1"},
  "is_struk": true,
  "yolo": {"skor": 0.91, "ambang": 0.3, "terdeteksi": true, "kotak_xyxy": [12.0, 30.5, 410.2, 980.0]},
  "ocr": {"sumber": "potongan_yolo", "valid": true, "fitur": {"n_baris_harga": 6, "ada_total": true}},
  "hasil": {
    "nama_toko": "Contoh Toko",
    "items": [{"nama": "Contoh Item", "qty": 2, "harga": 40000}],
    "total": 44000,
    "subtotal": 40000,
    "selisih_dari_item": 4000,
    "peringatan": []
  },
  "waktu_detik": {"yolo": 0.4, "ocr": 1.7, "parser": 0.01, "total": 2.1}
}
```

Hal yang perlu diperhatikan pemanggil:

- Kalau `is_struk` bernilai `false`, `hasil` berisi `null`. Arahkan pengguna ke isian manual.
- `hasil.total` bernilai `null` kalau total tidak ditemukan. Jangan tampilkan 0, minta pengguna mengisinya.
- `harga` tiap item adalah total baris (harga satuan dikali jumlah).
- Nama toko dan nama item hanya tebakan dan bisa salah, jadi layar edit harus memungkinkan koreksi.
- Teks OCR hanya keluar kalau `proses(img, sertakan_teks=True)`. Bawaannya mati karena teks struk bisa memuat data pribadi.

## Hasil pengujian

Semua angka berasal dari sampel kecil dan bukan akurasi final.

- YOLO pada 24 foto struk HP (ambang 0,3): recall 87,5% (21/24), presisi 95,5%. Set ini dipakai untuk memilih model, jadi angkanya cenderung optimis.
- YOLO pada uji bersih: 15 dari 15 struk nyata terdeteksi. Satu foto yang ternyata ada di data latih sudah dikeluarkan dari hitungan.
- Validator pada uji bersih 20 foto: 17 benar.
- Parser pada uji bersih 6 struk termal: total benar 5/6, alur penuh benar 4/6.
- Foto dengan banyak kertas: YOLO tidak memberi kotak (0/7, 0/7, 0/6), dan keputusan jatuh ke OCR dan validator.

Waktu proses diukur di VM Azure B2ls_v2 (2 vCPU, 4 GiB, Ubuntu 24.04) dengan 26 foto, 3 kali ulang: rata-rata 2,30 detik per foto, terlama 5,84 detik, pemanasan 3,93 detik, memori puncak sekitar 1,4 GB. Tiga permintaan bersamaan rata-rata 6,0 detik, tidak lebih cepat daripada antrean. Pengukuran dilakukan saat VM tidak menjalankan layanan lain.

## Batasan

- Struk harus menjadi objek utama di foto. Di foto meja penuh kertas, YOLO tidak mendeteksi.
- Struk digital asli (e-receipt, PDF) belum masuk set uji bersih.
- Validator menolak struk yang harganya tanpa pemisah ribuan dan yang tulisan "Total"-nya tertutup. Dua dokumen berbahasa Inggris dari Amerika pernah salah diterima.
- Nama item sering kotor, misalnya jumlah menempel atau salah baca OCR.

## Memastikan berkas sama dengan yang diuji

Jalankan `shasum -a 256 <berkas>` lalu cocokkan dengan tabel ini.

| Berkas | sha256 |
|---|---|
| `struk_v4_best.pt` | `e9c775bf0a199105a43202b0a051da8970d892b0ec0af29c03de41d6d237f4c8` |
| `deteksi_struk.py` | `0b34779db3cbcf956838e0459e1b030dd161d2e044bc5f12b368fcd9cd6205a8` |
| `parser_struk_v2.py` | `84ff8a3e4071ef071efc32503427fb9da96ef9b544c3e8c8bf48f3abf6475c74` |
| `pipeline_struk.py` | `bb24c3dcdb353b460acec98a28938d6c0fdca247f52b534c343aaecaefa615a8` |
