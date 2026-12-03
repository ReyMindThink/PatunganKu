import type {
  PaymentSubmission,
  ReceiptSubmission,
  Transaction,
  TransactionComplaint,
} from "@/types";
import { listApprovals, type ApiApproval } from "./approvals";
import { listComplaints, type ApiComplaint } from "./complaints";
import { listPayments, paymentProofUrl, type ApiPayment } from "./payments";
import {
  getTransaction,
  listTransactions,
  receiptImageUrl,
  type ApiTransaction,
} from "./transactions";

export type GroupFeed = {
  transactions: Transaction[];
  receipts: ReceiptSubmission[];
  payments: PaymentSubmission[];
  complaints: TransactionComplaint[];
  // alamat blob yang dibuat untuk gambar; panggil URL.revokeObjectURL saat tidak dipakai lagi
  blobUrls: string[];
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Ags", "Sep", "Okt", "Nov", "Des"];

export const STATUS_LABEL: Record<string, string> = {
  DRAFT: "Draf",
  PENDING_APPROVAL: "Menunggu",
  ACTIVE: "Aktif",
  REJECTED: "Ditolak",
  EXPIRED: "Kedaluwarsa",
  WITHDRAWN: "Ditarik",
  TAKEN_DOWN: "Dibatalkan",
};

export function monthLabel(iso: string): string {
  const month = Number(
    new Intl.DateTimeFormat("en-US", { month: "numeric", timeZone: "Asia/Jakarta" }).format(new Date(iso)),
  );
  return MONTHS[month - 1] ?? MONTHS[0];
}

export function toTransaction(t: ApiTransaction): Transaction {
  const splits =
    t.participants?.map((p) => ({ userId: p.user.id, memberName: p.user.name, amount: p.amount })) ?? [];
  return {
    id: t.id,
    groupId: t.groupId,
    payerId: t.payer.id,
    payerName: t.payer.name,
    hasReceipt: t.hasReceipt,
    createdAt: t.createdAt,
    name: t.description,
    detail: `Dibayar ${t.payer.name} · ${t.participantCount} anggota`,
    amount: t.amount,
    status: STATUS_LABEL[t.status] ?? t.status,
    month: monthLabel(t.createdAt),
    items: [],
    splits,
  };
}

const APPROVAL_STATUS: Record<string, ReceiptSubmission["status"]> = {
  OPEN: "pending",
  APPROVED: "approved",
};
const COMPLAINT_STATUS: Record<string, TransactionComplaint["status"]> = {
  OPEN: "pending",
  ACCEPTED: "accepted",
};
const PAYMENT_STATUS: Record<string, PaymentSubmission["status"]> = {
  PENDING: "pending",
  CONFIRMED: "confirmed",
};

function toComplaint(groupId: number, c: ApiComplaint): TransactionComplaint {
  return {
    id: c.id,
    groupId,
    transactionId: c.transaction.id,
    description: c.message,
    submittedBy: c.by.name,
    decisionNote: c.decisionNote,
    status: COMPLAINT_STATUS[c.status] ?? "rejected",
    resolvedBy: c.decidedBy?.name,
    createdAt: c.createdAt,
  };
}

function methodLabel(p: ApiPayment): string {
  if (p.methodType === "CASH") return "Tunai";
  return p.method?.provider ?? (p.methodType === "BANK" ? "Transfer bank" : "E-wallet");
}

async function toPayment(groupId: number, p: ApiPayment, meId: number, blobUrls: string[]): Promise<PaymentSubmission> {
  // Bukti hanya dimuat untuk pelunasan masuk yang menunggu konfirmasi saya.
  let imageUrl: string | null = null;
  if (p.status === "PENDING" && p.hasProof && p.receiver.id === meId) {
    try {
      imageUrl = await paymentProofUrl(groupId, p.id);
      blobUrls.push(imageUrl);
    } catch {
      imageUrl = null;
    }
  }
  return {
    id: p.id,
    groupId,
    amount: p.amount,
    recipientName: p.receiver.name,
    method: methodLabel(p),
    submittedBy: p.sender.name,
    senderId: p.sender.id,
    receiverId: p.receiver.id,
    rejectReason: p.rejectReason,
    createdAt: p.createdAt ?? undefined,
    imageUrl,
    status: PAYMENT_STATUS[p.status] ?? "rejected",
  };
}

// Persetujuan yang masih terbuka dilengkapi detail transaksi (peserta) dan foto struk,
// karena kartu tugas admin menampilkannya. Yang sudah diputuskan cukup ringkasannya.
async function toReceipt(groupId: number, a: ApiApproval, blobUrls: string[]): Promise<ReceiptSubmission | null> {
  if (a.subjectType !== "TRANSACTION" || a.subject === null) return null;
  const status = APPROVAL_STATUS[a.status] ?? "rejected";
  let splits: ReceiptSubmission["splits"] = [];
  let imageUrl: string | null = null;
  let verificationFailed = a.subject.receiptStatus !== "VERIFIED";
  const [detail, image] = await Promise.allSettled([
    a.status === "OPEN" ? getTransaction(groupId, a.subject.transactionId) : Promise.reject(new Error("tidak perlu")),
    receiptImageUrl(groupId, a.subject.transactionId),
  ]);
  if (detail.status === "fulfilled") {
    splits = toTransaction(detail.value).splits;
    verificationFailed = detail.value.receiptStatus !== "VERIFIED";
  }
  if (image.status === "fulfilled") {
    imageUrl = image.value;
    blobUrls.push(image.value);
  }
  return {
    id: a.id,
    transactionId: a.subject.transactionId,
    canVote: a.canVote,
    groupId,
    name: a.subject.description,
    amount: a.subject.amount,
    memberNames: splits.map((s) => s.memberName),
    splits,
    imageUrl,
    submittedBy: a.requestedBy.name,
    verificationFailed,
    createdAt: a.createdAt,
    status,
  };
}

export async function loadGroupFeed(groupId: number, meId: number): Promise<GroupFeed> {
  const [txs, approvals, payments, complaints] = await Promise.all([
    listTransactions(groupId),
    listApprovals(groupId),
    listPayments(groupId),
    listComplaints(groupId),
  ]);
  const blobUrls: string[] = [];
  const receipts = (await Promise.all(approvals.map((a) => toReceipt(groupId, a, blobUrls)))).filter(
    (r): r is ReceiptSubmission => r !== null,
  );
  return {
    transactions: txs.map(toTransaction),
    receipts,
    payments: await Promise.all(payments.map((p) => toPayment(groupId, p, meId, blobUrls))),
    complaints: complaints.map((c) => toComplaint(groupId, c)),
    blobUrls,
  };
}

export { paymentProofUrl };
