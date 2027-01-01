const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
export const API_URL = `${RAW_API_BASE}/api`;
export const PUBLIC_APP_URL = (import.meta.env.VITE_PUBLIC_APP_URL || window.location.origin).replace(/\/+$/, "");

const TOKEN_KEY = "meditrack_access_token";
const REFRESH_KEY = "meditrack_refresh_token";

export function getAccessToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setTokens(access, refresh) {
  if (access) localStorage.setItem(TOKEN_KEY, access);
  if (refresh) localStorage.setItem(REFRESH_KEY, refresh);
}

export function clearTokens() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

async function tryRefreshToken() {
  const refresh = localStorage.getItem(REFRESH_KEY);
  if (!refresh) return null;
  try {
    const resp = await fetch(`${API_URL}/auth/refresh/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh }),
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    if (data.access) {
      setTokens(data.access, data.refresh);
      return data.access;
    }
    return null;
  } catch {
    return null;
  }
}

export async function apiRequest(path, options = {}, { auth = true } = {}) {
  const { method = "GET", body, headers = {}, isFormData = false } = options;
  const makeHeaders = (token) => {
    const h = { ...headers };
    if (!isFormData) h["Content-Type"] = "application/json";
    if (auth && token) h.Authorization = `Bearer ${token}`;
    return h;
  };

  let token = auth ? getAccessToken() : null;
  const reqBody = body ? (isFormData ? body : JSON.stringify(body)) : undefined;

  let resp = await fetch(`${API_URL}${path}`, {
    method,
    headers: makeHeaders(token),
    body: reqBody,
  });

  if (resp.status === 401 && auth) {
    const refreshed = await tryRefreshToken();
    if (refreshed) {
      resp = await fetch(`${API_URL}${path}`, {
        method,
        headers: makeHeaders(refreshed),
        body: reqBody,
      });
    }
  }

  if (resp.status === 204) return null;

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const message =
      data.detail ||
      (typeof data === "object"
        ? Object.values(data).flat().join(" ")
        : "Request failed.");
    const error = new Error(message || `Request failed (${resp.status})`);
    error.status = resp.status;
    error.data = data;
    throw error;
  }
  return data;
}

export async function downloadHealthSummaryPdf(patientId = null) {
  const token = getAccessToken();
  const query = patientId ? `?patient_id=${encodeURIComponent(patientId)}` : "";
  const resp = await fetch(`${API_URL}/reports/health-summary.pdf/${query}`, {
    method: "GET",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!resp.ok) {
    throw new Error(`Could not generate PDF (${resp.status}).`);
  }
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `meditrack-health-summary-${new Date().toISOString().slice(0, 10)}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
