import { api } from "./client";
import type { PageInfo } from "./client";
import type { ApprovalVote, UserRef } from "@/types/api";

export type ApiApproval = {
  id: number;
  groupId: number;
  subjectType: string;
  subjectId: number;
  rule: string;
  status: string;
  required: number;
  eligibleCount: number;
  approveCount: number;
  rejectCount: number;
  myVote: ApprovalVote | null;
  canVote: boolean;
  requestedBy: UserRef;
  decidedBy: UserRef | null;
  subject: {
    transactionId: number;
    description: string;
    amount: number;
    mode: string;
    receiptStatus: string;
  } | null;
  expiresAt: string;
  decidedAt: string | null;
  createdAt: string;
};

export async function listApprovals(groupId: number, status?: string) {
  const rows: ApiApproval[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 5; i++) {
    const res: { data: ApiApproval[]; page: PageInfo } = await api.getPage<ApiApproval>(
      `/groups/${groupId}/approvals`,
      { status, limit: 100, cursor },
    );
    rows.push(...res.data);
    if (!res.page.hasMore || !res.page.nextCursor) break;
    cursor = res.page.nextCursor;
  }
  return rows;
}

export const voteApproval = (groupId: number, approvalId: number, vote: ApprovalVote, idempotencyKey?: string) =>
  api.post<ApiApproval>(`/groups/${groupId}/approvals/${approvalId}/votes`, { vote }, { idempotencyKey });
