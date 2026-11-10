import { accountOfflinePiecewise } from './offline-stash.mjs';
import { fleetRatePerSec } from './economy.mjs';
import { billsActive, billsBreakpoints } from './bills-event.mjs';
import { reduceQuest } from './police-quest.mjs';

/**
 * Tick quests to `now` (releases pairs at endsAt), then stash-account piecewise
 * so reserved intervals earn 0 and post-completion time can earn.
 */
export function applyOfflineProgress(S, now, { isCarEarningBase } = {}) {
  // 1) Tick every quest
  let quests = S.quests;
  const ends = billsBreakpoints(S.bills);
  for (const qid of Object.keys(quests?.quests || {})) {
    const q = quests.quests[qid];
    if (!q) continue;
    if (typeof q.endsAt === 'number') ends.push(q.endsAt);
    if (typeof q.assignedAt === 'number') ends.push(q.assignedAt);
    const r = reduceQuest(quests, { type: 'TICK', questId: qid, now });
    quests = r.state;
  }
  S.quests = quests;

  // 2) Build reservation intervals from quest records (including completed)
  const reservations = [];
  for (const q of Object.values(S.quests.quests || {})) {
    if (q.carId == null) continue;
    if (typeof q.assignedAt !== 'number' || typeof q.endsAt !== 'number') continue;
    reservations.push({
      carId: String(q.carId),
      driverId: String(q.driverId),
      from: q.assignedAt,
      to: q.endsAt,
    });
  }

  const baseEarn = (car) => {
    if (isCarEarningBase) return isCarEarningBase(car);
    if (!car || car.status === 'impounded' || car.status === 'totaled' || car.disabled) return false;
    if (!car.drv) return false;
    return true;
  };

  const rateBetween = (t0, t1) => {
    const mid = (t0 + t1) / 2;
    return fleetRatePerSec(S.cars, S.drivers, {
      ads: S.up?.ads || 0,
      billsActive: billsActive(S.bills, mid),
      isCarEarning: (c) => {
        if (!baseEarn(c)) return false;
        for (const r of reservations) {
          if (String(r.carId) === String(c.id) && mid >= r.from && mid < r.to) return false;
          if (String(r.driverId) === String(c.drv) && mid >= r.from && mid < r.to) return false;
        }
        return true;
      },
    });
  };

  S.stash = accountOfflinePiecewise(S.stash, now, rateBetween, ends);
  return S;
}
