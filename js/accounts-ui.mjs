/**
 * Drop-in accounts UI for Hot Bag Hustle.
 *
 *   import { mountAccounts } from './accounts-ui.mjs';
 *   const accounts = mountAccounts({
 *     getLeaderboardStats: () => globalThis.HBH.getLeaderboardStats(),
 *     getPlayTimeSeconds: () => S.st.play || 0,
 *   });
 *
 * Does not touch localStorage['hbh2']. Guest play is the default (no forced login).
 */
import { createHbhClient } from "./hbh-auth.js";
import { ACCOUNTS_CONFIG, shouldShowGoogleButton } from "./accounts-config.mjs";
import { validateDisplayName } from "./display-name.mjs";
import { FORGOT_PASSWORD_COPY, mapAuthError, formatAuthNetworkError } from "./accounts-errors.mjs";
import { createAccountsStore, chipLabel, chipAriaLabel } from "./accounts-state.mjs";
import { createScoreScheduler, normalizeStats, saveReportsCheated, CHEATED_EXCLUSION_NOTE } from "./accounts-submit.mjs";
import { SORT_TABS, boardHeadline, formatStat, visibleRows, boardSubline, boardMeNote } from "./accounts-board.mjs";
import { withPreservedLocalSave, preserveLocalSave } from "./save-safety.mjs";
import { SIGNIN_NUDGE, shouldNudgeGuest } from "./phone-nudge.mjs";
import { ACCOUNTS_CSS } from "./accounts-css.mjs";

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function el(tag, attrs = {}, kids = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k === "html") node.innerHTML = v;
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
    else if (k === "dataset") Object.assign(node.dataset, v);
    else node.setAttribute(k, v === true ? "" : String(v));
  }
  for (const kid of kids) if (kid) node.appendChild(kid);
  return node;
}

function injectCss(doc) {
  if (doc.getElementById("hbh-accounts-css")) return;
  const style = doc.createElement("style");
  style.id = "hbh-accounts-css";
  style.textContent = ACCOUNTS_CSS;
  doc.head.appendChild(style);
}

function focusables(root) {
  return [...root.querySelectorAll(FOCUSABLE)].filter((n) => {
    if (n.disabled || n.getAttribute("aria-hidden") === "true") return false;
    if (n.closest("[hidden]")) return false;
    return true;
  });
}

function trapFocus(root, event) {
  if (event.key !== "Tab") return;
  const nodes = focusables(root);
  if (!nodes.length) return;
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function escapeAttr(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/"/g, "&quot;");
}

/**
 * @param {object} [opts]
 * @param {ReturnType<typeof createHbhClient>} [opts.client]
 * @param {() => object} [opts.getLeaderboardStats]
 * @param {() => number} [opts.getPlayTimeSeconds]
 * @param {() => string} [opts.getDisplayName]
 * @param {() => object | null | undefined} [opts.getSave]  — used to read S.cheated
 * @param {() => boolean} [opts.isCheated]
 * @param {() => boolean} [opts.leaderboardEligible]
 * @param {HTMLElement} [opts.chipHost]  — usually the header `.hr` (chip is inserted before #phoneBtn)
 * @param {HTMLElement} [opts.mount]     — container for the modal; defaults to document.body
 * @param {object} [opts.config]
 * @param {(nudge: object) => void} [opts.onOfferNudge]
 * @param {() => boolean} [opts.tutorialFinished]
 * @param {(msg: string) => void} [opts.onToast]
 * @param {(session: object) => void} [opts.onSignedIn]
 * @param {() => void} [opts.onSignedOut]
 * @param {() => void} [opts.onGuest]
 * @param {boolean} [opts.autoStart=true]
 */
export function mountAccounts(opts = {}) {
  const doc = opts.document || (typeof document !== "undefined" ? document : null);
  if (!doc) throw new Error("mountAccounts needs a document");
  const config = { ...ACCOUNTS_CONFIG, ...(opts.config || {}) };
  const client = opts.client || createHbhClient({ baseUrl: config.apiBaseUrl || undefined });
  const store = createAccountsStore({}, config);
  injectCss(doc);

  const mount = opts.mount || doc.body;
  const modal = buildModal(doc);
  mount.appendChild(modal);

  let chip = opts.chip || doc.getElementById("accountChip");
  if (!chip) {
    chip = buildChip(doc);
    const host = opts.chipHost || doc.querySelector("header.dash .hr") || doc.body;
    const phoneBtn = host.querySelector?.("#phoneBtn");
    if (phoneBtn) host.insertBefore(chip, phoneBtn);
    else host.appendChild(chip);
  }

  let lastFocus = null;

  const getPayload = () => {
    const statsRaw = opts.getLeaderboardStats?.() || {};
    const user = store.get().user;
    const save = opts.getSave?.();
    const cheated = saveReportsCheated(save, {
      cheated: opts.isCheated?.() === true,
      leaderboardEligible: opts.leaderboardEligible?.(),
    });
    return {
      stats: normalizeStats(statsRaw),
      play_time_seconds: Number(opts.getPlayTimeSeconds?.() ?? 0) || 0,
      display_name: opts.getDisplayName?.() || user?.name || undefined,
      save,
      ...(cheated ? { cheated: true } : {}),
    };
  };

  const scheduler = createScoreScheduler({
    config,
    isSignedIn: () => store.get().status === "signed_in" && Boolean(store.get().user),
    getPayload,
    submitStats: (stats, extra) => client.submitStats(stats, extra),
    isVisible: () => (opts.isVisible ? opts.isVisible() : doc.visibilityState !== "hidden"),
    onResult: (info) => {
      if (!info.ok && info.mapped && !info.mapped.quiet && info.mapped.toast) {
        opts.onToast?.(info.mapped.message);
      }
    },
  });

  function openFromChip() {
    const s = store.get();
    if (s.status === "signed_in") store.dispatch({ type: "OPEN_ACCOUNT" });
    else store.dispatch({ type: "OPEN_LOGIN", tab: "signin" });
  }

  function closeModal() {
    store.dispatch({ type: "CLOSE_MODAL" });
  }

  function render() {
    const s = store.get();
    const name = chipLabel(s);
    chip.dataset.signedIn = s.status === "signed_in" ? "1" : "0";
    chip.setAttribute("aria-label", chipAriaLabel(s));
    chip.setAttribute("aria-expanded", s.modal !== "closed" ? "true" : "false");
    const face = chip.querySelector(".account-chip-face");
    const label = chip.querySelector(".account-chip-name");
    if (face) face.textContent = s.status === "signed_in" ? "🧢" : "👤";
    if (label) label.textContent = name;

    const open = s.modal !== "closed";
    const wasOpen = !modal.hidden;
    const prevTab = modal.dataset.tab || "";
    modal.hidden = !open;
    modal.setAttribute("aria-hidden", open ? "false" : "true");
    if (open) {
      const activeId = doc.activeElement && modal.contains(doc.activeElement) ? doc.activeElement.id : "";
      paintModal(modal, s, config);
      modal.dataset.tab = s.tab + ":" + s.modal;
      const justOpened = !wasOpen || prevTab !== modal.dataset.tab;
      if (justOpened) {
        const preferred = modal.querySelector("[data-body] input, [data-body] button[role='tab']") || focusables(modal)[0];
        preferred?.focus();
      } else if (activeId) {
        modal.querySelector("#" + CSS.escape(activeId))?.focus();
      }
    }
  }

  store.subscribe(() => render());

  chip.addEventListener("click", () => {
    lastFocus = chip;
    openFromChip();
  });

  modal.addEventListener("click", (event) => {
    if (event.target === modal) closeModal();
  });

  modal.addEventListener("keydown", (event) => {
    if (modal.hidden) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeModal();
      (lastFocus || chip).focus();
      return;
    }
    trapFocus(modal, event);
  });

  modal.addEventListener("click", (event) => {
    const t = event.target.closest("[data-acc]");
    if (!t) return;
    const act = t.getAttribute("data-acc");
    if (act === "close") closeModal();
    else if (act === "tab-signin") store.dispatch({ type: "SET_TAB", tab: "signin" });
    else if (act === "tab-signup") store.dispatch({ type: "SET_TAB", tab: "signup" });
    else if (act === "toggle-pass") store.dispatch({ type: "TOGGLE_PASSWORD" });
    else if (act === "forgot") store.dispatch({ type: "SUBMIT_NOTICE", message: FORGOT_PASSWORD_COPY });
    else if (act === "guest") playAsGuest();
    else if (act === "signout") signOut();
    else if (act === "board") openBoard();
    else if (act === "back-account") store.dispatch({ type: "OPEN_ACCOUNT" });
    else if (act === "open-login") store.dispatch({ type: "OPEN_LOGIN", tab: "signin" });
    else if (act === "sort") {
      const sort = t.getAttribute("data-sort");
      if (sort) loadBoard(sort);
    } else if (act === "google") signInGoogle();
  });

  modal.addEventListener("input", (event) => {
    const t = event.target;
    if (!(t instanceof HTMLInputElement)) return;
    const map = { email: "email", password: "password", displayName: "displayName" };
    const field = map[t.name];
    if (field) store.dispatch({ type: "SET_FIELD", field, value: t.value });
  });

  modal.addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const data = new FormData(form);
    const email = String(data.get("email") || "").trim();
    const password = String(data.get("password") || "");
    const displayName = String(data.get("displayName") || "");
    const s = store.get();
    if (s.tab === "signup") signUp({ email, password, displayName });
    else signIn({ email, password });
  });

  async function playAsGuest() {
    preserveLocalSave();
    client.playAsGuest();
    store.dispatch({ type: "PLAY_AS_GUEST" });
    opts.onGuest?.();
    (lastFocus || chip).focus();
  }

  async function afterAuth(session) {
    const safety = await withPreservedLocalSave(async () => session);
    if (!safety.ok) {
      console.warn("[hbh-accounts]", safety.message);
    }
    store.dispatch({ type: "SIGNED_IN", session });
    scheduler.onSignedIn();
    scheduler.start();
    // First submit uploads the current local (guest) stats. Never replaces the save.
    await scheduler.submitNow("first-auth");
    opts.onSignedIn?.(session);
  }

  async function signIn({ email, password }) {
    const fieldErrors = {};
    if (!email) fieldErrors.email = "Need an email, hun. How else does Deb find you?";
    if (!password) fieldErrors.password = "Password's blank. Even the hatchback needs a key.";
    if (Object.keys(fieldErrors).length) {
      store.dispatch({ type: "SUBMIT_FAIL", fieldErrors, formError: "" });
      return;
    }
    store.dispatch({ type: "SUBMIT_START" });
    let result;
    try {
      result = await client.signInEmail({ email, password });
    } catch {
      store.dispatch({ type: "SUBMIT_FAIL", formError: formatAuthNetworkError().message });
      return;
    }
    if (!result.ok) {
      store.dispatch({ type: "SUBMIT_FAIL", formError: mapAuthError(result).message });
      return;
    }
    try {
      localStorage.removeItem(config.guestKey);
    } catch { /* ignore */ }
    const session = await client.getSession();
    await afterAuth(session);
  }

  async function signUp({ email, password, displayName }) {
    const fieldErrors = {};
    const named = validateDisplayName(displayName);
    if (!named.ok) fieldErrors.displayName = named.message;
    if (!email) fieldErrors.email = "Need an email, hun. How else does Deb find you?";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      fieldErrors.email = "That email looks like it got run over by a plow. Try again.";
    }
    if (!password) fieldErrors.password = "Password's blank. Even the hatchback needs a key.";
    else if (password.length < 8) {
      fieldErrors.password = "Passwords need 8 characters. Even a Hatchback has more parts than that.";
    }
    if (Object.keys(fieldErrors).length) {
      store.dispatch({ type: "SUBMIT_FAIL", fieldErrors, formError: "" });
      return;
    }
    store.dispatch({ type: "SUBMIT_START" });
    let result;
    try {
      result = await client.signUpEmail({ name: named.name, email, password });
    } catch {
      store.dispatch({ type: "SUBMIT_FAIL", formError: formatAuthNetworkError().message });
      return;
    }
    if (!result.ok) {
      store.dispatch({ type: "SUBMIT_FAIL", formError: mapAuthError(result).message });
      return;
    }
    try {
      localStorage.removeItem(config.guestKey);
    } catch { /* ignore */ }
    const session = await client.getSession();
    await afterAuth(session);
  }

  async function signOut() {
    store.dispatch({ type: "SUBMIT_START" });
    try {
      await Promise.race([
        client.signOut(),
        new Promise((_, reject) => setTimeout(() => reject(new Error("sign-out timed out")), 8000)),
      ]);
    } catch { /* still sign out locally so a hung API can't trap the player */ }
    scheduler.onSignedOut();
    scheduler.stop();
    store.dispatch({ type: "SIGNED_OUT" });
    opts.onSignedOut?.();
    (lastFocus || chip).focus();
  }

  async function signInGoogle() {
    const s = store.get();
    if (!shouldShowGoogleButton(config, s.options)) return;
    store.dispatch({ type: "SUBMIT_START" });
    try {
      await client.signInGoogle();
    } catch {
      store.dispatch({ type: "SUBMIT_FAIL", formError: formatAuthNetworkError().message });
    }
  }

  async function loadBoard(sort) {
    const nextSort = sort || store.get().board.sort || config.defaultSort;
    store.dispatch({ type: "BOARD_LOADING", sort: nextSort });
    try {
      const result = await client.getLeaderboard({ sort: nextSort, limit: config.leaderboardLimit });
      if (!result.ok) {
        const msg = mapAuthError(result).message || "Couldn't load the board. Deb spilled coffee on it.";
        store.dispatch({ type: "BOARD_FAIL", error: msg });
        return;
      }
      store.dispatch({ type: "BOARD_READY", data: result.data || {} });
    } catch {
      store.dispatch({ type: "BOARD_FAIL", error: "Couldn't load the board. The clipboard blew down the 190." });
    }
  }

  async function openBoard() {
    store.dispatch({ type: "OPEN_BOARD" });
    await loadBoard(store.get().board.sort);
  }

  function maybeNudge() {
    const s = store.get();
    const guest = s.status !== "signed_in";
    if (!shouldNudgeGuest({ isGuest: guest, tutorialFinished: opts.tutorialFinished ? opts.tutorialFinished() : true, alreadySignedIn: !guest })) {
      return null;
    }
    opts.onOfferNudge?.(SIGNIN_NUDGE);
    return SIGNIN_NUDGE;
  }

  function onVisibility() {
    scheduler.onVisibilityChange(doc.visibilityState === "hidden");
  }

  async function boot() {
    store.dispatch({ type: "SESSION_LOADING" });
    try {
      const session = await client.getSession();
      store.dispatch({ type: "SESSION_RESOLVED", session });
      if (session?.user) {
        scheduler.onSignedIn();
        scheduler.start();
      } else {
        maybeNudge();
      }
    } catch {
      store.dispatch({ type: "SESSION_RESOLVED", session: { user: null, entry: null, options: store.get().options } });
      maybeNudge();
    }
    render();
  }

  doc.addEventListener("visibilitychange", onVisibility);

  const api = {
    store,
    client,
    scheduler,
    openLogin(tab) {
      lastFocus = doc.activeElement;
      store.dispatch({ type: "OPEN_LOGIN", tab: tab || "signin" });
    },
    openAccount() {
      lastFocus = doc.activeElement;
      store.dispatch({ type: "OPEN_ACCOUNT" });
    },
    openBoard,
    close: closeModal,
    signOut,
    playAsGuest,
    maybeNudge,
    boot,
    destroy() {
      doc.removeEventListener("visibilitychange", onVisibility);
      scheduler.stop();
      modal.remove();
      if (!opts.chip) chip.remove();
    },
    getState: () => store.get(),
  };

  if (opts.autoStart !== false) {
    boot();
  } else {
    render();
  }
  return api;
}

function buildChip(doc) {
  const btn = el("button", {
    class: "iconbtn",
    id: "accountChip",
    type: "button",
    "aria-label": "Account: Guest. Open sign in.",
    "aria-haspopup": "dialog",
    "aria-controls": "hbhAccountModal",
    "aria-expanded": "false",
    "data-signed-in": "0",
  }, [
    el("span", { class: "account-chip-face", "aria-hidden": "true", text: "👤" }),
    el("span", { class: "account-chip-name", text: "Guest" }),
  ]);
  doc.defaultView; // keep doc used
  return btn;
}

function buildModal(doc) {
  const modal = el("div", {
    class: "hbh-acc-modal",
    id: "hbhAccountModal",
    role: "dialog",
    "aria-modal": "true",
    "aria-labelledby": "hbhAccTitle",
    hidden: true,
  }, [
    el("div", { class: "hbh-acc-phone", "data-shell": "1" }, [
      el("div", { class: "hbh-acc-notch", "aria-hidden": "true" }),
      el("div", { class: "hbh-acc-head" }, [
        el("h2", { id: "hbhAccTitle", text: "Clock in" }),
        el("button", { type: "button", "data-acc": "close", "aria-label": "Close (Escape)", text: "✕" }),
      ]),
      el("div", { class: "hbh-acc-body", "data-body": "1" }),
    ]),
  ]);
  return modal;
}

function field(id, label, inputAttrs, error) {
  const wrap = el("div", { class: "hbh-acc-field" + (inputAttrs.type === "password" || inputAttrs["data-pass"] === "1" ? " hbh-acc-pass" : "") });
  wrap.appendChild(el("label", { for: id, text: label }));
  const input = el("input", { id, ...inputAttrs });
  if (inputAttrs.value != null) input.value = inputAttrs.value;
  if (error) input.setAttribute("aria-invalid", "true");
  if (error) input.setAttribute("aria-describedby", id + "-err");
  wrap.appendChild(input);
  if (inputAttrs.type === "password" || inputAttrs["data-pass"] === "1") {
    const shown = inputAttrs.type === "text";
    wrap.appendChild(el("button", {
      class: "hbh-acc-toggle",
      type: "button",
      "data-acc": "toggle-pass",
      "aria-pressed": shown ? "true" : "false",
      "aria-label": shown ? "Hide password" : "Show password",
      text: shown ? "Hide" : "Show",
    }));
  }
  wrap.appendChild(el("p", { class: "hbh-acc-err", id: id + "-err", text: error || "" }));
  return wrap;
}

function paintModal(modal, s, config) {
  const title = modal.querySelector("#hbhAccTitle");
  const body = modal.querySelector("[data-body]");
  const shell = modal.querySelector("[data-shell]");
  shell.classList.toggle("wide", s.modal === "board");
  body.replaceChildren();

  if (s.modal === "account") {
    title.textContent = "Your badge";
    paintAccount(body, s);
    return;
  }
  if (s.modal === "board") {
    title.textContent = boardHeadline();
    paintBoard(body, s);
    return;
  }

  title.textContent = s.tab === "signup" ? "Join the hustle" : "Clock in";
  paintLogin(body, s, config);
}

function paintLogin(body, s, config) {
  body.appendChild(el("p", { class: "hbh-acc-lede", text: s.tab === "signup"
    ? "Make a badge. Your local hustle stays put — we just tell the board it's you."
    : "Sign in to post your hustle on the global board. Or keep it local as a guest." }));

  const tabs = el("div", { class: "hbh-acc-tabs", role: "tablist", "aria-label": "Account forms" }, [
    el("button", { type: "button", role: "tab", id: "hbhTabSignin", "data-acc": "tab-signin", "aria-selected": s.tab === "signin" ? "true" : "false", "aria-controls": "hbhAccForm", text: "Sign in" }),
    el("button", { type: "button", role: "tab", id: "hbhTabSignup", "data-acc": "tab-signup", "aria-selected": s.tab === "signup" ? "true" : "false", "aria-controls": "hbhAccForm", text: "Create account" }),
  ]);
  body.appendChild(tabs);

  const form = el("form", {
    id: "hbhAccForm",
    "data-mode": s.tab,
    autocomplete: "on",
    "aria-busy": s.busy ? "true" : "false",
  });

  if (s.tab === "signup") {
    form.appendChild(field("hbhDisplayName", "Display name", {
      name: "displayName",
      type: "text",
      maxlength: "20",
      minlength: "3",
      required: true,
      autocomplete: "nickname",
      placeholder: "e.g. Bagel Boss",
      "aria-required": "true",
      value: s.fields?.displayName || "",
    }, s.fieldErrors.displayName));
  }

  form.appendChild(field("hbhEmail", "Email", {
    name: "email",
    type: "email",
    required: true,
    autocomplete: "username",
    inputmode: "email",
    "aria-required": "true",
    value: s.fields?.email || "",
  }, s.fieldErrors.email));

  form.appendChild(field("hbhPassword", "Password", {
    name: "password",
    type: s.showPassword ? "text" : "password",
    "data-pass": "1",
    required: true,
    minlength: "8",
    autocomplete: s.tab === "signup" ? "new-password" : "current-password",
    "aria-required": "true",
    value: s.fields?.password || "",
  }, s.fieldErrors.password));

  form.appendChild(el("p", { class: "hbh-acc-err", role: "alert", text: s.formError || "" }));
  form.appendChild(el("p", { class: "hbh-acc-note", role: "status", text: s.formNotice || "" }));

  const actions = el("div", { class: "hbh-acc-actions" });
  const submitLabel = s.busy
    ? (s.tab === "signup" ? "Making your badge…" : "Clocking you in…")
    : (s.tab === "signup" ? "Create account" : "Sign in");
  actions.appendChild(el("button", { class: "hbh-btn g", type: "submit", disabled: s.busy ? true : false, text: submitLabel }));

  if (shouldShowGoogleButton(config, s.options)) {
    actions.appendChild(el("button", { class: "hbh-btn", type: "button", "data-acc": "google", disabled: s.busy ? true : false, text: "Continue with Google" }));
  }

  actions.appendChild(el("button", { class: "hbh-btn ghost", type: "button", "data-acc": "forgot", text: "Forgot password?" }));
  actions.appendChild(el("button", { class: "hbh-btn ghost", type: "button", "data-acc": "guest", text: "Play as guest" }));
  form.appendChild(actions);
  body.appendChild(form);
}

function paintAccount(body, s) {
  const name = s.user?.name || "Driver";
  const email = s.user?.email || "";
  const card = el("div", { class: "hbh-acc-account" }, [
    el("div", { class: "hbh-acc-badge" }, [
      el("div", { class: "k", text: "Clocked in as" }),
      el("div", { class: "n", text: name }),
      email ? el("div", { class: "e", text: email }) : null,
    ]),
    el("div", { class: "hbh-acc-actions" }, [
      el("button", { class: "hbh-btn g", type: "button", "data-acc": "board", text: "🏆 Open the board" }),
      el("button", { class: "hbh-btn r", type: "button", "data-acc": "signout", disabled: s.busy ? true : false, text: s.busy ? "Signing out…" : "Sign out" }),
    ]),
  ]);
  body.appendChild(card);
}

function paintBoard(body, s) {
  const board = s.board;
  const tabs = el("div", { class: "hbh-board-tabs", role: "tablist", "aria-label": "Sort the leaderboard" });
  for (const tab of SORT_TABS) {
    tabs.appendChild(el("button", {
      type: "button",
      role: "tab",
      "data-acc": "sort",
      "data-sort": tab.sort,
      "aria-selected": (board.sort === tab.id || board.sort === tab.sort) ? "true" : "false",
      text: tab.short,
    }));
  }
  body.appendChild(tabs);
  body.appendChild(el("p", { class: "hbh-board-meta", text: boardSubline(board) }));
  const note = boardMeNote(board);
  if (note) body.appendChild(el("p", { class: "hbh-board-note", role: "status", text: note }));

  if (board.loading) {
    body.appendChild(el("p", { class: "hbh-board-empty", text: "Deb is shuffling the clipboard…" }));
    return;
  }
  if (board.error) {
    body.appendChild(el("p", { class: "hbh-acc-err", role: "alert", text: board.error }));
    return;
  }

  const rows = visibleRows(board);
  if (!rows.length) {
    body.appendChild(el("p", { class: "hbh-board-empty", text: "Nobody's on the clipboard yet. Clock in and make the first delivery that counts." }));
  } else {
    const list = el("div", { class: "hbh-board-list", role: "list" });
    const sortId = SORT_TABS.find((t) => t.sort === board.sort || t.id === board.sort)?.id || "total_wealth";
    for (const row of rows) {
      const item = el("div", {
        class: "hbh-board-row" + (row.isMe ? " me" : "") + (row.offPage ? " off" : ""),
        role: "listitem",
      }, [
        el("div", { class: "hbh-board-rank", text: row.rank != null ? String(row.rank) : "—" }),
        el("div", {}, [
          el("div", { class: "hbh-board-name", text: row.display_name || "Driver" }),
          row.isMe ? el("span", { class: "hbh-board-you", text: row.offPage ? "You (off this page, still counting)" : "You" }) : null,
        ]),
        el("div", { class: "hbh-board-val", text: row.valueLabel || formatStat(sortId, row[sortId]) }),
      ]);
      list.appendChild(item);
    }
    body.appendChild(list);
  }

  if (s.status === "signed_in") {
    body.appendChild(el("div", { class: "hbh-acc-actions" }, [
      el("button", { class: "hbh-btn ghost", type: "button", "data-acc": "back-account", text: "Back to your badge" }),
    ]));
  } else {
    body.appendChild(el("div", { class: "hbh-acc-actions" }, [
      el("button", { class: "hbh-btn g", type: "button", "data-acc": "open-login", text: "Sign in so the board knows it's you" }),
    ]));
  }
}

export { SIGNIN_NUDGE, shouldNudgeGuest, FORGOT_PASSWORD_COPY, shouldShowGoogleButton, CHEATED_EXCLUSION_NOTE };
