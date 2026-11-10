/**
 * Hot Tokens (premium currency, earnable in-game) + booster packs with SHOWN odds.
 * Deterministic: a pack roll depends only on (save seed, pack id, roll number), so
 * reloading or double-tapping can't reroll or double-spend.
 */
import { hashSeed } from './comedy.mjs';
import { BOOSTS, COSMETICS } from './goals.mjs';
import { TOKEN_PURCHASES_ENABLED } from './token-store-config.mjs';
import { TURBOS, TURBO_TOKEN_PRICE, grantTurbo } from './turbo.mjs';

/** Buy a turbo directly with Hot Tokens (txId guards double taps). */
export function buyTurboWithTokens(S, turboId, txId) {
  const price = TURBO_TOKEN_PRICE[turboId];
  if (!TURBOS[turboId] || !price) return { ok: false, error: 'Unknown turbo.' };
  const r = spendTokens(S, price, txId);
  if (!r.ok) return r;
  grantTurbo(S, turboId);
  ensureTokens(S).history.unshift({ kind: 'turbo', id: turboId, n: price, tx: txId });
  return { ok: true, def: TURBOS[turboId], balance: r.balance };
}

export const TOKENS_V = 1;
export const TOKEN_EARN = Object.freeze({ dailyTask: 2, weeklyTask: 10, passTier: 3, goal: 5, checkInWeek: 5 });
export const MAX_TOKENS = 1e9;

// Weighted reward tables. weight / sum(weights) = displayed odds.
const R = (id, label, weight, reward, rarity = 'common') => Object.freeze({ id, label, weight, reward: Object.freeze(reward), rarity });
export const PACKS = Object.freeze({
  greasy: Object.freeze({
    id: 'greasy', name: 'Greasy Paper Bag', cost: 10, joke: 'Slightly see-through. Smells like victory and fryer oil.',
    table: Object.freeze([
      R('g-part1', 'Random L1 part', 40, { part: 0 }),
      R('g-part2', 'Random L2 part', 20, { part: 1 }),
      R('g-express', 'Express Bags (½ pickup wait, 20m)', 15, { boost: 'express-bags' }, 'uncommon'),
      R('g-turbo5', 'Turbo ×5 · 1 hour', 12, { turbo: 'x5-1h' }, 'rare'),
      R('g-paint', 'Random paint job', 6, { cosmetic: 'paint' }, 'rare'),
      R('g-tipjar', 'Small cash boost: Tip Jar Glow-Up (+10% pay, 30m)', 3, { boost: 'tip-jar' }, 'rare'),
      R('g-couch', 'Small cash boost: Couch Cushion Cash (+5% pay, 2h)', 3, { boost: 'couch-cash' }, 'rare'),
      R('g-weck', 'Double Cash: Beef on Weck Power Hour (2×, 10m)', 1, { boost: 'beef-weck' }, 'legendary'),
    ]),
  }),
  tailgate: Object.freeze({
    id: 'tailgate', name: 'Tailgate Cooler Pack', cost: 30, joke: 'Contains ice, mysteries and one (1) suspicious hot dog.',
    table: Object.freeze([
      R('t-part2', 'Random L2 part', 28, { part: 1 }),
      R('t-part3', 'Random L3 part', 18, { part: 2 }, 'uncommon'),
      R('t-express', 'Express Bags (½ pickup wait, 20m)', 14, { boost: 'express-bags' }, 'uncommon'),
      R('t-turbo10', 'Turbo ×10 · 1 hour', 12, { turbo: 'x10-1h' }, 'rare'),
      R('t-cosmetic', 'Random paint or title', 10, { cosmetic: 'any' }, 'rare'),
      R('t-vinny', 'Rare driver: Cousin Vinny voucher (next hire free)', 6, { hireVoucher: 1 }, 'epic'),
      R('t-turbo5d', 'Turbo ×5 · 24 hours', 4, { turbo: 'x5-24h' }, 'epic'),
      R('t-couch', 'Small cash boost: Couch Cushion Cash (+5% pay, 2h)', 3, { boost: 'couch-cash' }, 'rare'),
      R('t-tipjar', 'Small cash boost: Tip Jar Glow-Up (+10% pay, 30m)', 2, { boost: 'tip-jar' }, 'rare'),
      R('t-car', 'Rare car: free Muscle Car (+ lot spot if full)', 2, { car: 3 }, 'legendary'),
      R('t-weck', 'Double Cash: Beef on Weck Power Hour (2×, 10m)', 1, { boost: 'beef-weck' }, 'legendary'),
    ]),
  }),
  armored: Object.freeze({
    id: 'armored', name: 'Armored Wing Crate', cost: 90, joke: 'Bulletproof. Sauceproof. Opens with a spork.',
    table: Object.freeze([
      R('a-part3', 'Random L3 part', 26, { part: 2 }, 'uncommon'),
      R('a-part4', 'Random L4 part', 16, { part: 3 }, 'rare'),
      R('a-bundle', 'Bundle: Express Bags + Turbo ×10 · 1 hour', 15, { boosts: ['express-bags'], turbo: 'x10-1h' }, 'rare'),
      R('a-cosmetic', 'Random paint or title', 13, { cosmetic: 'any' }, 'rare'),
      R('a-vinny', 'Rare driver: Cousin Vinny voucher (next hire free)', 10, { hireVoucher: 1 }, 'epic'),
      R('a-turbo25', 'Turbo ×25 · 1 hour', 8, { turbo: 'x25-1h' }, 'epic'),
      R('a-car', 'Rare car: free Sport Coupe (+ lot spot if full)', 6, { car: 4 }, 'legendary'),
      R('a-turbo10d', 'Turbo ×10 · 24 hours', 3, { turbo: 'x10-24h' }, 'legendary'),
      R('a-tipjar', 'Small cash boost: Tip Jar Glow-Up (+10% pay, 30m)', 2, { boost: 'tip-jar' }, 'rare'),
      R('a-turbo25d', 'Turbo ×25 · 24 hours', 1, { turbo: 'x25-24h' }, 'legendary'),
    ]),
  }),
});

export function packOdds(packId) {
  const p = PACKS[packId];
  if (!p) return [];
  const sum = p.table.reduce((s, r) => s + r.weight, 0);
  return p.table.map((r) => ({ id: r.id, label: r.label, rarity: r.rarity, odds: r.weight / sum, pct: Math.round((r.weight / sum) * 1000) / 10 }));
}

export function ensureTokens(S) {
  if (!S.tokens || typeof S.tokens !== 'object' || S.tokens.v !== TOKENS_V) {
    const prev = S.tokens && typeof S.tokens === 'object' ? S.tokens : {};
    S.tokens = { v: TOKENS_V, balance: 0, earned: 0, spent: 0, seed: 0, rolls: 0, tx: [], history: [], hireVouchers: 0, ...prev, v: TOKENS_V };
  }
  const T = S.tokens;
  T.balance = Number.isFinite(T.balance) ? Math.max(0, Math.min(MAX_TOKENS, Math.floor(T.balance))) : 0;
  for (const k of ['earned', 'spent', 'rolls', 'hireVouchers']) T[k] = Number.isFinite(T[k]) ? Math.max(0, Math.floor(T[k])) : 0;
  if (!Number.isInteger(T.seed) || T.seed === 0) T.seed = (hashSeed('hbh-token-seed', S.nid, S.t, (S.drivers || []).length) || 1);
  if (!Array.isArray(T.tx)) T.tx = [];
  if (!Array.isArray(T.history)) T.history = [];
  return T;
}

/** Earn tokens. txId makes a grant idempotent (same id never pays twice). */
export function earnTokens(S, amount, txId = null, reason = '') {
  const T = ensureTokens(S);
  const n = Math.floor(amount);
  if (!Number.isFinite(n) || n <= 0) return { ok: false, error: 'Invalid amount.' };
  if (txId && T.tx.includes(txId)) return { ok: false, duplicate: true, balance: T.balance };
  T.balance = Math.min(MAX_TOKENS, T.balance + n); T.earned += n;
  if (txId) { T.tx.push(txId); T.tx = T.tx.slice(-1000); }
  T.history.unshift({ kind: 'earn', n, reason, tx: txId }); T.history = T.history.slice(0, 30);
  return { ok: true, balance: T.balance };
}

/** Spend tokens atomically. Never goes negative; same txId never spends twice. */
export function spendTokens(S, amount, txId) {
  const T = ensureTokens(S);
  const n = Math.floor(amount);
  if (!Number.isFinite(n) || n <= 0) return { ok: false, error: 'Invalid amount.' };
  if (!txId) return { ok: false, error: 'Missing transaction id.' };
  if (T.tx.includes(txId)) return { ok: false, duplicate: true, error: 'Already processed.' };
  if (T.balance < n) return { ok: false, error: `Need ${n} Hot Tokens (have ${T.balance}).` };
  T.balance -= n; T.spent += n;
  T.tx.push(txId); T.tx = T.tx.slice(-1000);
  return { ok: true, balance: T.balance };
}

/** murmur3 finalizer: spreads sequential-roll hashes so printed odds hold. */
function fmix32(h) {
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return h >>> 0;
}
/** Deterministic pick for roll number `roll`. */
export function rollPack(packId, seed, roll) {
  const p = PACKS[packId];
  if (!p) return null;
  const sum = p.table.reduce((s, r) => s + r.weight, 0);
  const h = fmix32(hashSeed('hbh-pack', packId, seed, roll));
  let x = (h / 4294967296) * sum;
  for (const r of p.table) { if (x < r.weight) return { entry: r, sub: hashSeed('hbh-pack-sub', h) }; x -= r.weight; }
  return { entry: p.table[p.table.length - 1], sub: hashSeed('hbh-pack-sub', h) };
}

const PART_KEYS = ['eng', 'tir', 'bod', 'seat'];

/** Turn a table entry into concrete grant values (stable for the roll). */
export function resolvePackReward(entry, sub, S) {
  const r = entry.reward, out = { label: entry.label, rarity: entry.rarity };
  if (Number.isInteger(r.part)) out.part = { k: PART_KEYS[sub % 4], t: r.part };
  if (r.boost) out.boosts = [r.boost];
  if (r.boosts) out.boosts = [...r.boosts];
  if (r.hireVoucher) out.hireVoucher = r.hireVoucher;
  if (r.turbo) out.turbo = r.turbo;
  if (Number.isInteger(r.car)) out.car = r.car;
  if (r.cosmetic) {
    const pool = Object.values(COSMETICS).filter((c) => r.cosmetic === 'any' || c.kind === r.cosmetic);
    const pick = pool[sub % pool.length];
    if (S?.cosmetics?.owned?.includes(pick.id)) out.dupeRefund = 4; else out.cosmetic = pick.id;
    out.cosmeticName = pick.name;
  }
  return out;
}

/**
 * Open a pack: spend + roll + record in one step. txId (e.g. `pack-<rolls+1>`) guards double taps.
 * Applying the reward to the world is done by the caller via applyPackReward (needs game helpers for cars).
 */
export function openPack(S, packId, txId) {
  const T = ensureTokens(S);
  const p = PACKS[packId];
  if (!p) return { ok: false, error: 'Unknown pack.' };
  const spend = spendTokens(S, p.cost, txId);
  if (!spend.ok) return spend;
  T.rolls += 1;
  const { entry, sub } = rollPack(packId, T.seed, T.rolls);
  const reward = resolvePackReward(entry, sub, S);
  T.history.unshift({ kind: 'pack', packId, roll: T.rolls, id: entry.id, label: entry.label, rarity: entry.rarity, tx: txId });
  T.history = T.history.slice(0, 30);
  return { ok: true, pack: p, entry, reward, balance: T.balance, roll: T.rolls };
}

/** Apply non-car parts of a reward. Returns summary bits; car is handled by the game (needs map placement). */
export function applyPackReward(S, reward) {
  const bits = [];
  S.econ ||= {}; S.econ.boostInv ||= {};
  if (reward.part) {
    const slot = (S.inv || []).indexOf(null);
    if (slot >= 0) { S.inv[slot] = { ...reward.part }; S.best = Math.max(S.best || 0, reward.part.t); bits.push(`L${reward.part.t + 1} part`); }
    else { earnTokens(S, 2 + reward.part.t * 2, null, 'bin full refund'); bits.push(`bin full → ${2 + reward.part.t * 2} tokens back`); }
  }
  for (const b of reward.boosts || []) if (BOOSTS[b]) { S.econ.boostInv[b] = (S.econ.boostInv[b] || 0) + 1; bits.push(BOOSTS[b].name); }
  if (reward.turbo && grantTurbo(S, reward.turbo)) bits.push(TURBOS[reward.turbo].name);
  if (reward.hireVoucher) { ensureTokens(S).hireVouchers += reward.hireVoucher; bits.push('Cousin Vinny voucher (next hire free)'); }
  if (reward.cosmetic) { S.cosmetics ||= { owned: [], paint: null, title: null }; if (!S.cosmetics.owned.includes(reward.cosmetic)) S.cosmetics.owned.push(reward.cosmetic); bits.push(reward.cosmeticName); }
  if (reward.dupeRefund) { earnTokens(S, reward.dupeRefund, null, 'duplicate cosmetic'); bits.push(`duplicate ${reward.cosmeticName} → ${reward.dupeRefund} tokens`); }
  return bits;
}

/** Future server-verified purchase credit. Refuses while purchases are disabled. */
export function creditVerifiedPurchase(S, receipt, { enabled = TOKEN_PURCHASES_ENABLED, verify = null } = {}) {
  if (!enabled) return { ok: false, error: 'Purchases are disabled (coming soon).' };
  // A future server must supply `verify` (checks a server-signed receipt). No verifier → no credit.
  if (typeof verify !== 'function') return { ok: false, error: 'No server verifier configured.' };
  if (!receipt?.id || !receipt?.signature || !(Number.isInteger(receipt.tokens) && receipt.tokens > 0) || verify(receipt) !== true) return { ok: false, error: 'Unverified receipt.' };
  return earnTokens(S, receipt.tokens, 'purchase-' + receipt.id, 'verified purchase');
}
