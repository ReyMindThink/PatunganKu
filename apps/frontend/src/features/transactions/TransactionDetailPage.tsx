import { useEffect, useState } from "react";
import { Page, PageHeader } from "@/components/layout";
import { getReceiptItems, getTransaction, receiptImageUrl } from "@/api/transactions";
import type { ApiTransaction } from "@/api/transactions";
import { toTransaction } from "@/api/feed";
import type { Transaction } from "@/types";
import type { ReceiptItems } from "@/types/api";
import "./TransactionDetailPage.css";

function formatDate(iso?: string) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(new Date(iso));
}

export default function TransactionDetailPage({
  groupId,
  transaction,
  onBack,
  onPay,
  onSubmitComplaint,
}: {
  groupId: number;
  transaction: Transaction;
  onBack: () => void;
  onPay: () => void;
  onSubmitComplaint: (description: string) => Promise<void>;
}) {
  const [isPhotoOpen, setIsPhotoOpen] = useState(false);
  const [isComplaintOpen, setIsComplaintOpen] = useState(false);
  const [complaintDescription, setComplaintDescription] = useState("");
  const [complaintSubmitted, setComplaintSubmitted] = useState(false);
  const [complaintError, setComplaintError] = useState("");
  const [blockedNotice, setBlockedNotice] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [detail, setDetail] = useState<ApiTransaction | null>(null);
  const [itemsData, setItemsData] = useState<ReceiptItems | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let blob: string | null = null;
    setDetail(null);
    setItemsData(null);
    setPhoto(null);
    setLoadFailed(false);
    setIsComplaintOpen(false);
    setComplaintSubmitted(false);
    setBlockedNotice(null);
    getTransaction(groupId, transaction.id)
      .then((data) => {
        if (!cancelled) setDetail(data);
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });
    getReceiptItems(groupId, transaction.id)
      .then((data) => {
        if (!cancelled) setItemsData(data);
      })
      .catch(() => {});
    receiptImageUrl(groupId, transaction.id)
      .then((url) => {
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        blob = url;
        setPhoto(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (blob) URL.revokeObjectURL(blob);
    };
  }, [groupId, transaction.id, transaction.amount, transaction.status]);

  const shown = detail ? toTransaction(detail) : transaction;
  const splits = shown.splits;
  const items = itemsData?.items ?? [];
  const receipt = detail?.receipt ?? null;

  async function submitComplaint(event: React.FormEvent) {
    event.preventDefault();
    const description = complaintDescription.trim();
    if (!description) return;
    setSending(true);
    setComplaintError("");
    try {
      await onSubmitComplaint(description);
      setComplaintSubmitted(true);
      setComplaintDescription("");
      setIsComplaintOpen(false);
    } catch (e) {
      setComplaintError(e instanceof Error ? e.message : "Komplain gagal dikirim. Coba lagi.");
    } finally {
      setSending(false);
    }
  }

  return (
    <Page>
      <PageHeader
        title="Detail transaksi"
        subtitle={formatDate(shown.createdAt)}
        backLabel="Kembali ke transaksi"
        onBack={onBack}
      />

      <section className="page-card transaction-detail-content">
        <div className="transaction-title">
          <div>
            <span className="detail-status">{shown.status}</span>
            <h1>{shown.name}</h1>
            <p>{shown.detail}</p>
          </div>
          <strong className="amount-mono">Rp{shown.amount.toLocaleString("id-ID")}</strong>
        </div>

        {loadFailed && (
          <div className="edit-transaction-note" role="alert">
            Rincian transaksi tidak dapat dimuat. Coba buka ulang halaman ini.
          </div>
        )}

        {receipt && receipt.decision !== "VERIFIED" && receipt.reasonText && (
          <div className="edit-transaction-note" role="status">
            Verifikasi AI: {receipt.reasonText}
          </div>
        )}
        {receipt?.warnings.some((w) => w.code === "amount-differs") && (
          <div className="edit-transaction-note" role="status">
            Total pada struk (Rp{receipt.detected.total?.toLocaleString("id-ID")}) berbeda dari
            nominal transaksi.
          </div>
        )}

        {photo && (
          <button className="receipt-preview" type="button" onClick={() => setIsPhotoOpen(true)}>
            <img src={photo} alt={`Foto struk ${shown.name}`} />
            <span>
              <strong>Foto struk</strong>
              <small>Ketuk untuk memperbesar</small>
            </span>
          </button>
        )}

        {items.length > 0 && (
          <section className="detail-block">
            <h2>Item struk</h2>
            {items.map((item, index) => (
              <div key={`${item.name}-${index}`}>
                <span>
                  {item.qty} × {item.name}
                </span>
                <strong className="amount-mono">Rp{item.subtotal.toLocaleString("id-ID")}</strong>
              </div>
            ))}
            {itemsData && itemsData.difference !== 0 && (
              <small>
                Selisih Rp{itemsData.difference.toLocaleString("id-ID")} antara total dan jumlah
                item (pajak, diskon, atau pembulatan).
              </small>
            )}
          </section>
        )}

        <section className="detail-block">
          <h2>Pembagian tagihan</h2>
          {splits.length > 0 ? (
            splits.map((split) => (
              <div key={split.userId ?? split.memberName}>
                <span>{split.memberName}</span>
                <strong className="amount-mono">Rp{split.amount.toLocaleString("id-ID")}</strong>
              </div>
            ))
          ) : detail?.myShare ? (
            <div>
              <span>Bagian saya</span>
              <strong className="amount-mono">
                Rp{detail.myShare.amount.toLocaleString("id-ID")}
              </strong>
            </div>
          ) : (
            <small>Rincian pembagian belum tersedia.</small>
          )}
        </section>

        <section className="complaint-entry">
          <div>
            <h2>Ada masalah dengan struk ini?</h2>
            <p>Komplain akan dikirim ke admin untuk ditinjau.</p>
            <p className="complaint-rule">
              Hanya transaksi yang sudah dikonfirmasi admin yang dapat dikomplain.
            </p>
          </div>
          {complaintSubmitted && (
            <div className="complaint-success" role="status">
              Komplain untuk {shown.name} sudah dikirim ke tugas admin.
            </div>
          )}
          {isComplaintOpen ? (
            <form className="complaint-form" onSubmit={(event) => void submitComplaint(event)}>
              <label htmlFor="complaint-description">Jelaskan komplain secara detail</label>
              <textarea
                id="complaint-description"
                value={complaintDescription}
                maxLength={500}
                minLength={5}
                required
                onChange={(event) => setComplaintDescription(event.target.value)}
                placeholder="Tuliskan bagian struk atau pembagian yang ingin dikomplain..."
              />
              <small>{complaintDescription.length}/500 karakter</small>
              {complaintError && (
                <div className="complaint-error" role="alert">
                  {complaintError}
                </div>
              )}
              <div className="complaint-actions">
                <button
                  className="secondary-action"
                  type="button"
                  onClick={() => setIsComplaintOpen(false)}
                >
                  Batal
                </button>
                <button
                  className="solid-action"
                  type="submit"
                  disabled={complaintDescription.trim().length < 5 || sending}
                >
                  {sending ? "Mengirim..." : "Kirim komplain"}
                </button>
              </div>
            </form>
          ) : (
            <button
              className="complaint-open-button"
              type="button"
              disabled={detail !== null && detail.status !== "ACTIVE"}
              onClick={() => {
                // Bila server menyatakan pemanggil tidak berhak (penalang, pengonfirmasi, bukan peserta),
                // tampilkan alasannya dan jangan buka formulir.
                if (detail?.complaint && detail.complaint.allowed === false) {
                  setBlockedNotice(detail.complaint.reason ?? "Anda tidak dapat mengomplain transaksi ini.");
                } else {
                  setIsComplaintOpen(true);
                }
              }}
            >
              Ajukan komplain untuk transaksi ini
            </button>
          )}
        </section>

        <button className="primary-button detail-pay-button" onClick={onPay}>
          Lihat pelunasan
        </button>
      </section>

      {blockedNotice && (
        <div className="complaint-blocked-overlay" role="presentation" onClick={() => setBlockedNotice(null)}>
          <div className="complaint-blocked-dialog" role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <strong>Komplain tidak dapat diajukan</strong>
            <p>{blockedNotice}</p>
            <button className="solid-action" type="button" onClick={() => setBlockedNotice(null)}>
              Mengerti
            </button>
          </div>
        </div>
      )}

      {isPhotoOpen && photo && (
        <button
          className="photo-lightbox"
          onClick={() => setIsPhotoOpen(false)}
          aria-label="Tutup foto"
        >
          <img src={photo} alt={`Foto struk ${shown.name} diperbesar`} />
          <span>Ketuk di mana saja untuk menutup</span>
        </button>
      )}
    </Page>
  );
}
