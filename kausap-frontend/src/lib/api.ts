const BACKEND_URL = import.meta.env.VITE_API_BASE_URL || "";
const API_BASE = BACKEND_URL ? `${BACKEND_URL}/api` : "/api";

export function resolveAssetUrl(url: string): string {
  return url.startsWith("/") && BACKEND_URL ? `${BACKEND_URL}${url}` : url;
}

// The session is an HttpOnly cookie the browser attaches itself. A token left in
// localStorage by an older version is still sent until the user logs out.
// Bumped on every login so a slow request from the previous session can't
// log the new one out when its 401 finally arrives.
let sessionGeneration = 0;
export const markNewSession = () => {
  sessionGeneration += 1;
};

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export interface ApiOptions extends Omit<RequestInit, "headers"> {
  headers?: Record<string, string>;
  /** Sent as Idempotency-Key so the server runs a retried request only once. */
  idempotencyKey?: string;
}

export async function apiFetch<T = any>(endpoint: string, options: ApiOptions = {}): Promise<T> {
  const { idempotencyKey, ...init } = options;
  const token = localStorage.getItem("kausap_token");
  const generation = sessionGeneration;

  const headers: Record<string, string> = { ...(init.headers || {}) };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  if (idempotencyKey) {
    headers["Idempotency-Key"] = idempotencyKey;
  }

  // Do not set Content-Type if sending FormData (browser handles multipart boundary)
  if (!(init.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(`${API_BASE}${endpoint}`, {
    ...init,
    headers,
    credentials: "include",
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const message = data.error || `Error ${res.status}: Failed to process request`;
    const err = new ApiError(message, res.status, data.code);

    // A 401 only means "the session is dead" if we thought we had one and no
    // newer login has happened since this request started.
    if (
      res.status === 401 &&
      localStorage.getItem("kausap_user") &&
      generation === sessionGeneration
    ) {
      window.dispatchEvent(new Event("kausap_auth_expired"));
    }

    throw err;
  }

  return data as T;
}
