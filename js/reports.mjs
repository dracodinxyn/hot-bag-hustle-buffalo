/** Randomized driver call-ins and flavor reports. DOM-free. */
import { DEREHW_GAG, hashSeed, pickSeeded } from './comedy.mjs';
import { isAiDriver, aiCallIn } from './ai-driver.mjs';

export const REPORT_MIN_GAP_MS = 45000;
export const REPORT_MAX_GAP_MS = 120000;
export const OCEAN_LOST_TEXT = 'am lost';
export const OCEAN_LOST_KIND = 'ocean-lost';
/** About one in 32 otherwise-ordinary call-in rolls; kept out of DRIVER_CALLINS on purpose. */
export const OCEAN_LOST_RATE = 32;
export const DRIVER_CALLINS = Object.freeze([
  "Boss, I just drove into the subway.",
  "Boss, a goose took the wheel and then billed me for overtime.",
  "Boss, I delivered the soup to a statue. The statue did not blink, which I respected.",
  "Boss, the GPS told me to turn left into a fountain, so I did. Professionally.",
  "Boss, I think I am in Canada. The donuts look confident.",
  "Boss, a passenger paid me in expired coupons and a live goldfish.",
  "Boss, I parked in a parade by accident and won third place.",
  "Boss, the fries escaped. I am negotiating through the vents.",
  "Boss, I just followed a snowplow into its personal life.",
  "Boss, my coffee filed a restraining order against the cup holder.",
  "Boss, I took a shortcut through a car wash and got a spiritual rinse.",
  "Boss, a pothole ate the bumper and left a thank-you note.",
  "Boss, I delivered a pizza to a construction cone. It tipped in gravel.",
  "Boss, the rider asked to be dropped off at 1994.",
  "Boss, I honked and a trombone answered.",
  "Boss, I am stuck behind a wedding for two toasters.",
  "Boss, I just merged with a marching band. I am the tuba now.",
  "Boss, the bag flew into a tree and the tree wants a receipt.",
  "Boss, I followed a detour that was just a guy pointing at clouds.",
  "Boss, my headlights are arguing about philosophy. Not in a funny way. In a headlight way.",
  "Boss, I drove through a car-wash foam castle and they charged admission.",
  "Boss, a squirrel has unionized the glovebox.",
  "Boss, I accidentally joined a funeral procession and now I know three hymns.",
  "Boss, the customer was a mime. I think they said I was late, silently.",
  "Boss, I took the scenic route and the scenery filed a complaint.",
  "Boss, I just delivered nachos to a tugboat. The tugboat was inland.",
  "Boss, the brake lights are doing improv and it is not helping.",
  "Boss, I entered a roundabout and I have seen the face of eternity.",
  "Boss, a kid waved and I waved and then a bus waved and now I am in a wave.",
  "Boss, I hit a speed bump that I believe was a sleeping inflatable mascot.",
  "Boss, the rider is teaching my tires a TED Talk about circles.",
  "Boss, I think the subway is following me now.",
  "Boss, I parked next to a fire hydrant that identified as a valet.",
  "Boss, my turn signal has become a lifestyle.",
  "Boss, I just drove past the same pig three times. There is only one pig.",
  "Boss, a drone dropped a coupon on the hood and called it mentorship.",
  "Boss, I got lost in a parking garage that is emotionally taller than it looks.",
  "Boss, the passenger asked me to wait while they finished a novel. Out loud.",
  "Boss, I delivered wings to a roof because the stairs were being shy.",
  "Boss, I swear this alley was not here this morning.",
  "Boss, a snowman flagged me down and then melted mid-order.",
  "Boss, I just reverse-parked into a philosophy lecture.",
  "Boss, the soup sloshed in iambic pentameter.",
  "Boss, I followed a taxi that was following me. We are a club now.",
  "Boss, I tried to go around a parade float shaped like a chicken wing.",
  "Boss, my bumper sticker peeled off and became a wanted poster.",
  "Boss, I dropped a rider at the wrong museum and they liked it better.",
  "Boss, a traffic cop complimented my posture and ticketed my aura.",
  "Boss, I drove into a fog that was just a very committed steam vent.",
  "Boss, the fries requested a union break at a red light.",
  "Boss, I think I delivered a salad to my own car. It was already here.",
  "Boss, a clown on a unicycle overtook me and left a review.",
  "Boss, I took a call and the call was the horn. The horn had notes.",
  "Boss, I just entered a drive-thru that was a riddle.",
  "Boss, the passenger brought a ladder. I did not ask.",
  "Boss, I got detached from the map but not from the road, I hope.",
  "Boss, a leaf blew in and started managing the itinerary.",
  "Boss, I hit a puddle that had a zip code.",
  "Boss, I am in a loading dock explaining myself to a forklift.",
  "Boss, the rider wanted the windows down so their plant could network.",
  "Boss, I accidentally carpooled with a mannequin. Great listener.",
  "Boss, my spare tire rolled off to start a new life.",
  "Boss, I delivered coffee to a night guard who was a cardboard cutout. Still tipped.",
  "Boss, the highway cone family adopted me for two exits.",
  "Boss, I just did a U-turn so polite it got applause.",
  "Boss, a raccoon stole the bag and left a résumé.",
  "Boss, I found myself in a car wash again. It is becoming a hobby.",
  "Boss, the GPS wanted a snack. I did not have a snack for a rectangle.",
  "Boss, I drove under a banner that said WINNER and nobody stopped me.",
  "Boss, the passenger is knitting a scarf for the rearview mirror.",
  "Boss, I bumped a shopping cart and it challenged me to a rematch.",
  "Boss, I think the subway still has my bumper.",
  "Boss, I delivered pancakes at a backyard eclipse viewing. They wanted butter first.",
  "Boss, a marching tuba used me as a rest stop.",
  "Boss, I got stuck at a light that only changes for folklore.",
  "Boss, the rider asked if we could chase a rainbow legally.",
  "Boss, I just drove through a flock of complimentary balloons.",
  "Boss, my windshield wipers invented a new dance and refused to clock out.",
  "Boss, I parked at a hydrant that handed me a business card.",
  "Boss, the bag is whispering spoilers about the route.",
  "Boss, I followed D’erehw and then there were zero of us.",
  "Boss, I may have delivered hot wings to a hockey practice that was a bus stop.",
  "Boss, a pothole and I are filling out paperwork together.",
  "Boss, I just entered a garage sale at 30 miles an hour, emotionally.",
  "Boss, the passenger rated the moon and asked me to drop them there.",
  "Boss, I got offered a timeshare at a red light.",
  "Boss, I think I owe the snowplow an apology and a sandwich.",
  "Boss, I drove into a parking space that was already a meeting.",
  "Boss, the fries have unionized with the gravy. Talks are ongoing.",
  "Boss, I honked in Morse code and a lighthouse answered, inland.",
  "Boss, I just delivered a burrito to a man in a mascot costume. The mascot was the address.",
  "Boss, a rogue shopping bag is acting as my sail.",
  "Boss, I took a nap at a stop sign in my soul only. The car kept going legally.",
  "Boss, I found a trombone in the back seat and now we have a band.",
  "Boss, the rider wanted to fight a pothole in small claims court.",
  "Boss, I am being tailgated by a very motivated scooter and a balloon.",
  "Boss, I detoured around a pillow fight that spilled into the street.",
  "Boss, I just paid a toll to a person in a sandwich costume.",
  "Boss, the engine made a noise like a disappointed uncle.",
  "Boss, I delivered soup so hard it earned a diploma.",
  "Boss, I think I am circling a roundabout that was built as a dare.",
  "Boss, a billboard told me to smile and I drove into a bush out of spite.",
  "Boss, the passenger’s emotional-support cactus is judging my lane discipline.",
  "Boss, I just tried to pick up a fare that was a cardboard cop.",
  "Boss, I got lost so efficiently I arrived early to the wrong place.",
  "Boss, the cup holder launched a coup. I have negotiated a truce.",
  "Boss, I followed a pizza warmer like it was a lighthouse.",
  "Boss, a sudden parade of lawn chairs blocked Elm, or whatever this is.",
  "Boss, I dropped food at a laundromat and they starched the receipt.",
  "Boss, I just got cut off by a wedding limo full of balloons and regret.",
  "Boss, my side mirror saw something and is no longer speaking to me.",
  "Boss, I drove into a fog machine at a school play. I got a standing ovation.",
  "Boss, the rider keeps calling me captain and asking for a plank.",
  "Boss, I think the subway turnstile and I need to see other people.",
  "Boss, I delivered a cake that started singing at a police horse.",
  "Boss, a gust of wind stole my hat and I almost filed a police report.",
  "Boss, I just synchronized with a street sweeper. We are best friends.",
  "Boss, the passenger asked me to wait while they returned a library book from 2009.",
  "Boss, I bumped a cone and it organized a support group.",
  "Boss, I may have invented a new exit. City Hall is not thrilled.",
  "Boss, the bag leaked inspiration all over the floor mat.",
  "Boss, I got invited to a trunk or treat in April.",
  "Boss, a bus announced my name and I panicked professionally.",
  "Boss, I just took a shortcut through a car dealership’s feelings.",
  "Boss, the rider is live-narrating my driving like a nature documentary.",
  "Boss, I found a rubber duck in the air vent running for office.",
  "Boss, I delivered hot cocoa to a snowbank that had a doorbell.",
  "Boss, I think I owe Buffalo an apology and a new traffic cone.",
  "Boss, my GPS just sighed. Out loud.",
  "Boss, I drove past HQ so many times it started waving.",
  "Boss, a customer wanted the order left in a treehouse. The treehouse was a metaphor. I climbed anyway.",
  "Boss, I just got high-fived by a crossing guard and it changed me.",
  "Boss, the fries are cold but emotionally supportive.",
  "Boss, I entered a garage thinking it was a tunnel to destiny.",
  "Boss, a lost tourist asked me for Times Square. I offered a wing place.",
  "Boss, I honked at a statue and it still has not moved, so I think I won.",
  "Boss, the passenger brought karaoke and now the muffler is harmonizing.",
  "Boss, I just followed a fire truck that was late to a barbecue.",
  "Boss, I parked so crooked the curbs complimented my honesty.",
  "Boss, a moth flew in and began project-managing the dashboard lights.",
  "Boss, I delivered a salad to a gym and they tried to sign it up.",
  "Boss, I think I just legally adopted a shopping cart.",
  "Boss, the rider asked if we could outrun Monday.",
  "Boss, I drove into a puddle that had a plot.",
  "Boss, my visor flopped down mid-turn like a tiny judge.",
  "Boss, I got stuck behind a person jogging a couch.",
  "Boss, the bag says it wants to be an entrepreneur.",
  "Boss, I just made eye contact with a billboard of a chicken and felt seen.",
  "Boss, a detour sign was just a kid with a crayon. I respected the crayon.",
  "Boss, I dropped off a rider next to a fountain and they knighted me with a breadstick.",
  "Boss, I am pretty sure I just drove through a community theater intermission.",
  "Boss, the engine light is blinking in Morse for “snack.”",
  "Boss, I delivered tacos to a rooftop hen party. The hens were literal.",
  "Boss, I got lost, found myself, and then lost the bag.",
  "Boss, a police horse nodded at me like we share a secret.",
  "Boss, I just used a drive-thru for moral support.",
  "Boss, the passenger’s goldfish is navigating better than I am.",
  "Boss, I bumped the curb and the curb bumped me back.",
  "Boss, I think the subway announced my stop and I do not even have a stop."
]);

export const NEWS_BLIPS = Object.freeze([
  'Local news: a hatchback has been elected unofficial mayor of a pothole.',
  'Traffic desk: a parade of one lawn chair is expecting a police escort.',
  'Weather bump: lake-effect sarcasm continues through the evening.',
  'Community board: a goose is still taking depositions on Elmwood.',
  'City brief: someone left a trombone in a crosswalk and it is doing fine.',
]);

function gapAfter(seed) {
  return REPORT_MIN_GAP_MS + (hashSeed('gap', seed) % (REPORT_MAX_GAP_MS - REPORT_MIN_GAP_MS + 1));
}

export function ensureReports(S, now = 0) {
  if (!S.reports || S.reports.v !== 1) {
    S.reports = { v: 1, seq: 0, items: [], nextAt: (Number.isFinite(now) ? now : 0) + REPORT_MIN_GAP_MS, unread: 0 };
  }
  S.reports.items ||= [];
  if (!Number.isFinite(S.reports.nextAt)) S.reports.nextAt = (Number.isFinite(now) ? now : 0) + REPORT_MIN_GAP_MS;
  return S.reports;
}

export function isOceanLostRoll(now, seq) {
  return (hashSeed('ocean-lost-event', now, seq) % OCEAN_LOST_RATE) === 0;
}

function lineForDriver(driver, seed) {
  const name = driver?.name || 'A driver';
  // Special-case the exact running gag for D’erehw some of the time; never invent a new wording.
  if (name === 'D’erehw' && (seed % 5 === 0)) {
    return `Boss, ${DEREHW_GAG}`;
  }
  if (isAiDriver(driver?.personId)) return aiCallIn(seed);
  return pickSeeded(DRIVER_CALLINS, seed);
}

export function formatDriverReport(driver, text) {
  const name = driver?.name || 'A driver';
  const line = String(text || '');
  return { name, text: line, spoken: `${name}: ${line}` };
}

/** Roll a call-in if the wall-clock gap has elapsed. Stable for a given now/seq. */
export function maybeDriverReport(S, now) {
  if (!Number.isFinite(now) || now < 0) return null;
  const R = ensureReports(S, now);
  if (now < R.nextAt) return null;
  const drivers = (S.drivers || []).filter((d) => d && (d.name || d.personId));
  if (!drivers.length) {
    R.nextAt = now + REPORT_MIN_GAP_MS;
    return null;
  }
  R.seq = (R.seq || 0) + 1;
  const ocean = isOceanLostRoll(now, R.seq);
  const drv = pickSeeded(drivers, hashSeed(ocean ? 'ocean-drv' : 'rpt-drv', now, R.seq, drivers.length));
  let text, kind;
  if (ocean) {
    // Distinct rare event: one hired driver is lost at sea and understates it completely.
    for (const d of drivers) d.lostAtSea = false;
    drv.lostAtSea = true;
    drv.lostAtSeaAt = now;
    text = OCEAN_LOST_TEXT;
    kind = OCEAN_LOST_KIND;
  } else {
    text = lineForDriver(drv, hashSeed('rpt-line', now, R.seq, drv.id, drv.personId));
    kind = 'call-in';
  }
  const rec = {
    id: 'rpt-' + R.seq,
    at: now,
    kind,
    driverId: drv.id ?? null,
    personId: drv.personId ?? null,
    name: drv.name || 'A driver',
    text,
    unread: true,
  };
  R.items.unshift(rec);
  R.items = R.items.slice(0, 50);
  R.unread = (R.unread || 0) + 1;
  R.nextAt = now + gapAfter(R.seq + now);
  return rec;
}

export function maybeNewsBlip(S, now) {
  const R = ensureReports(S, now);
  if (!Number.isFinite(now) || (R.seq || 0) === 0 || R.seq % 7 !== 0) return null;
  if (R.items[0]?.kind === 'news') return null;
  const text = pickSeeded(NEWS_BLIPS, hashSeed('news', now, R.seq));
  const rec = { id: 'news-' + R.seq, at: now, kind: 'news', name: 'City desk', text, unread: true };
  R.items.unshift(rec);
  R.items = R.items.slice(0, 50);
  R.unread = (R.unread || 0) + 1;
  return rec;
}

export function markReportsRead(S) {
  const R = ensureReports(S);
  for (const item of R.items) item.unread = false;
  R.unread = 0;
}

export function unreadReportCount(S) {
  return S?.reports?.unread || 0;
}

export const REPORT_POOL_SIZE = DRIVER_CALLINS.length;
