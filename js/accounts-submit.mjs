/**
 * Signed-in score submitter: every ~60s and when the tab hides, with backoff.
 * Never wipes the local save. Quiet on errors (no toast spam).
 */
import { ACCOUNTS_CONFIG } from "./accounts-config.mjs";
import { mapScoreError } from "./accounts-errors.mjs";

export const CHEATED_EXCLUSION_NOTE =
  "You used cheats, so Deb took you off the board. Honest money only, hun.";

/**
 * Whether this save should be reported as cheated on POST /api/scores.
 * `js/dev-cheats.mjs` is not in this tree, so we read `save.cheated`.
 * If the caller already computed `leaderboardEligible(save) === false`, pass that too.
 *
 * @param {object | null | undefined} save
 * @param {{ cheated?: boolean, leaderboardEligible?: boolean }} [opts]
 */
export function saveReportsCheated(save, opts = {}) {
  if (opts.leaderboardEligible === false) return true;
  if (opts.cheated === true) return true;
  return Boolean(save && save.cheated === true);
}

export const ZERO_STATS = Object.freeze({
  total_wealth: 0,
  total_cash_earned: 0,
  miles_driven: 0,
  drivers_count: 0,
  cars_count: 0,
  current_rate: 0,
  missions_completed: 0,
});

export function normalizeStats(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const num = (v, int = false) => {
    const n = typeof v === "number" ? v : Number(v);
    if (!Number.isFinite(n) || n < 0) return 0;
    return int ? Math.floor(n) : n;
  };
  return {
    total_wealth: num(src.total_wealth),
    total_cash_earned: num(src.total_cash_earned),
    miles_driven: num(src.miles_driven),
    drivers_count: num(src.drivers_count, true),
    cars_count: num(src.cars_count, true),
    current_rate: num(src.current_rate),
    missions_completed: num(src.missions_completed, true),
  };
}

function payloadKey(stats, extra) {
  return JSON.stringify({ stats, play: extra?.play_time_seconds ?? 0, name: extra?.display_name ?? "", cheated: extra?.cheated === true });
}

/**
 * Create a scheduler. All I/O is injected so tests can run without timers or a network.
 *
 * @param {object} opts
 * @param {() => boolean} opts.isSignedIn
 * @param {() => { stats: object, play_time_seconds: number, display_name?: string, cheated?: boolean, save?: object, leaderboardEligible?: boolean }} opts.getPayload
 * @param {(stats: object, extra: object) => Promise<{ok:boolean,status?:number,data?:any}>} opts.submitStats
 * @param {() => number} [opts.now]
 * @param {() => boolean} [opts.isVisible]
 * @param {(fn: Function, ms: number) => any} [opts.schedule]
 * @param {(id: any) => void} [opts.cancel]
 * @param {(info: object) => void} [opts.onResult]
 * @param {object} [opts.config]
 */
export function createScoreScheduler(opts) {
  const config = { ...ACCOUNTS_CONFIG, ...(opts.config || {}) };
  const now = opts.now || (() => Date.now());
  const schedule = opts.schedule || ((fn, ms) => setTimeout(fn, ms));
  const cancel = opts.cancel || ((id) => clearTimeout(id));
  const isVisible = opts.isVisible || (() => true);

  let timer = null;
  let inFlight = false;
  let running = false;
  let backoffMs = 0;
  let pauseUntil = 0;
  let stopUntilSignedIn = false;
  let lastError = null;
  let lastRejectedKey = null;
  let submits = 0;
  let lastOkAt = 0;

  function clearTimer() {
    if (timer != null) {
      cancel(timer);
      timer = null;
    }
  }

  function delayForNext() {
    const t = now();
    if (stopUntilSignedIn) return null;
    if (pauseUntil > t) return pauseUntil - t;
    if (backoffMs > 0) return backoffMs;
    return config.submitIntervalMs;
  }

  function arm() {
    clearTimer();
    if (!running) return;
    if (!opts.isSignedIn()) return;
    if (stopUntilSignedIn) return;
    const delay = delayForNext();
    if (delay == null) return;
    timer = schedule(() => {
      timer = null;
      tick({ reason: "interval" });
    }, delay);
  }

  async function tick({ reason = "interval", force = false } = {}) {
    if (!running && !force) return { skipped: true, reason: "stopped" };
    if (inFlight) return { skipped: true, reason: "in_flight" };
    if (!opts.isSignedIn()) return { skipped: true, reason: "not_signed_in" };
    if (stopUntilSignedIn && !force) return { skipped: true, reason: "paused_unsigned" };
    const t = now();
    if (!force && pauseUntil > t) return { skipped: true, reason: "backoff", retryInMs: pauseUntil - t };

    const payload = opts.getPayload() || {};
    const stats = normalizeStats(payload.stats ?? payload);
    const extra = {
      play_time_seconds: Number.isFinite(payload.play_time_seconds) ? Math.max(0, payload.play_time_seconds) : 0,
      display_name: payload.display_name,
    };
    if (saveReportsCheated(payload.save, { cheated: payload.cheated === true, leaderboardEligible: payload.leaderboardEligible })) {
      extra.cheated = true;
    }
    const key = payloadKey(stats, extra);
    if (!force && lastError?.skipRepeatIdentical && lastRejectedKey === key) {
      return { skipped: true, reason: "identical_rejected_payload" };
    }

    inFlight = true;
    let result;
    try {
      result = await opts.submitStats(stats, extra);
    } catch (err) {
      result = { ok: false, status: 0, network: true, data: { code: "NETWORK", message: String(err?.message || err) } };
    } finally {
      inFlight = false;
    }

    submits += 1;
    if (result?.ok) {
      backoffMs = 0;
      pauseUntil = 0;
      stopUntilSignedIn = false;
      lastError = null;
      lastRejectedKey = null;
      lastOkAt = now();
      opts.onResult?.({ ok: true, reason, result });
      arm();
      return { ok: true, reason, result };
    }

    const mapped = mapScoreError(result, config);
    lastError = mapped;
    if (mapped.stopUntilSignedIn) {
      stopUntilSignedIn = true;
      clearTimer();
    } else if (mapped.skipRepeatIdentical) {
      lastRejectedKey = key;
      pauseUntil = now() + (mapped.retryAfterMs ?? config.submitIntervalMs);
      backoffMs = 0;
    } else if (mapped.retryAfterMs != null) {
      pauseUntil = now() + mapped.retryAfterMs;
      backoffMs = mapped.backoff
        ? Math.min(config.maxBackoffMs, Math.max(mapped.retryAfterMs, backoffMs ? backoffMs * 2 : config.initialBackoffMs))
        : 0;
    } else if (mapped.backoff) {
      backoffMs = Math.min(config.maxBackoffMs, backoffMs ? backoffMs * 2 : config.initialBackoffMs);
      pauseUntil = now() + backoffMs;
    } else {
      pauseUntil = now() + config.submitIntervalMs;
    }
    opts.onResult?.({ ok: false, reason, result, mapped });
    arm();
    return { ok: false, reason, result, mapped };
  }

  return {
    start() {
      running = true;
      stopUntilSignedIn = false;
      arm();
    },
    stop() {
      running = false;
      clearTimer();
    },
    /** Call when the player signs in (or when first uploading guest progress). */
    async submitNow(reason = "manual") {
      stopUntilSignedIn = false;
      return tick({ reason, force: true });
    },
    /** document.visibilitychange — submit when the tab hides. */
    async onVisibilityChange(hidden) {
      const isHidden = hidden ?? (typeof isVisible === "function" ? !isVisible() : false);
      if (isHidden) return tick({ reason: "hidden" });
      return { skipped: true, reason: "visible" };
    },
    /** Call after sign-out so we don't keep posting. */
    onSignedOut() {
      stopUntilSignedIn = true;
      clearTimer();
    },
    /** Call after a fresh sign-in so submits resume immediately. */
    onSignedIn() {
      stopUntilSignedIn = false;
      backoffMs = 0;
      pauseUntil = 0;
      lastError = null;
      lastRejectedKey = null;
      running = true;
    },
    getStatus() {
      return {
        running,
        inFlight,
        backoffMs,
        pauseUntil,
        stopUntilSignedIn,
        lastError,
        submits,
        lastOkAt,
      };
    },
  };
}
