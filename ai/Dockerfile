# Layanan pembaca struk (FastAPI + YOLO + OCR). Hanya terjangkau dari backend lewat jaringan
# Docker (port 8000 tidak dibuka ke luar). Satu pekerja: OCR memakai CPU penuh.
FROM python:3.12-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# torch versi CPU dipasang lebih dulu supaya tidak menarik paket CUDA yang besar.
RUN pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

ENV STRUK_MODEL=/app/struk_v4_best.pt
EXPOSE 8000
RUN useradd --system --no-create-home app && chown -R app /app
USER app

HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
  CMD ["python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/sehat', timeout=8).status == 200 else 1)"]

CMD ["uvicorn", "layanan:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
