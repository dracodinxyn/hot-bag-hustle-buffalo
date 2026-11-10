/**
 * Hot Bag Hustle — fictional character identity pool (LOCAL ART MODULE)
 *
 * 300 stable adult cartoon IDs + deterministic SVG portraits for driver bubbles,
 * hire cards, customer complaints, and dashcam overlays.
 *
 * IMPORTANT
 * - Fictional staff/customer IDs only (HBH-####). Never a government ID, license,
 *   address, DOB, or document facsimile.
 * - Appearance and gameplay/risk traits are assigned independently. Do not infer
 *   medical/substance conditions from looks. `subtleDust` / impairment cues are
 *   fictional visual clues for game tone, not real-person claims or advice.
 * - No network, no external URLs, no Math.random during render.
 *
 * Public API (DOM-free):
 *   CHARACTERS, MASTER_SEED, POOL_SIZE
 *   getCharacter(id), getCharacterByIndex(i)
 *   renderPortraitSvg(idOrChar, opts?)
 *   portraitFingerprint(idOrChar, opts?)
 *   escapeXml(str)
 *   mergeVisualState(base, override)
 *   assertPoolIntegrity()  // throws on schema/uniqueness failure
 *   PROP_IDS, DASHCAM_PROPS, renderPropSvg, renderSuitcaseClosedSvg,
 *   renderSuitcaseOpenSvg, renderBroPotatoSvg, renderAgentSvg
 *   (props/cameos are NOT hireable; pool stays 300 humans)
 *
 * @example
 *   import { CHARACTERS, getCharacter, renderPortraitSvg } from './characters.mjs';
 *   const c = getCharacter('HBH-0042');
 *   const svg = renderPortraitSvg(c, { size: 64, state: { tired: 0.8 } });
 *   // gameplay: c.gameplay.substanceUseProne / sleepDeprivationProne
 *   // cosmetic: c.look.*  |  c.defaultVisualState.subtleDust
 */

import { isAiDriver, AI_DRIVER, renderAiPortraitSvg } from './ai-driver.mjs';

export const MASTER_SEED = 0x48424833; // 'HBH3'
export const POOL_SIZE = 300;
export const ID_PREFIX = 'HBH-';

// ---------- seeded PRNG (generation only; never called from render) ----------
function mulberry32(a) {
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(rng, arr) {
  return arr[(rng() * arr.length) | 0];
}

function chance(rng, p) {
  return rng() < p;
}

function clamp01(n) {
  n = Number(n);
  if (!Number.isFinite(n)) return 0;
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

function round2(n) {
  return Math.round(clamp01(n) * 100) / 100;
}

/** XML-escape user/override text before SVG insertion. */
export function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}


/** Darken/lighten a #rrggbb color. amt in [-1, 1]. */
function shadeHex(hex, amt) {
  const n = String(hex || '#888888').replace('#', '').padEnd(6, '8').slice(0, 6);
  const ch = (i) => {
    const c = parseInt(n.slice(i, i + 2), 16);
    const v = Math.max(0, Math.min(255, Math.round(c + amt * 255)));
    return v.toString(16).padStart(2, '0');
  };
  return `#${ch(0)}${ch(2)}${ch(4)}`;
}

export function mergeVisualState(base = {}, override = {}) {
  const out = {
    tired: clamp01(base.tired ?? 0),
    alert: clamp01(base.alert ?? 0),
    impairmentCue: clamp01(base.impairmentCue ?? 0),
    subtleDust: !!(base.subtleDust),
  };
  if (override && typeof override === 'object') {
    if (override.tired != null) out.tired = clamp01(override.tired);
    if (override.alert != null) out.alert = clamp01(override.alert);
    if (override.impairmentCue != null) out.impairmentCue = clamp01(override.impairmentCue);
    if (override.subtleDust != null) out.subtleDust = !!override.subtleDust;
  }
  // alert and tired compete cosmetically; prefer higher when both set
  if (out.alert > out.tired) out.tired = Math.min(out.tired, 1 - out.alert * 0.5);
  return Object.freeze(out);
}

// ---------- hand-authored feature catalogs (vector style tokens) ----------
const SKINS = [
  '#f6e0c8', '#efd0a8', '#e2b98a', '#c98c5a', '#a86b3c', '#7a4428',
  '#5c331f', '#3d2314', '#f3d1b0', '#d9a574', '#b8734a', '#8d5524',
  '#ffe0d0', '#c4a484', '#6b3f2a',
];

const HAIR_COLORS = [
  '#1a1a1a', '#2c1b12', '#4a2c17', '#6b3a1f', '#8b5a2b', '#c4a35a',
  '#e8d48b', '#f2f2f2', '#c0392b', '#2e4053', '#7d3c98', '#117a65',
  '#d35400', '#5d6d7e', '#1abc9c',
];

const SHIRT_COLORS = [
  '#e74c3c', '#3498db', '#2ecc71', '#9b59b6', '#f39c12', '#1abc9c',
  '#34495e', '#e67e22', '#95a5a6', '#16a085', '#c0392b', '#2980b9',
  '#27ae60', '#8e44ad', '#d35400', '#7f8c8d', '#fd79a8', '#00cec9',
];

const FIRST = [
  'Ziggy', 'Marnie', 'Pax', 'Lula', 'Theo', 'Bess', 'Otto', 'Nia', 'Finn', 'Greta',
  'Jax', 'Opal', 'Remy', 'Suki', 'Wes', 'Ida', 'Quinn', 'Bea', 'Cruz', 'Dot',
  'Hank', 'Ivy', 'Jules', 'Kit', 'Len', 'Mo', 'Ned', 'Ora', 'Pip', 'Rae',
  'Sid', 'Tess', 'Uma', 'Vic', 'Wren', 'Xan', 'Yuri', 'Zed', 'Ash', 'Bo',
  'Cleo', 'Dale', 'Echo', 'Faye', 'Gus', 'Hana', 'Ike', 'Jo', 'Kade', 'Lux',
  'Mira', 'Noel', 'Onyx', 'Pearl', 'Rook', 'Sage', 'Tate', 'Vera', 'Wynn',
  'Pepper', 'Noodle', 'Biscuit', 'Mango', 'Pesto', 'Waffles', 'Juniper', 'Sable',
  'Chunk', 'Dottie', 'Skip', 'Lark', 'Beans', 'Rhubarb', 'Twix', 'Gizmo',
  'Sassy', 'Puddle', 'Chip', 'Barb', 'Dewey', 'Fizz', 'Gumbo', 'Huckle',
  'Iggy', 'Jelly', 'Kiki', 'Loaf', 'Moth', 'Nugget', 'Olive', 'Pickle',
  'Quince', 'Ruckus', 'Scooter', 'Tater', 'Uli', 'Vesper', 'Wobble', 'Yoyo',
];

const LAST = [
  'Pickleford', 'Noodleman', 'Bumbleton', 'Snaggle', 'Wobblecheek', 'Fizzwick',
  'Crumbly', 'Twitchworth', 'Giggleton', 'Blunderbuss', 'McSprocket', 'Doodlebug',
  'Pumpernickel', 'Squintley', 'Hiccupson', 'Freckleton', 'Wigglesworth', 'Bapstein',
  'Mugwort', 'Taterhausen', 'Snoozleton', 'Clankers', 'Puddlefoot', 'Zestini',
  'Rambunct', 'Fluffernut', 'Gobstop', 'Quirkle', 'Beanbaggins', 'Mustachio',
  'Lopsided', 'Guffaw', 'Whiskerby', 'Jellyknee', 'Biscotti', 'Trampoline',
  'Ketchupski', 'Napsack', 'Gumball', 'Scribble', 'Torque', 'Waffleiron',
  'Pogo', 'Dandruff', 'Seltzer', 'Moonboot', 'Crayon', 'Sockpuppet',
  'Bagelman', 'Hornsworth', 'McNugget', 'Spoons', 'Gravyboat', 'Sidequest',
  'Fenderbender', 'Cupholder', 'Wingsauce', 'Detour', 'Honkington', 'Mapless',
  'Turnsignal', 'Pothole', 'Snackwell', 'Glovebox', 'Dashcam', 'Foghorn',
  'Reroute', 'Crouton', 'Subwayadjacent', 'Buffalotti', 'Zamboni', 'Meatball',
];

const BIOS = [
  'Swears the radio only works if you yell at it first.',
  'Collects novelty bottle caps and unpaid parking advice.',
  'Once delivered soup through a blizzard for bragging rights.',
  'Claims to have invented a better cup holder. Has not.',
  'Keeps a lucky spoon in the glovebox for no reason.',
  'Narrates traffic like a nature documentary.',
  'Will rate every driveway on a secret 10-point scale.',
  'Practices speeches to houseplants between shifts.',
  'Believes every alley is a shortcut until proven otherwise.',
  'Owns three identical jackets and still loses one weekly.',
  'Treats every speed bump like a personal betrayal.',
  'Keeps a spreadsheet of which horns sound lonely.',
  'Would fight a vending machine for a coworker.',
  'Hums the same eight notes at every red light.',
  'Has a loyalty punch card for a car wash that closed.',
  'Introduces the car to passengers by name.',
  'Once tried to tip a traffic cone and still stands by it.',
  'Uses turn signals as a love language.',
  'Brings extra napkins “for the plot.”',
  'Claims Buffalo weather personally texts them.',
  'Keeps snacks organized by emotional urgency.',
  'Waves at buses like they are cousins.',
  'Can identify potholes by pitch.',
  'Leaves encouraging notes on receipts, unprompted.',
];

const QUIRKS = [
  'Always holds a coffee cup like it owes them money.',
  'Talks to the blinker when it “does a good job.”',
  'Wears one glove for luck and one for dignity.',
  'Collects parking tickets as if they were baseball cards.',
  'Refuses to start the car until a pep talk is delivered.',
  'Keeps a tiny trophy on the dash for surviving Tuesdays.',
  'Salutes every statue, even the abstract ones.',
  'Uses a paper map of a city that is not Buffalo, for vibes.',
  'Names every pothole after a former boss.',
  'Practices acceptance speeches at drive-thrus.',
  'Carries a rubber duck “in case of negotiations.”',
  'Insists the seatbelt is a close personal friend.',
  'Rates clouds out loud, unprompted.',
  'Keeps a spare hat for the spare hat.',
  'Whispers thank-you to functioning engines.',
  'Has a catchphrase that is just a honk description.',
  'Takes the scenic route around their own thoughts.',
  'Clips coupons for businesses that do not exist.',
];

const CLUES = [
  'Looks perfectly ordinary except for a faint bakery-sugar look under one nostril.',
  'Sunglasses indoors, talking gently to a cup holder.',
  'Bug-eyed and wholesome, like a surprised golden retriever in a coat.',
  'Walks like the floor is making secret announcements.',
  'Blinks in Morse code that probably just says “snack.”',
  'Always seems one nap short of a manifesto.',
  'Has the calm of someone who just out-argued a vending machine.',
  'A little too interested in fountains as a travel option.',
  'Keeps checking a pocket where a sandwich used to live.',
  'Looks strung out in a cartoon way: shades, lag, jazz hands.',
  'Neat hair, neat shirt, and one wildly suspicious sticker.',
  'Smiles like they just got away with a legal left turn.',
  'Carries the energy of a slightly haunted thermos.',
  'Normal face, extraordinary relationship with ketchup.',
  'Moves as if gravity is a rumor they only partly believe.',
];

const HABITS = [
  'Will assign a theme song to every delivery bag.',
  'Does a tiny dance at green lights, professionally.',
  'Apologizes to curbs after bumping them.',
  'Keeps a running monologue about gravy science.',
  'High-fives the rearview when a merge succeeds.',
  'Takes attendance of all passengers, including groceries.',
  'Leaves the radio on a station that is mostly static and hope.',
  'Marks good parking jobs with a private fireworks sound.',
];

const DASHCAM_QUIPS = [
  'If we hit a pothole, I am naming it.',
  'Tell the soup I believe in it.',
  'I have given the GPS a nickname and it hates that.',
  'This lane is my emotional support lane.',
  'I am once again asking the cup holder for courage.',
  'Buffalo, please hold while I invent a turn.',
  'The horn and I have an understanding.',
  'I am not lost. I am gathering context.',
  'Seatbelt check. Destiny check. Snack check.',
  'If anyone needs me, I am in a relationship with this route.',
  'The dashboard lights are doing community theater.',
  'I would like to speak to the manager of this pothole.',
];

const PERSONALITY_VIBES = [
  'chipper', 'deadpan', 'chaotic', 'earnest', 'sarcastic', 'dreamy', 'gruff', 'bubbly',
  'solemnly goofy', 'overcaffeinated', 'sleepy-zen', 'pageant-host', 'whisper-coach',
];

const FACE_SHAPES = ['round', 'oval', 'square', 'pear', 'heart', 'long'];
const HAIR_STYLES = ['buzz', 'short', 'side', 'pompadour', 'bob', 'afro', 'tufts', 'bald', 'mullet', 'buns', 'spiky', 'wave'];
const BROW_STYLES = ['flat', 'arch', 'unibrow', 'asymmetric', 'bushy', 'thin', 'raised'];
const EYE_STYLES = ['normal', 'narrow', 'wide', 'bug', 'sleepy', 'squint', 'dot'];
const NOSE_STYLES = ['button', 'long', 'hook', 'blob', 'tiny', 'ski'];
const MOUTH_STYLES = ['smile', 'flat', 'grin', 'pout', 'smirk', 'open'];
const CHIN_STYLES = ['normal', 'tiny', 'huge', 'dimple', 'pointy'];
const GLASSES = ['none', 'round', 'square', 'sun', 'bugeye', 'half'];
const HATS = ['none', 'beanie', 'cap', 'visor', 'bowler', 'bandana', 'cone', 'propeller', 'bucket', 'earmuffs'];
const FACIAL_HAIR = ['none', 'stache', 'goatee', 'soul', 'fuzz'];
const EARS = ['normal', 'stickout', 'tiny'];
const SHIRT_CUTS = ['crew', 'vneck', 'hoodie', 'polo', 'tank', 'hawaiian'];
const PRONOUNS = ['she/her', 'he/him', 'they/them'];

function makeId(i) {
  return `${ID_PREFIX}${String(i + 1).padStart(4, '0')}`;
}

const IRIS = ['#3b2a1a', '#4a6a3a', '#3a5a8a', '#6b4a2a', '#3d4a4f', '#5a3a2a', '#2f4f4f', '#4e3b1f'];

function pickFinish(rng) {
  const r = rng();
  if (r < 0.32) return 'derpy';
  if (r < 0.70) return 'regular';
  if (r < 0.88) return 'perfect';
  return 'uncanny';
}

function buildLook(rng) {
  const glasses = pick(rng, GLASSES);
  const eyes = pick(rng, EYE_STYLES);
  const finish = pickFinish(rng);
  const look = {
    skin: pick(rng, SKINS),
    hairColor: pick(rng, HAIR_COLORS),
    hair: pick(rng, HAIR_STYLES),
    face: pick(rng, FACE_SHAPES),
    brows: pick(rng, BROW_STYLES),
    eyes,
    nose: pick(rng, NOSE_STYLES),
    mouth: pick(rng, MOUTH_STYLES),
    chin: pick(rng, CHIN_STYLES),
    freckles: chance(rng, 0.35),
    facialHair: pick(rng, FACIAL_HAIR),
    glasses,
    hat: pick(rng, HATS),
    shirt: pick(rng, SHIRT_COLORS),
    shirtCut: pick(rng, SHIRT_CUTS),
    ears: pick(rng, EARS),
    // purely cosmetic asymmetry / doodads
    quirkBrowsOffset: round2(rng() * 0.6 - 0.1),
    leftEarScale: round2(0.85 + rng() * 0.35),
    rightEarScale: round2(0.85 + rng() * 0.35),
    cheekBlush: chance(rng, 0.4),
    mole: chance(rng, 0.25) ? Object.freeze({ x: round2(0.55 + rng() * 0.2), y: round2(0.45 + rng() * 0.2) }) : null,
    finish,
    iris: pick(rng, IRIS),
  };
  if (finish === 'derpy') {
    look.quirkBrowsOffset = round2(0.28 + rng() * 0.45);
    look.leftEarScale = round2(0.68 + rng() * 0.28);
    look.rightEarScale = round2(1.08 + rng() * 0.38);
    look.cheekBlush = chance(rng, 0.22);
  } else if (finish === 'perfect' || finish === 'uncanny') {
    look.quirkBrowsOffset = round2(rng() * 0.06);
    look.leftEarScale = 1;
    look.rightEarScale = 1;
    look.cheekBlush = true;
    if (finish === 'uncanny') {
      if (look.brows === 'unibrow' || look.brows === 'asymmetric') look.brows = 'arch';
      if (look.mouth === 'frown' || look.mouth === 'open') look.mouth = 'smirk';
    }
  }
  return look;
}

function applyStrungLook(look, gameplay, rng) {
  // Optional visual echo for a subset of substance-prone IDs: sunglasses or bug eyes.
  if (gameplay.substanceUseProne && chance(rng, 0.65)) {
    if (chance(rng, 0.5)) look.glasses = look.glasses === 'none' ? 'sun' : look.glasses;
    else look.eyes = 'bug';
    if (chance(rng, 0.35) && look.hat === 'none') look.hat = pick(rng, ['beanie', 'bucket', 'bandana']);
  }
  return look;
}

/**
 * Assign gameplay/story traits independently of look tokens.
 * A separate visual-state pass may *optionally* echo story for some IDs,
 * but many normals keep hidden risk and many bug-eyes stay wholesome.
 */
function buildGameplay(rng) {
  return Object.freeze({
    sleepNeed: pick(rng, ['normal', 'light', 'heavy']),
    sleepDeprivationProne: chance(rng, 0.18),
    substanceUseProne: chance(rng, 0.14), // fictional gameplay flag only
    riskTolerance: round2(rng()),
    reliability: round2(0.25 + rng() * 0.7),
    customerComplaintProne: round2(rng() * 0.7),
    nightOwl: chance(rng, 0.35),
  });
}

function buildDefaultVisualState(rng, look, gameplay) {
  // Independent base rolls…
  let tired = chance(rng, 0.2) ? round2(0.4 + rng() * 0.5) : round2(rng() * 0.25);
  let impairmentCue = 0;
  let subtleDust = false;
  let alert = round2(rng() * 0.3);

  // Optional echo for a subset: strung-out *look* when story says so — not required.
  if (gameplay.substanceUseProne && chance(rng, 0.55)) {
    impairmentCue = round2(0.45 + rng() * 0.5);
    if (chance(rng, 0.65)) {
      // prefer sunglasses / bug eyes already present, else bump cue only
      if (look.glasses === 'none' && chance(rng, 0.5)) {
        // cannot mutate frozen look; cue alone + tired
      }
    }
    tired = Math.max(tired, round2(0.35 + rng() * 0.4));
  }
  if (gameplay.sleepDeprivationProne && chance(rng, 0.5)) {
    tired = Math.max(tired, round2(0.5 + rng() * 0.45));
  }

  // Hidden-risk normals: ordinary look, subtle dust clue (user ask)
  if (!gameplay.substanceUseProne && chance(rng, 0.06)) {
    subtleDust = true;
  }
  // Also some substanceUseProne with ordinary eyes/glasses and ONLY dust
  if (gameplay.substanceUseProne && look.eyes === 'normal' && look.glasses === 'none' && chance(rng, 0.4)) {
    subtleDust = true;
    impairmentCue = Math.min(impairmentCue, 0.25);
  }
  // Bug-eyed wholesome: ensure some bug/sun looks have ZERO substance flag (handled by independence;
  // here we just don't force dust on them)
  if ((look.eyes === 'bug' || look.glasses === 'bugeye' || look.glasses === 'sun') && !gameplay.substanceUseProne) {
    impairmentCue = 0;
    subtleDust = false;
  }

  return Object.freeze({
    tired: round2(tired),
    alert: round2(alert),
    impairmentCue: round2(impairmentCue),
    subtleDust,
  });
}

function buildCharacter(index, rng) {
  const id = makeId(index);
  const gameplay = buildGameplay(rng);
  const look = Object.freeze(applyStrungLook(buildLook(rng), gameplay, rng));
  const defaultVisualState = buildDefaultVisualState(rng, look, gameplay);
  const first = pick(rng, FIRST);
  const last = pick(rng, LAST);
  const nick = chance(rng, 0.22) ? pick(rng, ['Two Soups', 'Lefty', 'Hot Bag', 'Skip', 'Maps', 'Honk', 'Gravy', 'Wings', 'Detour', 'Spoon']) : '';
  const display = nick ? `${first} "${nick}" ${last}` : `${first} ${last}`;
  const clue = gameplay.substanceUseProne && (look.glasses === 'sun' || look.eyes === 'bug')
    ? pick(rng, CLUES.filter((c) => /strung|Sunglasses|Bug-eyed|lag|shade/i.test(c)).concat(['Looks strung out in a cartoon way: shades, lag, jazz hands.']))
    : defaultVisualState.subtleDust
      ? 'Looks perfectly ordinary except for a faint bakery-sugar look under one nostril.'
      : pick(rng, CLUES);
  return Object.freeze({
    id,
    index,
    seed: (MASTER_SEED ^ (index * 0x9E3779B9)) >>> 0,
    name: Object.freeze({ first, last, nick, display }),
    pronouns: pick(rng, PRONOUNS),
    bio: pick(rng, BIOS),
    look,
    personality: Object.freeze({
      vibe: pick(rng, PERSONALITY_VIBES),
      quirk: pick(rng, QUIRKS),
      clue,
      habit: pick(rng, HABITS),
      dashcamQuip: pick(rng, DASHCAM_QUIPS),
    }),
    gameplay,
    defaultVisualState,
    // Field guide for integrator:
    // look.* + defaultVisualState.* = cosmetic / portrait
    // gameplay.* = schedule/risk/hire systems (not drawn unless integrator maps them)
  });
}

function generatePool() {
  const list = [];
  const usedNames = new Set();
  for (let i = 0; i < POOL_SIZE; i++) {
    const rng = mulberry32((MASTER_SEED ^ (i * 0x85EBCA77) ^ 0xC2B2AE35) >>> 0);
    let c = buildCharacter(i, rng);
    // mild name collision repair without Math.random
    let guard = 0;
    while (usedNames.has(c.name.display) && guard < 8) {
      const rng2 = mulberry32((c.seed + guard * 97) >>> 0);
      const first = pick(rng2, FIRST);
      const last = pick(rng2, LAST);
      const nick = c.name.nick || '';
      c = Object.freeze({
        ...c,
        name: Object.freeze({ first, last, nick, display: nick ? `${first} "${nick}" ${last}` : `${first} ${last}` }),
      });
      guard++;
    }
    usedNames.add(c.name.display);
    list.push(c);
  }
  // Post-pass guarantees: enough dust-normals, enough wholesome bug-eyes, enough strung visuals
  enforceDiversityQuotas(list);
  return Object.freeze(list);
}

function enforceDiversityQuotas(list) {
  // Mutating frozen objects isn't allowed — we rebuild specific slots via Object.assign pattern
  // by replacing array entries with new frozen objects.
  const isBugish = (c) => c.look.eyes === 'bug' || c.look.glasses === 'bugeye' || c.look.glasses === 'sun';
  const isPlain = (c) => c.look.eyes === 'normal' && (c.look.glasses === 'none' || c.look.glasses === 'round');

  // Ensure ≥25 wholesome bugish (no substance, no dust)
  let wholesomeBug = list.filter((c) => isBugish(c) && !c.gameplay.substanceUseProne && !c.defaultVisualState.subtleDust).length;
  for (let i = 0; i < list.length && wholesomeBug < 25; i++) {
    const c = list[i];
    if (isBugish(c) && c.gameplay.substanceUseProne) {
      list[i] = Object.freeze({
        ...c,
        gameplay: Object.freeze({ ...c.gameplay, substanceUseProne: false }),
        defaultVisualState: Object.freeze({
          ...c.defaultVisualState,
          impairmentCue: 0,
          subtleDust: false,
          tired: Math.min(c.defaultVisualState.tired, 0.35),
        }),
      });
      wholesomeBug++;
    }
  }

  // Ensure ≥12 plain-looking with subtleDust (hidden-clue normals / mixed)
  let dustyPlain = list.filter((c) => isPlain(c) && c.defaultVisualState.subtleDust).length;
  for (let i = 0; i < list.length && dustyPlain < 12; i++) {
    const c = list[i];
    if (isPlain(c) && !c.defaultVisualState.subtleDust && !isBugish(c)) {
      list[i] = Object.freeze({
        ...c,
        defaultVisualState: Object.freeze({ ...c.defaultVisualState, subtleDust: true }),
      });
      dustyPlain++;
    }
  }

  // Ensure ≥20 substanceUseProne with visible tired/impairment OR sun/bug (strung-out vibe)
  let strung = list.filter((c) => c.gameplay.substanceUseProne && (c.defaultVisualState.impairmentCue > 0.4 || c.defaultVisualState.tired > 0.55 || isBugish(c))).length;
  for (let i = 0; i < list.length && strung < 20; i++) {
    const c = list[i];
    if (c.gameplay.substanceUseProne && c.defaultVisualState.impairmentCue < 0.4) {
      list[i] = Object.freeze({
        ...c,
        defaultVisualState: Object.freeze({
          ...c.defaultVisualState,
          impairmentCue: 0.7,
          tired: Math.max(c.defaultVisualState.tired, 0.6),
        }),
      });
      strung++;
    }
  }

  // Ensure a visible derpy ↔ uncanny art spectrum without touching dust / strung tells.
  const recount = (fin) => list.filter((c) => c.look.finish === fin).length;
  let derpyN = recount('derpy');
  for (let i = 0; i < list.length && derpyN < 50; i++) {
    const c = list[i];
    if (c.look.finish === 'regular') {
      list[i] = Object.freeze({
        ...c,
        look: Object.freeze({ ...c.look, finish: 'derpy', quirkBrowsOffset: Math.max(0.3, c.look.quirkBrowsOffset), leftEarScale: 0.75, rightEarScale: 1.22 }),
      });
      derpyN++;
    }
  }
  let uncannyN = recount('uncanny');
  for (let i = list.length - 1; i >= 0 && uncannyN < 22; i--) {
    const c = list[i];
    if (c.look.finish === 'regular' || c.look.finish === 'perfect') {
      list[i] = Object.freeze({
        ...c,
        look: Object.freeze({ ...c.look, finish: 'uncanny', quirkBrowsOffset: 0, leftEarScale: 1, rightEarScale: 1, cheekBlush: true }),
      });
      uncannyN++;
    }
  }
  let perfectN = recount('perfect');
  for (let i = 0; i < list.length && perfectN < 22; i++) {
    const c = list[i];
    if (c.look.finish === 'regular') {
      list[i] = Object.freeze({
        ...c,
        look: Object.freeze({ ...c.look, finish: 'perfect', quirkBrowsOffset: 0, leftEarScale: 1, rightEarScale: 1, cheekBlush: true }),
      });
      perfectN++;
    }
  }
}

export const CHARACTERS = generatePool();

const BY_ID = new Map(CHARACTERS.map((c) => [c.id, c]));

export function getCharacter(id) {
  if (isAiDriver(id) || id === AI_DRIVER) return AI_DRIVER;
  const c = BY_ID.get(String(id));
  if (!c) throw new Error(`Unknown character id: ${id}`);
  return c;
}

export function getCharacterByIndex(i) {
  if (!Number.isInteger(i) || i < 0 || i >= CHARACTERS.length) throw new Error(`Bad index ${i}`);
  return CHARACTERS[i];
}

// ---------- SVG geometry helpers (deterministic; no RNG) ----------
function faceGeom(face) {
  switch (face) {
    case 'square': return { rx: 38, ry: 38, cy: 58 };
    case 'pear': return { rx: 40, ry: 44, cy: 60 };
    case 'heart': return { rx: 36, ry: 40, cy: 56 };
    case 'long': return { rx: 32, ry: 46, cy: 58 };
    case 'oval': return { rx: 34, ry: 42, cy: 57 };
    default: return { rx: 40, ry: 40, cy: 58 };
  }
}

function hairShine(look, fg) {
  if (!look.hair || look.hair === 'bald') return '';
  const amt = look.finish === 'uncanny' ? 0.36 : look.finish === 'perfect' ? 0.28 : look.finish === 'derpy' ? 0.12 : 0.2;
  const hi = shadeHex(look.hairColor, amt);
  const top = fg.cy - fg.ry;
  const op = look.finish === 'derpy' ? 0.35 : 0.7;
  return `<path d="M${64 - fg.rx * 0.42},${top + 14} q${fg.rx * 0.4},-9 ${fg.rx * 0.72},3" fill="none" stroke="${hi}" stroke-width="2.2" stroke-linecap="round" opacity="${op}"/>`;
}

function hairPaths(look, fg) {
  const hc = look.hairColor;
  const top = fg.cy - fg.ry;
  switch (look.hair) {
    case 'bald':
      return '';
    case 'buzz':
      return `<ellipse cx="64" cy="${top + 10}" rx="${fg.rx - 2}" ry="14" fill="${hc}"/>`;
    case 'afro':
      return `<circle cx="64" cy="${top + 6}" r="${fg.rx + 10}" fill="${hc}"/>`;
    case 'tufts':
      return `<path d="M${64 - fg.rx + 8},${top + 18} q-8,-28 0,-32 q12,10 18,4 q6,-20 16,-8 q8,18 14,6 q10,22 0,30 z" fill="${hc}"/>`;
    case 'pompadour':
      return `<path d="M${64 - fg.rx + 6},${top + 22} c0,-40 50,-48 58,-10 c-18,-6 -30,8 -40,12 z" fill="${hc}"/>`;
    case 'mullet':
      return `<ellipse cx="64" cy="${top + 12}" rx="${fg.rx}" ry="16" fill="${hc}"/><path d="M${64 - fg.rx},${fg.cy} q-6,30 0,40 h${fg.rx * 2} q6,-10 0,-40 z" fill="${hc}"/>`;
    case 'buns':
      return `<circle cx="${64 - fg.rx + 4}" cy="${top + 8}" r="12" fill="${hc}"/><circle cx="${64 + fg.rx - 4}" cy="${top + 8}" r="12" fill="${hc}"/><ellipse cx="64" cy="${top + 14}" rx="${fg.rx - 4}" ry="12" fill="${hc}"/>`;
    case 'spiky':
      return `<path d="M${64 - fg.rx + 4},${top + 20} l8,-28 8,22 8,-30 8,28 8,-24 8,26 8,-20 6,24 z" fill="${hc}"/>`;
    case 'bob':
      return `<path d="M${64 - fg.rx - 2},${fg.cy + 8} q-4,-50 ${fg.rx + 2},-54 q${fg.rx + 6},4 ${fg.rx + 2},54 q-20,16 -${fg.rx + 2},16 q-${fg.rx},0 -${fg.rx + 2},-16 z" fill="${hc}"/>`;
    case 'side':
      return `<path d="M${64 - fg.rx + 4},${top + 24} c10,-36 50,-28 58,-4 c-24,-8 -40,10 -50,18 z" fill="${hc}"/><path d="M${64 + 10},${top + 20} q20,10 18,50 h-10 z" fill="${hc}"/>`;
    case 'wave':
      return `<path d="M${64 - fg.rx},${top + 26} q16,-36 40,-28 q24,-10 40,20 q-30,-6 -40,8 q-18,6 -40,0 z" fill="${hc}"/>`;
    default: // short
      return `<ellipse cx="64" cy="${top + 12}" rx="${fg.rx - 1}" ry="16" fill="${hc}"/>`;
  }
}

function earSvg(look, fg, side) {
  const scale = side === 'L' ? look.leftEarScale : look.rightEarScale;
  const baseR = look.ears === 'tiny' ? 6 : look.ears === 'stickout' ? 12 : 9;
  const r = baseR * scale;
  const cx = side === 'L' ? 64 - fg.rx + 2 : 64 + fg.rx - 2;
  const cy = fg.cy;
  const inner = shadeHex(look.skin, -0.1);
  return `<ellipse cx="${cx}" cy="${cy}" rx="${r * 0.7}" ry="${r}" fill="${look.skin}" stroke="#00000028" stroke-width="1"/>
    <ellipse cx="${cx + (side === 'L' ? 1.2 : -1.2)}" cy="${cy}" rx="${r * 0.32}" ry="${r * 0.55}" fill="${inner}" opacity="0.45"/>`;
}

function eyesSvg(look, state, fg) {
  const y = fg.cy - 6;
  let eyeR = 6;
  if (look.eyes === 'bug') eyeR = 10;
  if (look.eyes === 'wide') eyeR = 8;
  if (look.eyes === 'narrow' || look.eyes === 'squint') eyeR = 4;
  if (look.eyes === 'dot') eyeR = 3;
  if (look.eyes === 'sleepy' || state.tired > 0.55) eyeR = Math.max(3, eyeR - 2);

  const gap = 16;
  const lx = 64 - gap;
  const rx = 64 + gap;
  const bag = state.tired > 0.45
    ? `<path d="M${lx - 8},${y + 8} q8,6 16,0" fill="none" stroke="#00000033" stroke-width="2"/>
       <path d="M${rx - 8},${y + 8} q8,6 16,0" fill="none" stroke="#00000033" stroke-width="2"/>`
    : '';

  if (look.eyes === 'squint' || (state.tired > 0.75 && look.eyes !== 'bug')) {
    return `${bag}<path d="M${lx - 8},${y} h16" stroke="#222" stroke-width="2" stroke-linecap="round"/>
            <path d="M${rx - 8},${y} h16" stroke="#222" stroke-width="2" stroke-linecap="round"/>`;
  }

  const pupil = state.impairmentCue > 0.55 ? eyeR * 0.85 : eyeR * 0.45;
  const finish = look.finish || 'regular';
  const sclera = state.impairmentCue > 0.4 ? '#ffe8e8' : finish === 'uncanny' ? '#fffaf6' : '#fffdf8';
  const iris = look.iris || '#3b2a1a';
  // Derpy pupils wander independently; glamorous ones stay laser-aligned.
  const ldx = finish === 'derpy' ? -pupil * 0.35 : finish === 'uncanny' ? pupil * 0.05 : 0;
  const ldy = finish === 'derpy' ? pupil * 0.22 : 0;
  const rdx = finish === 'derpy' ? pupil * 0.4 : finish === 'uncanny' ? pupil * 0.05 : 0;
  const rdy = finish === 'derpy' ? -pupil * 0.18 : 0;
  const irisR = Math.max(pupil + 0.8, eyeR * 0.62);
  const lid = finish === 'derpy' ? '' : `<path d="M${lx - eyeR},${y - eyeR * 0.75} q${eyeR},${-eyeR * 0.35} ${eyeR * 2},0" fill="none" stroke="#00000022" stroke-width="1.2"/>
    <path d="M${rx - eyeR},${y - eyeR * 0.75} q${eyeR},${-eyeR * 0.35} ${eyeR * 2},0" fill="none" stroke="#00000022" stroke-width="1.2"/>`;
  const lashes = (finish === 'perfect' || finish === 'uncanny')
    ? `<path d="M${lx - eyeR * 0.9},${y - eyeR * 0.6} l-1.5 -3.5 M${lx},${y - eyeR * 0.85} l0 -3.6 M${lx + eyeR * 0.9},${y - eyeR * 0.6} l1.5 -3.5" stroke="#1a120c" stroke-width="1.1" stroke-linecap="round"/>
       <path d="M${rx - eyeR * 0.9},${y - eyeR * 0.6} l-1.5 -3.5 M${rx},${y - eyeR * 0.85} l0 -3.6 M${rx + eyeR * 0.9},${y - eyeR * 0.6} l1.5 -3.5" stroke="#1a120c" stroke-width="1.1" stroke-linecap="round"/>`
    : '';
  const oneEye = (cx, dx, dy) =>
    `<circle cx="${cx}" cy="${y}" r="${eyeR}" fill="${sclera}" stroke="#00000014" stroke-width="0.6"/>
     <circle cx="${cx + dx}" cy="${y + dy}" r="${irisR}" fill="${iris}"/>
     <circle cx="${cx + dx}" cy="${y + dy}" r="${pupil}" fill="#1a120c"/>
     <circle cx="${cx + dx + pupil * 0.32}" cy="${y + dy - pupil * 0.32}" r="${Math.max(1, pupil * 0.28)}" fill="#fff"/>
     ${finish === 'uncanny' || finish === 'perfect' ? `<circle cx="${cx + dx - pupil * 0.28}" cy="${y + dy + pupil * 0.22}" r="${Math.max(0.6, pupil * 0.14)}" fill="#fff8"/>` : ''}`;

  return `${bag}${lid}${oneEye(lx, ldx, ldy)}${oneEye(rx, rdx, rdy)}${lashes}`;
}

function browsSvg(look, fg) {
  const y = fg.cy - 18 + (look.quirkBrowsOffset * 6);
  const color = '#2a1a10';
  const L = (yOff, tilt) =>
    `<path d="M${64 - 28},${y + yOff} q14,${tilt} 26,${tilt * 0.2}" fill="none" stroke="${color}" stroke-width="${look.brows === 'bushy' ? 4 : look.brows === 'thin' ? 1.5 : 2.5}" stroke-linecap="round"/>`;
  const R = (yOff, tilt) =>
    `<path d="M${64 + 2},${y + yOff} q14,${tilt} 26,${tilt * 0.2}" fill="none" stroke="${color}" stroke-width="${look.brows === 'bushy' ? 4 : look.brows === 'thin' ? 1.5 : 2.5}" stroke-linecap="round"/>`;
  switch (look.brows) {
    case 'unibrow':
      return `<path d="M${64 - 28},${y} h56" stroke="${color}" stroke-width="3.5" stroke-linecap="round"/>`;
    case 'asymmetric':
      return L(-2, -6) + R(4, 8);
    case 'raised':
      return L(-6, -8) + R(-6, -8);
    case 'arch':
      return L(0, -10) + R(0, -10);
    case 'thin':
      return L(0, -2) + R(0, -2);
    case 'bushy':
      return L(0, -4) + R(0, -4);
    default:
      return L(0, 0) + R(0, 0);
  }
}

function noseSvg(look, fg) {
  const y = fg.cy + 4;
  switch (look.nose) {
    case 'long':
      return `<path d="M64,${y - 10} q6,18 0,22" fill="none" stroke="#00000055" stroke-width="2"/>`;
    case 'hook':
      return `<path d="M64,${y - 8} q10,10 2,20" fill="none" stroke="#00000066" stroke-width="2.5"/>`;
    case 'tiny':
      return `<circle cx="64" cy="${y + 4}" r="2.5" fill="#00000033"/>`;
    case 'ski':
      return `<path d="M60,${y - 6} h8 l2,14 h-12 z" fill="#00000022"/>`;
    case 'blob':
      return `<ellipse cx="64" cy="${y + 6}" rx="8" ry="6" fill="#00000028"/>`;
    default:
      return `<path d="M60,${y + 6} q4,4 8,0" fill="none" stroke="#00000044" stroke-width="2"/>`;
  }
}

function mouthSvg(look, state, fg) {
  const y = fg.cy + 22;
  if (state.tired > 0.7) {
    return `<path d="M${64 - 10},${y + 2} q10,4 20,0" fill="none" stroke="#5a3030" stroke-width="2"/>`;
  }
  switch (look.mouth) {
    case 'grin':
      return `<path d="M${64 - 16},${y - 2} q16,16 32,0" fill="#5a2030" stroke="#3a1018" stroke-width="1"/><path d="M${64 - 12},${y} q12,8 24,0" fill="#f5d0c8"/>`;
    case 'pout':
      return `<ellipse cx="64" cy="${y}" rx="8" ry="5" fill="#c06070"/>`;
    case 'smirk':
      return `<path d="M${64 - 8},${y} q12,8 20,-2" fill="none" stroke="#5a3030" stroke-width="2.5" stroke-linecap="round"/>`;
    case 'open':
      return `<ellipse cx="64" cy="${y + 2}" rx="7" ry="6" fill="#3a1018"/>`;
    case 'flat':
      return `<path d="M${64 - 12},${y} h24" stroke="#5a3030" stroke-width="2" stroke-linecap="round"/>`;
    default:
      return `<path d="M${64 - 12},${y} q12,10 24,0" fill="none" stroke="#5a3030" stroke-width="2.5" stroke-linecap="round"/>`;
  }
}

function chinSvg(look, fg) {
  const y = fg.cy + fg.ry - 6;
  if (look.chin === 'huge') return `<ellipse cx="64" cy="${y + 4}" rx="16" ry="10" fill="${look.skin}" stroke="#00000022"/>`;
  if (look.chin === 'tiny') return `<ellipse cx="64" cy="${y}" rx="6" ry="4" fill="${look.skin}" stroke="#00000018"/>`;
  if (look.chin === 'dimple') return `<circle cx="64" cy="${y}" r="2" fill="#00000033"/>`;
  if (look.chin === 'pointy') return `<path d="M${64 - 10},${y - 4} L64,${y + 10} L${64 + 10},${y - 4}" fill="${look.skin}"/>`;
  return '';
}

function facialHairSvg(look, fg) {
  const c = look.hairColor;
  const y = fg.cy + 18;
  switch (look.facialHair) {
    case 'stache':
      return `<path d="M${64 - 14},${y} q7,-8 14,0 q7,8 14,0" fill="${c}"/>`;
    case 'goatee':
      return `<ellipse cx="64" cy="${y + 12}" rx="7" ry="10" fill="${c}"/>`;
    case 'soul':
      return `<ellipse cx="64" cy="${y + 14}" rx="4" ry="6" fill="${c}"/>`;
    case 'fuzz':
      return `<path d="M${64 - 18},${y + 4} q18,10 36,0" fill="none" stroke="${c}" stroke-width="3" opacity="0.7"/>`;
    default:
      return '';
  }
}

function glassesSvg(look, fg) {
  if (look.glasses === 'none') return '';
  const y = fg.cy - 6;
  const sun = look.glasses === 'sun' || look.glasses === 'bugeye';
  const fill = sun ? '#111111cc' : '#ffffff55';
  const stroke = '#222';
  const r = look.glasses === 'bugeye' ? 14 : look.glasses === 'round' ? 10 : 9;
  if (look.glasses === 'half') {
    return `<path d="M${64 - 26},${y} h20 M${64 + 6},${y} h20 M${64 - 6},${y} h12" stroke="${stroke}" stroke-width="2"/>`;
  }
  const shape = look.glasses === 'square'
    ? `<rect x="${64 - 26}" y="${y - r}" width="${r * 2}" height="${r * 2}" rx="2" fill="${fill}" stroke="${stroke}" stroke-width="2"/>
       <rect x="${64 + 6}" y="${y - r}" width="${r * 2}" height="${r * 2}" rx="2" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`
    : `<circle cx="${64 - 16}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>
       <circle cx="${64 + 16}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
  return `${shape}<path d="M${64 - 6},${y} h12" stroke="${stroke}" stroke-width="2"/>`;
}

function hatSvg(look, fg) {
  if (look.hat === 'none') return '';
  const top = fg.cy - fg.ry;
  const hc = look.hairColor;
  switch (look.hat) {
    case 'beanie':
      return `<path d="M${64 - fg.rx + 4},${top + 18} q${fg.rx},-36 ${fg.rx * 2 - 8},0 z" fill="#c0392b"/><rect x="${64 - fg.rx + 2}" y="${top + 14}" width="${fg.rx * 2 - 4}" height="8" fill="#922b21"/>`;
    case 'cap':
      return `<path d="M${64 - fg.rx + 8},${top + 20} q${fg.rx},-28 ${fg.rx * 2 - 16},0 z" fill="#2980b9"/><ellipse cx="${64 + 18}" cy="${top + 22}" rx="22" ry="6" fill="#1a5276"/>`;
    case 'visor':
      return `<ellipse cx="64" cy="${top + 22}" rx="28" ry="5" fill="#27ae60"/>`;
    case 'bowler':
      return `<ellipse cx="64" cy="${top + 18}" rx="30" ry="6" fill="#2c3e50"/><ellipse cx="64" cy="${top + 8}" rx="18" ry="14" fill="#2c3e50"/>`;
    case 'bandana':
      return `<path d="M${64 - fg.rx},${top + 22} h${fg.rx * 2} l-10,14 h-20 z" fill="#8e44ad"/>`;
    case 'cone':
      return `<path d="M${64 - 16},${top + 18} L64,${top - 22} L${64 + 16},${top + 18} z" fill="#e67e22" stroke="#d35400"/><ellipse cx="64" cy="${top + 18}" rx="18" ry="5" fill="#f39c12"/>`;
    case 'propeller':
      return `<ellipse cx="64" cy="${top + 6}" rx="22" ry="6" fill="#3498db"/><rect x="62" y="${top - 16}" width="4" height="22" fill="#7f8c8d"/><ellipse cx="64" cy="${top - 16}" rx="18" ry="4" fill="#ecf0f1" transform="rotate(-15 64 ${top - 16})"/>`;
    case 'bucket':
      return `<path d="M${64 - 20},${top + 8} h40 l-6,22 h-28 z" fill="#7f8c8d" stroke="#34495e"/><ellipse cx="64" cy="${top + 8}" rx="20" ry="5" fill="#95a5a6"/>`;
    case 'earmuffs':
      return `<path d="M${64 - fg.rx - 2},${fg.cy - 10} q0,-${fg.ry + 6} ${fg.rx * 2 + 4},0" fill="none" stroke="#c0392b" stroke-width="4"/><circle cx="${64 - fg.rx - 2}" cy="${fg.cy - 6}" r="8" fill="#e74c3c"/><circle cx="${64 + fg.rx + 2}" cy="${fg.cy - 6}" r="8" fill="#e74c3c"/>`;
    default:
      return `<circle cx="64" cy="${top}" r="4" fill="${hc}"/>`;
  }
}

function shirtSvg(look, fg) {
  const top = fg.cy + fg.ry - 4;
  const shadow = shadeHex(look.shirt, -0.14);
  const lite = shadeHex(look.shirt, 0.12);
  const body = `<path d="M20,128 L28,${top + 10} Q64,${top - 4} 100,${top + 10} L108,128 z" fill="${look.shirt}"/>
    <path d="M28,${top + 12} Q64,${top + 4} 100,${top + 12} L100,128 L28,128 z" fill="${shadow}" opacity="0.28"/>
    <path d="M40,${top + 16} Q64,${top + 8} 88,${top + 16}" fill="none" stroke="${lite}" stroke-width="2" opacity="0.45"/>`;
  if (look.shirtCut === 'vneck') {
    return `${body}<path d="M54,${top + 6} L64,${top + 22} L74,${top + 6}" fill="${look.skin}"/>`;
  }
  if (look.shirtCut === 'hoodie') {
    return `${body}<path d="M40,${top + 4} q24,-20 48,0" fill="none" stroke="#00000033" stroke-width="4"/>`;
  }
  if (look.shirtCut === 'tank') {
    return `<path d="M34,128 L40,${top + 14} L54,${top + 8} L74,${top + 8} L88,${top + 14} L94,128 z" fill="${look.shirt}"/>`;
  }
  if (look.shirtCut === 'hawaiian') {
    return `${body}<circle cx="44" cy="${top + 28}" r="4" fill="#f1c40f"/><circle cx="72" cy="${top + 34}" r="4" fill="#f1c40f"/><circle cx="58" cy="${top + 44}" r="3" fill="#2ecc71"/>`;
  }
  return body;
}

function frecklesSvg(look, fg) {
  if (!look.freckles) return '';
  const y = fg.cy + 2;
  let s = '';
  // fixed offsets — no RNG
  const pts = [[-18, 0], [-12, 4], [-6, -2], [8, 2], [14, -3], [20, 3], [-14, 8], [10, 8]];
  for (const [dx, dy] of pts) {
    s += `<circle cx="${64 + dx}" cy="${y + dy}" r="1.2" fill="#00000040"/>`;
  }
  return s;
}

function dustSvg(state, fg) {
  if (!state.subtleDust) return '';
  // Fictional visual clue only — tiny off-white flecks under one nostril.
  const y = fg.cy + 10;
  return `<g aria-label="fictional-visual-clue">
    <circle cx="70" cy="${y}" r="1.1" fill="#f7f7f2" opacity="0.95"/>
    <circle cx="72.5" cy="${y + 1.2}" r="0.9" fill="#f2f2ea" opacity="0.9"/>
    <circle cx="69.2" cy="${y + 2}" r="0.7" fill="#ffffff" opacity="0.85"/>
  </g>`;
}

function moleSvg(look) {
  if (!look.mole) return '';
  return `<circle cx="${64 + (look.mole.x - 0.5) * 40}" cy="${50 + look.mole.y * 40}" r="2" fill="#00000055"/>`;
}

function alertSpark(state, fg) {
  if (state.alert < 0.55) return '';
  return `<g opacity="${0.4 + state.alert * 0.5}">
    <circle cx="96" cy="${fg.cy - 28}" r="3" fill="#f1c40f"/>
    <circle cx="102" cy="${fg.cy - 22}" r="2" fill="#f1c40f"/>
  </g>`;
}

/**
 * Render a deterministic SVG portrait string.
 * @param {string|object} idOrChar
 * @param {{ size?: number, state?: object, showIdBadge?: boolean, className?: string }} [opts]
 */
export function renderPortraitSvg(idOrChar, opts = {}) {
  const c = typeof idOrChar === 'string' ? getCharacter(idOrChar) : idOrChar;
  if (!c || !c.look) throw new Error('renderPortraitSvg: bad character');
  if (c.kind === 'ai' || isAiDriver(c.id)) return renderAiPortraitSvg({ size: Math.max(16, Math.min(512, Number(opts.size) || 128)), name: c.name?.display, className: opts.className });
  const size = Math.max(16, Math.min(512, Number(opts.size) || 128));
  const state = mergeVisualState(c.defaultVisualState, opts.state || {});
  const look = c.look;
  const fg = faceGeom(look.face);
  const badge = opts.showIdBadge
    ? `<text x="4" y="12" font-size="8" font-family="monospace" fill="#333">${escapeXml(c.id)}</text>`
    : '';
  const cls = opts.className ? ` class="${escapeXml(opts.className)}"` : '';
  const finish = look.finish || 'regular';
  const bg = finish === 'uncanny' ? '#efe8f4' : finish === 'perfect' ? '#f7f1ea' : finish === 'derpy' ? '#efe6d4' : '#f4efe6';
  const gid = `fs-${escapeXml(String(c.id || 'x').replace(/[^A-Za-z0-9_-]/g, ''))}-${(look.skin || '').replace('#', '')}`;
  const lite = shadeHex(look.skin, finish === 'uncanny' ? 0.2 : finish === 'derpy' ? 0.07 : 0.14);
  const dark = shadeHex(look.skin, finish === 'derpy' ? -0.08 : -0.14);
  const blushAmt = finish === 'uncanny' ? '#ffb6c199' : finish === 'perfect' ? '#ff9a9a66' : '#ff9a9a55';
  const lipShine = (finish === 'perfect' || finish === 'uncanny')
    ? `<path d="M${64 - 7},${fg.cy + 20} q7,-3 14,0" fill="none" stroke="#fff8" stroke-width="1.2"/>`
    : '';

  // Layer order: shirt, ears, shaded head, hair, face features, glasses, hat, dust, badge
  const svg =
`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 128 128" role="img" aria-label="${escapeXml(c.name.display)}" data-finish="${escapeXml(finish)}"${cls}>
  <defs>
    <radialGradient id="${gid}" cx="42%" cy="38%" r="70%">
      <stop offset="0" stop-color="${lite}"/>
      <stop offset="0.62" stop-color="${look.skin}"/>
      <stop offset="1" stop-color="${dark}"/>
    </radialGradient>
  </defs>
  <rect width="128" height="128" rx="16" fill="${bg}"/>
  <ellipse cx="64" cy="118" rx="44" ry="8" fill="#00000014"/>
  ${shirtSvg(look, fg)}
  ${earSvg(look, fg, 'L')}${earSvg(look, fg, 'R')}
  <ellipse cx="64" cy="${fg.cy}" rx="${fg.rx}" ry="${fg.ry}" fill="url(#${gid})" stroke="#00000022" stroke-width="1"/>
  <ellipse cx="${64 - fg.rx * 0.35}" cy="${fg.cy - 6}" rx="${fg.rx * 0.28}" ry="${fg.ry * 0.18}" fill="#ffffff22"/>
  ${look.cheekBlush ? `<ellipse cx="42" cy="${fg.cy + 10}" rx="8" ry="5" fill="${blushAmt}"/><ellipse cx="86" cy="${fg.cy + 10}" rx="8" ry="5" fill="${blushAmt}"/>` : ''}
  ${hairPaths(look, fg)}
  ${hairShine(look, fg)}
  ${chinSvg(look, fg)}
  ${browsSvg(look, fg)}
  ${eyesSvg(look, state, fg)}
  ${noseSvg(look, fg)}
  ${frecklesSvg(look, fg)}
  ${moleSvg(look)}
  ${mouthSvg(look, state, fg)}
  ${lipShine}
  ${facialHairSvg(look, fg)}
  ${glassesSvg(look, fg)}
  ${hatSvg(look, fg)}
  ${dustSvg(state, fg)}
  ${alertSpark(state, fg)}
  ${badge}
</svg>`;
  return svg;
}

/** Stable FNV-1a style fingerprint of portrait SVG (for uniqueness tests). */
export function portraitFingerprint(idOrChar, opts = {}) {
  const svg = renderPortraitSvg(idOrChar, { ...opts, size: 128, showIdBadge: false });
  let h = 2166136261;
  for (let i = 0; i < svg.length; i++) {
    h ^= svg.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function assertPoolIntegrity() {
  if (CHARACTERS.length !== POOL_SIZE) throw new Error('pool size');
  const ids = new Set();
  const names = new Set();
  const fps = new Set();
  for (const c of CHARACTERS) {
    if (!/^HBH-\d{4}$/.test(c.id)) throw new Error(`bad id ${c.id}`);
    if (ids.has(c.id)) throw new Error(`dup id ${c.id}`);
    ids.add(c.id);
    if (names.has(c.name.display)) throw new Error(`dup name ${c.name.display}`);
    names.add(c.name.display);
    const fp = portraitFingerprint(c);
    if (fps.has(fp)) throw new Error(`dup portrait ${c.id}`);
    fps.add(fp);
    for (const k of ['riskTolerance', 'reliability', 'customerComplaintProne']) {
      const v = c.gameplay[k];
      if (!(v >= 0 && v <= 1)) throw new Error(`range ${c.id} ${k}`);
    }
    if (!c.personality?.quirk || !c.personality?.clue || !c.personality?.habit || !c.personality?.dashcamQuip) {
      throw new Error(`missing personality text ${c.id}`);
    }
  }
  return { ids: ids.size, names: names.size, portraits: fps.size };
}


// ========== Dashcam prop / cameo SVG actors (NOT hireable pool members) ==========
// Fictional cartoon props for the late-game dashcam gag. Original drawings —
// not government badges, not licensed Brotato IP, not real agencies.

export const PROP_IDS = Object.freeze([
  'prop-suitcase-closed',
  'prop-suitcase-open',
  'prop-bro-potato',
  'prop-agent-a',
  'prop-agent-b',
]);

function propSvgShell(size, label, body) {
  const s = Math.max(16, Math.min(512, Number(size) || 96));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 96 96" role="img" aria-label="${escapeXml(label)}">${body}</svg>`;
}

/** Closed black briefcase (generic, no logos). */
export function renderSuitcaseClosedSvg(opts = {}) {
  const body = `
  <rect width="96" height="96" rx="10" fill="#e8eef5"/>
  <rect x="18" y="34" width="60" height="40" rx="4" fill="#1a1a1a" stroke="#0d0d0d" stroke-width="2"/>
  <rect x="40" y="26" width="16" height="10" rx="2" fill="none" stroke="#1a1a1a" stroke-width="3"/>
  <rect x="42" y="50" width="12" height="6" rx="1" fill="#c0c0c0"/>
  <line x1="18" y1="48" x2="78" y2="48" stroke="#333" stroke-width="1"/>`;
  return propSvgShell(opts.size, 'closed suitcase', body);
}

/** Open briefcase — empty cavity + latch (potato placed separately by integrator). */
export function renderSuitcaseOpenSvg(opts = {}) {
  const body = `
  <rect width="96" height="96" rx="10" fill="#e8eef5"/>
  <path d="M16,52 h64 v28 a4,4 0 0 1 -4,4 h-56 a4,4 0 0 1 -4,-4 z" fill="#1a1a1a"/>
  <path d="M20,52 l8,-28 h40 l8,28" fill="#2c2c2c" stroke="#0d0d0d" stroke-width="2"/>
  <rect x="28" y="58" width="40" height="18" rx="2" fill="#3a2f1f"/>
  <rect x="42" y="22" width="12" height="6" rx="1" fill="#c0c0c0"/>`;
  return propSvgShell(opts.size, 'open suitcase', body);
}

/**
 * Original "bro-potato" — goofy anthropomorphic potato buddy (HBH original).
 * Not affiliated with any commercial potato-roguelike; no copied sprites.
 */
export function renderBroPotatoSvg(opts = {}) {
  const state = mergeVisualState({ tired: 0, alert: 0.4, impairmentCue: 0, subtleDust: false }, opts.state || {});
  const wink = state.tired > 0.5;
  const body = `
  <rect width="96" height="96" rx="10" fill="#f3efe6"/>
  <ellipse cx="48" cy="52" rx="28" ry="34" fill="#c47a3a" stroke="#8a4b1f" stroke-width="2"/>
  <ellipse cx="36" cy="40" rx="6" ry="10" fill="#b06830" opacity="0.5"/>
  <ellipse cx="58" cy="60" rx="5" ry="8" fill="#b06830" opacity="0.45"/>
  <!-- bro brows -->
  <path d="M30,34 q8,-8 16,0" fill="none" stroke="#3b2210" stroke-width="3" stroke-linecap="round"/>
  <path d="M50,34 q8,-8 16,0" fill="none" stroke="#3b2210" stroke-width="3" stroke-linecap="round"/>
  <!-- eyes -->
  ${wink
    ? `<path d="M30,44 h14" stroke="#1a1a1a" stroke-width="3" stroke-linecap="round"/><circle cx="58" cy="44" r="5" fill="#fff"/><circle cx="58" cy="44" r="2.5" fill="#111"/>`
    : `<circle cx="36" cy="44" r="5" fill="#fff"/><circle cx="36" cy="44" r="2.5" fill="#111"/><circle cx="58" cy="44" r="5" fill="#fff"/><circle cx="58" cy="44" r="2.5" fill="#111"/>`}
  <!-- chill grin -->
  <path d="M34,62 q14,12 28,0" fill="none" stroke="#5a3030" stroke-width="3" stroke-linecap="round"/>
  <!-- tiny arms-up 'bro' energy -->
  <path d="M20,50 q-10,-16 -4,-28" fill="none" stroke="#c47a3a" stroke-width="5" stroke-linecap="round"/>
  <path d="M76,50 q10,-16 4,-28" fill="none" stroke="#c47a3a" stroke-width="5" stroke-linecap="round"/>
  <!-- sprout tuft -->
  <path d="M48,18 q-4,-12 0,-14 q6,6 4,14" fill="#3d7a2f"/>`;
  return propSvgShell(opts.size, 'bro-potato', body);
}

/**
 * Generic black-suit earpiece agent (fictional cameo). No badges, seals, or agency marks.
 * variant: 'a' | 'b' for two silhouettes.
 */
export function renderAgentSvg(opts = {}) {
  const variant = opts.variant === 'b' ? 'b' : 'a';
  const skin = variant === 'b' ? '#8d5524' : '#e2b98a';
  const tie = variant === 'b' ? '#8e44ad' : '#c0392b';
  const body = `
  <rect width="96" height="96" rx="10" fill="#dfe6e9"/>
  <!-- shoulders / suit -->
  <path d="M12,96 L20,58 Q48,48 76,58 L84,96 z" fill="#111"/>
  <path d="M40,62 L48,96 L56,62 z" fill="#f5f6fa"/>
  <path d="M46,64 L48,90 L50,64 z" fill="${tie}"/>
  <!-- neck + head -->
  <rect x="42" y="40" width="12" height="14" fill="${skin}"/>
  <ellipse cx="48" cy="30" rx="16" ry="18" fill="${skin}"/>
  <!-- earpiece -->
  <path d="M64,28 q10,4 8,14" fill="none" stroke="#bdc3c7" stroke-width="2"/>
  <circle cx="64" cy="28" r="2.5" fill="#95a5a6"/>
  <!-- shades -->
  <rect x="36" y="26" width="24" height="8" rx="2" fill="#111"/>
  <line x1="48" y1="26" x2="48" y2="34" stroke="#333" stroke-width="1"/>
  <!-- flat mouth -->
  <path d="M42,42 h12" stroke="#5a3030" stroke-width="2" stroke-linecap="round"/>
  <!-- tidy side hair -->
  <path d="M32,24 q8,-16 32,-8 q-20,0 -24,14 z" fill="#1a1a1a"/>`;
  return propSvgShell(opts.size, `agent-${variant}`, body);
}

/** Unified prop renderer. */
export function renderPropSvg(propId, opts = {}) {
  switch (String(propId)) {
    case 'prop-suitcase-closed': return renderSuitcaseClosedSvg(opts);
    case 'prop-suitcase-open': return renderSuitcaseOpenSvg(opts);
    case 'prop-bro-potato': return renderBroPotatoSvg(opts);
    case 'prop-agent-a': return renderAgentSvg({ ...opts, variant: 'a' });
    case 'prop-agent-b': return renderAgentSvg({ ...opts, variant: 'b' });
    default: throw new Error(`Unknown prop id: ${propId}`);
  }
}

export const DASHCAM_PROPS = Object.freeze({
  note: 'Cameo/prop SVGs for dashcam gag only — not members of CHARACTERS hire pool.',
  suitcaseClosed: 'prop-suitcase-closed',
  suitcaseOpen: 'prop-suitcase-open',
  broPotato: 'prop-bro-potato',
  agentA: 'prop-agent-a',
  agentB: 'prop-agent-b',
});

export default {
  MASTER_SEED,
  POOL_SIZE,
  CHARACTERS,
  getCharacter,
  getCharacterByIndex,
  renderPortraitSvg,
  portraitFingerprint,
  escapeXml,
  mergeVisualState,
  assertPoolIntegrity,
  PROP_IDS,
  DASHCAM_PROPS,
  renderPropSvg,
  renderSuitcaseClosedSvg,
  renderSuitcaseOpenSvg,
  renderBroPotatoSvg,
  renderAgentSvg,
};
