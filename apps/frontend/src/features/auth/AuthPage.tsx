import { useState } from "react";
import type { FormEvent } from "react";
import { login, register } from "@/api/auth";
import { ApiError } from "@/api/client";
import type { AuthScreen } from "@/types";
import AuthField from "./components/AuthField";
import Receipt from "./components/Receipt";
import "./AuthPage.css";

const FORM_FIELDS = ["name", "email", "password"];

export default function AuthPage({ onComplete }: { onComplete: () => void }) {
  const [screen, setScreen] = useState<AuthScreen>("start");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [loading, setLoading] = useState(false);

  function changeScreen(next: AuthScreen) {
    setScreen(next);
    setFieldErrors({});
    setFormError("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;

    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");

    setFieldErrors({});
    setFormError("");
    setLoading(true);
    try {
      if (screen === "register") await register({ name, email, password });
      else await login({ email, password });
      onComplete();
    } catch (err) {
      if (err instanceof ApiError) {
        const byField: Record<string, string> = {};
        for (const e of err.errors) {
          if (FORM_FIELDS.includes(e.field)) byField[e.field] = e.message;
        }
        setFieldErrors(byField);
        const unmatched = err.errors.filter((e) => !FORM_FIELDS.includes(e.field));
        setFormError(
          unmatched.length ? unmatched.map((e) => e.message).join(" ") : err.errors.length ? "" : err.message,
        );
      } else {
        setFormError("Tidak bisa terhubung ke server. Pastikan backend berjalan.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className={`auth auth--${screen}`}>
      <div className="auth__receipt">
        <Receipt />
      </div>

      <div className="auth__content">
        <header className="auth__hero">
          <p className="auth__eyebrow">SNAP, SPLIT, SETTLE!</p>
          <h1>PatunganKu</h1>
          <p className="auth__description">
            Split bill anti drama, dari struk sampai lunas, dihitung otomatis dan transparan buat
            semua.
          </p>
        </header>

        {screen === "start" ? (
          <div className="auth__actions">
            <button className="auth__button auth__button--lg" onClick={() => changeScreen("register")}>
              Gabung Sekarang
            </button>
            <button className="auth__link" onClick={() => changeScreen("login")}>
              Aku Sudah Punya Akun
            </button>
          </div>
        ) : (
          <form className="auth__form" onSubmit={handleSubmit}>
            {screen === "register" && (
              <AuthField
                icon="user"
                label="Nama"
                name="name"
                placeholder="John Doe"
                error={fieldErrors.name}
              />
            )}
            <AuthField
              icon="email"
              label="Email"
              name="email"
              type="email"
              placeholder="JohnDoe@gmail.com"
              error={fieldErrors.email}
            />
            <AuthField
              icon="lock"
              label="Password"
              name="password"
              type="password"
              placeholder="********"
              error={fieldErrors.password}
            />
            {formError && (
              <p className="auth__error" role="alert">
                {formError}
              </p>
            )}
            <button className="auth__button" disabled={loading}>
              {loading ? "Memproses..." : screen === "register" ? "Gabung Sekarang" : "Masuk"}
            </button>
            <button
              className="auth__link auth__link--back"
              type="button"
              onClick={() => changeScreen("start")}
            >
              Kembali
            </button>
          </form>
        )}
      </div>
    </main>
  );
}