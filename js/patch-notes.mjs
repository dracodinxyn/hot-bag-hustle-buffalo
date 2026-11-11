/** Patch notes shown from the main menu. Lists only features that ship enabled in this build. */
import { BUILD_LABEL } from './version.mjs';

export const PATCH_NOTES = Object.freeze({
  current: Object.freeze({
    label: BUILD_LABEL,
    title: 'The “Mom Bought You A Car” Update',
    items: Object.freeze([
      '🗺️ Metro map: Buffalo plus the suburbs out to Clarence, North Tonawanda, Lackawanna and the Orchard Park / Hamburg edge — including BUF airport and little planes on approach. Same streets you already know; a much bigger backyard. HQ is still Mom’s First Ward garage. It still smells like Cheerios.',
      '🕹️ Drive it yourself: take the wheel of a delivery car. Arrows / WASD, or just hold GAS and we steer. Honk is the funny button. You cannot fail — off-road, the car finds the street like a guilty golden retriever. Manual drops pay +50% and a tip if you’re fast. Auto-drive stays the default.',
      '🎤 Driver interviews: after the first one-tap hire, new applicants get 2–3 skippable questions, a unique skill and a quirk, and a running gag about dodging the drug test (cartoony stoner humor only). “Hire anyway” is always one tap.',
      '🗣️ A hundred Buffalo inside jokes are in the game now: phone texts, pedestrian shouts, loading tips, neighborhood labels, Roadstar reactions, and interview quotes. Cheerios may stay. Table smashing is a joke — it is never a reward.',
      '🚶 Pedestrians walk the sidewalks (and dive, comedically, if a car gets close). Ambient traffic is a little thicker, and cars still never overlap.',
      '🚀 Teslo Roadstar: the rare crate car is a low red electric roadster with rocket boosters and a parody name (no Tesla marks). It is crate-only — Sal will not sell you one, and you cannot merge into it. Deb: “was that a car or a rocket?? it went OVER the 33 bus.”',
      '🦬 Buffalo flavor pass: neighborhood names on the map, loading tips, phone texts, lake-effect “it’s not even that bad,” pop not soda, the 190 / the 33 / the Kensington, fish fry Fridays, and a little more 716 in the random events. If a bigger joke table shows up later, it drops right in.',
      '💛 Flip’s Corner: a little painted sign at Bailey and Broadway. When your car rolls past, a friendly honk, a wave, and +5% hustle for a minute. Flip says keep hustling.',
      '🏠 HQ moved out of Niagara Square: Mom rented a garage in the Old First Ward, next to the grain elevators. It smells like Cheerios. You’re welcome. Cars that were parked at City Hall get towed over (for free) the next time you clock in.',
      '🎯 Deliveries go to actual customers now: drop-offs are real neighbourhood streets in the connected city, never a silent fallback to HQ (that was happening a third of the time). Stores rotate instead of looping the same wing joint, and cars that somehow leave the road get snapped back onto it before they need a tow.',
      '🗺️ Map polish: streets no longer stop mid-block — gaps are joined, edges run to the city line, and leftover dead-ends get a proper cul-de-sac bulb. The I-190 (and the 33 / 198 / 90) is 3 lanes each way with a grassy concrete median, not a mystery 2-then-4. Buffalo got color: parks, Lake Erie, the river, and neighbourhood-tinted blocks. Roads, cars and bags still read on top.',
      '🚙 Fast start: new players begin with Mom’s old Hatchback (smells like pierogi) and one tap hires a driver who is actually on shift. The first few orders are short hops, and Mom’s energy drink runs driving ×5 for your first 5 minutes. First bag lands in seconds, not minutes.',
      '📱 The Boss Phone: Mom, Deb from dispatch, Sal and Nonna text you what to do next, one button each. It only buzzes for urgent stuff (impounds, rush-hour bonuses, finished sidequests, a full stash, mergeable cars). Skip anything. Escape closes it.',
      '🔀 Car merging: two identical cars (same model + stage) → Sal welds them into the next model with a merge ★ (+25% trip pay per star). Tap one car then its twin, or drag one onto the other, in the new Merge yard. Frees a parking spot; refill it with a cheap car.',
      '👉 NEXT bar + quick buttons: the bar up top always says the next move and does it when tapped. Up to three one-tap buttons above the menu: hire, merge, buy, upgrade, stage-up.',
      '⬆️ Clearer upgrades: each one says what it does now and next, and roughly how fast it pays for itself. First levels are much cheaper so there’s always something to buy early.',
      '🧩 “Merge all matching parts” in one tap. Sidequests now live inside Parts, and alerts live in the phone, so the menu went from 8 tabs to 6.',
    ]),
  }),
  history: Object.freeze([
    Object.freeze({ title: 'The “Nobody Phases Through Anybody” Update', items: [
      '🚧 Traffic fix (the big one): cars no longer drive through each other. Intersections are claimed one movement at a time, so no more six-car sandwiches in Niagara Square. Two cars can never share the same spot, anywhere, ever. Physics has been notified.',
      '🟥 Don’t-block-the-box: cars wait at the line until there’s room on the other side, so queues stop backing up through intersections and the gridlock is gone. Side streets yield to bigger roads and actually stop at stop signs (Buffalo-style: mostly).',
      '🧯 Nobody is stuck forever: a car that truly can’t move fades out politely instead of sitting there until the heat death of the universe. New cars only appear in empty road, never on top of somebody, and never pop into view.',
      '🌆 Realistic traffic: lighter most of the day, a bit thicker on the main roads at rush hour, nothing on Bills game days. It flows. Queues at lights clear on green, like they’re supposed to.',
      '🎯 Smooth driving: no more teleporting, jittery headings or lane snapping. Cars ease through turns, cars on the I-190 fly over the streets below instead of colliding with them, and zooming out fades the side-street cars away instead of blinking them out.',
      '🛠️ Fixes: about 11,000 doubled-up road pieces in the map no longer get two cars in the same lane; the two sides of a divided road stop clipping each other; your fleet cars are a bit smaller so they fit their lane, and traffic now sees their actual size and drives around them. Pay and trip times are unchanged.',
    ] }),
    Object.freeze({ title: 'The “Lanes Are Real Now” Update', items: [
      '🛣️ Roads are drawn from real OpenStreetMap lane data: one-lane side streets, four-lane arterials, and the I-190, Kensington (33) and Scajaquada (198) in proper expressway concrete with route shields. Bridges sit on top. Missing tags are guessed from the road type, the Buffalo way.',
      '🎨 Lane paint: double yellow down the middle of two-way roads, dashed white between lanes going the same way, solid edge lines on highways, and arrows on one-ways so nobody can say they didn’t know (they will still say it).',
      '🚸 Posted speed-limit signs when you zoom in. Signs marked “est.” are our best guess where OpenStreetMap didn’t say.',
      '🚗 Traffic actually drives now: stays in its lane, keeps a following gap, queues at red lights, yields to bigger roads, slows for turns, changes lanes and merges onto the 190 with the confidence of a man who has never signalled.',
      '💥 Rare fender-benders: a little smoke, a funny popup, and everybody behind slows down to look. Your drivers can get into one too (rarely). They’ll call the Boss, lose a minute or two, and keep the cash. Crashes never cost you money.',
      '🧭 Fix: the map was upside-down north-to-south. Lake Erie is back on the correct side. Your cars were moved with it.',
    ] }),
    Object.freeze({ title: 'The “Sal Got A Calculator” Update', items: [
      '⏩ Driving now runs at 2× real time. Trips finish twice as fast. Pay per trip did not double, so please stop emailing Sal.',
      '🔥 Turbo boosters: ×5, ×10 and ×25 driving speed, 1-hour or 24-hour, on the real clock. Speed lines, flames, a whoosh, and drivers reporting that their eyebrows left. Highest turbo wins; no stacking. Turbo drivers also catch the green wave (shorter red-light holds). Tires still wear per trip, so Sal sees you more.',
      '🎁 Hot Tokens + booster packs with the odds printed right on the bag. Earn tokens from tasks, pass tiers, goals and streaks. Everyone gets a 20-token launch gift.',
      '🥯 Bagel Pass Season 1 · Everything Bagel: 30 free tiers, daily + weekly tasks, clock-in streaks. No real money. The mystery seed remains unexplained.',
      '📣 Random Events with a monthly rotation: wing shortages, Turkey Trot closures, raccoon unions, and a pothole that ate a guy’s Tuesday.',
      '📈 Steep progression: early cars come in minutes, late ones cost days. New: garage lot spots, stage certification with real shop time, junkyard parts crates, selling cars to Sal, a Stretch Limo (hot tub, cold) and an Armored Wing Truck.',
      '🏆 35-step goal ladder with cash, XP, boosts, paint jobs and titles like “Duke of Delaware Ave.” Goals you already earned pay out on first load.',
      '📊 Stats panel: total wealth, $/min, lifetime cash, miles, fleet value, missions and more.',
      '🚦 Traffic lights at major intersections, on a wall-clock cycle. Your drivers stop at reds (ETAs include it). Most of them.',
      '🚗 Traffic is now actual cars — bumper-to-bumper in jams, sparse when clear — instead of jumpy colored lines. Fleet and traffic got real sprites: windows, wheels, headlights, taillights.',
      '🛠️ Fixes: cars stuck in a dead end get towed home; cars leaving Sal’s shop while you’re away go back to work; long absences catch up with a progress bar instead of freezing; offline stash no longer double-counts lifetime cash.',
      '🎨 New gritty 716 look: asphalt, hazard tape, receipt-paper call-ins, a cash-register LED. Synthesized sound effects with a mute button (🔊 top right).',
    ] }),
    Object.freeze({ title: 'The Robot Has Hands Update', items: ['🤖 UNIT-82B, an autonomous AI driver: robot arm yanks the wheel, beeps, trash-talks traffic, and throws a water bottle at passengers on dashcam.', '🧑‍🎨 300 hand-sorted derpy/perfect/uncanny character portraits.'] }),
    Object.freeze({ title: 'The Chaos Update', items: ['😂 Comedy everywhere: complaints, compliments, GPS quips, dashcam antics.', '🔧 Sal’s ghetto mechanic shop with gated grades and cheap wrenches.', '📞 Drivers call the boss with reports nobody asked for.', '🌊 One driver occasionally gets lost at sea and says only: “am lost.”', '🐢 Traffic lag fix: traffic only drawn where it matters.'] }),
    Object.freeze({ title: 'The Actually Buffalo Update', items: ['🗺️ Real Buffalo streets from OpenStreetMap, real-time trips, NY-clock driver shifts, Bills game-day boost.'] }),
  ]),
});

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const PATCH_NOTES_HTML = `<h2>📜 Patch notes</h2><div class="muted">${esc(PATCH_NOTES.current.label)}</div>
<h3>${esc(PATCH_NOTES.current.title)}</h3><ul>${PATCH_NOTES.current.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
<h3>Earlier on Hot Bag Hustle</h3>${PATCH_NOTES.history.map((h) => `<p><b>${esc(h.title)}</b></p><ul>${h.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`).join('')}
<p class="muted">Known issue: Sal.</p>`;
