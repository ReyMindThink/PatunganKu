import { useEffect, useState } from "react";
import Icon from "@/components/ui/Icon";
import { Page, PageHeader } from "@/components/layout";
import { getDebts } from "@/api/groups";
import { listMemberMethods } from "@/api/payments";
import type { PaymentDraft } from "@/types";
import type { GroupDebts, PaymentMethod } from "@/types/api";
import "./PaymentPage.css";

function methodLabel(method: PaymentMethod) {
  if (method.kind === "CASH") return "Tunai";
  const tail = method.accountNo ? ` · ${method.accountNo.slice(-4)}` : "";
  return `${method.provider ?? (method.kind === "BANK" ? "Transfer bank" : "E-wallet")}${tail}`;
}

export default function PaymentPage({
  groupId,
  groupName,
  onBack,
  onUpload,
}: {
  groupId: number;
  groupName: string;
  onBack: () => void;
  onUpload: (draft: PaymentDraft) => Promise<void> | void;
}) {
  const [debts, setDebts] = useState<GroupDebts["myDebts"] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [recipientId, setRecipientId] = useState<number | null>(null);
  const [amount, setAmount] = useState("");
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [methodId, setMethodId] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    getDebts(groupId)
      .then((data) => {
        if (cancelled) return;
        setDebts(data.myDebts);
        const first = data.myDebts[0];
        if (first) {
          setRecipientId(first.party.id);
          setAmount(first.amount.toLocaleString("id-ID"));
        }
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [groupId]);

  useEffect(() => {
    if (recipientId === null) return;
    let cancelled = false;
    setMethods([]);
    setMethodId(null);
    listMemberMethods(groupId, recipientId)
      .then((rows) => {
        if (cancelled) return;
        setMethods(rows);
        setMethodId(rows[0]?.id ?? null);
      })
      .catch(() => {
        if (!cancelled) setError("Metode pembayaran penerima tidak dapat dimuat.");
      });
    return () => {
      cancelled = true;
    };
  }, [groupId, recipientId]);

  const debt = debts?.find((row) => row.party.id === recipientId) ?? null;
  const method = methods.find((row) => row.id === methodId) ?? null;
  const amountValue = Number(amount.replace(/\D/g, ""));
  const canSubmit = !!debt && !!method && amountValue > 0 && !busy;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!debt || !method) return;
    setError("");
    setBusy(true);
    try {
      await onUpload({
        receiverId: debt.party.id,
        recipientName: debt.party.name,
        amount: amountValue,
        methodType: method.kind,
        methodId: method.kind === "CASH" ? undefined : method.id,
        method: method.kind === "CASH" ? "Tunai" : (method.provider ?? "Transfer"),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Pelunasan gagal dikirim. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page>
      <PageHeader
        title="Lunasi utang"
        subtitle="Pilih anggota yang ingin dibayar"
        backLabel="Kembali"
        onBack={onBack}
      />

      {debts === null && !loadFailed && <section className="page-card payment-form">Memuat utang...</section>}
      {loadFailed && (
        <section className="page-card payment-form" role="alert">
          Utang tidak dapat dimuat. Coba buka ulang halaman ini.
        </section>
      )}
      {debts !== null && debts.length === 0 && (
        <section className="page-card payment-form">
          <strong>Tidak ada utang</strong>
          <span>Kamu tidak punya utang yang perlu dilunasi di {groupName}.</span>
        </section>
      )}

      {debts !== null && debts.length > 0 && (
        <form className="page-card payment-form" onSubmit={(event) => void submit(event)}>
          <label>
            Bayar kepada
            <select
              value={recipientId ?? ""}
              onChange={(event) => {
                const next = debts.find((row) => row.party.id === Number(event.target.value));
                setRecipientId(Number(event.target.value));
                if (next) setAmount(next.amount.toLocaleString("id-ID"));
                setCopied(false);
              }}
            >
              {debts.map((row) => (
                <option value={row.party.id} key={row.party.id}>
                  {row.party.name} · utang Rp{row.amount.toLocaleString("id-ID")}
                </option>
              ))}
            </select>
          </label>

          {debt && (
            <div className="payment-hero">
              <span>Sisa utang kepada {debt.party.name}</span>
              <strong className="amount-mono">Rp{debt.amount.toLocaleString("id-ID")}</strong>
              <small>di {groupName}</small>
            </div>
          )}

          <label>
            Nominal
            <input
              className="amount-mono"
              type="text"
              inputMode="numeric"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
            <span className="input-prefix">Rp</span>
          </label>

          <label>
            Metode pembayaran
            <select
              value={methodId ?? ""}
              onChange={(event) => {
                setMethodId(Number(event.target.value));
                setCopied(false);
              }}
              disabled={methods.length === 0}
            >
              {methods.length === 0 && <option value="">Penerima belum punya metode aktif</option>}
              {methods.map((row) => (
                <option value={row.id} key={row.id}>
                  {methodLabel(row)}
                </option>
              ))}
            </select>
          </label>

          {method && method.kind !== "CASH" && (
            <div className="bank-card">
              <span>Tujuan transfer</span>
              <strong>{method.accountName ?? debt?.party.name}</strong>
              <button
                type="button"
                onClick={() => {
                  if (method.accountNo) navigator.clipboard?.writeText(method.accountNo);
                  setCopied(true);
                }}
              >
                <span className="amount-mono">{method.accountNo ?? "-"}</span>
                <small>
                  <Icon name={copied ? "check" : "copy"} size={12} />
                  <span>{copied ? "Tersalin" : "Salin"}</span>
                </small>
              </button>
              <span>{method.provider}</span>
            </div>
          )}

          {error && (
            <div className="upload-error" role="alert">
              <strong>Pelunasan belum terkirim</strong>
              <span>{error}</span>
            </div>
          )}

          <button className="primary-button" disabled={!canSubmit}>
            {method?.kind === "CASH" ? "Kirim pelunasan tunai" : "Lanjut unggah bukti"}
          </button>
        </form>
      )}
    </Page>
  );
}
