import { useEffect, useRef, useState } from "react";
import Icon from "@/components/ui/Icon";
import { Page, PageHeader } from "@/components/layout";
import "./UploadPage.css";

const receiptFailureNames = /(selfie|random|bukan|invalid|dokumen|screenshot)/i;

export default function UploadPage({
  kind,
  onBack,
  onContinue,
}: {
  kind: "receipt" | "payment";
  onBack: () => void;
  onContinue: (verificationFailed?: boolean, file?: File) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [verificationFailed, setVerificationFailed] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const verificationTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (verificationTimer.current !== null) {
        window.clearTimeout(verificationTimer.current);
      }
    },
    [],
  );

  function selectFile(nextFile?: File) {
    setFile(nextFile || null);
    setError("");
    setVerificationFailed(false);
  }

  function openFilePicker() {
    if (!inputRef.current) return;
    inputRef.current.value = "";
    inputRef.current.click();
  }

  function submitFile() {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Format file tidak didukung, gunakan JPEG, PNG, atau WebP");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Ukuran gambar melebihi batas 5 MB");
      return;
    }

    if (kind === "receipt") {
      setIsVerifying(true);
      verificationTimer.current = window.setTimeout(() => {
        setIsVerifying(false);
        if (receiptFailureNames.test(file.name)) {
          setVerificationFailed(true);
          return;
        }
        onContinue(false, file);
      }, 650);
      return;
    }

    onContinue(false, file);
  }

  return (
    <Page>
      <PageHeader
        title={kind === "receipt" ? "Unggah foto struk" : "Unggah bukti bayar"}
        subtitle={kind === "receipt" ? "Langkah 2 dari 3" : "Langkah 1 dari 2"}
        backLabel="Kembali"
        onBack={onBack}
      />

      <section className="page-card upload-content">
        <div className="step-label">
          {kind === "receipt" ? "Langkah 2 dari 3" : "Langkah 1 dari 2"}
        </div>
        <h1>{kind === "receipt" ? "Masukkan foto struk" : "Unggah bukti bayar"}</h1>
        <p>
          {kind === "receipt"
            ? "Foto akan dibaca untuk membantu mengisi detail transaksi"
            : "Pastikan nominal dan tujuan transfer terlihat jelas"}
        </p>

        <button
          className={`drop-zone ${file ? "has-file" : ""} ${error || verificationFailed ? "has-error" : ""}`}
          type="button"
          disabled={isVerifying}
          onClick={openFilePicker}
        >
          {file ? (
            <>
              <span className="file-check">
                <Icon name={error || verificationFailed ? "alert-circle" : "check"} size={20} />
              </span>
              <strong>{file.name}</strong>
              <small>
                {isVerifying
                  ? "Sedang diperiksa dengan AI…"
                  : "Gambar siap diperiksa · ketuk untuk mengganti"}
              </small>
            </>
          ) : (
            <>
              <span className="drop-zone-icon">
                <Icon name="upload-cloud" size={24} />
              </span>
              <strong>Pilih file atau tarik ke sini</strong>
              <small>JPEG, PNG, atau WebP · maksimal 5 MB</small>
              <span className="browse-button">Pilih file</span>
            </>
          )}
        </button>

        <input
          ref={inputRef}
          className="hidden-input"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={isVerifying}
          onChange={(event) => selectFile(event.target.files?.[0])}
        />

        {error && (
          <div className="upload-error" role="alert">
            <strong>Foto tidak dapat diproses</strong>
            <span>{error}</span>
          </div>
        )}

        {verificationFailed && (
          <div className="upload-error" role="alert">
            <strong>Verifikasi AI belum berhasil</strong>
            <span>
              Struk tidak dapat dikenali dengan yakin. Pastikan foto jelas dan seluruh bagian
              struk terlihat. Anda bisa mencoba foto lain atau tetap melanjutkan tanpa verifikasi.
            </span>
            <div className="upload-error-actions">
              <button type="button" className="plain-button" onClick={openFilePicker}>
                Pilih foto lain
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => onContinue(true, file ?? undefined)}
              >
                Lanjutkan tanpa verifikasi
              </button>
            </div>
          </div>
        )}

        <div className="privacy-note">
          <strong>Privasi foto</strong>
          <span>
            Foto struk diproses untuk membaca total dan detail belanja. Hindari mengunggah data
            sensitif.
          </span>
        </div>

        <button
          className="primary-button upload-submit"
          disabled={!file || isVerifying || verificationFailed}
          onClick={submitFile}
        >
          {isVerifying
            ? "Memeriksa struk..."
            : kind === "receipt"
              ? "Periksa struk dengan AI"
              : "Kirim bukti bayar"}
        </button>
      </section>
    </Page>
  );
}
