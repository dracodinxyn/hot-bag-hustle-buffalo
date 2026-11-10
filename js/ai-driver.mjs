/** Autonomous AI robot driver — hireable, not one of the 300 human pool IDs. */
import { hashSeed, pickSeeded } from './comedy.mjs';

function escape(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export const AI_DRIVER_ID = 'HBH-AI-01';
export const AI_CYCLE_MS = 8000;
export const AI_TOSS_START = 5600;
export const AI_TOSS_END = 7600;

export function isAiDriver(id) {
  return String(id || '') === AI_DRIVER_ID;
}

export const AI_DRIVER = Object.freeze({
  id: AI_DRIVER_ID,
  index: -1,
  kind: 'ai',
  seed: 0xA1D01,
  name: Object.freeze({ first: 'UNIT-82B', last: 'Meatbag', nick: 'Meatbag', display: 'UNIT-82B “Meatbag”' }),
  pronouns: 'it/its',
  bio: 'An autonomous delivery robot with one soft skill: trash talk. Subsists on beeps and stolen aux cords.',
  look: Object.freeze({
    skin: '#8fb7c9',
    hairColor: '#2c3e50',
    hair: 'bald',
    face: 'square',
    brows: 'flat',
    eyes: 'dot',
    nose: 'tiny',
    mouth: 'flat',
    chin: 'normal',
    freckles: false,
    facialHair: 'none',
    glasses: 'none',
    hat: 'none',
    shirt: '#34495e',
    shirtCut: 'crew',
    ears: 'tiny',
    quirkBrowsOffset: 0,
    leftEarScale: 1,
    rightEarScale: 1,
    cheekBlush: false,
    mole: null,
    finish: 'robot',
    iris: '#19e0ff',
  }),
  personality: Object.freeze({
    vibe: 'hostile-helpful',
    quirk: 'Grabs the wheel like it owes the robot money, then throws a water bottle at the problem.',
    clue: 'Definitely not a person. The antenna is a confession.',
    habit: 'Rates every meatbag merge as “statistically soup.”',
    dashcamQuip: 'Move it, meatbag.',
  }),
  gameplay: Object.freeze({
    sleepNeed: 'none',
    sleepDeprivationProne: false,
    substanceUseProne: false,
    riskTolerance: 0.22,
    reliability: 0.92,
    customerComplaintProne: 0.45,
    nightOwl: true,
    autonomous: true,
  }),
  defaultVisualState: Object.freeze({ tired: 0, alert: 0.8, impairmentCue: 0, subtleDust: false }),
});

export const ROBOT_LINES = Object.freeze([
  'Move it, meatbag.',
  'BEEP. Your merge is legally embarrassing.',
  'BOOP. I have calculated your lane discipline: soup.',
  'Step aside, carbon. I am late for nothing and still annoyed.',
  'BWEEP. That blinker is decorative. I hate it.',
  'Meatbag detected in my preferred cubic meter. Relocate.',
  'BZZT. I do not blink. I judge.',
  'The speed limit is a suggestion. Your existence is also a suggestion.',
  'PING. I have honked in binary and you still did not move.',
  'Boop-beep: this pothole is my emotional support crater.',
  'I am autonomous. You are an obstacle with feelings. Tragic.',
  'Move it, meatbag. The light has been green for 400 milliseconds.',
  'My warranty does not cover your personality.',
  'BLAT. Recalculating how little I think of that turn.',
  'I brought a water bottle. It is not for drinking.',
  'Beep. The GPS agrees with me, which means the GPS is finally useful.',
  'You call that a merge? I call it performance art.',
  'BOOP BOOP. Honk reserved for statues and board meetings.',
  'I do not sleep. I harvest grudges.',
  'Meatbags, please exit my vector or be softly bonked by official policy.',
]);

export const ROBOT_SFX = Object.freeze([
  'BEEP', 'BOOP', 'BEEP-BOOP', 'BWEEP-BWEEP', 'BZZT', 'PING', 'BLAT', 'BOOP-BEEP', 'BWIP', 'KACHUNK',
]);

export const ROBOT_CALLINS = Object.freeze([
  'Boss, MOVE IT, MEATBAG. The light has been green for 400 milliseconds.',
  'Boss, BEEP. I have honked at a statue. It remains a statue. BOOP.',
  'Boss, I chucked a water bottle at a passenger for “motivational hydration.”',
  'Boss, BWEEP. I am autonomous and also lost in a moral roundabout.',
  'Boss, the meatbags are merging like soup. I have filed a complaint with physics.',
  'Boss, BZZT. My steering arm has committed a sharp turn. The wheel is still screaming.',
  'Boss, PING. I do not require sleep, snacks, or your little human respect.',
  'Boss, BOOP. A pothole insulted my suspension. I insulted it back, in beeps.',
  'Boss, I am 97% sure the aux cord is now my subordinate.',
  'Boss, BLAT. Please tell the carbon units that I am the driver. I have a claw.',
  'Boss, BEEP-BOOP. Traffic is a suggestion and I have declined it.',
  'Boss, I rated this road one star and threw a bottle at the review.',
]);

export function aiRideLine({ now = 0, tripId = '', billsClear = false } = {}) {
  const sfx = pickSeeded(ROBOT_SFX, hashSeed('ai-sfx', Math.floor(now / 4000), tripId));
  const line = pickSeeded(ROBOT_LINES, hashSeed('ai-line', Math.floor(now / 8000), tripId, billsClear ? 1 : 0));
  return `[${sfx}] ${line}`;
}

export function aiSfxCue(now = 0, tripId = '') {
  return pickSeeded(ROBOT_SFX, hashSeed('ai-sfx', Math.floor(now / 4000), tripId));
}

export function aiCallIn(seed) {
  return pickSeeded(ROBOT_CALLINS, seed);
}

export function aiActionAt(clock = 0) {
  const t = ((Number(clock) || 0) % AI_CYCLE_MS + AI_CYCLE_MS) % AI_CYCLE_MS;
  if (t >= AI_TOSS_START && t < AI_TOSS_END) {
    return { mode: 'toss', t, u: (t - AI_TOSS_START) / (AI_TOSS_END - AI_TOSS_START) };
  }
  return { mode: 'steer', t, u: t / AI_TOSS_START };
}

/** Passenger jolt when the bottle connects. */
export function aiPassengerJolt(clock = 0) {
  const act = aiActionAt(clock);
  if (act.mode !== 'toss' || act.u < 0.62 || act.u > 0.92) return { hit: false, x: 0, y: 0 };
  const punch = Math.sin((act.u - 0.62) / 0.3 * Math.PI);
  return { hit: true, x: punch * 10, y: punch * -6 };
}

function bottleAt(u) {
  // Dash grab (0–0.28), throw arc (0.28–0.62), impact/bounce (0.62–1).
  if (u < 0.28) return { x: 160, y: 212, rot: -20, hidden: false, held: true };
  if (u < 0.62) {
    const p = (u - 0.28) / 0.34;
    const x = 160 + (293 - 160) * p;
    const y = 212 + (150 - 212) * Math.sin(p * Math.PI) + (172 - 212) * p;
    return { x, y, rot: p * 420, hidden: false, held: false };
  }
  const p = (u - 0.62) / 0.38;
  return { x: 293 + p * 16, y: 172 + Math.sin(p * Math.PI) * 18, rot: 420 + p * 180, hidden: p > 0.9, held: false };
}

export function renderAiPortraitSvg(opts = {}) {
  const size = Math.max(16, Math.min(512, Number(opts.size) || 128));
  const name = escape(opts.name || AI_DRIVER.name.display);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 128 128" role="img" aria-label="${name}" data-ai-driver="${AI_DRIVER_ID}">
    <defs>
      <linearGradient id="ai-sk" x2="0" y2="1"><stop offset="0" stop-color="#d5eef6"/><stop offset="1" stop-color="#6f93a8"/></linearGradient>
      <linearGradient id="ai-bd" x2="1" y2="1"><stop offset="0" stop-color="#4b6580"/><stop offset="1" stop-color="#2c3e50"/></linearGradient>
    </defs>
    <rect width="128" height="128" rx="16" fill="#e8eef3"/>
    <path d="M24 128 L32 86 Q64 74 96 86 L104 128 Z" fill="url(#ai-bd)"/>
    <rect x="40" y="86" width="48" height="14" rx="3" fill="#1abc9c"/>
    <rect x="28" y="28" width="72" height="62" rx="10" fill="url(#ai-sk)" stroke="#2c3e50" stroke-width="3"/>
    <rect x="60" y="14" width="8" height="18" fill="#7f8c8d"/>
    <circle cx="64" cy="14" r="7" fill="#e74c3c"/>
    <circle cx="64" cy="14" r="3" fill="#ffd23f"/>
    <rect x="38" y="44" width="22" height="16" rx="3" fill="#0b1b22"/>
    <rect x="68" y="44" width="22" height="16" rx="3" fill="#0b1b22"/>
    <circle cx="49" cy="52" r="4.5" fill="#19e0ff"/>
    <circle cx="79" cy="52" r="4.5" fill="#19e0ff"/>
    <circle cx="47" cy="50" r="1.4" fill="#fff"/>
    <circle cx="77" cy="50" r="1.4" fill="#fff"/>
    <path d="M46 74 h36" stroke="#2c3e50" stroke-width="3" stroke-linecap="round"/>
    <path d="M50 78 h4 m6 0 h4 m6 0 h4 m6 0 h4" stroke="#19e0ff" stroke-width="2"/>
    <text x="64" y="118" text-anchor="middle" font-size="9" font-family="monospace" fill="#dfe6ed">82B</text>
  </svg>`;
}

/**
 * Silly layered clip-art: a robot claw cranks the wheel in violent yanks,
 * then grabs a water bottle and throws it at the passenger.
 */
export function renderAiDashcamDriver(x, y, { clock = 0, name = AI_DRIVER.name.display, talking = false } = {}) {
  const act = aiActionAt(clock);
  const bounce = talking ? Math.sin(clock / 120) * 2 : 0;
  const wheelYank = act.mode === 'steer'
    ? Math.sin(clock / 90) * 72 + Math.sin(clock / 26) * 28
    : 8 * Math.sin(clock / 400);
  const shoulderX = x + 10, shoulderY = y + 18;
  let elbowDeg, wristDeg, clawX, clawY;
  if (act.mode === 'steer') {
    elbowDeg = 40 + wheelYank * 0.25;
    wristDeg = wheelYank;
    clawX = 108; clawY = 279;
  } else if (act.u < 0.28) {
    const p = act.u / 0.28;
    elbowDeg = -20 - 50 * p;
    wristDeg = -30 * p;
    clawX = 160 * p + (x + 6) * (1 - p);
    clawY = 212 * p + (y + 64) * (1 - p);
  } else {
    const p = Math.min(1, (act.u - 0.28) / 0.34);
    elbowDeg = -80 + 110 * p;
    wristDeg = -40 + 90 * p;
    clawX = 160 + (293 - 160) * Math.min(1, p * 0.7);
    clawY = 200 - 40 * Math.sin(p * Math.PI);
  }
  const bottle = act.mode === 'toss' ? bottleAt(act.u) : { x: 160, y: 212, rot: -15, hidden: false, held: false };
  const arm = `<g data-ai-arm="true" stroke="#2c3e50" stroke-width="3">
    <path d="M${shoulderX} ${shoulderY} L${shoulderX + Math.cos((elbowDeg - 90) * Math.PI / 180) * 36} ${shoulderY + Math.sin((elbowDeg - 90) * Math.PI / 180) * 36}" stroke="#7f8c8d" stroke-width="14" stroke-linecap="round"/>
    <path d="M${shoulderX + Math.cos((elbowDeg - 90) * Math.PI / 180) * 36} ${shoulderY + Math.sin((elbowDeg - 90) * Math.PI / 180) * 36} L${clawX} ${clawY}" stroke="#95a5a6" stroke-width="11" stroke-linecap="round"/>
    <g transform="translate(${clawX} ${clawY}) rotate(${wristDeg})">
      <circle r="7" fill="#bdc3c7"/>
      <path d="M-3 -10 v-12 m6 12 v-12 m-3 0 l-8 -8 m8 8 l8 -8" fill="none" stroke="#7f8c8d" stroke-width="4" stroke-linecap="round"/>
    </g>
  </g>`;
  const wheel = `<g data-ai-wheel="true" transform="translate(108 279) rotate(${wheelYank})">
    <circle r="22" fill="#1f2430" stroke="#dfe6ed" stroke-width="5"/>
    <path d="M0 -18 V18 M-18 0 H18" stroke="#7f8c8d" stroke-width="3"/>
    <circle r="5" fill="#e74c3c"/>
  </g>`;
  const bottleSvg = bottle.hidden ? '' : `<g data-ai-bottle="true" transform="translate(${bottle.x} ${bottle.y}) rotate(${bottle.rot})">
    <rect x="-6" y="-16" width="12" height="26" rx="3" fill="#48c7e8" stroke="#1a5a72" stroke-width="2"/>
    <rect x="-4" y="-22" width="8" height="8" rx="1" fill="#ecf0f1" stroke="#7f8c8d"/>
    <path d="M-4 -6 h8" stroke="#ffffffaa" stroke-width="2"/>
  </g>`;
  const hit = aiPassengerJolt(clock);
  const splat = hit.hit ? `<g data-ai-impact="true" transform="translate(293 172)"><circle r="${10 + hit.x}" fill="#48c7e855" stroke="#1a5a72"/><text y="-16" text-anchor="middle" font-size="11" fill="#ffe9ae">BONK</text></g>` : '';
  const portrait = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(renderAiPortraitSvg({ size: 160, name }));
  return `<g data-ai-driver="${AI_DRIVER_ID}" transform="translate(0 ${bounce})">
    <title>${escape(name)} — autonomous robot driver</title>
    <path d="M${x - 30} ${y + 62} Q${x} ${y + 40} ${x + 30} ${y + 62} L${x + 42} ${y + 130} H${x - 42} Z" fill="#3d4a5c" stroke="#15172a" stroke-width="4"/>
    <image href="${portrait}" x="${x - 58}" y="${y - 52}" width="110" height="110"/>
    ${wheel}${arm}${bottleSvg}${splat}
    <text x="${x}" y="${y - 58}" text-anchor="middle" fill="#19e0ff" font-size="9" font-family="monospace">AUTO</text>
  </g>`;
}

export function beepPattern(now = 0) {
  const cue = aiSfxCue(now);
  const tones = cue.includes('BOOP') && cue.includes('BEEP') ? [880, 640] : cue.includes('BOOP') ? [640] : cue.includes('PING') ? [1200] : [760, 900];
  return { cue, tones };
}
