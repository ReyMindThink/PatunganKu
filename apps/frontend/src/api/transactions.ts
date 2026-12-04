import { api } from "./client";
import type { PageInfo } from "./client";
import type { ReceiptItem, ReceiptItems, SplitMode, TransactionStatus, UserRef } from "@/types/api";

export type ReceiptSummary = {
  version: number;
  source: string;
  decision: string | null;
  reason: string | null;
  reasonText: string | null;
  detected: { total: number | null; merchant: string | null; purchasedAt: string | null; confidence: number | null };
  warnings: { code: string; receiptTotal?: number; amount?: number }[];
  checkedAt: string;
};

export type TransactionParticipant = { user: UserRef; amount: number; consent: string };

export type ApiTransaction = {
  id: number;
  groupId: number;
  description: string;
  amount: number;
  mode: SplitMode;
  status: TransactionStatus;
  receiptStatus: string;
  version: number;
  payer: UserRef;
  hasReceipt: boolean;
  participantCount: number;
  participants: TransactionParticipant[] | null;
  myShare: { amount: number; consent: string } | null;
  expiresAt: string | null;
  createdAt: string;
  receipt?: ReceiptSummary | null;
  complaint?: { allowed: boolean; reason: string | null };
};

export type NewTransaction = {
  description: string;
  amount: number;
  mode: SplitMode;
  participants?: { userId: number; amount: number }[];
};

const base = (groupId: number) => `/groups/${groupId}/transactions`;

// Mengambil semua halaman (batas 100 per halaman, berhenti di 500 baris).
export async function listTransactions(groupId: number, query: { month?: string; status?: string } = {}) {
  const rows: ApiTransaction[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 5; i++) {
    const res: { data: ApiTransaction[]; page: PageInfo } = await api.getPage<ApiTransaction>(base(groupId), {
      ...query,
      limit: 100,
      cursor,
    });
    rows.push(...res.data);
    if (!res.page.hasMore || !res.page.nextCursor) break;
    cursor = res.page.nextCursor;
  }
  return rows;
}

export const getTransaction = (groupId: number, id: number) =>
  api.get<ApiTransaction>(`${base(groupId)}/${id}`);

export const createTransaction = (groupId: number, body: NewTransaction, idempotencyKey?: string) =>
  api.post<ApiTransaction>(base(groupId), body, { idempotencyKey });

export const patchTransaction = (
  groupId: number,
  id: number,
  body: Partial<NewTransaction>,
  idempotencyKey?: string,
) => api.patch<ApiTransaction>(`${base(groupId)}/${id}`, body, { idempotencyKey });

export const submitTransaction = (groupId: number, id: number, idempotencyKey?: string) =>
  api.post<ApiTransaction>(`${base(groupId)}/${id}/submit`, undefined, { idempotencyKey });

export function uploadReceipt(groupId: number, id: number, file: File, idempotencyKey?: string) {
  const form = new FormData();
  form.append("receipt", file);
  return api.post<unknown>(`${base(groupId)}/${id}/receipt`, form, { idempotencyKey });
}

export type VerifyResult = {
  transaction: ApiTransaction;
  decision: { status: "VERIFIED" | "FAILED" | "NEEDS_REVIEW"; reason: string | null };
  detected: { total: number | null; confidence: number | null };
};

export const verifyReceipt = (groupId: number, id: number, idempotencyKey?: string) =>
  api.post<VerifyResult>(`${base(groupId)}/${id}/receipt/verify`, undefined, { idempotencyKey });

export const getReceiptItems = (groupId: number, id: number) =>
  api.get<ReceiptItems>(`${base(groupId)}/${id}/receipt/items`);

export const saveReceiptItems = (groupId: number, id: number, items: ReceiptItem[]) =>
  api.put<ReceiptItems>(`${base(groupId)}/${id}/receipt/items`, { items });

export const receiptImageUrl = (groupId: number, id: number) =>
  api.blobUrl(`${base(groupId)}/${id}/receipt`);
