/**
 * Leaderboard view helpers: sort tabs, "updated X min ago", comedy header,
 * and a stable "you" row even when the player is outside the top 100.
 */

export const SORT_TABS = Object.freeze([
  { id: "total_wealth", sort: "wealth", label: "Wealth", short: "Wealth" },
  { id: "total_cash_earned", sort: "cash", label: "Cash earned", short: "Cash" },
  { id: "miles_driven", sort: "miles", label: "Miles", short: "Miles" },
  { id: "drivers_count", sort: "drivers", label: "Drivers", short: "Drivers" },
  { id: "cars_count", sort: "cars", label: "Cars", short: "Cars" },
  { id: "current_rate", sort: "rate", label: "Rate", short: "Rate" },
  { id: "missions_completed", sort: "missions", label: "Missions", short: "Missions" },
]);

export const BOARD_HEADERS = Object.freeze([
  "Buffalo's Most Employable",
  "Who's actually hustling",
  "The unofficial 716 leaderboard",
  "Standings (Sal is in last, don't tell him)",
]);

export function boardHeadline(now = Date.now()) {
  const i = Math.floor(now / (60 * 60 * 1000)) % BOARD_HEADERS.length;
  return BOARD_HEADERS[i];
}

/**
 * Lazy snapshot copy. `computedAt` is an ISO string from the server.
 * @param {string | null} computedAt
 * @param {number} [now]
 */
export function formatUpdatedAgo(computedAt, now = Date.now()) {
  if (!computedAt) return "Updated: whenever Deb next peeks at the clipboard";
  const then = Date.parse(computedAt);
  if (!Number.isFinite(then)) return "Updated: recently-ish";
  const ms = Math.max(0, now - then);
  const min = Math.round(ms / 60000);
  if (min < 1) return "Updated just now";
  if (min === 1) return "Updated 1 min ago";
  if (min < 60) return `Updated ${min} min ago`;
  const hr = Math.round(min / 60);
  if (hr === 1) return "Updated 1 hour ago";
  return `Updated ${hr} hours ago`;
}

function money(n) {
  const v = Number.isFinite(n) ? n : 0;
  const abs = Math.abs(v);
  const body = abs >= 1000 ? Math.round(v).toLocaleString("en-US") : (Math.round(v * 100) / 100).toLocaleString("en-US");
  return "$" + body;
}

export function formatStat(sortId, value) {
  const n = Number.isFinite(value) ? value : 0;
  switch (sortId) {
    case "total_wealth":
    case "total_cash_earned":
      return money(n);
    case "current_rate":
      return money(n) + "/min";
    case "miles_driven":
      return (Math.round(n * 10) / 10).toLocaleString("en-US") + " mi";
    default:
      return Math.floor(n).toLocaleString("en-US");
  }
}

/**
 * Build visible rows: top N plus a trailing "you" row if the player isn't on the page.
 * @param {{ entries?: any[], me?: any | null, sort?: string }} board
 */
export function visibleRows(board) {
  const sort = board?.sort || "total_wealth";
  const entries = Array.isArray(board?.entries) ? board.entries : [];
  const me = board?.me || null;
  const rows = entries.map((e) => ({ ...e, isMe: Boolean(me && e.user_id && e.user_id === me.user_id) }));
  if (me && !rows.some((r) => r.isMe)) {
    rows.push({ ...me, isMe: true, offPage: true });
  }
  return rows.map((r) => ({
    ...r,
    valueLabel: formatStat(sort, r[sort] ?? r.total_wealth),
  }));
}

/**
 * Comedy note shown instead of a rank when the signed-in viewer is excluded
 * for cheating. Prefers the server's `me_note`.
 * @param {{ meNote?: string | null, me_note?: string | null }} [board]
 */
export function boardMeNote(board) {
  const note = board?.meNote || board?.me_note || "";
  return typeof note === "string" && note.trim() ? note : "";
}

export function boardSubline(board, now = Date.now()) {
  const ago = formatUpdatedAgo(board?.computedAt || board?.computed_at, now);
  const n = board?.totalPlayers ?? board?.total_players ?? 0;
  const people = n === 1 ? "1 hustler on the clipboard" : `${Number(n).toLocaleString("en-US")} hustlers on the clipboard`;
  const stale = board?.stale ? " · still last peek (board's taking a coffee)" : "";
  return `${ago} · ${people}${stale}`;
}
