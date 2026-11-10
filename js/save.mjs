import { ECONOMY_V, OLD_ECONOMY_V, LEGACY_CASH_SCALE, START_CASH, MODELS } from './economy.mjs';
import { emptyStash } from './offline-stash.mjs';
import { emptyPoliceState } from './police-quest.mjs';
import { emptyQuestState } from './quests-wallclock.mjs';
import { ensureEcon } from './goals.mjs';
import { START_SLOTS, MAX_SLOTS } from './progression.mjs';
import { ensurePass } from './bagel-pass.mjs';
import { ensureEvents } from './random-events.mjs';
import { ensureAudio } from './sfx.mjs';
import { ensureTokens, earnTokens } from './hot-tokens.mjs';

/** One-time launch gift so every player (new or migrated) can open a first Greasy Bag. */
export const TOKEN_WELCOME_GIFT = 20;

/** R7 economy/pass/events/stats layer version. */
export const PROG_V = 1;
/** Legacy saves had a flat 8-car cap; they keep at least that many garage slots. */
export const LEGACY_SLOT_GRANT = 8;

export const SAVE_KEY = 'hbh2'; // keep key; bump fields inside

export function freshSave(now = Date.now()) {
  return {
    v: ECONOMY_V,
    cash: START_CASH,
    rating: 4,
    cars: [],
    drivers: [],
    apps: [],
    inv: Array(20).fill(null),
    drops: [],
    up: { ads: 0, load: 0, scav: 0, hire: 0, mgr: 0 },
    share: 0,
    owned: false,
    miles: {},
    disputes: [],
    log: [],
    nid: 1,
    t: now,
    tut: 0,
    nextDispute: 90,
    appsAt: 0,
    sound: false,
    st: { play: 0, del: 0, fired: 0, disp: 0, earned: 0, scams: 0 },
    best: 0,
    stash: emptyStash(now),
    police: emptyPoliceState(),
    quests: emptyQuestState(),
    followId: null,
    blueprints: { /* paid part-upgrade unlocks — empty; no live checkout */ owned: {}, storeEnabled: false },
    city: 'Buffalo',
    progV: PROG_V,
    econ: { v: 1, slots: START_SLOTS, boostInv: {}, activeBoost: null, crates: { day: '', bought: 0 }, minutes: [], spent: 0 },
    cosmetics: { owned: [], paint: null, title: null },
    audio: { v: 1, muted: false },
  };
}

/**
 * R7 migration: adds econ (slots, boosts, crates, income ledger), cosmetics, Bagel Pass,
 * monthly events, audio and new lifetime counters. Never removes or rescales progress.
 * Legacy saves keep the old 8-car allowance as garage slots, seed miles driven from
 * saved trip history and count already-claimed sidequests.
 */
export function migrateR7(S, now = Date.now()) {
  const legacy = !Number.isInteger(S.progV) || S.progV < PROG_V;
  ensureEcon(S);
  const live = (S.cars || []).filter((c) => c && c.status !== 'totaled').length;
  if (!Number.isInteger(S.econ.slots)) {
    S.econ.slots = Math.min(MAX_SLOTS, Math.max(START_SLOTS, live, legacy && S._hadLegacyCap ? LEGACY_SLOT_GRANT : 0));
  }
  S.econ.slots = Math.min(MAX_SLOTS, Math.max(S.econ.slots, live));
  if (legacy) {
    if (!(S.st.meters > 0)) S.st.meters = (S.tripHistory || []).reduce((m, t) => m + (Number.isFinite(t?.distanceM) && t.distanceM > 0 ? t.distanceM : 0), 0);
    if (!(S.st.questsClaimed > 0)) S.st.questsClaimed = Object.values(S.quests?.quests || {}).filter((q) => q?.status === 'claimed').length;
    if (!(S.st.carsBought > 0)) S.st.carsBought = (S.cars || []).length;
    if (!(S.st.hires > 0)) S.st.hires = (S.drivers || []).length;
  }
  if (!S.audio) { S.audio = { v: 1, muted: false }; }
  ensureAudio(S);
  ensurePass(S, now);
  ensureEvents(S, now);
  ensureTokens(S);
  earnTokens(S, TOKEN_WELCOME_GIFT, 'welcome-gift', 'launch gift'); // idempotent by tx id
  S.progV = PROG_V;
  delete S._hadLegacyCap;
  return S;
}

function scaleMoneyFields(S, k) {
  S.cash = Math.round((S.cash || 0) * k);
  if (S.st) S.st.earned = Math.round((S.st.earned || 0) * k);
  for (const q of S.disputes || []) if (q.stake) q.stake = Math.round(q.stake * k);
  return S;
}

/** Migrate hbh2 grid saves → economy v3 + Buffalo fields. Never wipe progression. */
export function migrateSave(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object') return migrateR7(freshSave(now), now);
  const S = structuredClone(raw);
  if (!Number.isInteger(S.progV)) S._hadLegacyCap = true;
  const ver = S.v || OLD_ECONOMY_V;

  // Economy rescale once
  if (ver < ECONOMY_V) {
    scaleMoneyFields(S, LEGACY_CASH_SCALE);
    // Remap car model costs aren't stored; keep model index. Cap fantasy hypercar index.
    for (const c of S.cars || []) {
      if (c.m >= MODELS.length) c.m = MODELS.length - 1;
      // Clear grid coords — integrator repositions at HQ
      c.x = c.y = null;
      c.node = null;
      c.wp = [];
      c.route = null;
      if (!c.status) c.status = 'ok';
    }
    S.v = ECONOMY_V;
    S._migratedFrom = ver;
  }

  if (!S.stash) S.stash = emptyStash(S.t || now);
  if (!S.police) S.police = emptyPoliceState();
  if (!S.quests) S.quests = emptyQuestState();
  if (S.quests && !S.quests.carQuest) S.quests.carQuest = {};
  if (!S.blueprints) S.blueprints = { owned: {}, storeEnabled: false };
  if (!S.city) S.city = 'Buffalo';
  // Drop old grid drops (wrong coords)
  if (S._migratedFrom != null || S.drops?.some((d) => d.x != null && d.x < 2000 && !d.osm)) {
    S.drops = [];
  }
  return migrateR7(S, now);
}

export function loadSave() {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY));
    return migrateSave(raw);
  } catch {
    return migrateR7(freshSave());
  }
}

export function writeSave(S) {
  const now=Date.now();
  if(Number.isFinite(now)&&now>=0)S.t=Math.max(Number.isFinite(S.t)?S.t:0,now,Number.isFinite(S.runtime?.at)?S.runtime.at:0);
  localStorage.setItem(SAVE_KEY, JSON.stringify(S));
}
