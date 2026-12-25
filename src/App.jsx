import { useCallback, useEffect, useRef, useState } from "react";
import { api, clearSession, getToken, setSession } from "./services/api";
import { languageNames, useTranslation } from "./i18n";
import { parseIngredientInput, uniqueIngredients } from "./services/ingredients";
import { foodSwapCategories, foodSwaps } from "./services/foodSwaps";
import vegetarianBowl from "./assets/food/vegetarian-bowl-illustration.svg";
import nonVegetarianBowl from "./assets/food/non-vegetarian-bowl-illustration.svg";
import "./App.css";

const navItems = [
  ["dashboard", "Dashboard", "dashboard"],
  ["planner", "Food planner", "calendar"],
  ["ingredients", "Ingredients", "leaf"],
  ["nutrition", "Nutrition", "chart"],
  ["swaps", "Healthy food swaps", "meal"],
  ["history", "Meal history", "clock"],
  ["shopping", "Shopping list", "basket"],
  ["family", "Family", "users"],
  ["assistant", "Food assistant", "message"],
  ["profile", "My profile", "user"],
  ["settings", "Settings", "sliders"],
];

const DIETARY_TYPES = ["Vegetarian", "Non-vegetarian", "Vegan", "Eggetarian"];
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
  return dietaryType === "Non-vegetarian" ? "non-vegetarian" : "vegetarian";
}

function emptyFamilyMember() {
  return { id: null, name: "", age: "", dietaryType: "", customDietaryType: "", allergies: "", restrictions: "" };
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
  basket: <><path d="M3 10h18l-1.5 10h-15L3 10Z" /><path d="m7 10 4-6M17 10l-4-6M8 14v3M12 14v3M16 14v3" /></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
  message: <><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z" /><path d="M8 12h8M8 9h5" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  sliders: <><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M2 14h4M10 8h4M18 16h4" /></>,
  wallet: <><rect x="3" y="5" width="18" height="15" rx="2" /><path d="M3 8V6a2 2 0 0 1 2-2h13M16 14h.01" /><path d="M16 11h5v6h-5a3 3 0 0 1 0-6Z" /></>,
  target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>,
  meal: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="5.5" /><path d="M3 3v5a2 2 0 0 0 4 0V3M5 3v4M19 3v7M19 3c-1.5 1-2 2.4-2 4v3h2M19 10v11" /></>,
  trash: <><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  arrowRight: <><path d="M4 12h15M13 6l6 6-6 6" /></>,
  close: <><path d="m6 6 12 12M18 6 6 18" /></>,
  box: <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="M3 8v8l9 5 9-5V8M12 13v8" /></>,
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
  const [token, setToken] = useState(getToken());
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

  useEffect(() => {
    const onHash = () => setRoute(routeFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    function onUnauthorized() {
      clearSession();
      setToken(null);
      setDietaryType("Vegetarian");
      dietarySaveSequence.current += 1;
      setDietaryLoadError(null);
      setDietarySaveError(null);
      setDietaryReady(false);
      setRoute("login");
      if (location.hash !== "#login") location.hash = "login";
    }

    window.addEventListener("rasoifit:unauthorized", onUnauthorized);
    return () => window.removeEventListener("rasoifit:unauthorized", onUnauthorized);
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
      return <AuthPage mode={mode} go={go} onAuth={(t, u) => { setSession(t, u); setLanguage("en"); setToken(t); go(mode === "register" ? "onboarding" : "dashboard"); }} />;
    }
  } else if (route === "onboarding") {
    return (
      <div className="onboarding-shell">
        <header className="landing-nav">
          <button className="brand" onClick={() => go("dashboard")}>RASOI<span>FIT</span></button>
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
        <button className="brand" onClick={() => go("dashboard")}>RASOI<span>FIT</span></button>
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
              <img src={foodTheme === "vegetarian" ? vegetarianBowl : nonVegetarianBowl} alt="" />
              <span>{t(dietaryType)}</span>
            </button>
            <button className="theme-toggle" onClick={toggleTheme} aria-label={t("Toggle theme")}>{t(theme === "light" ? "Dark mode" : "Light mode")}</button>
          </div>
        </header>
        {settingsLoadError && <Notice notice={{ type: "error", text: settingsLoadError }} />}
        {dietaryLoadError && <Notice notice={{ type: "error", text: dietaryLoadError }} />}
        {dietarySaveError && <Notice notice={{ type: "error", text: dietarySaveError }} />}
        {route === "dashboard" && <DashboardPage go={go} dietaryType={dietaryType} onDietaryTypeChange={changeDietaryType} dietaryReady={dietaryReady} />}
        {route === "planner" && <PlannerPage dietaryType={dietaryType} onDietaryTypeChange={changeDietaryType} dietaryReady={dietaryReady} />}
        {route === "ingredients" && <IngredientsPage />}
        {route === "nutrition" && <NutritionPage dietaryType={dietaryType} />}
        {route === "swaps" && <HealthySwapsPage />}
        {route === "history" && <HistoryPage />}
        {route === "shopping" && <ShoppingPage />}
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
        <button className="brand" onClick={() => go("home")}>RASOI<span>FIT</span></button>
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
            src={foodThemeFor(dietaryType) === "vegetarian" ? vegetarianBowl : nonVegetarianBowl}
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

function AuthPage({ mode, go, onAuth }) {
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
      <button className="brand auth-brand" onClick={() => go("home")}>RASOI<span>FIT</span></button>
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
      <button className="brand auth-brand" onClick={() => go("home")}>RASOI<span>FIT</span></button>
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
      <button className="brand auth-brand" onClick={() => go("home")}>RASOI<span>FIT</span></button>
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
  const [mealPlans, setMealPlans] = useState([]);
  const [ingredientCount, setIngredientCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);
  const [busyId, setBusyId] = useState(null);

  async function loadDashboard() {
    try {
      const [profileRes, historyRes, plansRes, ingredientsRes] = await Promise.allSettled([
        api("/profile"),
        api("/app/meal-history"),
        api("/app/meal-plans"),
        api("/app/ingredients"),
      ]);
      if (profileRes.status === "fulfilled") setProfile(profileRes.value.profile);
      else setProfile(null);
      if (historyRes.status === "fulfilled") setHistory(historyRes.value.history || []);
      if (plansRes.status === "fulfilled") setMealPlans(plansRes.value.mealPlans || []);
      if (ingredientsRes.status === "fulfilled") setIngredientCount((ingredientsRes.value.ingredients || []).length);
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      api("/profile"),
      api("/app/meal-history"),
      api("/app/meal-plans"),
      api("/app/ingredients"),
    ]).then(([profileRes, historyRes, plansRes, ingredientsRes]) => {
      if (!active) return;
      if (profileRes.status === "fulfilled") setProfile(profileRes.value.profile);
      else setProfile(null);
      if (historyRes.status === "fulfilled") setHistory(historyRes.value.history || []);
      if (plansRes.status === "fulfilled") setMealPlans(plansRes.value.mealPlans || []);
      if (ingredientsRes.status === "fulfilled") setIngredientCount((ingredientsRes.value.ingredients || []).length);
    }).catch(error => {
      if (active) setNotice({ type: "error", text: error.message });
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const nutritionTotals = history.reduce((sum, item) => ({
    calories: Math.round((sum.calories + (Number(item.calories) || 0)) * 10) / 10,
    protein: Math.round((sum.protein + (Number(item.protein) || 0)) * 10) / 10,
    carbs: Math.round((sum.carbs + (Number(item.carbs) || 0)) * 10) / 10,
    fats: Math.round((sum.fats + (Number(item.fats) || 0)) * 10) / 10,
    fibre: Math.round((sum.fibre + (Number(item.fibre) || 0)) * 10) / 10,
  }), { calories: 0, protein: 0, carbs: 0, fats: 0, fibre: 0 });

  async function logSavedMeal(plan) {
    setBusyId(plan.id);
    setNotice(null);
    try {
      const n = plan.nutrition || {};
      await api("/app/meal-history", {
        method: "POST",
        body: JSON.stringify({
          mealName: plan.name,
          mealType: plan.meal_type || "",
          portion: "1 serving",
          calories: n.calories || 0,
          protein: n.protein || 0,
          carbs: n.carbs || 0,
          fats: n.fats || 0,
          fibre: n.fibre || 0,
        }),
      });
      await loadDashboard();
      setNotice({ text: "Added to meal history." });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setBusyId(null);
    }
  }

  async function removeSavedMeal(id) {
    setBusyId(id);
    setNotice(null);
    try {
      await api(`/app/meal-plans/${id}`, { method: "DELETE" });
      await loadDashboard();
      setNotice({ text: "Saved meal removed." });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="page">
      <PageHeader eyebrow="Today" title={`${t(new Date().getHours() < 12 ? "Good morning" : "Good day")}${profile?.display_name ? `, ${profile.display_name}` : ""}`} />
      <Notice notice={notice} />
      <div className="stats-grid">
        <article><span className="stat-icon"><Icon name="leaf" /></span><div><p>{t("Dietary type")}</p><strong>{t(dietaryType || profile?.dietary_type || "Add preferences")}</strong></div></article>
        <article><span className="stat-icon"><Icon name="wallet" /></span><div><p>{t("Monthly budget")}</p><strong>{profile?.monthly_budget !== null && profile?.monthly_budget !== undefined ? `₹${profile.monthly_budget}` : t("Not set")}</strong></div></article>
        <article><span className="stat-icon"><Icon name="target" /></span><div><p>{t("Health goal")}</p><strong>{t(profile?.health_goal || "Add a goal")}</strong></div></article>
      </div>
      <section className="card dashboard-dietary-card">
        <DietaryPreferenceSelector
          value={dietaryType}
          onChange={onDietaryTypeChange}
          className="dashboard-dietary-selector"
          disabled={!dietaryReady}
        />
      </section>

      <section className="dashboard-section" aria-labelledby="dashboard-nutrition-title">
        <div className="section-row">
          <h2 id="dashboard-nutrition-title">{t("Nutrition summary")}</h2>
          <span className="dataset-note">{t("Approximate estimates")} · {history.length} {t("logged meals")}</span>
        </div>
        {loading ? (
          <div className="card empty-state">{t("Loading nutrition summary…")}</div>
        ) : history.length > 0 ? (
          <div className="card nutrition-card dashboard-nutrition-card">
            <div className="nutrition-grid">
              <div><strong>{nutritionTotals.calories}</strong><span>{t("calories")}</span></div>
              <div><strong>{nutritionTotals.protein} {t("g")}</strong><span>{t("protein")}</span></div>
              <div><strong>{nutritionTotals.carbs} {t("g")}</strong><span>{t("carbs")}</span></div>
              <div><strong>{nutritionTotals.fats} {t("g")}</strong><span>{t("fats")}</span></div>
              <div><strong>{nutritionTotals.fibre} {t("g")}</strong><span>{t("fibre")}</span></div>
            </div>
            <NutrientPieChart values={nutritionTotals} title="Logged nutrient totals" />
          </div>
        ) : (
          <div className="card empty-state">
            <Icon name="chart" />
            <span>{t("No meals logged yet. Save or analyze a meal to see your nutrition totals.")}</span>
          </div>
        )}
      </section>

      <h2>{t("What would you like to do?")}</h2>
      <div className="action-grid">
        {[
          ["Plan a meal", "planner", "calendar"],
          ["Check ingredients", "ingredients", "leaf", `${ingredientCount} ${t("saved")}`],
          ["Analyze nutrition", "nutrition", "chart"],
          ["Build shopping list", "shopping", "basket"],
        ].map(([title, key, icon, meta]) => (
          <button key={key} onClick={() => go(key)}>
            <span className="action-grid__icon"><Icon name={icon} /></span>
            <strong>{t(title)}{meta ? <small className="action-meta">{meta}</small> : null}</strong>
            <Icon name="arrowRight" className="action-arrow" />
          </button>
        ))}
      </div>

      <section className="dashboard-section" aria-labelledby="dashboard-plans-title">
        <div className="section-row">
          <h2 id="dashboard-plans-title">{t("Saved meal plans")}</h2>
          <button type="button" className="secondary" onClick={() => go("planner")}>{t("Plan a meal")}</button>
        </div>
        {loading ? (
          <div className="card empty-state">{t("Loading planner…")}</div>
        ) : mealPlans.length > 0 ? (
          <div className="saved-plans-grid">
            {mealPlans.slice(0, 6).map(plan => (
              <article className="card saved-plan-card" key={plan.id}>
                <p className="eyebrow">{t(plan.meal_type || "snacks")}</p>
                <h3>{t(plan.name)}</h3>
                <div className="meal-meta">
                  {plan.prep_time ? <span>{plan.prep_time} {t("min")}</span> : null}
                  {plan.estimated_cost ? <span>₹{plan.estimated_cost}</span> : null}
                  {plan.nutrition?.calories !== undefined ? <span>{plan.nutrition.calories} {t("kcal")}</span> : null}
                </div>
                <div className="saved-plan-actions">
                  <button type="button" className="secondary" onClick={() => logSavedMeal(plan)} disabled={busyId === plan.id}>{t("Add to history")}</button>
                  <button type="button" className="icon-button" aria-label={`${t("Remove")} ${plan.name}`} onClick={() => removeSavedMeal(plan.id)} disabled={busyId === plan.id}><Icon name="trash" /></button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="card empty-state">
            <Icon name="calendar" />
            <span>{t("No meal plans saved yet. Use Food planner to save recipes.")}</span>
          </div>
        )}
      </section>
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
    customHealthGoal: "",
    allergies: "",
    preferences: "",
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
          customHealthGoal: recognizedGoal ? "" : storedGoal,
          allergies: (profile.allergies || []).join(", "),
          preferences: (profile.preferences || []).join(", "),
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
          allergies: commaSeparatedValues(form.allergies),
          preferences: commaSeparatedValues(form.preferences),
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
                  <fieldset className="family-member-card" key={member.id || `new-${index}`}>
                    <legend>{t("Family member")} {index + 1}</legend>
                    <button type="button" className="text-button" onClick={() => removeFamilyMember(index)} disabled={familyMembers.length <= 1}>{t("Remove")}</button>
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
                    </div>
                  </fieldset>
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

function IngredientsPage() {
  const { t } = useTranslation();
  const [items, setItems] = useState([]);
  const [name, setName] = useState("");
  const [quantity, setQuantity] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");
  const [editQuantity, setEditQuantity] = useState("");
  const [notice, setNotice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const data = await api("/app/ingredients");
      setItems(data.ingredients);
      return true;
    } catch (error) {
      setNotice({ type: "error", text: error.message });
      return false;
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    api("/app/ingredients").then(data => {
      setItems(data.ingredients);
      setLoading(false);
    }).catch(error => {
      setNotice({ type: "error", text: error.message });
      setLoading(false);
    });
  }, []);

  async function add(event) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await api("/app/ingredients", { method: "POST", body: JSON.stringify({ name, quantity }) });
      setName("");
      setQuantity("");
      if (await load()) setNotice({ text: "Ingredient added." });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  function startEdit(item) {
    setEditingId(item.id);
    setEditName(item.name || "");
    setEditQuantity(item.quantity || "");
    setNotice(null);
  }

  async function saveEdit(event, id) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await api(`/app/ingredients/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: editName, quantity: editQuantity }),
      });
      setEditingId(null);
      if (await load()) setNotice({ text: "Ingredient updated." });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function remove(id) {
    setBusy(true);
    setNotice(null);
    try {
      await api(`/app/ingredients/${id}`, { method: "DELETE" });
      if (editingId === id) setEditingId(null);
      if (await load()) setNotice({ text: "Ingredient removed." });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <PageHeader eyebrow="Kitchen" title="Ingredient manager" />
      <form className="inline-form card" onSubmit={add}>
        <Notice notice={notice} />
        <input aria-label={t("Ingredient name")} value={name} onChange={event => setName(event.target.value)} placeholder={t("Ingredient name")} required />
        <input aria-label={t("Quantity, e.g. 500 g")} value={quantity} onChange={event => setQuantity(event.target.value)} placeholder={t("Quantity, e.g. 500 g")} />
        <button className="primary" disabled={busy}>{t(busy ? "Saving…" : "Add")}</button>
      </form>
      <div className="list-card card">
        {loading ? <div className="empty-state">{t("Loading ingredients…")}</div> : items.length ? items.map(item => (
          <div className="list-row" key={item.id}>
            <Icon name="leaf" className="row-icon" />
            {editingId === item.id ? (
              <form className="ingredient-edit-row" onSubmit={event => saveEdit(event, item.id)}>
                <input aria-label={`${t("Edit")} ${t("Ingredient name")}`} value={editName} onChange={event => setEditName(event.target.value)} required />
                <input aria-label={`${t("Edit")} ${t("Quantity, e.g. 500 g")}`} value={editQuantity} onChange={event => setEditQuantity(event.target.value)} placeholder={t("Quantity, e.g. 500 g")} />
                <div className="row-actions">
                  <button type="submit" className="secondary" disabled={busy}>{t("Save")}</button>
                  <button type="button" className="text-button" onClick={() => setEditingId(null)} disabled={busy}>{t("Cancel")}</button>
                </div>
              </form>
            ) : (
              <>
                <div><strong>{item.name}</strong><small>{item.quantity || t("Quantity not set")}</small></div>
                <div className="row-actions">
                  <button type="button" className="secondary row-edit-btn" onClick={() => startEdit(item)} disabled={busy}>{t("Edit")}</button>
                  <button type="button" className="icon-button" aria-label={`${t("Remove")} ${item.name}`} onClick={() => remove(item.id)} disabled={busy}><Icon name="trash" /></button>
                </div>
              </>
            )}
          </div>
        )) : <div className="empty-state"><Icon name="box" /><span>{t("No ingredients yet. Add what is in your kitchen.")}</span></div>}
      </div>
    </div>
  );
}

function PlannerPage({ dietaryType, onDietaryTypeChange, dietaryReady }) {
  const { t } = useTranslation();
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
  const [hasSearched, setHasSearched] = useState(false);
  const [searchVersion, setSearchVersion] = useState(0);
  const [busy, setBusy] = useState(false);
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
  }, []);

  useEffect(() => {
    if (!hydrated || !Number.isFinite(Number(budget)) || Number(budget) < 1) return undefined;
    api("/app/planner-preferences", {
      method: "PUT",
      keepalive: true,
      body: JSON.stringify({ mealType, budget: Number(budget), availableIngredients: ingredients }),
    }).catch(error => setNotice({ type: "error", text: error.message }));
    return undefined;
  }, [hydrated, mealType, budget, ingredients]);

  useEffect(() => {
    if (!hydrated || !hasSearched) return undefined;
    if (!Number.isFinite(Number(budget)) || Number(budget) < 1) return undefined;
    let active = true;
    const timer = setTimeout(async () => {
      setBusy(true);
      try {
        const data = await api("/app/recommendations", {
          method: "POST",
          body: JSON.stringify({ mealType, budget: Number(budget), availableIngredients: ingredients, includeFamily, dietaryType }),
        });
        if (!active) return;
        setMeals(data.meals);
        setNotice(data.meals.length ? null : { text: "No matching meals found for these ingredients and preferences." });
      } catch (error) {
        if (active) setNotice({ type: "error", text: error.message });
      } finally {
        if (active) setBusy(false);
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [hydrated, hasSearched, searchVersion, mealType, budget, ingredients, includeFamily, dietaryType]);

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
    const replacement = parseIngredientInput(editingValue);
    setIngredients(current => uniqueIngredients([
      ...current.slice(0, index),
      ...replacement,
      ...current.slice(index + 1),
    ]));
    setEditingIndex(-1);
    setEditingValue("");
  }

  function removeIngredient(index) {
    setIngredients(current => current.filter((_, ingredientIndex) => ingredientIndex !== index));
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
  }

  function chooseDietaryType(value) {
    if (value === dietaryType) return;
    if (hasSearched) {
      setMeals([]);
      setNotice(null);
      setBusy(Number.isFinite(Number(budget)) && Number(budget) >= 1);
    }
    onDietaryTypeChange(value);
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
          nutrition: meal.nutrition,
          estimatedCost: meal.estimatedCost,
          prepTime: meal.prepTime,
        }),
      });
      setNotice({ rawText: `${t(meal.name)} ${t("saved to meal plans.")}` });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    }
  }

  async function logMeal(meal) {
    try {
      await api("/app/meal-history", {
        method: "POST",
        body: JSON.stringify({
          mealName: meal.name,
          mealType,
          portion: "1 serving",
          calories: meal.nutrition?.calories || 0,
          protein: meal.nutrition?.protein || 0,
          carbs: meal.nutrition?.carbs || 0,
          fats: meal.nutrition?.fats || 0,
          fibre: meal.nutrition?.fibre || 0,
        }),
      });
      setNotice({ text: "Added to meal history." });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    }
  }

  return (
    <div className="page">
      <PageHeader eyebrow="Smart recommendations" title="Food planner" />
      <form className="card planner-form" onSubmit={recommend}>
        <Notice notice={notice} />
        {profile && (
          <div className="planner-profile-summary">
            <span><strong>{t("Dietary type")}:</strong> {t(dietaryType || "Not set")}</span>
            <span><strong>{t("Allergies")}:</strong> {profile.allergies?.length ? profile.allergies.map(item => t(item)).join(", ") : t("None")}</span>
            {profile.preferences?.length > 0 && <span><strong>{t("Restrictions")}:</strong> {profile.preferences.map(item => t(item)).join(", ")}</span>}
            <span><strong>{t("Living arrangement")}:</strong> {t(profile.living_arrangement || "Home")}</span>
          </div>
        )}
        {profile?.living_mode === "Family mode" && familyCount > 0 && (
          <label className="toggle-row planner-family-toggle">
            <input type="checkbox" checked={includeFamily} onChange={event => setIncludeFamily(event.target.checked)} />
            <span>{t("Apply family allergies and restrictions")}</span>
          </label>
        )}
        <DietaryPreferenceSelector
          value={dietaryType}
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
              <span>{meal.nutrition.calories} {t("kcal")}</span>
              <span>{meal.nutrition.protein} {t("g")} {t("protein")}</span>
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
              <button type="button" className="secondary" onClick={() => logMeal(meal)}>{t("Add to history")}</button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

const CHART_NUTRIENTS = [
  ["protein", "protein"],
  ["carbs", "carbs"],
  ["fats", "fats"],
  ["fibre", "fibre"],
];

function NutrientBarChart({ values, title = "Nutrients per portion" }) {
  const { t } = useTranslation();
  const nutrients = CHART_NUTRIENTS
    .map(([key, label]) => ({ key, label, value: values[key] }))
    .filter(item => typeof item.value === "number" && Number.isFinite(item.value));
  const maximum = Math.max(...nutrients.map(item => item.value), 0);

  if (!nutrients.length) return null;

  return (
    <section className="nutrient-chart" aria-labelledby="nutrient-chart-title">
      <h3 id="nutrient-chart-title">{t(title)}</h3>
      <p className="dataset-note">{t("Bar lengths compare calculated grams. Fibre is also included in carbohydrates.")}</p>
      <div className="nutrient-chart-rows">
        {nutrients.map(({ key, label, value }) => (
          <div className="nutrient-chart-row" key={key}>
            <span className="nutrient-chart-label">{t(label)}</span>
            <div className="nutrient-chart-track" role="img" aria-label={`${t(label)}: ${value} ${t("g")}`}>
              <span className={`nutrient-chart-bar nutrient-chart-bar-${key}`} style={{ width: `${maximum > 0 ? Math.max(value / maximum * 100, value > 0 ? 2 : 0) : 0}%` }} />
            </div>
            <strong>{value} {t("g")}</strong>
          </div>
        ))}
      </div>
    </section>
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

const ALLERGEN_GROUPS = [
  ["dairy", "milk", "curd", "yogurt", "butter", "cream", "paneer"],
  ["gluten", "wheat", "atta", "barley", "rye"],
  ["peanut", "groundnut"],
  ["tree nut", "almond", "cashew", "walnut", "pistachio", "hazelnut"],
];

function swapHasAllergen(swap, allergy) {
  const normalizedAllergy = allergy.toLowerCase().replace(/[^a-z0-9 ]/g, " ").trim();
  if (!normalizedAllergy) return false;
  const alternatives = [...swap.allergens, ...swap.ingredients]
    .map(value => value.toLowerCase().replace(/[^a-z0-9 ]/g, " ").trim());
  if (alternatives.some(value => value === normalizedAllergy || value.includes(normalizedAllergy) || normalizedAllergy.includes(value))) {
    return true;
  }
  return ALLERGEN_GROUPS.some(group => {
    const matches = value => group.some(item => value === item || value.includes(item));
    return matches(normalizedAllergy) && alternatives.some(matches);
  });
}

function HealthySwapsPage() {
  const { t } = useTranslation();
  const [profile, setProfile] = useState(null);
  const [profileNotice, setProfileNotice] = useState(null);
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let active = true;
    api("/profile").then(({ profile: savedProfile }) => {
      if (active) setProfile(savedProfile);
    }).catch(error => {
      if (active && !error.message.startsWith("Profile not found.")) {
        setProfileNotice({ type: "error", text: error.message });
      }
    });
    return () => { active = false; };
  }, []);

  const visibleSwaps = foodSwaps.filter(swap => {
    const dietaryType = profile?.dietary_type;
    const dietMatches = !["Vegan", "Vegetarian", "Eggetarian"].includes(dietaryType) || swap.diets.includes(dietaryType);
    const allergies = profile?.allergies || [];
    const allergyMatches = !allergies.some(allergy => swapHasAllergen(swap, allergy));
    const categoryMatches = category === "All" || swap.category === category;
    const query = search.trim().toLowerCase();
    const searchMatches = !query || [swap.category, swap.original, swap.alternative, swap.benefit]
      .some(value => value.toLowerCase().includes(query));
    return dietMatches && allergyMatches && categoryMatches && searchMatches;
  });

  return (
    <div className="page">
      <PageHeader eyebrow="Small, practical changes" title="Healthy food swaps" />
      <p className="swaps-intro">Explore flexible alternatives that may suit everyday meals. Foods are not universally good or bad; portions, preparation and personal needs matter.</p>
      <Notice notice={profileNotice} />
      {profile && <p className="dataset-note swaps-personal-note">Suggestions are filtered using your saved dietary type and allergies. Review ingredients and food labels before choosing.</p>}
      <div className="swaps-controls">
        <label className="swaps-search">
          <span>{t("Search swaps")}</span>
          <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search foods or categories" />
        </label>
        <div className="swap-category-list" aria-label={t("Filter swaps by category")}>
          {foodSwapCategories.map(item => (
            <button type="button" className={`swap-category${category === item ? " active" : ""}`} aria-pressed={category === item} key={item} onClick={() => setCategory(item)}>{t(item)}</button>
          ))}
        </div>
      </div>
      {visibleSwaps.length ? (
        <div className="food-swaps-grid">
          {visibleSwaps.map(swap => (
            <article className="food-swap-card card" key={swap.id}>
              <p className="eyebrow">{t(swap.category)}</p>
              <h2>{swap.original}</h2>
              <div className="swap-alternative"><span>{t("Try")}</span><strong>{swap.alternative}</strong></div>
              <p>{swap.benefit}</p>
              <small>{swap.nutritionNote}</small>
            </article>
          ))}
        </div>
      ) : (
        <div className="card empty-state">{t("No swaps match your search and saved preferences.")}</div>
      )}
    </div>
  );
}

const NUTRITION_FOODS = [
  "oats", "milk", "egg", "chicken", "rice", "dal", "paneer",
  "tomato", "spinach", "banana", "potato", "onion", "besan flour",
  "wheat flour", "yogurt", "poha", "peanut",
];
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

function NutritionPage({ dietaryType }) {
  const { t } = useTranslation();
  const [food, setFood] = useState("oats");
  const [portion, setPortion] = useState(100);
  const [result, setResult] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState("");
  const [imageBusy, setImageBusy] = useState(false);
  const [imageNotice, setImageNotice] = useState(null);
  const [imageStatus, setImageStatus] = useState(null);

  useEffect(() => () => {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
  }, [imagePreview]);

  async function analyze(event) {
    event.preventDefault();
    setNotice(null);
    const grams = Number(portion);
    if (!Number.isFinite(grams) || grams <= 0 || grams > 10000) {
      setResult(null);
      setNotice({ type: "error", text: "Enter a valid portion in grams between 1 and 10000." });
      return;
    }
    setBusy(true);
    try {
      const d = await api("/app/nutrition/analyze", {
        method: "POST",
        body: JSON.stringify({ foodName: food, portionGrams: grams }),
      });
      setResult(d);
    } catch (error) {
      setResult(null);
      setNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function addHistory() {
    if (!result) return;
    setBusy(true);
    setNotice(null);
    try {
      await api("/app/meal-history", {
        method: "POST",
        body: JSON.stringify({ mealName: food, portion: `${portion} g`, ...result.nutrition }),
      });
      setNotice({ text: "Added to meal history." });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  function handleImageSelect(event) {
    const file = event.target.files?.[0];
    setImageNotice(null);
    setImageStatus(null);
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setImageFile(null);
      if (imagePreview) URL.revokeObjectURL(imagePreview);
      setImagePreview("");
      setImageNotice({ type: "error", text: "Upload a valid JPEG, PNG, or WebP image." });
      return;
    }
    if (file.size <= 0 || file.size > MAX_IMAGE_SIZE) {
      setImageFile(null);
      if (imagePreview) URL.revokeObjectURL(imagePreview);
      setImagePreview("");
      setImageNotice({ type: "error", text: "Image size must be greater than 0 and up to 5 MB." });
      return;
    }
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  }

  function clearImage() {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(null);
    setImagePreview("");
    setImageNotice(null);
    setImageStatus(null);
  }

  async function analyzeImage(event) {
    event.preventDefault();
    if (!imageFile) {
      setImageNotice({ type: "error", text: "Select a food image file first." });
      return;
    }
    setImageBusy(true);
    setImageNotice(null);
    try {
      await api("/app/nutrition/analyze-image", {
        method: "POST",
        body: JSON.stringify({
          fileName: imageFile.name,
          mimeType: imageFile.type,
          fileSize: imageFile.size,
        }),
      });
    } catch (error) {
      setImageNotice({ type: "error", text: error.message });
      setImageStatus(error.message);
    } finally {
      setImageBusy(false);
    }
  }

  return (
    <div className="page">
      <PageHeader eyebrow="Approximate estimates" title="Nutrition analysis" />
      <form className="card inline-form" onSubmit={analyze}>
        <Notice notice={notice} />
        <label>{t("Food")}<select value={food} onChange={e => setFood(e.target.value)}>{NUTRITION_FOODS.map(v => <option key={v} value={v}>{t(v)}</option>)}</select></label>
        <label>{t("Portion (grams)")}<input type="number" min="1" max="10000" value={portion} onChange={e => setPortion(e.target.value)} required /></label>
        <button className="primary" disabled={busy}>{busy ? t("Analyzing…") : t("Analyze")}</button>
      </form>
      {result && (
        <div className="card nutrition-card">
          <div className="nutrition-result-illustration" aria-hidden="true">
            <img src={foodThemeFor(dietaryType) === "vegetarian" ? vegetarianBowl : nonVegetarianBowl} alt="" />
          </div>
          <div className="nutrition-result-details">
            <h2>{t(food)} · {portion} {t("g")}</h2>
            <p className="dataset-note">{t(result.source)}</p>
            <div className="nutrition-grid">
              {Object.entries(result.nutrition).map(([key, value]) => <div key={key}><strong>{value}</strong><span>{t(key)}</span></div>)}
            </div>
            <NutrientBarChart values={result.nutrition} />
            {result.alternatives?.length > 0 && (
              <div className="alternatives-box">
                <h3>{t("Suggested alternatives")}</h3>
                <div className="alternatives-list">
                  {result.alternatives.map(alt => (
                    <button
                      key={alt.name}
                      type="button"
                      className="alternative-chip"
                      onClick={() => setFood(alt.name)}
                    >
                      <strong>{t(alt.name)}</strong>
                      <span>{alt.calories} {t("kcal")} · {alt.protein} {t("g")} {t("protein")}</span>
                      <small>{t(alt.reason)}</small>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button type="button" className="secondary" onClick={addHistory} disabled={busy}>{t("Add to history")}</button>
          </div>
        </div>
      )}

      <section className="card image-analysis-card" aria-labelledby="food-image-title">
        <div className="section-row">
          <div>
            <p className="eyebrow">{t("Photo upload")}</p>
            <h2 id="food-image-title">{t("Food image analysis")}</h2>
          </div>
        </div>
        <p className="dataset-note">{t("Upload a food photo (JPEG, PNG, WebP up to 5 MB) to preview and check image recognition availability.")}</p>
        <form className="image-upload-form" onSubmit={analyzeImage}>
          <Notice notice={imageNotice} />
          <label className="image-file-label">
            <span>{t("Select food image")}</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImageSelect} />
          </label>
          {imagePreview && (
            <div className="image-analysis-layout">
              <div className="image-analysis-photo">
                <img src={imagePreview} alt={imageFile?.name || t("Selected food")} />
                <div className="image-preview-meta">
                  <strong>{imageFile?.name}</strong>
                  <small>{Math.round((imageFile?.size || 0) / 1024)} KB · {imageFile?.type}</small>
                  <button type="button" className="text-button" onClick={clearImage}>{t("Remove image")}</button>
                </div>
              </div>
              <div className="image-analysis-results">
                <h3>{t("Image analysis results")}</h3>
                <p className="image-analysis-limitation" role="status">
                  {imageStatus || t("Image recognition is not configured. This photo has not been analyzed, and no food or nutrient results are being generated.")}
                </p>
                <div className="image-result-grid">
                  {["Pros", "Cons", "Nutritional gap", "Suggestions"].map(title => (
                    <section className="image-result-item" key={title}>
                      <h4>{t(title)}</h4>
                      <p>{t("Unavailable without a configured image recognition model.")}</p>
                    </section>
                  ))}
                </div>
              </div>
            </div>
          )}
          <div className="image-upload-actions">
            <button type="submit" className="primary" disabled={imageBusy || !imageFile}>{imageBusy ? t("Analyzing image…") : t("Analyze image")}</button>
          </div>
        </form>
      </section>
    </div>
  );
}

function formatUtcTimestamp(value, language) {
  if (!value) return "";
  const iso = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString(language);
}

function HistoryPage() {
  const { t, language } = useTranslation();
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);

  async function loadHistory() {
    try {
      const d = await api("/app/meal-history");
      setHistory(d.history || []);
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    api("/app/meal-history")
      .then(d => { if (active) setHistory(d.history || []); })
      .catch(error => { if (active) setNotice({ type: "error", text: error.message }); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function removeEntry(id) {
    setNotice(null);
    try {
      await api(`/app/meal-history/${id}`, { method: "DELETE" });
      await loadHistory();
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    }
  }

  return (
    <div className="page">
      <PageHeader eyebrow="Your records" title="Meal history" />
      <Notice notice={notice} />
      <div className="list-card card">
        {loading ? (
          <div className="empty-state">{t("Loading meal history…")}</div>
        ) : history.length ? history.map(row => (
          <div className="history-row" key={row.id}>
            <Icon name="clock" className="row-icon" />
            <div>
              <strong>{t(row.meal_name)}</strong>
              <small>{row.portion || t("No portion")} · {formatUtcTimestamp(row.eaten_at, language)}</small>
            </div>
            <div className="history-numbers">
              <span>{row.calories} {t("kcal")}</span>
              <span>{row.protein} {t("g")} {t("protein")}</span>
              <button type="button" className="icon-button" aria-label={`${t("Remove")} ${row.meal_name}`} onClick={() => removeEntry(row.id)}><Icon name="trash" /></button>
            </div>
          </div>
        )) : (
          <div className="empty-state"><Icon name="clock" /><span>{t("No meals recorded yet.")}</span></div>
        )}
      </div>
    </div>
  );
}

function ShoppingPage() {
  const { t } = useTranslation();
  const [items, setItems] = useState([]);
  const [name, setName] = useState("");
  const [bulk, setBulk] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  async function load() {
    try {
      const d = await api("/app/shopping");
      setItems(d.items || []);
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    api("/app/shopping")
      .then(d => { if (active) setItems(d.items || []); })
      .catch(error => { if (active) setNotice({ type: "error", text: error.message }); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function add(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      await api("/app/shopping", { method: "POST", body: JSON.stringify({ name, quantity: "" }) });
      setName("");
      await load();
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function bulkAdd(e) {
    e.preventDefault();
    const parsed = parseIngredientInput(bulk);
    if (!parsed.length) {
      setNotice({ type: "error", text: "Enter at least one shopping list item." });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await api("/app/shopping", { method: "POST", body: JSON.stringify({ items: parsed }) });
      setBulk("");
      await load();
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function toggle(item) {
    try {
      await api(`/app/shopping/${item.id}`, { method: "PATCH", body: JSON.stringify({ isChecked: !item.is_checked }) });
      await load();
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    }
  }

  async function remove(item) {
    try {
      await api(`/app/shopping/${item.id}`, { method: "DELETE" });
      await load();
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    }
  }

  return (
    <div className="page">
      <PageHeader eyebrow="Groceries" title="Shopping list" />
      <div className="shopping-tools">
        <form className="card inline-form" onSubmit={add}>
          <Notice notice={notice} />
          <input aria-label={t("Item name")} value={name} onChange={e => setName(e.target.value)} placeholder={t("Item name")} required />
          <button className="primary" disabled={busy}>{t("Add")}</button>
        </form>
        <form className="card inline-form" onSubmit={bulkAdd}>
          <input aria-label={t("Shopping list items")} value={bulk} onChange={e => setBulk(e.target.value)} placeholder={t("e.g., rice, dal, spinach")} />
          <button className="secondary" disabled={busy}>{t("Generate from list")}</button>
        </form>
      </div>
      <div className="list-card card">
        {loading ? (
          <div className="empty-state">{t("Loading shopping list…")}</div>
        ) : items.length ? items.map(item => (
          <div className={`shopping-row ${item.is_checked ? "checked" : ""}`} key={item.id}>
            <button className="check" aria-label={t(item.is_checked ? "Mark as not checked" : "Mark as checked") + ` ${item.name}`} onClick={() => toggle(item)}>{item.is_checked ? <Icon name="check" size={18} /> : null}</button>
            <strong>{item.name}</strong>
            <button className="icon-button" aria-label={`${t("Remove")} ${item.name}`} onClick={() => remove(item)}><Icon name="trash" /></button>
          </div>
        )) : (
          <div className="empty-state"><Icon name="basket" /><span>{t("Your shopping list is empty.")}</span></div>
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
  }

  function startEdit(member) {
    setEditingId(member.id);
    setName(member.name || "");
    setAge(String(member.age ?? ""));
    setDiet(FAMILY_DIETARY_PREFERENCES.includes(member.dietary_type) ? member.dietary_type : "Vegetarian");
    setAllergies(Array.isArray(member.allergies) ? member.allergies.join(", ") : "");
    setRestrictions(Array.isArray(member.restrictions) ? member.restrictions.join(", ") : "");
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

  async function submitPrompt(promptText) {
    const text = promptText.trim();
    if (!text || busy) return;
    setMessage("");
    setMessages(m => [...m, { role: "user", text }]);
    setBusy(true);
    try {
      const d = await api("/app/assistant", { method: "POST", body: JSON.stringify({ message: text }) });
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
      <div className="assistant-suggestions">
        {ASSISTANT_PROMPTS.map(prompt => (
          <button key={prompt} type="button" className="secondary" onClick={() => submitPrompt(prompt)} disabled={busy}>{t(prompt)}</button>
        ))}
      </div>
      <div className="chat-card card">
        <div className="chat-messages">
          {messages.map((m, i) => <div className={`chat-message ${m.role}`} key={i}>{t(m.text)}</div>)}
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
