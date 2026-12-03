import { useEffect, useRef, useState } from "react";
import { createPaymentMethod, listPaymentMethods } from "@/api/paymentMethods";
import { ApiError, api } from "@/api/client";
import Avatar from "@/components/ui/Avatar";
import Icon from "@/components/ui/Icon";
import { Page, PageHeader } from "@/components/layout";
import type { ApiUser, PaymentMethod, PaymentMethodKind } from "@/types/api";
import "./ProfilePage.css";

const EWALLETS = ["GoPay", "OVO", "DANA"];

function maskAccount(accountNo: string | null) {
  return accountNo ? `•••• ${accountNo.slice(-4)}` : "Tunai";
}

export default function ProfilePage({
  name,
  onSaveName,
  onBack,
  onLogout,
}: {
  name: string;
  onSaveName: (name: string) => void;
  onBack: () => void;
  onLogout: () => void;
}) {
  const [nameDraft, setNameDraft] = useState(name);
  const [isEditingName, setIsEditingName] = useState(false);
  const [isAddingMethod, setIsAddingMethod] = useState(false);
  const [provider, setProvider] = useState("BCA");
  const [customProvider, setCustomProvider] = useState("");
  const [customKind, setCustomKind] = useState<Exclude<PaymentMethodKind, "CASH">>("BANK");
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [email, setEmail] = useState("");
  const [loadError, setLoadError] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [nameSaving, setNameSaving] = useState(false);
  const [nameError, setNameError] = useState("");
  const [removeTarget, setRemoveTarget] = useState<PaymentMethod | null>(null);
  const [removeError, setRemoveError] = useState("");
  const [removing, setRemoving] = useState(false);
  const intentKey = useRef(crypto.randomUUID());
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.slice(0, 1))
    .join("")
    .toUpperCase();

  useEffect(() => setNameDraft(name), [name]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.get<ApiUser>("/me"), listPaymentMethods()])
      .then(([me, list]) => {
        if (cancelled) return;
        setEmail(me.email);
        setMethods(list);
      })
      .catch(() => {
        if (!cancelled) setLoadError("Gagal memuat data akun. Pastikan backend berjalan.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const activeMethods = methods.filter((method) => method.isActive);
  const hasCash = activeMethods.some((method) => method.kind === "CASH");

  async function saveName() {
    const trimmedName = nameDraft.trim();
    if (!trimmedName || nameSaving) return;
    if (trimmedName === name) {
      setIsEditingName(false);
      return;
    }
    setNameSaving(true);
    setNameError("");
    try {
      await api.patch<unknown>("/me", { name: trimmedName });
      onSaveName(trimmedName);
      setIsEditingName(false);
    } catch (err) {
      setNameError(
        err instanceof ApiError
          ? err.errors.map((e) => e.message).join(" ") || err.message
          : "Tidak bisa terhubung ke server.",
      );
    } finally {
      setNameSaving(false);
    }
  }

  async function confirmRemove() {
    if (!removeTarget || removing) return;
    setRemoving(true);
    setRemoveError("");
    try {
      await api.del("/me/payment-methods/" + removeTarget.id);
      setMethods(await listPaymentMethods());
      setRemoveTarget(null);
    } catch (err) {
      setRemoveError(err instanceof ApiError ? err.message : "Tidak bisa terhubung ke server.");
    } finally {
      setRemoving(false);
    }
  }

  function openMethodForm() {
    intentKey.current = crypto.randomUUID(); // satu niat = satu kunci
    setFormError("");
    setIsAddingMethod(true);
  }

  return (
    <Page>
      <PageHeader
        title="Profil & pembayaran"
        subtitle="Kelola akun dan rekening tujuan"
        backLabel="Kembali"
        onBack={onBack}
      />

      <section className="page-card profile-content">
        <div className="profile-card">
          <Avatar size="lg" tone="profile">
            {initials}
          </Avatar>
          <div className="profile-info">
            {isEditingName ? (
              <form
                className="edit-profile-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void saveName();
                }}
              >
                <label>
                  Nama
                  <input
                    value={nameDraft}
                    maxLength={100}
                    onChange={(event) => setNameDraft(event.target.value)}
                  />
                </label>
                {nameError && (
                  <p className="auth__error" role="alert">
                    {nameError}
                  </p>
                )}
                <button type="submit" disabled={nameSaving}>
                  {nameSaving ? "Menyimpan..." : "Simpan"}
                </button>
              </form>
            ) : (
              <>
                <h1>{name}</h1>
                <p>{email}</p>
              </>
            )}
          </div>
          {!isEditingName && (
            <button className="secondary-btn-sm" onClick={() => {
                setNameError("");
                setNameDraft(name);
                setIsEditingName(true);
              }}>
              Edit nama
            </button>
          )}
        </div>

        <h2>Metode pembayaran</h2>
        {loadError && (
          <p className="auth__error" role="alert">
            {loadError}
          </p>
        )}
        {!loadError && activeMethods.length === 0 && (
          <p>Belum ada metode pembayaran. Tambahkan satu supaya bisa bergabung ke grup.</p>
        )}

        {activeMethods.map((method, index) => (
          <article className={`method-card${index > 0 ? " extra-method" : ""}`} key={method.id}>
            <span className="method-logo">
              {(method.provider ?? method.kind).slice(0, 3).toUpperCase()}
            </span>
            <div>
              <strong>{method.provider ?? "Tunai"}</strong>
              <p className="amount-mono">
                {maskAccount(method.accountNo)}
                {method.accountName ? ` · ${method.accountName}` : ""}
              </p>
              <button
                type="button"
                className="method-remove"
                onClick={() => {
                  setRemoveError("");
                  setRemoveTarget(method);
                }}
              >
                Nonaktifkan
              </button>
            </div>
            <span className="method-status">Aktif</span>
          </article>
        ))}

        {isAddingMethod ? (
          <form
            className="method-form"
            onSubmit={async (event) => {
              event.preventDefault();
              if (saving) return;
              const data = new FormData(event.currentTarget);
              const chosenProvider = (provider === "custom" ? customProvider : provider).trim();
              const kind: Exclude<PaymentMethodKind, "CASH"> =
                provider === "custom" ? customKind : EWALLETS.includes(provider) ? "EWALLET" : "BANK";
              setSaving(true);
              setFormError("");
              try {
                const created = await createPaymentMethod(
                  provider === "CASH"
                    ? { kind: "CASH" }
                    : {
                        kind,
                        provider: chosenProvider,
                        accountName: String(data.get("owner")).trim(),
                        accountNo: String(data.get("account")).replace(/\s+/g, ""),
                      },
                  intentKey.current,
                );
                setMethods((current) => [...current, created]);
                setIsAddingMethod(false);
              } catch (err) {
                setFormError(
                  err instanceof ApiError
                    ? err.errors.map((e) => e.message).join(" ") || err.message
                    : "Tidak bisa terhubung ke server.",
                );
              } finally {
                setSaving(false);
              }
            }}
          >
            <label>
              Bank, e-wallet, atau tunai
              <select value={provider} onChange={(event) => setProvider(event.target.value)}>
                {!hasCash && <option value="CASH">Tunai (tanpa nomor rekening)</option>}
                <option value="BCA">BCA</option>
                <option value="Mandiri">Mandiri</option>
                <option value="BRI">BRI</option>
                <option value="GoPay">GoPay</option>
                <option value="OVO">OVO</option>
                <option value="DANA">DANA</option>
                <option value="custom">Lainnya</option>
              </select>
            </label>
            {provider === "custom" && (
              <>
                <label>
                  Jenis
                  <select
                    value={customKind}
                    onChange={(event) => setCustomKind(event.target.value as Exclude<PaymentMethodKind, "CASH">)}
                  >
                    <option value="BANK">Bank</option>
                    <option value="EWALLET">E-wallet</option>
                  </select>
                </label>
                <label>
                  Nama bank atau e-wallet
                  <input
                    required
                    value={customProvider}
                    onChange={(event) => setCustomProvider(event.target.value)}
                    placeholder="Misal: Bank Jago"
                  />
                </label>
              </>
            )}
            {provider === "CASH" ? (
              <p className="method-cash-note">
                Pembayaran tunai tidak perlu nomor rekening. Anggota lain tinggal membayar langsung ke kamu.
              </p>
            ) : (
              <>
                <label>
                  Atas nama penerima
                  <input name="owner" required defaultValue={name} />
                </label>
                <label>
                  Nomor rekening atau nomor HP
                  <input
                    name="account"
                    required
                    inputMode="numeric"
                    pattern="[0-9 ]+"
                    title="Hanya angka"
                    placeholder="Masukkan nomor akun"
                  />
                </label>
              </>
            )}
            {formError && (
              <p className="auth__error" role="alert">
                {formError}
              </p>
            )}
            <div>
              <button type="button" onClick={() => setIsAddingMethod(false)}>
                Batal
              </button>
              <button className="solid-action" type="submit" disabled={saving}>
                {saving ? "Menyimpan..." : "Simpan metode"}
              </button>
            </div>
          </form>
        ) : (
          <button className="outline-button" onClick={openMethodForm}>
            <Icon name="plus" size={14} />
            <span>Tambah metode pembayaran</span>
          </button>
        )}

        <h2>Akun</h2>
        <button className="setting-row logout-row" onClick={onLogout}>
          <span>
            Keluar dari perangkat ini
            <small>Perlu masuk kembali untuk mengakses grup</small>
          </span>
          <Icon name="chevron-right" size={18} />
        </button>
      </section>
    {removeTarget && (
        <div
          className="confirm-overlay"
          role="presentation"
          onClick={() => {
            if (!removing) setRemoveTarget(null);
          }}
        >
          <div
            className="confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="remove-method-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="remove-method-title">Nonaktifkan {removeTarget.provider ?? "Tunai"}?</h2>
            <p>Metode ini tidak bisa dipakai lagi untuk menerima pelunasan.</p>
            {removeError && (
              <p className="confirm-error" role="alert">
                {removeError}
              </p>
            )}
            <div className="confirm-actions">
              <button
                type="button"
                className="confirm-cancel"
                disabled={removing}
                onClick={() => setRemoveTarget(null)}
              >
                Batal
              </button>
              <button
                type="button"
                className="confirm-ok confirm-ok--danger"
                disabled={removing}
                onClick={() => void confirmRemove()}
              >
                {removing ? "Memproses..." : "Nonaktifkan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </Page>
  );
}