/**
 * Thin helpers on top of team reduceQuest (ASSIGN requires carId+driverId+now+durationMs;
 * persists fixed endsAt; reserve until completion, not claim).
 */
export {
  emptyQuestState,
  reduceQuest,
  defaultClaimKey,
  driverOnSidequest,
  carOnSidequest,
  vehicleOnSidequest,
  canAssignQuest,
  QUEST_TERMINAL,
  QUEST_RESERVING,
} from './police-quest.mjs';

import {
  reduceQuest,
  canAssignQuest as teamCanAssign,
} from './police-quest.mjs';

/** ASSIGN + optional immediate START. Passes real wall-clock now. */
export function assignWallclockQuest(state, {
  questId, driverId, carId, now, durationMs, rewardPart, meta, autoStart = true,
}) {
  const guard = teamCanAssign(state, driverId, carId);
  if (!guard.ok) return { state, grantedPart: null, error: guard.error };
  let r = reduceQuest(state, {
    type: 'ASSIGN', questId, driverId, carId, now, durationMs, rewardPart, meta,
  });
  if (r.error) return r;
  if (autoStart) {
    r = reduceQuest(r.state, { type: 'START', questId, now });
  }
  return r;
}

export function startWallclockQuest(state, { questId, now }) {
  return reduceQuest(state, { type: 'START', questId, now });
}

export function tickWallclockQuest(state, { questId, now }) {
  return reduceQuest(state, { type: 'TICK', questId, now });
}

export function claimWallclockQuest(state, { questId, now, claimKey }) {
  return reduceQuest(state, { type: 'CLAIM', questId, now, claimKey });
}

/** Game-level eligibility including car status (impound/totaled). */
export function canAssignQuestGame({ car, driver, questState }) {
  if (!car || !driver) return { ok: false, reason: 'missing' };
  if (car.status === 'impounded' || car.status === 'totaled' || car.disabled) {
    return { ok: false, reason: 'car_disabled' };
  }
  if (String(car.drv) !== String(driver.id)) return { ok: false, reason: 'pair_mismatch' };
  const g = teamCanAssign(questState, driver.id, car.id);
  if (!g.ok) return { ok: false, reason: g.error };
  return { ok: true };
}
