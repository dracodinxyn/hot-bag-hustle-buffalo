/**
 * Random Events with a monthly rotation. DATA-DRIVEN: to ship next month's set, add an
 * entry to EVENT_CALENDAR (by month number 1–12, repeats yearly) or EVENT_OVERRIDES
 * (by 'YYYY-MM', one-off). Nothing else needs to change.
 *
 * Effects are bounded on purpose: a temporary trip-pay multiplier, a one-shot cash
 * windfall/fine sized in "minutes of current income" (capped), and/or Bagel Pass XP.
 * They never touch road speeds, speed limits, routing or the real-time rules.
 */
import { hashSeed } from './comedy.mjs';
import { flavorEvents } from './buffalo-flavor.mjs';

export const EVENTS_V = 1;
export const EVENT_MIN_GAP_MS = 25 * 60e3;
export const EVENT_MAX_GAP_MS = 55 * 60e3;
export const EVENT_CASH_CAP = 25000; // one-shot |cash| never exceeds this
export const EVENT_FINE_CAP = 5000;  // fines are smaller than windfalls
export const MONTHLY_WEIGHT = 3;     // monthly events are 3× likelier than evergreen ones

const E = (id, title, text, fx = {}) => Object.freeze({ id, title, text, payMul: fx.payMul ?? 1, cashMin: fx.cashMin ?? 0, xp: fx.xp ?? 0, mins: fx.mins ?? 20 });

/** Always-possible events (any month). */
export const EVERGREEN_EVENTS = Object.freeze([
  E('pothole-kraken', 'Pothole Kraken Sighted', 'A pothole on Main St swallowed a hubcap, a shopping cart and a guy’s whole Tuesday. Repairs billed to you somehow.', { cashMin: -6, mins: 1 }),
  E('raccoon-union', 'Raccoon Union Strike', 'The raccoons behind HQ unionized. Demands: one (1) rotisserie chicken. Drivers distracted, pay -10%.', { payMul: 0.9, mins: 15 }),
  E('found-twenty', 'Found $20 In A Jacket', 'Sal found cash in a jacket from 2003. Also found the year 2003. Windfall!', { cashMin: 10, mins: 1 }),
  E('viral-tiktok', 'Driver Went Viral', 'A driver sang the entire order back to a customer. 2 million views. Orders up 30%.', { payMul: 1.3, mins: 20, xp: 25 }),
  E('cone-migration', 'Traffic Cone Migration', 'Orange cones seen walking north for the season. Nobody questions it. Tips up 15%.', { payMul: 1.15, mins: 25 }),
  E('wrong-sauce', 'Wrong Sauce Incident', 'Someone put ranch on wings. The city has questions. Refunds issued.', { cashMin: -4, mins: 1 }),
  E('gas-station-sushi', 'Gas Station Sushi Day', 'Three drivers ate gas station sushi. Morale: chaotic. Speed: unchanged (legally). Pay -5%.', { payMul: 0.95, mins: 15 }),
  E('mystery-pallet', 'Mystery Pallet Auction', 'You bid on a pallet. It was 400 rubber ducks. Sold them to a car wash. Profit!', { cashMin: 12, mins: 1, xp: 20 }),
  E('psychic-dispatcher', 'Dispatcher Claims Psychic Powers', 'Dispatcher Brenda “sees orders before they happen.” Weirdly, orders up 20%.', { payMul: 1.2, mins: 20 }),
  E('horn-chorus', 'Accidental Horn Chorus', 'Six of your cars honked the Bills Shout Song at a red light. Tips up 10%. Noise complaints up 400%.', { payMul: 1.1, mins: 15, xp: 15 }),
]);

/** Monthly sets, keyed 1 (January) … 12 (December). Rotate in automatically each month. */
export const EVENT_CALENDAR = Object.freeze({
  1: Object.freeze([
    E('jan-lake-effect', 'Lake-Effect Snow Band Parks On HQ', 'Seven feet on Elmwood, sunshine in Amherst. Hazard pay! Trip pay +35%.', { payMul: 1.35, mins: 30 }),
    E('jan-polar-plunge', 'Driver Did The Polar Plunge', 'A driver jumped in the lake “for charity.” Still blue. Customers tipped out of pity.', { cashMin: 8, mins: 1, xp: 20 }),
    E('jan-resolution', 'New Year’s Salad Resolution', 'Everyone ordered salads for 72 hours. Salads tip like they hate joy. Pay -10%.', { payMul: 0.9, mins: 20 }),
    E('jan-snowplow-name', 'Snowplow Naming Contest', 'You entered “Plowy McPlowface.” It lost to “Sir Salts-a-Lot.” Consolation prize!', { cashMin: 6, mins: 1, xp: 30 }),
  ]),
  2: Object.freeze([
    E('feb-wing-shortage', 'Great Wing Shortage', 'A wing shortage hit the 716. Grown adults weeping in parking lots. Surge pricing +40%.', { payMul: 1.4, mins: 20 }),
    E('feb-valentine', 'Valentine’s Panic Orders', 'Every man in Erie County remembered at 6:42 PM. Flowers and wings. Pay +25%.', { payMul: 1.25, mins: 25, xp: 20 }),
    E('feb-groundhog', 'Local Groundhog Unionized', 'The groundhog saw its shadow and filed a workers’ comp claim. Six more weeks of winter. Pay +10%.', { payMul: 1.1, mins: 20 }),
  ]),
  3: Object.freeze([
    E('mar-parade', 'St. Paddy’s Parade Gridlock', 'Delaware Ave is 40% bagpipes. Drivers hand-deliver soda bread. Tips up 30%.', { payMul: 1.3, mins: 25, xp: 20 }),
    E('mar-melt', 'The Great Melt', 'Snowbanks melted and revealed four lost cars and a 2011 pizza. You claimed the pizza (no).', { cashMin: 7, mins: 1 }),
    E('mar-madness', 'Bracket Meltdown', 'Office pools exploded. Everyone ordered stress nachos. Pay +20%.', { payMul: 1.2, mins: 20 }),
  ]),
  4: Object.freeze([
    E('apr-dyngus', 'Dyngus Day Squirt-Gun Ambush', 'Drivers got squirt-gunned and tapped with willow branches on the East Side. Pierogi demand +35%.', { payMul: 1.35, mins: 25, xp: 25 }),
    E('apr-fools', 'April Fools Fake Order Wave', 'Somebody ordered 80 pizzas to City Hall. City Hall paid. Nobody knows why.', { cashMin: 9, mins: 1 }),
    E('apr-pothole-season', 'Pothole Season Opener', 'The potholes are back and hungrier. Suspension repairs billed.', { cashMin: -5, mins: 1 }),
  ]),
  5: Object.freeze([
    E('may-marathon', 'Marathon Route Confusion', 'Your driver accidentally finished the marathon. Got a medal. Customer still wants fries. Pay +15%.', { payMul: 1.15, mins: 20, xp: 20 }),
    E('may-patio', 'First Patio Day', 'It hit 61°F. Everyone is in shorts. Everyone is ordering. Pay +30%.', { payMul: 1.3, mins: 25 }),
    E('may-geese', 'Goose Gang Patrol', 'Canada geese took over the HQ lot. One bit Sal. Sal bit back. Pay -10%.', { payMul: 0.9, mins: 15 }),
  ]),
  6: Object.freeze([
    E('jun-art-fest', 'Art Festival Detours', 'A driver’s car was mistaken for a sculpture and sold for $400. We bought it back for $300.', { cashMin: 5, mins: 1, xp: 25 }),
    E('jun-canal-boat', 'Canal Boat Mix-Up', 'A rider asked to go to the Erie Canal. Driver took it literally. Rider loved it. Tips +25%.', { payMul: 1.25, mins: 20 }),
    E('jun-mayfly', 'Bug Windshield Apocalypse', 'Lake bugs coat every windshield. Wiper fluid budget obliterated.', { cashMin: -4, mins: 1 }),
  ]),
  7: Object.freeze([
    E('jul-taste', 'Taste Of Everything Festival', 'Downtown is one big food tent. Delivery drivers become heroes. Pay +40%.', { payMul: 1.4, mins: 25, xp: 25 }),
    E('jul-fireworks', 'Canalside Fireworks Spook', 'Fireworks scared a driver into a 14-point turn. Customers applauded. Tips +20%.', { payMul: 1.2, mins: 20 }),
    E('jul-heat', 'Heat Wave (75°F)', 'Buffalonians declared a heat emergency at 75°F. Ice cream orders melted mid-route. Pay -10%.', { payMul: 0.9, mins: 15 }),
  ]),
  8: Object.freeze([
    E('aug-county-fair', 'County Fair Fried Butter', 'A driver ate fried butter on a stick and achieved enlightenment. Delivers 20% more efficiently (spiritually). Pay +20%.', { payMul: 1.2, mins: 25, xp: 20 }),
    E('aug-training-camp', 'Training Camp Fever', 'Every customer is suddenly a football analyst. Tips +25% if you agree with them.', { payMul: 1.25, mins: 20 }),
    E('aug-construction', 'Orange Barrel Bloom', 'Construction season peaks. Barrels everywhere. One barrel asked for a job.', { cashMin: -3, mins: 1 }),
  ]),
  9: Object.freeze([
    E('sep-wing-fest', 'Wing Festival Weekend', 'The wing festival is ON. Blue cheese flows like a river. Pay +50%.', { payMul: 1.5, mins: 25, xp: 30 }),
    E('sep-opener', 'Season Opener Tailgate Rush', 'Orchard Park smells like grill smoke and optimism. Orders +35%.', { payMul: 1.35, mins: 25 }),
    E('sep-table', 'Folding Table Casualty Report', 'A driver delivered a folding table. It was immediately jumped through. Customer tipped double.', { cashMin: 8, mins: 1, xp: 15 }),
  ]),
  10: Object.freeze([
    E('oct-haunted', 'Haunted Delivery Address', 'Order to a “haunted” house. The ghost tipped in 1974 quarters. Still counts.', { cashMin: 7, mins: 1, xp: 25 }),
    E('oct-pumpkin', 'Pumpkin Spice Overdose', 'Everything is pumpkin. The wings are pumpkin. Customers furious but hungry. Pay +20%.', { payMul: 1.2, mins: 20 }),
    E('oct-first-flake', 'First Flake Freakout', 'One snowflake fell. The entire city bought milk, bread and 40 wings. Pay +30%.', { payMul: 1.3, mins: 20 }),
  ]),
  11: Object.freeze([
    E('nov-turkey-trot', 'Turkey Trot Road Closures', 'Ten thousand people in turkey costumes are jogging down Delaware. Drivers rerouted, tips +25% out of sympathy.', { payMul: 1.25, mins: 25, xp: 25 }),
    E('nov-thanksgiving', 'Thanksgiving Disaster Orders', 'Somebody deep-fried a frozen turkey in Tonawanda. Emergency backup dinners! Pay +40%.', { payMul: 1.4, mins: 20 }),
    E('nov-snowvember', 'Snowvember Flashback', 'Old-timers telling the 2014 story again. Everyone panic-orders. Pay +30%.', { payMul: 1.3, mins: 25 }),
    E('nov-leaf-pile', 'Leaf Pile Ate A Hatchback', 'A hatchback vanished into a leaf pile on Parkside. Found it. Detailing bill attached.', { cashMin: -5, mins: 1 }),
  ]),
  12: Object.freeze([
    E('dec-lights', 'Holiday Light Gridlock', 'Everyone is driving 3 mph to look at a house with 400,000 lights. Pay +20% (the vibes).', { payMul: 1.2, mins: 25, xp: 20 }),
    E('dec-cookie', 'Cookie Exchange Arms Race', 'Office cookie exchanges escalated to catering. Drivers fueled by sugar. Pay +30%.', { payMul: 1.3, mins: 20 }),
    E('dec-santa', 'Mall Santa Hired As Driver', 'A mall Santa did a shift. Every customer told him what they want. Tips +35%.', { payMul: 1.35, mins: 20, xp: 25 }),
    E('dec-salt-truck', 'Salt Truck Friendly Fire', 'A salt truck blasted your whole lot. Cars now pre-seasoned. Car wash bill.', { cashMin: -4, mins: 1 }),
  ]),
});

/** One-off sets for a specific month, e.g. '2026-12': [E(...)] — merged ahead of the yearly set. */
export const EVENT_OVERRIDES = Object.freeze({
  '2026-11': Object.freeze([
    E('nov26-pass-launch', 'Bagel Pass Launch Party', 'Season 1 of the Bagel Pass dropped. Sal ate the display bagel. Launch-week XP bonus!', { payMul: 1.1, mins: 30, xp: 60 }),
  ]),
});

const NY_PARTS = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23' });
export function nyParts(now) {
  const p = Object.fromEntries(NY_PARTS.formatToParts(new Date(now)).map((x) => [x.type, x.value]));
  return { year: +p.year, month: +p.month, day: +p.day, hour: +p.hour };
}
export function monthKey(now) {
  const { year, month } = nyParts(now);
  return `${year}-${String(month).padStart(2, '0')}`;
}

/** Every event eligible in the NY calendar month containing `now`, monthly first. */
export function eventsForMonth(now) {
  const { month } = nyParts(now);
  const flav = flavorEvents();
  const monthly = [...(EVENT_OVERRIDES[monthKey(now)] || []), ...(EVENT_CALENDAR[month] || []), ...flav.filter((e) => e.month === month)];
  const evergreen = [...EVERGREEN_EVENTS, ...flav.filter((e) => !e.month)];
  return { monthly, evergreen, month, key: monthKey(now) };
}

/** Deterministic weighted pick for (now, seq): monthly events weighted MONTHLY_WEIGHT. */
export function pickEvent(now, seq = 0, avoidId = null) {
  const { monthly, evergreen } = eventsForMonth(now);
  const bag = [];
  for (const e of monthly) for (let i = 0; i < MONTHLY_WEIGHT; i++) bag.push(e);
  for (const e of evergreen) bag.push(e);
  const filtered = bag.filter((e) => e.id !== avoidId);
  const pool = filtered.length ? filtered : bag;
  return pool[hashSeed('hbh-event', monthKey(now), seq) % pool.length];
}

export function emptyEvents(now = 0) {
  return { v: EVENTS_V, seq: 0, active: null, nextAt: (Number.isFinite(now) ? now : 0) + 3 * 60e3, history: [] };
}
export function ensureEvents(S, now = 0) {
  if (!S.events || S.events.v !== EVENTS_V) S.events = emptyEvents(now);
  if (!Array.isArray(S.events.history)) S.events.history = [];
  if (!Number.isFinite(S.events.nextAt)) S.events.nextAt = now + 3 * 60e3;
  return S.events;
}
export function findEvent(id) {
  for (const list of [EVERGREEN_EVENTS, ...Object.values(EVENT_CALENDAR), ...Object.values(EVENT_OVERRIDES), flavorEvents()]) {
    const e = list.find((x) => x.id === id);
    if (e) return e;
  }
  return null;
}

/** Trip-pay multiplier at time `at` from the active event window [from, until). */
export function eventPayMul(S, at) {
  const a = S?.events?.active;
  if (!a || !Number.isFinite(a.from) || !Number.isFinite(a.until) || !(at >= a.from && at < a.until)) return 1;
  return Number.isFinite(a.payMul) && a.payMul > 0 ? a.payMul : 1;
}
export function activeEvent(S, now) {
  const a = S?.events?.active;
  return a && now >= a.from && now < a.until ? a : null;
}

/** One-shot cash for an event, sized by current $/min and capped. */
export function eventCash(def, ratePerMin) {
  if (!def?.cashMin) return 0;
  const raw = Math.max(50, ratePerMin || 0) * def.cashMin;
  return def.cashMin > 0 ? Math.round(Math.min(EVENT_CASH_CAP, raw)) : -Math.round(Math.min(EVENT_FINE_CAP, Math.abs(raw)));
}

/**
 * Roll the next event when due (online only; absence is never back-filled).
 * Returns { started, cash, xp } or null. Cash never drops S.cash below 0.
 */
export function tickEvents(S, now, { ratePerMin = 0, hasFleet = true } = {}) {
  if (!Number.isFinite(now)) return null;
  const ev = ensureEvents(S, now);
  if (ev.active && now >= ev.active.until) ev.active = null;
  if (ev.active || now < ev.nextAt) return null;
  if (!hasFleet) { ev.nextAt = now + EVENT_MIN_GAP_MS; return null; }
  ev.seq = (ev.seq || 0) + 1;
  const def = pickEvent(now, ev.seq, ev.history[0]?.id);
  const cash = eventCash(def, ratePerMin);
  const applied = cash < 0 ? -Math.min(S.cash || 0, -cash) : cash;
  S.cash = Math.max(0, (S.cash || 0) + applied);
  const until = now + def.mins * 60e3;
  ev.active = { id: def.id, title: def.title, text: def.text, payMul: def.payMul, from: now, until, month: monthKey(now), cash: applied, xp: def.xp };
  ev.history.unshift({ id: def.id, title: def.title, at: now, cash: applied, payMul: def.payMul, month: monthKey(now) });
  ev.history = ev.history.slice(0, 20);
  ev.nextAt = until + EVENT_MIN_GAP_MS + (hashSeed('event-gap', ev.seq, now) % (EVENT_MAX_GAP_MS - EVENT_MIN_GAP_MS + 1));
  S.st && (S.st.eventsSeen = (S.st.eventsSeen || 0) + 1);
  return { started: ev.active, def, cash: applied, xp: def.xp };
}

export function allEventIds() {
  return [EVERGREEN_EVENTS, ...Object.values(EVENT_CALENDAR), ...Object.values(EVENT_OVERRIDES), flavorEvents()].flat().map((e) => e.id);
}
