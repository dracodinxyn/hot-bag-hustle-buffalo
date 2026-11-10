/**
 * Hot Bag Hustle — optional police outcome + sidequest reward reducers
 * OPTIONAL PROPOSAL — not wired into the live game.
 *
 * Matches delivery-merge shapes:
 *   driver: { id, risk:0..1, spd, rel, morale, inc }
 *   car:    { id, drv, m, p:{eng,tir,bod,seat}, stage, st }
 *   part:   { k:'eng'|'tir'|'bod'|'seat', t:0..4 }  // t is 0-index level
 *
 * Determinism: caller supplies `now` (ms) and `rng()` in [0,1).
 * Never uses Date.now / Math.random internally.
 */

export const PART_KEYS = Object.freeze(['eng', 'tir', 'bod', 'seat']);
export const PMAX = 5; // levels 0..4 in live game (t+1 displayed)

/** Mulberry32 — tiny seeded RNG factory for callers/tests. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

/** Finite number or fallback (NaN/Infinity/non-numeric → fallback). */
function finiteNum(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function freezeClone(obj) {
  return structuredClone(obj);
}

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o)) deepFreeze(o[k]);
  }
  return o;
}

// ---------------------------------------------------------------------------
// Police encounter state machine
// ---------------------------------------------------------------------------

/**
 * Encounter status progression (bounded):
 *   clear → flagged → pullover → {ticket|warn|escape|impound|totaled}
 * Terminal / nostop / cleared never re-roll on replay of the same eventId
 * (`seen` map). Bounded `history` is a recent log only — not permanent dedupe.
 */
export const POLICE_TERMINAL = Object.freeze([
  'ticket',
  'warn',
  'escape',
  'impound',
  'totaled',
]);

export function emptyPoliceState() {
  return deepFreeze({
    active: null, // { eventId, carId, driverId, status, startedAt, flags }
    history: [], // recent records (newest last, capped) — NOT permanent idempotency
    seen: {}, // eventId -> status (nostop|cleared|terminal…); survives history trim
  });
}

/**
 * Probability helpers — pure, clamped. Integrator can call without reducing.
 *
 * @param {{ risk:number, spd?:number, morale?:number }} driver
 * @param {{ p?:{eng?:number,tir?:number,bod?:number}, m?:number }} car
 * @param {{ speedRatio:number, alley?:boolean }} context
 *   speedRatio = actualSpeed / postedLimit  (1.0 = at limit)
 */
export function pulloverChance(driver, car, context) {
  const risk = clamp(finiteNum(driver?.risk, 0), 0, 1);
  const speedRatio = clamp(finiteNum(context?.speedRatio, 1), 0.5, 3);
  const alley = !!context?.alley;
  const tir = clamp(finiteNum(car?.p?.tir, 0), 0, PMAX);
  const over = Math.max(0, speedRatio - 1); // 0 at limit
  // Speeding tickets already exist in DISP; this models pull-over chance.
  // Tires/brakes (Safety) reduce chance a little; alley shortcut raises it.
  let p = 0.04 + over * 0.55 + risk * 0.25 + (alley ? 0.18 : 0) - tir * 0.03;
  return clamp(p, 0.01, 0.95);
}

export function fleeChance(driver, car, context) {
  const risk = clamp(finiteNum(driver?.risk, 0), 0, 1);
  const morale = clamp(finiteNum(driver?.morale, 80), 0, 100);
  const bod = clamp(finiteNum(car?.p?.bod, 0), 0, PMAX);
  const alley = !!context?.alley;
  // Risky + low morale more likely to flee; body (Reliability) slightly deters.
  let p = risk * 0.55 + (1 - morale / 100) * 0.25 + (alley ? 0.1 : 0) - bod * 0.04;
  return clamp(p, 0.02, 0.85);
}

/**
 * Resolve a flee attempt into escape | impound | totaled.
 * Body + tires help escape; high risk + alley raises crash (totaled) share.
 */
export function fleeOutcomeWeights(driver, car, context) {
  const risk = clamp(finiteNum(driver?.risk, 0), 0, 1);
  const tir = clamp(finiteNum(car?.p?.tir, 0), 0, PMAX);
  const bod = clamp(finiteNum(car?.p?.bod, 0), 0, PMAX);
  const alley = !!context?.alley;
  let escape = 0.35 + tir * 0.06 + bod * 0.05 - risk * 0.15;
  let totaled = 0.15 + risk * 0.25 + (alley ? 0.08 : 0) - bod * 0.03;
  escape = clamp(escape, 0.08, 0.75);
  totaled = clamp(totaled, 0.05, 0.55);
  let impound = clamp(1 - escape - totaled, 0.1, 0.7);
  // renormalize
  const sum = escape + impound + totaled;
  return {
    escape: escape / sum,
    impound: impound / sum,
    totaled: totaled / sum,
  };
}

function pickWeighted(rng, weights) {
  const r = clamp(rng(), 0, 0.999999);
  let acc = 0;
  for (const [k, w] of Object.entries(weights)) {
    acc += w;
    if (r < acc) return k;
  }
  return Object.keys(weights).at(-1);
}

/**
 * Reduce police state.
 *
 * Actions:
 *   { type:'FLAG', eventId, carId, driverId, now, speedRatio, alley?, rng }
 *     → may stay clear or become flagged (caller decides when to check)
 *   { type:'CHECK_PULLOVER', eventId, driver, car, context:{speedRatio,alley?}, rng, now }
 *     → flagged → pullover or clear (no stop)
 *   { type:'RESOLVE', eventId, choice:'comply'|'flee', driver, car, context, rng, now }
 *     → terminal outcome
 *   { type:'CLEAR', eventId }  — drop non-terminal active if matching
 *   { type:'ACK', eventId }    — remove terminal from active into history (idempotent)
 *
 * Replaying RESOLVE/ACK for a known eventId is a no-op (idempotent).
 */
export function reducePolice(state, action) {
  const prev = state && typeof state === 'object' ? state : emptyPoliceState();
  const base = {
    active: prev.active ? { ...prev.active } : null,
    history: Array.isArray(prev.history) ? [...prev.history] : [],
    seen: { ...(prev.seen && typeof prev.seen === 'object' ? prev.seen : {}) },
  };

  if (!action || typeof action !== 'object' || !action.type) {
    return deepFreeze(freezeClone(base));
  }

  // Normalize once so numeric 42 and "42" share one identity
  const eid =
    action.eventId === undefined || action.eventId === null || action.eventId === ''
      ? null
      : String(action.eventId);

  const pushSeen = (id, status, extra = {}) => {
    base.seen[id] = status;
    base.history = [...base.history, { eventId: id, status, ...extra }].slice(-40);
    // Bounded history is a recent log only — permanent dedupe lives in `seen`.
  };

  switch (action.type) {
    case 'FLAG': {
      // Require active === null so a terminal awaiting ACK is never overwritten
      if (!eid || base.active !== null || base.seen[eid]) {
        return deepFreeze(freezeClone(base));
      }
      base.active = {
        eventId: eid,
        carId: action.carId ?? null,
        driverId: action.driverId ?? null,
        status: 'flagged',
        startedAt: finiteNum(action.now, 0),
        speedRatio: clamp(finiteNum(action.speedRatio, 1), 0.5, 3),
        alley: !!action.alley,
      };
      break;
    }
    case 'CHECK_PULLOVER': {
      if (!eid || !base.active || base.active.eventId !== eid) {
        return deepFreeze(freezeClone(base));
      }
      if (base.active.status !== 'flagged') {
        return deepFreeze(freezeClone(base));
      }
      const rng = typeof action.rng === 'function' ? action.rng : () => 0;
      const ctx = action.context || {
        speedRatio: base.active.speedRatio,
        alley: base.active.alley,
      };
      const p = pulloverChance(action.driver || {}, action.car || {}, ctx);
      if (rng() < p) {
        base.active = { ...base.active, status: 'pullover' };
      } else {
        // no-stop: record in seen so same eventId cannot re-FLAG / re-roll
        pushSeen(eid, 'nostop', {
          carId: base.active.carId,
          driverId: base.active.driverId,
          endedAt: finiteNum(action.now, 0),
        });
        base.active = null;
      }
      break;
    }
    case 'RESOLVE': {
      if (!eid || !base.active || base.active.eventId !== eid) {
        // stale / replay of already-acked event → no-op
        return deepFreeze(freezeClone(base));
      }
      if (POLICE_TERMINAL.includes(base.active.status)) {
        return deepFreeze(freezeClone(base));
      }
      if (base.active.status !== 'pullover' && base.active.status !== 'flagged') {
        return deepFreeze(freezeClone(base));
      }
      // Allow resolve from flagged (auto-pullover) or pullover
      const rng = typeof action.rng === 'function' ? action.rng : () => 0;
      const ctx = action.context || {
        speedRatio: base.active.speedRatio,
        alley: base.active.alley,
      };
      const choice = action.choice === 'flee' ? 'flee' : 'comply';
      let outcome;
      if (choice === 'flee') {
        const weights = fleeOutcomeWeights(action.driver || {}, action.car || {}, ctx);
        outcome = pickWeighted(rng, weights);
      } else {
        const risk = clamp(finiteNum(action.driver?.risk, 0), 0, 1);
        const over = Math.max(0, finiteNum(ctx.speedRatio, 1) - 1);
        const ticketP = clamp(0.35 + risk * 0.35 + over * 0.4, 0.15, 0.92);
        outcome = rng() < ticketP ? 'ticket' : 'warn';
      }
      const endedAt = finiteNum(action.now, 0);
      pushSeen(eid, outcome, {
        carId: base.active.carId,
        driverId: base.active.driverId,
        choice,
        endedAt,
        alley: !!base.active.alley,
        speedRatio: base.active.speedRatio,
      });
      base.active = { ...base.active, status: outcome, choice, endedAt };
      break;
    }
    case 'ACK': {
      if (!eid || !base.active || base.active.eventId !== eid) {
        return deepFreeze(freezeClone(base));
      }
      if (!POLICE_TERMINAL.includes(base.active.status)) {
        return deepFreeze(freezeClone(base));
      }
      // seen already set on RESOLVE; just clear active so a new FLAG may start
      base.active = null;
      break;
    }
    case 'CLEAR': {
      if (!eid || !base.active || base.active.eventId !== eid) {
        return deepFreeze(freezeClone(base));
      }
      if (POLICE_TERMINAL.includes(base.active.status)) {
        // must ACK terminals
        return deepFreeze(freezeClone(base));
      }
      // Record clear so the same eventId cannot re-FLAG / re-roll
      pushSeen(eid, 'cleared', {
        carId: base.active.carId,
        driverId: base.active.driverId,
        endedAt: finiteNum(action.now, 0),
      });
      base.active = null;
      break;
    }
    default:
      break;
  }
  return deepFreeze(freezeClone(base));
}

/**
 * Suggested live-game side effects for a terminal police outcome.
 * Pure mapping — integrator applies to S (cash, cars, drivers, disputes)
 * exactly once per eventId via a saved receipt (e.g. S.policeFxApplied[eventId]),
 * never on every tick/reload.
 */
export function policeSideEffects(outcome, { driver, car } = {}) {
  switch (outcome) {
    case 'warn':
      return { cashDelta: 0, moraleDelta: -4, incDelta: 0, removeCar: false, fireDriver: false, parkCar: false };
    case 'ticket':
      return { cashDelta: -40, moraleDelta: -8, incDelta: 1, removeCar: false, fireDriver: false, parkCar: false };
    case 'escape':
      return { cashDelta: 0, moraleDelta: 6, incDelta: 2, removeCar: false, fireDriver: false, parkCar: false };
    case 'impound':
      return { cashDelta: -120, moraleDelta: -20, incDelta: 2, removeCar: false, fireDriver: false, parkCar: true };
    case 'totaled':
      return { cashDelta: -Math.max(50, (car?.m ?? 0) * 80), moraleDelta: -30, incDelta: 3, removeCar: true, fireDriver: false, parkCar: false };
    default:
      return { cashDelta: 0, moraleDelta: 0, incDelta: 0, removeCar: false, fireDriver: false, parkCar: false };
  }
}

// ---------------------------------------------------------------------------
// Sidequest assignment + reward reducer (anti-double-claim)
// BREAKING: ASSIGN requires carId + driverId; wall-clock endsAt = now + durationMs
// ---------------------------------------------------------------------------

export const QUEST_TERMINAL = Object.freeze(['claimed', 'failed', 'abandoned']);
/** Statuses that reserve driver+car (released at completion/fail/abandon — not CLAIM). */
export const QUEST_RESERVING = Object.freeze(['assigned', 'in_progress']);

export function emptyQuestState() {
  return deepFreeze({
    quests: {}, // id -> quest record (immutable driverId/carId pair)
    claims: {}, // claimKey -> { questId, at }
    driverQuest: {}, // driverId -> questId while reserved
    carQuest: {}, // carId -> questId while reserved (alias: vehicle)
  });
}

function isTerminalQuest(q) {
  return !!q && QUEST_TERMINAL.includes(q.status);
}

function isReservingQuest(q) {
  return !!q && QUEST_RESERVING.includes(q.status);
}

function releaseIfOwned(indexes, resourceId, qid) {
  if (resourceId != null && indexes[resourceId] === qid) {
    delete indexes[resourceId];
  }
}

/**
 * claimKey uniquely identifies a reward grant so offline/save replays cannot double-pay.
 * Default: `${questId}::${rewardSeq}` — caller may supply claimKey explicitly.
 */
export function defaultClaimKey(questId, rewardSeq = 0) {
  return `${questId}::${rewardSeq}`;
}

/**
 * True while this driver is reserved on a sidequest (assigned|in_progress).
 * Completed-but-unclaimed does NOT reserve — inventory full must not strand the driver.
 * Reducers cannot block live-game assign()/plan()/payout — integrator MUST gate those.
 */
export function driverOnSidequest(questState, driverId) {
  const qid = questState?.driverQuest?.[String(driverId)];
  if (!qid) return false;
  return isReservingQuest(questState.quests?.[qid]);
}

/** True while this car/vehicle is reserved on a sidequest (assigned|in_progress). */
export function carOnSidequest(questState, carId) {
  const qid = questState?.carQuest?.[String(carId)];
  if (!qid) return false;
  return isReservingQuest(questState.quests?.[qid]);
}

/** Alias for carOnSidequest. */
export function vehicleOnSidequest(questState, vehicleId) {
  return carOnSidequest(questState, vehicleId);
}

/**
 * Guard for integrator before ASSIGN and before any driver swap / car reassignment /
 * delivery start / normal trip payout involving these resources.
 * Returns { ok:true } or { ok:false, error }.
 */
export function canAssignQuest(questState, driverId, carId) {
  const d = driverId != null && driverId !== '' ? String(driverId) : null;
  const c = carId != null && carId !== '' ? String(carId) : null;
  if (!d) return { ok: false, error: 'missing_driver' };
  if (!c) return { ok: false, error: 'missing_car' };
  const st = questState && typeof questState === 'object' ? questState : emptyQuestState();
  if (driverOnSidequest(st, d)) return { ok: false, error: 'driver_busy' };
  if (carOnSidequest(st, c)) return { ok: false, error: 'car_busy' };
  return { ok: true, error: null };
}

/** Required wall-clock / duration: must be typeof number and finite (rejects null/''/true). */
function parseWallClock(now) {
  if (typeof now !== 'number' || !Number.isFinite(now)) return NaN;
  return now;
}

function parseDuration(durationMs) {
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs < 0) return NaN;
  return durationMs;
}

/** Saved endsAt must be finite and >= assignedAt; no silent migration of legacy records. */
function validDeadline(q) {
  if (!q || typeof q !== 'object') return false;
  const endsAt = q.endsAt;
  const assignedAt = q.assignedAt;
  if (typeof endsAt !== 'number' || !Number.isFinite(endsAt)) return false;
  if (typeof assignedAt !== 'number' || !Number.isFinite(assignedAt)) return false;
  return endsAt >= assignedAt;
}

/**
 * Reduce quest state.
 *
 * BREAKING ASSIGN contract:
 *   { type:'ASSIGN', questId, driverId, carId, now, durationMs, rewardPart:{k,t}, meta? }
 *   - `now` = caller-supplied fresh WALL-CLOCK epoch ms (typeof number; Date.now() at dispatch)
 *   - persists endsAt = now + durationMs; never slides on START/TICK/reload
 *   - reserves BOTH driver and car until completion/fail/abandon
 *
 * Other actions:
 *   START  { questId, now? }     — assigned → in_progress; does NOT change endsAt
 *   TICK   { questId, now }      — if now >= endsAt → completed + release resources
 *   COMPLETE { questId, now }    — same as due check only (rejects early / not_due)
 *   CLAIM  { questId, now, claimKey? } — completed → claimed; does NOT touch reservations
 *   FAIL / ABANDON — terminal + release if indexes still point at this quest
 *
 * Soft return: { state, grantedPart|null, error|null }
 */
export function reduceQuest(state, action) {
  const prev = state && typeof state === 'object' ? state : emptyQuestState();
  const next = {
    quests: { ...(prev.quests || {}) },
    claims: { ...(prev.claims || {}) },
    driverQuest: { ...(prev.driverQuest || {}) },
    carQuest: { ...(prev.carQuest || prev.vehicleQuest || {}) },
  };
  let grantedPart = null;
  let error = null;

  if (!action || typeof action !== 'object' || !action.type) {
    return { state: deepFreeze(freezeClone(next)), grantedPart, error: 'bad_action' };
  }

  const qid = action.questId != null && action.questId !== '' ? String(action.questId) : null;

  const tryCompleteDue = (q, now) => {
    if (!Number.isFinite(now)) {
      error = 'bad_now';
      return q;
    }
    if (!validDeadline(q)) {
      error = 'bad_deadline';
      return q;
    }
    // Backward / early clock: must not complete before fixed endsAt
    if (now < q.endsAt) {
      error = 'not_due';
      return q;
    }
    const completed = {
      ...q,
      status: 'completed',
      completedAt: now,
      startedAt: q.startedAt != null ? q.startedAt : q.assignedAt,
    };
    next.quests[qid] = completed;
    releaseIfOwned(next.driverQuest, q.driverId, qid);
    releaseIfOwned(next.carQuest, q.carId, qid);
    error = null;
    return completed;
  };

  switch (action.type) {
    case 'ASSIGN': {
      if (!qid) {
        error = 'missing_quest_id';
        break;
      }
      if (next.quests[qid]) {
        error = 'quest_exists';
        break;
      }
      const driverId = action.driverId != null && action.driverId !== '' ? String(action.driverId) : null;
      const carId = action.carId != null && action.carId !== '' ? String(action.carId) : null;
      if (!driverId) {
        error = 'missing_driver';
        break;
      }
      if (!carId) {
        error = 'missing_car';
        break;
      }
      const now = parseWallClock(action.now);
      if (!Number.isFinite(now)) {
        error = 'bad_now';
        break;
      }
      const durationMs = parseDuration(action.durationMs);
      if (!Number.isFinite(durationMs)) {
        error = 'bad_duration';
        break;
      }
      const endsAt = now + durationMs;
      if (!Number.isFinite(endsAt)) {
        error = 'endsAt_overflow';
        break;
      }
      const guard = canAssignQuest(next, driverId, carId);
      if (!guard.ok) {
        error = guard.error;
        break;
      }
      const part = sanitizePart(action.rewardPart);
      if (!part) {
        error = 'bad_reward';
        break;
      }
      next.quests[qid] = {
        id: qid,
        driverId,
        carId,
        status: 'assigned',
        assignedAt: now,
        startedAt: null,
        completedAt: null,
        durationMs,
        endsAt, // fixed wall-clock end — never slides
        rewardPart: part,
        rewardSeq: 0,
        meta: action.meta && typeof action.meta === 'object' ? { ...action.meta } : {},
      };
      next.driverQuest[driverId] = qid;
      next.carQuest[carId] = qid;
      break;
    }
    case 'START': {
      const q = qid && next.quests[qid];
      if (!q) {
        error = 'unknown_quest';
        break;
      }
      if (isTerminalQuest(q) || q.status === 'completed' || q.status === 'in_progress') {
        break; // idempotent; endsAt unchanged
      }
      if (q.status !== 'assigned') {
        error = 'bad_status';
        break;
      }
      // Optional now recorded as startedAt only — endsAt stays fixed
      const startedAt = Number.isFinite(parseWallClock(action.now))
        ? parseWallClock(action.now)
        : q.assignedAt;
      next.quests[qid] = {
        ...q,
        status: 'in_progress',
        startedAt,
        endsAt: q.endsAt,
      };
      break;
    }
    case 'TICK': {
      const q = qid && next.quests[qid];
      if (!q) {
        error = 'unknown_quest';
        break;
      }
      if (isTerminalQuest(q) || q.status === 'completed') break;
      if (!validDeadline(q)) {
        error = 'bad_deadline';
        break;
      }
      const now = parseWallClock(action.now);
      if (!Number.isFinite(now)) {
        error = 'bad_now';
        break;
      }
      let cur = q;
      if (cur.status === 'assigned') {
        cur = {
          ...cur,
          status: 'in_progress',
          startedAt: cur.assignedAt,
          endsAt: cur.endsAt, // never slide
        };
        next.quests[qid] = cur;
      }
      if (now >= cur.endsAt) {
        tryCompleteDue(cur, now);
      }
      break;
    }
    case 'COMPLETE': {
      // Advance only when due — does not force early completion / bypass endsAt
      const q = qid && next.quests[qid];
      if (!q) {
        error = 'unknown_quest';
        break;
      }
      if (isTerminalQuest(q) || q.status === 'completed') break;
      const now = parseWallClock(action.now);
      tryCompleteDue(q, now);
      break;
    }
    case 'CLAIM': {
      const q = qid && next.quests[qid];
      if (!q) {
        error = 'unknown_quest';
        break;
      }
      if (q.status === 'claimed') {
        break;
      }
      if (q.status !== 'completed') {
        error = 'not_completable';
        break;
      }
      if (!validDeadline(q)) {
        error = 'bad_deadline';
        break;
      }
      const claimKey = action.claimKey != null
        ? String(action.claimKey)
        : defaultClaimKey(qid, q.rewardSeq ?? 0);
      if (next.claims[claimKey]) {
        next.quests[qid] = { ...q, status: 'claimed', claimedAt: next.claims[claimKey].at };
        // Do NOT release indexes here — already released at completion; ownership
        // check would also protect a newer reservation of the same driver/car.
        error = 'already_claimed';
        break;
      }
      const now = parseWallClock(action.now);
      const claimedAt = Number.isFinite(now) ? now : q.completedAt;
      next.claims[claimKey] = { questId: qid, at: claimedAt };
      next.quests[qid] = {
        ...q,
        status: 'claimed',
        claimedAt,
        claimKey,
        // immutable original pair preserved on record
        driverId: q.driverId,
        carId: q.carId,
      };
      grantedPart = { ...q.rewardPart };
      break;
    }
    case 'FAIL':
    case 'ABANDON': {
      const q = qid && next.quests[qid];
      if (!q) {
        error = 'unknown_quest';
        break;
      }
      if (isTerminalQuest(q)) break;
      const status = action.type === 'FAIL' ? 'failed' : 'abandoned';
      const endedAt = parseWallClock(action.now);
      next.quests[qid] = {
        ...q,
        status,
        endedAt: Number.isFinite(endedAt) ? endedAt : null,
        reason: action.reason || null,
      };
      releaseIfOwned(next.driverQuest, q.driverId, qid);
      releaseIfOwned(next.carQuest, q.carId, qid);
      break;
    }
    default:
      error = 'unknown_action';
  }

  return {
    state: deepFreeze(freezeClone(next)),
    grantedPart,
    error,
  };
}

function sanitizePart(p) {
  if (!p || typeof p !== 'object') return null;
  const k = PART_KEYS.includes(p.k) ? p.k : null;
  const t = Number.isFinite(p.t) ? clamp(Math.floor(p.t), 0, PMAX - 1) : NaN;
  if (!k || Number.isNaN(t)) return null;
  return { k, t };
}
