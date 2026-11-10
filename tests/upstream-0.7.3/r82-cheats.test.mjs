// R8.2 dev cheats: minimal smoke (hash check, lock, cheated flag).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CHEAT_KDF, derive, checkPassphrase, applyCheat, isUnlocked, rememberUnlock, leaderboardEligible, accountAllowsCheats } from '../../js/dev-cheats.mjs';
import { freshSave, migrateSave } from '../../js/save.mjs';

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

test('cheats: PBKDF2 hash check, locked without unlock, cheated flag sticks', async () => {
  assert.equal(await checkPassphrase('definitely-not-it'), false);
  assert.equal(await checkPassphrase(''), false);
  const kdf = { ...CHEAT_KDF, iter: 1000, digest: await derive('open sesame', CHEAT_KDF.salt, 1000) };
  assert.equal(await checkPassphrase('open sesame', kdf), true);
  assert.equal(await checkPassphrase('open sesame!', kdf), false);
  const src = readFileSync(new URL('../../../js/dev-cheats.mjs', import.meta.url), 'utf8');
  assert.match(CHEAT_KDF.digest, /^[0-9a-f]{64}$/); assert.ok(CHEAT_KDF.iter >= 100000 && src.includes(CHEAT_KDF.digest));
  const st = mem(); assert.equal(isUnlocked(st), false); rememberUnlock(st); assert.equal(isUnlocked(st), true);
  const S = migrateSave(freshSave(Date.UTC(2026, 10, 10)), Date.UTC(2026, 10, 10)), cash = S.cash;
  assert.equal(applyCheat(S, 'cash', { amount: 1e6 }).ok, false); // no unlock → nothing happens
  assert.equal(S.cash, cash); assert.ok(!S.cheated); assert.ok(leaderboardEligible(S));
  assert.ok(applyCheat(S, 'cash', { amount: 1e6 }, { unlocked: true }).ok);
  assert.equal(S.cash, cash + 1e6); assert.equal(S.cheated, true); assert.equal(leaderboardEligible(S), false);
  const R = migrateSave(JSON.parse(JSON.stringify(S))); assert.equal(R.cheated, true); // survives save/load
  assert.equal(await accountAllowsCheats({ account: { required: true, endpoint: '/x', flag: 'devCheats' }, fetch: async () => ({ ok: true, json: async () => ({}) }) }), false);
  assert.equal(await accountAllowsCheats({ account: { required: true, endpoint: '/x', flag: 'devCheats' }, fetch: async () => ({ ok: true, json: async () => ({ devCheats: true }) }) }), true);
});
