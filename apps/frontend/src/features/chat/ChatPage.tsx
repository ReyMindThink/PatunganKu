import { Fragment, useEffect, useRef, useState } from "react";
import Avatar, { groupTone } from "@/components/ui/Avatar";
import RoundButton from "@/components/ui/RoundButton";
import TaskBadge from "@/components/ui/TaskBadge";
import type {
  Group,
  PaymentSubmission,
  ReceiptSubmission,
  Transaction,
  TransactionComplaint,
} from "@/types";
import { roleLabels } from "@/utils/labels";
import "./ChatPage.css";

type ChatEvent =
  | { id: number; type: "bill"; item: ReceiptSubmission }
  | { id: number; type: "payment"; item: PaymentSubmission }
  | { id: number; type: "complaint"; item: TransactionComplaint };

type StatusTone = "pending" | "confirmed" | "rejected";

const WIB = "Asia/Jakarta";
const dayKey = (iso?: string) =>
  iso ? new Intl.DateTimeFormat("en-CA", { timeZone: WIB }).format(new Date(iso)) : "";
const dayLabel = (iso: string) =>
  new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: WIB,
  }).format(new Date(iso));
const timeLabel = (iso?: string) =>
  iso
    ? new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: WIB }).format(new Date(iso))
    : "";

function getRoleSuffix(role?: Group["role"]) {
  return role ? ` (${roleLabels[role]})` : "";
}

function ChatAmount({ value }: { value: number }) {
  return <strong className="amount-mono">Rp{value.toLocaleString("id-ID")}</strong>;
}

function ChatReceiptPreview({
  src,
  alt,
  actionLabel,
  onClick,
}: {
  src: string;
  alt: string;
  actionLabel?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="chat-receipt-preview"
      aria-label={actionLabel ?? `Buka nota penuh: ${alt}`}
      onClick={onClick}
    >
      <img src={src} alt={alt} />
    </button>
  );
}

function getReceiptTransaction(
  receipt: ReceiptSubmission,
  transactions: Transaction[],
): Transaction {
  const existing = transactions.find((transaction) => transaction.name === receipt.name);
  if (existing) return existing;

  return {
    id: receipt.id,
    name: receipt.name,
    detail: `Diajukan oleh ${receipt.submittedBy}, ${receipt.splits.length} anggota`,
    amount: receipt.amount,
    status:
      receipt.status === "pending"
        ? "Menunggu"
        : receipt.status === "approved"
          ? "Aktif"
          : "Ditolak",
    month: "Des",
    items: [
      {
        id: receipt.id,
        quantity: "1",
        name: receipt.name,
        price: receipt.amount,
      },
    ],
    splits: receipt.splits,
  };
}

function ChatStatusReply({
  status,
  tone,
}: {
  status: string;
  tone: StatusTone;
}) {
  return (
    <div className={`chat-status-reply is-${tone}`}>
      <strong>Status:</strong> {status}
    </div>
  );
}

export default function ChatPage({
  group,
  userName,
  meId = null,
  receiptSubmissions,
  payments,
  complaints,
  transactions,
  onBack,
  onDetail,
  onAddBill,
  onAddPayment,
  onOpenTransaction,
  onOpenComplaint,
}: {
  group: Group;
  userName: string;
  meId?: number | null;
  receiptSubmissions: ReceiptSubmission[];
  payments: PaymentSubmission[];
  complaints: TransactionComplaint[];
  transactions: Transaction[];
  onBack: () => void;
  onDetail: () => void;
  onAddBill: () => void;
  onAddPayment: () => void;
  onOpenTransaction: (transaction: Transaction) => void;
  onOpenComplaint?: (complaintId: number) => void;
}) {
  const [isActionOpen, setIsActionOpen] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<{ src: string; alt: string } | null>(
    null,
  );
  const chatAreaRef = useRef<HTMLElement>(null);
  // Tagihan, pelunasan, dan komplain punya urutan id sendiri-sendiri, jadi diurutkan menurut waktu
  // dibuat; id hanya dipakai sebagai pembeda bila waktunya sama atau tidak ada.
  const timeOf = (item: { createdAt?: string }) => (item.createdAt ? Date.parse(item.createdAt) : 0);
  const events: ChatEvent[] = [
    ...receiptSubmissions
      .filter((item) => item.groupId === group.id)
      .map((item) => ({ id: item.id, type: "bill" as const, item })),
    ...payments
      .filter((item) => item.groupId === group.id)
      .map((item) => ({ id: item.id, type: "payment" as const, item })),
    ...complaints
      .filter((item) => item.groupId === group.id)
      .map((item) => ({ id: item.id, type: "complaint" as const, item })),
  ].sort((a, b) => timeOf(a.item) - timeOf(b.item) || a.id - b.id);

  useEffect(() => {
    const chatArea = chatAreaRef.current;
    if (chatArea) chatArea.scrollTop = chatArea.scrollHeight;
  }, [group.id]);

  useEffect(() => {
    if (!selectedReceipt) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedReceipt(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedReceipt]);

  return (
    <main className="history-page" onClick={() => isActionOpen && setIsActionOpen(false)}>
      <header className="chat-header">
        <RoundButton type="back" label="Kembali ke daftar grup" onClick={onBack} />
        <button className="chat-header-trigger" onClick={onDetail}>
          <Avatar size="sm" tone={groupTone(group.id)}>
            {group.name.slice(0, 1)}
          </Avatar>
          <span className="chat-title">
            <strong>{group.name}</strong>
            <small>
              {group.memberList.length > 0 ? `${group.memberList.length} anggota` : group.members},{" "}
              {roleLabels[group.role]}
            </small>
          </span>
          {group.pendingTasks > 0 && (
            <TaskBadge count={group.pendingTasks} />
          )}
        </button>
      </header>

      <section className="chat-area" ref={chatAreaRef}>
        <div className="chat-stream">
          {events.map((event, index) => {
            const senderId =
              event.type === "payment" ? event.item.senderId : event.item.submittedById;
            // Pengirim dikenali lewat id (tahan ganti nama); nama hanya cadangan bila id tidak ada.
            const isMine =
              meId !== null && senderId !== undefined
                ? senderId === meId
                : event.item.submittedBy === userName;
            const thisDay = dayKey(event.item.createdAt);
            const showDay =
              thisDay !== "" && (index === 0 || dayKey(events[index - 1].item.createdAt) !== thisDay);
            const dayChip = showDay && event.item.createdAt && (
              <div className="date-chip" key={`day-${thisDay}-${index}`}>
                {dayLabel(event.item.createdAt)}
              </div>
            );
            const clock = timeLabel(event.item.createdAt);
            const member = group.memberList.find((item) => item.name === event.item.submittedBy);
            const initials =
              event.item.submittedBy
                .split(" ")
                .map((part) => part[0])
                .join("")
                .slice(0, 2) || "?";
            const threadClass = `chat-event-thread ${isMine ? "is-mine" : "is-friend"}`;
            const roleText = getRoleSuffix(event.item.resolvedByRole);
            const avatar = !isMine && (
              <Avatar size="xs" tone={groupTone(group.id)}>
                {member?.code ?? initials}
              </Avatar>
            );

            if (event.type === "bill") {
              const isForEveryone =
                event.item.memberNames.length === group.memberList.length &&
                group.memberList.every((person) => event.item.memberNames.includes(person.name));
              const recipients = isForEveryone
                ? "semua anggota"
                : event.item.memberNames.join(", ") || "anggota terpilih";
              const status =
                event.item.status === "pending"
                  ? `${event.item.verificationFailed ? "Verifikasi AI gagal, " : ""}Belum dikonfirmasi oleh admin`
                  : `${event.item.verificationFailed ? "Verifikasi AI gagal, " : ""}${event.item.status === "approved" ? "Dikonfirmasi" : "Ditolak"} oleh ${event.item.resolvedBy ?? "admin"}${roleText}`;
              const statusTone: StatusTone =
                event.item.status === "pending"
                  ? "pending"
                  : event.item.status === "approved"
                    ? "confirmed"
                    : "rejected";
              const transaction = getReceiptTransaction(event.item, transactions);
              return (
                <Fragment key={`bill-${event.id}`}>
                {dayChip}
                <div className={threadClass}>
                  {avatar}
                  <div className="chat-event-content">
                    <div className="chat-event-message">
                      <strong>{event.item.submittedBy}</strong> mengirim tagihan{" "}
                      <strong>{event.item.name}</strong> dengan total{" "}
                      <ChatAmount value={event.item.amount} /> ke <strong>{recipients}</strong>
                      {event.item.imageUrl && (
                        <ChatReceiptPreview
                          src={event.item.imageUrl}
                          alt={`Foto nota ${event.item.name}`}
                          actionLabel={`Buka detail transaksi ${event.item.name}`}
                          onClick={() => onOpenTransaction(transaction)}
                        />
                      )}
                    </div>
                    <ChatStatusReply tone={statusTone} status={status} />
                    {clock && <small className="chat-event-time">{clock}</small>}
                  </div>
                </div>
                </Fragment>
              );
            }

            if (event.type === "payment") {
              const status =
                event.item.status === "pending"
                  ? `Belum dikonfirmasi oleh ${event.item.recipientName}`
                  : `${event.item.status === "confirmed" ? "Dikonfirmasi" : "Ditolak"} oleh ${event.item.resolvedBy ?? "anggota grup"}${roleText}`;
              const statusTone: StatusTone =
                event.item.status === "pending"
                  ? "pending"
                  : event.item.status === "confirmed"
                    ? "confirmed"
                    : "rejected";
              return (
                <Fragment key={`payment-${event.id}`}>
                {dayChip}
                <div className={threadClass}>
                  {avatar}
                  <div className="chat-event-content">
                    <div className="chat-event-message">
                      <strong>{event.item.submittedBy}</strong> mengirim pelunasan sebesar{" "}
                      <ChatAmount value={event.item.amount} /> ke{" "}
                      <strong>{event.item.recipientName}</strong>
                      {event.item.imageUrl && (
                      <ChatReceiptPreview
                        src={event.item.imageUrl}
                        alt={`Bukti pelunasan dari ${event.item.submittedBy}`}
                        onClick={() =>
                          setSelectedReceipt({
                            src: event.item.imageUrl as string,
                            alt: `Bukti pelunasan dari ${event.item.submittedBy}`,
                          })
                        }
                      />
                      )}
                    </div>
                    <ChatStatusReply tone={statusTone} status={status} />
                    {clock && <small className="chat-event-time">{clock}</small>}
                  </div>
                </div>
                </Fragment>
              );
            }

            const transaction = transactions.find(
              (item) => item.id === event.item.transactionId,
            );
            const transactionName = transaction?.name ?? "transaksi";
            const complaintImage =
              receiptSubmissions.find((r) => r.transactionId === event.item.transactionId)?.imageUrl ?? null;
            const status =
              event.item.status === "pending"
                ? "Menunggu konfirmasi admin"
                : `${event.item.status === "accepted" ? "Komplain diterima" : "Komplain ditolak"} oleh ${event.item.resolvedBy ?? "admin"}${roleText}`;
            const statusTone: StatusTone =
              event.item.status === "pending"
                ? "pending"
                : event.item.status === "accepted"
                  ? "confirmed"
                  : "rejected";
            return (
              <Fragment key={`complaint-${event.id}`}>
              {dayChip}
              <div className={threadClass}>
                {avatar}
                <div className="chat-event-content">
                  <div className="chat-event-message">
                    <strong>{event.item.submittedBy}</strong> mengajukan komplain untuk{" "}
                    <strong>{transaction?.name ?? "transaksi"}</strong>:
                    <p>{event.item.description}</p>
                    {complaintImage && (
                      <ChatReceiptPreview
                        src={complaintImage}
                        alt={`Foto nota ${transactionName}`}
                        actionLabel={`Buka detail transaksi ${transactionName}`}
                        onClick={() => {
                          if (transaction) onOpenTransaction(transaction);
                          else setSelectedReceipt({ src: complaintImage, alt: `Foto nota ${transactionName}` });
                        }}
                      />
                    )}
                  </div>
                  <ChatStatusReply tone={statusTone} status={status} />
                  {event.item.status === "pending" && event.item.canDecide && onOpenComplaint && (
                    <button type="button" className="chat-review-complaint" onClick={() => onOpenComplaint(event.item.id)}>
                      Tinjau & koreksi komplain
                    </button>
                  )}
                  {clock && <small className="chat-event-time">{clock}</small>}
                </div>
              </div>
              </Fragment>
            );
          })}
        </div>
      </section>

      <footer className="chat-composer" onClick={(e) => e.stopPropagation()}>
        {isActionOpen && (
          <div className="chat-action-menu">
            <button onClick={onAddBill}>
              <span>Tagihan baru</span>
            </button>
            <button onClick={onAddPayment}>
              <span>Pelunasan</span>
            </button>
          </div>
        )}
        <button
          type="button"
          className="chat-composer__add"
          aria-label="Tambah tagihan atau pelunasan"
          onClick={() => setIsActionOpen((open) => !open)}
        >
          <img src="/assets/brand/plus-button.svg" alt="" />
        </button>
      </footer>
      {selectedReceipt && (
        <div
          className="chat-receipt-modal"
          role="presentation"
          onClick={() => setSelectedReceipt(null)}
        >
          <div
            className="chat-receipt-modal__content"
            role="dialog"
            aria-modal="true"
            aria-label={selectedReceipt.alt}
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="chat-receipt-modal__close"
              onClick={() => setSelectedReceipt(null)}
            >
              Tutup
            </button>
            <img src={selectedReceipt.src} alt={selectedReceipt.alt} />
          </div>
        </div>
      )}
    </main>
  );
}
