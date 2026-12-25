const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api";

export function getToken() {
  const token = localStorage.getItem("rasoifit-token");
  if (token && token.split(".").length !== 3) {
    clearSession();
    return null;
  }
  return token;
}

export function setSession(token, user) {
  if (typeof token !== "string" || token.split(".").length !== 3 || !user?.id) {
    throw new Error("The server returned an invalid login response.");
  }
  localStorage.setItem("rasoifit-token", token);
  localStorage.setItem("rasoifit-user", JSON.stringify(user));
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
    throw new Error("Unable to reach the RASOIFIT API. Confirm the backend is running and try again.");
  }
  if (response.status === 401 && token) {
    clearSession();
    window.dispatchEvent(new Event("rasoifit:unauthorized"));
  }
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    throw new Error("Unable to reach the RASOIFIT API. Confirm the backend is running and try again.");
  }
  const data = await response.json().catch(() => {
    throw new Error("The server returned an unreadable response.");
  });
  if (data.success === false) throw new Error(data.message || "Request failed.");
  if (!response.ok) throw new Error(data.message || "Request failed.");
  return data;
}
