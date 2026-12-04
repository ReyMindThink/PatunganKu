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
  // Gambar (foto struk, bukti bayar) dimuat sesudah teks tampil supaya layar tidak menunggu
  // unduhan gambar. onImage mengembalikan false bila umpan sudah usang (alamat langsung dilepas).
  loadImages: (onImage: (kind: "receipt" | "payment", id: number, url: string) => boolean) => Promise<void>;
};

const GAMBAR_PARALEL = 3;
const GAMBAR_STRUK_MAKS = 12;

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
    submittedById: c.by.id,
    canDecide: c.canDecide,
    blockedReason: c.decideBlockedReason,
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

function toPayment(groupId: number, p: ApiPayment): PaymentSubmission {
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
    // Pelunasan dikonfirmasi atau ditolak oleh penerimanya.
    resolvedBy: p.status === "PENDING" ? undefined : p.receiver.name,
    imageUrl: null,
    status: PAYMENT_STATUS[p.status] ?? "rejected",
  };
}

// Persetujuan yang masih terbuka dilengkapi detail transaksi (peserta) dan foto struk,
// karena kartu tugas admin menampilkannya. Yang sudah diputuskan cukup ringkasannya.
async function toReceipt(groupId: number, a: ApiApproval): Promise<ReceiptSubmission | null> {
  if (a.subjectType !== "TRANSACTION" || a.subject === null) return null;
  const status = APPROVAL_STATUS[a.status] ?? "rejected";
  let splits: ReceiptSubmission["splits"] = [];
  let verificationFailed = a.subject.receiptStatus !== "VERIFIED";
  if (a.status === "OPEN") {
    try {
      const detail = await getTransaction(groupId, a.subject.transactionId);
      splits = toTransaction(detail).splits;
      verificationFailed = detail.receiptStatus !== "VERIFIED";
    } catch {
      /* kartu tetap tampil tanpa rincian pembagian */
    }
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
    imageUrl: null,
    submittedBy: a.requestedBy.name,
    submittedById: a.requestedBy.id,
    resolvedBy: a.decidedBy?.name,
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
  const receipts = (await Promise.all(approvals.map((a) => toReceipt(groupId, a)))).filter(
    (r): r is ReceiptSubmission => r !== null,
  );
  const paymentRows = payments.map((p) => toPayment(groupId, p));

  // Urutan unduh: bukti pelunasan masuk yang menunggu saya, struk yang masih menunggu suara,
  // lalu struk terbaru lainnya (dibatasi). Maksimal GAMBAR_PARALEL unduhan sekaligus supaya
  // permintaan data lain tidak antre di belakang gambar.
  const jobs: Array<() => Promise<void>> = [];
  const queue = (fn: () => Promise<void>) => jobs.push(fn);
  const loadImages: GroupFeed["loadImages"] = async (onImage) => {
    for (const p of payments) {
      if (p.status === "PENDING" && p.hasProof && p.receiver.id === meId) {
        queue(async () => {
          const url = await paymentProofUrl(groupId, p.id);
          if (onImage("payment", p.id, url)) blobUrls.push(url);
          else URL.revokeObjectURL(url);
        });
      }
    }
    const urut = [...receipts].sort(
      (x, y) => Number(y.status === "pending") - Number(x.status === "pending") || Date.parse(y.createdAt ?? "") - Date.parse(x.createdAt ?? ""),
    );
    for (const r of urut.slice(0, GAMBAR_STRUK_MAKS)) {
      const transactionId = r.transactionId;
      if (transactionId === undefined) continue;
      queue(async () => {
        const url = await receiptImageUrl(groupId, transactionId);
        if (onImage("receipt", r.id, url)) blobUrls.push(url);
        else URL.revokeObjectURL(url);
      });
    }
    let next = 0;
    const worker = async () => {
      while (next < jobs.length) {
        const job = jobs[next++];
        try {
          await job();
        } catch {
          /* gambar gagal dimuat: kartu tetap tampil memakai gambar pengganti */
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(GAMBAR_PARALEL, jobs.length) }, worker));
  };

  return {
    transactions: txs.map(toTransaction),
    receipts,
    payments: paymentRows,
    complaints: complaints.map((c) => toComplaint(groupId, c)),
    blobUrls,
    loadImages,
  };
}

export { paymentProofUrl };
