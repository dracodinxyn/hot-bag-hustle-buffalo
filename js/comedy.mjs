/** Cheap procedural comedy pools. Deterministic picks; no render-time Math.random. */
export const DEREHW_GAG = 'WHERE’D D’EREHW GO?!';

export function hashSeed(...parts) {
  let h = 2166136261;
  const s = parts.map((x) => String(x ?? '')).join('|');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function pickSeeded(pool, seed) {
  if (!pool?.length) return '';
  const n = typeof seed === 'number' && Number.isFinite(seed) ? seed >>> 0 : hashSeed(seed);
  return pool[n % pool.length];
}

export const COMPLAINTS = Object.freeze({
  late: Object.freeze([
    'My fries applied for retirement before arriving.',
    'I aged a full fiscal quarter in this driveway.',
    'The food arrived with a commemorative wrinkle.',
    'I had time to write a memoir titled Waiting For Soup.',
    'My ice cream unionized and demanded a sunset clause.',
    'The bag showed up fashionably late and also lukewarm.',
    'I watched a plant grow while this order thought about me.',
    'My hunger filed a missing-person report.',
    'The eta was a bedtime story and I am now a ghost.',
    'I could have walked to Cleveland and back with better gravy.',
    'This delivery was so late it owed me interest.',
    'The noodles used the extra time to learn the trombone.',
    'I started a book club in the time it took to arrive.',
    'My pizza needed a senior discount.',
    'The driver sent a postcard from last Thursday.',
  ]),
  reckless: Object.freeze([
    'My soup just discovered centrifugal force.',
    'The fries became airborne and saw God.',
    'I am writing this from the ceiling, where my tacos live now.',
    'We took a corner so hard my hat filed for asylum.',
    'The seatbelt asked if I had a will.',
    'My smoothie is now a mural.',
    'I briefly became a hood ornament of my own lunch.',
    'The car did a ballet. My soda did not consent.',
    'We invented a new sauce: terrified.',
    'I think we lapped a pigeon. The pigeon looks smug.',
    'My teeth are still at the last stoplight.',
    'The airbags considered coming out just to watch.',
    'I have seen the underside of a bagel in flight.',
    'Please return my stomach to its original factory settings.',
    'The cup holder has PTSD and a tiny lawyer.',
  ]),
  disrespect: Object.freeze([
    'The small talk filed a noise complaint.',
    'I asked for conversation and received a Ted Talk about mayonnaise.',
    'Your driver rated my personality a lukewarm soup.',
    'I was told my vibe was “not OSHA approved.”',
    'The compliment I received was about how quietly I suffer.',
    'Somebody asked if my personality was a limited-time offer.',
    'I came for a ride and got a roast I did not order.',
    'The driver treated my feelings like an unpaid toll.',
    'I would like to speak to the manager of this bit.',
    'Your entertainer made my goose cry, and the goose is union.',
    'I was compared to a parking ticket and the ticket looked offended.',
    'The banter came with no helmet and no refund.',
    'I have been spiritually side-eyed.',
    'Please tell your comedian the audience is a person.',
    'My dignity requested a transfer to a quieter vehicle.',
  ]),
  generic: Object.freeze([
    'The bag arrived, but my patience did not.',
    'I am leaving a review written entirely in sighs.',
    'This ride had the energy of a wet receipt.',
    'I expected transportation and received a plot twist.',
    'Would not recommend to my enemies, and I like my enemies.',
    'The service was a jumble sale of feelings.',
    'I am deducting one star for the smell of destiny.',
    'Please refund the part of my afternoon that moved away.',
  ]),
});

export const COMPLIMENTS = Object.freeze([
  'The soup arrived still believing in itself.',
  'Your driver treated the speed limit like a beloved uncle.',
  'I got there and also kept my bones. Five stars.',
  'The fries were hot and nobody recited a monologue at them.',
  'A textbook delivery, if the textbook was funny and on time.',
  'The car smelled like competence and a pine tree who tries.',
  'I tipped in gratitude and also in leftover confetti.',
  'This ride restored my faith in left turns.',
  'The driver said almost nothing and it was jazz.',
  'Bag intact, dignity intact, Buffalo still outside the window.',
  'I would let this person deliver my birthday to me again.',
  'The GPS and the human agreed for an entire block. Historic.',
  'Smooth enough that my coffee wrote a thank-you note.',
  'On time, upright, and only mildly haunted. Perfect.',
  'A rare ride where the punchline was the driveway.',
]);

export const DASHCAM_ANTICS = Object.freeze([
  'The rider is trying to high-five the rearview mirror.',
  'Someone is narrating the cup holder like a nature special.',
  'The passenger just introduced me to a fern named Dennis.',
  'A sandwich is being interviewed about its career goals.',
  'The rider is coaching the seatbelt through a breakup.',
  'Someone whispered “good car” and the dashboard blushed.',
  'The passenger is taking attendance of every pothole.',
  'A rubber duck has been appointed acting navigator.',
  'The rider is bargaining with a parking ticket in the glovebox.',
  'Someone is slowly clapping for a successful merge.',
  'The passenger just tried to tip the traffic light.',
  'A bag of chips is being held like a legally binding document.',
  'The rider is teaching the window how to do jazz hands.',
  'Someone asked the horn if it has union representation.',
  'The passenger is using a map of 1994 with great confidence.',
  'A leftover taco has been buckled in “just in case.”',
  'The rider is rating the clouds. The clouds are unbothered.',
  'Someone is trying to put the GPS on speaker with a plant.',
  'The passenger insists the cup holder is their emotional support circle.',
  'A glovebox flashlight is giving a TED Talk about darkness.',
  'The rider just waved at a statue and waited for a wave back.',
  'Someone is translating honks into interpretive dance.',
  'The passenger asked if we can drive through the souvenir of yesterday.',
  'A hat is holding a meeting that nobody else was invited to.',
  'The rider is gently roasting the speed bump for being short.',
  'Someone filed a formal complaint against a pothole, in crayon.',
  'The passenger is whispering stock tips to a french fry.',
  'A loose french fry just ran for office. Early polls are greasy.',
  'The rider is applauding a successful blinker like opera.',
  'Someone is trying to high-score the windshield wipers.',
]);

export const GPS_QUIPS = Object.freeze([
  'In 400 feet, take the lane that looks least fictional.',
  'Continue straight. The other options are having a moment.',
  'Recalculating, but politely.',
  'Keep left. The right is morally confusing today.',
  'Your destination remains, unfortunately, a place.',
  'Please do not befriend the construction cones. They are at work.',
  'Merge when the road appears to forgive you.',
  'In 200 feet, a left so ordinary it is almost suspicious.',
  'Hold this heading. The map is doing its little best.',
  'Traffic is slow. So is fate. Proceed anyway.',
  'Make a legal U-turn if the street starts telling jokes.',
  'Stay in this lane. The neighboring one has a subplot.',
  'Arrive by continuing to not evaporate.',
  'The next exit is real. Probably.',
  'Reduce speed to something a casserole would respect.',
  'Turn right after the building that looks tired.',
  'Please take the next available ordinary decision.',
  'You are still on Earth, which is convenient for deliveries.',
  'Rerouting around a plot twist.',
  'In half a mile, pretend you meant to come this way.',
  'The satellite would like you to consider a calmer hobby.',
  'Keep going until the city stops looking surprised.',
  'Caution: pothole with main-character energy.',
  'Your estimated arrival is whenever the lights cooperate.',
  'Please remain a vehicle. Thank you.',
]);

export const RADIO_CHATTER = Object.freeze([
  'Dispatch to whoever has the soup: the soup is unionizing.',
  'All units, a goose has requested the aux cord.',
  'Be advised, someone delivered a salad to a fountain. Again.',
  'Weather desk says 40% chance of meatballs, 60% chance of vibes.',
  'If you are the van humming the national anthem, please stop.',
  'Reminder: the subway is not a drive-through.',
  'Lost driver check-in is still not a personality.',
  'A customer just tipped in coupons and a riddle.',
  'The Bills game is either happening or a feeling. Drive accordingly.',
  'Someone left a trombone in a hatchback. It is now the hatchback’s.',
  'Night shift, please stop interviewing raccoons for references.',
  'HQ would like the parking cone returned. It has a family.',
  'A sedan is attempting to mentor a bus. Do not assist.',
  'All cars: if the GPS starts rapping, that is not a feature.',
  'The coffee machine has declared independence. Use thermoses.',
]);

export const WEATHER_FLAVOR = Object.freeze([
  'Buffalo is doing its regular impression of a snow globe with opinions.',
  'The sky is overcast and slightly sarcastic.',
  'A polite wind is rearranging anyone without a hat.',
  'Sunlight is out, briefly, like a celebrity at a grocery store.',
  'Lake-effect mood: damp, determined, and a little extra.',
  'It might rain. It might not. The sidewalk is already sure.',
  'Visibility is fine unless you count feelings.',
  'The air smells like fries and upcoming decisions.',
  'A cold front arrived and immediately joined a group chat.',
  'Clear enough to see the next bad idea coming.',
]);

export const PLATE_WORDS = Object.freeze([
  'SOUPGO', 'WINGIT', 'YUTURN', 'BAGHOT', 'NOGPS', 'WHYTHO', '2FRIES',
  'BFLLO', 'HONKME', 'DIPVAN', 'OHNOOO', 'SIDEQU', 'CURBZZ', 'ZOOMZ',
  'GRAVY1', 'NOTLOST', 'ENC1', 'SLOWGO', 'YESAND', 'UHOH2',
  'WINGNG', 'PITSTP', 'NAPVAN', 'GOOSE1', 'SPORK', 'LATEISH', 'OKBOSS',
]);

// fix accidental space if any
export const CONVO_REACTIONS_GOOD = Object.freeze([
  'The rider laughs. Even the seatbelt seems impressed.',
  'A small standing ovation happens in the cup holder.',
  'The passenger awards you an unofficial medal made of a receipt.',
  'Someone whispers “finally, professional nonsense.”',
  'The rider nods like you just solved traffic with kindness.',
  'A fry waves from the bag, which is probably fine.',
  'The cabin mood upgrades from beige to lightly sparkling.',
]);

export const CONVO_REACTIONS_OK = Object.freeze([
  'A peaceful silence. The car appreciates the professionalism.',
  'The rider accepts this as a reasonable use of a Tuesday.',
  'Nobody is offended. The road continues being a road.',
  'A respectful nod travels the entire length of the dash.',
  'The moment files itself under “fine, actually.”',
]);

export const CONVO_REACTIONS_BAD = Object.freeze([
  'The rider stares like you just microwaved a violin.',
  'A gasp so polite it still hurts.',
  'The passenger writes your name down, but sadly.',
  'Even the blinker refuses to make eye contact.',
  'The cabin temperature drops one awkward degree.',
  'Somebody mouths “wow” at a legally liable volume.',
]);

export const CONVO_FILLERS = Object.freeze([
  'The rider is warming up a story that should not be legal in a sedan.',
  'A pause. Somewhere, a french fry rolls into destiny.',
  'The next bit is loading at the exact speed of this street.',
  'Hold for comedy. The actual route is still the actual route.',
  'The passenger clears their throat like a tiny stage curtain.',
  'You have a moment to be a driver. The bit will resume shortly.',
  'Outside: Buffalo. Inside: a thesis about a goose.',
  'The conversation is stretching its hamstrings.',
]);

export const CONVO_WILDCARDS = Object.freeze([
  'Offer a complimentary packet of dignity.',
  'Ask if the bit comes with a warranty.',
  'Suggest we put this on the official fridge.',
  'Propose a snack-based treaty.',
  'Invite the problem to sit in a booster seat.',
  'Recommend a gentle, union-approved honk.',
  'Volunteer the glovebox as a tiny embassy.',
  'Change the subject to soup, diplomatically.',
]);

const BANNED_GPS = /location is a (philosophical )?question|location is a question/i;

export function assertComedySafety() {
  const blob = [...GPS_QUIPS, ...RADIO_CHATTER, ...DASHCAM_ANTICS].join('\n');
  if (BANNED_GPS.test(blob)) throw new Error('banned GPS joke present');
  if (GPS_QUIPS.includes(DEREHW_GAG)) throw new Error('D’erehw gag must stay special-cased, not a random GPS quip');
  return true;
}

export function complaintText({ reason = 'generic', tripId, customerId, at } = {}) {
  const pool = COMPLAINTS[reason] || COMPLAINTS.generic;
  return pickSeeded(pool, hashSeed('complaint', reason, tripId, customerId, at));
}

export function complimentText({ tripId, customerId, at } = {}) {
  return pickSeeded(COMPLIMENTS, hashSeed('compliment', tripId, customerId, at));
}

export function dashcamAntic({ tripId, customerId, now, progress } = {}) {
  return pickSeeded(DASHCAM_ANTICS, hashSeed('antic', tripId, customerId, Math.floor((now || 0) / 15000), Math.floor((progress || 0) * 8)));
}

export function gpsVoiceLine({ now, billsClear, derehw, space } = {}) {
  if (derehw) return DEREHW_GAG;
  if (space) return null; // finale GPS is authored elsewhere
  const bucket = Math.floor((now || 0) / 60000);
  const prefix = billsClear ? 'Bills night, roads clear. ' : '';
  return prefix + pickSeeded(GPS_QUIPS, hashSeed('gps', bucket, billsClear ? 'bills' : 'rush'));
}

export function radioChatter({ now, carId } = {}) {
  return pickSeeded(RADIO_CHATTER, hashSeed('radio', Math.floor((now || 0) / 90000), carId));
}

export function weatherFlavor(now = 0) {
  return pickSeeded(WEATHER_FLAVOR, hashSeed('wx', Math.floor(now / 1800000)));
}

export function noveltyTag(carId) {
  const word = pickSeeded(PLATE_WORDS.filter((w) => w && !w.includes(' ')), hashSeed('plate', carId));
  const n = (hashSeed('plate#', carId) % 90) + 10;
  return `HBH-${word}${n}`;
}

export function conversationReaction({ bad = false, points = 0, tripId, questionId, choiceId } = {}) {
  const pool = bad ? CONVO_REACTIONS_BAD : points > 0 ? CONVO_REACTIONS_GOOD : CONVO_REACTIONS_OK;
  return pickSeeded(pool, hashSeed('react', tripId, questionId, choiceId));
}

export function conversationFiller({ tripId, missionId, progress, now } = {}) {
  return pickSeeded(CONVO_FILLERS, hashSeed('fill', tripId, missionId, Math.floor((progress || 0) * 10), Math.floor((now || 0) / 20000)));
}

export function conversationWildcard({ tripId, missionId, questionId } = {}) {
  return {
    id: 'wildcard',
    text: pickSeeded(CONVO_WILDCARDS, hashSeed('wild', tripId, missionId, questionId)),
    points: 0,
    bad: false,
  };
}

export const COMEDY_POOL_SIZES = Object.freeze({
  late: COMPLAINTS.late.length,
  reckless: COMPLAINTS.reckless.length,
  disrespect: COMPLAINTS.disrespect.length,
  compliments: COMPLIMENTS.length,
  antics: DASHCAM_ANTICS.length,
  gps: GPS_QUIPS.length,
  radio: RADIO_CHATTER.length,
  weather: WEATHER_FLAVOR.length,
  plates: PLATE_WORDS.length,
  fillers: CONVO_FILLERS.length,
  wildcards: CONVO_WILDCARDS.length,
});
