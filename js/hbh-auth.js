/**
 * Tiny vanilla ESM client for Hot Bag Hustle login + leaderboard.
 *
 * The game (a static site) can import this module and call:
 *   import { createHbhClient } from "./hbh-auth.js";
 *   const hbh = createHbhClient();
 *   const { user } = await hbh.getSession();
 *   if (!user) hbh.mountLoginScreen(document.getElementById("auth-root"), { onGuest() {}, onSignedIn() {} });
 *   await hbh.submitStats({ total_wealth: 1200, ... });
 *   const board = await hbh.getLeaderboard({ sort: "total_wealth" });
 *
 * Guest mode is local-only: no account is created, and submitStats() will
 * return { ok: false, status: 401 } until the player signs in.
 *
 * Same-origin cookies (Better Auth). Do not point this at a different origin
 * without CORS + SameSite work.
 */
const GUEST_KEY = "hbh.playAsGuest";

/**
 * @typedef {object} PlayerStats
 * @property {number} [total_wealth]
 * @property {number} [total_cash_earned]
 * @property {number} [miles_driven]
 * @property {number} [drivers_count]
 * @property {number} [cars_count]
 * @property {number} [current_rate]
 * @property {number} [missions_completed]
 */


/**
 * Body for POST /api/scores. Only sends cheated: true (never false), so a
 * honest client cannot accidentally try to clear the sticky server flag.
 * @param {PlayerStats} stats
 * @param {{ display_name?: string, play_time_seconds?: number, cheated?: boolean }} [extra]
 */
export function buildScoreBody(stats, extra = {}) {
  const body = {
    stats,
    play_time_seconds: extra.play_time_seconds,
    display_name: extra.display_name,
  };
  if (extra.cheated === true) body.cheated = true;
  return body;
}

/**
 * @param {{ baseUrl?: string }} [opts]
 */
export function createHbhClient(opts = {}) {
  const base = (opts.baseUrl ?? "").replace(/\/$/, "");

  async function request(path, init = {}) {
    const res = await fetch(`${base}${path}`, {
      credentials: "include",
      ...init,
      headers: {
        accept: "application/json",
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...(init.headers ?? {}),
      },
    });
    const text = await res.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = { error: text };
      }
    }
    return { ok: res.ok, status: res.status, data };
  }

  return {
    /** @returns {Promise<{ user: { id: string, name: string, email: string, image?: string } | null, entry: object | null, options: object }>} */
    async getSession() {
      const { data } = await request("/api/session");
      return data ?? { user: null, entry: null, options: {} };
    },

    async getAuthOptions() {
      const { data } = await request("/api/auth-options");
      return data ?? { emailPassword: true, google: false, captcha: { enabled: false, siteKey: null }, passwordReset: false };
    },

    /**
     * @param {{ name: string, email: string, password: string, captchaToken?: string }} input
     */
    async signUpEmail(input) {
      const headers = {};
      if (input.captchaToken) headers["x-hbh-cap"] = input.captchaToken;
      return request("/api/auth/sign-up/email", {
        method: "POST",
        headers,
        body: JSON.stringify({ name: input.name, email: input.email, password: input.password }),
      });
    },

    /**
     * @param {{ email: string, password: string }} input
     */
    async signInEmail(input) {
      return request("/api/auth/sign-in/email", {
        method: "POST",
        body: JSON.stringify({ email: input.email, password: input.password }),
      });
    },

    /**
     * Starts a full-page Google redirect. No-op if Google is not configured.
     * @param {{ callbackURL?: string }} [opts]
     */
    async signInGoogle(opts = {}) {
      const options = await this.getAuthOptions();
      if (!options.google) return { ok: false, status: 400, data: { error: "Google sign-in is not configured" } };
      const callbackURL = opts.callbackURL ?? (typeof window !== "undefined" ? window.location.pathname : "/");
      const result = await request("/api/auth/sign-in/social", {
        method: "POST",
        body: JSON.stringify({ provider: "google", callbackURL }),
      });
      const url = result.data?.url;
      if (url && typeof window !== "undefined") {
        window.location.href = url;
      }
      return result;
    },

    async signOut() {
      const result = await request("/api/auth/sign-out", { method: "POST" });
      try {
        localStorage.removeItem(GUEST_KEY);
      } catch {
        /* ignore */
      }
      return result;
    },

    /**
     * POST /api/scores. play_time_seconds (total in-game seconds for this run) is
     * required by the server; errors come back as { ok:false, code, message }.
     * @param {PlayerStats} stats
     * @param {{ display_name?: string, play_time_seconds?: number, cheated?: boolean }} [extra]
     */
    async submitStats(stats, extra = {}) {
      return request("/api/scores", {
        method: "POST",
        body: JSON.stringify(buildScoreBody(stats, extra)),
      });
    },

    /** Start a new run: the only way lifetime stats may go down (once per hour). */
    async resetRun() {
      return request("/api/scores", { method: "POST", body: JSON.stringify({ reset: true }) });
    },

    /**
     * @param {{ sort?: string, limit?: number }} [query]
     */
    async getLeaderboard(query = {}) {
      const params = new URLSearchParams();
      if (query.sort) params.set("sort", query.sort);
      if (query.limit) params.set("limit", String(query.limit));
      const qs = params.toString();
      const { data, ok, status } = await request(`/api/leaderboard${qs ? `?${qs}` : ""}`);
      return { ok, status, data };
    },

    async requestPasswordReset(email) {
      return request("/api/auth/forget-password", {
        method: "POST",
        body: JSON.stringify({ email, redirectTo: "/reset-password" }),
      });
    },

    async resetPassword(token, newPassword) {
      return request("/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, newPassword }),
      });
    },

    playAsGuest() {
      try {
        localStorage.setItem(GUEST_KEY, "1");
      } catch {
        /* ignore */
      }
    },

    isGuest() {
      try {
        return localStorage.getItem(GUEST_KEY) === "1";
      } catch {
        return false;
      }
    },

    /**
     * Mount a self-contained login panel (shadow DOM, scoped styles) into `el`.
     * @param {HTMLElement} el
     * @param {{ onSignedIn?: (session: object) => void, onGuest?: () => void, title?: string }} [hooks]
     */
    mountLoginScreen(el, hooks = {}) {
      if (!el) throw new Error("mountLoginScreen requires a container element");
      const shadow = el.shadowRoot ?? el.attachShadow({ mode: "open" });
      shadow.innerHTML = LOGIN_MARKUP;
      const $ = (sel) => shadow.querySelector(sel);
      const status = $("[data-status]");
      const setStatus = (msg, kind = "") => {
        status.textContent = msg ?? "";
        status.dataset.kind = kind;
      };

      const refreshOptions = this.getAuthOptions().then((options) => {
        const googleBtn = $("[data-google]");
        if (!options.google) googleBtn.hidden = true;
        if (!options.passwordReset) $("[data-forgot]").hidden = true;
        return options;
      });

      $("[data-form]").addEventListener("submit", async (event) => {
        event.preventDefault();
        const mode = $("[data-form]").dataset.mode ?? "signin";
        const name = $("[data-name]").value.trim();
        const email = $("[data-email]").value.trim();
        const password = $("[data-password]").value;
        setStatus(mode === "signup" ? "Creating account…" : "Signing in…");
        const result = mode === "signup"
          ? await this.signUpEmail({ name: name || email.split("@")[0], email, password })
          : await this.signInEmail({ email, password });
        if (!result.ok) {
          setStatus(result.data?.message ?? result.data?.error ?? "That didn't work. Try again.", "error");
          return;
        }
        try {
          localStorage.removeItem(GUEST_KEY);
        } catch {
          /* ignore */
        }
        const session = await this.getSession();
        setStatus("You're in.", "ok");
        hooks.onSignedIn?.(session);
      });

      $("[data-toggle]").addEventListener("click", () => {
        const form = $("[data-form]");
        const next = form.dataset.mode === "signup" ? "signin" : "signup";
        form.dataset.mode = next;
        $("[data-name-wrap]").hidden = next !== "signup";
        $("[data-submit]").textContent = next === "signup" ? "Create account" : "Sign in";
        $("[data-toggle]").textContent = next === "signup" ? "Already have an account? Sign in" : "Need an account? Sign up";
        $("[data-title]").textContent = next === "signup" ? "Join the hustle" : (hooks.title ?? "Clock in");
        setStatus("");
      });

      $("[data-google]").addEventListener("click", async () => {
        await refreshOptions;
        await this.signInGoogle();
      });

      $("[data-guest]").addEventListener("click", () => {
        this.playAsGuest();
        hooks.onGuest?.();
      });

      $("[data-forgot]").addEventListener("click", async () => {
        const email = $("[data-email]").value.trim();
        if (!email) {
          setStatus("Enter your email first, then hit forgot password.", "error");
          return;
        }
        const result = await this.requestPasswordReset(email);
        setStatus(result.data?.message ?? "If an account uses that email, a reset link is on its way.", "ok");
      });
    },
  };
}

const LOGIN_MARKUP = /* html */ `
  <style>
    :host { all: initial; font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; color: #f6ecd0; }
    .card {
      box-sizing: border-box;
      width: min(22rem, 100%);
      padding: 1.15rem 1.15rem 1rem;
      background:
        radial-gradient(120% 80% at 0% 0%, rgba(255, 196, 72, .16), transparent 55%),
        linear-gradient(180deg, #2a2218 0%, #16110c 100%);
      border: 2px solid #c9a227;
      box-shadow: 6px 6px 0 #000, inset 0 0 0 1px #000;
      border-radius: 2px;
    }
    h1 { margin: 0 0 .2rem; font-size: 1.2rem; letter-spacing: .04em; text-transform: uppercase; }
    p.lede { margin: 0 0 .9rem; color: #cbb993; font-size: .8rem; }
    label { display: block; font-size: .7rem; letter-spacing: .08em; text-transform: uppercase; margin: .45rem 0 .2rem; color: #e3d3a4; }
    input {
      width: 100%; box-sizing: border-box; padding: .5rem .55rem;
      background: #0e0b08; color: #f6ecd0; border: 1px solid #6b5428; border-radius: 1px;
      font: inherit;
    }
    input:focus { outline: 2px solid #ffcc33; outline-offset: 1px; }
    .row { display: flex; flex-direction: column; gap: .45rem; margin-top: .85rem; }
    button {
      font: inherit; cursor: pointer; padding: .55rem .7rem; border-radius: 1px;
      border: 1px solid #000; letter-spacing: .03em;
    }
    [data-submit] { background: #ffcc33; color: #16110c; font-weight: 700; }
    [data-google] { background: #f4f0e6; color: #16110c; }
    [data-guest], [data-toggle], [data-forgot] {
      background: transparent; color: #e3d3a4; border: 1px dashed #6b5428;
    }
    [data-status] { min-height: 1.2rem; margin: .55rem 0 0; font-size: .78rem; color: #cbb993; }
    [data-status][data-kind="error"] { color: #ff8a7a; }
    [data-status][data-kind="ok"] { color: #b6e37a; }
  </style>
  <form class="card" data-form data-mode="signin" autocomplete="on">
    <h1 data-title>Clock in</h1>
    <p class="lede">Sign in to post your hustle on the global board. Or keep it local as a guest.</p>
    <div data-name-wrap hidden>
      <label>Display name <input data-name name="name" maxlength="32" placeholder="e.g. Bagel Boss" /></label>
    </div>
    <label>Email <input data-email name="email" type="email" required autocomplete="username" /></label>
    <label>Password <input data-password name="password" type="password" required minlength="8" autocomplete="current-password" /></label>
    <div class="row">
      <button type="submit" data-submit>Sign in</button>
      <button type="button" data-google>Continue with Google</button>
      <button type="button" data-toggle>Need an account? Sign up</button>
      <button type="button" data-forgot>Forgot password?</button>
      <button type="button" data-guest>Play as guest</button>
    </div>
    <p data-status></p>
  </form>
`;

export const STAT_COLUMNS = [
  "total_wealth",
  "total_cash_earned",
  "miles_driven",
  "drivers_count",
  "cars_count",
  "current_rate",
  "missions_completed",
];
