import { api } from "./client";
import type { Group } from "@/types";
import type {
  GroupBalances,
  GroupCreated,
  GroupDebts,
  GroupDetail,
  GroupMemberRow,
  GroupSummary,
  GroupTasks,
  JoinResult,
} from "@/types/api";

function toGroup(g: Pick<GroupSummary, "id" | "name" | "myRole" | "memberCount" | "balance">): Group {
  return {
    id: g.id,
    name: g.name,
    members: `${g.memberCount} anggota`,
    memberList: [], // diisi dari GET G/members di langkah detail grup
    balance: g.balance,
    role: g.myRole,
    pendingTasks: 0, // diisi dari GET G/tasks di langkah detail grup
    createdMonth: new Date().getMonth(),
  };
}

export async function listGroups(): Promise<Group[]> {
  const rows = await api.get<GroupSummary[]>("/groups");
  return rows.filter((row) => row.membership === "ACTIVE").map(toGroup);
}

export async function listGroupsWithTasks(): Promise<Group[]> {
  const groups = await listGroups();
  const results = await Promise.allSettled(groups.map((g) => getTasks(g.id)));
  return groups.map((g, i) => {
    const r = results[i];
    if (r.status !== "fulfilled") return g;
    const t = r.value;
    const pendingTasks =
      t.approvalsToVote + t.transactionsAwaitingAdmin + t.complaintsOpen + t.incomingPayments.pending;
    return { ...g, pendingTasks };
  });
}

export async function createGroup(name: string, idempotencyKey?: string) {
  const created = await api.post<GroupCreated>("/groups", { name }, { idempotencyKey });
  return { group: toGroup({ ...created, balance: 0 }), code: created.code };
}
export const joinGroup = (code: string, idempotencyKey?: string) =>
  api.post<JoinResult>("/groups/join", { code }, { idempotencyKey });

export const getGroup = (id: number) => api.get<GroupDetail>(`/groups/${id}`);
export const listMembers = (id: number) => api.get<GroupMemberRow[]>(`/groups/${id}/members`);
export const getTasks = (id: number) => api.get<GroupTasks>(`/groups/${id}/tasks`);
export const getBalances = (id: number) => api.get<GroupBalances>(`/groups/${id}/balances`);
export const getDebts = (id: number) => api.get<GroupDebts>(`/groups/${id}/debts`);

export const renameGroup = (id: number, name: string) =>
  api.patch<unknown>(`/groups/${id}`, { name });
export const setMemberRole = (id: number, userId: number, role: "ADMIN" | "MEMBER") =>
  api.put<unknown>(`/groups/${id}/members/${userId}/role`, { role });

export const removeGroupMember = (id: number, userId: number, reason?: string) =>
  api.post<unknown>(`/groups/${id}/members/${userId}/remove`, reason ? { reason } : {});
export const leaveGroup = (id: number) => api.post<unknown>(`/groups/${id}/leave`);
export const transferGroupOwnership = (id: number, userId: number) =>
  api.post<unknown>(`/groups/${id}/ownership/transfer`, { toUserId: userId });
