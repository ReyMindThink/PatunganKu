import { api } from "./client";
import type { PageInfo } from "./client";
import type { PaymentMethod, PaymentMethodKind, PaymentStatus } from "@/types/api";

export type ApiPayment = {
  id: number;
  groupId: number;
  sender: { kind: string; id: number; name: string };
  receiver: { kind: string; id: number; name: string };
  amount: number;
  methodType: PaymentMethodKind;
  method: { id: number; provider: string | null; accountName: string | null } | null;
  note: string | null;
  hasProof: boolean;
  status: PaymentStatus;
  rejectReason: string | null;
  createdAt: string | null;
  decidedAt: string | null;
  cancelledAt: string | null;
};

export type NewPayment = {
  receiverId: number;
  amount: number;
  methodType: PaymentMethodKind;
  methodId?: number;
  note?: string;
};

export async function listPayments(groupId: number, query: { role?: "sent" | "received"; status?: PaymentStatus } = {}) {
  const rows: ApiPayment[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 5; i++) {
    const res: { data: ApiPayment[]; page: PageInfo } = await api.getPage<ApiPayment>(`/groups/${groupId}/payments`, {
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

// Bukti transfer (jika ada) dikirim sebagai berkas bernama "proof" dalam multipart yang sama.
export function createPayment(groupId: number, input: NewPayment, proof?: File, idempotencyKey?: string) {
  const form = new FormData();
  form.append("receiverId", String(input.receiverId));
  form.append("amount", String(input.amount));
  form.append("methodType", input.methodType);
  if (input.methodId !== undefined) form.append("methodId", String(input.methodId));
  if (input.note) form.append("note", input.note);
  if (proof) form.append("proof", proof);
  return api.post<ApiPayment>(`/groups/${groupId}/payments`, form, { idempotencyKey });
}

export const confirmPayment = (groupId: number, paymentId: number, idempotencyKey?: string) =>
  api.post<ApiPayment>(`/groups/${groupId}/payments/${paymentId}/confirm`, undefined, { idempotencyKey });
export const rejectPayment = (groupId: number, paymentId: number, reason: string, idempotencyKey?: string) =>
  api.post<ApiPayment>(`/groups/${groupId}/payments/${paymentId}/reject`, { reason }, { idempotencyKey });
export const cancelPayment = (groupId: number, paymentId: number, idempotencyKey?: string) =>
  api.post<ApiPayment>(`/groups/${groupId}/payments/${paymentId}/cancel`, undefined, { idempotencyKey });

export const paymentProofUrl = (groupId: number, paymentId: number) =>
  api.blobUrl(`/groups/${groupId}/payments/${paymentId}/proof`);

export const listMemberMethods = (groupId: number, userId: number) =>
  api.get<PaymentMethod[]>(`/groups/${groupId}/members/${userId}/payment-methods`);
