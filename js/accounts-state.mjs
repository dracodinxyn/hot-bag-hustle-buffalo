/**
 * Pure UI state machine for the accounts menu.
 * No DOM, no fetch — dispatch actions, read state, subscribe.
 */

import { ACCOUNTS_CONFIG } from "./accounts-config.mjs";

export const TABS = Object.freeze(["signin", "signup"]);
export const MODALS = Object.freeze(["closed", "login", "account", "board"]);

export function defaultBoardState(config = ACCOUNTS_CONFIG) {
  return {
    sort: config.defaultSort || "total_wealth",
    limit: config.leaderboardLimit || 100,
    loading: false,
    error: "",
    computedAt: null,
    nextRefreshAfter: null,
    totalPlayers: 0,
    entries: [],
    me: null,
    meNote: null,
    stale: false,
    refresh: null,
    columns: [
      "total_wealth",
      "total_cash_earned",
      "miles_driven",
      "drivers_count",
      "cars_count",
      "current_rate",
      "missions_completed",
    ],
  };
}

export function defaultAccountsState(overrides = {}, config = ACCOUNTS_CONFIG) {
  return {
    status: "guest", // guest | signed_in | loading
    user: null,
    entry: null,
    options: {
      emailPassword: true,
      google: false,
      captcha: { enabled: false, siteKey: null },
      passwordReset: false,
    },
    modal: "closed",
    tab: "signin",
    showPassword: false,
    busy: false,
    fieldErrors: {},
    formError: "",
    formNotice: "",
    fields: { email: "", password: "", displayName: "" },
    board: defaultBoardState(config),
    ...overrides,
  };
}

function sessionFields(session) {
  return {
    user: session?.user ?? null,
    entry: session?.entry ?? null,
    options: session?.options ?? undefined,
  };
}

export function reduceAccounts(state, action) {
  if (!action || !action.type) return state;
  switch (action.type) {
    case "SESSION_LOADING":
      return { ...state, status: state.status === "signed_in" ? "signed_in" : "loading" };
    case "SESSION_RESOLVED": {
      const next = sessionFields(action.session);
      const options = next.options ?? state.options;
      if (next.user) {
        return {
          ...state,
          status: "signed_in",
          user: next.user,
          entry: next.entry,
          options,
          busy: false,
          formError: "",
          fieldErrors: {},
        };
      }
      return { ...state, status: "guest", user: null, entry: null, options, busy: false };
    }
    case "OPEN_LOGIN":
      return {
        ...state,
        modal: "login",
        tab: action.tab || state.tab || "signin",
        formError: "",
        formNotice: "",
        fieldErrors: {},
        showPassword: false,
      };
    case "SET_TAB":
      return {
        ...state,
        tab: action.tab === "signup" ? "signup" : "signin",
        formError: "",
        formNotice: "",
        fieldErrors: {},
        showPassword: false,
      };
    case "SET_FIELD": {
      const name = action.field;
      if (name !== "email" && name !== "password" && name !== "displayName") return state;
      const fieldErrors = { ...state.fieldErrors };
      delete fieldErrors[name === "displayName" ? "displayName" : name];
      return { ...state, fields: { ...state.fields, [name]: action.value }, fieldErrors };
    }
    case "CLOSE_MODAL":
      return {
        ...state,
        modal: "closed",
        busy: false,
        formError: "",
        formNotice: "",
        fieldErrors: {},
        showPassword: false,
        fields: { ...state.fields, password: "" },
      };
    case "OPEN_ACCOUNT":
      return { ...state, modal: "account", formError: "", formNotice: "" };
    case "OPEN_BOARD":
      return { ...state, modal: "board" };
    case "TOGGLE_PASSWORD":
      return { ...state, showPassword: !state.showPassword };
    case "SUBMIT_START":
      return {
        ...state,
        busy: true,
        formError: "",
        formNotice: "",
        fieldErrors: action.fieldErrors ?? {},
      };
    case "SUBMIT_FAIL":
      return {
        ...state,
        busy: false,
        formError: action.formError || "",
        fieldErrors: action.fieldErrors || {},
      };
    case "SUBMIT_NOTICE":
      return { ...state, busy: false, formError: "", formNotice: action.message || "" };
    case "SIGNED_IN": {
      const next = sessionFields(action.session);
      return {
        ...state,
        status: "signed_in",
        user: next.user,
        entry: next.entry,
        options: next.options ?? state.options,
        busy: false,
        modal: action.keepModal ? state.modal : "account",
        formError: "",
        formNotice: "",
        fieldErrors: {},
        showPassword: false,
        fields: { email: "", password: "", displayName: "" },
      };
    }
    case "SIGNED_OUT":
      return {
        ...defaultAccountsState({ options: state.options }),
        status: "guest",
        modal: "closed",
      };
    case "PLAY_AS_GUEST":
      return { ...state, status: "guest", modal: "closed", busy: false, formError: "", formNotice: "" };
    case "BOARD_LOADING":
      return {
        ...state,
        board: {
          ...state.board,
          loading: true,
          error: "",
          sort: action.sort || state.board.sort,
        },
      };
    case "BOARD_FAIL":
      return { ...state, board: { ...state.board, loading: false, error: action.error || "Couldn't load the board." } };
    case "BOARD_READY": {
      const d = action.data || {};
      return {
        ...state,
        board: {
          ...state.board,
          loading: false,
          error: "",
          sort: d.sort || state.board.sort,
          limit: d.limit ?? state.board.limit,
          computedAt: d.computed_at ?? d.computedAt ?? null,
          nextRefreshAfter: d.next_refresh_after ?? d.nextRefreshAfter ?? null,
          totalPlayers: d.total_players ?? d.totalPlayers ?? 0,
          entries: Array.isArray(d.entries) ? d.entries : [],
          me: d.me ?? null,
          meNote: d.me_note ?? d.meNote ?? null,
          stale: Boolean(d.stale),
          refresh: d.refresh ?? null,
          columns: d.columns || state.board.columns,
        },
      };
    }
    default:
      return state;
  }
}

export function createAccountsStore(initial, config) {
  let state = defaultAccountsState(initial, config);
  const listeners = new Set();
  return {
    get() {
      return state;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    dispatch(action) {
      const next = reduceAccounts(state, action);
      if (next !== state) {
        state = next;
        for (const fn of listeners) fn(state, action);
      }
      return state;
    },
  };
}

export function chipLabel(state) {
  if (state.status === "signed_in" && state.user) {
    return (state.user.name || "Driver").trim() || "Driver";
  }
  return "Guest";
}

export function chipAriaLabel(state) {
  const name = chipLabel(state);
  return state.status === "signed_in" ? `Account: ${name}` : "Account: Guest. Open sign in.";
}
