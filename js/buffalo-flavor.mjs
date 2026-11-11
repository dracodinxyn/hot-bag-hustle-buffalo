/**
 * Buffalo flavor pass — comedy-first local color for texts, shouts, interviews,
 * events, loading tips, neighborhood labels and Roadstar reactions.
 *
 * No real business logos. Generic / parody names are fine (Timmies-style, not
 * a trademark). Wings are just “wings.” Everyone says “the 190.”
 *
 * If another worker drops ready-made lines in js/buffalo-inside-jokes.json
 * (copied from hbh-team; never fetched from there at runtime), they are
 * merged on top of the built-in tables via applyInsideJokes() / loadInsideJokes().
 */
import { hashSeed } from './comedy.mjs';
import { projectLonLat } from './graph.mjs';

const F = (slot, text, extra = {}) => Object.freeze({ slot, text, ...extra });

/** Built-in tables. Extra JSON uses the same slot names. */
export const BUILTIN_FLAVOR = Object.freeze({
  phoneText: Object.freeze([
    F('phoneText', 'Deb from dispatch. Lake-effect band just parked on the 190. Locals are calling it “not even that bad.” It is that bad. Go slow. Go Bills.', { sender: 'deb' }),
    F('phoneText', 'Sal. I took the 33 to the airport and I aged a year. The Kensington was a parking lot with feelings. Anyway your strut is in.', { sender: 'sal' }),
    F('phoneText', 'Nonna. I made a fish fry. It is Friday. This is not a request. Also pick up loganberry, not the fake red stuff.', { sender: 'nonna' }),
    F('phoneText', 'Mom. Canadians are coming over the Peace Bridge to shop. Be nice. They say “sorry” even when you hit the pothole first.', { sender: 'mom' }),
    F('phoneText', 'Deb. It’s Sunday. Orchard Park is a religion today. Leave an extra twenty minutes and do not, I repeat do not, block a tailgate.', { sender: 'deb' }),
    F('phoneText', 'Sal. Somebody asked if we have ranch for the wings. I told them to take the 290 back to wherever that is legal.', { sender: 'sal' }),
    F('phoneText', 'Deb. Shark Girl is still sitting there like she knows something. Do not let a driver try to put a bag in her lap again.', { sender: 'deb' }),
    F('phoneText', 'Mom. Down the street, the Thruway is “fine.” That is how we say “it’s snowing sideways.” Dress like it.', { sender: 'mom' }),
  ]),
  pedestrianShout: Object.freeze([
    F('pedestrianShout', 'GO BILLS!'),
    F('pedestrianShout', 'It’s only 6 inches!'),
    F('pedestrianShout', 'Pop, not soda!'),
    F('pedestrianShout', 'Blue cheese, never ranch!'),
    F('pedestrianShout', 'It’s not even that bad!'),
    F('pedestrianShout', 'Watch the pothole!'),
    F('pedestrianShout', 'Take the 190!'),
    F('pedestrianShout', 'Fish fry Friday!!'),
    F('pedestrianShout', 'Beef on weck, hon!'),
    F('pedestrianShout', 'Leave the folding tables alone!'),
    F('pedestrianShout', 'Get your loganberry!'),
    F('pedestrianShout', 'Who let this guy on Hertel?'),
    F('pedestrianShout', 'Sorry! (I’m from Fort Erie!)'),
    F('pedestrianShout', 'The 33 is a parking lot!'),
  ]),
  driverInterviewQuote: Object.freeze([
    F('driverInterviewQuote', 'I know every pothole on the 190 by first name. Derek is the mean one, just after the Peace Bridge exit.'),
    F('driverInterviewQuote', 'Wings are wings. If somebody says the other name I take the long way through Lovejoy.'),
    F('driverInterviewQuote', 'I do a Timmies-style coffee run before every shift. Double-double, then I can see sounds.'),
    F('driverInterviewQuote', 'Snowvember? That’s just November with better branding. I brought a shovel and a sponge-candy emergency kit.'),
    F('driverInterviewQuote', 'I got stuck on the 33 to the airport once and had a whole character arc. Still made the drop.'),
    F('driverInterviewQuote', 'Dyngus Day I bring a squirt gun and a pussy willow. For morale. Not for the customers. Okay, sometimes the customers.'),
    F('driverInterviewQuote', 'I cried when the Sabres almost did the thing. I will not name the year. We do not name the year.'),
    F('driverInterviewQuote', 'You want me in South Buffalo, Kaisertown, Black Rock, I don’t care. If it’s down the street past the Thruway, I’m already there.'),
  ]),
  randomEvent: Object.freeze([
    F('randomEvent', 'Snowvember Remembers Itself', 'A lake-effect band sat on South Buffalo and refused to leave. Locals: “it’s not even that bad.” Trip pay +40%.', { id: 'nov-snowvember', payMul: 1.4, mins: 30, month: 11 }),
    F('randomEvent', 'It’s Not Even That Bad', 'Fourteen inches since breakfast. A guy in shorts is calling it “a dusting.” Hazard pay anyway.', { id: 'ever-dusting', payMul: 1.25, mins: 20 }),
    F('randomEvent', 'Sunday In Orchard Park', 'Tailgates started at 9 a.m. The 219 is a pilgrimage. Leave the folding tables alone. Leave extra time. Tips +35%.', { id: 'sep-mafia', payMul: 1.35, mins: 25, month: 9 }),
    F('randomEvent', 'Blue Cheese Summit', 'A ranch-on-wings incident went to city court. Blue cheese won in a landslide. Celebratory orders +20%.', { id: 'ever-bleu', payMul: 1.2, mins: 15 }),
    F('randomEvent', 'Loganberry Shortage', 'The red drink vanished from coolers. People are bargaining with sponge candy. Chaos, then profit.', { id: 'ever-logan', cashMin: 8, mins: 1 }),
    F('randomEvent', 'Pizza Log Diplomacy', 'A driver crossed the Peace Bridge with a tray of pizza logs. Canada sent a polite thank-you and a twenty.', { id: 'ever-logs', cashMin: 7, mins: 1, xp: 15 }),
    F('randomEvent', 'Fish Fry Friday Gridlock', 'Every church hall in the First Ward has a line around the block. Friday pay +30%.', { id: 'ever-fishfry', payMul: 1.3, mins: 20 }),
    F('randomEvent', 'Timmies-Style Pilgrimage', 'The whole fleet made a coffee run “real quick.” It was not quick. Caffeine, however, is +15% tips.', { id: 'ever-timmies', payMul: 1.15, mins: 15 }),
    F('randomEvent', 'The 33 To The Airport', 'The Kensington forgot how to be a highway. Drivers invented new languages. Consolation payout.', { id: 'ever-kensing', cashMin: -3, mins: 1 }),
    F('randomEvent', 'Sabres Heartbreak Night', 'They almost had it. The city ordered wings and stared at the wall. Tips are emotional. Pay +25%.', { id: 'ever-sabres', payMul: 1.25, mins: 20, xp: 20 }),
    F('randomEvent', 'Shark Girl Traffic Jam', 'A driver tried to get a selfie with the statue and invented a new kind of three-point turn. Tips +10%, dignity -40%.', { id: 'ever-shark', payMul: 1.1, mins: 15 }),
    F('randomEvent', 'Taste Of The City', 'Downtown is one long food court and a nabbed folding chair. Drivers become heroes. Pay +40%.', { id: 'jul-taste2', payMul: 1.4, mins: 25, month: 7, xp: 25 }),
  ]),
  loadingTip: Object.freeze([
    F('loadingTip', 'Loading the 190… everyone just calls it “the 190.”'),
    F('loadingTip', 'Salting Elmwood in advance. Locals will still say it’s not even that bad.'),
    F('loadingTip', 'Wings are just wings. Do not say the other thing.'),
    F('loadingTip', 'Parking the garage by the grain elevators. Cheerios smell included.'),
    F('loadingTip', 'Calibrating potholes on the 33. Derek the pothole says hi.'),
    F('loadingTip', 'Packing loganberry and sponge candy for the road.'),
    F('loadingTip', 'Go Bills. Leave the folding tables alone. Map almost ready.'),
    F('loadingTip', 'Reminding the UI: it’s pop, not soda.'),
  ]),
  neighborhoodLabel: Object.freeze([
    { slot: 'neighborhoodLabel', text: 'Old First Ward', lat: 42.870, lon: -78.867 },
    { slot: 'neighborhoodLabel', text: 'Canalside', lat: 42.877, lon: -78.877 },
    { slot: 'neighborhoodLabel', text: 'Downtown', lat: 42.886, lon: -78.874 },
    { slot: 'neighborhoodLabel', text: 'Allentown', lat: 42.899, lon: -78.870 },
    { slot: 'neighborhoodLabel', text: 'Elmwood', lat: 42.916, lon: -78.877 },
    { slot: 'neighborhoodLabel', text: 'Hertel', lat: 42.942, lon: -78.864 },
    { slot: 'neighborhoodLabel', text: 'Black Rock', lat: 42.932, lon: -78.900 },
    { slot: 'neighborhoodLabel', text: 'West Side', lat: 42.910, lon: -78.892 },
    { slot: 'neighborhoodLabel', text: 'Lovejoy', lat: 42.902, lon: -78.818 },
    { slot: 'neighborhoodLabel', text: 'Kaisertown', lat: 42.886, lon: -78.805 },
    { slot: 'neighborhoodLabel', text: 'South Buffalo', lat: 42.848, lon: -78.825 },
    { slot: 'neighborhoodLabel', text: 'Parkside', lat: 42.936, lon: -78.847 },
    { slot: 'neighborhoodLabel', text: 'North Buffalo', lat: 42.948, lon: -78.838 },
    { slot: 'neighborhoodLabel', text: 'Riverside', lat: 42.958, lon: -78.910 },
  ]),
  roadstarReaction: Object.freeze([
    F('roadstarReaction', 'Deb from dispatch. Was that a car or a rocket?? It went OVER the 33 bus. The bus is fine. The bus has seen things.'),
    F('roadstarReaction', 'Sal. That’s a Teslo Roadstar. No, I will not say the other name. The boosters are “for science.” I hid the receipt in a beef-on-weck wrapper.'),
    F('roadstarReaction', 'Mom. Honey I saw a red blur on the 190 and then I smelled Cheerios and ozone. Park it next to the garage. Not in the garage. The garage has feelings.'),
    F('roadstarReaction', 'Deb. A guy in Orchard Park offered the Roadstar a folding table. We told him the table is a hero and we don’t smash them anymore.'),
  ]),
});

const SLOTS = Object.freeze(['phoneText', 'pedestrianShout', 'driverInterviewQuote', 'randomEvent', 'loadingTip', 'neighborhoodLabel', 'roadstarReaction']);

function cloneTables(src) {
  const out = {};
  for (const k of SLOTS) out[k] = (src[k] || []).slice();
  return out;
}

let TABLES = cloneTables(BUILTIN_FLAVOR);

export function flavorSlots() { return SLOTS; }
export function flavorTables() { return TABLES; }

/** Known neighborhood pin locations (lat, lon). JSON labels often have text only. */
const NEIGHBORHOOD_PINS = Object.freeze({
  'orchard park': { lat: 42.7676, lon: -78.7439 },
  'northtowns': { lat: 42.978, lon: -78.80 },
  'southtowns': { lat: 42.852, lon: -78.82 },
  'elevator alley': { lat: 42.8699, lon: -78.8674 },
  'elmwood': { lat: 42.9165, lon: -78.8770 },
  'hertel': { lat: 42.9422, lon: -78.8645 },
  'chip': { lat: 42.8914, lon: -78.8733 },
  'delaware park': { lat: 42.9350, lon: -78.8470 },
  'canalside': { lat: 42.8774, lon: -78.8772 },
  'lovejoy': { lat: 42.9020, lon: -78.8185 },
  'cheektav': { lat: 42.908, lon: -78.754 },
  'tonawanda': { lat: 42.986, lon: -78.880 },
  'kenmore': { lat: 42.9654, lon: -78.8700 },
  'broadway': { lat: 42.8953, lon: -78.8380 },
  'fillmore': { lat: 42.8953, lon: -78.8380 },
  'garage party': { lat: 42.858, lon: -78.830 },
  'first ward': { lat: 42.8699, lon: -78.8674 },
  'allentown': { lat: 42.8995, lon: -78.8760 },
  'riverside': { lat: 42.958, lon: -78.910 },
  'black rock': { lat: 42.938, lon: -78.906 },
  'university': { lat: 42.955, lon: -78.820 },
  'south buffalo': { lat: 42.845, lon: -78.825 },
});

/** Game lines may mention a banned phrase only to refuse it; keep the joke, drop the words. */
export function sanitizeGameText(text) {
  return String(text || '').replace(/Buffalo wings/gi, 'the other name');
}

export function pinForNeighborhood(text) {
  const s = String(text || '').toLowerCase();
  for (const [k, pin] of Object.entries(NEIGHBORHOOD_PINS)) {
    if (s.includes(k)) return pin;
  }
  return null;
}

const SENDER_KEYS = Object.freeze({
  mom: 'mom', deb: 'deb', sal: 'sal', nonna: 'nonna', tony: 'tony',
  city: 'city', customer: 'customer', bills: 'bills', ray: 'bills',
  'uncle ray': 'bills', dispatch: 'deb', mechanic: 'sal',
});

export function normalizeSender(raw) {
  if (!raw) return undefined;
  const s = String(raw).trim().toLowerCase();
  if (SENDER_KEYS[s]) return SENDER_KEYS[s];
  for (const [k, v] of Object.entries(SENDER_KEYS)) {
    if (s.includes(k)) return v;
  }
  return s.replace(/[^a-z0-9]+/g, '') || undefined;
}

/**
 * Table smashing is a Buffalo joke only — never a cash, tip, speed, or hustle reward.
 * Narrative shouts / quotes may mention tables; rewarded random events may not.
 */
export function isTableSmashReward(joke, line) {
  const blob = `${joke?.id || ''} ${joke?.topic || ''} ${joke?.joke || ''} ${line?.slot || ''} ${line?.title || ''} ${line?.text || ''} ${line?.effect || ''} ${line?.id || ''}`.toLowerCase();
  const smash = /table[-\s]smash|smash(?:ing|ed)? (?:a |the )?(?:folding )?table|jump(?:ing)? through (?:a |the )?(?:folding )?table|get the table|tables broke/.test(blob);
  if (!smash) return false;
  if ((line?.slot || '') !== 'randomEvent') return false;
  const reward = line?.payMul != null && Number(line.payMul) !== 1
    || line?.tipMul != null && Number(line.tipMul) !== 1
    || line?.spd != null && Number(line.spd) !== 1
    || /paymul|tipmul|\+\s*\d|bonus|reward|cash|hustle|tips?\s*\+/.test(`${line?.effect || ''} ${JSON.stringify(line?.mods || {})}`.toLowerCase());
  return !!reward;
}

/** Flatten the team-file array-of-jokes shape, or accept an already-slotted object. */
export function normalizeInsideJokes(json) {
  const out = {};
  for (const k of SLOTS) out[k] = [];
  if (!json || typeof json !== 'object') return out;
  const jokes = Array.isArray(json) ? json : Array.isArray(json.jokes) ? json.jokes : null;
  if (jokes) {
    for (const joke of jokes) {
      for (const line of joke.lines || []) {
        const slot = line.slot;
        if (!SLOTS.includes(slot)) continue;
        if (isTableSmashReward(joke, line)) continue;
        const rec = {
          slot,
          text: sanitizeGameText(line.text || line.name || line.line || ''),
          sender: normalizeSender(line.sender),
          title: line.title,
          jokeId: joke.id,
          topic: joke.topic,
        };
        if (line.id) rec.id = line.id;
        // Never promote a table-smash effect into a pay / tip multiplier.
        if (slot === 'randomEvent') rec.payMul = 1;
        if (slot === 'neighborhoodLabel') {
          const pin = pinForNeighborhood(rec.text);
          if (pin) { rec.lat = line.lat ?? pin.lat; rec.lon = line.lon ?? pin.lon; }
          if (line.lat != null) rec.lat = line.lat;
          if (line.lon != null) rec.lon = line.lon;
        }
        if (rec.text) out[slot].push(rec);
      }
    }
    return out;
  }
  const incoming = json.slots || json;
  for (const k of SLOTS) {
    const add = incoming[k];
    if (!Array.isArray(add)) continue;
    for (const row of add) {
      const rec = typeof row === 'string' ? { slot: k, text: sanitizeGameText(row) } : { slot: k, ...row, text: sanitizeGameText(row.text || row.name || row.line || '') };
      if (isTableSmashReward(null, rec)) continue;
      if (k === 'randomEvent' && isTableSmashReward({ id: rec.jokeId, joke: rec.text }, rec)) continue;
      if (k === 'neighborhoodLabel' && (rec.lat == null || rec.lon == null)) {
        const pin = pinForNeighborhood(rec.text);
        if (pin) { rec.lat = rec.lat ?? pin.lat; rec.lon = rec.lon ?? pin.lon; }
      }
      if (rec.sender) rec.sender = normalizeSender(rec.sender);
      if (rec.text) out[k].push(rec);
    }
  }
  return out;
}

/** Merge a ready-made inside-jokes table (array-of-jokes or slotted) into the live tables. Dedupe on text. */
export function applyInsideJokes(json) {
  if (!json || typeof json !== 'object') return TABLES;
  const incoming = normalizeInsideJokes(json);
  for (const k of SLOTS) {
    const add = incoming[k];
    if (!Array.isArray(add) || !add.length) continue;
    const seen = new Set(TABLES[k].map((x) => (x.text || x.name || '').trim()));
    for (const rec of add) {
      if (!rec.text || seen.has(rec.text.trim())) continue;
      seen.add(rec.text.trim());
      TABLES[k].push(Object.freeze(rec));
    }
  }
  return TABLES;
}

/** Reset to builtins (tests). */
export function resetFlavor() { TABLES = cloneTables(BUILTIN_FLAVOR); return TABLES; }

/**
 * Browser / test loader: reads the in-game JSON copy (not hbh-team).
 * Missing file is fine — builtins already ship.
 */
export async function loadInsideJokes(fetchFn = globalThis.fetch) {
  if (typeof fetchFn !== 'function') return TABLES;
  try {
    const url = new URL('./buffalo-inside-jokes.json', import.meta.url);
    const r = await fetchFn(url);
    if (!r || !r.ok) return TABLES;
    return applyInsideJokes(await r.json());
  } catch {
    return TABLES;
  }
}

export function pickFlavor(slot, ...seed) {
  const list = TABLES[slot] || [];
  if (!list.length) return null;
  const i = seed.length ? (hashSeed(...seed) % list.length) : (Math.random() * list.length) | 0;
  return list[i];
}

export function flavorLines(slot) {
  return (TABLES[slot] || []).map((r) => r.text).filter(Boolean);
}

export function loadingTip(seed = Date.now()) {
  return pickFlavor('loadingTip', 'tip', seed)?.text || 'Loading Buffalo map…';
}

export function roadstarLine(seed = 1) {
  return pickFlavor('roadstarReaction', 'roadstar', seed)?.text || 'Was that a car or a rocket??';
}

export function neighborhoodPositions(map) {
  const out = [];
  for (const n of TABLES.neighborhoodLabel || []) {
    if (n.lat == null || n.lon == null) continue;
    const p = projectLonLat(map, n.lat, n.lon);
    out.push({ name: n.text, x: p.x, y: p.y, lat: n.lat, lon: n.lon });
  }
  return out;
}

/** Draw neighborhood names when zoomed out enough to read the city, not the curbs. */
export function drawNeighborhoodLabels(c, map, view, z = 1) {
  if (z < 0.18 || z > 0.85) return;
  const labels = neighborhoodPositions(map);
  const alpha = z < 0.28 ? (z - 0.18) / 0.1 : z > 0.7 ? (0.85 - z) / 0.15 : 1;
  c.save();
  c.globalAlpha = Math.max(0, Math.min(0.9, alpha)) * 0.9;
  c.fillStyle = '#fff6c9';
  c.strokeStyle = 'rgba(20,24,18,.65)';
  c.lineWidth = 3 / Math.max(0.25, z);
  c.font = `bold ${Math.max(11, Math.min(22, 16 / Math.max(0.3, z)))}px "Trebuchet MS", system-ui, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (const n of labels) {
    if (n.x < view.minX - 80 || n.x > view.maxX + 80 || n.y < view.minY - 80 || n.y > view.maxY + 80) continue;
    c.strokeText(n.name, n.x, n.y);
    c.fillText(n.name, n.x, n.y);
  }
  c.restore();
}

/** Extra random-event records (for merging into the calendar at boot). */
export function flavorEvents() {
  return (TABLES.randomEvent || []).map((r) => {
    const smash = isTableSmashReward({ id: r.id, joke: r.text }, { slot: 'randomEvent', ...r });
    return {
      id: r.id || ('flav-' + (r.text || '').slice(0, 16).replace(/\W+/g, '-').toLowerCase()),
      title: r.title || r.text.split('.')[0].slice(0, 48),
      text: r.text,
      payMul: smash ? 1 : (r.payMul ?? 1),
      cashMin: smash ? 0 : (r.cashMin ?? 0),
      xp: smash ? 0 : (r.xp ?? 0),
      mins: r.mins ?? 20,
      month: r.month || null,
    };
  });
}
