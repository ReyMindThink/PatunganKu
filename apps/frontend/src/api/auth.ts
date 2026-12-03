import { api, clearSession, setSession } from "./client";
import type { ApiUser, AuthResult } from "@/types/api";

function saveSession(result: AuthResult): ApiUser {
  setSession({ accessToken: result.accessToken, refreshToken: result.refreshToken });
  return result.user;
}

export async function register(input: { name: string; email: string; password: string }) {
  return saveSession(await api.post<AuthResult>("/auth/register", input, { auth: false }));
}

export async function login(input: { email: string; password: string }) {
  return saveSession(await api.post<AuthResult>("/auth/login", input, { auth: false }));
}

export async function logout() {
  try {
    await api.post("/auth/logout");
  } catch {
    // tetap keluar di sisi klien walau server menolak
  } finally {
    clearSession();
  }
}