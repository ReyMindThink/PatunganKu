import { useEffect, useRef, useState } from "react";
import { ApiError } from "@/api/client";
import { listPaymentMethods } from "@/api/paymentMethods";
import Field from "@/components/ui/Field";
import { Page, PageHeader } from "@/components/layout";
import "./GroupFormPage.css";

export default function GroupFormPage({
  mode,
  onBack,
  onSave,
  onNeedMethod,
}: {
  mode: "join" | "new";
  onBack: () => void;
  onSave: (value: string, idempotencyKey: string) => Promise<void>;
  onNeedMethod?: () => void;
}) {
  const isJoin = mode === "join";
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [needsMethod, setNeedsMethod] = useState(false);
  const intentKey = useRef(crypto.randomUUID()); // satu niat = satu kunci

  useEffect(() => {
    let cancelled = false;
    listPaymentMethods()
      .then((list) => {
        if (cancelled) return;
        // Bergabung butuh metode yang bisa menerima transfer; membuat grup cukup satu metode
        // aktif apa pun (termasuk tunai), supaya penalang tahu cara menerima uang.
        const ok = list.some((m) =>
          m.isActive && (isJoin ? m.kind === "BANK" || m.kind === "EWALLET" : true),
        );
        setNeedsMethod(!ok);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isJoin]);

  return (
    <Page>
      <PageHeader
        title={isJoin ? "Gabung ke grup" : "Buat grup baru"}
        subtitle={isJoin ? "Masukkan kode undangan grup" : "Mulai catatan patungan bersama"}
        backLabel="Kembali"
        onBack={onBack}
      />

      <section className="group-form-wrap">
        {needsMethod ? (
          <div className="group-form-card">
            <span className="form-kicker">Langkah wajib</span>
            <h1>Tambahkan metode pembayaran dulu</h1>
            <p>
              {isJoin
                ? "Sebelum bergabung, isi rekening bank atau e-wallet supaya anggota lain bisa mentransfer ke kamu."
                : "Sebelum membuat grup, pilih minimal satu metode pembayaran (bank, e-wallet, atau tunai) supaya anggota tahu cara membayar ke kamu."}
            </p>
            <button className="primary-button" type="button" onClick={onNeedMethod}>
              Tambah metode pembayaran
            </button>
          </div>
        ) : (
          <form
            className="group-form-card"
            onSubmit={async (event) => {
              event.preventDefault();
              if (saving) return;
              const data = new FormData(event.currentTarget);
              const value = String(data.get(isJoin ? "group-code" : "group-name") ?? "").trim();
              if (!value) {
                setError(isJoin ? "Isi kode grup dulu." : "Isi nama grup dulu.");
                return;
              }
              setSaving(true);
              setError("");
              try {
                await onSave(value, intentKey.current);
              } catch (err) {
                if (err instanceof ApiError && err.code === "transfer-method-required") {
                  setNeedsMethod(true);
                } else {
                  setError(
                    err instanceof ApiError
                      ? err.errors.map((e) => e.message).join(" ") || err.message
                      : err instanceof Error
                        ? err.message
                        : "Tidak bisa terhubung ke server.",
                  );
                }
              } finally {
                setSaving(false);
              }
            }}
          >
            <span className="form-kicker">{isJoin ? "Kode undangan" : "Grup baru"}</span>
            <h1>{isJoin ? "Gabung ke grup" : "Buat grup"}</h1>
            <Field
              icon="users"
              label={isJoin ? "Kode grup" : "Nama grup"}
              name={isJoin ? "group-code" : "group-name"}
              placeholder={isJoin ? "Misal: 783243" : "Misal: Trip Jawa Bali"}
            />
            {error && (
              <p className="auth__error" role="alert">
                {error}
              </p>
            )}
            <button className="primary-button" disabled={saving}>
              {saving ? "Memproses..." : isJoin ? "Gabung ke grup" : "Buat grup"}
            </button>
          </form>
        )}
      </section>
    </Page>
  );
}