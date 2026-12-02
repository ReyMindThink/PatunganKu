import { useState } from "react";
import Icon from "@/components/ui/Icon";
import { Page, PageHeader } from "@/components/layout";
import { paymentRecipients } from "@/data/mockData";
import type { PaymentDraft } from "@/types";
import "./PaymentPage.css";

export default function PaymentPage({
  groupName,
  onBack,
  onUpload,
}: {
  groupName: string;
  onBack: () => void;
  onUpload: (draft: PaymentDraft) => void;
}) {
  const [recipientId, setRecipientId] = useState(paymentRecipients[0].id);
  const [amount, setAmount] = useState(paymentRecipients[0].debt.toLocaleString("id-ID"));
  const [paymentMethod, setPaymentMethod] = useState("bank");
  const [copied, setCopied] = useState(false);
  const recipient =
    paymentRecipients.find((person) => person.id === recipientId) || paymentRecipients[0];

  return (
    <Page>
      <PageHeader
        title="Lunasi utang"
        subtitle="Pilih anggota yang ingin dibayar"
        backLabel="Kembali"
        onBack={onBack}
      />

      <form
        className="page-card payment-form"
        onSubmit={(e) => {
          e.preventDefault();
          onUpload({
            recipientName: recipient.name,
            amount: Number(amount.replace(/\D/g, "")),
            method: paymentMethod === "cash" ? "Tunai" : recipient.provider,
          });
        }}
      >
        <label>
          Bayar kepada
          <select
            value={recipientId}
            onChange={(event) => {
              const nextRecipient = paymentRecipients.find(
                (person) => person.id === event.target.value,
              );
              setRecipientId(event.target.value);
              if (nextRecipient) setAmount(nextRecipient.debt.toLocaleString("id-ID"));
              setCopied(false);
            }}
          >
            {paymentRecipients.map((person) => (
              <option value={person.id} key={person.id}>
                {person.name} · utang Rp{person.debt.toLocaleString("id-ID")}
              </option>
            ))}
          </select>
        </label>

        <div className="payment-hero">
          <span>Sisa utang kepada {recipient.name}</span>
          <strong className="amount-mono">Rp{recipient.debt.toLocaleString("id-ID")}</strong>
          <small>di {groupName}</small>
        </div>

        <label>
          Nominal
          <input
            className="amount-mono"
            type="text"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
          <span className="input-prefix">Rp</span>
        </label>

        <label>
          Metode pembayaran
          <select
            value={paymentMethod}
            onChange={(event) => setPaymentMethod(event.target.value)}
          >
            <option value="bank">
              {recipient.provider} · {recipient.account.slice(-4)}
            </option>
            <option value="cash">Tunai</option>
          </select>
        </label>

        <div className="bank-card">
          <span>Tujuan transfer</span>
          <strong>{recipient.name}</strong>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(recipient.account);
              setCopied(true);
            }}
          >
            <span className="amount-mono">{recipient.account}</span>
            <small>
              <Icon name={copied ? "check" : "copy"} size={12} />
              <span>{copied ? "Tersalin" : "Salin"}</span>
            </small>
          </button>
          <span>
            {recipient.provider}
            {recipient.phone ? ` · ${recipient.phone}` : ""}
          </span>
        </div>

        <button className="primary-button">Lanjut unggah bukti</button>
      </form>
    </Page>
  );
}
