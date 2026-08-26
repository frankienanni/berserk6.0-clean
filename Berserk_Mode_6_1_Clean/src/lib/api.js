const TOKEN_KEY = "berserk-access-token";

export function getToken() {
  return sessionStorage.getItem(TOKEN_KEY) || "";
}

export function setToken(token) {
  if (token) sessionStorage.setItem(TOKEN_KEY, token);
  else sessionStorage.removeItem(TOKEN_KEY);
}

export function ensureToken() {
  let token = getToken();
  if (!token) {
    token = window.prompt("Enter your private Berserk access token") || "";
    if (token) setToken(token.trim());
  }
  return token.trim();
}

export async function apiFetch(path, options = {}, { retryAuth = true, timeoutMs = 30000 } = {}) {
  const headers = new Headers(options.headers || {});
  const token = ensureToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(path, { ...options, headers, signal: controller.signal });
    if (response.status === 401 && retryAuth) {
      setToken("");
      return apiFetch(path, options, { retryAuth: false, timeoutMs });
    }
    return response;
  } finally {
    clearTimeout(timer);
  }
}

export async function readJson(response, fallbackMessage) {
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || data?.message || fallbackMessage || `HTTP ${response.status}`);
  return data;
}

export async function apiJson(path, options = {}, settings = {}) {
  const response = await apiFetch(path, options, settings);
  return readJson(response, `Request failed (${response.status})`);
}
