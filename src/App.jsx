import { useCallback, useEffect, useRef, useState } from "react";
import { api, clearSession, consumeExpiredSessionFlag, getToken, setSession } from "./services/api";
import { languageNames, useTranslation } from "./i18n";
import { buildCalendarDays, buildFamilyCalendarDays, getUnavailableRecommendationError, orderMealsByType, PLANNED_MEAL_TYPES } from "./services/mealPlanCalendar";
import NutritionAnalysisWorkspace from "./components/NutritionAnalysisWorkspace";
import PhotoNutritionResults from "./components/PhotoNutritionResults";
import ProgressBar from "./components/ProgressBar";
import useProgress from "./hooks/useProgress";
import { MAX_MANUAL_FOODS, addManualFoodEntry, editManualFoodEntry, normalizeManualFoodNames, removeManualFoodEntry, shouldOfferManualFoodEntry } from "./services/manualFoodEntries";
import { optimizeFoodImage } from "./services/optimizeFoodImage";
import { friendlyNutritionMessage } from "./services/nutritionMessages";
import { getHomeFoodBowl } from "./services/homeFoodBowl";
import { foodSwaps, getLocalizedFoodSwap } from "./services/foodSwaps";
import { isFoodSwapEligible } from "./services/healthySwapEligibility";
import { getAssistantGreeting } from "./services/assistantGreeting";
import { summarizeNutritionRecords } from "./services/nutritionSummary";
import { buildDashboardNutrition } from "./services/dashboardNutrition";
import { buildMealHistoryDiary, getMealHistoryPersonSlot } from "./services/mealHistoryDiary";
import { getAssistantConversationKey, readAssistantConversation, saveAssistantConversation, sanitizeAssistantReply } from "./services/assistantConversation";
import { resolveSessionRoute } from "./services/routeAccess";
import "./App.css";

const navItems = [
  ["dashboard", "Dashboard", "dashboard"],
  ["planner", "Food planner", "calendar"],
  ["nutrition", "Nutrition", "chart"],
  ["swaps", "Healthy food swaps", "meal"],
  ["history", "Meal history", "clock"],
  ["family", "Family", "users"],
  ["family-meals", "Family meals", "calendar"],
  ["assistant", "Food assistant", "message"],
  ["profile", "My profile", "user"],
  ["settings", "Settings", "sliders"],
];

function mealTypeLabel(mealType, translate) {
  return translate(mealType === "snacks" ? "Snack" : mealType);
}

const DIETARY_TYPES = ["Vegetarian", "Non-vegetarian", "Vegan", "Eggetarian", "No specific preference"];
const FAMILY_DIETARY_PREFERENCES = [
  "Vegetarian",
  "Non-vegetarian",
  "Eggetarian",
  "Vegan",
  "Jain",
  "No specific preference",
  "Custom",
];
const HEALTH_GOALS = [
  "Weight loss",
  "Weight gain",
  "Maintain weight",
  "Muscle building",
  "Healthy lifestyle",
  "Manage dietary requirements",
  "Custom",
];
const LIVING_ARRANGEMENTS = ["PG", "Hostel", "Home", "Living alone"];
const GUEST_DIETARY_PREFERENCE_KEY = "rasoifit-home-dietary-preference";

function getGuestDietaryPreference() {
  try {
    const preference = sessionStorage.getItem(GUEST_DIETARY_PREFERENCE_KEY);
    return DIETARY_TYPES.includes(preference) ? preference : "Vegetarian";
  } catch {
    return "Vegetarian";
  }
}

function getInitialDietaryPreference() {
  return getToken() ? "Vegetarian" : getGuestDietaryPreference();
}

function foodThemeFor(dietaryType) {
  if (dietaryType === "Non-vegetarian") return "non-vegetarian";
  if (dietaryType === "Eggetarian") return "eggetarian";
  if (dietaryType === "Vegan") return "vegan";
  return "vegetarian";
}

function commaSeparatedValues(value) {
  return value.split(",").map(item => item.trim()).filter(Boolean);
}

function RequiredIndicator() {
  const { t } = useTranslation();
  return <><span className="required-marker" aria-hidden="true"> *</span><span className="sr-only"> {t("required")}</span></>;
}

function FormField({ id, label, required = false, error, children }) {
  const { t } = useTranslation();
  return (
    <div className={`form-field${error ? " has-error" : ""}`}>
      <label className="form-field__label" htmlFor={id}>{t(label)}{required && <RequiredIndicator />}</label>
      {children}
      {error && <span className="field-error" id={`${id}-error`} role="alert">{t(error)}</span>}
    </div>
  );
}

function DietaryPreferenceSelector({ value, onChange, className = "", disabled = false }) {
  const { t } = useTranslation();
  return (
    <fieldset className={`food-preference-switch ${className}`.trim()} disabled={disabled}>
      <legend>{t("Dietary type")}</legend>
      <div className="food-preference-switch__options">
        {DIETARY_TYPES.map(option => (
          <button
            key={option}
            type="button"
            className={value === option ? "active" : ""}
            aria-pressed={value === option}
            onClick={() => onChange(option)}
          >
            {t(option)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

const iconShapes = {
  dashboard: <><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="5" rx="1.5" /><rect x="13" y="10" width="8" height="11" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M8 3v4M16 3v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01" /></>,
  leaf: <><path d="M20.5 3.5C11 3.5 5 6.8 5 13a5 5 0 0 0 5 5c6.2 0 9.5-6 10.5-14.5Z" /><path d="M3.5 21c2.6-5.2 6.5-8.6 12-11" /></>,
  chart: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /><path d="m3 7 6-4 6 8 6-5" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
  message: <><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z" /><path d="M8 12h8M8 9h5" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  sliders: <><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M2 14h4M10 8h4M18 16h4" /></>,
  wallet: <><rect x="3" y="5" width="18" height="15" rx="2" /><path d="M3 8V6a2 2 0 0 1 2-2h13M16 14h.01" /><path d="M16 11h5v6h-5a3 3 0 0 1 0-6Z" /></>,
  target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>,
  meal: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="5.5" /><path d="M3 3v5a2 2 0 0 0 4 0V3M5 3v4M19 3v7M19 3c-1.5 1-2 2.4-2 4v3h2M19 10v11" /></>,
  trash: <><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5" /></>,
  arrowRight: <><path d="M4 12h15M13 6l6 6-6 6" /></>,
  close: <><path d="m6 6 12 12M18 6 6 18" /></>,
};

function Icon({ name, size = 20, className = "" }) {
  return (
    <svg
      className={`line-icon ${className}`.trim()}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {iconShapes[name]}
    </svg>
  );
}

function Notice({ notice }) {
  const { t } = useTranslation();
  if (!notice) return null;
  const text = notice.rawText || t(notice.text);
  return <div className={`notice ${notice.type || "success"}`} role={notice.type === "error" ? "alert" : "status"}>{text}</div>;
}

function App() {
  const routeFromHash = () => location.hash.slice(1).split("?")[0] || "home";
  const [route, setRoute] = useState(() => resolveSessionRoute(routeFromHash(), Boolean(getToken())));
  const [token, setToken] = useState(() => getToken());
  const [sessionExpired, setSessionExpired] = useState(() => consumeExpiredSessionFlag());
  const [theme, setTheme] = useState(() => localStorage.getItem("rasoifit-theme") || "light");
  const [dietaryType, setDietaryType] = useState(getInitialDietaryPreference);
  const [householdMode, setHouseholdMode] = useState("Single mode");
  const [householdModeReady, setHouseholdModeReady] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [settingsLoadError, setSettingsLoadError] = useState(null);
  const [dietaryLoadError, setDietaryLoadError] = useState(null);
  const [dietarySaveError, setDietarySaveError] = useState(null);
  const dietarySaveQueue = useRef(Promise.resolve());
  const dietarySaveSequence = useRef(0);
  const [dietaryReady, setDietaryReady] = useState(false);
  const setLoadedDietaryType = useCallback(value => {
    setDietaryType(value);
  }, []);
  const clearDietarySaveError = useCallback(() => setDietarySaveError(null), []);
  const { t, setLanguage } = useTranslation();
  const foodTheme = foodThemeFor(dietaryType);
  const appErrors = [...new Set([settingsLoadError, dietaryLoadError, dietarySaveError].filter(Boolean))];

  useEffect(() => {
    const onHash = () => {
      const nextRoute = resolveSessionRoute(routeFromHash(), Boolean(getToken()));
      if (nextRoute !== routeFromHash()) location.hash = nextRoute;
      setRoute(nextRoute);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    function onUnauthorized() {
      clearSession();
      setToken(null);
      setSessionExpired(true);
      setDietaryType("Vegetarian");
      setHouseholdMode("Single mode");
      setHouseholdModeReady(false);
      dietarySaveSequence.current += 1;
      setDietaryLoadError(null);
      setDietarySaveError(null);
      setDietaryReady(false);
      setRoute("login");
      if (location.hash !== "#login") location.hash = "login";
    }

    window.addEventListener("rasoifit:unauthorized", onUnauthorized);
    function onStorage(event) {
      if (event.key !== "rasoifit-token" || event.newValue !== null) return;
      setToken(null);
      setSessionExpired(true);
      setRoute("login");
      if (location.hash !== "#login") location.hash = "login";
    }
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("rasoifit:unauthorized", onUnauthorized);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("rasoifit-theme", theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.foodTheme = foodTheme;
  }, [foodTheme]);

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    api("/app/settings").then(({ settings }) => {
      if (!active) return;
      setSettingsLoadError(null);
      setTheme(settings.theme || "light");
      setLanguage(settings.language || "en");
    }).catch(error => {
      if (active) setSettingsLoadError(error.message);
    });
    return () => { active = false; };
  }, [token, setLanguage]);

  useEffect(() => {
    if (!token) {
      return undefined;
    }
    let active = true;
    api("/profile").then(({ profile }) => {
      if (!active) return;
      const savedDietaryType = profile.dietary_type || "Vegetarian";
      setDietaryType(savedDietaryType);
      setHouseholdMode(profile.living_mode === "Family mode" || profile.living_arrangement === "With family" ? "Family mode" : "Single mode");
      setDietaryLoadError(null);
    }).catch(error => {
      if (!active) return;
      setHouseholdMode("Single mode");
      if (error.message.startsWith("Profile not found.")) {
        setDietaryLoadError(null);
      } else {
        setDietaryLoadError(error.message);
      }
    }).finally(() => {
      if (active) {
        setHouseholdModeReady(true);
        setDietaryReady(true);
      }
    });
    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    if (!token || !householdModeReady || householdMode === "Family mode") return;
    if (route === "family" || route === "family-meals") {
      go("dashboard");
    }
  }, [token, route, householdMode, householdModeReady]);

  function changeDietaryType(value) {
    setDietaryType(value);
    setDietarySaveError(null);
    if (!token || !DIETARY_TYPES.includes(value)) return;

    const requestToken = getToken();
    if (!requestToken) return;
    const requestId = ++dietarySaveSequence.current;
    dietarySaveQueue.current = dietarySaveQueue.current
      .then(async () => {
        if (getToken() !== requestToken) return false;
        await api("/profile/dietary-type", {
          method: "PATCH",
          body: JSON.stringify({ dietaryType: value }),
        });
        return true;
      })
      .then(saved => {
        if (!saved || requestId !== dietarySaveSequence.current) return;
        setDietarySaveError(null);
      })
      .catch(error => {
        if (requestId !== dietarySaveSequence.current) return;
        setDietarySaveError(error.message);
      });
  }

  function changeGuestDietaryType(value) {
    setDietaryType(value);
    if (!token && DIETARY_TYPES.includes(value)) {
      try {
        sessionStorage.setItem(GUEST_DIETARY_PREFERENCE_KEY, value);
      } catch {
        // The vegetarian default remains available if browser storage is disabled.
      }
    }
  }

  function go(name) {
    location.hash = name;
  }

  function toggleTheme() {
    const nextTheme = theme === "light" ? "dark" : "light";
    setTheme(nextTheme);
    if (token) {
      api("/app/settings", { method: "PUT", body: JSON.stringify({ theme: nextTheme }) }).catch(() => {});
    }
  }

  function logout() {
    clearSession();
    setToken(null);
    setSessionExpired(false);
    setDietaryType("Vegetarian");
    setHouseholdMode("Single mode");
    setHouseholdModeReady(false);
    dietarySaveSequence.current += 1;
    setDietaryLoadError(null);
    setDietarySaveError(null);
    setDietaryReady(false);
    setLanguage("en");
    setMobileNavOpen(false);
    go("home");
  }

  if (!token) {
    if (["auth", "login", "register", "forgot-password", "reset-password"].includes(route)) {
      const mode = route === "login" ? "login" : ["auth", "register"].includes(route) ? "register" : route;
      if (mode === "forgot-password") return <ForgotPasswordPage go={go} />;
      if (mode === "reset-password") return <ResetPasswordPage go={go} />;
      return <AuthPage mode={mode} go={go} sessionExpired={sessionExpired} onAuth={(t, u) => { setSession(t, u); setSessionExpired(false); setLanguage("en"); setToken(t); go(mode === "register" ? "onboarding" : "dashboard"); }} />;
    }
  } else if (route === "onboarding") {
    return (
      <div className="onboarding-shell">
        <header className="landing-nav">
          <button className="brand" aria-label="RASOIFIT" onClick={() => go("dashboard")}><img src="/logo.png" alt="" /></button>
          <div>
            <button className="theme-toggle" onClick={toggleTheme} aria-label={t("Toggle theme")}>{t(theme === "light" ? "Dark mode" : "Light mode")}</button>
            <button className="secondary" onClick={logout}>{t("Log out")}</button>
          </div>
        </header>
        <ProfilePage
          onDone={() => go("dashboard")}
          onHouseholdModeChange={setHouseholdMode}
          dietaryType={dietaryType}
          onDietaryTypeChange={setLoadedDietaryType}
          dietaryReady={dietaryReady}
          onDietaryPreferenceSaved={clearDietarySaveError}
        />
      </div>
    );
  }

  if (!token) {
    if (sessionExpired) return <AuthPage mode="login" go={go} sessionExpired onAuth={(t, u) => { setSession(t, u); setSessionExpired(false); setToken(t); go("dashboard"); }} />;
    return (
        <LandingPage
        go={go}
        theme={theme}
        setTheme={setTheme}
        dietaryType={dietaryType}
          setDietaryType={changeGuestDietaryType}
      />
    );
  }

  return (
    <div className="app-shell">
      {mobileNavOpen && <button className="nav-backdrop" aria-label={t("Close navigation")} onClick={() => setMobileNavOpen(false)} />}
      <aside className={`sidebar ${mobileNavOpen ? "open" : ""}`}>
        <button className="brand" aria-label="RASOIFIT" onClick={() => go("dashboard")}><img src="/logo.png" alt="" /></button>
        <nav>
        {navItems.filter(([key]) => {
          const familyMode = householdModeReady && householdMode === "Family mode";
          if (["planner", "history"].includes(key)) return householdModeReady && !familyMode;
          if (["family", "family-meals"].includes(key)) return familyMode;
          return true;
        }).map(([key, label, icon]) => <button key={key} className={route === key ? "active" : ""} onClick={() => { go(key); setMobileNavOpen(false); }}><Icon name={icon} className="nav-icon" /><span>{t(label)}</span></button>)}
        </nav>
        <button className="logout" onClick={logout}>{t("Log out")}</button>
      </aside>
      <main className="main-content">
        <header className="topbar">
          <button className="mobile-menu" onClick={() => setMobileNavOpen(!mobileNavOpen)} aria-label={t(mobileNavOpen ? "Close menu" : "Open menu")} aria-expanded={mobileNavOpen}>
            <span /><span /><span />
          </button>
          <div className="topbar-actions">
            <button className="food-theme-chip" type="button" onClick={() => go("profile")} aria-label={t("Dietary type")}>
              <img src={getHomeFoodBowl(dietaryType).src} alt="" />
              <span>{t(dietaryType)}</span>
            </button>
            <button className="theme-toggle" onClick={toggleTheme} aria-label={t("Toggle theme")}>{t(theme === "light" ? "Dark mode" : "Light mode")}</button>
          </div>
        </header>
        {appErrors.map(error => <Notice key={error} notice={{ type: "error", text: error }} />)}
        {route === "dashboard" && <DashboardPage go={go} livingMode={householdMode} />}
        {route === "planner" && householdModeReady && householdMode !== "Family mode" && <PlannerPage dietaryType={dietaryType} dietaryReady={dietaryReady} />}
        {route === "planner" && householdModeReady && householdMode === "Family mode" && <div className="card empty-state">{t("Food Planner is available in Single Mode. Use Family Meals to plan for your household.")}<button type="button" className="primary" onClick={() => go("family-meals")}>{t("Open Family Meals")}</button></div>}
        <div key={token} hidden={route !== "nutrition"}>
          <NutritionPage appErrors={appErrors} active={route === "nutrition"} />
        </div>
        {route === "swaps" && <HealthySwapsPage />}
        {route === "history" && householdModeReady && householdMode !== "Family mode" && <HistoryPage dietaryType={dietaryType} dietaryReady={dietaryReady} />}
        {route === "history" && householdModeReady && householdMode === "Family mode" && <div className="card empty-state">{t("Meal History is available in Single Mode. Use Family Meals to manage household plans.")}<button type="button" className="primary" onClick={() => go("family-meals")}>{t("Open Family Meals")}</button></div>}
        {route === "family" && householdModeReady && householdMode === "Family mode" && <FamilyPage go={go} />}
        {route === "family-meals" && householdModeReady && householdMode === "Family mode" && <FamilyMealsPage />}
        {(route === "family" || route === "family-meals") && householdModeReady && householdMode !== "Family mode" && <div className="card empty-state">{t("Family pages are available in Family Mode. Your saved family data is preserved.")}<button type="button" className="secondary" onClick={() => go("profile")}>{t("Manage household mode")}</button></div>}
        {route === "assistant" && <AssistantPage />}
        {route === "profile" && <ProfilePage dietaryType={dietaryType} onDietaryTypeChange={setLoadedDietaryType} onDietaryPreferenceChange={changeDietaryType} onHouseholdModeChange={setHouseholdMode} dietaryReady={dietaryReady} onDietaryPreferenceSaved={clearDietarySaveError} />}
        {(["planner", "history", "family", "family-meals"].includes(route)) && !householdModeReady && <div className="card empty-state" role="status">{t("Loading profile…")}</div>}
        {route === "settings" && <SettingsPage theme={theme} setTheme={setTheme} />}
        {!navItems.some(([key]) => key === route) && <DashboardPage go={go} livingMode={householdMode} />}
      </main>
    </div>
  );
}

function LandingPage({ go, theme, setTheme, dietaryType, setDietaryType }) {
  const { t } = useTranslation();
  const foodBowl = getHomeFoodBowl(dietaryType);
  const nutrients = [
    ["Proteins", "Support muscle growth and repair, tissue maintenance and recovery. Protein is found in foods such as dal, beans, dairy, eggs and fish."],
    ["Carbohydrates", "Are a main source of energy for the brain and physical activity. Whole grains, pulses, fruits and vegetables provide useful choices."],
    ["Fibre", "Supports digestion and gut health, can help meals feel satisfying, and contributes to steadier blood sugar when part of balanced meals."],
    ["Vitamins", "Help the body with immune function, growth and many normal processes. A varied diet provides different vitamins from different foods."],
    ["Minerals", "Support bones, muscles, nerves and other functions. Iron helps carry oxygen in blood; calcium is important for bones and teeth."],
  ];
  const ageGroups = [
    ["Children", "Growth needs regular meals with varied foods. Protein supports growing tissues; calcium and vitamin D support bones, and iron supports healthy blood. Offer a range of foods and age-appropriate portions."],
    ["Teenagers", "Rapid growth can increase the importance of adequate energy, protein, calcium and vitamin D. Iron needs may be higher for some teens, including those who menstruate. Regular meals help support school, activity and development."],
    ["Young adults", "Build sustainable habits with enough protein, whole grains, vegetables, fruit and calcium-rich foods. Needs vary with body size, activity, health and life stage."],
    ["Adults", "A varied eating pattern supports day-to-day energy and tissue maintenance. Include protein sources, fibre-rich foods and sources of calcium and iron according to individual needs."],
    ["Older adults", "Maintaining strength and independence becomes especially important. Adequate protein, calcium and vitamin D, regular activity, and sufficient overall food and fluids can help support health; appetite and needs may change."],
  ];
  return (
    <div className="landing">
      <nav className="landing-nav">
        <button className="brand" aria-label="RASOIFIT" onClick={() => go("home")}><img src="/logo.png" alt="" /></button>
        <div>
          <button className="theme-toggle" onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-label={t("Toggle theme")}>{t(theme === "light" ? "Dark mode" : "Light mode")}</button>
        </div>
      </nav>
      <section className="hero-section">
        <div className="hero-content">
          <p className="eyebrow">{t("Everyday nutrition, made understandable")}</p>
          <h1>{t("Understand food.")} <em>{t("Build balanced meals.")}</em></h1>
          <p className="hero-copy">{t("RASOIFIT helps you learn about nutrition, make balanced meals from everyday ingredients and explore practical food choices.")}</p>
          <p className="hero-proof">{t("Clear, approachable nutrition information for real routines — not a one-size-fits-all diet.")}</p>
          <DietaryPreferenceSelector value={dietaryType} onChange={setDietaryType} />
          <div className="landing-cta">
            <button className="primary large" onClick={() => go("register")}>{t("Create account")}</button>
            <button className="secondary" onClick={() => go("login")}>{t("Log in")}</button>
          </div>
        </div>
        <figure className="hero-bowl-frame">
          <img key={foodBowl.src} src={foodBowl.src} alt={t(foodBowl.alt)} />
        </figure>
      </section>
      <section className="learning-section" aria-labelledby="nutrients-title">
        <div className="learning-heading">
          <p className="eyebrow">{t("Nutrition basics")}</p>
          <h2 id="nutrients-title">{t("Essential nutrients, simply explained")}</h2>
          <p>{t("Different nutrients work together to support the body. A varied eating pattern is more useful than focusing on a single food.")}</p>
        </div>
        <div className="learning-grid nutrient-learning-grid">
          {nutrients.map(([title, description], index) => (
            <article className="learning-card" key={title}>
              <span className="learning-number">0{index + 1}</span>
              <h3>{t(title)}</h3>
              <p>{t(description)}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="learning-section age-learning-section" aria-labelledby="age-nutrition-title">
        <div className="learning-heading">
          <p className="eyebrow">{t("Nutrition through life")}</p>
          <h2 id="age-nutrition-title">{t("Needs can change with age")}</h2>
          <p>{t("Growth, activity, health and life stage all matter. These are general learning points, not individual nutrition prescriptions.")}</p>
        </div>
        <div className="learning-grid age-learning-grid">
          {ageGroups.map(([title, description]) => (
            <article className="learning-card" key={title}>
              <h3>{t(title)}</h3>
              <p>{t(description)}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="muscle-learning-section" aria-labelledby="muscle-maintenance-title">
        <div>
          <p className="eyebrow">{t("Strength across life")}</p>
          <h2 id="muscle-maintenance-title">{t("Muscle maintenance matters at every age")}</h2>
        </div>
        <div className="muscle-learning-copy">
          <p>{t("Muscle supports movement, everyday tasks and independence. Strength can decline with age or inactivity, so balanced nutrition and regular resistance activity are useful parts of a healthy routine.")}</p>
          <p>{t("Protein supplies building blocks for muscle repair and maintenance. Overall energy, a range of foods, rest and sleep also matter. Needs vary between people; a healthcare professional can help with individual concerns.")}</p>
        </div>
      </section>
      <section className="landing-disclaimer">
        <p>{t("RASOIFIT's nutrition information is general education. It is not medical advice, and no single eating pattern suits everyone.")}</p>
      </section>
    </div>
  );
}

function AuthPage({ mode, go, onAuth, sessionExpired = false }) {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setNotice(null);
    try {
      const data = await api(`/auth/${mode}`, { method: "POST", body: JSON.stringify({ email, password }) });
      onAuth(data.token, data.user);
    } catch (error) { setNotice({ type: "error", text: error.message }); }
    finally { setBusy(false); }
  }
  return (
    <div className="auth-page">
      <button className="brand auth-brand" aria-label="RASOIFIT" onClick={() => go("home")}><img src="/logo.png" alt="" /></button>
      <div className="auth-layout">
        <section className="auth-story">
            <p className="eyebrow">{t("A better rhythm for eating well")}</p>
            <h1>{t("Good food starts with a plan that fits you.")}</h1>
            <p>{t("Keep your meals, nutrition, and kitchen essentials working together in one thoughtful place.")}</p>
        </section>
        <form className="auth-card" onSubmit={submit}>
          <p className="eyebrow">{t(mode === "login" ? "Welcome back" : "Start your journey")}</p>
          <h2>{t(mode === "login" ? "Log in" : "Create account")}</h2>
          <div className="auth-tabs" role="tablist" aria-label={t("Choose authentication")}>
            <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "active" : ""} onClick={() => go("login")}>{t("Log in")}</button>
            <button type="button" role="tab" aria-selected={mode === "register"} className={mode === "register" ? "active" : ""} onClick={() => go("register")}>{t("Create account")}</button>
          </div>
          <Notice notice={notice} />
          {sessionExpired && <Notice notice={{ type: "error", text: "Your session has expired. Please log in again." }} />}
          <label>{t("Email")}<input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
          <label>{t("Password")}<input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "register" ? 8 : undefined} value={password} onChange={e => setPassword(e.target.value)} required /></label>
          <button className="primary large" disabled={busy}>{busy ? t("Please wait…") : t(mode === "login" ? "Log in" : "Create account")}</button>
          {mode === "login" && <p className="auth-switch"><button type="button" onClick={() => go("forgot-password")}>{t("Forgot password?")}</button></p>}
        </form>
      </div>
    </div>
  );
}

function ForgotPasswordPage({ go }) {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const data = await api("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      setNotice({ text: data.message });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <button className="brand auth-brand" aria-label="RASOIFIT" onClick={() => go("home")}><img src="/logo.png" alt="" /></button>
      <div className="auth-layout">
        <section className="auth-story">
          <p className="eyebrow">{t("Account recovery")}</p>
          <h1>{t("Forgot your password?")}</h1>
          <p>{t("Enter the email address linked to your account to request a reset link.")}</p>
        </section>
        <form className="auth-card" onSubmit={submit}>
          <p className="eyebrow">{t("Account recovery")}</p>
          <h2>{t("Reset password")}</h2>
          <Notice notice={notice} />
          <label>{t("Email")}<input type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} required /></label>
          <button className="primary large" disabled={busy}>{busy ? t("Please wait…") : t("Send reset link")}</button>
          <p className="auth-switch"><button type="button" onClick={() => go("login")}>{t("Back to log in")}</button></p>
        </form>
      </div>
    </div>
  );
}

function ResetPasswordPage({ go }) {
  const { t } = useTranslation();
  const token = new URLSearchParams(location.hash.split("?")[1] || "").get("token")
    || new URLSearchParams(location.search).get("token")
    || "";
  const [validating, setValidating] = useState(Boolean(token));
  const [validToken, setValidToken] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(() => token ? null : { type: "error", text: "This password reset link is invalid or has expired." });
  const [complete, setComplete] = useState(false);

  useEffect(() => {
    let active = true;
    if (!token) return () => { active = false; };
    api("/auth/validate-reset-token", {
      method: "POST",
      body: JSON.stringify({ token }),
    }).then(() => {
      if (active) setValidToken(true);
    }).catch(error => {
      if (active) setNotice({ type: "error", text: error.message });
    }).finally(() => {
      if (active) setValidating(false);
    });
    return () => { active = false; };
  }, [token]);

  async function submit(event) {
    event.preventDefault();
    setNotice(null);
    if (password !== confirmPassword) {
      setNotice({ type: "error", text: "Passwords do not match." });
      return;
    }
    setBusy(true);
    try {
      const data = await api("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, password, confirmPassword }),
      });
      setComplete(true);
      setNotice({ text: data.message });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <button className="brand auth-brand" aria-label="RASOIFIT" onClick={() => go("home")}><img src="/logo.png" alt="" /></button>
      <div className="auth-layout">
        <section className="auth-story">
          <p className="eyebrow">{t("Account recovery")}</p>
          <h1>{t("Create a new password")}</h1>
          <p>{t("Choose a strong password you have not used here before.")}</p>
        </section>
        <form className="auth-card" onSubmit={submit}>
          <p className="eyebrow">{t("Account recovery")}</p>
          <h2>{t("Reset password")}</h2>
          <Notice notice={notice} />
          {validating && <p>{t("Checking reset link…")}</p>}
          {!validating && validToken && !complete && (
            <>
              <label>{t("Password")}<input type="password" autoComplete="new-password" minLength="8" value={password} onChange={event => setPassword(event.target.value)} required /></label>
              <label>{t("Confirm password")}<input type="password" autoComplete="new-password" minLength="8" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} required /></label>
              <button className="primary large" disabled={busy}>{busy ? t("Please wait…") : t("Reset password")}</button>
            </>
          )}
          {(!validating && (!validToken || complete)) && <p className="auth-switch"><button type="button" onClick={() => go("login")}>{t("Back to log in")}</button></p>}
        </form>
      </div>
    </div>
  );
}

function PageHeader({ eyebrow, title, action }) {
  const { t } = useTranslation();
  return <div className="page-header"><div><p className="eyebrow">{t(eyebrow)}</p><h1>{t(title)}</h1></div>{action}</div>;
}

function DashboardPage({ go, livingMode = "Single mode" }) {
  const { t } = useTranslation();
  const [history, setHistory] = useState([]);
  const [profile, setProfile] = useState(null);
  const [familyMembers, setFamilyMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const familyMode = livingMode === "Family mode";

  useEffect(() => {
    let active = true;
    async function loadDashboard() {
      const requests = [api("/app/meal-history"), api("/profile")];
      if (familyMode) requests.push(api("/app/family"));
      const results = await Promise.allSettled(requests);
      if (!active) return;
      const [historyResult, profileResult, familyResult] = results;
      let rows = historyResult.status === "fulfilled" ? historyResult.value.history || [] : [];
      if (historyResult.status === "rejected") setHistoryError(historyResult.reason?.message || "Unable to load your nutrition records.");
      else setHistoryError("");
      if (profileResult.status === "fulfilled") setProfile(profileResult.value.profile || null);
      setFamilyMembers(familyMode && familyResult?.status === "fulfilled" ? familyResult.value.members || [] : []);
      const hasMissingLinkedNutrition = rows.some(row => row.planned_meal_id !== null && row.planned_meal_id !== undefined
        && ["unknown", "unavailable"].includes(row.nutritionStatus)
        && ["calories", "protein", "carbs", "fats", "sugar", "fibre"].every(key => row[key] === null || row[key] === undefined));
      if (historyResult.status === "fulfilled" && hasMissingLinkedNutrition) {
        try {
          await api("/app/meal-plans");
          const refreshedHistory = await api("/app/meal-history");
          rows = refreshedHistory.history || rows;
        } catch (error) {
          setHistoryError(error.message || "Unable to refresh nutrition for previously consumed planned meals.");
        }
      }
      if (active && historyResult.status === "fulfilled") setHistory(rows);
      if (active) setLoading(false);
    }
    void loadDashboard();
    return () => { active = false; };
  }, [familyMode]);

  const dashboardNutrition = buildDashboardNutrition(history, new Date());
  const { mealsToday, weeklyHistory, todayTotals, weeklyTotals, familyToday, familyWeekly } = dashboardNutrition;
  const familyNutrients = rows => summarizeNutritionRecords(rows, ["calories", "protein", "carbs", "fats", "fibre", "sugar"]);
  const people = familyMode
    ? [
      { id: "owner", name: profile?.display_name || t("You"), daily: mealsToday, weekly: weeklyHistory },
      ...familyMembers.map(member => ({ id: member.id, name: member.name, daily: familyToday.filter(row => Number(row.family_member_id) === Number(member.id)), weekly: familyWeekly.filter(row => Number(row.family_member_id) === Number(member.id)) })),
    ]
    : [{ id: "owner", name: profile?.display_name || t("You"), daily: mealsToday, weekly: weeklyHistory }];

  function periodSummary(label, summary) {
    const values = summary?.values || {};
    return <section className="dashboard-period-summary" aria-label={t(label)}>
      <h4>{t(label)}</h4>
      <div className="dashboard-period-values" role="list">
        {[ ["calories", "Calories", "kcal"], ["protein", "Protein", "g"], ["carbs", "Carbohydrates", "g"], ["fats", "Fat", "g"], ["fibre", "Fibre", "g"], ["sugar", "Sugar", "g"] ].map(([key, title, unit]) => <div className="dashboard-period-value" key={key} role="listitem">
          <span>{t(title)}</span>
          <strong>{values[key] === null || values[key] === undefined ? t("Unavailable") : <>{formatNutrient(values[key])} {t(unit)}{summary?.coverage?.[key]?.partial && <small>{t("Partial")}</small>}</>}</strong>
        </div>)}
      </div>
    </section>;
  }

  return (
    <div className="page dashboard-page">
      <PageHeader eyebrow="Nutrition overview" title="Your dashboard" />
      {historyError && <div className="notice error" role="alert">{historyError}</div>}
      {loading ? <div className="card empty-state" role="status">{t("Loading today's nutrition…")}</div> : <section className="dashboard-person-nutrition" aria-labelledby="dashboard-person-nutrition-title">
        <div className="section-row"><div><h2 id="dashboard-person-nutrition-title">{t(familyMode ? "Family nutrition" : "Your nutrition")}</h2><p>{t("Based on food recorded as eaten. Planned meals are not included.")}</p></div></div>
        <div className="dashboard-person-summaries">{people.map(person => <article className="card dashboard-person-summary" key={person.id}>
          <h3>{person.name}</h3>
          <div className="dashboard-period-grid">
            {periodSummary("Daily", familyMode ? familyNutrients(person.daily) : todayTotals)}
            {periodSummary("Weekly", familyMode ? familyNutrients(person.weekly) : weeklyTotals)}
          </div>
        </article>)}</div>
      </section>}
      <nav className="dashboard-actions" aria-label={t("Meal actions")}>
        <button type="button" className="dashboard-action-card" onClick={() => go("planner")}><span className="action-grid__icon"><Icon name="calendar" /></span><strong>{t("Plan a Meal")}</strong><Icon name="arrowRight" className="action-arrow" /></button>
        <button type="button" className="dashboard-action-card" onClick={() => go("nutrition")}><span className="action-grid__icon"><Icon name="chart" /></span><strong>{t("Analyse a Meal")}</strong><Icon name="arrowRight" className="action-arrow" /></button>
      </nav>
    </div>
  );
}
function ProfilePage({
  onDone,
  dietaryType,
  onDietaryTypeChange,
  onDietaryPreferenceChange,
  onHouseholdModeChange,
  dietaryReady,
  onDietaryPreferenceSaved,
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState({
    displayName: "",
    age: "",
    livingArrangement: "Home",
    livingMode: "Single mode",
    monthlyBudget: "",
    healthGoal: "",
    healthConditions: "",
    customHealthGoal: "",
    allergies: "",
    preferences: "",
    cookingFacilities: "",
  });
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      const profileResult = await api("/profile").then(value => ({ status: "fulfilled", value }))
        .catch(reason => ({ status: "rejected", reason }));
      if (!active) return;

      const loadErrors = [];
      if (profileResult.status === "fulfilled") {
        const { profile } = profileResult.value;
        const storedGoal = profile.health_goal || "";
        const recognizedGoal = HEALTH_GOALS.includes(storedGoal) && storedGoal !== "Custom";
        const livingArrangement = LIVING_ARRANGEMENTS.includes(profile.living_arrangement)
          ? profile.living_arrangement
          : "Home";

        setForm({
          displayName: profile.display_name || "",
          age: profile.age ?? "",
          livingArrangement,
          livingMode: profile.living_mode === "Family mode" || profile.living_arrangement === "With family"
            ? "Family mode"
            : "Single mode",
          monthlyBudget: profile.monthly_budget ?? "",
          healthGoal: recognizedGoal ? storedGoal : storedGoal ? "Custom" : "",
          healthConditions: (profile.health_conditions || []).join(", "),
          customHealthGoal: recognizedGoal ? "" : storedGoal,
          allergies: (profile.allergies || []).join(", "),
          preferences: (profile.preferences || []).join(", "),
          cookingFacilities: (profile.cooking_facilities || []).join(", "),
        });
      } else if (!profileResult.reason?.message?.startsWith("Profile not found.")) {
        loadErrors.push(profileResult.reason?.message || "Unable to load your profile.");
      }

      if (loadErrors.length) setNotice({ type: "error", text: loadErrors.join(" ") });
      setLoading(false);
    }

    loadProfile();
    return () => { active = false; };
  }, [onDietaryTypeChange]);

  function setField(key, value) {
    if (key === "dietaryType") {
      if (onDietaryPreferenceChange) onDietaryPreferenceChange(value);
      else onDietaryTypeChange?.(value);
    } else {
      setForm(current => ({ ...current, [key]: value }));
      if (key === "livingMode") onHouseholdModeChange?.(value);
    }
    setErrors(current => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function validate() {
    const nextErrors = {};
    if (!form.displayName.trim()) nextErrors.displayName = "Enter your name.";
    const age = Number(form.age);
    if (!form.age || !Number.isInteger(age) || age < 1 || age > 120) nextErrors.age = "Enter an age from 1 to 120.";
    if (!dietaryType.trim() || dietaryType.trim().length > 100) nextErrors.dietaryType = "Choose a dietary type.";
    if (!LIVING_ARRANGEMENTS.includes(form.livingArrangement)) nextErrors.livingArrangement = "Choose a living arrangement.";
    if (!["Single mode", "Family mode"].includes(form.livingMode)) nextErrors.livingMode = "Choose a living mode.";
    if (!String(form.monthlyBudget).trim() || !Number.isFinite(Number(form.monthlyBudget)) || Number(form.monthlyBudget) < 0) {
      nextErrors.monthlyBudget = "Enter a monthly food budget of zero or more.";
    }
    if (!HEALTH_GOALS.includes(form.healthGoal)) nextErrors.healthGoal = "Choose a health goal.";
    if (form.healthGoal === "Custom" && !form.customHealthGoal.trim()) {
      nextErrors.customHealthGoal = "Enter your custom health goal.";
    }
    return nextErrors;
  }

  async function submit(event) {
    event.preventDefault();
    setNotice(null);
    const validationErrors = validate();
    setErrors(validationErrors);
    const firstError = Object.keys(validationErrors)[0];
    if (firstError) {
      requestAnimationFrame(() => document.getElementById(firstError)?.focus());
      return;
    }

    setBusy(true); setNotice(null);
    try {
      await api("/profile", {
        method: "POST",
        body: JSON.stringify({
          displayName: form.displayName.trim(),
          age: Number(form.age),
          dietaryType,
          livingArrangement: form.livingArrangement,
          livingMode: form.livingMode,
          monthlyBudget: Number(form.monthlyBudget),
          healthGoal: form.healthGoal === "Custom" ? form.customHealthGoal.trim() : form.healthGoal,
          healthConditions: commaSeparatedValues(form.healthConditions),
          allergies: commaSeparatedValues(form.allergies),
          preferences: commaSeparatedValues(form.preferences),
          cookingFacilities: commaSeparatedValues(form.cookingFacilities),
        }),
      });
      onHouseholdModeChange?.(form.livingMode);
      setNotice({ text: "Profile saved successfully." });
      onDietaryPreferenceSaved?.();
      if (onDone) onDone();
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <PageHeader eyebrow="Personal details" title={onDone ? "Tell us about you" : "My profile"} />
      <form className="card form-grid profile-form" onSubmit={submit} noValidate>
        <Notice notice={notice} />
        {Object.keys(errors).length > 0 && <div className="notice error" role="alert">{t("Please review the highlighted fields.")}</div>}
        <FormField id="displayName" label="Name" required error={errors.displayName}>
          <input id="displayName" value={form.displayName} onChange={event => setField("displayName", event.target.value)} required aria-invalid={Boolean(errors.displayName)} aria-describedby={errors.displayName ? "displayName-error" : undefined} autoComplete="name" />
        </FormField>
        <FormField id="age" label="Age" required error={errors.age}>
          <input id="age" type="number" min="1" max="120" step="1" value={form.age} onChange={event => setField("age", event.target.value)} required aria-invalid={Boolean(errors.age)} aria-describedby={errors.age ? "age-error" : undefined} />
        </FormField>
        <FormField id="dietaryType" label="Dietary type" required error={errors.dietaryType}>
          <select id="dietaryType" value={dietaryType} onChange={event => setField("dietaryType", event.target.value)} required disabled={loading || !dietaryReady} aria-invalid={Boolean(errors.dietaryType)} aria-describedby={errors.dietaryType ? "dietaryType-error" : undefined}>
            {!DIETARY_TYPES.includes(dietaryType) && <option value={dietaryType}>{t(dietaryType)}</option>}
            {DIETARY_TYPES.map(value => <option key={value} value={value}>{t(value)}</option>)}
          </select>
        </FormField>
        <FormField id="livingArrangement" label="Living arrangement" required error={errors.livingArrangement}>
          <select id="livingArrangement" value={form.livingArrangement} onChange={event => setField("livingArrangement", event.target.value)} required aria-invalid={Boolean(errors.livingArrangement)} aria-describedby={errors.livingArrangement ? "livingArrangement-error" : undefined}>
            {LIVING_ARRANGEMENTS.map(value => <option key={value} value={value}>{t(value)}</option>)}
          </select>
        </FormField>
        <fieldset className={`form-field living-mode-field${errors.livingMode ? " has-error" : ""}`}>
          <legend>{t("Living mode")}<RequiredIndicator /></legend>
          <div className="choice-group" aria-describedby={errors.livingMode ? "livingMode-error" : undefined}>
            {["Single mode", "Family mode"].map(value => (
              <label className="choice-option" key={value}>
                <input type="radio" name="livingMode" value={value} checked={form.livingMode === value} onChange={() => setField("livingMode", value)} required />
                <span>{t(value)}</span>
              </label>
            ))}
          </div>
          {errors.livingMode && <span className="field-error" id="livingMode-error" role="alert">{t(errors.livingMode)}</span>}
        </fieldset>
        <FormField id="monthlyBudget" label="Monthly food budget (₹)" required error={errors.monthlyBudget}>
          <input id="monthlyBudget" type="number" min="0" step="any" value={form.monthlyBudget} onChange={event => setField("monthlyBudget", event.target.value)} required aria-invalid={Boolean(errors.monthlyBudget)} aria-describedby={errors.monthlyBudget ? "monthlyBudget-error" : undefined} />
        </FormField>
        <FormField id="healthGoal" label="Health goal" required error={errors.healthGoal}>
          <select id="healthGoal" value={form.healthGoal} onChange={event => setField("healthGoal", event.target.value)} required aria-invalid={Boolean(errors.healthGoal)} aria-describedby={errors.healthGoal ? "healthGoal-error" : undefined}>
            <option value="">{t("Select a health goal")}</option>
            {HEALTH_GOALS.map(value => <option key={value} value={value}>{t(value)}</option>)}
          </select>
        </FormField>
        {form.healthGoal === "Custom" && (
          <FormField id="customHealthGoal" label="Your custom health goal" required error={errors.customHealthGoal}>
            <input id="customHealthGoal" value={form.customHealthGoal} onChange={event => setField("customHealthGoal", event.target.value)} required aria-invalid={Boolean(errors.customHealthGoal)} aria-describedby={errors.customHealthGoal ? "customHealthGoal-error" : undefined} />
          </FormField>
        )}
        <FormField id="allergies" label="Allergies">
          <input id="allergies" value={form.allergies} onChange={event => setField("allergies", event.target.value)} placeholder={t("Separate items with commas")} />
        </FormField>
        <FormField id="preferences" label="Food or health restrictions">
          <input id="preferences" value={form.preferences} onChange={event => setField("preferences", event.target.value)} placeholder={t("e.g., Dairy-free, No onion")} />
        </FormField>
        <FormField id="healthConditions" label="Health conditions to consider">
          <input id="healthConditions" value={form.healthConditions} onChange={event => setField("healthConditions", event.target.value)} placeholder={t("Separate items with commas")} />
          <small className="field-help">{t("These are saved for context. Meal suggestions do not assess medical suitability; follow guidance from your clinician.")}</small>
        </FormField>
        <FormField id="cookingFacilities" label="Cooking facilities and limits">
          <input id="cookingFacilities" value={form.cookingFacilities} onChange={event => setField("cookingFacilities", event.target.value)} placeholder={t("e.g., Microwave, no stove, limited kitchen")} />
        </FormField>
        {form.livingMode === "Family mode" && <p className="profile-family-guidance">{t("Manage your household members and their individual dietary preferences in the Family section.")}</p>}
        <button className="primary profile-submit" disabled={busy || loading}>{loading ? t("Loading profile…") : busy ? t("Saving…") : t("Save profile")}</button>
      </form>
    </div>
  );
}

function PlannerPage({ dietaryType, dietaryReady }) {
  const { t, language } = useTranslation();
  const [profile, setProfile] = useState(null);
  const [familyMembers, setFamilyMembers] = useState([]);
  const [availableInventory, setAvailableInventory] = useState([]);
  const [durationChoice, setDurationChoice] = useState("7");
  const [customDuration, setCustomDuration] = useState("14");
  const [generatedPlan, setGeneratedPlan] = useState(null);
  const autoRegeneratePendingRef = useRef(false);
  const [expandedDay, setExpandedDay] = useState(0);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [notice, setNotice] = useState(null);
  const requestKeyRef = useRef(null);

  useEffect(() => {
    let active = true;
    Promise.allSettled([api("/profile"), api("/app/family"), api("/app/meal-plans"), api("/app/ingredients")])
      .then(([profileResult, familyResult, plansResult, inventoryResult]) => {
        if (!active) return;
        if (profileResult.status === "fulfilled") setProfile(profileResult.value.profile);
        else if (!profileResult.reason?.message?.startsWith("Profile not found.")) {
          setNotice({ type: "error", text: profileResult.reason?.message || "Unable to load your profile." });
        }
        if (familyResult.status === "fulfilled") setFamilyMembers(familyResult.value.members || []);
        if (inventoryResult.status === "fulfilled") setAvailableInventory((inventoryResult.value.ingredients || []).map(item => item.name).filter(name => typeof name === "string" && name.trim()));
        if (plansResult.status === "fulfilled") {
          const rows = plansResult.value.mealPlans || [];
          const latest = rows.find(item => item.plan_group_id);
          if (latest) {
            const latestRows = rows.filter(item => item.plan_group_id === latest.plan_group_id && item.plan_date);
            const rowsByDate = new Map();
            for (const row of latestRows) {
              const dayRows = rowsByDate.get(row.plan_date) || [];
              dayRows.push(row);
              rowsByDate.set(row.plan_date, dayRows);
            }
            const hasRecommendationsForEverySlot = rowsByDate.size > 0 && [...rowsByDate.values()].every(dayRows =>
              PLANNED_MEAL_TYPES.every(mealType => dayRows.some(item => item.meal_type === mealType && item.status !== "needs_replacement")),
            );
            if (!hasRecommendationsForEverySlot) {
              const savedDuration = new Set(latestRows.map(item => item.plan_date).filter(Boolean)).size;
              if (savedDuration > 0 && savedDuration <= 365) {
                setDurationChoice(["7", "14", "30"].includes(String(savedDuration)) ? String(savedDuration) : "custom");
                setCustomDuration(String(savedDuration));
              }
              setNotice({ text: "Your saved plan is missing recommendations for one or more meal slots. Loading fresh recommendations." });
              autoRegeneratePendingRef.current = true;
              return;
            }
            const grouped = new Map();
            for (const row of latestRows) {
              const day = grouped.get(row.plan_date) || { planDate: row.plan_date, meals: [], estimatedCalories: null, estimatedCost: 0, dailyBudget: null, overBudget: false };
              const cost = typeof row.estimated_cost === "number" ? row.estimated_cost : null;
              day.meals.push({
                name: row.name,
                description: row.description || (row.ingredients?.length ? row.ingredients.join(", ") : "No ingredients listed."),
                mealType: row.meal_type,
                ingredients: row.ingredients || [],
                ingredientQuantities: row.ingredientQuantities || {},
                nutrition: row.nutrition?.nutrition || {},
                nutritionStatus: row.nutrition?.nutritionStatus || "unavailable",
                nutritionSource: row.nutrition?.nutritionSource || null,
                nutritionMessage: row.nutrition?.nutritionMessage || null,
                unmatchedIngredients: row.nutrition?.unmatchedIngredients || [],
                lookupErrors: row.nutrition?.lookupErrors || [],
                unavailableNutrients: row.nutrition?.unavailableNutrients || [],
                instructions: row.instructions || [],
                estimatedCost: cost,
                prepTime: row.prep_time,
                available: row.status !== "needs_replacement",
                unavailableReason: row.unavailable_reason || "This saved slot had no eligible recipe when the plan was created. Review the current profile or regenerate the plan for a fresh recommendation.",
                targetScope: row.target_scope || "owner",
                familyMemberId: row.family_member_id,
                familyMemberName: row.family_member_name,
                servingCount: row.serving_count || 1,
                assignedFamilyMemberIds: row.assignedFamilyMemberIds || [],
              });
              if (cost === null) day.estimatedCost = null;
              else if (day.estimatedCost !== null) day.estimatedCost += cost;
              grouped.set(row.plan_date, day);
            }
            const days = [...grouped.values()].sort((a, b) => a.planDate.localeCompare(b.planDate)).map(day => ({ ...day, meals: orderMealsByType(day.meals) }));
            for (const day of days) {
              const knownCalories = day.meals.map(meal => meal.nutrition?.calories).filter(value => typeof value === "number" && Number.isFinite(value));
              day.estimatedCalories = knownCalories.length ? Math.round(knownCalories.reduce((sum, value) => sum + value, 0)) : null;
              const calorieSubtotal = day.meals.some(meal => meal.nutritionStatus === "incomplete" && (!Array.isArray(meal.unavailableNutrients) || meal.unavailableNutrients.includes("calories")));
              day.nutritionCoverage = { knownMeals: knownCalories.length, totalMeals: day.meals.length, partial: knownCalories.length > 0 && (knownCalories.length < day.meals.length || calorieSubtotal) };
            }
            setGeneratedPlan({ durationDays: days.length, days, fromSavedPlan: true });
          }
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const familyMode = profile?.living_mode === "Family mode" && familyMembers.length > 0;
  const monthlyBudget = Number(profile?.monthly_budget);
  const dailyBudget = Number.isFinite(monthlyBudget) && monthlyBudget > 0 ? monthlyBudget / 30 : null;
  const selectedDuration = durationChoice === "custom" ? Number(customDuration) : Number(durationChoice);
  const periodBudget = dailyBudget === null || !Number.isInteger(selectedDuration) ? null : dailyBudget * selectedDuration;

  const generatePlan = useCallback(async () => {
    if (!Number.isInteger(selectedDuration) || selectedDuration < 1 || selectedDuration > 365) {
      setNotice({ type: "error", text: "Choose a custom plan length from 1 to 365 days." });
      return;
    }
    if (!profile) {
      setNotice({ type: "error", text: "Save your profile before generating a personalized meal plan." });
      return;
    }
    setGenerating(true);
    setNotice(null);
    setGeneratedPlan(null);
    try {
      const recommendations = await Promise.all(PLANNED_MEAL_TYPES.map(mealType => api("/app/recommendations", {
        method: "POST",
        body: JSON.stringify({
          mealType,
          budget: dailyBudget === null ? undefined : dailyBudget / PLANNED_MEAL_TYPES.length,
          availableIngredients: availableInventory,
          availableIngredientsOnly: false,
          includeFamily: familyMode,
          ...(dietaryReady && dietaryType ? { dietaryType } : {}),
        }),
      })));
      const unavailableReason = getUnavailableRecommendationError(recommendations, familyMode);
      if (unavailableReason) throw new Error(unavailableReason);
      const days = buildCalendarDays({
        durationDays: selectedDuration,
        startDate: localDateInputValue(),
        mealOptions: recommendations.map(result => result.meals || []),
        familyOptions: recommendations.map(result => result.familyRecommendations || []),
        sharedMealOptions: recommendations.map(result => result.sharedMeals || []),
        unavailableReasons: recommendations.map(result => result.unavailableReason || null),
        familyMode,
        budget: dailyBudget,
      });
      const requestSignature = JSON.stringify({ durationDays: selectedDuration, days });
      if (!requestKeyRef.current || requestKeyRef.current.signature !== requestSignature) {
        requestKeyRef.current = {
          signature: requestSignature,
          key: globalThis.crypto?.randomUUID?.() || "plan-" + Date.now() + "-" + Math.random().toString(16).slice(2),
        };
      }
      const saved = await api("/app/meal-plans/batch", {
        method: "POST",
        body: JSON.stringify({ durationDays: selectedDuration, days, requestKey: requestKeyRef.current.key }),
      });
      if (saved.plan?.durationDays !== selectedDuration || saved.plan?.days !== days.length) {
        throw new Error("The saved meal plan duration did not match the selected duration. Please generate the plan again.");
      }
      let displayedDays = days;
      let nutritionRefreshError = "";
      try {
        const persisted = await api("/app/meal-plans");
        const savedRows = (persisted.mealPlans || []).filter(row => row.plan_group_id === saved.plan.id);
        if (savedRows.length) {
          displayedDays = days.map(day => {
            const rowsForDate = savedRows.filter(row => row.plan_date === day.planDate);
            const meals = day.meals.map(meal => {
              const row = rowsForDate.find(item => item.meal_type === meal.mealType && (item.target_scope || "owner") === (meal.targetScope || "owner") && (item.family_member_id || null) === (meal.familyMemberId || null));
              return row ? { ...meal, nutrition: row.nutrition?.nutrition || {}, nutritionStatus: row.nutrition?.nutritionStatus || "unavailable", nutritionSource: row.nutrition?.nutritionSource || null, nutritionMessage: row.nutrition?.nutritionMessage || null, unmatchedIngredients: row.nutrition?.unmatchedIngredients || [], lookupErrors: row.nutrition?.lookupErrors || [], unavailableNutrients: row.nutrition?.unavailableNutrients || [] } : meal;
            });
            const knownCalories = meals.map(meal => meal.nutrition?.calories).filter(value => typeof value === "number" && Number.isFinite(value));
            const calorieSubtotal = meals.some(meal => meal.nutritionStatus === "incomplete" && (!Array.isArray(meal.unavailableNutrients) || meal.unavailableNutrients.includes("calories")));
            return {
              ...day,
              meals,
              estimatedCalories: knownCalories.length ? Math.round(knownCalories.reduce((sum, value) => sum + value, 0)) : null,
              nutritionCoverage: { knownMeals: knownCalories.length, totalMeals: meals.length, partial: knownCalories.length > 0 && (knownCalories.length < meals.length || calorieSubtotal) },
            };
          });
        }
      } catch (error) {
        nutritionRefreshError = error.message || "Nutrition details could not be refreshed.";
      }
      requestKeyRef.current = null;
      setGeneratedPlan({ durationDays: selectedDuration, days: displayedDays, fromSavedPlan: false });
      setExpandedDay(0);
      setNotice({ type: nutritionRefreshError ? "error" : undefined, text: nutritionRefreshError ? `${selectedDuration} ${t("days")} saved. ${t("Nutrition details could not be refreshed")}: ${nutritionRefreshError}` : selectedDuration + " " + t("days") + " saved. Planned meals remain separate from recorded food consumption." });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setGenerating(false);
    }
  }, [selectedDuration, profile, dailyBudget, availableInventory, familyMode, dietaryReady, dietaryType, t]);

  useEffect(() => {
    if (!autoRegeneratePendingRef.current || loading || !profile || generating) return;
    autoRegeneratePendingRef.current = false;
    void generatePlan();
  }, [loading, profile, generating, generatePlan]);

  function formatDay(dateValue) {
    return new Intl.DateTimeFormat(language || "en", { day: "numeric", month: "long" }).format(new Date(dateValue + "T12:00:00"));
  }

  function formatAmount(value) {
    return new Intl.NumberFormat(language || "en", { maximumFractionDigits: 0 }).format(value);
  }

  const healthConditionCaution = profile?.health_conditions?.length
    ? "Health conditions are only screened for explicit ingredient-avoidance terms such as gluten sensitivity and lactose intolerance. Other conditions are not medically assessed."
    : null;

  return (
    <div className="page planner-page">
      <PageHeader eyebrow="Personalized meal planning" title="Food planner" />
      <Notice notice={notice} />
      {healthConditionCaution && <p className="dataset-note planner-health-note">{t(healthConditionCaution)} {t("Follow your clinician’s advice.")}</p>}
      <section className="card planner-generator" aria-labelledby="planner-generator-title">
        <div className="planner-generator-copy">
          <p className="eyebrow">{t("A practical plan from your saved profile")}</p>
          <h2 id="planner-generator-title">{t("How long would you like your meal plan?")}</h2>
          <p className="planner-duration-support">{t("Choose a duration that works for you. We'll create personalized meals for each day.")}</p>
          <p className="dataset-note">{t("Plans use your saved diet, allergies, restrictions, budget, living arrangement and cooking facilities.")}</p>
        </div>
        <div className="planner-generator-controls">
          <div className="planner-duration-options" role="group" aria-label={t("Plan duration")}>
            {[{ value: "7", title: "7 Days", detail: "One-week plan." }, { value: "30", title: "30 Days", detail: "Monthly plan." }, { value: "custom", title: "Custom Duration", detail: "Choose your preferred number of days." }].map(option => <button type="button" key={option.value} className={`planner-duration-option${durationChoice === option.value ? " is-selected" : ""}`} aria-pressed={durationChoice === option.value} onClick={() => setDurationChoice(option.value)} disabled={loading || generating}><strong>{t(option.title)}</strong><span>{t(option.detail)}</span></button>)}
          </div>
          {durationChoice === "custom" && <label>{t("Number of days")}
            <input type="number" min="1" max="365" step="1" value={customDuration} onChange={event => setCustomDuration(event.target.value)} disabled={loading || generating} />
          </label>}
          <p className="planner-inventory-summary">{availableInventory.length ? `${availableInventory.length} ${t("saved ingredients will be prioritized")}.` : t("No saved ingredient inventory yet. Recipes can still be generated; add missing ingredients as needed.")}</p>
          <button type="button" className="primary" onClick={generatePlan} disabled={loading || generating || !profile}>
            {loading ? t("Loading profile…") : generating ? t("Generating your plan…") : t("Generate meal plan")}
          </button>
        </div>
        {dailyBudget !== null && <div className="planner-budget-summary">
          <span><strong>{t("Monthly budget")}</strong> ₹{formatAmount(monthlyBudget)}</span>
          <span><strong>{t("Estimated daily budget")}</strong> ₹{formatAmount(dailyBudget)}</span>
          <span><strong>{t("Suggested budget per meal")}</strong> ₹{formatAmount(dailyBudget / PLANNED_MEAL_TYPES.length)}</span>
          <span><strong>{t("Selected-period budget")}</strong> {periodBudget === null ? t("Choose a valid duration") : "₹" + formatAmount(periodBudget)}</span>
        </div>}
        {familyMode && <p className="planner-family-note">{t("Family Mode is on. Shared meals are used only when they pass every member’s saved checks; otherwise the plan keeps individual meals.")}</p>}
      </section>

      {generatedPlan && <section className="planner-generated-section" aria-labelledby="planner-generated-title">
        <div className="planner-generated-heading">
          <div><p className="eyebrow">{t("Your meal plan")}</p><h2 id="planner-generated-title">{generatedPlan.durationDays} {t("days")}</h2></div>
          {generatedPlan.fromSavedPlan && <span className="planner-saved-label">{t("Saved plan")}</span>}
        </div>
        <div className="planner-day-grid">
          {generatedPlan.days.map((day, dayIndex) => {
            const isExpanded = expandedDay === dayIndex;
            const dailyNutrition = summarizeNutritionRecords(day.meals.map(meal => ({ ...(meal.nutrition || {}), nutritionStatus: meal.nutritionStatus })), ["calories", "protein", "carbs", "fats", "fibre", "sugar"]);
            return <article className={"planner-day-card card" + (isExpanded ? " is-expanded" : "")} key={day.planDate}>
              <button type="button" className="planner-day-toggle" aria-expanded={isExpanded} aria-controls={"planner-day-" + dayIndex} onClick={() => setExpandedDay(isExpanded ? -1 : dayIndex)}>
                <span className="planner-day-heading"><span className="planner-day-number">{t("Day")} {dayIndex + 1}</span><strong>{formatDay(day.planDate)}</strong></span>
                <span className="planner-day-summary">
                  <span><strong>{day.estimatedCalories === null || day.estimatedCalories === undefined || day.estimatedCalories === "" ? t("Unavailable") : formatAmount(day.estimatedCalories) + " kcal"}</strong><small>{t("Estimated calories")}</small></span>
                  <span><strong>{day.estimatedCost === null || day.estimatedCost === undefined || day.estimatedCost === "" ? t("Unavailable") : "₹" + formatAmount(day.estimatedCost)}</strong><small>{t("Estimated daily cost")}</small></span>
                </span>
                <span className="planner-day-chevron" aria-hidden="true">{isExpanded ? "−" : "+"}</span>
              </button>
              {isExpanded && <div className="planner-day-details" id={"planner-day-" + dayIndex}>
                <div className="planner-meal-list">
                  {day.meals.map((meal, mealIndex) => {
                    const perPersonNutrition = plannedNutritionPerPerson({ target_scope: meal.targetScope, serving_count: meal.servingCount, nutrition: { nutrition: meal.nutrition } });
                    return <article className="planner-meal-item" key={meal.targetScope + "-" + (meal.familyMemberId || "owner") + "-" + meal.mealType + "-" + mealIndex}>
                    <div className="planner-meal-visual"><Icon name="meal" /></div>
                    <div className="planner-meal-content">
                      <p className="eyebrow">{mealTypeLabel(meal.mealType, t)}{meal.targetScope === "member" ? " · " + (meal.familyMemberName || t("Family member")) : meal.targetScope === "shared" ? " · " + t("Shared family meal") + (meal.assignedFamilyMemberIds?.length ? ` · ${t("For you and")}: ${meal.assignedFamilyMemberIds.map(id => familyMembers.find(member => member.id === id)?.name).filter(Boolean).join(", ")}` : "") : ""}</p>
                      <h3>{t(meal.name)}</h3>
                      {meal.available ? <p>{t(meal.description || "Prepared from the listed ingredients.")}</p> : <p className="dataset-note">{t(meal.unavailableReason || "No suitable recommendation passed the saved profile checks for this meal.")}</p>}
                      {meal.ingredients?.length > 0 && <small><strong>{t("Ingredients")}:</strong> {meal.ingredients.map(item => t(item)).join(", ")}</small>}
                      {Object.keys(meal.ingredientQuantities || {}).length > 0 && <small><strong>{t("Recipe quantities")}:</strong> {Object.entries(meal.ingredientQuantities).map(([name, grams]) => `${t(name)} ${grams} g`).join(", ")}</small>}
                      {availableInventory.length > 0 && meal.available && meal.missingIngredients?.length > 0 && <small className="planner-additional-ingredients"><strong>{t("Additional ingredients needed")}:</strong> {meal.missingIngredients.map(item => t(item)).join(", ")}</small>}
                      {meal.instructions?.length > 0 && <ol className="planner-meal-instructions">{meal.instructions.map((instruction, instructionIndex) => <li key={instructionIndex}>{t(instruction)}</li>)}</ol>}
                      <div className="planner-meal-meta">
                        <span>{perPersonNutrition?.calories === null || perPersonNutrition?.calories === undefined || perPersonNutrition?.calories === "" ? t("Calories unavailable") : t("Estimated calories") + ": " + formatAmount(perPersonNutrition.calories) + " kcal"}</span>
                        <span>{meal.estimatedCost === null || meal.estimatedCost === undefined || meal.estimatedCost === "" ? t("Price unavailable") : t("Estimated price") + ": ₹" + formatAmount(meal.estimatedCost)}</span>
                      </div>
                    </div>
                    </article>;
                  })}
                </div>
                <section className="planner-day-nutrition-summary" aria-label={t("Daily nutrition totals")}>
                  <h3>{t("Daily nutrition totals")}</h3>
                  <div>{[["calories", "Calories", "kcal"], ["protein", "Protein", "g"], ["carbs", "Carbohydrates", "g"], ["fats", "Fat", "g"], ["fibre", "Fibre", "g"], ["sugar", "Sugar", "g"]].map(([key, label, unit]) => {
                    const value = dailyNutrition.values[key];
                    return <span key={key}><small>{t(label)}</small><strong>{value === null ? t("Unavailable") : `${formatAmount(value)} ${t(unit)}`}</strong>{value !== null && dailyNutrition.coverage[key].partial && <em>{t("Partial")}</em>}</span>;
                  })}</div>
                </section>
                <footer className="planner-day-total"><strong>{t("Estimated daily cost")}</strong><strong>{day.estimatedCost === null || day.estimatedCost === undefined || day.estimatedCost === "" ? t("Unavailable") : "₹" + formatAmount(day.estimatedCost)}</strong></footer>
                {day.overBudget && <p className="planner-budget-warning">{t("This day is above the estimated daily budget because no lower-cost matching meal was available for every slot.")}</p>}
              </div>}
            </article>;
          })}
        </div>
        <p className="dataset-note planner-estimate-note">{t("Meal prices and nutrition values are estimates when shown.")}</p>
      </section>}
    </div>
  );
}
const PIE_NUTRIENTS = [
  ["protein", "protein"],
  ["carbs", "carbs"],
  ["fats", "fats"],
];

function NutrientPieChart({ values, title }) {
  const { t } = useTranslation();
  const nutrients = PIE_NUTRIENTS.map(([key, label]) => ({
    key,
    label,
    value: typeof values[key] === "number" && Number.isFinite(values[key])
      ? Math.max(values[key], 0)
      : 0,
  }));
  const total = nutrients.reduce((sum, item) => sum + item.value, 0);
  const segments = nutrients.map((item, index) => {
    const percentage = total > 0 ? item.value / total * 100 : 0;
    const offset = total > 0
      ? nutrients.slice(0, index).reduce((sum, previous) => sum + previous.value / total * 100, 0)
      : 0;
    return { ...item, percentage, offset };
  });
  const description = segments
    .map(item => `${t(item.label)}: ${item.value} ${t("g")}`)
    .join(". ");

  return (
    <section className="nutrient-pie-chart" aria-labelledby="nutrient-pie-chart-title">
      <h3 id="nutrient-pie-chart-title">{t(title)}</h3>
      <div className="nutrient-pie-chart__layout">
        <svg
          className="nutrient-pie-chart__visual"
          viewBox="0 0 220 220"
          role="img"
          aria-label={description}
          focusable="false"
        >
          <circle className="nutrient-pie-chart__track" cx="110" cy="110" r="78" />
          {segments.map(segment => (
            <circle
              key={segment.key}
              className={`nutrient-pie-chart__segment nutrient-pie-chart__segment--${segment.key}`}
              cx="110"
              cy="110"
              r="78"
              pathLength="100"
              strokeDasharray={`${segment.percentage} ${100 - segment.percentage}`}
              strokeDashoffset={-segment.offset}
            />
          ))}
          <text className="nutrient-pie-chart__total" x="110" y="106">{total.toFixed(1)}</text>
          <text className="nutrient-pie-chart__unit" x="110" y="130">{t("g")}</text>
        </svg>
        <ul className="nutrient-pie-chart__legend">
          {segments.map(segment => (
            <li key={segment.key}>
              <span className={`nutrient-pie-chart__swatch nutrient-pie-chart__swatch--${segment.key}`} aria-hidden="true" />
              <span className="nutrient-pie-chart__label">{t(segment.label)}</span>
              <strong>{segment.value} {t("g")}</strong>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function HealthySwapsPage() {
  const { t, language } = useTranslation();
  const [profile, setProfile] = useState(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    let active = true;
    api("/profile").then(data => {
      if (!active) return;
      setProfile(data.profile);
    }).catch(error => { if (active) setNotice({ type: "error", text: error.message }); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const visibleSwaps = profile ? foodSwaps
    .filter(swap => isFoodSwapEligible(swap, profile))
    .filter(swap => `${swap.original} ${swap.alternative} ${swap.category} ${swap.benefit}`.toLowerCase().includes(search.trim().toLowerCase())) : [];

  return <div className="page">
    <PageHeader eyebrow="Based on your records" title="Healthy food swaps" />
    <p className="swaps-intro">{t("Explore practical alternatives chosen to keep a similar taste or eating experience. Suggestions are screened against your saved dietary preferences and allergies. Check ingredients and portions when preparing or buying food.")}</p>
    <Notice notice={notice} />
    <label className="swaps-search"><span>{t("Search swaps")}</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={t("Search foods or categories")} /></label>
    {loading ? <div className="card empty-state" role="status">{t("Loading food swaps…")}</div> : notice ? null : visibleSwaps.length ? <div className="swap-table-wrap card" role="region" aria-label={t("Healthy food swap comparisons")} tabIndex="0"><table className="swap-table"><thead><tr><th>{t("Junk food / original food")}</th><th>{t("Healthy food swap")}</th><th>{t("Why this may be a better choice")}</th></tr></thead><tbody>{visibleSwaps.map(swap => { const localized = getLocalizedFoodSwap(swap, language); return <tr key={swap.id}><td><strong>{localized.original}</strong><small>{t(swap.category)}</small></td><td><strong>{localized.alternative}</strong><small>{localized.nutritionNote}</small></td><td>{localized.benefit}</td></tr>; })}</tbody></table></div> : <div className="card empty-state"><Icon name="leaf" /><span>{profile ? t("No matching swaps meet the dietary restrictions saved in your profile.") : t("Your saved profile could not be checked, so food swaps are hidden for safety.")}</span></div>}
    {!loading && profile && <p className="dataset-note">{t("These are general food ideas, not verified nutrition comparisons. Ingredients and nutrition vary by product, portion and preparation method.")}</p>}
  </div>;
}
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

function NutritionPage({ appErrors, active }) {
  const { t } = useTranslation();
  const { operation: progressOperation, begin: beginProgress, complete: completeProgress, fail: failProgress } = useProgress();
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyLoadError, setHistoryLoadError] = useState(null);
  const historyLoaded = useRef(false);

  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState("");
  const [imageBusy, setImageBusy] = useState(false);
  const [imageNotice, setImageNotice] = useState(null);
  const [imageResult, setImageResult] = useState(null);
  const [confirmedFoodNames, setConfirmedFoodNames] = useState([]);
  const [calculatedMeal, setCalculatedMeal] = useState(null);
  const [manualFallback, setManualFallback] = useState(false);
  const [manualEntryOpen, setManualEntryOpen] = useState(false);
  const [manualFoodNames, setManualFoodNames] = useState([]);
  const [manualEntryNotice, setManualEntryNotice] = useState("");
  const [imageMetrics, setImageMetrics] = useState(null);
  const imageInputRef = useRef(null);
  const imageRequest = useRef(0);
  const imageProgressId = useRef(null);
  const imageBusyRef = useRef(false);
  const imageAbortRef = useRef(null);
  const optimizedImageCacheRef = useRef(null);

  useEffect(() => () => {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
  }, [imagePreview]);

  useEffect(() => () => imageAbortRef.current?.abort(), []);

  useEffect(() => {
    if (!active) return undefined;
    let mounted = true;
    if (!historyLoaded.current) setHistoryLoading(true);
    api("/app/meal-history")
      .then(data => {
        if (mounted) {
          setHistory(data.history || []);
          historyLoaded.current = true;
          setHistoryLoadError(null);
        }
      })
      .catch(error => {
        if (mounted) setHistoryLoadError(error.message || "Unable to load your saved meal history.");
      })
      .finally(() => {
        if (mounted) setHistoryLoading(false);
      });
    return () => { mounted = false; };
  }, [active]);

  const summaryNutrients = ["calories", "protein", "carbs", "fats", "fibre", "sugar"];
  const nutritionTotals = Object.fromEntries(summaryNutrients.map(key => {
    const values = history.map(item => item[key]);
    if (values.some(value => value === null || value === undefined || value === "" || !Number.isFinite(Number(value)))) return [key, null];
    return [key, Math.round(values.reduce((sum, value) => sum + Number(value), 0) * 10) / 10];
  }));

  async function refreshHistory() {
    const data = await api("/app/meal-history");
    setHistory(data.history || []);
  }

  function handleImageSelect(event) {
    const file = event.target.files?.[0];
    imageAbortRef.current?.abort();
    imageAbortRef.current = null;
    imageRequest.current += 1;
    optimizedImageCacheRef.current = null;
    if (imageProgressId.current !== null) failProgress(imageProgressId.current);
    imageProgressId.current = null;
    setImageBusy(false);
    imageBusyRef.current = false;
    setImageNotice(null);
    setImageMetrics(null);
    setImageResult(null);
    setConfirmedFoodNames([]);
    setManualFallback(false);
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setImageFile(null);
      setImagePreview("");
      event.target.value = "";
      setImageNotice({ type: "error", text: "Upload a valid JPEG, PNG, or WebP image." });
      return;
    }
    if (file.size <= 0 || file.size > MAX_IMAGE_SIZE) {
      setImageFile(null);
      setImagePreview("");
      event.target.value = "";
      setImageNotice({ type: "error", text: "Image size must be greater than 0 and up to 5 MB." });
      return;
    }
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  }

  function clearImage() {
    imageAbortRef.current?.abort();
    imageAbortRef.current = null;
    imageRequest.current += 1;
    optimizedImageCacheRef.current = null;
    if (imageProgressId.current !== null) failProgress(imageProgressId.current);
    imageProgressId.current = null;
    setImageBusy(false);
    imageBusyRef.current = false;
    if (imageInputRef.current) imageInputRef.current.value = "";
    setImageFile(null);
    setImagePreview("");
    setImageResult(null);
    setImageNotice(null);
    setImageMetrics(null);
    setManualFallback(false);
  }

  function rejectInvalidImage(event) {
    if (event.currentTarget.src !== imagePreview) return;
    if (imageInputRef.current) imageInputRef.current.value = "";
    setImageFile(null);
    setImagePreview("");
    setImageResult(null);
    setImageNotice({ type: "error", text: "The selected file could not be opened as an image. Choose a valid JPEG, PNG, or WebP image." });
  }

  async function analyzeImage(event) {
    event?.preventDefault?.();
    if (imageBusyRef.current) return;
    if (!imageFile) {
      setImageNotice({ type: "error", text: "Select a food image file first." });
      return;
    }
    imageBusyRef.current = true;
    const request = ++imageRequest.current;
    const analysisStartedAt = performance.now();
    const progressId = beginProgress(t("Preparing and analyzing your food photo…"));
    const controller = new AbortController();
    imageAbortRef.current = controller;
    imageProgressId.current = progressId;
    setImageBusy(true);
    setImageNotice(null);
    setImageMetrics(null);
    setImageResult(null);
    try {
      let optimized;
      if (optimizedImageCacheRef.current?.file === imageFile) {
        optimized = optimizedImageCacheRef.current.result;
      } else {
        optimized = await optimizeFoodImage(imageFile);
        optimizedImageCacheRef.current = { file: imageFile, result: optimized };
      }
      if (request !== imageRequest.current || controller.signal.aborted) return;
      const requestStartedAt = performance.now();
      const data = await api("/app/nutrition/analyze-image", {
        method: "POST",
        body: JSON.stringify({ image: optimized.dataUrl }),
        signal: controller.signal,
      });
      if (request === imageRequest.current) {
        setImageResult(data);
        setImageMetrics({
          originalBytes: optimized.originalBytes,
          optimizedBytes: optimized.optimizedBytes,
          preprocessingMs: optimized.preprocessingMs,
          providerMs: data.performance?.providerDurationMs ?? Math.round(performance.now() - requestStartedAt),
          totalMs: Math.round(performance.now() - analysisStartedAt),
        });
        setManualFallback(false);
        completeProgress(progressId);
      }
    } catch (error) {
      if (request === imageRequest.current) {
        failProgress(progressId);
        if (error.name !== "AbortError") {
          setImageNotice({ type: "error", text: friendlyNutritionMessage(error) });
          setManualFallback(shouldOfferManualFoodEntry(error));
        }
      }
    } finally {
      if (request === imageRequest.current) {
        imageProgressId.current = null;
        setImageBusy(false);
        imageBusyRef.current = false;
        if (imageAbortRef.current === controller) imageAbortRef.current = null;
      }
    }
  }

  return (
    <div className="page nutrition-page">
      <PageHeader eyebrow="Approximate estimates" title="Nutrition analysis" />
      <ProgressBar operation={progressOperation} />
      <section className="card image-analysis-card" aria-labelledby="food-image-title">
        <p className="eyebrow">{t("Photo upload")}</p>
        <h2 id="food-image-title">{t("Food image analysis")}</h2>
        <div className="image-analysis-layout">
          <form className="image-analysis-photo" onSubmit={analyzeImage}>
            <label className="image-file-label">
              <span>{t("Select or replace food image")}</span>
              <input ref={imageInputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImageSelect} />
            </label>
            <small>{t("JPEG, PNG or WebP, up to 5 MB. Food names are suggested from what can be seen in the photo.")}</small>
            {imagePreview && <>
              <img src={imagePreview} alt={imageFile?.name || t("Selected food")} onError={rejectInvalidImage} />
              <div className="image-preview-meta">
                <strong>{imageFile?.name}</strong>
                <button type="button" className="text-button" onClick={clearImage}>{t("Remove image")}</button>
              </div>
            </>}
            {imageMetrics && <small className="image-analysis-metrics">{t("Photo analysis completed in")} {imageMetrics.totalMs} {t("ms")}.</small>}
            <Notice notice={imageNotice} />
            {imageNotice?.type === "error" && /(temporarily|too long to respond|could not be reached|too many requests|try again later|timed out|network)/i.test(imageNotice.text) && <button type="button" className="secondary" disabled={imageBusy || !imageFile} onClick={() => analyzeImage()}>{t("Retry photo analysis")}</button>}
            <button type="submit" className="primary" disabled={imageBusy || !imageFile}>{imageBusy ? t("Analyzing image…") : t("Analyze food")}</button>

            <section className="photo-identification" aria-labelledby="photo-identification-title">
              <div className="photo-identification-heading">
                <div><p className="eyebrow">{imageResult ? t("AI-identified suggestions") : t("Food identification")}</p><h3 id="photo-identification-title">{t("Review food names")}</h3></div>
                {imageResult && <span className="photo-suggestion-badge">{t("Not confirmed")}</span>}
              </div>
              {imageBusy ? <p className="dataset-note" role="status">{t("Checking the photo for visible foods. Nutrition and portion sizes are not estimated from an image.")}</p> : manualFallback ? <>
                <p>{t("We couldn't identify the food in your photo right now. You can try again or enter the food names manually to continue with nutrition analysis.")}</p>
                <div className="manual-food-actions">
                  <button type="button" className="secondary" disabled={!imageFile} onClick={() => analyzeImage()}>{t("Try Again")}</button>
                  <button type="button" className="primary" onClick={() => { setManualEntryOpen(true); setManualEntryNotice(""); setManualFoodNames(current => current.length ? current : [""]); }}>{t("Enter Foods Manually")}</button>
                </div>
                {manualEntryOpen && <div className="manual-food-entry">
                  <h4>{t("Food items")}</h4>
                  <div className="confirmed-food-list">
                    {manualFoodNames.map((name, index) => <div className="confirmed-food-row" key={`manual-${index}`}>
                      <label>{t("Food name")}<input value={name} onChange={event => setManualFoodNames(current => editManualFoodEntry(current, index, event.target.value))} maxLength={120} aria-label={`${t("Food name")} ${index + 1}`} /></label>
                      <button type="button" className="icon-button" aria-label={`${t("Remove")} ${name || t("food item")}`} onClick={() => setManualFoodNames(current => removeManualFoodEntry(current, index))}>×</button>
                    </div>)}
                  </div>
                  <button type="button" className="secondary" disabled={manualFoodNames.length >= MAX_MANUAL_FOODS} onClick={() => setManualFoodNames(current => addManualFoodEntry(current))}>{t("Add a food manually")}</button>
                  {manualEntryNotice && <p role="alert" className="field-error">{t(manualEntryNotice)}</p>}
                  <div className="manual-food-actions">
                    <button type="button" className="text-button" onClick={() => setManualEntryOpen(false)}>{t("Return to photo upload")}</button>
                    <button type="button" className="primary" onClick={() => {
                      const names = normalizeManualFoodNames(manualFoodNames);
                      if (!names.length) { setManualEntryNotice("Enter at least one food name to continue."); return; }
                      setManualFoodNames(names);
                      setConfirmedFoodNames(names);
                      setCalculatedMeal(null);
                      setManualEntryNotice("");
                      setManualEntryOpen(false);
                    }}>{t("Confirm foods and look up nutrition")}</button>
                  </div>
                  <p className="dataset-note">{t("Each food is checked separately. Nutrition is calculated only from verified food information and portions you select.")}</p>
                </div>}
                {confirmedFoodNames.length > 0 && !manualEntryOpen && <div className="manual-food-confirmed">
                  <p><strong>{t("Manual food names confirmed")}</strong>: {confirmedFoodNames.join(", ")}</p>
                  <button type="button" className="text-button" onClick={() => { setManualFoodNames(confirmedFoodNames); setManualEntryOpen(true); }}>{t("Edit food names")}</button>
                </div>}
              </> : imageResult ? <>
                <p>{t("Edit these AI-identified suggestions, add or remove foods, then confirm. The photo cannot establish exact weights.")}</p>
                <div className="confirmed-food-list">
                  {imageResult.items.map((item, index) => <div className="confirmed-food-row" key={`${index}-${item.name}`}>
                    <label>{t("Food name")}<input value={item.name} onChange={event => { setImageResult(current => ({ ...current, items: current.items.map((food, foodIndex) => foodIndex === index ? { ...food, name: event.target.value } : food) })); setConfirmedFoodNames([]); setCalculatedMeal(null); }} maxLength={120} aria-label={`${t("Food name")} ${index + 1}`} /></label>
                    <button type="button" className="icon-button" aria-label={`${t("Remove")} ${item.name}`} onClick={() => { setImageResult(current => ({ ...current, items: current.items.filter((_, foodIndex) => foodIndex !== index) })); setConfirmedFoodNames([]); setCalculatedMeal(null); }}>×</button>
                  </div>)}
                </div>
                <div className="manual-food-actions">
                  <button type="button" className="secondary" disabled={imageResult.items.length >= MAX_MANUAL_FOODS} onClick={() => { setImageResult(current => ({ ...current, items: [...current.items, { name: "", ingredients: [] }] })); setConfirmedFoodNames([]); setCalculatedMeal(null); }}>{t("Add a food manually")}</button>
                  <button type="button" className="primary" disabled={!imageResult.items.some(item => item.name.trim())} onClick={() => { const names = normalizeManualFoodNames(imageResult.items.map(item => item.name)); setConfirmedFoodNames(names); setCalculatedMeal(null); }}>{t("Confirm foods")}</button>
                </div>
                {confirmedFoodNames.length > 0 && <p className="dataset-note" role="status">{t("Confirmed foods")}: {confirmedFoodNames.join(", ")}</p>}
                <p className="dataset-note">{t("Hidden ingredients cannot be confirmed from a photo. Check with the preparer or package, especially for allergies.")}</p>
              </> : <p className="dataset-note">{t("Analyze a food photo to receive editable food-name suggestions here.")}</p>}
            </section>
          </form>
          <div className="image-analysis-results">
            <PhotoNutritionResults foodNames={confirmedFoodNames} onMealSaved={refreshHistory} onAnalysisChange={setCalculatedMeal} />
          </div>
        </div>
      </section>
      <NutritionAnalysisWorkspace onMealSaved={refreshHistory} onAnalysisChange={setCalculatedMeal} />
      <section className="nutrition-summary-section" aria-labelledby="nutrition-summary-title">
        <div className="section-row">
          <h2 id="nutrition-summary-title">{t("Nutrition summary")}</h2>
          <span className="dataset-note">{calculatedMeal ? t("From the meal analyzed above") : `${t("Approximate estimates")} · ${history.length} ${t("logged meals")}`}</span>
        </div>
        {calculatedMeal ? (
          <div className="card nutrition-card nutrition-summary-card">
            <div className="nutrition-grid">
              {summaryNutrients.map(key => <div key={key}><strong>{calculatedMeal.nutrition[key] === null || calculatedMeal.nutrition[key] === undefined ? t("Unavailable") : `${calculatedMeal.nutrition[key]}${key === "calories" ? ` ${t("kcal")}` : ` ${t("g")}`}`}</strong><span>{t(key)}</span></div>)}
            </div>
          </div>
        ) : historyLoading ? (
          <div className="card empty-state">{t("Loading nutrition summary…")}</div>
        ) : history.length > 0 ? (
          <div className="card nutrition-card nutrition-summary-card">
            <div className="nutrition-grid">
              {summaryNutrients.map(key => <div key={key}><strong>{nutritionTotals[key] === null ? t("Unavailable") : `${nutritionTotals[key]}${key === "calories" ? ` ${t("kcal")}` : ` ${t("g")}`}`}</strong><span>{t(key)}</span></div>)}
            </div>
            {[
              nutritionTotals.protein,
              nutritionTotals.carbs,
              nutritionTotals.fats,
              nutritionTotals.fibre,
            ].every(value => value !== null) ? <NutrientPieChart values={nutritionTotals} title="Logged nutrient totals" /> : <p className="dataset-note">{t("The nutrient chart is unavailable because some saved records do not include every nutrient value.")}</p>}
          </div>
        ) : historyLoadError ? (
          appErrors.includes(historyLoadError) ? null : <Notice notice={{ type: "error", text: historyLoadError }} />
        ) : (
          <div className="card empty-state">
            <Icon name="chart" />
            <span>{t("No meals logged yet. Save or analyze a meal to see your nutrition totals.")}</span>
          </div>
        )}
      </section>
    </div>
  );
}

function formatNutrient(value) {
  return value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? "—" : Number(value);
}

function plannedNutritionPerPerson(plan) {
  const values = plan?.nutrition?.nutrition;
  if (!values || typeof values !== "object") return null;
  const factor = plan.target_scope === "shared" && Number(plan.serving_count) > 0 ? 1 / Number(plan.serving_count) : 1;
  return Object.fromEntries(["calories", "protein", "carbs", "fats", "fibre", "sugar"].map(key => {
    const value = values[key];
    return [key, value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? null : Math.round(Number(value) * factor * 10) / 10];
  }));
}

function localDateInputValue(date = new Date()) {
  const adjusted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return adjusted.toISOString().slice(0, 10);
}

function HistoryPage({ dietaryType, dietaryReady }) {
  const { t, language } = useTranslation();
  const [history, setHistory] = useState([]);
  const [savedPlans, setSavedPlans] = useState([]);
  const [planDays, setPlanDays] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [plansLoading, setPlansLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [plansError, setPlansError] = useState("");
  const [notice, setNotice] = useState(null);
  const [removingId, setRemovingId] = useState(null);
  const [replacementOptions, setReplacementOptions] = useState({});
  const [replacingId, setReplacingId] = useState(null);

  async function loadHistory() {
    setHistoryLoading(true);
    setPlansLoading(true);
    const historyRequest = api("/app/meal-history")
      .then(data => {
        setHistory(Array.isArray(data.history) ? data.history.filter(row => row.family_member_id === null || row.family_member_id === undefined) : []);
        setHistoryError("");
      })
      .catch(error => setHistoryError(error.message || "Unable to load your meal history."))
      .finally(() => setHistoryLoading(false));
    const plansRequest = Promise.all([api("/app/meal-plans"), api("/app/meal-plan-days")])
      .then(([plansData, daysData]) => {
        setSavedPlans(Array.isArray(plansData.mealPlans) ? plansData.mealPlans.filter(plan => (plan.target_scope || "owner") !== "member") : []);
        setPlanDays(Array.isArray(daysData.days) ? daysData.days : []);
        setPlansError("");
      })
      .catch(error => setPlansError(error.message || "Unable to load saved plans."))
      .finally(() => setPlansLoading(false));
    await Promise.all([historyRequest, plansRequest]);
  }

  useEffect(() => {
    Promise.resolve().then(loadHistory);
  }, []);

  async function removeEntry(id) {
    setRemovingId(id);
    setNotice(null);
    try {
      const result = await api(`/app/meal-history/${id}`, { method: "DELETE" });
      await loadHistory();
      if (result.undonePlanConsumption) setNotice({ text: "Meal consumption undone. The planned meal is available again." });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setRemovingId(null);
    }
  }

  async function removeSavedPlan(id) {
    if (!globalThis.confirm(t("Delete this planned meal? This action cannot be undone."))) return;
    setRemovingId(`plan-${id}`);
    try {
      await api(`/app/meal-plans/${id}`, { method: "DELETE" });
      await loadHistory();
    } catch (error) { setNotice({ type: "error", text: error.message }); }
    finally { setRemovingId(null); }
  }

  async function completePlanMeal(id) {
    try {
      await api(`/app/meal-plans/${id}/complete`, { method: "PUT" });
      await loadHistory();
      setNotice({ text: "Meal marked as consumed and added to meal history." });
    } catch (error) { setNotice({ type: "error", text: error.message }); }
  }

  async function loadReplacementOptions(plan) {
    if (replacementOptions[plan.id]) {
      setReplacementOptions(current => ({ ...current, [plan.id]: { ...current[plan.id], open: !current[plan.id].open } }));
      return;
    }
    setReplacementOptions(current => ({ ...current, [plan.id]: { loading: true, options: [], error: "", open: true } }));
    try {
      const [inventory, profileData] = await Promise.all([api("/app/ingredients"), api("/profile")]);
      const savedProfile = profileData.profile || null;
      const budget = Number(plan.budget);
      const result = await api("/app/recommendations", {
        method: "POST",
        body: JSON.stringify({
          mealType: plan.meal_type,
          ...(Number.isFinite(budget) && budget >= PLANNED_MEAL_TYPES.length ? { budget: budget / PLANNED_MEAL_TYPES.length } : {}),
          availableIngredients: (inventory.ingredients || []).map(item => item.name).filter(name => typeof name === "string"),
          availableIngredientsOnly: false,
          includeFamily: savedProfile?.living_mode === "Family mode",
          ...(dietaryReady && dietaryType ? { dietaryType } : {}),
        }),
      });
      const options = plan.target_scope === "shared"
        ? result.sharedMeals || []
        : plan.target_scope === "member"
          ? result.familyRecommendations?.find(member => Number(member.memberId) === Number(plan.family_member_id))?.meals || []
          : result.meals || [];
      setReplacementOptions(current => ({ ...current, [plan.id]: { loading: false, options, open: true, error: options.length ? "" : result.sharedUnavailableReason || result.unavailableReason || "No eligible replacement is available for this meal and saved profile." } }));
    } catch (error) {
      setReplacementOptions(current => ({ ...current, [plan.id]: { loading: false, options: [], open: true, error: error.message || "Unable to load replacement meals." } }));
    }
  }

  async function replacePlannedMeal(plan, meal) {
    if (!meal || consumedPlanIds.has(Number(plan.id))) return;
    setReplacingId(plan.id);
    try {
      await api(`/app/meal-plans/${plan.id}/replace`, {
        method: "PUT",
        body: JSON.stringify({
          name: meal.name,
          mealType: plan.meal_type,
          ingredients: meal.ingredients || [],
          ingredientQuantities: meal.ingredientQuantities || {},
          estimatedCost: meal.estimatedCost ?? null,
          prepTime: Number.isInteger(meal.prepTime) ? meal.prepTime : null,
          preparationMode: meal.preparationMode || "stove",
          description: meal.instructions?.[0] || "",
          instructions: meal.instructions || [],
        }),
      });
      setReplacementOptions(current => { const next = { ...current }; delete next[plan.id]; return next; });
      await loadHistory();
      setNotice({ text: "Planned meal replaced. Other meals in the day were kept." });
    } catch (error) { setNotice({ type: "error", text: error.message }); }
    finally { setReplacingId(null); }
  }

  const diaryDays = buildMealHistoryDiary({ history, savedPlans, planDays });
  const consumedPlanIds = new Set(history.filter(row => row.planned_meal_id !== null && row.planned_meal_id !== undefined).map(row => Number(row.planned_meal_id)));

  function formatDiaryDate(value) {
    if (value === "undated") return t("Date unavailable");
    const date = new Date(`${value}T12:00:00`);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(language || "en", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  }

  function summarizeDiaryMeals(rows, caloriesFor = row => row.calories) {
    const availableValues = (select, items) => items.map(select).filter(value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value))).map(Number);
    const calories = availableValues(caloriesFor, rows);
    const prices = availableValues(row => row.estimated_cost, rows);
    const total = values => values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) * 10) / 10 : null;
    return {
      calories: total(calories),
      price: total(prices),
      caloriePartial: calories.length > 0 && (calories.length < rows.length || rows.some(row => row.nutritionStatus === "incomplete" || row.nutrition?.nutritionStatus === "incomplete")),
      pricePartial: prices.length > 0 && prices.length < rows.length,
    };
  }

  function renderDiaryTotals(label, summary) {
    return <div className="diary-total-row">{label && <strong>{t(label)}</strong>}<span>{summary.calories === null ? t("Calories unavailable") : `${t("Estimated calories")}: ${formatNutrient(summary.calories)} ${t("kcal")}${summary.caloriePartial ? ` · ${t("partial")}` : ""}`}</span><span>{summary.price === null ? t("Price unavailable") : `${t("Estimated cost")}: ₹${formatNutrient(summary.price)}${summary.pricePartial ? ` · ${t("partial")}` : ""}`}</span></div>;
  }

  function renderConsumedMeal(row) {
    return <article className="diary-meal-card diary-meal-card--consumed" key={`consumed-${row.id}`}>
      <div className="diary-meal-heading"><div><strong>{t(row.meal_name)}</strong>{row.family_member_name && <small>{t("For")} {row.family_member_name}</small>}</div><span className="diary-status diary-status--completed">{t("Completed")} ✓</span></div>
      <p className="diary-meal-estimates">{row.calories === null || row.calories === undefined || row.calories === "" ? t("Calories unavailable") : `${formatNutrient(row.calories)} ${t("kcal")}`} <span aria-hidden="true">|</span> {row.estimated_cost === null || row.estimated_cost === undefined || row.estimated_cost === "" ? t("Price unavailable") : `₹${formatNutrient(row.estimated_cost)}`}</p>
      <div className="diary-meal-actions">{row.planned_meal_id ? <button type="button" className="secondary" onClick={() => removeEntry(row.id)} disabled={removingId === row.id}>{t("Undo consumption")}</button> : <button type="button" className="icon-button" aria-label={`${t("Remove")} ${row.meal_name}`} onClick={() => removeEntry(row.id)} disabled={removingId === row.id}><Icon name="trash" /></button>}</div>
    </article>;
  }

  function renderPlannedMeal(plan) {
    const nutrition = plannedNutritionPerPerson(plan);
    const replacement = replacementOptions[plan.id];
    const mealStatus = plan.status === "needs_replacement" ? "Needs replacement" : plan.status === "partially_completed" ? "Partially completed" : "Planned";
    const mealStatusClass = plan.status === "needs_replacement" ? "needs-replacement" : plan.status === "partially_completed" ? "partially_completed" : "planned";
    return <article className="diary-meal-card diary-meal-card--planned" key={`planned-${plan.id}`}>
      <div className="diary-meal-heading"><div><strong>{t(plan.name)}</strong></div><span className={`diary-status diary-status--${mealStatusClass}`}>{t(mealStatus)}</span></div>
      <p className="diary-meal-estimates">{nutrition?.calories === null || nutrition?.calories === undefined || nutrition?.calories === "" ? t("Calories unavailable") : `${formatNutrient(nutrition.calories)} ${t("kcal")}`} <span aria-hidden="true">|</span> {plan.estimated_cost === null || plan.estimated_cost === undefined || plan.estimated_cost === "" ? t("Price unavailable") : `₹${formatNutrient(plan.estimated_cost)}`}</p>
      <div className="saved-plan-actions"><button type="button" className="secondary" disabled={consumedPlanIds.has(Number(plan.id)) || replacingId === plan.id} onClick={() => loadReplacementOptions(plan)}>{replacement?.open ? t("Hide replacements") : t("Replace meal")}</button><button type="button" className="secondary" disabled={consumedPlanIds.has(Number(plan.id)) || plan.status === "needs_replacement"} onClick={() => completePlanMeal(plan.id)}>{t("Mark as consumed")}</button><button type="button" className="icon-button" aria-label={`${t("Delete")} ${plan.name}`} disabled={removingId === `plan-${plan.id}`} onClick={() => removeSavedPlan(plan.id)}><Icon name="trash" /></button></div>
      {replacement?.open && <div className="history-replacement-options">{replacement.loading ? <p role="status">{t("Finding meals that match your saved profile…")}</p> : replacement.error ? <p role="alert">{t(replacement.error)}</p> : replacement.options.map((option, index) => <button type="button" className="history-replacement-option" key={`${plan.id}-${option.name}-${index}`} disabled={replacingId === plan.id} onClick={() => replacePlannedMeal(plan, option)}><span>{t(option.name)}</span><small>{option.estimatedCost === null || option.estimatedCost === undefined ? t("Price unavailable") : `₹${formatNutrient(option.estimatedCost)}`}</small></button>)}</div>}
    </article>;
  }

  return (
    <div className="page">
      <PageHeader eyebrow="Your records" title="Meal history" />
      <Notice notice={notice} />
      {historyError && <Notice notice={{ type: "error", text: historyError }} />}
      {plansError && <Notice notice={{ type: "error", text: plansError }} />}
      <section className="history-day-grid-scroll" aria-label={t("Daily food diary")}>
        {historyLoading || plansLoading ? <div className="card empty-state" role="status">{t("Loading meal history…")}</div> : diaryDays.length ? <div className="history-day-grid">{diaryDays.map((day, dayIndex) => {
          const consumedSummary = summarizeDiaryMeals(day.consumed);
          const plannedSummary = summarizeDiaryMeals(day.pendingPlans, plan => plan.nutrition?.nutrition?.calories);
          const statusLabel = day.status === "completed" ? "Completed" : day.status === "partially_completed" ? "Partially completed" : day.status === "consumption_recorded" ? "Consumption recorded" : "Planned";
          return <article className="card history-day-column" key={day.date}>
            <header className="diary-day-header"><div><p className="eyebrow">{t("Day")} {dayIndex + 1}</p><h2>{formatDiaryDate(day.date)}</h2></div><span className={`diary-status diary-status--${day.status}`}>{t(statusLabel)}</span></header>
            {day.status === "partially_completed" && <p className="diary-day-progress">{day.completedServings}/{day.expectedServings} {t("planned servings completed")}</p>}
            <div className="history-day-meal-scroll"><div className="history-day-meal-rows">{day.slots.map(slot => {
              const projection = getMealHistoryPersonSlot(slot, null);
              const plan = projection.planned[0];
              return <section className="history-day-meal-column" key={slot.mealType}><h3>{mealTypeLabel(slot.mealType, t)}</h3><div className="diary-meal-list">
                {projection.primaryConsumed && <>{renderConsumedMeal(projection.primaryConsumed)}{projection.additionalConsumed.length > 0 && <details className="history-earlier-records"><summary>{projection.additionalConsumed.length} {t("earlier consumption records")}</summary>{projection.additionalConsumed.map(renderConsumedMeal)}</details>}</>}
                {plan && renderPlannedMeal(plan)}
                {!projection.primaryConsumed && !plan && projection.completedElsewhere.length > 0 && <div className="diary-meal-completion-reference" role="status"><strong>{projection.completedElsewhere[0].record.meal_name}</strong><span>{t("Completed on")} {formatDiaryDate(projection.completedElsewhere[0].consumedDate)}</span></div>}
                {!projection.primaryConsumed && !plan && !projection.completedElsewhere.length && <p className="diary-slot-empty">—</p>}
              </div></section>;
            })}{(day.otherConsumed.length > 0 || day.otherPlanned.length > 0) && <section className="history-day-meal-column"><h3>{t("Other meals")}</h3><div className="diary-meal-list">{day.otherConsumed.map(renderConsumedMeal)}{day.otherPlanned.map(renderPlannedMeal)}</div></section>}</div></div>
            <section className="diary-summary-footer" aria-label={t("Daily summary")}>
              <h3>{t("Daily summary")}</h3>
              {day.consumed.length > 0 && renderDiaryTotals("Consumed", consumedSummary)}
              {day.pendingPlans.length > 0 && renderDiaryTotals("Planned · not counted as consumed", plannedSummary)}
            </section>
          </article>;
        })}</div> : <div className="card empty-state"><Icon name="clock" /><span>{plansError ? t("No saved meals or meal plans yet.") : t("No meals recorded yet.")}</span></div>}
      </section>
    </div>
  );
}

function FamilyPage({ go }) {
  const { t } = useTranslation();
  const [members, setMembers] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [name, setName] = useState("");
  const [age, setAge] = useState("");
  const [diet, setDiet] = useState("Vegetarian");
  const [allergies, setAllergies] = useState("");
  const [restrictions, setRestrictions] = useState("");
  const [healthConditions, setHealthConditions] = useState("");
  const [healthGoal, setHealthGoal] = useState("");
  const [notice, setNotice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const data = await api("/app/family");
      setMembers(data.members || []);
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    api("/app/family")
      .then(data => { if (active) setMembers(data.members || []); })
      .catch(error => { if (active) setNotice({ type: "error", text: error.message }); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  function resetForm() {
    setEditingId(null);
    setName("");
    setAge("");
    setDiet("Vegetarian");
    setAllergies("");
    setRestrictions("");
    setHealthConditions("");
    setHealthGoal("");
  }

  function startEdit(member) {
    setEditingId(member.id);
    setName(member.name || "");
    setAge(String(member.age ?? ""));
    setDiet(FAMILY_DIETARY_PREFERENCES.includes(member.dietary_type) ? member.dietary_type : "Vegetarian");
    setAllergies(Array.isArray(member.allergies) ? member.allergies.join(", ") : "");
    setRestrictions(Array.isArray(member.restrictions) ? member.restrictions.join(", ") : "");
    setHealthConditions(Array.isArray(member.health_conditions) ? member.health_conditions.join(", ") : "");
    setHealthGoal(member.health_goal || "");
    setNotice(null);
  }

  async function addOrUpdate(event) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await api("/app/family", {
        method: "POST",
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          name,
          age: Number(age),
          dietaryType: diet,
          allergies: commaSeparatedValues(allergies),
          restrictions: commaSeparatedValues(restrictions),
          healthConditions: commaSeparatedValues(healthConditions),
          healthGoal,
        }),
      });
      const wasEditing = Boolean(editingId);
      resetForm();
      await load();
      setNotice({ text: wasEditing ? "Family member saved." : "Family member added." });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function remove(id) {
    setNotice(null);
    try {
      await api(`/app/family/${id}`, { method: "DELETE" });
      if (editingId === id) resetForm();
      await load();
      setNotice({ text: "Family member removed." });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    }
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="Private to your account"
        title="Family profiles"
        action={<button className="secondary" onClick={() => go("profile")}>{t("Edit family details")}</button>}
      />
      <form className="card inline-form family-add-form" onSubmit={addOrUpdate}>
        {notice && <Notice notice={notice} />}
        <input value={name} onChange={event => setName(event.target.value)} placeholder={t("Member name")} aria-label={t("Member name")} required />
        <input type="number" min="1" max="120" step="1" value={age} onChange={event => setAge(event.target.value)} placeholder={t("Age")} aria-label={t("Age")} required />
        <select value={diet} onChange={event => setDiet(event.target.value)} aria-label={t("Dietary preference")}>
          {FAMILY_DIETARY_PREFERENCES.filter(value => value !== "Custom").map(value => <option key={value} value={value}>{t(value)}</option>)}
        </select>
        <input value={allergies} onChange={event => setAllergies(event.target.value)} placeholder={t("Allergies")} aria-label={t("Allergies")} />
        <input value={restrictions} onChange={event => setRestrictions(event.target.value)} placeholder={t("Food or health restrictions")} aria-label={t("Food or health restrictions")} />
        <input value={healthConditions} onChange={event => setHealthConditions(event.target.value)} placeholder={t("Health conditions (optional)")} aria-label={t("Health conditions")} />
        <input value={healthGoal} onChange={event => setHealthGoal(event.target.value)} maxLength={150} placeholder={t("Health goal (optional)")} aria-label={t("Health goal")} />
        <button className="primary" disabled={busy}>{busy ? t("Saving…") : t(editingId ? "Save" : "Add member")}</button>
        {editingId && <button type="button" className="secondary" onClick={resetForm}>{t("Cancel")}</button>}
      </form>
      <div className="family-grid">
        {loading ? (
          <div className="empty-state card">{t("Loading family profiles…")}</div>
        ) : members.length ? members.map(member => (
          <article className="card member-card" key={member.id}>
            <div className="member-heading"><Icon name="user" /><h2>{member.name}</h2></div>
            <p>{member.age ? `${member.age} ${t("years old")}` : t("Age not set")} · {t(member.dietary_type || "Diet not set")}</p>
            <div className="member-profile-details">
              <small><strong>{t("Allergies")}:</strong> {member.allergies.map(value => t(value)).join(", ") || t("None listed")}</small>
              <small><strong>{t("Restrictions")}:</strong> {member.restrictions.map(value => t(value)).join(", ") || t("None listed")}</small>
              {member.health_conditions?.length > 0 && <small><strong>{t("Health conditions")}:</strong> {member.health_conditions.map(value => t(value)).join(", ")}</small>}
              {member.health_goal && <small><strong>{t("Health goal")}:</strong> {t(member.health_goal)}</small>}
            </div>
            <div className="member-card-actions">
              <button type="button" className="secondary" onClick={() => startEdit(member)}>{t("Edit")}</button>
              <button type="button" className="icon-button" aria-label={`${t("Remove")} ${member.name}`} onClick={() => remove(member.id)}><Icon name="trash" /></button>
            </div>
          </article>
        )) : (
          <div className="empty-state card"><Icon name="users" /><span>{t("No family members have been added.")}</span></div>
        )}
      </div>
    </div>
  );
}

function FamilyMealsPage() {
  const { t } = useTranslation();
  const [members, setMembers] = useState([]);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [generating, setGenerating] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState(null);
  const [durationChoice, setDurationChoice] = useState("7");
  const [customDuration, setCustomDuration] = useState("14");
  const requestKeyRef = useRef(null);

  async function load() {
    const [familyData, planData] = await Promise.all([
      api("/app/family"), api("/app/meal-plans"),
    ]);
    return {
      members: Array.isArray(familyData.members) ? familyData.members : [],
      plans: Array.isArray(planData.mealPlans) ? planData.mealPlans : [],
    };
  }

  function acceptLoadedData(data) {
    setMembers(data.members);
    setPlans(data.plans);
    setLoadError("");
    setNotice(null);
  }

  useEffect(() => {
    let active = true;
    load().then(data => { if (active) acceptLoadedData(data); })
      .catch(error => { if (active) { const message = error.message || "Unable to load family meals."; setLoadError(message); setNotice({ type: "error", text: message }); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function refresh() {
    try { acceptLoadedData(await load()); }
    catch (error) { setNotice({ type: "error", text: error.message || "Unable to load family meals." }); }
  }

  async function generateFamilyPlan() {
    const durationDays = durationChoice === "custom" ? Number(customDuration) : Number(durationChoice);
    if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 365) {
      setNotice({ type: "error", text: "Choose a custom plan length from 1 to 365 days." });
      return;
    }
    if (!members.length) {
      setNotice({ type: "error", text: "Add at least one family member before generating family meals." });
      return;
    }
    setGenerating(true);
    setNotice(null);
    try {
      const [profileData, inventoryData, familyData] = await Promise.all([api("/profile"), api("/app/ingredients"), api("/app/family")]);
      const currentMembers = Array.isArray(familyData.members) ? familyData.members : [];
      setMembers(currentMembers);
      if (!currentMembers.length) throw new Error("No saved family members were found for this account. Add a family member and try again.");
      const profile = profileData.profile || {};
      const monthlyBudget = Number(profile.monthly_budget ?? profile.monthlyBudget);
      const mealBudget = Number.isFinite(monthlyBudget) && monthlyBudget > 0 ? monthlyBudget / 120 / currentMembers.length : undefined;
      const availableIngredients = (inventoryData.ingredients || []).map(item => item.name).filter(name => typeof name === "string");
      const recommendations = await Promise.all(PLANNED_MEAL_TYPES.map(mealType => api("/app/recommendations", {
        method: "POST",
        body: JSON.stringify({
          mealType,
          ...(mealBudget === undefined ? {} : { budget: mealBudget }),
          availableIngredients,
          availableIngredientsOnly: false,
          includeFamily: true,
          ...(profile.dietary_type || profile.dietaryType ? { dietaryType: profile.dietary_type || profile.dietaryType } : {}),
        }),
      })));
      for (let index = 0; index < PLANNED_MEAL_TYPES.length; index += 1) {
        const mealType = PLANNED_MEAL_TYPES[index];
        const result = recommendations[index];
        for (const member of currentMembers) {
          const memberResult = (result.familyRecommendations || []).find(item => Number(item.memberId) === Number(member.id));
          if (!memberResult) throw new Error(`No recommendation response was returned for ${member.name} — ${mealType}. No family plan was saved.`);
          if (!Array.isArray(memberResult.meals) || memberResult.meals.length === 0) {
            const reason = typeof memberResult.unavailableReason === "string" ? ` ${memberResult.unavailableReason}` : "";
            throw new Error(`No eligible ${mealType} was found for ${member.name}.${reason} No family plan was saved.`);
          }
        }
      }
      const days = buildFamilyCalendarDays({ durationDays, startDate: localDateInputValue(), recommendations, budget: mealBudget ?? null });
      if (days.length !== durationDays || days.some(day => day.meals.length !== currentMembers.length * PLANNED_MEAL_TYPES.length)) throw new Error("The family planner did not build four slots for every member and day. No plan was saved.");
      const requestSignature = JSON.stringify({ durationDays, days });
      if (!requestKeyRef.current || requestKeyRef.current.signature !== requestSignature) {
        requestKeyRef.current = { signature: requestSignature, key: globalThis.crypto?.randomUUID?.() || `family-plan-${Date.now()}-${Math.random().toString(16).slice(2)}` };
      }
      const saved = await api("/app/meal-plans/batch", {
        method: "POST",
        body: JSON.stringify({ durationDays, days, requestKey: requestKeyRef.current.key }),
      });
      if (saved.plan?.durationDays !== durationDays || saved.plan?.days !== durationDays) throw new Error("The saved family plan duration did not match the selected duration.");
      requestKeyRef.current = null;
      acceptLoadedData(await load());
      setNotice({ text: `${durationDays} days of individually screened family meal plans were saved.` });
    } catch (error) {
      setNotice({ type: "error", text: error.message || "Unable to generate family meal plans." });
    } finally {
      setGenerating(false);
    }
  }

  async function removeAssignment(plan, member) {
    setBusyId(`${plan.id}-${member.id}`);
    try {
      const path = plan.target_scope === "shared"
        ? `/app/meal-plans/${plan.id}/family-members/${member.id}`
        : `/app/meal-plans/${plan.id}`;
      await api(path, { method: "DELETE" });
      await refresh();
    } catch (error) { setNotice({ type: "error", text: error.message }); }
    finally { setBusyId(null); }
  }

  async function replace(plan, member) {
    const key = `${plan.id}-${member.id}`;
    setBusyId(key);
    try {
      const [inventoryData, profileData] = await Promise.all([api("/app/ingredients"), api("/profile")]);
      const result = await api("/app/recommendations", {
        method: "POST",
        body: JSON.stringify({
          mealType: plan.meal_type,
          ...(Number(plan.budget) > 0 ? { budget: Number(plan.budget) } : {}),
          availableIngredients: (inventoryData.ingredients || []).map(item => item.name).filter(Boolean),
          availableIngredientsOnly: false,
          includeFamily: true,
          ...(profileData.profile?.dietary_type ? { dietaryType: profileData.profile.dietary_type } : {}),
        }),
      });
      const currentName = String(plan.name || "").toLocaleLowerCase();
      const candidate = result.familyRecommendations?.find(item => Number(item.memberId) === Number(member.id))?.meals?.find(item => String(item.name || "").toLocaleLowerCase() !== currentName);
      if (!candidate) throw new Error("No eligible replacement is available for this family member and meal slot.");
      await api(plan.target_scope === "shared"
        ? `/app/meal-plans/${plan.id}/family-members/${member.id}/replace`
        : `/app/meal-plans/${plan.id}/replace`, {
        method: "PUT",
        body: JSON.stringify({ name: candidate.name, mealType: plan.meal_type, ingredients: candidate.ingredients || [], ingredientQuantities: candidate.ingredientQuantities || {}, estimatedCost: candidate.estimatedCost ?? null, prepTime: candidate.prepTime ?? null, preparationMode: candidate.preparationMode || "stove", instructions: candidate.instructions || [] }),
      });
      await refresh();
      setNotice({ text: "Individual meal replaced." });
    } catch (error) { setNotice({ type: "error", text: error.message }); }
    finally { setBusyId(null); }
  }

  const slots = ["breakfast", "lunch", "snacks", "dinner"];
  const planMemberIds = plan => {
    const raw = plan.assignedFamilyMemberIds ?? plan.assigned_family_member_ids;
    if (Array.isArray(raw)) return raw.map(Number);
    try { const parsed = JSON.parse(raw || "[]"); return Array.isArray(parsed) ? parsed.map(Number) : []; }
    catch { return []; }
  };
  const assigned = (plan, member) => (plan.target_scope || plan.targetScope) === "member"
    ? Number(plan.family_member_id ?? plan.familyMemberId) === Number(member.id)
    : (plan.target_scope || plan.targetScope) === "shared" && planMemberIds(plan).some(id => id === Number(member.id));
  const perMemberValues = plan => {
    const factor = (plan.target_scope || plan.targetScope) === "shared" && Number(plan.serving_count ?? plan.servingCount) > 0 ? 1 / Number(plan.serving_count ?? plan.servingCount) : 1;
    const nutrition = plan.nutrition?.nutrition || {};
    const value = key => {
      const amount = nutrition[key];
      return amount === null || amount === undefined || amount === "" || !Number.isFinite(Number(amount)) ? null : Math.round(Number(amount) * factor * 10) / 10;
    };
    const cost = plan.estimated_cost ?? plan.estimatedCost;
    return {
      nutrition: Object.fromEntries(["calories", "protein", "carbs", "fats", "fibre", "sugar"].map(key => [key, value(key)])),
      partialNutrients: plan.nutrition?.nutritionStatus === "incomplete" ? (plan.nutrition.unavailableNutrients || []) : [],
      cost: cost === null || cost === undefined || cost === "" || !Number.isFinite(Number(cost)) ? null : Math.round(Number(cost) * factor * 100) / 100,
    };
  };

  return <div className="page family-meals-page">
    <PageHeader eyebrow="Individual family schedules" title="Family meals" />
    {notice && <Notice notice={notice} />}
    <section className="card family-meal-generator">
      <div><p className="eyebrow">{t("Personalized family schedule")}</p><h2>{t("How long would you like your family meal plan?")}</h2><p>{t("Each family member receives meals screened against their own saved profile.")}</p></div>
      <div className="planner-duration-options" role="group" aria-label={t("Meal plan duration")}>
        {[ ["7", "7 days", "One-week plan"], ["30", "30 days", "Monthly plan"], ["custom", "Custom duration", "Choose your preferred number of days"] ].map(([value, label, description]) => <button type="button" key={value} className={`planner-duration-option${durationChoice === value ? " is-selected" : ""}`} aria-pressed={durationChoice === value} onClick={() => setDurationChoice(value)} disabled={generating}><strong>{t(label)}</strong><span>{t(description)}</span></button>)}
      </div>
      {durationChoice === "custom" && <label className="family-custom-duration">{t("Number of days")}<input type="number" min="1" max="365" step="1" value={customDuration} onChange={event => setCustomDuration(event.target.value)} disabled={generating} /></label>}
      <button type="button" className="primary" onClick={generateFamilyPlan} disabled={loading || generating || !members.length}>{generating ? t("Generating individual meal plans…") : t("Generate family meal plans")}</button>
      {!members.length && !loading && <p className="family-meals-empty-note">{t("Add family profiles before generating individual meal plans.")}</p>}
    </section>
    {loading ? <div className="card empty-state" role="status">{t("Loading family meals…")}</div>
      : loadError ? <div className="card empty-state" role="alert">{t(loadError)}</div>
      : !members.length ? <div className="card empty-state">{t("Add family profiles before viewing individual meal schedules.")}</div>
        : members.map(member => {
          const memberPlans = plans.filter(plan => assigned(plan, member));
          const dates = [...new Set(memberPlans.map(plan => plan.plan_date).filter(Boolean))].sort();
          return <section className="family-meals-member" key={member.id} aria-labelledby={`family-meals-${member.id}`}>
            <h2 id={`family-meals-${member.id}`}>{member.name}</h2>
            {!dates.length && <div className="card empty-state family-meals-empty">{t("No meals have been assigned to")} {member.name} {t("yet.")}</div>}
            {dates.map((date, dayIndex) => {
              const dayPlans = memberPlans.filter(plan => plan.plan_date === date);
              return <article className="card family-meals-day" key={`${member.id}-${date}`}>
                <p className="eyebrow">{t("Day")} {dayIndex + 1}</p><h3>{new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</h3>
                <div className="family-meals-slots">{slots.map(slot => {
                  const candidates = dayPlans.filter(item => String(item.meal_type).toLowerCase() === slot).sort((first, second) => String(second.created_at || "").localeCompare(String(first.created_at || "")) || Number(second.id) - Number(first.id));
                  const plan = candidates[0];
                  const values = plan ? perMemberValues(plan) : null;
                  const key = plan ? `${plan.id}-${member.id}` : "";
                  return <div className="family-meal-slot" key={slot}>
                    <h4>{t(slot === "snacks" ? "Snacks" : slot[0].toUpperCase() + slot.slice(1))}</h4>
                    {!plan ? <p className="family-meal-unavailable">{t("No meal planned")}</p> : <>
                      <strong>{plan.name}</strong>
                      <div className="family-meal-nutrients">{[["calories", "Calories", "kcal"], ["protein", "Protein", "g"], ["carbs", "Carbohydrates", "g"], ["fats", "Fat", "g"], ["fibre", "Fibre", "g"], ["sugar", "Sugar", "g"]].map(([keyName, label, unit]) => <span key={keyName}><small>{t(label)}</small><strong>{values.nutrition[keyName] === null ? t("Unavailable") : `${values.nutrition[keyName]} ${t(unit)}`}{values.nutrition[keyName] !== null && values.partialNutrients.includes(keyName) && <em>{t("Partial")}</em>}</strong></span>)}</div>
                      <p className="family-meal-values">{values.cost === null ? t("Price unavailable") : `${t("Estimated price")}: ₹${values.cost}`}</p>
                      <p className="family-meal-status">{t("Planned")}</p>
                      <div className="family-meal-actions">
                        <button type="button" className="secondary" disabled={busyId === key || plan.status === "completed"} onClick={() => replace(plan, member)}>{t("Replace meal")}</button>
                        <button type="button" className="text-button" disabled={busyId === key || plan.status === "completed"} onClick={() => removeAssignment(plan, member)}>{t("Remove")}</button>
                      </div>
                    </>}
                  </div>;
                })}</div>
              </article>;
            })}
          </section>;
        })}
  </div>;
}

const ASSISTANT_PROMPTS = [
  "What are good protein options?",
  "Suggest recipes from ingredients",
  "How are allergies handled?",
  "How does meal budget work?",
];

const ASSISTANT_AVATARS = [
  ["leaf", "Leaf", "🌿"], ["bowl", "Meal bowl", "🥣"], ["spark", "Spark", "✨"],
  ["lion", "Lion", "🦁"], ["panda", "Panda", "🐼"], ["bear", "Bear", "🐻"],
  ["elephant", "Elephant", "🐘"], ["tiger", "Tiger", "🐯"], ["penguin", "Penguin", "🐧"],
  ["girl", "Girl", "👧"], ["boy", "Boy", "👦"], ["web-hero", "Web hero", "🕸️"],
  ["masked-hero", "Masked hero", "🥷"], ["green-hero", "Green strong hero", "💪"], ["flying-hero", "Flying hero", "🦸"],
];
const ASSISTANT_AVATAR_GLYPHS = Object.fromEntries(ASSISTANT_AVATARS.map(([id, , glyph]) => [id, glyph]));

function AssistantPage() {
  const { t } = useTranslation();
  const [conversationKey] = useState(getAssistantConversationKey);
  const [initialConversation] = useState(() => readAssistantConversation(conversationKey));
  const [messages, setMessages] = useState(initialConversation.messages);
  const messagesRef = useRef(initialConversation.messages);
  const [message, setMessage] = useState(initialConversation.draft);
  const draftRef = useRef(initialConversation.draft);
  const scrollTopRef = useRef(initialConversation.scrollTop);
  const chatMessagesRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [assistantProfile, setAssistantProfile] = useState({ nickname: "", skipped: false });
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [nickname, setNickname] = useState("");
  const [appearanceSaving, setAppearanceSaving] = useState(false);
  const [appearanceError, setAppearanceError] = useState("");
  const [nicknameLoading, setNicknameLoading] = useState(true);
  const [nicknameSaving, setNicknameSaving] = useState(false);
  const [showNicknameEditor, setShowNicknameEditor] = useState(false);
  const [aiConfigured, setAiConfigured] = useState(null);
  const assistantTurnCount = useRef(initialConversation.messages.filter(item => item.role === "assistant").length);
  const greeting = getAssistantGreeting(assistantProfile.nickname, t);

  const persistConversation = useCallback((nextMessages = messagesRef.current, nextDraft = draftRef.current) => {
    saveAssistantConversation(conversationKey, { messages: nextMessages, draft: nextDraft, scrollTop: scrollTopRef.current });
  }, [conversationKey]);

  function appendMessage(item) {
    messagesRef.current = [...messagesRef.current, item].slice(-200);
    setMessages(messagesRef.current);
    persistConversation();
  }

  function changeDraft(value) {
    draftRef.current = value;
    setMessage(value);
    persistConversation();
  }

  useEffect(() => {
    const pane = chatMessagesRef.current;
    if (pane) pane.scrollTop = scrollTopRef.current;
    const save = () => persistConversation();
    window.addEventListener("pagehide", save);
    return () => {
      save();
      window.removeEventListener("pagehide", save);
    };
  }, [conversationKey, persistConversation]);

  useEffect(() => {
    api("/app/assistant-profile").then(data => {
      setAssistantProfile(data.assistant);
      setNickname(data.assistant.nickname);
      setAiConfigured(Boolean(data.aiConfigured));
    }).catch(() => {}).finally(() => setNicknameLoading(false));
  }, []);

  async function saveNickname() {
    const cleanNickname = nickname.trim();
    if (!cleanNickname) {
      setNickname(assistantProfile.nickname || "");
      setShowNicknameEditor(false);
      return;
    }
    setNicknameSaving(true);
    try {
      const data = await api("/app/assistant-profile", { method: "PUT", body: JSON.stringify({ nickname: cleanNickname, skipped: false }) });
      setAssistantProfile(data.assistant);
      setNickname(data.assistant.nickname || "");
      setShowNicknameEditor(false);
    } catch (error) {
      appendMessage({ role: "error", text: error.message });
    } finally {
      setNicknameSaving(false);
    }
  }

  async function saveAppearance(event) {
    event.preventDefault();
    setAppearanceSaving(true);
    setAppearanceError("");
    try {
      const data = await api("/app/assistant-profile", { method: "PUT", body: JSON.stringify({ avatar: assistantProfile.avatar || "leaf", theme: assistantProfile.theme || "sage" }) });
      setAssistantProfile(data.assistant);
      setAvatarPickerOpen(false);
    } catch (error) {
      setAppearanceError(error.message || "Appearance could not be saved.");
    } finally { setAppearanceSaving(false); }
  }

  async function submitPrompt(promptText) {
    const text = promptText.trim();
    if (!text || busy) return;
    changeDraft("");
    appendMessage({ role: "user", text });
    setBusy(true);
    try {
      const history = messagesRef.current.filter(item => ["user", "assistant"].includes(item.role)).slice(-12).map(item => ({ role: item.role, content: item.text }));
      const d = await api("/app/assistant", { method: "POST", body: JSON.stringify({ message: text, history, useNickname: assistantTurnCount.current > 0 && assistantTurnCount.current % 3 === 0 }) });
      assistantTurnCount.current += 1;
      setAiConfigured(Boolean(d.configured));
      appendMessage({ role: "assistant", text: sanitizeAssistantReply(d.reply, greeting) });
    } catch (error) {
      appendMessage({ role: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  function send(event) {
    event.preventDefault();
    submitPrompt(message);
  }

  return (
    <div className="page">
      <PageHeader eyebrow="Food and nutrition assistant" title="Food assistant" />
      {aiConfigured === false && <p className="dataset-note assistant-mode-note" role="status">{t("Local fallback is active. Set ASSISTANT_API_KEY on the backend to enable external AI answers.")}</p>}
      {aiConfigured === true && <p className="dataset-note assistant-mode-note" role="status">{t("External AI is configured. Provider availability is checked when you send a message.")}</p>}
      {!nicknameLoading && <section className="card assistant-nickname-card">
        {showNicknameEditor ? <>
          <div><p className="eyebrow">{t("Optional personalization")}</p><h2>{t("Set nickname")}</h2></div>
          <label>{t("Nickname")}<input value={nickname} onChange={event => setNickname(event.target.value)} autoFocus /></label>
          <div className="assistant-nickname-actions"><button type="button" className="primary" disabled={nicknameSaving} onClick={saveNickname}>{t("Okay")}</button><button type="button" className="secondary" disabled={nicknameSaving} onClick={() => { setNickname(assistantProfile.nickname || ""); setShowNicknameEditor(false); }}>{t("Cancel")}</button></div>
        </> : <>
          <div><p className="eyebrow">{t("Optional personalization")}</p><h2>{assistantProfile.nickname ? t("Your assistant nickname") : t("Use Food Assistant without a nickname")}</h2>{assistantProfile.nickname && <p>{t("The assistant will call you")} {assistantProfile.nickname}.</p>}</div>
          <button type="button" className="secondary" onClick={() => { setNickname(assistantProfile.nickname || ""); setShowNicknameEditor(true); }}>{assistantProfile.nickname ? t("Change nickname") : t("Set nickname")}</button>
        </>}
      </section>}
      {!nicknameLoading && <form className="card assistant-appearance" onSubmit={saveAppearance}>
        <div><p className="eyebrow">{t("Personalize Assistant")}</p><h2>{t("Customize Appearance")}</h2></div>
        {appearanceError && <Notice notice={{ type: "error", text: appearanceError }} />}
        {avatarPickerOpen ? <fieldset className="assistant-avatar-picker" id="assistant-avatar-picker"><legend>{t("Choose an avatar")}</legend><div className="assistant-avatar-grid">{ASSISTANT_AVATARS.map(([id, label, glyph]) => <button type="button" key={id} className={`assistant-avatar-choice${(assistantProfile.avatar || "leaf") === id ? " is-selected" : ""}`} aria-label={t(label)} title={t(label)} aria-pressed={(assistantProfile.avatar || "leaf") === id} onClick={() => setAssistantProfile(current => ({ ...current, avatar: id }))}><span aria-hidden="true">{glyph}</span></button>)}</div></fieldset> : <div className="assistant-avatar-summary"><span className="assistant-avatar-preview" role="img" aria-label={t(ASSISTANT_AVATARS.find(([id]) => id === (assistantProfile.avatar || "leaf"))?.[1] || "Leaf")}>{ASSISTANT_AVATAR_GLYPHS[assistantProfile.avatar] || ASSISTANT_AVATAR_GLYPHS.leaf}</span><button type="button" className="secondary assistant-avatar-change" aria-expanded={false} aria-controls="assistant-avatar-picker" onClick={() => setAvatarPickerOpen(true)}>{t("Change Avatar")}</button></div>}
        <label>{t("Choose Background")}<select value={assistantProfile.theme || "sage"} onChange={event => setAssistantProfile(current => ({ ...current, theme: event.target.value }))}><option value="sage">{t("Sage")}</option><option value="sand">{t("Warm sand")}</option><option value="night">{t("Night")}</option></select></label>
        <button type="submit" className="secondary" disabled={appearanceSaving}>{appearanceSaving ? t("Saving…") : t("Save appearance")}</button>
      </form>}
      <div className="assistant-suggestions">
        {ASSISTANT_PROMPTS.map(prompt => (
          <button key={prompt} type="button" className="secondary" onClick={() => submitPrompt(prompt)} disabled={busy}>{t(prompt)}</button>
        ))}
      </div>
      <div className={`chat-card card assistant-theme-${assistantProfile.theme || "sage"}`}>
        <div className="chat-messages" ref={chatMessagesRef} onScroll={event => { scrollTopRef.current = event.currentTarget.scrollTop; }}>
          {!nicknameLoading && messages.length === 0 && <div className="chat-message assistant" key="assistant-greeting"><span className={`assistant-avatar assistant-avatar-${assistantProfile.avatar || "leaf"}`} aria-hidden="true">{ASSISTANT_AVATAR_GLYPHS[assistantProfile.avatar] || ASSISTANT_AVATAR_GLYPHS.leaf}</span>{greeting}</div>}
          {messages.map((m, i) => <div className={`chat-message ${m.role}`} key={i}>{m.role === "assistant" && <span className={`assistant-avatar assistant-avatar-${assistantProfile.avatar || "leaf"}`} aria-hidden="true">{ASSISTANT_AVATAR_GLYPHS[assistantProfile.avatar] || ASSISTANT_AVATAR_GLYPHS.leaf}</span>}{t(m.text)}</div>)}
          {busy && <div className="chat-message assistant">{t("Thinking…")}</div>}
        </div>
        <form onSubmit={send}>
          <input value={message} onChange={e => changeDraft(e.target.value)} placeholder={t("Ask about recipes or nutrition…")} required />
          <button className="primary" disabled={busy}>{busy ? t("Please wait…") : t("Send")}</button>
        </form>
      </div>
    </div>
  );
}

function SettingsPage({ theme, setTheme }) {
  const { language, setLanguage, t } = useTranslation();
  const [notifications, setNotifications] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    api("/app/settings")
      .then(d => setNotifications(Boolean(d.settings.notifications)))
      .catch(error => setNotice({ type: "error", text: error.message }))
      .finally(() => setLoading(false));
  }, []);

  async function changeLanguage(event) {
    const selected = event.target.value;
    setLanguage(selected);
    setNotice(null);
    try {
      await api("/app/settings", { method: "PUT", body: JSON.stringify({ language: selected }) });
      setNotice({ text: "Language preference saved." });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    }
  }

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await api("/app/settings", { method: "PUT", body: JSON.stringify({ theme, language, notifications }) });
      setNotice({ text: "Settings saved." });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <PageHeader eyebrow="Preferences" title="Settings" />
      <form className="card form-grid" onSubmit={save}>
        <Notice notice={notice} />
        <label>{t("Theme")}<select value={theme} onChange={e => setTheme(e.target.value)} disabled={loading}><option value="light">{t("Light")}</option><option value="dark">{t("Dark")}</option></select></label>
        <label>{t("Language")}<select value={language} onChange={changeLanguage} disabled={loading}>{Object.entries(languageNames).map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></label>
        <label className="toggle-row"><span>{t("Meal notifications")}</span><input type="checkbox" checked={notifications} onChange={e => setNotifications(e.target.checked)} disabled={loading} /></label>
        <button className="primary" disabled={busy || loading}>{busy ? t("Saving…") : t("Save settings")}</button>
      </form>
    </div>
  );
}

export default App;
