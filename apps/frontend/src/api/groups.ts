import { api } from "./client";
import type { Group } from "@/types";
import type { GroupCreated, GroupSummary, JoinResult } from "@/types/api";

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

export async function createGroup(name: string, idempotencyKey?: string) {
  const created = await api.post<GroupCreated>("/groups", { name }, { idempotencyKey });
  return { group: toGroup({ ...created, balance: 0 }), code: created.code };
}
export const joinGroup = (code: string, idempotencyKey?: string) =>
  api.post<JoinResult>("/groups/join", { code }, { idempotencyKey });
