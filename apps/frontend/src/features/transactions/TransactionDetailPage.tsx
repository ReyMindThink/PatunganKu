import { useEffect, useState } from "react";
import { Page, PageHeader } from "@/components/layout";
import type { Transaction } from "@/types";
import "./TransactionDetailPage.css";

export default function TransactionDetailPage({
  transaction,
  canManage,
  onBack,
  onPay,
  onSubmitComplaint,
  onUpdateTransaction,
}: {
  transaction: Transaction;
  canManage: boolean;
  onBack: () => void;
  onPay: () => void;
  onSubmitComplaint: (description: string) => void;
  onUpdateTransaction: (transaction: Transaction) => void;
}) {
  const [isPhotoOpen, setIsPhotoOpen] = useState(false);
  const [isComplaintOpen, setIsComplaintOpen] = useState(false);
  const [complaintDescription, setComplaintDescription] = useState("");
  const [complaintSubmitted, setComplaintSubmitted] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(transaction);
  const canEdit = canManage && transaction.status !== "Menunggu";
  const itemTotal = draft.items.reduce((total, item) => total + item.price, 0);
  const splitTotal = draft.splits.reduce((total, split) => total + split.amount, 0);
  const amountsAreValid = itemTotal === draft.amount && splitTotal === draft.amount;

  useEffect(() => {
    setDraft(transaction);
    setIsEditing(false);
    setIsComplaintOpen(false);
    setComplaintSubmitted(false);
  }, [transaction]);

  function submitComplaint(event: React.FormEvent) {
    event.preventDefault();
    const description = complaintDescription.trim();
    if (!description) return;
    onSubmitComplaint(description);
    setComplaintSubmitted(true);
    setComplaintDescription("");
    setIsComplaintOpen(false);
  }

  function saveTransaction(event: React.FormEvent) {
    event.preventDefault();
    if (!draft.name.trim()) return;
    onUpdateTransaction({
      ...draft,
      name: draft.name.trim(),
      amount: Math.max(0, draft.amount),
      items: draft.items.map((item) => ({
        ...item,
        name: item.name.trim(),
        price: Math.max(0, item.price),
      })),
      splits: draft.splits.map((split) => ({
        ...split,
        amount: Math.max(0, split.amount),
      })),
    });
    setIsEditing(false);
  }

  return (
    <Page>
      <PageHeader
        title="Detail transaksi"
        subtitle="12 Desember 2026 · 10.24"
        backLabel="Kembali ke transaksi"
        onBack={onBack}
      />

      <section className="page-card transaction-detail-content">
        <div className="transaction-title">
          <div>
            <span className="detail-status">{transaction.status}</span>
            <h1>{transaction.name}</h1>
            <p>{transaction.detail}</p>
          </div>
          <strong className="amount-mono">Rp{transaction.amount.toLocaleString("id-ID")}</strong>
        </div>

        {canEdit && !isEditing && (
          <button
            className="edit-transaction-button"
            type="button"
            onClick={() => setIsEditing(true)}
          >
            Edit detail transaksi
          </button>
        )}

        {canManage && transaction.status === "Menunggu" && (
          <div className="edit-transaction-note" role="status">
            Detail transaksi bisa diedit setelah disetujui admin.
          </div>
        )}

        <button className="receipt-preview" type="button" onClick={() => setIsPhotoOpen(true)}>
          <img src="/assets/images/receipt-photo.png" alt={`Foto struk ${transaction.name}`} />
          <span>
            <strong>Foto struk</strong>
            <small>Ketuk untuk memperbesar</small>
          </span>
        </button>

        {isEditing ? (
          <form className="transaction-edit-form" onSubmit={saveTransaction}>
            <label>
              Nama transaksi
              <input
                value={draft.name}
                maxLength={100}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, name: event.target.value }))
                }
              />
            </label>

            <section className="transaction-edit-section">
              <h2>Item struk</h2>
              <div className="transaction-item-edit-head" aria-hidden="true">
                <span>Jumlah</span>
                <span>Nama item</span>
                <span>Harga</span>
              </div>
              {draft.items.map((item, index) => (
                <div className="transaction-item-edit-row" key={item.id}>
                  <input
                    aria-label={`Jumlah ${item.name}`}
                    value={item.quantity}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        items: current.items.map((currentItem, itemIndex) =>
                          itemIndex === index
                            ? { ...currentItem, quantity: event.target.value }
                            : currentItem,
                        ),
                      }))
                    }
                  />
                  <input
                    aria-label={`Nama item ${index + 1}`}
                    value={item.name}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        items: current.items.map((currentItem, itemIndex) =>
                          itemIndex === index
                            ? { ...currentItem, name: event.target.value }
                            : currentItem,
                        ),
                      }))
                    }
                  />
                  <input
                    aria-label={`Harga ${item.name}`}
                    type="number"
                    min={0}
                    value={item.price}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        items: current.items.map((currentItem, itemIndex) =>
                          itemIndex === index
                            ? { ...currentItem, price: Number(event.target.value) || 0 }
                            : currentItem,
                        ),
                      }))
                    }
                  />
                </div>
              ))}
              <div
                className={`transaction-edit-validation ${itemTotal === draft.amount ? "is-valid" : "is-error"}`}
              >
                Jumlah item Rp{itemTotal.toLocaleString("id-ID")} · Total transaksi Rp
                {draft.amount.toLocaleString("id-ID")}
              </div>
            </section>

            <label>
              Total transaksi
              <input
                type="number"
                min={0}
                value={draft.amount}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    amount: Number(event.target.value) || 0,
                  }))
                }
              />
            </label>

            <section className="transaction-edit-section">
              <h2>Pembagian tagihan</h2>
              {draft.splits.map((split, index) => (
                <label className="transaction-split-edit-row" key={split.memberName}>
                  <span>{split.memberName}</span>
                  <input
                    type="number"
                    min={0}
                    aria-label={`Tagihan ${split.memberName}`}
                    value={split.amount}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        splits: current.splits.map((currentSplit, splitIndex) =>
                          splitIndex === index
                            ? { ...currentSplit, amount: Number(event.target.value) || 0 }
                            : currentSplit,
                        ),
                      }))
                    }
                  />
                </label>
              ))}
              <div
                className={`transaction-edit-validation ${splitTotal === draft.amount ? "is-valid" : "is-error"}`}
              >
                Total pembagian Rp{splitTotal.toLocaleString("id-ID")} · Total transaksi Rp
                {draft.amount.toLocaleString("id-ID")}
              </div>
            </section>

            <div className="transaction-edit-actions">
              <button
                className="secondary-action"
                type="button"
                onClick={() => {
                  setDraft(transaction);
                  setIsEditing(false);
                }}
              >
                Batal
              </button>
              <button
                className="solid-action"
                type="submit"
                disabled={!draft.name.trim() || !amountsAreValid}
              >
                Simpan perubahan
              </button>
            </div>
          </form>
        ) : (
          <>
            <section className="detail-block">
              <h2>Item struk</h2>
              {transaction.items.map((item) => (
                <div key={item.id}>
                  <span>
                    {item.quantity} × {item.name}
                  </span>
                  <strong className="amount-mono">Rp{item.price.toLocaleString("id-ID")}</strong>
                </div>
              ))}
            </section>

            <section className="detail-block">
              <h2>Pembagian tagihan</h2>
              {transaction.splits.map((split) => (
                <div key={split.memberName}>
                  <span>{split.memberName}</span>
                  <strong className="amount-mono">
                    Rp{split.amount.toLocaleString("id-ID")}
                  </strong>
                </div>
              ))}
            </section>

            <section className="detail-block">
              <h2>Status pembayaran</h2>
              <div>
                <span>Aqidatul Izzah</span>
                <b className="positive">Lunas</b>
              </div>
              <div>
                <span>Rasyid Rayhan</span>
                <b className="negative">Belum bayar</b>
              </div>
            </section>
          </>
        )}

        <section className="complaint-entry">
          <div>
            <h2>Ada masalah dengan struk ini?</h2>
            <p>Komplain akan dikirim ke admin untuk ditinjau.</p>
          </div>
          {complaintSubmitted && (
            <div className="complaint-success" role="status">
              Komplain untuk {transaction.name} sudah dikirim ke tugas admin.
            </div>
          )}
          {isComplaintOpen ? (
            <form className="complaint-form" onSubmit={submitComplaint}>
              <label htmlFor="complaint-description">Jelaskan komplain secara detail</label>
              <textarea
                id="complaint-description"
                value={complaintDescription}
                maxLength={1200}
                required
                onChange={(event) => setComplaintDescription(event.target.value)}
                placeholder="Tuliskan bagian struk atau pembagian yang ingin dikomplain..."
              />
              <small>{complaintDescription.length}/1200 karakter</small>
              <div className="complaint-actions">
                <button
                  className="secondary-action"
                  type="button"
                  onClick={() => setIsComplaintOpen(false)}
                >
                  Batal
                </button>
                <button className="solid-action" type="submit" disabled={!complaintDescription.trim()}>
                  Kirim komplain
                </button>
              </div>
            </form>
          ) : (
            <button
              className="complaint-open-button"
              type="button"
              onClick={() => setIsComplaintOpen(true)}
            >
              Ajukan komplain untuk transaksi ini
            </button>
          )}
        </section>

        {!isEditing && (
          <button className="primary-button detail-pay-button" onClick={onPay}>
            Lihat pelunasan
          </button>
        )}
      </section>

      {isPhotoOpen && (
        <button
          className="photo-lightbox"
          onClick={() => setIsPhotoOpen(false)}
          aria-label="Tutup foto"
        >
          <img src="/assets/images/receipt-photo.png" alt={`Foto struk ${transaction.name} diperbesar`} />
          <span>Ketuk di mana saja untuk menutup</span>
        </button>
      )}
    </Page>
  );
}
