/** Ghetto mechanic shop: gated grades + cheap fleet-wide passives. DOM-free logic. */
export const SHOP_VERSION = 1;
export const PASSIVE_MAX = 10;

/** Display stage N means car.stage === N-1. Stage 3 cars are car.stage >= 2. */
export const SHOP_GRADES = Object.freeze([
  Object.freeze({ grade: 1, cost: 10000, needCars: 5, needStage: 0, needCount: 0, label: 'Grade 1 · Duct-Tape Patio', maintBonus: 0.15, duraBonus: 0.10, blurb: 'A lean-to, a tire fire, and a socket set that bites.' }),
  Object.freeze({ grade: 2, cost: 300000, needCars: 0, needStage: 3, needCount: 10, label: 'Grade 2 · Cinder-Block Palace', maintBonus: 0.35, duraBonus: 0.25, blurb: 'We added a roof. It is a tarp. The tarp has tenure.' }),
  Object.freeze({ grade: 3, cost: 8000000, needCars: 0, needStage: 4, needCount: 25, label: 'Grade 3 · Oil-Drum Cathedral', maintBonus: 0.60, duraBonus: 0.45, blurb: 'Hydraulic lift made of hope and two milk crates.' }),
  Object.freeze({ grade: 4, cost: 150000000, needCars: 0, needStage: 5, needCount: 40, label: 'Grade 4 · Tire-Fire Institute', maintBonus: 1.00, duraBonus: 0.75, blurb: 'Almost a real shop. The raccoon is the shop steward.' }),
]);

export const PASSIVES = Object.freeze({
  maint: Object.freeze({ key: 'maintLevel', name: 'Faster wrenches', blurb: 'Fleet repair/service finishes sooner.', baseCost: 400, growth: 1.62, perLevel: 0.08 }),
  dura: Object.freeze({ key: 'duraLevel', name: 'Duct-tape armor', blurb: 'Cars wear down slower and shrug off more cartoon damage.', baseCost: 500, growth: 1.65, perLevel: 0.06 }),
});

export const BASE_SERVICE_MS = 45000;
export const BASE_WEAR_PER_TRIP = 0.18;

export function ensureShop(S) {
  if (!S.shop || S.shop.v !== SHOP_VERSION) {
    const prev = S.shop && typeof S.shop === 'object' ? S.shop : {};
    S.shop = {
      v: SHOP_VERSION,
      grade: Number.isInteger(prev.grade) ? prev.grade : 0,
      maintLevel: Number.isInteger(prev.maintLevel) ? prev.maintLevel : 0,
      duraLevel: Number.isInteger(prev.duraLevel) ? prev.duraLevel : 0,
    };
  }
  S.shop.grade = Math.max(0, Math.min(SHOP_GRADES.length, S.shop.grade | 0));
  S.shop.maintLevel = Math.max(0, Math.min(PASSIVE_MAX, S.shop.maintLevel | 0));
  S.shop.duraLevel = Math.max(0, Math.min(PASSIVE_MAX, S.shop.duraLevel | 0));
  return S.shop;
}

export function displayStage(car) {
  return (car?.stage | 0) + 1;
}

export function countCars(S, pred = () => true) {
  return (S.cars || []).filter((c) => c && c.status !== 'totaled' && pred(c)).length;
}

export function countCarsAtDisplayStage(S, displayMin) {
  return countCars(S, (c) => displayStage(c) >= displayMin);
}

export function gradeDef(grade) {
  return SHOP_GRADES.find((g) => g.grade === grade) || null;
}

export function nextGradeDef(S) {
  const shop = ensureShop(S);
  return gradeDef(shop.grade + 1);
}

export function fleetMeetsGrade(S, grade) {
  const def = gradeDef(grade);
  if (!def) return false;
  if (def.needCars && countCars(S) < def.needCars) return false;
  if (def.needCount && countCarsAtDisplayStage(S, def.needStage) < def.needCount) return false;
  return true;
}

export function gradeUnlockBlocker(S, grade) {
  const def = gradeDef(grade);
  if (!def) return 'No further shop grades.';
  const shop = ensureShop(S);
  if (shop.grade < grade - 1) return `Unlock ${gradeDef(grade - 1).label} first.`;
  if (shop.grade >= grade) return 'Already owned.';
  if (def.needCars && countCars(S) < def.needCars) {
    return `Need ${def.needCars} cars in the fleet (have ${countCars(S)}).`;
  }
  if (def.needCount) {
    const have = countCarsAtDisplayStage(S, def.needStage);
    return have < def.needCount
      ? `Need ${def.needCount} Stage ${def.needStage} cars (have ${have}).`
      : null;
  }
  return null;
}

export function canUnlockShopGrade(S, grade = (S.shop?.grade || 0) + 1) {
  const def = gradeDef(grade);
  if (!def) return { ok: false, error: 'No further shop grades.' };
  const shop = ensureShop(S);
  if (shop.grade !== grade - 1) return { ok: false, error: gradeUnlockBlocker(S, grade) };
  const blocker = gradeUnlockBlocker(S, grade);
  if (blocker) return { ok: false, error: blocker };
  if ((S.cash || 0) < def.cost) return { ok: false, error: `Need $${def.cost.toLocaleString('en-US')}.`, cost: def.cost };
  return { ok: true, cost: def.cost, def };
}

export function unlockShopGrade(S) {
  const next = (ensureShop(S).grade || 0) + 1;
  const gate = canUnlockShopGrade(S, next);
  if (!gate.ok) return gate;
  S.cash -= gate.cost;
  S.shop.grade = next;
  return { ok: true, grade: next, cost: gate.cost, def: gate.def };
}

export function passiveCost(kind, level) {
  const p = PASSIVES[kind];
  if (!p) return Infinity;
  return Math.floor(p.baseCost * Math.pow(p.growth, level));
}

export function canBuyPassive(S, kind) {
  const p = PASSIVES[kind];
  if (!p) return { ok: false, error: 'Unknown upgrade.' };
  const shop = ensureShop(S);
  if (shop.grade < 1) return { ok: false, error: 'Open the Grade 1 shop first.' };
  const level = shop[p.key] || 0;
  if (level >= PASSIVE_MAX) return { ok: false, error: 'Maxed.' };
  const cost = passiveCost(kind, level);
  if ((S.cash || 0) < cost) return { ok: false, error: `Need $${cost.toLocaleString('en-US')}.`, cost };
  return { ok: true, cost, level };
}

export function buyPassive(S, kind) {
  const gate = canBuyPassive(S, kind);
  if (!gate.ok) return gate;
  const p = PASSIVES[kind];
  S.cash -= gate.cost;
  S.shop[p.key] = gate.level + 1;
  return { ok: true, kind, level: S.shop[p.key], cost: gate.cost };
}

export function maintenanceSpeedMul(S) {
  const shop = ensureShop(S);
  const grade = gradeDef(shop.grade);
  return 1 + (grade?.maintBonus || 0) + (shop.maintLevel || 0) * PASSIVES.maint.perLevel;
}

export function durabilityMul(S) {
  const shop = ensureShop(S);
  const grade = gradeDef(shop.grade);
  return 1 + (grade?.duraBonus || 0) + (shop.duraLevel || 0) * PASSIVES.dura.perLevel;
}

/** >1 means faster service (shorter duration). */
export function serviceDurationMs(S, car) {
  const body = 1 - 0.04 * Math.min(5, car?.p?.bod || 0);
  return Math.max(8000, Math.round(BASE_SERVICE_MS * body / maintenanceSpeedMul(S)));
}

/** Wear gained on a finished trip, 0–1. Higher durability = less wear. */
export function wearPerTrip(S, car) {
  const model = 1 + 0.08 * (car?.m || 0);
  return Math.max(0.02, BASE_WEAR_PER_TRIP * model / durabilityMul(S));
}

/** Multiplier on incident chance; lower is better. */
export function incidentChanceFactor(S) {
  return 1 / durabilityMul(S);
}

/** Multiplier on per-trip maintenance cost; lower is better. */
export function maintCostFactor(S) {
  return 1 / Math.sqrt(durabilityMul(S));
}

export function applyTripWear(S, c) {
  if (!c) return 0;
  c.wear = Math.max(0, Math.min(1, (c.wear || 0) + wearPerTrip(S, c)));
  return c.wear;
}

export function sendToService(S, c, now, reason = 'wear') {
  if (!c || c.status === 'totaled' || c.status === 'impounded') return false;
  if (!Number.isFinite(now)) return false;
  c.status = 'servicing';
  c.serviceUntil = now + serviceDurationMs(S, c);
  c.serviceReason = reason;
  c.st = 'idle';
  c.wp = [];
  c.carry = false;
  return true;
}

export function tickService(S, now) {
  if (!Number.isFinite(now)) return [];
  ensureShop(S);
  const done = [];
  for (const c of S.cars || []) {
    if (c.status !== 'servicing') continue;
    if (now >= (c.serviceUntil || 0)) {
      // R7: stage certification and dealer delivery reuse the shop timer.
      if (Number.isInteger(c.pendingStage) && c.pendingStage > (c.stage | 0)) c.stage = c.pendingStage;
      c.finishedReason = c.serviceReason || 'wear';
      delete c.pendingStage;
      c.status = 'ok';
      c.wear = Math.min(c.wear || 0, 0.12);
      c.serviceUntil = 0;
      c.serviceReason = null;
      c.st = 'idle';
      c.wp = [];
      done.push(c);
    }
  }
  return done;
}

/** Cheap layered clip-art of a run-down garage. No 3D, no photos. */
export function renderShopSvg(S, { width = 360, height = 150 } = {}) {
  const shop = ensureShop(S);
  const fire = shop.grade >= 1;
  const roof = shop.grade >= 2;
  const lift = shop.grade >= 3;
  const neon = shop.grade >= 4;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 360 150" role="img" aria-label="Run-down mechanic shop, grade ${shop.grade}">
    <rect width="360" height="150" fill="#6b7a6a"/>
    <rect y="110" width="360" height="40" fill="#5a5348"/>
    <path d="M0 110 L40 90 L80 112 L140 86 L200 114 L260 88 L360 110 V150 H0Z" fill="#6e6658"/>
    ${[20, 70, 130, 200, 270, 330].map((x, i) => `<rect x="${x}" y="${100 - (i % 3) * 8}" width="18" height="14" fill="#7d7a72" stroke="#3f3b36"/>`).join('')}
    <g transform="translate(40 38)">
      <rect x="8" y="28" width="210" height="74" fill="#7a5a3a" stroke="#3a2a1a" stroke-width="3"/>
      <rect x="18" y="44" width="70" height="50" fill="#2b241c"/>
      <rect x="100" y="48" width="50" height="28" fill="#6f8fa0" stroke="#2a2a2a"/>
      <path d="M0 28 H226 L200 8 H30 Z" fill="${roof ? '#6a3b33' : '#8a6a3a'}" stroke="#3a2a1a"/>
      ${roof ? '' : '<path d="M40 8 L70 28" stroke="#c2a06a" stroke-width="6"/>'}
      <path d="M210 18 l30 16 v68 h-30" fill="#5c4030" stroke="#3a2a1a"/>
      <rect x="226" y="40" width="8" height="50" fill="#9aa0a6"/>
    </g>
    <g transform="translate(16 96)">
      <rect width="26" height="16" fill="#5d6b57" stroke="#2d332c"/>
      <rect y="16" width="26" height="16" fill="#6a7862" stroke="#2d332c"/>
      <rect x="26" width="26" height="16" fill="#6a7862" stroke="#2d332c"/>
      <rect x="26" y="16" width="26" height="16" fill="#5d6b57" stroke="#2d332c"/>
    </g>
    ${fire ? `<g transform="translate(280 86)">
      <ellipse cx="24" cy="36" rx="28" ry="10" fill="#2f2a24"/>
      <circle cx="10" cy="28" r="10" fill="#2a241c"/><circle cx="34" cy="26" r="12" fill="#2a241c"/><circle cx="22" cy="22" r="9" fill="#2a241c"/>
      <path d="M12 22 Q18 0 24 16 Q30 -4 36 20 Q28 8 22 24Z" fill="#e36b2d"/>
      <path d="M18 22 Q24 6 28 20" fill="#f7d56a"/>
    </g>` : ''}
    ${lift ? `<g transform="translate(150 70)"><rect x="0" y="20" width="70" height="6" fill="#9aa3a8"/><rect x="8" y="8" width="6" height="28" fill="#6d757a"/><rect x="56" y="8" width="6" height="28" fill="#6d757a"/><rect x="12" y="0" width="46" height="10" fill="#c45c4a" stroke="#3a2a1a"/></g>` : ''}
    ${neon ? `<text x="60" y="36" fill="#ffd23f" font-size="14" font-family="sans-serif">OPEN-ISH</text>` : '<text x="60" y="36" fill="#f3e2c1" font-size="12" font-family="sans-serif">MECHANIC (sort of)</text>'}
    <path d="M250 120 q20 0 20 -16" fill="none" stroke="#c9b08a" stroke-width="4"/>
    <circle cx="268" cy="104" r="3" fill="#c9b08a"/>
    <text x="10" y="144" fill="#f5ead2" font-size="11">${shop.grade ? gradeDef(shop.grade).label : 'No shop yet — just a tire and a dream.'}</text>
  </svg>`;
}
