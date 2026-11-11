/**
 * 📱 The Boss Phone (0.8.0) — tutorial texts + urgent buzzes. DOM-free; game.mjs draws it.
 *
 * Rules:
 *  - One message on screen at a time, highest priority first (then oldest).
 *  - Only URGENT (priority ≥ 2) messages buzz, and never more than once per BUZZ_GAP_MS.
 *  - The phone auto-slides up for tutorial texts and urgent texts, at most once per AUTO_OPEN_GAP_MS,
 *    and auto-tucks away after AUTO_HIDE_MS if you ignore it — it never blocks play.
 *  - Same `key` is never queued twice, and won't re-queue inside its cooldown (anti-spam).
 *  - Queue is capped (QUEUE_MAX); when full the lowest-priority, oldest text is dropped.
 *  - Tutorial steps complete themselves when you do the thing; dismissed/finished steps are
 *    remembered in the save (S.phone.tut) and never come back.
 *  - Existing players (anything already owned or delivered) skip the tutorial entirely.
 */
export const PHONE_V = 1;
export const PRIO = Object.freeze({ info: 0, nudge: 1, urgent: 2, critical: 3 });
export const BUZZ_GAP_MS = 20e3;
export const AUTO_OPEN_GAP_MS = 25e3;
/** Tutorial texts follow each other quickly (you just did the last step), but never stack instantly. */
export const TUT_OPEN_GAP_MS = 2500;
export const AUTO_HIDE_MS = 10e3;
export const QUEUE_MAX = 8;
export const LOG_MAX = 30;
export const DEFAULT_COOLDOWN_MS = 10 * 60e3;

export const CONTACTS = Object.freeze({
  mom: Object.freeze({ name: 'Mom', avatar: '👩‍🍳' }),
  deb: Object.freeze({ name: 'Deb (Dispatch)', avatar: '🎧' }),
  sal: Object.freeze({ name: 'Sal (Mechanic)', avatar: '🔧' }),
  nonna: Object.freeze({ name: 'Nonna', avatar: '👵' }),
  tony: Object.freeze({ name: 'Tow Yard Tony', avatar: '🛻' }),
  city: Object.freeze({ name: 'City Desk', avatar: '📣' }),
  bills: Object.freeze({ name: 'Uncle Ray (Bills fan)', avatar: '🏈' }),
  customer: Object.freeze({ name: 'Customer', avatar: '🍗' }),
});

const step = (id, from, text, action, done, short) => Object.freeze({ id, from, text, action: Object.freeze(action), done, short });
const carsLive = (S) => (S.cars || []).filter((c) => c && c.status !== 'totaled');

/** The onboarding chain. Each step auto-completes when `done(S)` is true. */
export const TUTORIAL = Object.freeze([
  step('hire', 'mom', 'Hi honey. I left you my old Hatchback. It smells like pierogi and regret. I rented you a garage next to the grain elevators. It smells like Cheerios. You’re welcome. Hire a driver before your Uncle Ray “borrows” it again. Love, Mom. P.S. eat something.',
    { kind: 'hire', label: '🧑 Hire a driver (1 tap)' }, (S) => (S.drivers || []).length >= 1, 'Hire a driver'),
  step('firstbag', 'deb', 'Deb from dispatch. First order: ONE wing, two blocks away. Even Ray could do it. Your mom sent an energy drink, so it’s gonna be FAST. Watch the map 👀',
    { kind: 'follow', label: '👀 Watch the delivery' }, (S) => (S.st?.del || 0) >= 1, 'Watch your first delivery'),
  step('car2', 'sal', 'Sal here. You know what’s better than one rust bucket? Two identical rust buckets. I got another Hatchback on the lot. Barely haunted.',
    { kind: 'buy', label: '🚗 Buy a Hatchback', arg: 0 }, (S) => carsLive(S).length >= 2 || (S.st?.carMerges || 0) >= 1, 'Buy a 2nd Hatchback'),
  step('merge', 'sal', 'Two matching Hatchbacks? Bring ’em here. I weld ’em into ONE Sedan with a merge ★: pays more per trip, frees a parking spot. Don’t ask about the welding. Or the smell.',
    { kind: 'merge', label: '🔀 Merge → Sedan' }, (S) => (S.st?.carMerges || 0) >= 1, 'Merge 2 Hatchbacks'),
  step('refill', 'deb', 'Merging freed a parking spot. Fill it: buy another Hatchback. Buy cheap, merge, repeat until rich. That’s the whole business plan. I wrote it on a napkin.',
    { kind: 'buy', label: '🚗 Buy a Hatchback', arg: 0 }, (S) => (S.st?.carMerges || 0) >= 1 && carsLive(S).length >= 2, 'Fill the empty spot'),
  step('hire2', 'deb', 'New car, no driver. It’s just sitting there idling emotionally. One tap fixes it.',
    { kind: 'hire', label: '🧑 Hire a driver' }, (S) => (S.drivers || []).length >= 2 && !carsLive(S).some((c) => c.status === 'ok' && !c.drv), 'Hire driver #2'),
  step('upgrade', 'sal', 'Billboards: +10% pay on every trip, per level. Your face. On the 190. Squinting. Cheap right now.',
    { kind: 'upgrade', label: '⬆️ Buy Billboards', arg: 'ads' }, (S) => (S.up?.ads || 0) >= 1, 'Buy Billboards'),
  step('parts', 'nonna', 'Nonna. Your cousin found car parts in a dumpster. Tap shiny parts on the map, or dig Sal’s junk crate. Two of the same part merge into a better one. Then they go on a car. I don’t understand cars. I understand coupons.',
    { kind: 'tab', label: '🧩 Open Parts', arg: 'parts' }, (S) => !!S.phone?.flags?.openedParts || (S.st?.merges || 0) >= 1, 'Check your Parts'),
  step('bye', 'deb', 'That’s the job. The NEXT bar up top always says what to do, and the buttons above the menu do it in one tap. I’ll only text if something’s on fire. Literally or otherwise.',
    { kind: 'ok', label: '👍 Got it' }, () => false, 'You’re set'),
]);

export function emptyPhone() {
  return { v: PHONE_V, tut: { finished: false, done: {}, dismissed: {} }, queue: [], log: [], keys: {}, lastBuzzAt: 0, lastOpenAt: 0, unread: 0, flags: {}, seq: 0 };
}

/** Attach phone state. `fresh` = brand-new player who gets the tutorial. */
export function ensurePhone(S, { fresh = false } = {}) {
  if (!S.phone || S.phone.v !== PHONE_V) {
    S.phone = emptyPhone();
    if (!fresh) S.phone.tut.finished = true; // existing players are not ambushed
  }
  const P = S.phone;
  P.tut ||= { finished: true, done: {}, dismissed: {} }; P.tut.done ||= {}; P.tut.dismissed ||= {};
  if (!Array.isArray(P.queue)) P.queue = [];
  if (!Array.isArray(P.log)) P.log = [];
  P.keys ||= {}; P.flags ||= {};
  return P;
}

function sortQueue(P) { P.queue.sort((a, b) => (b.priority - a.priority) || (a.at - b.at) || (a.n - b.n)); }

/**
 * Queue a text. msg: { key, from, text, priority, action?, ttlMs?, cooldownMs?, tut? }
 * Returns { queued, buzz, msg }.
 */
export function enqueue(S, msg, now) {
  const P = ensurePhone(S);
  if (!msg || !msg.key || !msg.text) return { queued: false, buzz: false };
  if (P.queue.some((m) => m.key === msg.key)) return { queued: false, buzz: false, reason: 'dup' };
  const cd = msg.cooldownMs ?? DEFAULT_COOLDOWN_MS;
  if (P.keys[msg.key] != null && now - P.keys[msg.key] < cd) return { queued: false, buzz: false, reason: 'cooldown' };
  const m = { id: 'm' + (++P.seq), n: P.seq, key: msg.key, from: msg.from || 'deb', text: String(msg.text), priority: msg.priority ?? PRIO.info,
    action: msg.action || null, at: now, expiresAt: msg.ttlMs ? now + msg.ttlMs : null, tut: msg.tut || null, read: false };
  P.queue.push(m); P.keys[msg.key] = now;
  sortQueue(P);
  while (P.queue.length > QUEUE_MAX) {
    // drop the lowest priority (oldest among equals), never a tutorial step
    let drop = -1;
    for (let i = P.queue.length - 1; i >= 0; i--) if (!P.queue[i].tut) { drop = i; break; }
    if (drop < 0) drop = P.queue.length - 1;
    P.queue.splice(drop, 1);
  }
  const kept = P.queue.includes(m);
  let buzz = false;
  if (kept && m.priority >= PRIO.urgent && now - (P.lastBuzzAt || 0) >= BUZZ_GAP_MS) { buzz = true; P.lastBuzzAt = now; }
  if (kept && m.priority >= PRIO.urgent) P.unread = (P.unread || 0) + 1;
  return { queued: kept, buzz, msg: m };
}

export function prune(S, now) {
  const P = ensurePhone(S);
  P.queue = P.queue.filter((m) => !(m.expiresAt && now >= m.expiresAt));
}

/** The message the phone shows now (or null). */
export function current(S, now) { prune(S, now); return ensurePhone(S).queue[0] || null; }

function logMsg(P, m, how, now) {
  P.log.unshift({ from: m.from, text: m.text, at: m.at, how, doneAt: now });
  P.log = P.log.slice(0, LOG_MAX);
}

/** Dismiss (or act on) a message. Tutorial steps are remembered so they never return. */
export function dismiss(S, id, now, { acted = false } = {}) {
  const P = ensurePhone(S);
  const i = P.queue.findIndex((m) => m.id === id);
  if (i < 0) return null;
  const [m] = P.queue.splice(i, 1);
  if (m.tut) { P.tut.dismissed[m.tut] = true; if (m.tut === TUTORIAL[TUTORIAL.length - 1].id) P.tut.finished = true; }
  if (m.priority >= PRIO.urgent && !m.read) P.unread = Math.max(0, (P.unread || 0) - 1);
  logMsg(P, m, acted ? 'acted' : 'dismissed', now);
  return m;
}

export function markRead(S) {
  const P = ensurePhone(S);
  for (const m of P.queue) m.read = true;
  P.unread = 0;
}

export function skipTutorial(S, now) {
  const P = ensurePhone(S);
  P.tut.finished = true;
  P.queue = P.queue.filter((m) => { if (m.tut) { P.tut.dismissed[m.tut] = true; logMsg(P, m, 'skipped', now); return false; } return true; });
}

/** First tutorial step that isn't done or dismissed (null when finished). */
export function tutorialStep(S) {
  const P = ensurePhone(S);
  if (P.tut.finished) return null;
  for (const st of TUTORIAL) {
    if (P.tut.done[st.id] || P.tut.dismissed[st.id]) continue;
    if (st.done(S)) { P.tut.done[st.id] = true; continue; }
    return st;
  }
  P.tut.finished = true;
  return null;
}

/**
 * Keep the queue in sync with the tutorial: completed steps leave quietly, the next step
 * arrives as a text. Returns the newly queued step's message (or null).
 */
export function syncTutorial(S, now) {
  const P = ensurePhone(S);
  const st = tutorialStep(S);
  P.queue = P.queue.filter((m) => {
    if (!m.tut) return true;
    if (st && m.tut === st.id) return true;
    if (!P.tut.dismissed[m.tut]) { P.tut.done[m.tut] = true; logMsg(P, m, 'done', now); }
    return false;
  });
  if (!st) return null;
  if (P.queue.some((m) => m.tut === st.id)) return null;
  const r = enqueue(S, { key: 'tut-' + st.id, from: st.from, text: st.text, priority: PRIO.nudge, action: st.action, tut: st.id, cooldownMs: 0 }, now);
  return r.queued ? r.msg : null;
}

/** Should the phone slide up by itself for this message? (rate-limited; never re-opens the same text) */
export function shouldAutoOpen(S, m, now) {
  const P = ensurePhone(S);
  if (!m || m.autoOpened) return false;
  if (!(m.tut || m.priority >= PRIO.urgent)) return false;
  const gap = m.tut ? TUT_OPEN_GAP_MS : AUTO_OPEN_GAP_MS;
  if (P.lastOpenAt && now - P.lastOpenAt < gap) return false;
  return true;
}
export function noteAutoOpen(S, m, now) { const P = ensurePhone(S); if (m) m.autoOpened = true; P.lastOpenAt = now; }

/** Badge number on the phone button: urgent unread + tutorial waiting. */
export function badgeCount(S) {
  const P = ensurePhone(S);
  return (P.unread || 0) + (P.queue.some((m) => m.tut && !m.read) ? 1 : 0);
}
