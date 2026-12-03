import { api } from "./client";
import type { NotificationType } from "@/types/api";

export type ApiNotification = {
  id: number;
  type: NotificationType | string;
  groupId: number | null;
  payload: Record<string, unknown> | null;
  readAt: string | null;
  createdAt: string;
};

export async function listNotifications(): Promise<ApiNotification[]> {
  const { data } = await api.getPage<ApiNotification>("/notifications", { limit: 50 });
  return data;
}

export async function getUnreadCount(): Promise<number> {
  const result = await api.get<{ count: number }>("/notifications/unread-count");
  return result?.count ?? 0;
}

export const markNotificationRead = (id: number) => api.post<void>(`/notifications/${id}/read`);
export const markAllNotificationsRead = () => api.post<void>("/notifications/read-all");
