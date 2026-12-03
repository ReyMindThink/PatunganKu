const BASE_URL = import.meta.env.VITE_API_URL ?? "http://localhost:4000";
const STORAGE_KEY = "patunganku.session";

type Session = { accessToken: string; refreshToken: string | null };
export type FieldError = { field: string; message: string };
export type PageInfo = { nextCursor: string | null; hasMore: boolean };

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public errors: FieldError[] = [],
  ) {
    super(message);
  }
}

// --- sesi ---
export function getSession(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}
export function setSession(s: Session) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
}
export function clearSession() {
  localStorage.removeItem(STORAGE_KEY);
}

let onUnauthorized: () => void = () => {};
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

// --- refresh token (satu proses saja pada satu waktu) ---
let refreshing: Promise<boolean> | null = null;
function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    const s = getSession();
    if (!s?.refreshToken) return false;
    const res = await fetch(`${BASE_URL}/api/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: s.refreshToken }),
    });
    if (!res.ok) return false;
    const { data } = await res.json();
    setSession({
      accessToken: data.accessToken,
      refreshToken: data.refreshToken ?? s.refreshToken,
    });
    return true;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

// --- permintaan dasar ---
type Options = {
  method?: string;
  body?: unknown; // objek -> JSON, FormData -> multipart
  query?: Record<string, string | number | undefined>;
  idempotencyKey?: string; // pakai ulang saat retry niat yang sama
  auth?: boolean;
};

async function raw(path: string, opts: Options = {}, retry = true): Promise<Response> {
  const { method = "GET", body, query, idempotencyKey, auth = true } = opts;
  const url = new URL(`${BASE_URL}/api${path}`, window.location.origin); // VITE_API_URL kosong = satu alamat dengan web
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined) url.searchParams.set(k, String(v));
  }

  const headers: Record<string, string> = {};
  const session = getSession();
  if (auth && session) headers.Authorization = `Bearer ${session.accessToken}`;

  const isWrite = method !== "GET" && method !== "HEAD";
  if (isWrite && !path.startsWith("/auth/")) {
    headers["Idempotency-Key"] = idempotencyKey ?? crypto.randomUUID();
  }

  let payload: BodyInit | undefined;
  if (body instanceof FormData) {
    payload = body; // jangan set Content-Type, browser yang mengisi boundary
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  const res = await fetch(url, { method, headers, body: payload });

  if (res.status === 401 && auth && retry && (await refreshSession())) {
    return raw(path, opts, false);
  }
  if (res.status === 401 && auth) {
    clearSession();
    onUnauthorized();
  }
  if (!res.ok) {
    let p: { code?: string; detail?: string; title?: string; errors?: FieldError[] } = {};
    try {
      p = await res.json();
    } catch {
      /* respons bukan JSON */
    }
    throw new ApiError(
      res.status,
      p.code ?? "unknown",
      p.detail ?? p.title ?? `Permintaan gagal (${res.status})`,
      p.errors ?? [],
    );
  }
  return res;
}

async function json(path: string, opts?: Options) {
  const res = await raw(path, opts);
  return res.status === 204 ? undefined : await res.json();
}

export const api = {
  get: async <T>(path: string, query?: Options["query"]): Promise<T> =>
    (await json(path, { query }))?.data,

  // untuk daftar berkursor: { data, page }
  getPage: async <T>(path: string, query?: Options["query"]): Promise<{ data: T[]; page: PageInfo }> =>
    json(path, { query }),

  post: async <T>(path: string, body?: unknown, o?: Pick<Options, "idempotencyKey" | "auth">): Promise<T> =>
    (await json(path, { method: "POST", body, ...o }))?.data,

  put: async <T>(path: string, body?: unknown, o?: Pick<Options, "idempotencyKey">): Promise<T> =>
    (await json(path, { method: "PUT", body, ...o }))?.data,

  patch: async <T>(path: string, body?: unknown, o?: Pick<Options, "idempotencyKey">): Promise<T> =>
    (await json(path, { method: "PATCH", body, ...o }))?.data,

  del: async <T = void>(path: string, o?: Pick<Options, "idempotencyKey">): Promise<T> =>
    (await json(path, { method: "DELETE", ...o }))?.data,

  // gambar butuh header Authorization, jadi tidak bisa lewat <img src>
  // panggil URL.revokeObjectURL(hasil) saat komponen dilepas
  blobUrl: async (path: string): Promise<string> =>
    URL.createObjectURL(await (await raw(path)).blob()),
};