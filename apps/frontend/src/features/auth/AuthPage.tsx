import { useState } from "react";
import type { AuthScreen } from "@/types";
import AuthField from "./components/AuthField";
import Receipt from "./components/Receipt";
import "./AuthPage.css";

export default function AuthPage({ onComplete }: { onComplete: () => void }) {
  const [screen, setScreen] = useState<AuthScreen>("start");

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
            <button className="auth__button auth__button--lg" onClick={() => setScreen("register")}>
              Gabung Sekarang
            </button>
            <button className="auth__link" onClick={() => setScreen("login")}>
              Aku Sudah Punya Akun
            </button>
          </div>
        ) : (
          <form
            className="auth__form"
            onSubmit={(event) => {
              event.preventDefault();
              onComplete();
            }}
          >
            {screen === "register" && (
              <AuthField icon="user" label="Nama" name="name" placeholder="John Doe" />
            )}
            <AuthField
              icon="email"
              label="Email"
              name="email"
              type="email"
              placeholder="JohnDoe@gmail.com"
            />
            <AuthField
              icon="lock"
              label="Password"
              name="password"
              type="password"
              placeholder="********"
            />
            <button className="auth__button">{screen === "register" ? "Gabung Sekarang" : "Masuk"}</button>
            <button className="auth__link auth__link--back" type="button" onClick={() => setScreen("start")}>
              Kembali
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
