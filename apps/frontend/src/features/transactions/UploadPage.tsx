import { useRef, useState } from "react";
import Icon from "@/components/ui/Icon";
import { Page, PageHeader } from "@/components/layout";
import "./UploadPage.css";

export type ReceiptVerifyResult = { failed: boolean; message?: string };

export default function UploadPage({
  kind,
  onBack,
  onContinue,
  onVerifyReceipt,
}: {
  kind: "receipt" | "payment";
  onBack: () => void;
  onContinue: (verificationFailed?: boolean, file?: File) => void | Promise<void>;
  // Hanya untuk kind "receipt": mengunggah dan memverifikasi struk lewat backend.
  onVerifyReceipt?: (file: File) => Promise<ReceiptVerifyResult>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [verificationFailed, setVerificationFailed] = useState(false);
  const [failureMessage, setFailureMessage] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  function selectFile(nextFile?: File) {
    setFile(nextFile || null);
    setError("");
    setVerificationFailed(false);
    setFailureMessage("");
  }

  function openFilePicker() {
    if (!inputRef.current) return;
    inputRef.current.value = "";
    inputRef.current.click();
  }

  async function submitFile() {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Format file tidak didukung, gunakan JPEG, PNG, atau WebP");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Ukuran gambar melebihi batas 5 MB");
      return;
    }

    setIsVerifying(true);
    setError("");
    try {
      if (kind === "receipt" && onVerifyReceipt) {
        const result = await onVerifyReceipt(file);
        if (result.failed) {
          setFailureMessage(result.message ?? "");
          setVerificationFailed(true);
          return;
        }
      }
      await onContinue(false, file);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Foto tidak dapat diproses. Coba lagi.");
    } finally {
      setIsVerifying(false);
    }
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
                  ? kind === "receipt"
                    ? "Sedang diperiksa dengan AI…"
                    : "Mengirim bukti…"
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
              {failureMessage || "Struk tidak dapat dikenali dengan yakin."} Pastikan foto jelas
              dan seluruh bagian struk terlihat. Anda bisa mencoba foto lain atau tetap melanjutkan
              tanpa verifikasi.
            </span>
            <div className="upload-error-actions">
              <button type="button" className="plain-button" onClick={openFilePicker}>
                Pilih foto lain
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => {
                  setIsVerifying(true);
                  Promise.resolve(onContinue(true, file ?? undefined))
                    .catch((e) =>
                      setError(e instanceof Error ? e.message : "Foto tidak dapat diproses. Coba lagi."),
                    )
                    .finally(() => setIsVerifying(false));
                }}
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
          onClick={() => void submitFile()}
        >
          {isVerifying
            ? kind === "receipt"
              ? "Memeriksa struk..."
              : "Mengirim..."
            : kind === "receipt"
              ? "Periksa struk dengan AI"
              : "Kirim bukti bayar"}
        </button>
      </section>
    </Page>
  );
}
