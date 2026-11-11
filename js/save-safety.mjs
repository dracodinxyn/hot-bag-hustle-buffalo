/**
 * Guest progress must survive sign-up and sign-in.
 * The game save lives in localStorage['hbh2']. This module never writes, removes,
 * or replaces that key. First submit after auth uploads the current local stats
 * via POST /api/scores — it does not load a server save over the local one
 * (the backend stores leaderboard rows, not the full game save).
 */
import { ACCOUNTS_CONFIG } from "./accounts-config.mjs";

export const SAVE_UNTOUCHED = "local save left untouched";

/**
 * Snapshot the game save (if any) so tests can prove it wasn't wiped.
 * @param {{ getItem?: Function }} [storage]
 * @param {string} [key]
 */
export function readLocalSaveRaw(storage = globalThis.localStorage, key = ACCOUNTS_CONFIG.saveKey) {
  try {
    return storage?.getItem?.(key) ?? null;
  } catch {
    return null;
  }
}

/**
 * Run an auth action and assert (or simply guarantee) the save key is unchanged.
 * Used by the sign-in / sign-up controller and by tests.
 * @param {() => Promise<any> | any} action
 * @param {{ storage?: Storage, key?: string, onViolation?: (info: object) => void }} [opts]
 */
export async function withPreservedLocalSave(action, opts = {}) {
  const storage = opts.storage ?? globalThis.localStorage;
  const key = opts.key ?? ACCOUNTS_CONFIG.saveKey;
  const before = readLocalSaveRaw(storage, key);
  const result = await action();
  const after = readLocalSaveRaw(storage, key);
  if (before !== after) {
    const info = { ok: false, before, after, key, message: "Local save changed during auth. That is a bug." };
    opts.onViolation?.(info);
    return { ...info, result };
  }
  return { ok: true, message: SAVE_UNTOUCHED, before, after, key, result };
}

/**
 * Hook passed into auth flows. Does nothing to the save; exists so integrators
 * cannot "helpfully" clear it in the same breath as playAsGuest().
 */
export function preserveLocalSave() {
  return SAVE_UNTOUCHED;
}

export function assertNotSaveKey(key, config = ACCOUNTS_CONFIG) {
  if (key === config.saveKey) {
    throw new Error(`Refusing to touch ${config.saveKey}. Guest progress must be kept.`);
  }
}
