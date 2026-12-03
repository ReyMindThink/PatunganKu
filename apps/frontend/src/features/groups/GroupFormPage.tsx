import { useRef, useState } from "react";
import { ApiError } from "@/api/client";
import Field from "@/components/ui/Field";
import { Page, PageHeader } from "@/components/layout";
import "./GroupFormPage.css";

export default function GroupFormPage({
  mode,
  onBack,
  onSave,
}: {
  mode: "join" | "new";
  onBack: () => void;
  onSave: (value: string, idempotencyKey: string) => Promise<void>;
}) {
  const isJoin = mode === "join";
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const intentKey = useRef(crypto.randomUUID()); // satu niat = satu kunci

  return (
    <Page>
      <PageHeader
        title={isJoin ? "Gabung ke grup" : "Buat grup baru"}
        subtitle={isJoin ? "Masukkan kode undangan grup" : "Mulai catatan patungan bersama"}
        backLabel="Kembali"
        onBack={onBack}
      />

      <section className="group-form-wrap">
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
              setError(
                err instanceof ApiError
                  ? err.errors.map((e) => e.message).join(" ") || err.message
                  : err instanceof Error
                    ? err.message
                    : "Tidak bisa terhubung ke server.",
              );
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
      </section>
    </Page>
  );
}