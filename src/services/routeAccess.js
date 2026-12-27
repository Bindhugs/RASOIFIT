const PUBLIC_ROUTES = new Set(["home", "login", "register", "forgot-password", "reset-password"]);

export function resolveSessionRoute(route, hasValidSession) {
  const value = typeof route === "string" && route ? route : "home";
  if (!hasValidSession) return PUBLIC_ROUTES.has(value) ? value : "home";
  return value === "home" ? "dashboard" : value;
}
