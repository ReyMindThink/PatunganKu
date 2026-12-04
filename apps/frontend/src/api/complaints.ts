import { api } from "./client";
import type { PageInfo } from "./client";
import type { ComplaintStatus, UserRef } from "@/types/api";

export type ApiComplaint = {
  id: number;
  transaction: { id: number; description: string; amount: number; status: string; payer: UserRef };
  by: UserRef;
  message: string;
  status: ComplaintStatus;
  decidedBy: UserRef | null;
  decidedAt: string | null;
  decisionNote: string | null;
  canDecide: boolean;
  decideBlockedReason: string | null;
  createdAt: string;
};

export type ComplaintCorrection = {
  description?: string;
  amount?: number;
  participants?: { userId: number; amount: number }[];
};

export async function listComplaints(groupId: number, status?: ComplaintStatus) {
  const rows: ApiComplaint[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 5; i++) {
    const res: { data: ApiComplaint[]; page: PageInfo } = await api.getPage<ApiComplaint>(
      `/groups/${groupId}/complaints`,
      { status, limit: 100, cursor },
    );
    rows.push(...res.data);
    if (!res.page.hasMore || !res.page.nextCursor) break;
    cursor = res.page.nextCursor;
  }
  return rows;
}

export const createComplaint = (groupId: number, transactionId: number, message: string, idempotencyKey?: string) =>
  api.post<ApiComplaint>(`/groups/${groupId}/transactions/${transactionId}/complaints`, { message }, { idempotencyKey });

export const decideComplaint = (
  groupId: number,
  complaintId: number,
  decision: "ACCEPTED" | "REJECTED",
  reason?: string,
  correction?: ComplaintCorrection | null,
  idempotencyKey?: string,
) =>
  api.post<ApiComplaint>(
    `/groups/${groupId}/complaints/${complaintId}/decision`,
    { decision, ...(reason ? { reason } : {}), ...(correction ? { correction } : {}) },
    { idempotencyKey },
  );
