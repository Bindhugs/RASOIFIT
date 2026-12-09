import { useEffect, useState } from "react";
import { api, clearSession, getToken, setSession } from "./services/api";
import fruitBowl from "./assets/food/fruit-bowl-hero.webp";
import "./App.css";

const navItems = [
  ["dashboard", "Dashboard", "dashboard"],
  ["planner", "Food planner", "calendar"],
  ["ingredients", "Ingredients", "leaf"],
  ["nutrition", "Nutrition", "chart"],
  ["history", "Meal history", "clock"],
  ["shopping", "Shopping list", "basket"],
  ["family", "Family", "users"],
  ["assistant", "Food assistant", "message"],
  ["profile", "My profile", "user"],
  ["settings", "Settings", "sliders"],
];

const DIETARY_TYPES = ["Vegetarian", "Eggetarian", "Non-vegetarian", "Vegan"];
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

function emptyFamilyMember() {
  return { id: null, name: "", age: "", dietaryType: "", customDietaryType: "", allergies: "", restrictions: "" };
}

function commaSeparatedValues(value) {
  return value.split(",").map(item => item.trim()).filter(Boolean);
}

function RequiredIndicator() {
  return <><span className="required-marker" aria-hidden="true"> *</span><span className="sr-only"> required</span></>;
}

function FormField({ id, label, required = false, error, children }) {
  return (
    <div className={`form-field${error ? " has-error" : ""}`}>
      <label className="form-field__label" htmlFor={id}>{label}{required && <RequiredIndicator />}</label>
      {children}
      {error && <span className="field-error" id={`${id}-error`} role="alert">{error}</span>}
    </div>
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
  if (!notice) return null;
  return <div className={`notice ${notice.type || "success"}`}>{notice.text}</div>;
}

function App() {
  const [route, setRoute] = useState(location.hash.slice(1) || "home");
  const [token, setToken] = useState(getToken());
  const [theme, setTheme] = useState(() => localStorage.getItem("rasoifit-theme") || "light");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    const onHash = () => setRoute(location.hash.slice(1) || "home");
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    function onUnauthorized() {
      clearSession();
      setToken(null);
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
    if (token) api("/app/settings").then(({ settings }) => setTheme(settings.theme)).catch(() => {});
  }, [token]);

  function go(name) {
    location.hash = name;
  }

  function logout() {
    clearSession();
    setToken(null);
    setMobileNavOpen(false);
    go("home");
  }

  if (!token) {
    if (["auth", "login", "register"].includes(route)) {
      const mode = route === "login" ? "login" : "register";
      return <AuthPage mode={mode} go={go} onAuth={(t, u) => { setSession(t, u); setToken(t); go(mode === "register" ? "onboarding" : "dashboard"); }} />;
    }
  } else if (route === "onboarding") {
    return <ProfilePage onDone={() => go("dashboard")} />;
  }

  if (!token) return <LandingPage go={go} theme={theme} setTheme={setTheme} />;

  return (
    <div className="app-shell">
      {mobileNavOpen && <button className="nav-backdrop" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
      <aside className={`sidebar ${mobileNavOpen ? "open" : ""}`}>
        <button className="brand" onClick={() => go("dashboard")}>RASOI<span>FIT</span></button>
        <nav>
          {navItems.map(([key, label, icon]) => <button key={key} className={route === key ? "active" : ""} onClick={() => { go(key); setMobileNavOpen(false); }}><Icon name={icon} className="nav-icon" /><span>{label}</span></button>)}
        </nav>
        <button className="logout" onClick={logout}>Log out</button>
      </aside>
      <main className="main-content">
        <header className="topbar">
          <button className="mobile-menu" onClick={() => setMobileNavOpen(!mobileNavOpen)} aria-label={mobileNavOpen ? "Close menu" : "Open menu"} aria-expanded={mobileNavOpen}>
            <span /><span /><span />
          </button>
          <div />
          <button className="theme-toggle" onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-label="Toggle theme">{theme === "light" ? "Dark mode" : "Light mode"}</button>
        </header>
        {route === "dashboard" && <DashboardPage go={go} />}
        {route === "planner" && <PlannerPage />}
        {route === "ingredients" && <IngredientsPage />}
        {route === "nutrition" && <NutritionPage />}
        {route === "history" && <HistoryPage />}
        {route === "shopping" && <ShoppingPage />}
        {route === "family" && <FamilyPage go={go} />}
        {route === "assistant" && <AssistantPage />}
        {route === "profile" && <ProfilePage />}
        {route === "settings" && <SettingsPage theme={theme} setTheme={setTheme} />}
        {!navItems.some(([key]) => key === route) && <DashboardPage go={go} />}
      </main>
    </div>
  );
}

function LandingPage({ go, theme, setTheme }) {
  return (
    <div className="landing">
      <nav className="landing-nav">
        <button className="brand" onClick={() => go("home")}>RASOI<span>FIT</span></button>
        <div>
          <button className="theme-toggle" onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-label="Toggle theme">{theme === "light" ? "Dark mode" : "Light mode"}</button>
          <button className="primary" onClick={() => go("auth")}>Get Started</button>
        </div>
      </nav>
      <section className="hero-section">
        <div>
          <p className="eyebrow">Personal nutrition, made practical</p>
          <h1>Eat smarter with meals made for <em>you.</em></h1>
          <p className="hero-copy">Plan allergy-aware meals, track nutrition and turn everyday ingredients into better choices.</p>
          <p className="hero-proof">Made for your kitchen, your goals, and real everyday routines.</p>
        </div>
        <div className="hero-visual">
          <img className="produce-stage__photo" src={fruitBowl} alt="Fresh bananas, grapes, peaches and pomegranate arranged in a ceramic bowl" />
        </div>
      </section>
      <section className="feature-grid">
        <article><strong>01</strong><h2>Your preferences</h2><p>Diet, allergies and health goals shape every suggestion.</p></article>
        <article><strong>02</strong><h2>Smart meal plans</h2><p>Filter and rank recipes using budget and available ingredients.</p></article>
        <article><strong>03</strong><h2>Simple nutrition</h2><p>Understand your portions with transparent local estimates.</p></article>
      </section>
    </div>
  );
}

function AuthPage({ mode, go, onAuth }) {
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
          <p className="eyebrow">A better rhythm for eating well</p>
          <h1>Good food starts with a plan that fits you.</h1>
          <p>Keep your meals, nutrition, and kitchen essentials working together in one thoughtful place.</p>
        </section>
        <form className="auth-card" onSubmit={submit}>
          <p className="eyebrow">{mode === "login" ? "Welcome back" : "Start your journey"}</p>
          <h2>{mode === "login" ? "Log in" : "Create account"}</h2>
          <div className="auth-tabs" role="tablist" aria-label="Choose authentication">
            <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "active" : ""} onClick={() => go("login")}>Log in</button>
            <button type="button" role="tab" aria-selected={mode === "register"} className={mode === "register" ? "active" : ""} onClick={() => go("register")}>Create account</button>
          </div>
          <Notice notice={notice} />
          <label>Email<input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
          <label>Password<input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "register" ? 8 : undefined} value={password} onChange={e => setPassword(e.target.value)} required /></label>
          <button className="primary large" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}</button>
        </form>
      </div>
    </div>
  );
}

function PageHeader({ eyebrow, title, action }) {
  return <div className="page-header"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1></div>{action}</div>;
}

function DashboardPage({ go }) {
  const [profile, setProfile] = useState(null);
  useEffect(() => { api("/profile").then(d => setProfile(d.profile)).catch(() => setProfile(null)); }, []);
  return (
    <div className="page">
      <PageHeader eyebrow="Today" title={`Good ${new Date().getHours() < 12 ? "morning" : "day"}${profile?.display_name ? `, ${profile.display_name}` : ""}`} />
      <div className="stats-grid">
        <article><span className="stat-icon"><Icon name="leaf" /></span><div><p>Dietary type</p><strong>{profile?.dietary_type || "Add preferences"}</strong></div></article>
        <article><span className="stat-icon"><Icon name="wallet" /></span><div><p>Monthly budget</p><strong>{profile?.monthly_budget ? `₹${profile.monthly_budget}` : "Not set"}</strong></div></article>
        <article><span className="stat-icon"><Icon name="target" /></span><div><p>Health goal</p><strong>{profile?.health_goal || "Add a goal"}</strong></div></article>
      </div>
      <h2>What would you like to do?</h2>
      <div className="action-grid">
        {[["Plan a meal", "planner", "calendar"], ["Check ingredients", "ingredients", "leaf"], ["Analyze nutrition", "nutrition", "chart"], ["Build shopping list", "shopping", "basket"]].map(([title,key,icon]) => <button key={key} onClick={() => go(key)}><span className="action-grid__icon"><Icon name={icon} /></span><strong>{title}</strong><Icon name="arrowRight" className="action-arrow" /></button>)}
      </div>
    </div>
  );
}

function ProfilePage({ onDone }) {
  const [form, setForm] = useState({
    displayName: "",
    age: "",
    dietaryType: "Vegetarian",
    livingArrangement: "Home",
    livingMode: "Single mode",
    monthlyBudget: "",
    healthGoal: "",
    customHealthGoal: "",
    allergies: "",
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
          dietaryType: profile.dietary_type || "Vegetarian",
          livingArrangement,
          livingMode: profile.living_mode === "Family mode" || profile.living_arrangement === "With family"
            ? "Family mode"
            : "Single mode",
          monthlyBudget: profile.monthly_budget ?? "",
          healthGoal: recognizedGoal ? storedGoal : storedGoal ? "Custom" : "",
          customHealthGoal: recognizedGoal ? "" : storedGoal,
          allergies: (profile.allergies || []).join(", "),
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
  }, []);

  function setField(key, value) {
    setForm(current => ({ ...current, [key]: value }));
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
    if (!form.dietaryType.trim() || form.dietaryType.trim().length > 100) nextErrors.dietaryType = "Choose a dietary type.";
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
          dietaryType: form.dietaryType,
          livingArrangement: form.livingArrangement,
          livingMode: form.livingMode,
          monthlyBudget: Number(form.monthlyBudget),
          healthGoal: form.healthGoal === "Custom" ? form.customHealthGoal.trim() : form.healthGoal,
          allergies: commaSeparatedValues(form.allergies),
          ...(form.livingMode === "Family mode" ? { familyMembers: familyPayload } : {}),
        }),
      });
      setNotice({ text: "Profile saved successfully." });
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
        {Object.keys(errors).length > 0 && <div className="notice error" role="alert">Please review the highlighted fields.</div>}
        <FormField id="displayName" label="Name" required error={errors.displayName}>
          <input id="displayName" value={form.displayName} onChange={event => setField("displayName", event.target.value)} required aria-invalid={Boolean(errors.displayName)} aria-describedby={errors.displayName ? "displayName-error" : undefined} autoComplete="name" />
        </FormField>
        <FormField id="age" label="Age" required error={errors.age}>
          <input id="age" type="number" min="1" max="120" step="1" value={form.age} onChange={event => setField("age", event.target.value)} required aria-invalid={Boolean(errors.age)} aria-describedby={errors.age ? "age-error" : undefined} />
        </FormField>
        <FormField id="dietaryType" label="Dietary type" required error={errors.dietaryType}>
          <select id="dietaryType" value={form.dietaryType} onChange={event => setField("dietaryType", event.target.value)} required aria-invalid={Boolean(errors.dietaryType)} aria-describedby={errors.dietaryType ? "dietaryType-error" : undefined}>
            {!DIETARY_TYPES.includes(form.dietaryType) && <option>{form.dietaryType}</option>}
            {DIETARY_TYPES.map(value => <option key={value}>{value}</option>)}
          </select>
        </FormField>
        <FormField id="livingArrangement" label="Living arrangement" required error={errors.livingArrangement}>
          <select id="livingArrangement" value={form.livingArrangement} onChange={event => setField("livingArrangement", event.target.value)} required aria-invalid={Boolean(errors.livingArrangement)} aria-describedby={errors.livingArrangement ? "livingArrangement-error" : undefined}>
            {LIVING_ARRANGEMENTS.map(value => <option key={value}>{value}</option>)}
          </select>
        </FormField>
        <fieldset className={`form-field living-mode-field${errors.livingMode ? " has-error" : ""}`}>
          <legend>Living mode<RequiredIndicator /></legend>
          <div className="choice-group" aria-describedby={errors.livingMode ? "livingMode-error" : undefined}>
            {["Single mode", "Family mode"].map(value => (
              <label className="choice-option" key={value}>
                <input type="radio" name="livingMode" value={value} checked={form.livingMode === value} onChange={() => setField("livingMode", value)} required />
                <span>{value}</span>
              </label>
            ))}
          </div>
          {errors.livingMode && <span className="field-error" id="livingMode-error" role="alert">{errors.livingMode}</span>}
        </fieldset>
        <FormField id="monthlyBudget" label="Monthly food budget (₹)" required error={errors.monthlyBudget}>
          <input id="monthlyBudget" type="number" min="0" step="any" value={form.monthlyBudget} onChange={event => setField("monthlyBudget", event.target.value)} required aria-invalid={Boolean(errors.monthlyBudget)} aria-describedby={errors.monthlyBudget ? "monthlyBudget-error" : undefined} />
        </FormField>
        <FormField id="healthGoal" label="Health goal" required error={errors.healthGoal}>
          <select id="healthGoal" value={form.healthGoal} onChange={event => setField("healthGoal", event.target.value)} required aria-invalid={Boolean(errors.healthGoal)} aria-describedby={errors.healthGoal ? "healthGoal-error" : undefined}>
            <option value="">Select a health goal</option>
            {HEALTH_GOALS.map(value => <option key={value}>{value}</option>)}
          </select>
        </FormField>
        {form.healthGoal === "Custom" && (
          <FormField id="customHealthGoal" label="Your custom health goal" required error={errors.customHealthGoal}>
            <input id="customHealthGoal" value={form.customHealthGoal} onChange={event => setField("customHealthGoal", event.target.value)} required aria-invalid={Boolean(errors.customHealthGoal)} aria-describedby={errors.customHealthGoal ? "customHealthGoal-error" : undefined} />
          </FormField>
        )}
        <FormField id="allergies" label="Allergies" >
          <input id="allergies" value={form.allergies} onChange={event => setField("allergies", event.target.value)} placeholder="Separate items with commas" />
        </FormField>
        {form.livingMode === "Family mode" && (
          <section className="family-details" aria-labelledby="family-details-title">
            <div className="family-details__heading">
              <div>
                <h2 id="family-details-title">Family details</h2>
                <p>Add each person separately so their food needs stay individual.</p>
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
                    <legend>Family member {index + 1}</legend>
                    <button type="button" className="text-button" onClick={() => removeFamilyMember(index)} disabled={familyMembers.length <= 1}>Remove</button>
                    <div className="family-member-fields">
                      <FormField id={`${prefix}-name`} label="Name" required error={errors[`${prefix}-name`]}>
                        <input id={`${prefix}-name`} value={member.name} onChange={event => setFamilyField(index, "name", event.target.value)} required aria-invalid={Boolean(errors[`${prefix}-name`])} aria-describedby={errors[`${prefix}-name`] ? `${prefix}-name-error` : undefined} />
                      </FormField>
                      <FormField id={`${prefix}-age`} label="Age" required error={errors[`${prefix}-age`]}>
                        <input id={`${prefix}-age`} type="number" min="1" max="120" step="1" value={member.age} onChange={event => setFamilyField(index, "age", event.target.value)} required aria-invalid={Boolean(errors[`${prefix}-age`])} aria-describedby={errors[`${prefix}-age`] ? `${prefix}-age-error` : undefined} />
                      </FormField>
                      <FormField id={`${prefix}-dietaryType`} label="Dietary preference" required error={errors[`${prefix}-dietaryType`]}>
                        <select id={`${prefix}-dietaryType`} value={member.dietaryType} onChange={event => setFamilyField(index, "dietaryType", event.target.value)} required aria-invalid={Boolean(errors[`${prefix}-dietaryType`])} aria-describedby={errors[`${prefix}-dietaryType`] ? `${prefix}-dietaryType-error` : undefined}>
                          <option value="">Choose a preference</option>
                          {FAMILY_DIETARY_PREFERENCES.map(value => <option key={value}>{value}</option>)}
                        </select>
                      </FormField>
                      {member.dietaryType === "Custom" && (
                        <FormField id={`${prefix}-customDietaryType`} label="Custom dietary preference" required error={errors[`${prefix}-customDietaryType`]}>
                          <input id={`${prefix}-customDietaryType`} value={member.customDietaryType} onChange={event => setFamilyField(index, "customDietaryType", event.target.value)} required aria-invalid={Boolean(errors[`${prefix}-customDietaryType`])} aria-describedby={errors[`${prefix}-customDietaryType`] ? `${prefix}-customDietaryType-error` : undefined} />
                        </FormField>
                      )}
                      <FormField id={`${prefix}-allergies`} label="Allergies">
                        <input id={`${prefix}-allergies`} value={member.allergies} onChange={event => setFamilyField(index, "allergies", event.target.value)} placeholder="Separate items with commas" />
                      </FormField>
                      <FormField id={`${prefix}-restrictions`} label="Food or health restrictions">
                        <input id={`${prefix}-restrictions`} value={member.restrictions} onChange={event => setFamilyField(index, "restrictions", event.target.value)} placeholder="Separate items with commas" />
                      </FormField>
                    </div>
                  </fieldset>
                );
              })}
            </div>
            <button type="button" className="secondary add-family-member" onClick={addFamilyMember} disabled={familyMembers.length >= MAX_FAMILY_MEMBERS}>Add family member</button>
            {familyMembers.length >= MAX_FAMILY_MEMBERS && <p className="field-help">You can add up to {MAX_FAMILY_MEMBERS} family members.</p>}
          </section>
        )}
        <button className="primary profile-submit" disabled={busy || loading}>{loading ? "Loading profile…" : busy ? "Saving…" : "Save profile"}</button>
      </form>
    </div>
  );
}

function IngredientsPage() {
  const [items, setItems] = useState([]);
  const [name,setName]=useState(""); const [quantity,setQuantity]=useState("");
  const [notice,setNotice]=useState(null);
  function load(){api("/app/ingredients").then(d=>setItems(d.ingredients)).catch(e=>setNotice({type:"error",text:e.message}));}
  useEffect(load,[]);
  async function add(e){e.preventDefault();try{await api("/app/ingredients",{method:"POST",body:JSON.stringify({name,quantity})});setName("");setQuantity("");load();setNotice({text:"Ingredient added."});}catch(e){setNotice({type:"error",text:e.message});}}
  async function remove(id){await api(`/app/ingredients/${id}`,{method:"DELETE"});load();}
  return <div className="page"><PageHeader eyebrow="Kitchen" title="Ingredient manager"/><form className="inline-form card" onSubmit={add}><Notice notice={notice}/><input value={name} onChange={e=>setName(e.target.value)} placeholder="Ingredient name" required/><input value={quantity} onChange={e=>setQuantity(e.target.value)} placeholder="Quantity, e.g. 500 g"/><button className="primary">Add</button></form><div className="list-card card">{items.length ? items.map(item=><div className="list-row" key={item.id}><Icon name="leaf" className="row-icon" /><div><strong>{item.name}</strong><small>{item.quantity || "Quantity not set"}</small></div><button className="icon-button" aria-label={`Remove ${item.name}`} onClick={()=>remove(item.id)}><Icon name="trash" /></button></div>) : <div className="empty-state"><Icon name="box" /><span>No ingredients yet. Add what is in your kitchen.</span></div>}</div></div>;
}

function PlannerPage() {
  const [mealType,setMealType]=useState("breakfast"); const [budget,setBudget]=useState(100); const [ingredients,setIngredients]=useState("");
  const [meals,setMeals]=useState([]); const [busy,setBusy]=useState(false); const [notice,setNotice]=useState(null);
  async function recommend(e){e.preventDefault();setBusy(true);setNotice(null);try{const d=await api("/app/recommendations",{method:"POST",body:JSON.stringify({mealType,budget:Number(budget),availableIngredients:ingredients.split(",").map(v=>v.trim()).filter(Boolean)})});setMeals(d.meals);if(!d.meals.length)setNotice({text:"No meals match these allergy, diet and budget settings."});}catch(e){setNotice({type:"error",text:e.message});}finally{setBusy(false);}}
  async function save(meal){try{await api("/app/meal-plans",{method:"POST",body:JSON.stringify({name:meal.name,mealType,budget:Number(budget),ingredients:meal.ingredients,nutrition:meal.nutrition,estimatedCost:meal.estimatedCost,prepTime:meal.prepTime})});setNotice({text:`${meal.name} saved to meal plans.`});}catch(e){setNotice({type:"error",text:e.message});}}
  return <div className="page"><PageHeader eyebrow="Smart recommendations" title="Food planner"/><form className="card planner-form" onSubmit={recommend}><Notice notice={notice}/><label>Meal<select value={mealType} onChange={e=>setMealType(e.target.value)}>{["breakfast","lunch","dinner","snacks"].map(v=><option key={v} value={v}>{v}</option>)}</select></label><label>Budget (₹)<input type="number" min="1" value={budget} onChange={e=>setBudget(e.target.value)}/></label><label>Available ingredients<input value={ingredients} onChange={e=>setIngredients(e.target.value)} placeholder="oats, tomato, spinach"/></label><button className="primary" disabled={busy}>{busy?"Finding meals…":"Find meals"}</button></form><div className="meal-grid">{meals.map(meal=><article className="meal-card card" key={meal.name}><div className="meal-art"><Icon name="meal" /><span>Suggested meal</span></div><p className="eyebrow">{meal.mealType?.join(" · ")}</p><h2>{meal.name}</h2><p>{meal.ingredients.join(", ")}</p><div className="meal-meta"><span>{meal.prepTime} min</span><span>₹{meal.estimatedCost}</span><span>{meal.nutrition.calories} kcal</span></div>{meal.substitutions.length>0&&<small>Missing: {meal.substitutions.join(", ")}</small>}<button className="secondary" onClick={()=>save(meal)}>Save meal</button></article>)}</div></div>;
}

function NutritionPage() {
  const [food,setFood]=useState("oats"); const [portion,setPortion]=useState(100); const [result,setResult]=useState(null); const [notice,setNotice]=useState(null);
  async function analyze(e){e.preventDefault();setNotice(null);try{const d=await api("/app/nutrition/analyze",{method:"POST",body:JSON.stringify({foodName:food,portionGrams:Number(portion)})});setResult(d);}catch(e){setResult(null);setNotice({type:"error",text:e.message});}}
  async function addHistory(){if(!result)return;await api("/app/meal-history",{method:"POST",body:JSON.stringify({mealName:food,portion:`${portion} g`,...result.nutrition})});setNotice({text:"Added to meal history."});}
  return <div className="page"><PageHeader eyebrow="Approximate estimates" title="Nutrition analysis"/><form className="card inline-form" onSubmit={analyze}><Notice notice={notice}/><label>Food<select value={food} onChange={e=>setFood(e.target.value)}>{["oats","milk","egg","chicken","rice","dal","paneer","tomato","spinach","banana"].map(v=><option key={v}>{v}</option>)}</select></label><label>Portion (grams)<input type="number" min="1" value={portion} onChange={e=>setPortion(e.target.value)}/></label><button className="primary">Analyze</button></form>{result&&<div className="card nutrition-card"><h2>{food} · {portion} g</h2><p className="dataset-note">{result.source}</p><div className="nutrition-grid">{Object.entries(result.nutrition).map(([key,value])=><div key={key}><strong>{value}</strong><span>{key}</span></div>)}</div><button className="secondary" onClick={addHistory}>Add to history</button></div>}</div>;
}

function HistoryPage() {
  const [history,setHistory]=useState([]);useEffect(()=>{api("/app/meal-history").then(d=>setHistory(d.history)).catch(()=>{});},[]);
  return <div className="page"><PageHeader eyebrow="Your records" title="Meal history"/><div className="list-card card">{history.length?history.map(row=><div className="history-row" key={row.id}><Icon name="clock" className="row-icon" /><div><strong>{row.meal_name}</strong><small>{row.portion || "No portion"} · {new Date(row.eaten_at).toLocaleDateString()}</small></div><div className="history-numbers"><span>{row.calories} kcal</span><span>{row.protein} g protein</span></div></div>):<div className="empty-state"><Icon name="clock" /><span>No meals recorded yet.</span></div>}</div></div>;
}

function ShoppingPage() {
  const [items,setItems]=useState([]);const [name,setName]=useState("");const [bulk,setBulk]=useState("");
  function load(){api("/app/shopping").then(d=>setItems(d.items)).catch(()=>{});}useEffect(load,[]);
  async function add(e){e.preventDefault();await api("/app/shopping",{method:"POST",body:JSON.stringify({name,quantity:""})});setName("");load();}
  async function bulkAdd(e){e.preventDefault();await api("/app/shopping",{method:"POST",body:JSON.stringify({items:bulk.split(",").map(v=>v.trim()).filter(Boolean)})});setBulk("");load();}
  async function toggle(item){await api(`/app/shopping/${item.id}`,{method:"PATCH",body:JSON.stringify({isChecked:!item.is_checked})});load();}
  async function remove(item){await api(`/app/shopping/${item.id}`,{method:"DELETE"});load();}
  return <div className="page"><PageHeader eyebrow="Groceries" title="Shopping list"/><div className="shopping-tools"><form className="card inline-form" onSubmit={add}><input value={name} onChange={e=>setName(e.target.value)} placeholder="Item name" required/><button className="primary">Add</button></form><form className="card inline-form" onSubmit={bulkAdd}><input value={bulk} onChange={e=>setBulk(e.target.value)} placeholder="rice, dal, spinach"/><button className="secondary">Generate from list</button></form></div><div className="list-card card">{items.length?items.map(item=><div className={`shopping-row ${item.is_checked?"checked":""}`} key={item.id}><button className="check" aria-label={item.is_checked ? `Mark ${item.name} as not checked` : `Mark ${item.name} as checked`} onClick={()=>toggle(item)}>{item.is_checked&&<Icon name="check" size={18} />}</button><strong>{item.name}</strong><button className="icon-button" aria-label={`Remove ${item.name}`} onClick={()=>remove(item)}><Icon name="trash" /></button></div>):<div className="empty-state"><Icon name="basket" /><span>Your shopping list is empty.</span></div>}</div></div>;
}

function FamilyPage({ go }) {
  const [members, setMembers] = useState([]);
  const [name, setName] = useState("");
  const [age, setAge] = useState("");
  const [diet, setDiet] = useState("Vegetarian");
  const [allergies, setAllergies] = useState("");
  const [restrictions, setRestrictions] = useState("");
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  function load() {
    api("/app/family").then(data => setMembers(data.members)).catch(error => {
      setNotice({ type: "error", text: error.message });
    });
  }
  useEffect(load, []);

  async function add(event) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await api("/app/family", {
        method: "POST",
        body: JSON.stringify({
          name,
          age: Number(age),
          dietaryType: diet,
          allergies: commaSeparatedValues(allergies),
          restrictions: commaSeparatedValues(restrictions),
        }),
      });
      setName("");
      setAge("");
      setAllergies("");
      setRestrictions("");
      load();
      setNotice({ text: "Family member added." });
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
      load();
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
        action={<button className="secondary" onClick={() => go("profile")}>Edit family details</button>}
      />
      <form className="card inline-form family-add-form" onSubmit={add}>
        {notice && <Notice notice={notice} />}
        <input value={name} onChange={event => setName(event.target.value)} placeholder="Member name" required />
        <input type="number" min="1" max="120" step="1" value={age} onChange={event => setAge(event.target.value)} placeholder="Age" aria-label="Age" required />
        <select value={diet} onChange={event => setDiet(event.target.value)} aria-label="Dietary preference">
          {FAMILY_DIETARY_PREFERENCES.filter(value => value !== "Custom").map(value => <option key={value}>{value}</option>)}
        </select>
        <input value={allergies} onChange={event => setAllergies(event.target.value)} placeholder="Allergies" />
        <input value={restrictions} onChange={event => setRestrictions(event.target.value)} placeholder="Food or health restrictions" />
        <button className="primary" disabled={busy}>{busy ? "Adding…" : "Add member"}</button>
      </form>
      <div className="family-grid">
        {members.map(member => (
          <article className="card member-card" key={member.id}>
            <div className="member-heading"><Icon name="user" /><h2>{member.name}</h2></div>
            <p>{member.age ? `${member.age} years old` : "Age not set"} · {member.dietary_type || "Diet not set"}</p>
            <div className="member-profile-details">
              <small><strong>Allergies:</strong> {member.allergies.join(", ") || "None listed"}</small>
              <small><strong>Restrictions:</strong> {member.restrictions.join(", ") || "None listed"}</small>
            </div>
            <button className="icon-button" aria-label={`Remove ${member.name}`} onClick={() => remove(member.id)}><Icon name="trash" /></button>
          </article>
        ))}
        {!members.length && <div className="empty-state card"><Icon name="users" /><span>No family members have been added.</span></div>}
      </div>
    </div>
  );
}

function AssistantPage() {
  const [messages,setMessages]=useState([{role:"assistant",text:"Hello! I’m RASOIFIT’s local food assistant. Ask me about meals, ingredients or nutrition."}]);const [message,setMessage]=useState("");const [busy,setBusy]=useState(false);
  async function send(e){e.preventDefault();const text=message.trim();if(!text)return;setMessage("");setMessages(m=>[...m,{role:"user",text}]);setBusy(true);try{const d=await api("/app/assistant",{method:"POST",body:JSON.stringify({message:text})});setMessages(m=>[...m,{role:"assistant",text:d.reply}]);}catch(e){setMessages(m=>[...m,{role:"assistant",text:e.message}]);}finally{setBusy(false);}}
  return <div className="page"><PageHeader eyebrow="Rule-based assistant" title="Food assistant"/><div className="chat-card card"><div className="chat-messages">{messages.map((m,i)=><div className={`chat-message ${m.role}`} key={i}>{m.text}</div>)}</div><form onSubmit={send}><input value={message} onChange={e=>setMessage(e.target.value)} placeholder="Ask about recipes or nutrition…" required/><button className="primary" disabled={busy}>Send</button></form></div></div>;
}

function SettingsPage({ theme,setTheme }) {
  const [language,setLanguage]=useState("en");const [notifications,setNotifications]=useState(true);const [notice,setNotice]=useState(null);
  useEffect(()=>{api("/app/settings").then(d=>{setLanguage(d.settings.language);setNotifications(Boolean(d.settings.notifications));setTheme(d.settings.theme);}).catch(()=>{});},[setTheme]);
  async function save(e){e.preventDefault();try{await api("/app/settings",{method:"PUT",body:JSON.stringify({theme,language,notifications})});setNotice({text:"Settings saved."});}catch(e){setNotice({type:"error",text:e.message});}}
  return <div className="page"><PageHeader eyebrow="Preferences" title="Settings"/><form className="card form-grid" onSubmit={save}><Notice notice={notice}/><label>Theme<select value={theme} onChange={e=>setTheme(e.target.value)}><option value="light">Light</option><option value="dark">Dark</option></select></label><label>Language<select value={language} onChange={e=>setLanguage(e.target.value)}><option value="en">English</option><option value="kn">Kannada</option></select></label><label className="toggle-row"><span>Meal notifications</span><input type="checkbox" checked={notifications} onChange={e=>setNotifications(e.target.checked)}/></label><button className="primary">Save settings</button></form></div>;
}

export default App;
