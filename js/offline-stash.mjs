/** Capped unclaimed offline earnings stash (8h wall-clock capacity). Client-only. */
export const STASH_CAP_MS = 8 * 60 * 60 * 1000;
export const STASH_VERSION = 1;

// Persisted cursor is a finite high-water mark, including through Collect.
const finiteNonnegative = (v, fallback = 0) => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback;
const validTime = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
function normalized(stash, now, opts = {}) {
  const capMs = finiteNonnegative(opts.capMs ?? stash?.capMs, STASH_CAP_MS);
  return {
    amount: finiteNonnegative(stash?.amount),
    accruedMs: Math.min(capMs, finiteNonnegative(stash?.accruedMs)),
    lastAccountedAt: validTime(stash?.lastAccountedAt) ? stash.lastAccountedAt : validTime(now) ? now : 0,
    capMs, v: STASH_VERSION,
  };
}
export function emptyStash(now = 0, capMs = STASH_CAP_MS) {
  return normalized({ lastAccountedAt: now, capMs }, now);
}

/** Accrue only NEW time; full/no-earner intervals are discarded forever. */
export function accountOfflineStash(stash, now, ratePerSec, opts = {}) {
  const prev = normalized(stash, now, opts);
  if (!validTime(now) || now <= prev.lastAccountedAt) return prev;
  const remainingMs = Math.max(0, prev.capMs - prev.accruedMs);
  const dt = Math.min(now - prev.lastAccountedAt, remainingMs);
  const gained = Number.isFinite(ratePerSec) && ratePerSec > 0 ? ratePerSec * (dt / 1000) : 0;
  // Reject poisoned rates/overflow instead of persisting Infinity into JSON.
  const safeGain = Number.isFinite(gained) && Number.isFinite(prev.amount + gained) ? gained : 0;
  return { ...prev,
    amount: prev.amount + safeGain,
    accruedMs: prev.accruedMs + (safeGain > 0 ? dt : 0),
    lastAccountedAt: now,
  };
}

/** Collect never reopens an already-accounted window, even with clock skew. */
export function collectStash(stash, now) {
  const prev = normalized(stash, now);
  const highWater = validTime(now) ? Math.max(prev.lastAccountedAt, now) : prev.lastAccountedAt;
  return { collected: prev.amount,
    stash: { ...prev, amount: 0, accruedMs: 0, lastAccountedAt: highWater },
  };
}

export function stashFull(stash) {
  const cap = stash?.capMs ?? STASH_CAP_MS;
  return (Number(stash?.accruedMs) || 0) >= cap - 1e-6;
}

export function simulateLongAbsence(ratePerSec, absenceMs, capMs = STASH_CAP_MS) {
  let s = emptyStash(0, capMs);
  s = accountOfflineStash(s, absenceMs, ratePerSec, { capMs });
  return s;
}

/** Account a subinterval without rewinding the persisted high-water mark. */
export function accountStashInterval(stash, from, to, ratePerSec, opts = {}) {
  const prev = normalized(stash, to, opts);
  if (!validTime(from) || !validTime(to) || to <= prev.lastAccountedAt || to <= from) return prev;
  const start = Math.max(prev.lastAccountedAt, from);
  return accountOfflineStash({ ...prev, lastAccountedAt: start }, to, ratePerSec, opts);
}

/** Integrate rates between quest boundaries, consuming each wall-clock ms once. */
export function accountOfflinePiecewise(stash, now, rateBetween, breakpoints = []) {
  let s = normalized(stash, now);
  if (!validTime(now) || now <= s.lastAccountedAt) return s;
  const pts = [s.lastAccountedAt, now, ...breakpoints.filter(t =>
    validTime(t) && t > s.lastAccountedAt && t < now)].sort((a, b) => a - b);
  const uniq = [...new Set(pts)];
  for (let i = 0; i < uniq.length - 1; i++) {
    const a = uniq[i], b = uniq[i + 1];
    s = accountStashInterval(s, a, b, rateBetween(a, b));
  }
  return s;
}
