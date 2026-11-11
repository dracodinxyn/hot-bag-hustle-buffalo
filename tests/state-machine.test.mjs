import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { reduceAccounts, defaultAccountsState, createAccountsStore, chipLabel, chipAriaLabel } from "../js/accounts-state.mjs";
import { shouldShowGoogleButton } from "../js/accounts-config.mjs";

describe("accounts state machine", () => {
  it("starts as a guest with the modal closed (no forced login)", () => {
    const s = defaultAccountsState();
    assert.equal(s.status, "guest");
    assert.equal(s.modal, "closed");
    assert.equal(s.tab, "signin");
    assert.equal(chipLabel(s), "Guest");
  });

  it("opens sign-in / create-account tabs and clears errors", () => {
    let s = reduceAccounts(defaultAccountsState(), { type: "OPEN_LOGIN" });
    assert.equal(s.modal, "login");
    s = reduceAccounts({ ...s, formError: "nope" }, { type: "SET_TAB", tab: "signup" });
    assert.equal(s.tab, "signup");
    assert.equal(s.formError, "");
  });

  it("Escape-equivalent CLOSE_MODAL returns to guest play", () => {
    let s = reduceAccounts(defaultAccountsState(), { type: "OPEN_LOGIN" });
    s = reduceAccounts(s, { type: "CLOSE_MODAL" });
    assert.equal(s.modal, "closed");
    assert.equal(s.status, "guest");
  });

  it("Play as guest just closes the modal", () => {
    let s = reduceAccounts(defaultAccountsState(), { type: "OPEN_LOGIN" });
    s = reduceAccounts(s, { type: "PLAY_AS_GUEST" });
    assert.equal(s.modal, "closed");
    assert.equal(s.status, "guest");
  });

  it("busy submit, failure, then signed-in account view", () => {
    let s = reduceAccounts(defaultAccountsState(), { type: "SUBMIT_START" });
    assert.equal(s.busy, true);
    s = reduceAccounts(s, { type: "SUBMIT_FAIL", formError: "That badge doesn't scan." });
    assert.equal(s.busy, false);
    assert.match(s.formError, /badge/);
    s = reduceAccounts(s, { type: "SIGNED_IN", session: { user: { id: "1", name: "Bagel Boss", email: "a@b.c" } } });
    assert.equal(s.status, "signed_in");
    assert.equal(s.modal, "account");
    assert.equal(chipLabel(s), "Bagel Boss");
    assert.match(chipAriaLabel(s), /Bagel Boss/);
  });

  it("sign out returns a clean guest state", () => {
    let s = reduceAccounts(defaultAccountsState(), { type: "SIGNED_IN", session: { user: { id: "1", name: "A", email: "a@b.c" } } });
    s = reduceAccounts(s, { type: "SIGNED_OUT" });
    assert.equal(s.status, "guest");
    assert.equal(s.user, null);
    assert.equal(s.modal, "closed");
    assert.equal(chipLabel(s), "Guest");
  });

  it("board loading / ready / fail", () => {
    let s = reduceAccounts(defaultAccountsState(), { type: "OPEN_BOARD" });
    s = reduceAccounts(s, { type: "BOARD_LOADING", sort: "miles" });
    assert.equal(s.board.loading, true);
    s = reduceAccounts(s, { type: "BOARD_READY", data: { sort: "miles_driven", computed_at: "2026-11-11T20:00:00.000Z", total_players: 2, entries: [{ rank: 1, display_name: "A" }], me: { rank: 2, display_name: "Me" } } });
    assert.equal(s.board.loading, false);
    assert.equal(s.board.entries.length, 1);
    assert.equal(s.board.me.rank, 2);
    s = reduceAccounts(s, { type: "BOARD_FAIL", error: "nope" });
    assert.equal(s.board.error, "nope");
  });

  it("keeps typed email and password across a failed submit rebuild", () => {
    let s = reduceAccounts(defaultAccountsState(), { type: "SET_FIELD", field: "email", value: "pat@example.com" });
    s = reduceAccounts(s, { type: "SET_FIELD", field: "password", value: "secret-secret" });
    s = reduceAccounts(s, { type: "SUBMIT_FAIL", formError: "That badge doesn't scan." });
    assert.equal(s.fields.email, "pat@example.com");
    assert.equal(s.fields.password, "secret-secret");
    assert.match(s.formError, /badge/);
  });

  it("store notifies subscribers", () => {
    const store = createAccountsStore();
    const seen = [];
    const unsub = store.subscribe((st) => seen.push(st.modal));
    store.dispatch({ type: "OPEN_LOGIN" });
    store.dispatch({ type: "CLOSE_MODAL" });
    unsub();
    store.dispatch({ type: "OPEN_BOARD" });
    assert.deepEqual(seen, ["login", "closed"]);
  });
});

describe("Google button flag", () => {
  it("stays hidden unless the config flag AND auth-options.google are on", () => {
    assert.equal(shouldShowGoogleButton({ showGoogleSignIn: false }, { google: true }), false);
    assert.equal(shouldShowGoogleButton({ showGoogleSignIn: true }, { google: false }), false);
    assert.equal(shouldShowGoogleButton({ showGoogleSignIn: true }, { google: true }), true);
  });
});
