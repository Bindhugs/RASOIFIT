import { useCallback, useEffect, useRef, useState } from "react";
import { api, clearSession, consumeExpiredSessionFlag, getToken, setSession } from "./services/api";
import { languageNames, useTranslation } from "./i18n";
import { parseIngredientInput, uniqueIngredients, replaceIngredient } from "./services/ingredients";
import { buildCalendarDays, PLANNED_MEAL_TYPES } from "./services/mealPlanCalendar";
import NutritionAnalysisWorkspace from "./components/NutritionAnalysisWorkspace";
import PhotoNutritionResults from "./components/PhotoNutritionResults";
import ProgressBar from "./components/ProgressBar";
import useProgress from "./hooks/useProgress";
import { MAX_MANUAL_FOODS, addManualFoodEntry, editManualFoodEntry, normalizeManualFoodNames, removeManualFoodEntry, shouldOfferManualFoodEntry } from "./services/manualFoodEntries";
import { optimizeFoodImage } from "./services/optimizeFoodImage";
import vegetarianBowl from "./assets/food/vegetarian-bowl-illustration.svg";
import nonVegetarianBowl from "./assets/food/non-vegetarian-bowl-illustration.svg";
import "./App.css";

const navItems = [
  ["dashboard", "Dashboard", "dashboard"],
  ["planner", "Food planner", "calendar"],
  ["nutrition", "Nutrition", "chart"],
  ["swaps", "Healthy food swaps", "meal"],
  ["history", "Meal history", "clock"],
  ["family", "Family", "users"],
  ["assistant", "Food assistant", "message"],
  ["profile", "My profile", "user"],
  ["settings", "Settings", "sliders"],
];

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
const MAX_FAMILY_MEMBERS = 20;

function foodThemeFor(dietaryType) {
  if (dietaryType === "Non-vegetarian") return "non-vegetarian";
  if (dietaryType === "Eggetarian") return "eggetarian";
  return "vegetarian";
}

function emptyFamilyMember() {
  return { id: null, name: "", age: "", dietaryType: "", customDietaryType: "", allergies: "", restrictions: "", healthGoal: "", healthConditions: "" };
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
  const [route, setRoute] = useState(routeFromHash);
  const [token, setToken] = useState(() => getToken());
  const [sessionExpired, setSessionExpired] = useState(() => consumeExpiredSessionFlag());
  const [theme, setTheme] = useState(() => localStorage.getItem("rasoifit-theme") || "light");
  const [dietaryType, setDietaryType] = useState("Vegetarian");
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
    const onHash = () => setRoute(routeFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    function onUnauthorized() {
      clearSession();
      setToken(null);
      setSessionExpired(true);
      setDietaryType("Vegetarian");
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
      setDietaryLoadError(null);
    }).catch(error => {
      if (!active) return;
      if (error.message.startsWith("Profile not found.")) {
        setDietaryLoadError(null);
      } else {
        setDietaryLoadError(error.message);
      }
    }).finally(() => {
      if (active) setDietaryReady(true);
    });
    return () => { active = false; };
  }, [token]);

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
        setDietaryType={setDietaryType}
      />
    );
  }

  return (
    <div className="app-shell">
      {mobileNavOpen && <button className="nav-backdrop" aria-label={t("Close navigation")} onClick={() => setMobileNavOpen(false)} />}
      <aside className={`sidebar ${mobileNavOpen ? "open" : ""}`}>
        <button className="brand" aria-label="RASOIFIT" onClick={() => go("dashboard")}><img src="/logo.png" alt="" /></button>
        <nav>
          {navItems.map(([key, label, icon]) => <button key={key} className={route === key ? "active" : ""} onClick={() => { go(key); setMobileNavOpen(false); }}><Icon name={icon} className="nav-icon" /><span>{t(label)}</span></button>)}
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
              <img src={foodTheme === "non-vegetarian" ? nonVegetarianBowl : vegetarianBowl} alt="" />
              <span>{t(dietaryType)}</span>
            </button>
            <button className="theme-toggle" onClick={toggleTheme} aria-label={t("Toggle theme")}>{t(theme === "light" ? "Dark mode" : "Light mode")}</button>
          </div>
        </header>
        {appErrors.map(error => <Notice key={error} notice={{ type: "error", text: error }} />)}
        {route === "dashboard" && <DashboardPage go={go} dietaryType={dietaryType} onDietaryTypeChange={changeDietaryType} dietaryReady={dietaryReady} />}
        {route === "planner" && <PlannerPage dietaryType={dietaryType} dietaryReady={dietaryReady} />}
        {route === "nutrition" && <NutritionPage appErrors={appErrors} />}
        {route === "swaps" && <HealthySwapsPage />}
        {route === "history" && <HistoryPage />}
        {route === "family" && <FamilyPage go={go} />}
        {route === "assistant" && <AssistantPage />}
        {route === "profile" && <ProfilePage dietaryType={dietaryType} onDietaryTypeChange={setLoadedDietaryType} onDietaryPreferenceChange={changeDietaryType} dietaryReady={dietaryReady} onDietaryPreferenceSaved={clearDietarySaveError} />}
        {route === "settings" && <SettingsPage theme={theme} setTheme={setTheme} />}
        {!navItems.some(([key]) => key === route) && <DashboardPage go={go} dietaryType={dietaryType} onDietaryTypeChange={changeDietaryType} dietaryReady={dietaryReady} />}
      </main>
    </div>
  );
}

function LandingPage({ go, theme, setTheme, dietaryType, setDietaryType }) {
  const { t } = useTranslation();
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
          <button className="secondary" onClick={() => go("login")}>{t("Log in")}</button>
          <button className="primary" onClick={() => go("register")}>{t("Get Started")}</button>
        </div>
      </nav>
      <section className="hero-section">
        <div>
          <p className="eyebrow">Everyday nutrition, made understandable</p>
          <h1>Understand food. <em>Build balanced meals.</em></h1>
          <p className="hero-copy">RASOIFIT helps you learn about nutrition, make balanced meals from everyday ingredients and explore practical food choices.</p>
          <p className="hero-proof">Clear, approachable nutrition information for real routines — not a one-size-fits-all diet.</p>
          <DietaryPreferenceSelector value={dietaryType} onChange={setDietaryType} />
          <div className="landing-cta">
            <button className="primary large" onClick={() => go("register")}>{t("Create account")}</button>
            <button className="secondary" onClick={() => go("login")}>{t("Log in")}</button>
          </div>
        </div>
        <div className="hero-visual">
          <img
            className="food-bowl-illustration"
            src={foodThemeFor(dietaryType) === "non-vegetarian" ? nonVegetarianBowl : vegetarianBowl}
            alt={dietaryType === "Non-vegetarian" ? "Chicken rice bowl with vegetables" : "Vegetarian bowl with fresh vegetables"}
          />
          <span className="hero-food-tag">{t(dietaryType)}</span>
        </div>
      </section>
      <section className="learning-section" aria-labelledby="nutrients-title">
        <div className="learning-heading">
          <p className="eyebrow">Nutrition basics</p>
          <h2 id="nutrients-title">Essential nutrients, simply explained</h2>
          <p>Different nutrients work together to support the body. A varied eating pattern is more useful than focusing on a single food.</p>
        </div>
        <div className="learning-grid nutrient-learning-grid">
          {nutrients.map(([title, description], index) => (
            <article className="learning-card" key={title}>
              <span className="learning-number">0{index + 1}</span>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="learning-section age-learning-section" aria-labelledby="age-nutrition-title">
        <div className="learning-heading">
          <p className="eyebrow">Nutrition through life</p>
          <h2 id="age-nutrition-title">Needs can change with age</h2>
          <p>Growth, activity, health and life stage all matter. These are general learning points, not individual nutrition prescriptions.</p>
        </div>
        <div className="learning-grid age-learning-grid">
          {ageGroups.map(([title, description]) => (
            <article className="learning-card" key={title}>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="muscle-learning-section" aria-labelledby="muscle-maintenance-title">
        <div>
          <p className="eyebrow">Strength across life</p>
          <h2 id="muscle-maintenance-title">Muscle maintenance matters at every age</h2>
        </div>
        <div className="muscle-learning-copy">
          <p>Muscle supports movement, everyday tasks and independence. Strength can decline with age or inactivity, so balanced nutrition and regular resistance activity are useful parts of a healthy routine.</p>
          <p>Protein supplies building blocks for muscle repair and maintenance. Overall energy, a range of foods, rest and sleep also matter. Needs vary between people; a healthcare professional can help with individual concerns.</p>
        </div>
      </section>
      <section className="landing-disclaimer">
        <p>RASOIFIT's nutrition information is general education. It is not medical advice, and no single eating pattern suits everyone.</p>
        <div className="landing-cta">
          <button className="primary large" onClick={() => go("register")}>{t("Create account")}</button>
          <button className="secondary" onClick={() => go("login")}>{t("Log in")}</button>
        </div>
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

function DashboardPage({ go, dietaryType, onDietaryTypeChange, dietaryReady }) {
  const { t } = useTranslation();
  const [profile, setProfile] = useState(null);
  const [history, setHistory] = useState([]);
  const [nutritionPeriod, setNutritionPeriod] = useState("day");
  const [historyError, setHistoryError] = useState("");
  const [dashboardSwap, setDashboardSwap] = useState(null);
  const [swapLoading, setSwapLoading] = useState(true);
  const [nextWeekMeal, setNextWeekMeal] = useState(null);
  const [nextWeekLoading, setNextWeekLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);
  const mealsToday = history.filter(row => isSameLocalDay(row.eaten_at, new Date()));
  const weeklyHistory = history.filter(row => {
    const timestamp = parseUtcTimestamp(row.eaten_at);
    const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - 6);
    return timestamp && timestamp >= start && timestamp <= new Date();
  });
  const dailyNutrients = (records, keys = ["calories", "protein", "carbs", "fats", "fibre"]) => Object.fromEntries(keys.map(key => {
    const rawValues = records.map(row => row[key]);
    if (!rawValues.length || rawValues.some(value => value === null || value === undefined || value === "" || !Number.isFinite(Number(value)))) return [key, null];
    const values = rawValues.map(Number);
    return [key, Math.round(values.reduce((total, value) => total + value, 0) * 10) / 10];
  }));
  const nutritionSummary = dailyNutrients(nutritionPeriod === "day" ? mealsToday : weeklyHistory);
  const balanceDistribution = (nutritionPeriod === "day" ? mealsToday : weeklyHistory).reduce((summary, row) => {
    if (!Array.isArray(row.nutritionDetails) || !row.nutritionDetails.length || row.nutritionDetails.some(item => item.nutrition?.protein === null || item.nutrition?.protein === undefined || item.nutrition?.fibre === null || item.nutrition?.fibre === undefined)) {
      summary.unavailable += 1;
      return summary;
    }
    const protein = row.nutritionDetails.reduce((sum, item) => sum + Number(item.nutrition.protein), 0);
    const fibre = row.nutritionDetails.reduce((sum, item) => sum + Number(item.nutrition.fibre), 0);
    if (protein >= 10 && fibre >= 5) summary.higherProteinFibre += 1;
    else summary.otherRecorded += 1;
    return summary;
  }, { higherProteinFibre: 0, otherRecorded: 0, unavailable: 0 });

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      api("/profile"),
      api("/app/meal-history"),
      api("/app/personalized-swaps"),
      api("/app/planner-preferences"),
    ]).then(async ([profileRes, historyRes, swapRes, plannerRes]) => {
      if (!active) return;
      if (profileRes.status === "fulfilled") setProfile(profileRes.value.profile);
      else setProfile(null);
      if (historyRes.status === "fulfilled") {
        setHistory(historyRes.value.history || []);
        setHistoryError("");
      } else setHistoryError(historyRes.reason?.message || "Unable to load meal history.");
      if (swapRes.status === "fulfilled") setDashboardSwap(swapRes.value.swaps?.[0] || null);
      setSwapLoading(false);
      if (plannerRes.status === "fulfilled") {
        try {
          const recommendations = await api("/app/recommendations", {
            method: "POST",
            body: JSON.stringify({ ...plannerRes.value.preferences, includeFamily: profileRes.status === "fulfilled" && profileRes.value.profile?.living_mode === "Family mode" }),
          });
          if (active) setNextWeekMeal((profileRes.status === "fulfilled" && profileRes.value.profile?.living_mode === "Family mode" ? recommendations.sharedMeals : recommendations.meals)?.[0] || null);
        } catch { if (active) setNextWeekMeal(null); }
      }
      if (active) setNextWeekLoading(false);
    }).catch(error => {
      if (active) setNotice({ type: "error", text: error.message });
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  return (
    <div className="page">
      <PageHeader eyebrow="Today" title={`${t(new Date().getHours() < 12 ? "Good morning" : "Good day")}${profile?.display_name ? `, ${profile.display_name}` : ""}`} />
      <Notice notice={notice} />
      <div className="stats-grid">
        <article className="dashboard-dietary-stat">
          <span className="stat-icon"><Icon name="leaf" /></span>
          <label>
            <span>{t("Dietary type")}</span>
            <select aria-label={t("Dietary type")} value={dietaryType} onChange={event => onDietaryTypeChange(event.target.value)} disabled={!dietaryReady}>
              {DIETARY_TYPES.map(option => <option key={option} value={option}>{t(option)}</option>)}
            </select>
          </label>
        </article>
        <article><span className="stat-icon"><Icon name="wallet" /></span><div><p>{t("Monthly budget")}</p><strong>{profile?.monthly_budget !== null && profile?.monthly_budget !== undefined ? `₹${profile.monthly_budget}` : t("Not set")}</strong></div></article>
        <article><span className="stat-icon"><Icon name="target" /></span><div><p>{t("Health goal")}</p><strong>{t(profile?.health_goal || "Add a goal")}</strong></div></article>
      </div>

      <section className="dashboard-nutrition" aria-labelledby="dashboard-nutrition-title">
        <div className="section-row">
          <div>
            <h2 id="dashboard-nutrition-title">{nutritionPeriod === "day" ? t("Today's nutrition") : t("Last 7 days")}</h2>
            <p>{t("From actual meals logged in meal history. Planned meals are excluded.")}</p>
          </div>
          <div className="dashboard-summary-actions"><div className="period-switch" role="group" aria-label={t("Nutrition period")}><button type="button" className={nutritionPeriod === "day" ? "active" : ""} aria-pressed={nutritionPeriod === "day"} onClick={() => setNutritionPeriod("day")}>{t("Daily")}</button><button type="button" className={nutritionPeriod === "week" ? "active" : ""} aria-pressed={nutritionPeriod === "week"} onClick={() => setNutritionPeriod("week")}>{t("Weekly")}</button></div><button type="button" className="secondary" onClick={() => go("history")}>{t("Meal history")}</button></div>
        </div>
        {loading ? (
          <div className="card empty-state">{t("Loading nutrition summary…")}</div>
        ) : historyError ? (
          <div className="card empty-state" role="status">{historyError}</div>
        ) : (nutritionPeriod === "day" ? mealsToday : weeklyHistory).length ? (
          <div className="dashboard-nutrition-grid">
            {[["calories", "kcal"], ["protein", "g"], ["carbs", "g"], ["fats", "g"], ["fibre", "g"]].map(([key, unit]) => (
              <article className="card dashboard-nutrition-stat" key={key}>
                <span>{t(key)}</span>
                <strong>{nutritionSummary[key] === null ? t("Unavailable") : nutritionSummary[key]} {nutritionSummary[key] !== null && <small>{t(unit)}</small>}</strong>
              </article>
            ))}
            {nutritionPeriod === "week" && <div className="dashboard-weekly-trend" aria-label={t("Daily intake trend for the last seven days")}>
              {Array.from({ length: 7 }, (_, index) => {
                const date = new Date(); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() - (6 - index));
                const records = weeklyHistory.filter(row => isSameLocalDay(row.eaten_at, date));
                const calories = dailyNutrients(records, ["calories"]).calories;
                return <div className="weekly-trend-day" key={date.toISOString()}><span>{date.toLocaleDateString(undefined, { weekday: "short" })}</span><strong>{calories === null ? "—" : `${calories} kcal`}</strong></div>;
              })}
            </div>}
            <div className="meal-balance-summary"><strong>{t("Recorded meal balance notes")}</strong><div><span>{t("Higher protein + fibre")} (≥10 g protein and ≥5 g fibre): {balanceDistribution.higherProteinFibre}</span><span>{t("Other source-documented meals")}: {balanceDistribution.otherRecorded}</span><span>{t("Unavailable for this comparison")}: {balanceDistribution.unavailable}</span></div><small>{t("A descriptive nutrient threshold only; not a health rating. Meals without complete USDA source details are not classified.")}</small></div>
            {profile?.health_goal && <p className="dataset-note dashboard-goal-note">{t("Goal progress is not scored because your saved goal has no numeric nutrition target. These figures are descriptive, not medical guidance.")}</p>}
          </div>
        ) : (
          <div className="card empty-state">
            <Icon name="chart" />
            <span>{nutritionPeriod === "day" ? t("No meals logged today.") : t("No meals logged in the last seven days.")}</span>
            <button type="button" className="secondary" onClick={() => go("nutrition")}>{t("Log a meal")}</button>
          </div>
        )}
      </section>

      <section className="dashboard-personal-guidance" aria-labelledby="dashboard-guidance-title">
        <div className="section-row"><div><h2 id="dashboard-guidance-title">{t("Personalized food guidance")}</h2><p>{t("Comparisons use your saved profile and actual USDA-recorded foods; they are not medical assessments.")}</p></div></div>
        <div className="dashboard-guidance-grid">
          <article className="card"><p className="eyebrow">{t("Food comparison")}</p>{swapLoading ? <p>{t("Checking recorded food comparisons…")}</p> : dashboardSwap ? <><strong>{dashboardSwap.current.foodName} → {dashboardSwap.alternative.foodName}</strong><p>{dashboardSwap.reason}</p><small>{dashboardSwap.basis}</small></> : <p>{t("No suitable comparison is available yet. Record selected USDA food items and save a relevant health goal to enable comparison.")}</p>}<button type="button" className="text-button" onClick={() => go("swaps")}>{t("View food comparisons")}</button></article>
          <article className="card"><p className="eyebrow">{t("Following week")}</p>{nextWeekLoading ? <p>{t("Checking your saved planner preferences…")}</p> : nextWeekMeal ? <><strong>{t(nextWeekMeal.name)}</strong><p>{t("Suggested from your saved planner preferences. Nutrition is unavailable until verified food records are selected.")}</p><small>{t("Ingredients")}: {nextWeekMeal.ingredients.join(", ")}</small></> : <p>{t("No recommendation matches your saved preferences and available ingredients yet.")}</p>}<button type="button" className="secondary" onClick={() => go("planner")}>{t("Open multi-day planner")}</button></article>
        </div>
      </section>

      <h2>{t("What would you like to do?")}</h2>
      <div className="action-grid">
        {[
          ["Plan a meal", "planner", "calendar"],
          ["Analyze nutrition", "nutrition", "chart"],
        ].map(([title, key, icon, meta]) => (
          <button key={key} onClick={() => go(key)}>
            <span className="action-grid__icon"><Icon name={icon} /></span>
            <strong>{t(title)}{meta ? <small className="action-meta">{meta}</small> : null}</strong>
            <Icon name="arrowRight" className="action-arrow" />
          </button>
        ))}
      </div>


    </div>
  );
}

function ProfilePage({
  onDone,
  dietaryType,
  onDietaryTypeChange,
  onDietaryPreferenceChange,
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
  const [familyMembers, setFamilyMembers] = useState([emptyFamilyMember()]);
  const [familyCount, setFamilyCount] = useState("1");
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      const [profileResult, familyResult] = await Promise.allSettled([
        api("/profile"),
        api("/app/family"),
      ]);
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

      if (familyResult.status === "fulfilled") {
        const members = familyResult.value.members.map(member => {
          const dietaryType = member.dietary_type || "";
          const recognizedDiet = FAMILY_DIETARY_PREFERENCES.includes(dietaryType) && dietaryType !== "Custom";
          return {
            id: member.id,
            name: member.name || "",
            age: member.age ?? "",
            dietaryType: recognizedDiet ? dietaryType : dietaryType ? "Custom" : "",
            customDietaryType: recognizedDiet ? "" : dietaryType,
            allergies: Array.isArray(member.allergies) ? member.allergies.join(", ") : "",
            restrictions: Array.isArray(member.restrictions) ? member.restrictions.join(", ") : "",
            healthGoal: member.health_goal || "",
            healthConditions: Array.isArray(member.health_conditions) ? member.health_conditions.join(", ") : "",
          };
        });
        setFamilyMembers(members.length ? members : [emptyFamilyMember()]);
        setFamilyCount(String(Math.max(1, members.length)));
      } else {
        loadErrors.push(familyResult.reason?.message || "Unable to load family details.");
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
    }
    setErrors(current => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function setFamilyField(index, key, value) {
    setFamilyMembers(current => current.map((member, memberIndex) => (
      memberIndex === index ? { ...member, [key]: value } : member
    )));
    setErrors(current => {
      const next = { ...current };
      delete next[`family-${index}-${key}`];
      return next;
    });
  }

  function changeFamilyCount(value) {
    setFamilyCount(value);
    const count = Number(value);
    if (Number.isInteger(count) && count >= 1 && count <= MAX_FAMILY_MEMBERS) {
      setFamilyMembers(current => Array.from(
        { length: count },
        (_, index) => current[index] || emptyFamilyMember(),
      ));
    }
    setErrors(current => {
      const next = { ...current };
      Object.keys(next).filter(key => key === "familyCount" || key.startsWith("family-")).forEach(key => delete next[key]);
      return next;
    });
  }

  function addFamilyMember() {
    if (familyMembers.length >= MAX_FAMILY_MEMBERS) return;
    const nextCount = familyMembers.length + 1;
    setFamilyMembers(current => [...current, emptyFamilyMember()]);
    setFamilyCount(String(nextCount));
    setErrors(current => {
      const next = { ...current };
      Object.keys(next).filter(key => key === "familyCount" || key.startsWith("family-")).forEach(key => delete next[key]);
      return next;
    });
  }

  function removeFamilyMember(index) {
    if (familyMembers.length <= 1) return;
    const nextCount = familyMembers.length - 1;
    setFamilyMembers(current => current.filter((_, memberIndex) => memberIndex !== index));
    setFamilyCount(String(nextCount));
    setErrors(current => {
      const next = { ...current };
      Object.keys(next).filter(key => key === "familyCount" || key.startsWith("family-")).forEach(key => delete next[key]);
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
    if (form.livingMode === "Family mode") {
      const count = Number(familyCount);
      if (!Number.isInteger(count) || count < 1 || count > MAX_FAMILY_MEMBERS) {
        nextErrors.familyCount = `Enter a whole number from 1 to ${MAX_FAMILY_MEMBERS}.`;
      } else if (count !== familyMembers.length) {
        nextErrors.familyCount = "The number must match the family member forms.";
      }

      familyMembers.forEach((member, index) => {
        const prefix = `family-${index}`;
        if (!member.name.trim()) nextErrors[`${prefix}-name`] = "Enter this family member's name.";
        const memberAge = Number(member.age);
        if (!member.age || !Number.isInteger(memberAge) || memberAge < 1 || memberAge > 120) {
          nextErrors[`${prefix}-age`] = "Enter an age from 1 to 120.";
        }
        if (!member.dietaryType) nextErrors[`${prefix}-dietaryType`] = "Choose a dietary preference.";
        if (member.dietaryType === "Custom" && !member.customDietaryType.trim()) {
          nextErrors[`${prefix}-customDietaryType`] = "Enter a dietary preference.";
        }
      });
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
      const familyPayload = familyMembers.map(member => ({
        id: member.id,
        name: member.name.trim(),
        age: Number(member.age),
        dietaryType: member.dietaryType === "Custom" ? member.customDietaryType.trim() : member.dietaryType,
        allergies: commaSeparatedValues(member.allergies),
        restrictions: commaSeparatedValues(member.restrictions),
        healthGoal: member.healthGoal || "",
        healthConditions: commaSeparatedValues(member.healthConditions || ""),
      }));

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
          ...(form.livingMode === "Family mode" ? { familyMembers: familyPayload } : {}),
        }),
      });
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
        {form.livingMode === "Family mode" && (
          <section className="family-details" aria-labelledby="family-details-title">
            <div className="family-details__heading">
              <div>
                <h2 id="family-details-title">{t("Family details")}</h2>
                <p>{t("Add each person separately so their food needs stay individual.")}</p>
              </div>
              <FormField id="familyCount" label="Number of family members" required error={errors.familyCount}>
                <input id="familyCount" type="number" min="1" max={MAX_FAMILY_MEMBERS} step="1" value={familyCount} onChange={event => changeFamilyCount(event.target.value)} required aria-invalid={Boolean(errors.familyCount)} aria-describedby={errors.familyCount ? "familyCount-error" : undefined} />
              </FormField>
            </div>
            <div className="family-member-list">
              {familyMembers.map((member, index) => {
                const prefix = `family-${index}`;
                return (
                  <section className="family-member-card" key={member.id || `new-${index}`} aria-label={`${t("Family member")} ${index + 1}`}>
                    <div className="family-member-heading">
                      <h3>{t("Family member")} {index + 1}</h3>
                      <button type="button" className="text-button" onClick={() => removeFamilyMember(index)} disabled={familyMembers.length <= 1}>{t("Remove")}</button>
                    </div>
                    <div className="family-member-fields">
                      <FormField id={`${prefix}-name`} label="Name" required error={errors[`${prefix}-name`]}>
                        <input id={`${prefix}-name`} value={member.name} onChange={event => setFamilyField(index, "name", event.target.value)} required aria-invalid={Boolean(errors[`${prefix}-name`])} aria-describedby={errors[`${prefix}-name`] ? `${prefix}-name-error` : undefined} />
                      </FormField>
                      <FormField id={`${prefix}-age`} label="Age" required error={errors[`${prefix}-age`]}>
                        <input id={`${prefix}-age`} type="number" min="1" max="120" step="1" value={member.age} onChange={event => setFamilyField(index, "age", event.target.value)} required aria-invalid={Boolean(errors[`${prefix}-age`])} aria-describedby={errors[`${prefix}-age`] ? `${prefix}-age-error` : undefined} />
                      </FormField>
                      <FormField id={`${prefix}-dietaryType`} label="Dietary preference" required error={errors[`${prefix}-dietaryType`]}>
                        <select id={`${prefix}-dietaryType`} value={member.dietaryType} onChange={event => setFamilyField(index, "dietaryType", event.target.value)} required aria-invalid={Boolean(errors[`${prefix}-dietaryType`])} aria-describedby={errors[`${prefix}-dietaryType`] ? `${prefix}-dietaryType-error` : undefined}>
                          <option value="">{t("Choose a preference")}</option>
                          {FAMILY_DIETARY_PREFERENCES.map(value => <option key={value} value={value}>{t(value)}</option>)}
                        </select>
                      </FormField>
                      {member.dietaryType === "Custom" && (
                        <FormField id={`${prefix}-customDietaryType`} label="Custom dietary preference" required error={errors[`${prefix}-customDietaryType`]}>
                          <input id={`${prefix}-customDietaryType`} value={member.customDietaryType} onChange={event => setFamilyField(index, "customDietaryType", event.target.value)} required aria-invalid={Boolean(errors[`${prefix}-customDietaryType`])} aria-describedby={errors[`${prefix}-customDietaryType`] ? `${prefix}-customDietaryType-error` : undefined} />
                        </FormField>
                      )}
                      <FormField id={`${prefix}-allergies`} label="Allergies">
                        <input id={`${prefix}-allergies`} value={member.allergies} onChange={event => setFamilyField(index, "allergies", event.target.value)} placeholder={t("Separate items with commas")} />
                      </FormField>
                      <FormField id={`${prefix}-restrictions`} label="Food or health restrictions">
                        <input id={`${prefix}-restrictions`} value={member.restrictions} onChange={event => setFamilyField(index, "restrictions", event.target.value)} placeholder={t("Separate items with commas")} />
                      </FormField>
                      <FormField id={`${prefix}-healthGoal`} label="Health goal">
                        <input id={`${prefix}-healthGoal`} value={member.healthGoal || ""} onChange={event => setFamilyField(index, "healthGoal", event.target.value)} maxLength={150} placeholder={t("Optional, general goal")} />
                      </FormField>
                      <FormField id={`${prefix}-healthConditions`} label="Health conditions to consider">
                        <input id={`${prefix}-healthConditions`} value={member.healthConditions || ""} onChange={event => setFamilyField(index, "healthConditions", event.target.value)} maxLength={400} placeholder={t("Separate items with commas")} />
                      </FormField>
                    </div>
                  </section>
                );
              })}
            </div>
            <button type="button" className="secondary add-family-member" onClick={addFamilyMember} disabled={familyMembers.length >= MAX_FAMILY_MEMBERS}>{t("Add family member")}</button>
            {familyMembers.length >= MAX_FAMILY_MEMBERS && <p className="field-help">{t("You can add up to")} {MAX_FAMILY_MEMBERS} {t("family members.")}</p>}
          </section>
        )}
        <button className="primary profile-submit" disabled={busy || loading}>{loading ? t("Loading profile…") : busy ? t("Saving…") : t("Save profile")}</button>
      </form>
    </div>
  );
}

function PlannerPage({ dietaryType, dietaryReady }) {
  const { t } = useTranslation();
  const { operation: progressOperation, begin: beginProgress, complete: completeProgress, fail: failProgress } = useProgress();
  const [plannerDietaryType, setPlannerDietaryType] = useState(dietaryType);
  const [mealType, setMealType] = useState("breakfast");
  const [budget, setBudget] = useState(100);
  const [ingredients, setIngredients] = useState([]);
  const [savedIngredients, setSavedIngredients] = useState([]);
  const [profile, setProfile] = useState(null);
  const [familyCount, setFamilyCount] = useState(0);
  const [includeFamily, setIncludeFamily] = useState(false);
  const [ingredientInput, setIngredientInput] = useState("");
  const [editingIndex, setEditingIndex] = useState(-1);
  const [editingValue, setEditingValue] = useState("");
  const [meals, setMeals] = useState([]);
  const [familyRecommendations, setFamilyRecommendations] = useState([]);
  const [sharedMeals, setSharedMeals] = useState([]);
  const [sharedMealExplanation, setSharedMealExplanation] = useState(null);
  const [healthConditionCaution, setHealthConditionCaution] = useState(null);
  const [hasSearched, setHasSearched] = useState(true);
  const [searchVersion, setSearchVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [planDuration, setPlanDuration] = useState("7");
  const [customPlanDuration, setCustomPlanDuration] = useState("14");
  const [planStartDate, setPlanStartDate] = useState(localDateInputValue);
  const [savingCalendar, setSavingCalendar] = useState(false);
  const planRequestKeyRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [hydrated, setHydrated] = useState(false);
  const [notice, setNotice] = useState(null);
  const savedIngredientNames = uniqueIngredients(savedIngredients.map(item => item.name));

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      api("/app/ingredients"),
      api("/app/planner-preferences"),
      api("/profile"),
      api("/app/family"),
    ])
      .then(([inventoryRes, prefsRes, profileRes, familyRes]) => {
        if (!active) return;
        if (inventoryRes.status === "fulfilled") {
          setSavedIngredients(inventoryRes.value.ingredients || []);
        }
        if (prefsRes.status === "fulfilled") {
          setMealType(prefsRes.value.preferences.mealType);
          setBudget(prefsRes.value.preferences.budget);
          setPlannerDietaryType(prefsRes.value.preferences.dietaryType || dietaryType);
          setIngredients(uniqueIngredients(prefsRes.value.preferences.availableIngredients));
        } else {
          setNotice({ type: "error", text: prefsRes.reason?.message || "Unable to load planner." });
        }
        if (profileRes.status === "fulfilled") {
          const loadedProfile = profileRes.value.profile;
          setProfile(loadedProfile);
          if (loadedProfile?.living_mode === "Family mode") setIncludeFamily(true);
        }
        if (familyRes.status === "fulfilled") {
          setFamilyCount((familyRes.value.members || []).length);
        }
        setHydrated(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [dietaryType]);

  useEffect(() => {
    if (!hydrated || !Number.isFinite(Number(budget)) || Number(budget) < 1) return undefined;
    const timer = setTimeout(() => api("/app/planner-preferences", {
      method: "PUT",
      keepalive: true,
      body: JSON.stringify({ mealType, budget: Number(budget), availableIngredients: ingredients, dietaryType: plannerDietaryType }),
    }).catch(error => setNotice({ type: "error", text: error.message })), 300);
    return () => clearTimeout(timer);
  }, [hydrated, mealType, budget, ingredients, plannerDietaryType]);

  useEffect(() => {
    if (!hydrated || !hasSearched) return undefined;
    let active = true;
    let progressId = null;
    const timer = setTimeout(async () => {
      setMeals([]);
      setNotice(null);
      if (!Number.isFinite(Number(budget)) || Number(budget) < 1) {
        setBusy(false);
        setNotice({ type: "error", text: "Enter a meal budget of at least 1." });
        return;
      }
      setBusy(true);
      progressId = beginProgress(t("Preparing your meal recommendations…"));
      try {
        const data = await api("/app/recommendations", {
          method: "POST",
          body: JSON.stringify({ mealType, budget: Number(budget), availableIngredients: ingredients, includeFamily, dietaryType: plannerDietaryType }),
        });
        if (!active) return;
        setMeals(data.meals);
        setFamilyRecommendations(data.familyRecommendations || []);
        setSharedMeals(data.sharedMeals || []);
        setSharedMealExplanation(data.sharedMealExplanation || null);
        setHealthConditionCaution(data.healthConditionCaution || null);
        setNotice(data.meals.length ? null : { text: "No matching meals found for these ingredients and preferences." });
        completeProgress(progressId);
      } catch (error) {
        if (active) {
          failProgress(progressId);
          setNotice({ type: "error", text: error.message });
        }
      } finally {
        if (active) setBusy(false);
      }
    }, 250);
    return () => {
      active = false;
      if (progressId !== null) failProgress(progressId);
      clearTimeout(timer);
    };
  }, [hydrated, hasSearched, searchVersion, mealType, budget, ingredients, includeFamily, plannerDietaryType, beginProgress, completeProgress, failProgress, t]);

  function addIngredients(value = ingredientInput) {
    const entered = parseIngredientInput(value);
    if (!entered.length) return;
    setIngredients(current => uniqueIngredients([...current, ...entered]));
    setIngredientInput("");
  }

  function handleIngredientInput(event) {
    const value = event.target.value;
    if (value.includes(",")) {
      const parts = value.split(",");
      addIngredients(parts.slice(0, -1).join(","));
      setIngredientInput(parts[parts.length - 1]);
      return;
    }
    setIngredientInput(value);
  }

  function saveIngredientEdit(index) {
    setIngredients(current => replaceIngredient(current, index, editingValue));
    setEditingIndex(-1);
    setEditingValue("");
  }

  function removeIngredient(index) {
    setIngredients(current => replaceIngredient(current, index, ""));
    setEditingIndex(-1);
  }

  function recommend(event) {
    event.preventDefault();
    const searchIngredients = editingIndex >= 0
      ? [...ingredients.slice(0, editingIndex), ...parseIngredientInput(editingValue), ...ingredients.slice(editingIndex + 1)]
      : ingredients;
    const availableIngredients = uniqueIngredients([...searchIngredients, ...parseIngredientInput(ingredientInput)]);
    setIngredients(availableIngredients);
    setIngredientInput("");
    setEditingIndex(-1);
    setEditingValue("");
    setHasSearched(true);
    setSearchVersion(version => version + 1);
    setBusy(true);
    setNotice(null);
    setMeals([]);
        setFamilyRecommendations([]);
        setSharedMeals([]);
  }

  function chooseDietaryType(value) {
    if (value === plannerDietaryType) return;
    setPlannerDietaryType(value);
    if (hasSearched) {
      setMeals([]);
    setFamilyRecommendations([]);
    setSharedMeals([]);
      setNotice(null);
      setBusy(Number.isFinite(Number(budget)) && Number(budget) >= 1);
    }
  }

  async function save(meal) {
    try {
      await api("/app/meal-plans", {
        method: "POST",
        body: JSON.stringify({
          name: meal.name,
          mealType,
          budget: Number(budget),
          ingredients: meal.ingredients,
          nutrition: {},
          estimatedCost: meal.estimatedCost,
          prepTime: meal.prepTime,
        }),
      });
      setNotice({ rawText: `${t(meal.name)} ${t("saved to meal plans.")}` });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    }
  }

  async function generateCalendarPlan() {
    const duration = planDuration === "custom" ? Number(customPlanDuration) : Number(planDuration);
    if (!Number.isInteger(duration) || duration < 1 || duration > 365) {
      setNotice({ type: "error", text: "Choose a custom plan length between 1 and 365 days." });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(planStartDate)) {
      setNotice({ type: "error", text: "Choose a valid plan start date." });
      return;
    }
    setSavingCalendar(true);
    setNotice(null);
    try {
      const recommendations = await Promise.all(PLANNED_MEAL_TYPES.map(type => api("/app/recommendations", {
        method: "POST",
        body: JSON.stringify({ mealType: type, budget: Number(budget), availableIngredients: ingredients, includeFamily, dietaryType: plannerDietaryType }),
      })));
      const mealOptions = recommendations.map(result => result.meals || []);
      const familyOptions = recommendations.map(result => result.familyRecommendations || []);
      const sharedMealOptions = recommendations.map(result => result.sharedMeals || []);
      const days = buildCalendarDays({ durationDays: duration, startDate: planStartDate, mealOptions, familyOptions, sharedMealOptions, familyMode: includeFamily, budget });
      if (!planRequestKeyRef.current) planRequestKeyRef.current = globalThis.crypto?.randomUUID?.() || `plan-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const result = await api("/app/meal-plans/batch", { method: "POST", body: JSON.stringify({ durationDays: duration, days, requestKey: planRequestKeyRef.current }) });
      planRequestKeyRef.current = null;
      setNotice({ text: `${result.plan.days || duration} planning days saved. Review them in Meal History. Planned meals are not logged as consumed.` });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setSavingCalendar(false);
    }
  }

  return (
    <div className="page">
      <PageHeader eyebrow="Smart recommendations" title="Food planner" />
      <form className="card planner-form" onSubmit={recommend}>
        <Notice notice={notice} />
        {profile && (
          <div className="planner-profile-summary">
            <span><strong>{t("Dietary type")}:</strong> {t(plannerDietaryType || "Not set")}</span>
            <span><strong>{t("Allergies")}:</strong> {profile.allergies?.length ? profile.allergies.map(item => t(item)).join(", ") : t("None")}</span>
            {profile.preferences?.length > 0 && <span><strong>{t("Restrictions")}:</strong> {profile.preferences.map(item => t(item)).join(", ")}</span>}
            <span><strong>{t("Living arrangement")}:</strong> {t(profile.living_arrangement || "Home")}</span>
          </div>
        )}
        {healthConditionCaution && <p className="notice" role="note">{t(healthConditionCaution)}</p>}
        {profile?.living_mode === "Family mode" && familyCount > 0 && (
          <label className="toggle-row planner-family-toggle">
            <input type="checkbox" checked={includeFamily} onChange={event => setIncludeFamily(event.target.checked)} />
            <span>{t("Generate individual and shared family suggestions")}</span>
          </label>
        )}
        <DietaryPreferenceSelector
          value={plannerDietaryType}
          onChange={chooseDietaryType}
          className="planner-dietary-switch"
          disabled={!hydrated || !dietaryReady}
        />
        {savedIngredientNames.length > 0 && <section className="planner-saved-inventory" aria-labelledby="planner-inventory-title">
          <div className="planner-section-heading">
            <h2 id="planner-inventory-title">{t("Saved kitchen inventory")}</h2>
            <button type="button" className="secondary" onClick={() => setIngredients(current => uniqueIngredients([...current, ...savedIngredientNames]))} disabled={!hydrated}>
              {t("Add saved ingredients to planner")}
            </button>
          </div>
          <div className="planner-inventory-chips" aria-label={t("Saved kitchen inventory")}>
            {savedIngredientNames.map(name => <span className="planner-inventory-chip" key={name}>{name}</span>)}
          </div>
        </section>}
        <div className="planner-settings">
          <label>{t("Meal")}<select value={mealType} onChange={event => setMealType(event.target.value)} disabled={!hydrated}>
            {["breakfast", "lunch", "dinner", "snacks"].map(value => <option key={value} value={value}>{t(value)}</option>)}
          </select></label>
          <label>{t("Budget (₹)")}<input type="number" min="1" value={budget} onChange={event => setBudget(event.target.value)} disabled={!hydrated} /></label>
        </div>
        {profile?.monthly_budget > 0 && <p className="field-help">{t("The starting meal budget is based on your monthly profile budget spread across 30 days and four meal slots. Adjust it here for your usual meal spending.")}</p>}
        <div className="planner-ingredients">
          <label htmlFor="planner-ingredient-input">{t("Planner search ingredients")}</label>
          <div className="planner-ingredient-entry">
            <input
              id="planner-ingredient-input"
              value={ingredientInput}
              onChange={handleIngredientInput}
              disabled={!hydrated}
              onKeyDown={event => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  addIngredients();
                }
              }}
              placeholder={t("e.g., oats, tomato, spinach")}
              autoComplete="off"
            />
            <button type="button" className="secondary" onClick={() => addIngredients()} disabled={!hydrated || !ingredientInput.trim()}>{t("Add ingredient")}</button>
          </div>
          <div className="ingredient-chip-list" aria-live="polite">
            {ingredients.map((ingredient, index) => (
              <span className="ingredient-chip" key={`${ingredient}-${index}`}>
                {editingIndex === index ? (
                  <>
                    <input
                      aria-label={`${t("Edit")} ${ingredient}`}
                      value={editingValue}
                      onChange={event => setEditingValue(event.target.value)}
                      onKeyDown={event => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          saveIngredientEdit(index);
                        } else if (event.key === "Escape") setEditingIndex(-1);
                      }}
                      autoFocus
                    />
                    <button type="button" className="chip-action" onClick={() => saveIngredientEdit(index)}>{t("Save")}</button>
                    <button type="button" className="chip-action" onClick={() => setEditingIndex(-1)}>{t("Cancel")}</button>
                  </>
                ) : (
                  <>
                    <span>{ingredient}</span>
                    <button type="button" className="chip-action" aria-label={`${t("Edit")} ${ingredient}`} onClick={() => { setEditingIndex(index); setEditingValue(ingredient); }}>{t("Edit")}</button>
                    <button type="button" className="chip-action" aria-label={`${t("Remove")} ${ingredient}`} onClick={() => removeIngredient(index)}>{t("Remove")}</button>
                  </>
                )}
              </span>
            ))}
            {!ingredients.length && <span className="ingredient-entry-help">{t("Type ingredients and separate them with commas, or add them one at a time.")}</span>}
          </div>
        </div>
        <button className="primary" disabled={busy || loading || !hydrated}>{loading ? t("Loading planner…") : busy ? t("Finding meals…") : t("Find meals")}</button>
      </form>
      <section className="card calendar-plan-builder" aria-labelledby="calendar-plan-title">
        <div><p className="eyebrow">{t("Persistent planning calendar")}</p><h2 id="calendar-plan-title">{t("Build a multi-day plan")}</h2><p className="dataset-note">{t("Every day has four meal slots: breakfast, lunch, snacks and dinner. If no safe suggestion matches, the slot is marked for replacement. Recipe nutrition remains unavailable until verified through food records.")}</p></div>
        <div className="calendar-plan-controls">
          <label>{t("Duration")}<select value={planDuration} onChange={event => setPlanDuration(event.target.value)}><option value="7">7 {t("days")}</option><option value="30">30 {t("days")}</option><option value="custom">{t("Custom")}</option></select></label>
          {planDuration === "custom" && <label>{t("Custom duration (1–365 days)")}<input type="number" min="1" max="365" value={customPlanDuration} onChange={event => setCustomPlanDuration(event.target.value)} /></label>}
          <label>{t("Start date")}<input type="date" value={planStartDate} onChange={event => setPlanStartDate(event.target.value)} /></label>
          <button type="button" className="primary" disabled={savingCalendar || !hydrated} onClick={generateCalendarPlan}>{savingCalendar ? t("Preparing plan…") : t("Generate and save plan")}</button>
        </div>
      </section>
      <ProgressBar operation={progressOperation} />
      <div className="meal-grid">
        {meals.map(meal => (
          <article className="meal-card card" key={meal.name}>
            <div className="meal-art"><Icon name="meal" /><span>{t("Suggested meal")}</span></div>
            <p className="eyebrow">{(meal.mealType || meal.type)?.map(type => t(type)).join(" · ")}</p>
            <h2>{t(meal.name)}</h2>
            <p><strong>{t("Recipe requirements")}:</strong> {meal.ingredients.map(ingredient => t(ingredient)).join(", ")}</p>
            <div className="meal-meta">
              <span>{meal.prepTime} {t("min")}</span>
              <span>₹{meal.estimatedCost}</span>
              <span>{t("Nutrition unavailable until verified food records are selected")}</span>
            </div>
            <small className="meal-match"><strong>{t("Matched available:")}</strong> {meal.availableIngredients.map(ingredient => t(ingredient)).join(", ")}</small>
            <small><strong>{t("Missing:")}</strong> {meal.missingIngredients.length ? meal.missingIngredients.map(ingredient => t(ingredient)).join(", ") : t("None")}</small>
            {meal.instructions?.length > 0 && (
              <details className="meal-steps">
                <summary>{t("Preparation steps")}</summary>
                <ol>{meal.instructions.map((step, idx) => <li key={idx}>{step}</li>)}</ol>
              </details>
            )}
            <div className="meal-card-actions">
              <button type="button" className="secondary" onClick={() => save(meal)}>{t("Save meal")}</button>
            </div>
          </article>
        ))}
      </div>
      {familyRecommendations.length > 0 && <section className="family-recommendation-section"><h2>{t("Individual family recommendations")}</h2><p className="dataset-note">{t("Each list uses that member’s saved diet, allergies, restrictions and goal. Ingredient checks do not confirm hidden ingredients or medical suitability.")}</p><div className="family-recommendation-grid">{familyRecommendations.map(member => <article className="card" key={member.memberId}><h3>{member.memberName}</h3><p className="dataset-note">{t(member.reason)}</p>{member.meals.length ? <ul>{member.meals.slice(0, 3).map(meal => <li key={meal.name}>{meal.name}</li>)}</ul> : <p>{t("No matching suggestions with these ingredients and restrictions.")}</p>}</article>)}</div><h3>{t("Shared meals meeting listed restrictions")}</h3>{sharedMeals.length ? <ul>{sharedMeals.slice(0, 6).map(meal => <li key={meal.name}>{meal.name}</li>)}</ul> : <p className="dataset-note">{t(sharedMealExplanation || "No shared meal matched every listed dietary preference and restriction.")}</p>}</section>}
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
  const { t } = useTranslation();
  const [swaps, setSwaps] = useState([]);
  const [sourceCount, setSourceCount] = useState(0);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    let active = true;
    api("/app/personalized-swaps").then(data => {
      if (!active) return;
      setSwaps(data.swaps || []);
      setSourceCount(data.sourceRecordCount || 0);
    }).catch(error => { if (active) setNotice({ type: "error", text: error.message }); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const visibleSwaps = swaps.filter(row => `${row.current.foodName} ${row.alternative.foodName} ${row.reason}`.toLowerCase().includes(search.trim().toLowerCase()));
  const amount = value => value === null || value === undefined ? t("Unavailable") : `${Math.round(value * 10) / 10}`;

  return <div className="page">
    <PageHeader eyebrow="Based on your records" title="Healthy food swaps" />
    <p className="swaps-intro">{t("Comparisons use only foods you have recorded from USDA FoodData Central. A suggestion appears only when the selected records have comparable data and match your saved profile restrictions.")}</p>
    <Notice notice={notice} />
    <label className="swaps-search"><span>{t("Search swaps")}</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={t("Search foods or categories")} /></label>
    {loading ? <div className="card empty-state">{t("Loading recorded food comparisons…")}</div> : visibleSwaps.length ? <div className="swap-table-wrap card"><table className="swap-table"><thead><tr><th>{t("Current food")}</th><th>{t("Suggested alternative")}</th><th>{t("Nutritional comparison")}</th><th>{t("Reason")}</th></tr></thead><tbody>{visibleSwaps.map((row, index) => <tr key={`${row.current.fdcId}-${row.alternative.fdcId}-${index}`}><td><strong>{row.current.foodName}</strong><small>USDA {row.current.dataType || "record"}</small></td><td><strong>{row.alternative.foodName}</strong><small>USDA {row.alternative.dataType || "record"}</small></td><td><span>{t("Per 100 g")}</span><small>{t("Calories")}: {amount(row.current.nutrition.calories)} → {amount(row.alternative.nutrition.calories)}</small><small>{t("Protein")}: {amount(row.current.nutrition.protein)} g → {amount(row.alternative.nutrition.protein)} g</small></td><td>{row.reason}<small>{row.basis}</small></td></tr>)}</tbody></table></div> : <div className="card empty-state"><Icon name="leaf" /><span>{sourceCount ? t("No suitable comparable swap was found from your saved food records and profile.") : t("Record a meal with selected USDA food records to get personalized comparisons.")}</span></div>}
  </div>;
}
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

function NutritionPage({ appErrors }) {
  const { t } = useTranslation();
  const { operation: progressOperation, begin: beginProgress, complete: completeProgress, fail: failProgress } = useProgress();
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyLoadError, setHistoryLoadError] = useState(null);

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
    let active = true;
    api("/app/meal-history")
      .then(data => {
        if (active) setHistory(data.history || []);
      })
      .catch(error => {
        if (active) setHistoryLoadError(error.message);
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });
    return () => { active = false; };
  }, []);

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
          model: data.performance?.model || "Configured Gemini model",
        });
        setManualFallback(false);
        completeProgress(progressId);
      }
    } catch (error) {
      if (request === imageRequest.current) {
        failProgress(progressId);
        if (error.name !== "AbortError") {
          setImageNotice({ type: "error", text: error.message });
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
    <div className="page">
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
            <small>{t("JPEG, PNG or WebP, up to 5 MB. Photos are sent to the configured analysis service.")}</small>
            {imagePreview && <>
              <img src={imagePreview} alt={imageFile?.name || t("Selected food")} onError={rejectInvalidImage} />
              <div className="image-preview-meta">
                <strong>{imageFile?.name}</strong>
                <button type="button" className="text-button" onClick={clearImage}>{t("Remove image")}</button>
              </div>
            </>}
            {imageMetrics && <small className="image-analysis-metrics">{t("Image performance")}: {(imageMetrics.originalBytes / 1024 / 1024).toFixed(2)} MB → {(imageMetrics.optimizedBytes / 1024 / 1024).toFixed(2)} MB · {t("Preprocessing")} {imageMetrics.preprocessingMs} ms · {t("Gemini")} {imageMetrics.providerMs} ms · {t("Total")} {imageMetrics.totalMs} ms · {imageMetrics.model}</small>}
            <Notice notice={imageNotice} />
            {imageNotice?.type === "error" && /(temporarily|too long to respond|could not be reached|too many requests|try again later|timed out|network)/i.test(imageNotice.text) && <button type="button" className="secondary" disabled={imageBusy || !imageFile} onClick={() => analyzeImage()}>{t("Retry photo analysis")}</button>}
            <button type="submit" className="primary" disabled={imageBusy || !imageFile}>{imageBusy ? t("Analyzing image…") : t("Analyze food")}</button>

            <section className="photo-identification" aria-labelledby="photo-identification-title">
              <div className="photo-identification-heading">
                <div><p className="eyebrow">{imageResult ? t("AI-identified suggestions") : t("Food identification")}</p><h3 id="photo-identification-title">{t("Review food names")}</h3></div>
                {imageResult && <span className="photo-suggestion-badge">{t("Not confirmed")}</span>}
              </div>
              {imageBusy ? <p className="dataset-note" role="status">{t("Gemini is identifying visible foods. Nutrition and weight are not estimated from the photo.")}</p> : manualFallback ? <>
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
                  <p className="dataset-note">{t("Each food is searched independently in USDA FoodData Central. Nutrition is calculated only from records and portions you select.")}</p>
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

function formatUtcTimestamp(value, language) {
  const parsed = parseUtcTimestamp(value);
  return !parsed ? value || "" : parsed.toLocaleString(language, { dateStyle: "medium", timeStyle: "short" });
}

function formatNutrient(value) {
  return value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? "—" : Number(value);
}

function parseUtcTimestamp(value) {
  if (typeof value !== "string" || !value) return null;
  const iso = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function isSameLocalDay(value, day) {
  const timestamp = parseUtcTimestamp(value);
  return Boolean(timestamp && timestamp.getFullYear() === day.getFullYear() && timestamp.getMonth() === day.getMonth() && timestamp.getDate() === day.getDate());
}

function localDateInputValue(date = new Date()) {
  const adjusted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return adjusted.toISOString().slice(0, 10);
}

function HistoryPage() {
  const { t, language } = useTranslation();
  const [history, setHistory] = useState([]);
  const [savedPlans, setSavedPlans] = useState([]);
  const [planDays, setPlanDays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);
  const [removingId, setRemovingId] = useState(null);
  const [replacementNames, setReplacementNames] = useState({});

  async function loadHistory() {
    try {
      const [historyData, plansData, daysData] = await Promise.all([
        api("/app/meal-history"), api("/app/meal-plans"), api("/app/meal-plan-days"),
      ]);
      setHistory(historyData.history || []);
      setSavedPlans(plansData.mealPlans || []);
      setPlanDays(daysData.days || []);
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([api("/app/meal-history"), api("/app/meal-plans"), api("/app/meal-plan-days")])
      .then(([historyData, plansData, daysData]) => {
        if (!active) return;
        setHistory(historyData.history || []);
        setSavedPlans(plansData.mealPlans || []);
        setPlanDays(daysData.days || []);
      })
      .catch(error => { if (active) setNotice({ type: "error", text: error.message }); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function removeEntry(id) {
    setRemovingId(id);
    setNotice(null);
    try {
      await api(`/app/meal-history/${id}`, { method: "DELETE" });
      await loadHistory();
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setRemovingId(null);
    }
  }

  async function removeSavedPlan(id) {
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
      setNotice({ text: "Plan activity marked complete. It was not added to consumed meal history." });
    } catch (error) { setNotice({ type: "error", text: error.message }); }
  }

  async function completePlanDay(id) {
    try {
      await api(`/app/meal-plan-days/${id}/complete`, { method: "PUT" });
      await loadHistory();
      setNotice({ text: "Planning day marked complete. This does not record food consumption." });
    } catch (error) { setNotice({ type: "error", text: error.message }); }
  }

  async function replacePlannedMeal(plan) {
    const name = (replacementNames[plan.id] || "").trim();
    if (!name) { setNotice({ type: "error", text: "Enter a replacement meal name." }); return; }
    try {
      await api(`/app/meal-plans/${plan.id}/replace`, { method: "PUT", body: JSON.stringify({ name, mealType: plan.meal_type, ingredients: plan.ingredients, nutrition: {}, estimatedCost: plan.estimated_cost, prepTime: plan.prep_time }) });
      await loadHistory();
      setNotice({ text: "Planned meal replaced. Its nutrition remains unavailable until verified records are selected." });
    } catch (error) { setNotice({ type: "error", text: error.message }); }
  }

  return (
    <div className="page">
      <PageHeader eyebrow="Your records" title="Meal history" />
      <Notice notice={notice} />
      <section className="history-planning-section" aria-labelledby="saved-plans-title">
        <div className="section-row"><div><h2 id="saved-plans-title">{t("Saved meals and plans")}</h2><p>{t("Planning activity is separate from food you actually logged as consumed.")}</p></div></div>
        {planDays.length > 0 && <div className="plan-day-list">{planDays.map(day => <article className="card plan-day-card" key={day.id}><div><strong>{formatUtcTimestamp(`${day.plan_date} 12:00:00`, language)}</strong><small>{day.completed_at ? t("Planning day complete") : `${day.completed_meals}/${day.meal_count} ${t("planned meals completed")}`}</small></div>{!day.completed_at && <button type="button" className="secondary" onClick={() => completePlanDay(day.id)}>{t("Complete day plan")}</button>}</article>)}</div>}
        {savedPlans.length ? <div className="saved-plans-grid">{savedPlans.map(plan => <article className="card saved-plan-card" key={plan.id}><p className="eyebrow">{t(plan.meal_type || "snacks")} · {plan.plan_date || t("Saved meal")} · {plan.target_scope === "shared" ? t("Shared family meal") : plan.target_scope === "member" ? `${t("For")} ${plan.family_member_name || t("family member")}` : t("For you")}</p><h3>{t(plan.name)}</h3><p className="dataset-note">{t("Planned item. Not counted as consumed nutrition.")}</p><div className="meal-meta">{plan.prep_time ? <span>{plan.prep_time} {t("min")}</span> : null}{plan.estimated_cost ? <span>₹{plan.estimated_cost}</span> : null}<span>{plan.completed_at ? t("Plan activity complete") : plan.status === "needs_replacement" ? t("Needs a suitable replacement") : t("Pending")}</span></div><details className="planned-meal-details"><summary>{t("View planned meal details")}</summary><p><strong>{t("Ingredients")}:</strong> {plan.ingredients?.length ? plan.ingredients.join(", ") : t("Not listed")}</p><p>{t("Nutrition unavailable until verified food records are selected.")}</p></details><label className="plan-replacement-field">{t("Replace planned meal")}<input value={replacementNames[plan.id] ?? ""} onChange={event => setReplacementNames(current => ({ ...current, [plan.id]: event.target.value }))} placeholder={plan.name} /></label><div className="saved-plan-actions"><button type="button" className="secondary" onClick={() => replacePlannedMeal(plan)}>{t("Save replacement")}</button>{!plan.completed_at && <button type="button" className="secondary" onClick={() => completePlanMeal(plan.id)}>{t("Mark planned meal complete")}</button>}<button type="button" className="icon-button" aria-label={`${t("Remove")} ${plan.name}`} disabled={removingId === `plan-${plan.id}`} onClick={() => removeSavedPlan(plan.id)}><Icon name="trash" /></button></div></article>)}</div> : !loading && <div className="card empty-state">{t("No saved meals or meal plans yet.")}</div>}
      </section>
      <div className="list-card card">
        {loading ? (
          <div className="empty-state">{t("Loading meal history…")}</div>
        ) : history.length ? history.map(row => (
          <div className="history-row" key={row.id}>
            <Icon name="clock" className="row-icon" />
            <div className="history-info">
              <strong>{t(row.meal_name)}</strong>
              <small>{row.portion || t("No portion")} · {formatUtcTimestamp(row.eaten_at, language)}</small>
            </div>
            <div className="history-numbers">
              <span>{formatNutrient(row.calories)} {t("kcal")}</span>
              <span>{formatNutrient(row.protein)} {t("g")} {t("protein")}</span>
              <span>{formatNutrient(row.carbs)} {t("g")} {t("carbs")}</span>
              <span>{formatNutrient(row.fats)} {t("g")} {t("fats")}</span>
              <span>{formatNutrient(row.sugar)} {t("g")} {t("sugar")}</span>
              <span>{formatNutrient(row.fibre)} {t("g")} {t("fibre")}</span>
              <button type="button" className="icon-button" aria-label={`${t("Remove")} ${row.meal_name}`} onClick={() => removeEntry(row.id)} disabled={removingId === row.id}><Icon name="trash" /></button>
            </div>
            {row.nutritionDetails?.length > 0 && <details className="history-nutrition-details">
              <summary>{t("Food data source and item breakdown")}</summary>
              {row.nutritionDetails.map((item, index) => <div className="history-nutrition-detail" key={`${item.fdcId}-${index}`}>
                <div><strong>{item.foodName}</strong><span>{item.portionDescription} · {item.grams} {t("g")}</span></div>
                <div>{["calories", "protein", "carbs", "fats", "fibre", "sugar"].map(key => <span key={key}>{t(key)}: {formatNutrient(item.nutrition?.[key])}</span>)}</div>
                {Number.isInteger(item.fdcId) && <a href={`https://fdc.nal.usda.gov/food/${item.fdcId}`} target="_blank" rel="noreferrer">{t("USDA FoodData Central")} · {item.dataType} · {t("Reference per 100 g")}</a>}
              </div>)}
            </details>}
          </div>
        )) : (
          <div className="empty-state"><Icon name="clock" /><span>{t("No meals recorded yet.")}</span></div>
        )}
      </div>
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
    setHealthGoal("");
  }

  function startEdit(member) {
    setEditingId(member.id);
    setName(member.name || "");
    setAge(String(member.age ?? ""));
    setDiet(FAMILY_DIETARY_PREFERENCES.includes(member.dietary_type) ? member.dietary_type : "Vegetarian");
    setAllergies(Array.isArray(member.allergies) ? member.allergies.join(", ") : "");
    setRestrictions(Array.isArray(member.restrictions) ? member.restrictions.join(", ") : "");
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

const ASSISTANT_PROMPTS = [
  "What are good protein options?",
  "Suggest recipes from ingredients",
  "How are allergies handled?",
  "How does meal budget work?",
];

function AssistantPage() {
  const { t } = useTranslation();
  const [messages, setMessages] = useState([
    { role: "assistant", text: "Hello! I’m RASOIFIT’s local food assistant. Ask me about meals, ingredients or nutrition." },
  ]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [assistantProfile, setAssistantProfile] = useState({ nickname: "", skipped: false });
  const [nickname, setNickname] = useState("");
  const [appearanceSaving, setAppearanceSaving] = useState(false);
  const [nicknameLoading, setNicknameLoading] = useState(true);
  const [nicknameSaving, setNicknameSaving] = useState(false);
  const [showNicknameEditor, setShowNicknameEditor] = useState(false);
  const assistantTurnCount = useRef(0);

  useEffect(() => {
    api("/app/assistant-profile").then(data => {
      setAssistantProfile(data.assistant);
      setNickname(data.assistant.nickname);
    }).catch(() => {}).finally(() => setNicknameLoading(false));
  }, []);

  async function saveNickname(skipped) {
    setNicknameSaving(true);
    try {
      const data = await api("/app/assistant-profile", { method: "PUT", body: JSON.stringify({ nickname, skipped }) });
      setAssistantProfile(data.assistant);
      setShowNicknameEditor(false);
    } catch (error) {
      setMessages(current => [...current, { role: "error", text: error.message }]);
    } finally {
      setNicknameSaving(false);
    }
  }

  async function saveAppearance(event) {
    event.preventDefault();
    setAppearanceSaving(true);
    try {
      const data = await api("/app/assistant-profile", { method: "PUT", body: JSON.stringify({ nickname: assistantProfile.nickname || undefined, skipped: assistantProfile.skipped, avatar: assistantProfile.avatar || "leaf", theme: assistantProfile.theme || "sage" }) });
      setAssistantProfile(data.assistant);
    } catch (error) {
      setMessages(current => [...current, { role: "error", text: error.message }]);
    } finally { setAppearanceSaving(false); }
  }

  async function submitPrompt(promptText) {
    const text = promptText.trim();
    if (!text || busy) return;
    setMessage("");
    setMessages(m => [...m, { role: "user", text }]);
    setBusy(true);
    try {
      const d = await api("/app/assistant", { method: "POST", body: JSON.stringify({ message: text, useNickname: assistantTurnCount.current > 0 && assistantTurnCount.current % 3 === 0 }) });
      assistantTurnCount.current += 1;
      setMessages(m => [...m, { role: "assistant", text: d.reply }]);
    } catch (error) {
      setMessages(m => [...m, { role: "error", text: error.message }]);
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
      <PageHeader eyebrow="Rule-based assistant" title="Food assistant" />
      <p className="dataset-note assistant-mode-note">{t("Local rule-based assistant — no external AI API is configured.")}</p>
      {!nicknameLoading && !assistantProfile.nickname && !assistantProfile.skipped && <section className="card assistant-nickname-prompt">
        <h2>{t("What should I call you?")}</h2>
        <p>{t("You can save a nickname for a more personal greeting, or skip this step. You can change it later.")}</p>
        <label>{t("Nickname")}<input value={nickname} onChange={event => setNickname(event.target.value)} maxLength={40} /></label>
        <button type="button" className="primary" disabled={nicknameSaving || !nickname.trim()} onClick={() => saveNickname(false)}>{t("Personalize Assistant")}</button>
        <button type="button" className="text-button" disabled={nicknameSaving} onClick={() => saveNickname(true)}>{t("Continue Without Setup")}</button>
      </section>}
      {(assistantProfile.nickname || assistantProfile.skipped || showNicknameEditor) && <div className="assistant-nickname-control">
        {showNicknameEditor ? <><label>{t("Nickname")}<input value={nickname} onChange={event => setNickname(event.target.value)} maxLength={40} /></label><button type="button" className="secondary" disabled={nicknameSaving || !nickname.trim()} onClick={() => saveNickname(false)}>{t("Save nickname")}</button><button type="button" className="text-button" onClick={() => setShowNicknameEditor(false)}>{t("Cancel")}</button></> : <button type="button" className="text-button" onClick={() => setShowNicknameEditor(true)}>{t("Personalize Assistant")}</button>}
      </div>}
      {!nicknameLoading && (assistantProfile.nickname || assistantProfile.skipped || showNicknameEditor) && <form className="card assistant-appearance" onSubmit={saveAppearance}>
        <div><p className="eyebrow">{t("Personalize Assistant")}</p><h2>{t("Customize Appearance")}</h2></div>
        <label>{t("Avatar")}<select value={assistantProfile.avatar || "leaf"} onChange={event => setAssistantProfile(current => ({ ...current, avatar: event.target.value }))}><option value="leaf">{t("Leaf")}</option><option value="bowl">{t("Meal bowl")}</option><option value="spark">{t("Spark")}</option></select></label>
        <label>{t("Choose Background")}<select value={assistantProfile.theme || "sage"} onChange={event => setAssistantProfile(current => ({ ...current, theme: event.target.value }))}><option value="sage">{t("Sage")}</option><option value="sand">{t("Warm sand")}</option><option value="night">{t("Night")}</option></select></label>
        <button type="submit" className="secondary" disabled={appearanceSaving}>{appearanceSaving ? t("Saving…") : t("Save appearance")}</button>
      </form>}
      <div className="assistant-suggestions">
        {ASSISTANT_PROMPTS.map(prompt => (
          <button key={prompt} type="button" className="secondary" onClick={() => submitPrompt(prompt)} disabled={busy}>{t(prompt)}</button>
        ))}
      </div>
      <div className={`chat-card card assistant-theme-${assistantProfile.theme || "sage"}`}>
        <div className="chat-messages">
          {messages.map((m, i) => <div className={`chat-message ${m.role}`} key={i}>{m.role === "assistant" && <span className={`assistant-avatar assistant-avatar-${assistantProfile.avatar || "leaf"}`} aria-hidden="true">{({ leaf: "✿", bowl: "◉", spark: "✦" })[assistantProfile.avatar || "leaf"]}</span>}{t(m.text)}</div>)}
          {busy && <div className="chat-message assistant">{t("Thinking…")}</div>}
        </div>
        <form onSubmit={send}>
          <input value={message} onChange={e => setMessage(e.target.value)} placeholder={t("Ask about recipes or nutrition…")} required />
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
