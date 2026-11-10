/** Free, local parts transactions. Caller commits successful inventory+car changes in one save. */
import { carOnSidequest, driverOnSidequest } from './quests-wallclock.mjs';
const KEYS = ['eng', 'tir', 'bod', 'seat'];
const MAX_TIER = 4;
export const validPart = p => !!p && KEYS.includes(p.k) && Number.isInteger(p.t) && p.t >= 0 && p.t <= MAX_TIER;
const binKey = S => JSON.stringify(S.inv);
export function selectPart(S, index, token) {
  if (!Number.isInteger(index) || !validPart(S.inv[index])) return null;
  return { index, k: S.inv[index].k, t: S.inv[index].t, part: S.inv[index], bin: binKey(S), token };
}
export function selectionCurrent(S, selected, token = selected?.token) {
  return !!selected && selected.token === token && S.inv[selected.index] === selected.part
    && validPart(selected.part) && selected.k === selected.part.k && selected.t === selected.part.t
    && selected.bin === binKey(S);
}
export function canInstallPart(S, selected, car, targetKey = selected?.k) {
  if (!selectionCurrent(S, selected)) return { ok: false, error: 'Part selection changed — tap the part again.' };
  if (targetKey !== selected.k) return { ok: false, error: 'Wrong part type.' };
  if (!car || car.status !== 'ok' || car.disabled) return { ok: false, error: 'Car unavailable.' };
  if (carOnSidequest(S.quests, car.id) || driverOnSidequest(S.quests, car.drv)) return { ok: false, error: 'Car/driver reserved until sidequest completes.' };
  if ((car.p?.[selected.k] || 0) >= selected.t + 1) return { ok: false, error: 'This car already has an equal or better upgrade.' };
  return { ok: true };
}
export function mergeSelectedPart(S, selected, targetIndex, token = selected?.token) {
  if (!selectionCurrent(S, selected, token)) return { ok: false, error: 'Part selection changed — tap again.' };
  const other = S.inv[targetIndex];
  if (!Number.isInteger(targetIndex) || targetIndex === selected.index || !validPart(other)
      || other.k !== selected.k || other.t !== selected.t || other.t >= MAX_TIER) {
    return { ok: false, error: 'Merge needs two matching parts below level 5.' };
  }
  const part = { k: selected.k, t: selected.t + 1 };
  S.inv[targetIndex] = part; S.inv[selected.index] = null;
  S.best = Math.max(S.best || 0, part.t);
  return { ok: true, part };
}
export function installSelectedPart(S, selected, carId, token = selected?.token, targetKey = selected?.k) {
  if (!selectionCurrent(S, selected, token)) return { ok: false, error: 'Part selection changed — tap again.' };
  const car = S.cars.find(c => String(c.id) === String(carId));
  const eligible = canInstallPart(S, selected, car, targetKey);
  if (!eligible.ok) return eligible;
  car.p[selected.k] = selected.t + 1; S.inv[selected.index] = null;
  return { ok: true, car, key: selected.k, level: selected.t + 1 };
}
export function discardSelectedPart(S, selected, token = selected?.token) {
  if (!selectionCurrent(S, selected, token)) return { ok: false, error: 'Part selection changed — tap again.' };
  S.inv[selected.index] = null;
  return { ok: true };
}
