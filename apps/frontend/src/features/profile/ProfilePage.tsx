import { useEffect, useState } from "react";
import Avatar from "@/components/ui/Avatar";
import Icon from "@/components/ui/Icon";
import { Page, PageHeader } from "@/components/layout";
import "./ProfilePage.css";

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
  const [methods, setMethods] = useState([
    { provider: "Bank Central Asia", owner: name, account: "•••• •••• 2198" },
  ]);
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.slice(0, 1))
    .join("")
    .toUpperCase();

  useEffect(() => setNameDraft(name), [name]);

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
                  const trimmedName = nameDraft.trim();
                  if (!trimmedName) return;
                  onSaveName(trimmedName);
                  setIsEditingName(false);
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
                <button type="submit">Simpan</button>
              </form>
            ) : (
              <>
                <h1>{name}</h1>
                <p>aqidatul@gmail.com</p>
              </>
            )}
          </div>
          {!isEditingName && (
            <button className="secondary-btn-sm" onClick={() => setIsEditingName(true)}>
              Edit nama
            </button>
          )}
        </div>

        <h2>Metode pembayaran</h2>
        <article className="method-card">
          <span className="method-logo">BCA</span>
          <div>
            <strong>Bank Central Asia</strong>
            <p className="amount-mono">•••• •••• 2198 · {name}</p>
          </div>
          <span className="method-status">Aktif</span>
        </article>

        {methods.slice(1).map((method) => (
          <article
            className="method-card extra-method"
            key={`${method.provider}-${method.account}`}
          >
            <span className="method-logo">{method.provider.slice(0, 3).toUpperCase()}</span>
            <div>
              <strong>{method.provider}</strong>
              <p className="amount-mono">
                {method.account} · {method.owner}
              </p>
            </div>
            <span className="method-status">Aktif</span>
          </article>
        ))}

        {isAddingMethod ? (
          <form
            className="method-form"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const chosenProvider = provider === "custom" ? customProvider : provider;
              setMethods((current) => [
                ...current,
                {
                  provider: chosenProvider,
                  owner: String(data.get("owner")),
                  account: String(data.get("account")),
                },
              ]);
              setIsAddingMethod(false);
            }}
          >
            <label>
              Bank atau e-wallet
              <select value={provider} onChange={(event) => setProvider(event.target.value)}>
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
              <label>
                Nama bank atau e-wallet
                <input
                  required
                  value={customProvider}
                  onChange={(event) => setCustomProvider(event.target.value)}
                  placeholder="Misal: Bank Jago"
                />
              </label>
            )}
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
                placeholder="Masukkan nomor akun"
              />
            </label>
            <div>
              <button type="button" onClick={() => setIsAddingMethod(false)}>
                Batal
              </button>
              <button className="solid-action" type="submit">
                Simpan metode
              </button>
            </div>
          </form>
        ) : (
          <button className="outline-button" onClick={() => setIsAddingMethod(true)}>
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
    </Page>
  );
}
