import { isSessionTokenExpired } from "./sessionToken.js";

const API_BASE = import.meta.env?.VITE_API_BASE_URL || "/api";
let expiredSessionDetected = false;
let unauthorizedEventSent = false;

function notifyUnauthorized() {
  if (unauthorizedEventSent || typeof window === "undefined") return;
  unauthorizedEventSent = true;
  window.dispatchEvent(new Event("rasoifit:unauthorized"));
}

export function getToken() {
  const token = localStorage.getItem("rasoifit-token");
  if (token && token.split(".").length !== 3) {
    clearSession();
    return null;
  }
  if (token && isSessionTokenExpired(token)) {
    expiredSessionDetected = true;
    clearSession();
    notifyUnauthorized();
    return null;
  }
  return token;
}

export function consumeExpiredSessionFlag() {
  const expired = expiredSessionDetected;
  expiredSessionDetected = false;
  return expired;
}

export function setSession(token, user) {
  if (typeof token !== "string" || token.split(".").length !== 3 || !user?.id) {
    throw new Error("The server returned an invalid login response.");
  }
  localStorage.setItem("rasoifit-token", token);
  localStorage.setItem("rasoifit-user", JSON.stringify(user));
  expiredSessionDetected = false;
  unauthorizedEventSent = false;
}

export function clearSession() {
  localStorage.removeItem("rasoifit-token");
  localStorage.removeItem("rasoifit-user");
}

function getStoredLanguage() {
  try {
    const userId = JSON.parse(localStorage.getItem("rasoifit-user") || "null")?.id;
    return userId ? localStorage.getItem(`rasoifit-language-${userId}`) || "en" : "en";
  } catch {
    return "en";
  }
}

export async function api(path, options = {}) {
  const token = getToken();
  const expiredSession = !token && consumeExpiredSessionFlag();
  if (expiredSession && !path.startsWith("/auth/")) {
    const error = new Error("Your session has expired. Please log in again.");
    error.status = 401;
    throw error;
  }
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        "Accept-Language": getStoredLanguage(),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });
  } catch {
    const error = new Error("Unable to reach the RASOIFIT API. Confirm the backend is running and try again.");
    error.kind = "network";
    throw error;
  }
  if (response.status === 401 && token && !unauthorizedEventSent) {
    clearSession();
    notifyUnauthorized();
  }
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    throw new Error("Unable to reach the RASOIFIT API. Confirm the backend is running and try again.");
  }
  const data = await response.json().catch(() => {
    throw new Error("The server returned an unreadable response.");
  });
  if (data.success === false || !response.ok) {
    const error = new Error(data.message || "Request failed.");
    error.status = response.status;
    throw error;
  }
  return data;
}
