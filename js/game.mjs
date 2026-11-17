/**
 * Hot Bag Hustle — Buffalo OSM build (MVP)
 * Map data © OpenStreetMap contributors, ODbL.
 */
import { MODELS, STAGES, START_CASH, hireFee, tripNet, TICKET_FINE, IMPOUND_FEE, TOTALED_SALVAGE_FRAC, isCrateOnlyModel } from './economy.mjs';
import { loadSave, writeSave, freshSave } from './save.mjs';
import { accountOfflineStash, collectStash, stashFull, STASH_CAP_MS } from './offline-stash.mjs';
import { buildAdjacency, astar, edgeCongestion, nearestNode, THREE_BLOCKS_M, ASTAR_LONG } from './graph.mjs';
import { buildEdgeGrid, buildPoiGrid, edgesInAABB, poisInAABB, ambientCandidateEdges, inDiskUnion, AMBIENT_R, AMBIENT_CAP, pathwayTrafficEdgeIds } from './spatial.mjs';
import { drawPoi, faceFor } from './sprites.mjs';
import { reducePolice, policeSideEffects, mulberry32, emptyPoliceState } from './police-quest.mjs';
import {
  emptyQuestState, assignWallclockQuest, tickWallclockQuest,
  canAssignQuestGame, carOnSidequest, driverOnSidequest, claimWallclockQuest,
} from './quests-wallclock.mjs';
import { fitCity, sizeGpsCanvas, drawCityRoads, drawTrafficOverlay } from './gps.mjs';
import { selectPart, selectionCurrent, canInstallPart, mergeSelectedPart, installSelectedPart, discardSelectedPart } from './parts.mjs';
import { emptyBillsEvent, billsActive, foodProfitMultiplier, observeBillsPage, readBillsPage, BILLS_POLL_MS, BILLS_SOURCE_URL } from './bills-event.mjs';
import { roadLimit, roadSpeed, rushFactor, HOUR } from './clock-road.mjs';
import { openDashcam } from './dashcam-view.mjs';
import { syncConversation, conversationTip, completeConversation } from './ride-conversation.mjs';
import { CHARACTERS, getCharacter, escapeXml } from './characters.mjs';
import { ensurePeople, personName, portraitForPerson, availablePeople, activeCustomerIds, hiredPeople, ensureRuntime, initDriverLife, driverActivity, workEligibility, fatigueRisk, advanceRealWorld, settleTrip, reconcileCustomers, addComplaint, addCompliment } from './real-runtime.mjs';
import { gpsVoiceLine, weatherFlavor, radioChatter, noveltyTag, DEREHW_GAG } from './comedy.mjs';
import { ensureShop, unlockShopGrade, buyPassive, canUnlockShopGrade, canBuyPassive, nextGradeDef, SHOP_GRADES, PASSIVES, PASSIVE_MAX, renderShopSvg, maintenanceSpeedMul, durabilityMul, maintCostFactor, incidentChanceFactor, applyTripWear, sendToService, tickService, serviceDurationMs } from './mechanic-shop.mjs';
import { unreadReportCount, markReportsRead, ensureReports } from './reports.mjs';
import { AI_DRIVER_ID, isAiDriver, beepPattern } from './ai-driver.mjs';
import { carCostFor, modelUnlocked, MODEL_UNLOCK_GRADE, MODEL_DELIVERY_MS, DEALER_EXCUSES, garageSlots, slotCost, MAX_SLOTS, stageCertCost, stageShopMs, stagePartsReady, UPGRADES, upgradeCost, crateCost, carAssetValue } from './progression.mjs';
import { createAmbient, stepAmbient, ambientPose, carGrade, viewBox, VIEW_MARGIN_M, AMB_SCALE } from './ambient-traffic.mjs';
import { buildRoadDecor, drawRoads, drawShields, drawSpeedSigns } from './road-render.mjs';
import { drawMapColor } from './map-color.mjs';
import { loadBigMap, resolveSavedCar } from './bigmap-load.mjs';
import { drawBigmapTile, drawOverview, PALETTE } from './bigmap-render.mjs';
import { planesAt, nextEvents, approachLine, departureLine, activeEnd } from './planes.mjs';
import { drawMedians } from './highway.mjs';
import { loadingTip, loadInsideJokes, drawNeighborhoodLabels, roadstarLine } from './buffalo-flavor.mjs';
import { canDrive, startDrive, stepDrive, applyDrivePose, seedPedestrians, manualPayout, driveIntroText, DRIVE_PAY_MUL } from './drive-mode.mjs';
import { rollInterview, applyInterview, ensureDriverSkills, skillMods, interviewTitle } from './interview.mjs';
import { createPeds, stepPeds, drawPeds, pedestriansOverlapCars } from './pedestrians.mjs';
import { placeFlipsCorner, drawFlipsCorner, stepFlipsCorner, flipBoostMul, FLIPS_TOAST } from './flips-corner.mjs';
import { laneOffset, lanesFor, rightNormal, rank } from './roads.mjs';
import { fleetCrashPlan, fleetCrashReport } from './collisions.mjs';
import { migrateMapFrame } from './map-frame.mjs';
import { migrateParkedCarsToHq } from './map-hq.mjs';
import { loadMapPack, polishMap, isBigMap } from './map-load.mjs';
import { randomDropNode as pickDropNode, pickFoodNear as pickFoodPoi, poiNode, snapToMain, pickupDropPath, foodKey } from './routable.mjs';
import { buildSignals, signalState, edgeAxis, proceedAt } from './signals.mjs';
import { drawCarSprite, PLAYER_KINDS, carDims } from './car-sprites.mjs';
import { speedScaleAt, BASE_SPEED_SCALE, TURBOS, TURBO_TOKEN_PRICE, TURBO_REACTIONS, ensureTurbo, grantTurbo, activateTurbo, activeTurbo, pruneTurbos, turboMultAt } from './turbo.mjs';
import { ensureTokens, earnTokens, openPack, applyPackReward, PACKS, TOKEN_EARN, buyTurboWithTokens } from './hot-tokens.mjs';
import { TOKEN_PURCHASES_ENABLED, requestServerVerifiedPurchase } from './token-store-config.mjs';
import { ensureEcon, checkGoals, grantReward, activeBoostMul, activeBoostWaitMul, activateBoost, equipCosmetic, paintColor, playerTitle, BOOSTS, COSMETICS } from './goals.mjs';
import { ensureEvents, tickEvents, eventPayMul, activeEvent } from './random-events.mjs';
import { ensurePass, trackPass, addPassXp, claimTask, checkIn, claimTier, claimBonusSchmear, passSummary, dayKey, currentTasks } from './bagel-pass.mjs';
import { recordIncome, currentRatePerMin, liveRatePerMin, leaderboardStats, computeStats } from './stats.mjs';
import { play as sfx, playTones, ensureAudio, toggleMute, isMuted } from './sfx.mjs';
import { renderPassHtml, renderStatsHtml, renderEventTicker, nextGoalLine, renderTokenShopHtml } from './hustle-ui.mjs';
import { applyStarterKit, isFreshSave, grantRookieTurbo, isRookieTrip, nearbyDropNode, mergeCars, mergePairs, readyMergePairs, canMergeCars, carMergeable, mergeKey, mergeFee, mergePreview, mergeStarsOf, autoMergeParts, partPairsCount, upgradeInfo, bestUpgrade, pickHire, onShift, quickActions, carsWithoutDriver, benchedDrivers } from './flow.mjs';
import { ensurePhone, enqueue as phoneEnqueue, current as phoneCurrent, dismiss as phoneDismiss, markRead as phoneMarkRead, syncTutorial, tutorialStep, skipTutorial as phoneSkipTutorial, shouldAutoOpen, noteAutoOpen, badgeCount, PRIO, CONTACTS, AUTO_HIDE_MS } from './phone.mjs';
import { mountAccounts } from './accounts-ui.mjs';
import { SIGNIN_NUDGE, shouldNudgeGuest } from './phone-nudge.mjs';

const $ = (id) => document.getElementById(id);
const PT = { eng: ['⚙️', 'Engine', 'Speed'], tir: ['🛞', 'Tires & Brakes', 'Safety'], bod: ['🛡️', 'Body', 'Reliability'], seat: ['💺', 'Seats', 'Earnings'] };
const PTK = Object.keys(PT), PMAX = 5;
const NAMES = ['Ava','Marco','Dee','Tyrell','Priya','Sam','Jules','Kenji','Rosa','Bo','Lena','Omar','Zoe','Hank','Mia','Rex','Ivy','Theo','Nia','Gus'];
const FACES = ['🧑','👩','👨','🧔','👱','👩‍🦱','👨‍🦰','🧑‍🦲','👵','🧓'];
const RIVAL = 'Speedy Spoon Co.';
const UPG = UPGRADES; // R7 steep curve lives in progression.mjs

let worldAt = null, worldOffline = false, worldAdvancing=false, worldNeedsSave=false, worldAssignPending=false;
function gameNow() { if(Number.isFinite(worldAt))return worldAt;const n=Date.now(),high=S?.runtime?.at||0;return Number.isFinite(n)&&n>=0?n:high; }
let MAP, ADJ, EDGE_GRID, POI_GRID, FOOD_POIS, S;
let cam = { x: 0, y: 0, z: 0.45 };
let VW = 0, VH = 0, DPR = 1;
let tab = 'fleet', running = false, last = 0, floats = [];
let AMB = createAmbient(); // R7 viewport-scoped moving traffic cars
let PEDS = createPeds();
let DRIVE = null;
let DRIVE_INPUT = { throttle: 0, brake: 0, steer: 0, honk: false, oneTap: true };
let DRIVE_PEDS = [];
let INTERVIEW = null;
let accounts = null;
let SIGNALS = null, ROAD_DECOR = null;
let gpsExpanded = false, followId = null;
let pathCache = new Map(); // key -> path
let congestionSeed = 7;
let policeCooldownUntil = 0;
let billsTrafficClear = false, billsRefreshBusy = false, nextBillsPollAt = 0;
let selectedPart = null, partSelectionToken = 0;
let questBoard = []; // available quest templates

const cv = () => $('cv');
const cx = () => cv().getContext('2d');
const mm = () => (gpsExpanded && $('mmBig') ? $('mmBig') : $('mm'));
const mx = () => mm()?.getContext('2d');

function fmt(n) {
  n = Math.floor(n);
  if (n < 1000) return '$' + n;
  const u = ['K', 'M', 'B'];
  let i = -1;
  while (n >= 1000 && i < u.length - 1) { n /= 1000; i++; }
  return '$' + (n < 10 ? n.toFixed(2) : n < 100 ? n.toFixed(1) : Math.round(n)) + u[i];
}
function toast(msg) {
  const t = $('toast');
  if (!t) return;
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.hidden = true), 2800);
}
function beep(f) { playTones(S, [f]); }
function maybeAiBeeps(now) {
  const hasAi = (S.drivers || []).some((d) => isAiDriver(d.personId) && driverActivity(d, now).canWork);
  if (!hasAi) return;
  const bucket = Math.floor(now / 4000);
  if (maybeAiBeeps._b === bucket) return;
  maybeAiBeeps._b = bucket;
  // Only beep now and then (every ~20s) so the robot is funny, not a smoke alarm.
  if (bucket % 5 !== 0) return;
  const { tones } = beepPattern(now);
  playTones(S, tones);
}

function save() { if(worldAdvancing){worldNeedsSave=true;return;}writeSave(S); }
function personFace(d,size=44) { return d?.personId ? portraitForPerson(S,d.personId,{size,state:{tired:Math.min(1,(d.life?.fatigueMs||0)/(48*HOUR))}}) : faceFor(d||{}); }
function driverStatus(d) {
 const now=gameNow(),a=driverActivity(d,now,{reserved:driverOnSidequest(S.quests,d.id)});
 const q=Object.values(S.quests.quests||{}).find(q=>String(q.driverId)===String(d.id)&&q.assignedAt<=now&&q.endsAt>now);
 const next=q?.endsAt??a.nextAt,time=Number.isFinite(next)?new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'}).format(next):'—';
 const hh=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
 const shift=d.schedule?` · shift ${hh(d.schedule.startMin)}–${hh(d.schedule.endMin)} NY`:'';
 return `${d.personId===S.people?.derehwId?DEREHW_GAG+' · ':''}${isAiDriver(d.personId)?'AUTONOMOUS AI · 24/7 · ':''}${d.lostAtSea?'am lost · ':''}${a.state} · awake ${((d.life?.awakeMs||0)/HOUR).toFixed(1)}h · next ${time} NY${shift}`;
}

function drv(id) { return S.drivers.find((d) => d.id === id); }
function carLabel(c) { return (MODELS[c.m]?.[0] || 'Car') + (c.ms > 0 ? ' ' + '★'.repeat(Math.min(7, c.ms)) : '') + ' · ' + noveltyTag(c.id); }
function upCost(k) { return upgradeCost(k, S.up[k] || 0); }
function carCost(i) { return carCostFor(S, i); }
function maxed(c) { return PTK.every((k) => (c.p[k] || 0) >= PMAX); }
/** R7: progressive parts gate (Stage N needs every part at level N) + cash certification + real shop time. */
function stageReady(c) { return !!c && c.status === 'ok' && !c.disabled && !carOnSidequest(S.quests, c.id) && !driverOnSidequest(S.quests, c.drv) && c.stage < STAGES.length - 1 && stagePartsReady(c); }
function liveCars() { return S.cars.filter((c) => c.status !== 'totaled'); }
function rateNow() { return currentRatePerMin(S, gameNow(), { isWorking: isCarEarning }); }
function passXp(xp) {
  const r = addPassXp(S, xp, gameNow());
  if (r.after > r.before) { sfx(S, 'tierUp'); toast(`🥯 Bagel Pass tier ${r.after}! Claim it in the Pass tab.`); }
  return r;
}
function track(counter, amount = 1) { trackPass(S, counter, amount, gameNow()); }
/** Single function for later login/leaderboard hookup (no networking here). */
export function getLeaderboardStats() { return leaderboardStats(S, gameNow(), { isWorking: isCarEarning }); }
globalThis.HBH = Object.assign(globalThis.HBH || {}, { getLeaderboardStats, getStats: () => computeStats(S, gameNow(), { isWorking: isCarEarning }) });

function nodeXY(i) { return MAP.nodes[i]; }
function placeCarAtHQ(c) {
  const n = MAP.hq;
  const p = nodeXY(n);
  c.node = n; c.x = p.x; c.y = p.y; c.ang = 0; c.wp = []; c.path = null; c.edgePath = null;
}
function ensureCarPos(c) {
  if (c.x == null || c.y == null || !Number.isFinite(c.x)) placeCarAtHQ(c);
  if (c.node == null) c.node = nearestNode(MAP, c.x, c.y);
}

function isCarEarning(c) {
  return workEligibility(S,c,gameNow());
}
function congAt(ei) {
  const now=gameNow();if(billsActive(S.bills,now))return 0;
  const level=edgeCongestion(ei,congestionSeed,Math.floor(now/60000)*60,S.share/200);
  return rushFactor(now)<.8&&ei%3===0?Math.min(2,level+1):level;
}

function routeTo(c, targetNode, opts = {}) {
  ensureCarPos(c);
  if (MAP.routable && Number.isInteger(c.node) && !MAP.routable.inMain[c.node]) {
    const snapped = snapToMain(MAP, c.node);
    const p = MAP.nodes[snapped];
    c.node = snapped; c.x = p.x; c.y = p.y; c.path = null; c.edgePath = null; c.wp = []; c.pathI = 0;
  }
  const previous=c.node??nearestNode(MAP,c.x,c.y),next=c.path?.[(c.pathI||0)+1];
  const prefix=Number.isInteger(next)&&Math.hypot(c.x-MAP.nodes[previous].x,c.y-MAP.nodes[previous].y)>.01&&Number.isInteger(c.edgePath?.[c.pathI||0])?{from:previous,next,edge:c.edgePath[c.pathI||0]}:null;
  let from=prefix?prefix.next:previous;
  if (MAP.routable && Number.isInteger(from) && !MAP.routable.inMain[from]) {
    from = snapToMain(MAP, from);
    const p = MAP.nodes[from];
    c.node = from; c.x = p.x; c.y = p.y;
  }
  const key = `${from}>${targetNode}|${Math.floor(S.st.play / 45)}|${opts.preferAlleys ? 1 : 0}`;
  let res = pathCache.get(key);
  if (!res) {
    res = astar(MAP, ADJ, from, targetNode, {
      congestionAt: congAt,
      preferAlleys: !!opts.preferAlleys,
      avoidAlleys: !!opts.avoidAlleys,
      maxExpanded: ASTAR_LONG,
    });
    if (pathCache.size > 256) pathCache.clear();
    if (res) pathCache.set(key, res);
  }
  if (!res) {
    // R7: one wider search before giving up (long cross-town hauls blow the 5k budget).
    res = astar(MAP, ADJ, from, targetNode, { congestionAt: congAt, preferAlleys: !!opts.preferAlleys, avoidAlleys: !!opts.avoidAlleys, maxExpanded: ASTAR_LONG });
    if (res) pathCache.set(key, res);
  }
  if (!res) {
    // unreachable — park. R7: a car that keeps failing is stuck in a dead end; tow it home
    // (before this, a stuck car sat idle forever, including through offline catch-up).
    c.routeFails = (c.routeFails || 0) + 1;
    if (c.routeFails >= 2 && c.node !== MAP.hq) {
      placeCarAtHQ(c); c.pathI = 0; c.routeFails = 0;
      if (MAP.routable) MAP.routable.towCount = (MAP.routable.towCount || 0) + 1;
      if (S?.st) S.st.tows = (S.st.tows || 0) + 1;
      addLog(`🛻 ${carLabel(c)} found a dead end that wasn't on any map. Sal towed it back to HQ for a "small fee" (free, he forgot to charge).`);
    }
    c.st = 'idle'; c.wp = []; return false;
  }
  c.routeFails = 0;
  const actual=prefix?{path:[prefix.from,...res.path],edges:[prefix.edge,...res.edges]}:res;
  c.path = actual.path;
  c.edgePath = actual.edges;
  c.pathI = 0;
  c.wp = actual.path.slice(1).map((ni) => {
    const p = nodeXY(ni);
    return [p.x, p.y, ni];
  });
  c.node = prefix?prefix.from:from;
  return true;
}

function remainingRouteMeters(c) {let x=c.x,y=c.y,total=0;for(const [tx,ty] of c.wp||[]){total+=Math.hypot(tx-x,ty-y);x=tx;y=ty;}return total;}

/**
 * Real seconds until the trip completes. Walks the remaining route in WALL time:
 * driving sim-seconds ÷ driving scale (2× base × turbo), plus deterministic red-light
 * holds at signalised nodes using the same wall-clock cycle the cars obey.
 */
function tripETA(c,at=gameNow()) {
 if(!c.trip||c.trip.settled)return 0;
 const scale=speedScaleAt(S,at),d=drv(c.drv);
 const desiredSpeed=MODELS[c.m][2]*(1+.1*(c.p.eng||0))*(d?.spd||1)*(.75+(d?.morale||80)/400);
 const bills=billsActive(S.bills,at);
 let t=at+((c.st==='wait'||c.st==='dropWait')?Math.max(0,c.wait||0):0)/scale*1000;
 if(c.redUntil>t)t=c.redUntil;
 const leg=(edges,path,x0,y0,pts)=>{let x=x0,y=y0;for(let i=0;i<pts.length;i++){const [tx,ty,ni]=pts[i],ei=edges[i],edge=MAP.edges[ei];const direction=edge&&path[i]===edge.b?'backward':'forward';const speed=roadSpeed(roadLimit(edge?.ms,direction),t,{desiredMps:desiredSpeed,congestion:congAt(ei??0)/2,bills});t+=Math.hypot(tx-x,ty-y)/speed/scale*1000;x=tx;y=ty;if(i<pts.length-1&&SIGNALS&&Number.isInteger(ei))t=signalGo(ni,ei,t);}};
 const pi=c.pathI||0;
 leg((c.edgePath||[]).slice(pi),(c.path||[]).slice(pi),c.x,c.y,c.wp||[]);
 if(c.st==='toPick'||c.st==='wait'){
  let future=c.trip.pdPath;
  if(!future){future=pickupDropPath(MAP,c.pickNode,c.dropNode,ADJ);if(future)c.trip.pdPath=future;}
  if(future){const n0=MAP.nodes[c.pickNode];if(c.st==='toPick')t+=20*Math.pow(.88,S.up.load)*activeBoostWaitMul(S,at)/scale*1000;leg(future.edges,future.path,n0.x,n0.y,future.path.slice(1).map(ni=>[MAP.nodes[ni].x,MAP.nodes[ni].y,ni]));}
 }
 if(c.st!=='dropWait')t+=10*activeBoostWaitMul(S,at)/scale*1000;
 return (t-at)/1000;
}

const FOOD_NODE = new Map();
function foodNode(food) {
  if (Number.isInteger(food?.node)) return food.node;
  const k = food.x + ',' + food.y;
  let n = FOOD_NODE.get(k);
  if (n == null) { n = poiNode(MAP, food); FOOD_NODE.set(k, n); }
  return n;
}
/** Wall time a fleet car may leave signal `ni`. Turbo = "green wave": the red hold shrinks by the
 *  turbo multiplier so ×25 really feels like ×25 (ambient traffic still obeys the full cycle). */
function signalGo(ni, ei, at) {
  const go = proceedAt(SIGNALS, MAP, ni, ei, at);
  if (!(go > at)) return at;
  return at + (go - at) / turboMultAt(S, at);
}
function pickFoodNear(x, y, car) {
  return pickFoodPoi(FOOD_POIS, x, y, { avoid: car?.lastStore });
}
function randomDropNode(nearX, nearY, opts) {
  return pickDropNode(MAP, nearX, nearY, opts);
}

function plan(c) {
  if (!isCarEarning(c)) return;
  ensureRuntime(S,gameNow());
  const customers=availablePeople(S).filter(p=>!activeCustomerIds(S).has(p.id));
  if(!customers.length){c.st='idle';c.wp=[];c.trip=null;return;}
  const customer=customers[(S.runtime.seq+Number(c.id))%customers.length];
  ensureCarPos(c);
  const food = pickFoodNear(c.x, c.y, c);
  if (c.stage >= 1) {
    c.pickNode = randomDropNode(c.x, c.y, { from: c.node });
    c.dropNode = randomDropNode(MAP.nodes[c.pickNode].x, MAP.nodes[c.pickNode].y, { from: c.pickNode, exclude: [c.pickNode] });
  } else {
    if (!food) { c.st = 'idle'; return; }
    c.pickNode = foodNode(food);
    c.lastStore = foodKey(food);
    // 0.8.0 fast start: the first few bags are short hops next to the restaurant.
    const dropOk = MAP.routable ? (i) => MAP.routable.isDrop[i] && i !== MAP.hq && i !== c.pickNode : null;
    const rookie = isRookieTrip(S) ? nearbyDropNode(MAP, ADJ, c.pickNode, { ok: dropOk }) : null;
    c.dropNode = rookie ?? randomDropNode(food.x, food.y, { from: c.pickNode, exclude: [c.pickNode] });
  }
  c.st = 'toPick'; c.carry = false; c.tripKm = 0;
  c.trip={id:'rt'+(++S.runtime.seq)+'-'+c.id,driverId:c.drv,customerId:customer.id,kind:c.stage>=1?'passenger':'food',startedAt:gameNow(),phase:'toPick',settled:false,distanceM:0,expectedAt:gameNow()+30*60000};
  c.trip.pdPath = pickupDropPath(MAP, c.pickNode, c.dropNode, ADJ);
  const preferAlleys = S.up.load >= 3; // mild preference unlock later — drivers with high risk prefer alleys more in move
  routeTo(c, c.pickNode, { preferAlleys: (drv(c.drv)?.risk || 0) > 0.55 });
  c.trip.etaSeconds=tripETA(c);c.trip.expectedAt=gameNow()+(c.trip.etaSeconds*1.5+300)*1000;
}

function newCar(m) {
  const c = {
    id: S.nid++, m, stage: 0, p: { eng: 0, tir: 0, bod: 0, seat: 0 }, drv: null,
    st: 'idle', wait: 0, carry: false, ang: 0, trips: 0, status: 'ok', disabled: false,
    impoundUntil: 0, wp: [], path: null, wear: 0,
  };
  placeCarAtHQ(c);
  return c;
}
function newApp(personId=null) {
  ensurePeople(S);
  const excluded=new Set(S.apps.map(a=>a.personId));
  const p=personId?getCharacter(personId):availablePeople(S,{applicants:true}).find(p=>!excluded.has(p.id));
  if(!p)return null;
  const q=S.up.hire*.07,risk=Math.max(.02,Math.min(.9,p.gameplay.riskTolerance*.8-q));
  const r=Math.min(1,p.gameplay.reliability+q),cust=Math.min(5,2.6+(1-p.gameplay.customerComplaintProne)*2+q*4);
  const spd=Math.min(1.5,.85+(p.seed%350)/1000+q),good=(r+cust/5+spd/1.5+(1-risk))/4;
  const a={id:S.nid++,personId:p.id,name:personName(S,p.id),face:'🧑',spd,rel:r,cust,risk,cut:Math.round(18+good*22),fee:hireFee(S.drivers.length,good),morale:80,inc:0};
  initDriverLife(a,gameNow());return a;
}
function rollApps(next=false) {
  ensurePeople(S);const candidates=availablePeople(S,{applicants:true});
  const pages=Math.max(1,Math.ceil(candidates.length/6));S.hirePage=((S.hirePage||0)+(next?1:0))%pages;
  let slice=candidates.slice(S.hirePage*6,S.hirePage*6+6);
  if((S.hirePage||0)===0&&candidates.some(p=>p.id===AI_DRIVER_ID)&&!slice.some(p=>p.id===AI_DRIVER_ID)){
    slice=[candidates.find(p=>p.id===AI_DRIVER_ID),...slice.filter(p=>p.id!==AI_DRIVER_ID)].slice(0,6);
  }
  S.apps=[];for(const p of slice){const a=newApp(p.id);if(a)S.apps.push(a);}
  S.appsAt=gameNow()+90000;
}

function assign() {
  const servicingDrivers=new Set((S.cars||[]).filter(c=>c.status==='servicing'||c.status==='impounded').map(c=>c.drv).filter(Boolean));
  const cs = [...S.cars].filter((c) => c.status === 'ok' && !c.disabled && !carOnSidequest(S.quests, c.id) && !driverOnSidequest(S.quests, c.drv)).sort((a, b) => (b.m * 10 + b.stage) - (a.m * 10 + a.stage));
  const ds = [...S.drivers].filter((d) => !driverOnSidequest(S.quests, d.id) && !servicingDrivers.has(d.id)).sort((a, b) => drvStars(b) - drvStars(a));
  cs.forEach((c, k) => {
    const nd = ds[k]?.id ?? null;
    if (c.drv !== nd) {
      c.drv = nd; c.assignedAt=gameNow();c.trip=null; c.wp=[]; c.st='idle'; c.carry=false;
      if (!nd) { c.st = 'idle'; c.wp = []; }
      else if (c.st === 'idle') plan(c);
    }
  });
}
function drvStars(d) {
  return Math.max(1, Math.min(5, Math.round((d.rel * 5 + d.cust + (1 - d.risk) * 5) / 3 - d.inc * 0.3)));
}

function moveCar(c, dt, startAt=gameNow(), {offline=false}={}) {
  if(!Number.isFinite(dt)||dt<=0||!isCarEarning(c))return;
  const prevAt=worldAt,prevOffline=worldOffline;worldAt=startAt;worldOffline=offline;
  try {
    // R7: driving runs at speedScale sim-seconds per real second (2× base × highest turbo).
    // The runtime splits segments at turbo start/end, so the scale is constant here.
    const scale=speedScaleAt(S,startAt);
    // Live drive-it-yourself: skip auto path-follow for the steered car (offline catch-up still auto-drives).
    if(!offline&&DRIVE&&c.id===DRIVE.carId&&!DRIVE.finished){
      let left=dt*scale;
      if(c.st==='wait'||c.st==='dropWait'){
        const consumed=Math.min(left,Math.max(0,c.wait||0));c.wait=Math.max(0,(c.wait||0)-consumed);
        if(c.wait<=1e-9){
          if(c.st==='wait'){c.st='toDrop';c.carry=true;c.trip.phase='toDrop';DRIVE.dest=c.dropNode??c.trip?.dropNode;DRIVE.arrived=false;DRIVE.startDist=null;}
          else{if(!recordHandoff(c,worldAt,{workedUntilBoundary:consumed>0})){;} else if(deliver(c)){DRIVE.finished=true;DRIVE.arrived=true;plan(c);} }
        }
        return;
      }
      if(DRIVE.arrived||!c.wp?.length){
        if(c.st==='toPick'){c.st='wait';c.trip.phase='pickup';c.wait=20*Math.pow(.88,S.up.load)*activeBoostWaitMul(S,worldAt);DRIVE.arrived=false;}
        else if(c.st==='toDrop'){c.st='dropWait';c.trip.phase='dropoff';c.wait=10*activeBoostWaitMul(S,worldAt);DRIVE.arrived=false;}
      }
      return;
    }
    let left=dt*scale,iterations=0;const maxIter=Math.ceil(2048*Math.max(1,scale/2));
    while(left>1e-9&&iterations++<maxIter&&isCarEarning(c)){
      if(c.st==='quest')break;
      // R7: holding at a red signal (wall-clock cycle, persisted on the car → offline-exact).
      if(c.redUntil>worldAt+1e-6){const need=(c.redUntil-worldAt)/1000*scale;if(left>=need){left-=need;worldAt=c.redUntil;c.redUntil=0;continue;}worldAt+=left*1000/scale;left=0;break;}
      if(c.st==='idle'||!c.trip||c.trip.settled||c.trip.driverId!==c.drv){plan(c);if(!c.trip||c.st==='idle')break;}
      if(c.st==='wait'||c.st==='dropWait'){
        const consumed=Math.min(left,Math.max(0,c.wait||0));c.wait=Math.max(0,(c.wait||0)-consumed);left-=consumed;worldAt+=consumed*1000/scale;
        if(c.wait>1e-9)break;
        if(c.st==='wait'){c.st='toDrop';c.carry=true;c.trip.phase='toDrop';routeTo(c,c.dropNode,{preferAlleys:(drv(c.drv)?.risk||0)>.6});}
        else{if(!recordHandoff(c,worldAt,{workedUntilBoundary:consumed>0}))break;if(!deliver(c))break;plan(c);}
        continue;
      }
      if(!c.wp?.length){
        if(c.st==='toPick'){c.st='wait';c.trip.phase='pickup';c.wait=20*Math.pow(.88,S.up.load)*activeBoostWaitMul(S,worldAt);}
        else if(c.st==='toDrop'){c.st='dropWait';c.trip.phase='dropoff';c.wait=10*activeBoostWaitMul(S,worldAt);}
        else break;
        continue;
      }
      if(c.st==='toDrop'&&!Number.isFinite(c.trip.rideTotalM)){c.trip.rideTotalM=remainingRouteMeters(c);c.trip.rideDistanceM=0;}
      const d=drv(c.drv),ei=c.edgePath?.[c.pathI],edge=MAP.edges[ei];
      const direction=edge&&c.path?.[c.pathI]===edge.b?'backward':'forward';
      const limit=roadLimit(edge?.ms,direction);
      const desired=MODELS[c.m][2]*(1+.1*(c.p.eng||0))*(d?.spd||1)*(.75+(d?.morale||80)/400);
      const speed=roadSpeed(limit,worldAt,{desiredMps:desired,congestion:congAt(ei??0)/2,bills:billsActive(S.bills,worldAt)});
      c.travel={speedMps:speed,limitMps:limit.mps,limitSource:limit.source,edgeId:ei??null};
      const [tx,ty,ni]=c.wp[0],dx=tx-c.x,dy=ty-c.y,L=Math.hypot(dx,dy);
      if(!Number.isFinite(L)){c.st='idle';c.wp=[];c.trip=null;break;}
      if(L<.001){c.x=tx;c.y=ty;c.node=ni;c.wp.shift();c.pathI=(c.pathI||0)+1;continue;}
      const used=Math.min(left,L/speed),distance=speed*used;c.ang=Math.atan2(dy,dx);
      c.x+=dx/L*distance;c.y+=dy/L*distance;c.tripKm=(c.tripKm||0)+distance/1000;c.trip.distanceM+=distance;
      fleetCrashCheck(c);
      if(c.st==='toDrop'){c.trip.rideDistanceM=(c.trip.rideDistanceM||0)+distance;c.trip.progress=c.trip.rideTotalM>0?Math.min(1,c.trip.rideDistanceM/c.trip.rideTotalM):1;}
      left-=used;worldAt+=used*1000/scale;
      if(distance>=L-1e-7){c.x=tx;c.y=ty;c.node=ni;c.wp.shift();c.pathI=(c.pathI||0)+1;
        if(c.wp.length&&SIGNALS&&Number.isInteger(ei)){const go=signalGo(ni,ei,worldAt);if(go>worldAt)c.redUntil=go;}}
      c.trip.remainingEdgeM=Math.max(0,L-distance);c.trip.updatedAt=worldAt;syncConversation(S,c,worldAt);
      // Exposure checkpoints persist across frames/reload; no frame-rate-dependent rolls.
      if((c.trip.distanceM-(c.trip.policeCheckedM||0))>=1200){c.trip.policeCheckedM=c.trip.distanceM;if(edge?.al)maybePolice(c,true,1);}
      if(!isCarEarning(c))break;
    }
  } finally {worldAt=prevAt;worldOffline=prevOffline;}
}

// Fulfillment is distinct from payment. A wait finishing exactly at a shift/sleep
// boundary has completed its real work, even if the current off-duty gate defers pay.
function recordHandoff(c,at,{workedUntilBoundary=false}={}) {
  const t=c.trip,d=drv(c.drv);
  if(!t||t.settled||!d||t.driverId!==d.id||c.st!=='dropWait'||c.wait>1e-9||c.wp?.length||!c.carry)return false;
  if(t.handoff)return t.handoff.tripId===t.id&&t.handoff.driverId===d.id&&t.handoff.carId===c.id;
  if(!Number.isFinite(at)||at<0)return false;
  // Only a just-consumed eligible work interval may witness its closing boundary.
  const eligibleAt=workedUntilBoundary?Math.max(t.startedAt||0,at-.001):at;
  if(!workEligibility(S,c,eligibleAt))return false;
  const baseProfit=tripNet(c,d,STAGES[c.stage].m,S.up.ads,c.tripKm||2,{maintCostFactor:maintCostFactor(S)});
  const multiplier=foodProfitMultiplier(c,billsActive(S.bills,at));
  const entertainmentTip=conversationTip(S,c,baseProfit,eligibleAt);
  // R7: boost + monthly random event pay multipliers apply at the actual handoff time only.
  const boostMul=activeBoostMul(S,at)*flipBoostMul(S,at),eventMul=eventPayMul(S,at);
  const sk=skillMods(d,{hour:new Date(at).getHours(),bills:billsActive(S.bills,at)});
  const manual=t.manual?manualPayout(baseProfit*multiplier*boostMul*eventMul,DRIVE&&DRIVE.carId===c.id?DRIVE:{startAt:t.manualAt||t.startedAt,expectedAt:t.expectedAt,startDist:t.manualDist||400},at):{amount:baseProfit*multiplier*boostMul*eventMul,fast:false,tip:0};
  const amount=(t.manual?manual.amount:baseProfit*multiplier*boostMul*eventMul)*(1+(sk.tipMul||0))+entertainmentTip;if(!Number.isFinite(amount)||amount<0)return false;
  const elapsed=Math.max(0,at-(d.life?.at??at));
  const atHandoff={...d,life:d.life?{...d.life,awakeMs:d.life.awakeMs+elapsed,fatigueMs:Math.min(96*HOUR,d.life.fatigueMs+elapsed)}:undefined};
  t.fulfilledAt=at;t.handoff={tripId:t.id,driverId:d.id,carId:c.id,at,baseProfit,multiplier,boostMul,eventMul,amount,entertainmentTip,offline:worldOffline,incidentRisk:fatigueRisk(atHandoff,c)*incidentChanceFactor(S),manual:!!t.manual,manualFast:!!(t.manual&&manual.fast),skillTip:sk.tipMul||0};
  return true;
}

function deliver(c) {
  if (!isCarEarning(c)||!c.trip||c.trip.settled||c.st!=='dropWait'||c.wait>1e-9||c.wp?.length||!c.carry) return false;
  const d = drv(c.drv); if (!d) return;
  if(!recordHandoff(c,gameNow()))return false;
  const handoff=c.trip.handoff,baseProfit=handoff.baseProfit,v=handoff.amount;
  if(!settleTrip(S,c,v,gameNow(),{offline:handoff.offline}))return false;
  completeConversation(S,c,gameNow(),handoff.entertainmentTip||0);
  c.carry=false;c.trip.phase='completed';
  // R7 stats + Bagel Pass counters, once per settled receipt.
  const meters=Number.isFinite(c.trip.distanceM)&&c.trip.distanceM>0?c.trip.distanceM:0;
  S.st.meters=(S.st.meters||0)+meters;recordIncome(S,handoff.at,v);
  track('del',1);track('earn',v);track('miles',meters/1609.344);
  if(!worldAdvancingOffline())sfxThrottled('cash',1800);
  if(handoff.manual&&!worldAdvancingOffline())toast(handoff.manualFast?`🕹️ Manual drop +50% and a fast tip. Deb is impressed.`:`🕹️ Manual drop +50%. Next time go a little faster for a tip.`);
  if(handoff.skillTip&&!worldAdvancingOffline()&&d.skill)toast(`✨ ${d.name}: ${d.skill.name}`);
  if(c.trip.fulfilledAt>c.trip.expectedAt)addComplaint(S,c,c.trip.fulfilledAt,'late');
  else addCompliment(S,c,gameNow());
  const wear=applyTripWear(S,c);
  if (!S.owned) {
    S.share = Math.min(100, S.share + (0.04 + 80 * baseProfit / 1e6) * (c.stage ? 1.5 : 1));
    if (S.share >= 100) { S.share = 100; S.owned = true; setTimeout(victory, 300); }
  }
  const p = Number.isFinite(c.trip.handoff.incidentRisk)?c.trip.handoff.incidentRisk:fatigueRisk(d,c);
  if (Math.random() < p) {
    if(wear<1){c.wear=Math.min(1,(c.wear||0)+0.25);}
    addComplaint(S,c,gameNow(),'reckless');
    c.lastIncident={at:gameNow(),driverId:d.id,tripId:c.trip.id,customerId:c.trip.customerId,type:(d.life?.awakeMs||0)>=24*HOUR?'fatigue fender-bender':'cartoon driving incident'};
    if(d.life&&(d.life.awakeMs||0)>=24*HOUR)d.life.cooldownUntil=gameNow()+60000;
    d.inc++; S.rating = Math.max(1, S.rating - 0.04);
    addLog(`⚠️ ${d.name} had an incident`);
  } else S.rating = Math.min(5, S.rating + (d.cust - 3.4) * 0.005);
  // incidental part find is rare now — sidequests are main source
  if (Math.random() < 0.06 * (1 + 0.1 * S.up.scav)) {
    S.drops.push({ x: c.x, y: c.y, k: PTK[(Math.random() * 4) | 0], t: Math.random() < 0.1 ? 1 : 0, age: 0, osm: 1 });
  }
  if((c.wear||0)>=1 && c.status==='ok'){
    sendToService(S,c,gameNow(),'wear');
    addLog(`${carLabel(c)} limped into the ghetto shop for duct-tape service.`);
    toast(`🔧 ${carLabel(c)} is in the shop (${Math.ceil(serviceDurationMs(S,c)/1000)}s).`);
  }
  floats.push({ x: c.x, y: c.y - 12, txt: '+' + fmt(v), a: 0 });
  if (S.tut === 2 && S.st.del >= 1) S.tut = 3;
  checkMiles();return true;
}
function worldAdvancingOffline(){return worldOffline||(typeof document!=='undefined'&&document.hidden);}
const sfxLast={};
function sfxThrottled(name,ms){const t=performance.now();if(t-(sfxLast[name]||-1e9)<ms)return;sfxLast[name]=t;sfx(S,name);}

function maybePolice(c, alley, speedRatio) {
  const now = gameNow();
  if (now < Math.max(policeCooldownUntil,S.runtime?.policeCooldownUntil||0)) return;
  if (S.police?.active && !['ticket','warn','escape','impound','totaled'].includes(S.police.active.status)) return;
  const d = drv(c.drv); if (!d) return;
  const eventId = 'p' + S.nid++;
  let st = S.police || emptyPoliceState();
  st = reducePolice(st, { type: 'FLAG', eventId, carId: c.id, driverId: d.id, now, speedRatio, alley });
  st = reducePolice(st, {
    type: 'CHECK_PULLOVER', eventId, driver: d, car: c,
    context: { speedRatio, alley }, rng: mulberry32((S.nid * 17) ^ (now & 0xffff)), now,
  });
  S.police = st;
  if (!st.active || st.active.status !== 'pullover') return;
  policeCooldownUntil = now + 45000;if(S.runtime)S.runtime.policeCooldownUntil=policeCooldownUntil;
  // Auto-resolve with flee chance for risky drivers
  const flee = Math.random() < (d.risk * 0.55 + (alley ? 0.1 : 0));
  S.police = reducePolice(S.police, {
    type: 'RESOLVE', eventId, choice: flee ? 'flee' : 'comply', driver: d, car: c,
    context: { speedRatio, alley }, rng: mulberry32(S.nid * 31), now: now + 1,
  });
  applyPoliceOutcome(c, d, S.police.active?.status, alley);
  S.police = reducePolice(S.police, { type: 'ACK', eventId });
}

function applyPoliceOutcome(c, d, outcome, alley) {
  const fx = policeSideEffects(outcome, { driver: d, car: c });
  if (fx.cashDelta) S.cash = Math.max(0, S.cash + (outcome === 'ticket' ? -TICKET_FINE.ticket : fx.cashDelta));
  if (alley && outcome === 'ticket') S.cash = Math.max(0, S.cash - (TICKET_FINE.alley - TICKET_FINE.ticket));
  d.morale = Math.max(0, Math.min(100, d.morale + fx.moraleDelta));
  d.inc += fx.incDelta;
  if (outcome === 'impound' || fx.parkCar) {
    c.status = 'impounded';
    c.impoundUntil = gameNow() + 24 * 3600e3;
    addComplaint(S,c,gameNow(),'reckless');c.trip=null;c.carry=false;
    c.drv = null; c.st = 'idle'; c.wp = [];
    S.cash = Math.max(0, S.cash - IMPOUND_FEE);
    addLog(`🚓 ${carLabel(c)} impounded. Pay tow to recover.`);
    toast(`🚓 ${carLabel(c)} was impounded.`);
    phoneMsg('impound-' + c.id, 'tony', `Got your ${MODELS[c.m][0]} at the yard. ${fmt(IMPOUND_FEE)} tow plus $50 a day after the first. Cash only. The raccoon is emotional support.`, PRIO.critical, { kind: 'recover', arg: c.id, label: `💵 Get it back · ${fmt(IMPOUND_FEE)}` }, { cooldownMs: 60e3 });
  } else if (outcome === 'totaled' || fx.removeCar) {
    addComplaint(S,c,gameNow(),'reckless');c.trip=null;c.carry=false;
    c.status = 'totaled'; c.disabled = true; c.drv = null; c.st = 'idle'; c.wp = [];
    addLog(`💥 ${carLabel(c)} totaled.`);
    toast(`💥 ${carLabel(c)} was totaled. Salvage it in Fleet.`);
    phoneMsg('totaled-' + c.id, 'sal', `Kid. Your ${MODELS[c.m][0]} is now modern art. I can give you scrap money for it.`, PRIO.urgent, { kind: 'tab', arg: 'fleet', label: '🔧 Salvage it' }, { cooldownMs: 60e3 });
  } else if (outcome === 'escape') {
    toast(`💨 ${d.name} got away from a stop.`);
    addLog(`💨 ${d.name} fled a stop`);
  } else if (outcome === 'ticket') {
    toast(`🎫 Ticket — ${fmt(TICKET_FINE.ticket)}`);
  } else if (outcome === 'warn') {
    toast(`👮 Warning only.`);
  }
  if(worldAdvancing)worldAssignPending=true;else assign();
  save();
}

function addLog(s) { S.log.unshift(s); S.log = S.log.slice(0, 8); }
function checkMiles() {
  const done = checkGoals(S, { addXp: passXp });
  if (!done.length) return;
  for (const d of done) earnTokens(S, TOKEN_EARN.goal, 'goal-' + d.goal.id, d.goal.title);
  sfx(S, 'goal');
  if (done.length === 1) toast(`🏆 ${done[0].goal.title}! ${done[0].summary} — ${done[0].goal.joke}`);
  else toast(`🏆 ${done.length} goals paid out! ${done.map((d) => d.goal.title).slice(0, 3).join(' · ')}${done.length > 3 ? '…' : ''}`);
}

function updateQuests(now) {
  for (const qid of Object.keys(S.quests.quests || {})) {
    const q = S.quests.quests[qid];
    if (!q || q.status === 'claimed' || q.status === 'failed' || q.status === 'abandoned') continue;
    const r = tickWallclockQuest(S.quests, { questId: qid, now });
    S.quests = r.state;
    const qq = S.quests.quests[qid];
    if (qq?.status === 'completed' && running) phoneMsg('quest-' + qid, 'nonna', `Your “${qq.meta?.title || 'sidequest'}” crew is back with a level ${qq.rewardPart.t + 1} ${PT[qq.rewardPart.k][1]}. Come get it before your cousin sells it on Marketplace.`, PRIO.urgent, { kind: 'claim', arg: qid, label: '🧩 Collect part' }, { cooldownMs: 864e5 });
  }
  for (const c of S.cars) {
    if (c.st === 'quest' && !carOnSidequest(S.quests, c.id) && !driverOnSidequest(S.quests, c.drv)) {
      c.st = 'idle';
      if (isCarEarning(c)) plan(c);
    }
  }
}

function rollQuestBoard() {
  const durs = [15 * 60e3, 30 * 60e3, 60 * 60e3, 2 * 3600e3, 4 * 3600e3]; // real wall-clock
  questBoard = [];
  for (let i = 0; i < 3; i++) {
    questBoard.push({
      id: 'qb' + i + '_' + ((gameNow() / 60000) | 0),
      title: ['Parts run', 'Warehouse scoop', 'Alley salvage'][i],
      durationMs: durs[i % durs.length],
      rewardPart: { k: PTK[(Math.random() * 4) | 0], t: Math.min(3, (Math.random() * (1 + S.up.scav * 0.3)) | 0) },
    });
  }
}

function startQuest(boardItem, carId, driverId) {
  const car = S.cars.find((c) => c.id === carId);
  const driver = drv(driverId);
  const elig = canAssignQuestGame({ car, driver, questState: S.quests });
  if (!elig.ok) { toast('Cannot assign: ' + elig.reason); return; }
  const now = gameNow();
  applyRuntimeProgress(now);
  const current=canAssignQuestGame({car,driver,questState:S.quests});
  if(!current.ok){toast('Cannot assign: '+current.reason);return;}
  const qid = 'q' + S.nid++;
  const r = assignWallclockQuest(S.quests, {
    questId: qid, driverId, carId, now, durationMs: boardItem.durationMs,
    rewardPart: boardItem.rewardPart, meta: { title: boardItem.title },
    autoStart: true,
  });
  if (r.error) { toast(r.error); return; }
  S.quests = r.state;
  car.st = 'quest'; car.wp = [];car.trip=null;car.carry=false;
  toast(`📦 ${driver.name} on "${boardItem.title}" (${Math.round(boardItem.durationMs / 60000)}m real time)`);
  assign(); save(); renderSheet();
}

function claimQuest(qid) {
  const now = gameNow();
  // ensure completed
  let r = tickWallclockQuest(S.quests, { questId: qid, now });
  S.quests = r.state;
  const q = S.quests.quests[qid];
  if (!q || q.status !== 'completed') { toast('Quest not ready'); return; }
  const slot = S.inv.indexOf(null);
  if (slot < 0) { toast('Parts bin full — merge or install first'); return; }
  r = claimWallclockQuest(S.quests, { questId: qid, now });
  S.quests = r.state;
  if (r.grantedPart) {
    S.inv[slot] = r.grantedPart;
    S.best = Math.max(S.best, r.grantedPart.t);
    toast(`🧩 Got level ${r.grantedPart.t + 1} ${PT[r.grantedPart.k][1]}`);
    S.st.questsClaimed = (S.st.questsClaimed || 0) + 1; track('quest', 1); sfx(S, 'wrench');
  } else if (r.error === 'already_claimed') toast('Already collected');
  assign(); save(); renderSheet(); checkMiles();
}

function recoverImpound(cid) {
  const c = S.cars.find((x) => x.id === cid);
  if (!c || c.status !== 'impounded') return;
  if (carOnSidequest(S.quests, c.id) || driverOnSidequest(S.quests, c.drv)) { toast('Car reserved until quest completes'); return; }
  const days = Math.max(0, Math.ceil((gameNow() - (c.impoundUntil - 24 * 3600e3)) / 86400e3));
  const fee = IMPOUND_FEE + Math.max(0, days - 1) * 50;
  if (S.cash < fee) { toast('Need ' + fmt(fee)); return; }
  S.cash -= fee; c.status = 'ok'; c.impoundUntil = 0; placeCarAtHQ(c);
  toast(`Recovered ${carLabel(c)} for ${fmt(fee)}`);
  assign(); save(); renderSheet();
}
function salvageTotaled(cid) {
  const c = S.cars.find((x) => x.id === cid);
  if (!c || c.status !== 'totaled') return;
  if (carOnSidequest(S.quests, c.id) || driverOnSidequest(S.quests, c.drv)) { toast('Car reserved until quest completes'); return; }
  const scrap = Math.floor(MODELS[c.m][1] * TOTALED_SALVAGE_FRAC);
  S.cash += scrap;
  S.cars = S.cars.filter((x) => x.id !== cid);
  toast(`Salvaged for ${fmt(scrap)}`);
  assign(); save(); renderSheet();
}

function hud() {
  if ($('billsEvent')) {
    $('billsEvent').textContent = billsTrafficClear ? '🏈 Observed Bills boost · 2× net food profit · clear simulated traffic'
      : S.bills?.status === 'live' ? 'Bills status expired · normal profit / simulated traffic'
      : S.bills?.status === 'not-playing' ? 'Official page: no live label · normal profit / simulated traffic' : 'Bills live labels unverified/unavailable · normal gameplay';
  }
  if ($('gpsNote')) {
    const follow = followId && S.drivers.find(d=>d.id===followId);
    const quip = gpsVoiceLine({ now: gameNow(), billsClear: billsTrafficClear, derehw: follow?.personId===S.people?.derehwId });
    const wx = weatherFlavor(gameNow());
    $('gpsNote').textContent = (billsTrafficClear ? 'Bills boost · simulated traffic clear. ' : 'Simulated NY rush · OSM limits / estimates. ') + (quip || '') + ' · ' + wx;
  }
  $('cash').textContent = fmt(S.cash);
  const rate = rateNow();
  const live = liveRatePerMin(S, gameNow());
  if (live != null && live > (S.st.peakRate || 0)) S.st.peakRate = live;
  $('rate').textContent = `${fmt(rate)}/min${live == null ? ' est.' : ''} · ${S.cars.filter(isCarEarning).length}/${liveCars().length} working`;
  if ($('ptitle')) $('ptitle').textContent = playerTitle(S);
  if ($('eventTicker')) { const html = renderEventTicker(S, gameNow()); if ($('eventTicker')._h !== html) { $('eventTicker').innerHTML = html; $('eventTicker')._h = html; } }
  if ($('passMini')) { const ps = passSummary(S, gameNow()); $('passMini').style.setProperty('--p', Math.round(100 * ps.into / ps.need) + '%'); $('passMiniTxt').textContent = `🥯 T${ps.tier}${ps.claimable.length ? ' · ' + ps.claimable.length + ' to claim' : ''}`; }
  if ($('nextGoal')) { const o = nextObjective(); if ($('nextGoal').textContent !== o.text) $('nextGoal').textContent = o.text; $('nextGoal').classList.toggle('tut', !!o.tut); }
  renderQuickBar();
  if ($('tokenAmt')) $('tokenAmt').textContent = (S.tokens?.balance || 0).toLocaleString('en-US');
  if ($('muteBtn')) { const m = isMuted(S); $('muteBtn').textContent = m ? '🔇' : '🔊'; $('muteBtn').setAttribute('aria-pressed', String(m)); $('muteBtn').setAttribute('aria-label', m ? 'Sound off — tap to unmute' : 'Sound on — tap to mute'); }
  $('stars').textContent = '★'.repeat(Math.round(S.rating)) + '☆'.repeat(5 - Math.round(S.rating));
  $('zone').textContent = '📍 Buffalo';
  $('sharefill').style.width = S.share + '%';
  $('sharetxt').textContent = 'You ' + Math.floor(S.share) + '%';
  $('rivaltxt').textContent = RIVAL;
  // stash
  const capH = (S.stash.capMs || STASH_CAP_MS) / 3600e3;
  const fill = Math.min(100, (100 * (S.stash.accruedMs || 0)) / (S.stash.capMs || STASH_CAP_MS));
  $('stashAmt').textContent = fmt(S.stash.amount || 0);
  $('stashFill').style.width = fill + '%';
  $('stashCap').textContent = `Stash ${fill | 0}% · ${capH}h cap`;
  $('collectStash').disabled = !(S.stash.amount > 0.5);
  renderDriverStrip();
}

function renderDriverStrip() {
  const el = $('driverStrip');
  if (!el) return;
  el.innerHTML = S.drivers.filter(d=>S.cars.some(c=>c.drv===d.id)).slice(0,8).map((d) => {
    const car = S.cars.find((c) => c.drv === d.id);
    const on = followId === d.id ? 'on' : '';
    const cue = carOnSidequest(S.quests, car?.id) || driverOnSidequest(S.quests, d.id) ? '#ff9f1c' : car ? '#2fbf71' : '#666';
    return `<button type="button" class="drvBubble ${on}" data-follow="${d.id}" title="${d.name}"><span>${personFace(d)}</span><i class="cue" style="background:${cue}"></i></button>`;
  }).join('');
}

function refreshNav() {
  const nd = S.disputes.length;
  const nq = Object.values(S.quests.quests || {}).filter((q) => q.status === 'completed').length;
  // 0.8.0: 8 tabs → 6. Sidequests live inside Parts; alerts/call-ins live in the 📱 phone.
  const navTab = tab === 'quests' ? 'parts' : tab;
  $('nav').innerHTML = [
    ['fleet', '🚗', 'Garage', readyMergePairs(S).length ? '🔀' : 0],
    ['drivers', '🧑', 'Drivers', S.cars.some((c) => c.status === 'ok' && !c.drv) ? '!' : 0],
    ['parts', '🧩', 'Parts', (partPairsCount(S) ? '🔀' : 0) || nq || 0],
    ['shop', '🔧', 'Sal’s', 0],
    ['pass', '🥯', 'Pass', passBadge()],
    ['goal', '📊', 'Stats', 0],
  ].map(([t, ic, n, b]) => `<button data-t="${t}" class="${navTab === t ? 'on' : ''}"><b>${ic}</b>${n}${b ? `<span class="badge">${b}</span>` : ''}</button>`).join('');
}

function passBadge() {
  const now = gameNow(), ps = passSummary(S, now);
  const t = currentTasks(S, now, { fleet: liveCars().length, ratePerMin: rateNow() });
  const ready = [...t.daily, ...t.weekly].filter((x) => x.ready).length;
  return ps.claimable.length + ready + (ps.checkedIn ? 0 : 1) + (ps.bonusAvail > 0 ? 1 : 0);
}
function finishPartAction(result, message) {
  if (!result.ok) { selectedPart = null; toast(result.error); renderSheet(); return false; }
  selectedPart = null;
  checkMiles(); // reward changes belong in the same serialized commit
  save();
  toast(message); renderSheet(); hud(); refreshNav();
  return true;
}
function tapInventoryPart(index) {
  if (selectedPart && !selectionCurrent(S, selectedPart)) {
    selectedPart = null; toast('Inventory changed — select a part again'); renderSheet(); return;
  }
  if (!S.inv[index]) { selectedPart = null; renderSheet(); return; }
  if (selectedPart?.index === index) { selectedPart = null; renderSheet(); return; }
  const p = S.inv[index];
  if (selectedPart && p.k === selectedPart.k && p.t === selectedPart.t && p.t < PMAX - 1) {
    const result = mergeSelectedPart(S, selectedPart, index);
    if (result.ok) { S.st.merges = (S.st.merges || 0) + 1; track('merge', 1); sfx(S, 'wrench'); }
    finishPartAction(result, `Merged into level ${p.t + 2} ${PT[p.k][1]}`); return;
  }
  selectedPart = selectPart(S, index, ++partSelectionToken);
  renderSheet();
}
function partActionsHtml() {
  if (!selectedPart || !selectionCurrent(S, selectedPart)) { selectedPart = null; return ''; }
  const p = selectedPart, token = p.token;
  const eligible = S.cars.filter(c => canInstallPart(S, p, c).ok);
  return `<div class="card"><h3>${PT[p.k][0]} Level ${p.t + 1} ${PT[p.k][1]} selected</h3>
    <p class="muted">Tap another matching part to merge. Or install on an eligible car below; the part is consumed.</p>
    ${eligible.map(c => `<div class="row"><span>${carLabel(c)} · ${PT[p.k][1]} ${c.p[p.k] || 0} → ${p.t + 1}</span><button class="btn sm g" data-install="${c.id}" data-parttoken="${token}">Install</button></div>`).join('') || '<p class="muted">No eligible cars. Quest-reserved, impounded, totaled, and equal/better upgrades cannot receive this part.</p>'}
    <button class="btn sm r" data-discard="${token}">Discard selected part…</button>
    <p class="muted">Discard asks for confirmation and frees one slot; no cash or parts are granted.</p></div>`;
}

function renderSheet() {
  if (selectedPart && !selectionCurrent(S, selectedPart)) selectedPart = null;
  const b = $('sbody');
  const T = { tokens: '🔥 Hot Token shop', parts: '🧩 Parts & sidequests', drivers: '🧑 Drivers', fleet: '🚗 Garage · merge · upgrade', shop: '🔧 Sal’s mechanic shop', quests: '📦 Sidequests', pass: '🥯 Bagel Pass', disputes: '🔔 Alerts', goal: '📊 Stats & goals' };
  $('stitle').textContent = T[tab] || '';
  if (tab === 'parts') {
    const pp = partPairsCount(S);
    b.innerHTML = `<div class="row" style="margin:0 0 8px"><button class="btn g" data-act="automerge" ${pp ? '' : 'disabled'}>🔀 Merge all matching parts${pp ? ` (${pp})` : ''}</button>${crateQuickHtml()}</div><div id="pgrid">${S.inv.map((p, i) => p
      ? `<button type="button" aria-label="${PT[p.k][1]} level ${p.t + 1}${selectedPart?.index === i ? ' selected' : ''}" aria-pressed="${selectedPart?.index === i}" class="pc ${selectedPart?.index === i ? 'selected' : ''}" data-i="${i}" style="border-color:${['#6b7280','#2fbf71','#4b6cf7','#a855f7','#ff9f1c'][p.t]}"><b>${PT[p.k][0]}</b><span>L${p.t + 1}</span></button>`
      : `<button type="button" aria-label="Empty part slot" class="pc empty" data-i="${i}"></button>`).join('')}</div>
      <p class="muted">Tap a part, then another of the same type and level to merge (max L5). Tap a selected part again to cancel. Install below on an eligible car. <b>Stage N needs every part at level N</b> plus Sal’s certification fee and real shop time.</p>
      ${partActionsHtml()}
      ${S.cars.filter(stageReady).map(c => stageCardHtml(c)).join('')}
      ${crateCardHtml()}
      <p class="muted">Bin full? Merge a matching pair to free a slot, install a part, or select one and confirm Discard. Ready quest rewards wait until there is space.</p>
      <h3 class="sect">📦 Sidequests · free parts</h3>${questsHtml()}
      <div class="card"><h3>Blueprints (real money)</h3><p class="muted">Paid blueprints would unlock part upgrade tiers instantly. <b>Not live yet</b> — no checkout. Game cash still buys cars &amp; hires.</p><button class="btn sm" disabled>Store coming later</button></div>`;
  } else if (tab === 'drivers') {
    const now = gameNow(), apps = [...S.apps].sort((x, y) => (onShift(y, now) - onShift(x, now)) || x.fee - y.fee);
    b.innerHTML = `<p class="muted">Drivers <b>auto-assign</b> to cars and start trips on their own. 🟢 = on shift right now.</p>${carsWithoutDriver(S).length ? `<button class="btn g" data-act="hire">🧑 Quick-hire best on-shift driver</button>` : ''}` + S.drivers.map((d) => drvCard(d, true)).join('') +
      `<h3>Applicants · 300-person pool</h3><p class="muted">6 at a time; hired and active customers excluded. Next shift shown in NY time.</p><button class="btn sm" data-moreapps="1">Next 6 applicants</button>` + apps.map((d) => drvCard(d, false)).join('');
  } else if (tab === 'fleet') {
    b.innerHTML = yardHtml() + upgradesHtml() + lotCardHtml() +
      `<h3 class="sect">Sal’s used car lot</h3>` + MODELS.map((m, i) => isCrateOnlyModel(i) ? '' : carShopCardHtml(m, i)).join('') +
      `<h3 class="sect">Your cars · details</h3>` + S.cars.map((c) => {
      let extra = '';
      if (c.status === 'impounded') extra = `<button class="btn sm g" data-recover="${c.id}">Recover impound</button>`;
      if (c.status === 'totaled') extra = `<button class="btn sm" data-salvage="${c.id}">Salvage</button>`;
      const questing = carOnSidequest(S.quests, c.id);
      return `<div class="card"><h3>${carLabel(c)} · Stage ${c.stage + 1} ${c.status !== 'ok' ? '· ' + c.status : ''}${questing ? ' · 📦 quest' : ''}</h3>
        <div class="muted">${c.drv && drv(c.drv) ? personFace(drv(c.drv)) + ' ' + drv(c.drv).name : 'No driver'} · ${PTK.map((k) => PT[k][0] + (c.p[k] || 0)).join(' ')}</div>
        <p class="muted">${c.drv&&drv(c.drv)?driverStatus(drv(c.drv)):'No driver'}${c.travel?' · '+Math.round(c.travel.speedMps/.44704)+' mph · '+(c.travel.limitSource==='osm'?'OSM limit ':'ESTIMATED travel target ')+Math.round(c.travel.limitMps/.44704)+' mph':''}${c.status==='servicing'?' · 🔧 shop until '+new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit',second:'2-digit'}).format(c.serviceUntil):''}${typeof c.wear==='number'?' · wear '+Math.round((c.wear||0)*100)+'%':''}${c.trip?' · ~'+Math.ceil(tripETA(c)/60)+'m ETA · '+(c.trip.kind==='passenger'&&c.carry?'Rider: ':'Customer: ')+escapeXml(personName(S,c.trip.customerId)):''}</p><div class="row"><button class="btn sm b" data-car="${c.id}">Open</button><button class="btn sm" data-dashcam="${c.id}">🎥 Dashcam</button>${stageReady(c) ? stageButtonHtml(c) : ''}${!questing && c.status !== 'impounded' && c.status !== 'totaled' ? `<button class="btn sm r" data-sell="${c.id}">Sell to Sal · ${fmt(carAssetValue(c))}</button>` : ''}${extra}</div>${c.stage < STAGES.length - 1 && !stagePartsReady(c) ? `<div class="muted">Next stage needs all parts ≥ L${c.stage + 2}.</div>` : ''}</div>`;
    }).join('');
  } else if (tab === 'shop') {
    ensureShop(S);
    const next = nextGradeDef(S);
    const gate = next ? canUnlockShopGrade(S, next.grade) : { ok:false, error:'Maxed the tire-fire institute.' };
    const tree = SHOP_GRADES.map(g => {
      const owned = S.shop.grade >= g.grade;
      const open = S.shop.grade + 1 === g.grade;
      const req = g.needCars ? `${g.needCars} cars (any stage)` : `${g.needCount} Stage ${g.needStage} cars`;
      return `<div class="card ${owned?'':'muted'}"><h3>${owned?'✅':'🔒'} ${escapeXml(g.label)}</h3>
        <p>${escapeXml(g.blurb)}</p>
        <div class="muted">Requires ${escapeXml(req)} · ${g.maintBonus*100|0}% faster service · ${g.duraBonus*100|0}% tougher fleet · ${fmt(g.cost)}</div>
        ${open?`<button class="btn sm g" data-shopgrade="${g.grade}" ${gate.ok?'':'disabled'}>${gate.ok?'Open / upgrade · '+fmt(g.cost):escapeXml(gate.error)}</button>`:owned?'<div class="muted">Owned.</div>':'<div class="muted">Locked until earlier grades are bought.</div>'}</div>`;
    }).join('');
    const passives = Object.entries(PASSIVES).map(([k,u]) => {
      const level = S.shop[u.key]||0;
      const buy = canBuyPassive(S,k);
      return `<div class="card"><h3>${escapeXml(u.name)} <span class="muted">Lv ${level}/${PASSIVE_MAX}</span></h3>
        <div class="muted">${escapeXml(u.blurb)}</div>
        <button class="btn sm g" data-shoppassive="${k}" ${buy.ok?'':'disabled'}>${level>=PASSIVE_MAX?'Maxed':buy.ok?'Buy · '+fmt(buy.cost):escapeXml(buy.error)}</button></div>`;
    }).join('');
    b.innerHTML = `${renderShopSvg(S)}
      <p class="muted">A deliberately ghetto garage. Layered clip-art only. Fleet-wide service speed ${maintenanceSpeedMul(S).toFixed(2)}× · durability ${durabilityMul(S).toFixed(2)}×. Grades gate on fleet size and car stage. Passives are cheaper incremental wrenches.</p>
      <h3>Upgrade tree</h3>${tree}<h3>Lower-tier passives</h3>${passives}`;
  } else if (tab === 'quests') {
    b.innerHTML = questsHtml();
  } else if (tab === 'disputes') {
    if (unreadReportCount(S) > 0) { S.st.callinsRead = (S.st.callinsRead || 0) + unreadReportCount(S); track('callins', 1); }
    markReportsRead(S);
    const callins=(S.reports?.items||[]).map(q=>`<div class="card receipt ${q.kind}"><h3>${q.kind==='event'?'📣':'📞'} ${escapeXml(q.name)}${q.kind==='ocean-lost'?' · lost at sea':q.kind==='news'?' · city desk':q.kind==='event'?' · random event':q.kind==='fender-bender'?' · fender-bender':' · reports in'}</h3><p>${escapeXml(q.text)}</p><span class="muted">${q.kind==='ocean-lost'?'Lost at sea':q.kind==='call-in'?'Driver call-in · boss channel':q.kind==='event'?'Monthly event desk':q.kind==='fender-bender'?'Boss call-in · minor crash, no cash lost':'Flavor report'}</span></div>`).join('');
    const compliments=(S.compliments||[]).map(q=>`<div class="card"><h3>${escapeXml(personName(S,q.customerId))} · compliment</h3><p>${escapeXml(q.text)}</p><span class="muted">In-game compliment · ${q.customerId}</span></div>`).join('');
    b.innerHTML = callins + (S.complaints||[]).map(q=>`<div class="card"><h3>${escapeXml(personName(S,q.customerId))} · ${escapeXml(q.reason)}</h3><p>${escapeXml(q.text)}</p><span class="muted">In-game complaint · ${q.customerId}</span></div>`).join('') + compliments + (S.disputes.map((q, i) => `<div class="card"><h3>${q.t}</h3><div class="muted">${q.b}</div></div>`).join('') || (!callins && !compliments && !(S.complaints||[]).length ? '<div class="card muted">No disputes right now.</div>' : '')) +
      `<div class="muted">${S.log.join('<br>')}</div>`;
  } else if (tab === 'tokens') {
    b.innerHTML = renderTokenShopHtml(S, gameNow(), { fmt, purchasesEnabled: TOKEN_PURCHASES_ENABLED });
  } else if (tab === 'pass') {
    const now = gameNow();
    b.innerHTML = renderPassHtml(S, now, { fmt, ratePerMin: rateNow(), fleet: liveCars().length });
  } else if (tab === 'goal') {
    b.innerHTML = `<div class="card"><button class="btn g" type="button" data-act="board">🏆 Open the board</button></div>` +
      renderStatsHtml(S, gameNow(), { fmt, rival: RIVAL, isWorking: isCarEarning }) +
      `<div class="card"><h3>Map data</h3><div class="muted">© OpenStreetMap contributors · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">ODbL</a>. Category icons only — no business names.</div></div>`;
  }
}


const CAR_ICON = ['🚙', '🚗', '🚐', '🏎️', '🚘', '🚖', '🚌', '🚚', '🚀'];
/** Merge yard: tap a car, then tap its identical twin (or drag one onto the other) to merge. */
function yardHtml() {
  const cars = liveCars();
  if (!cars.length) return '';
  const sel = yardSel != null ? S.cars.find((c) => c.id === yardSel) : null;
  const tiles = cars.map((c) => {
    const ok = carMergeable(S, c), twin = sel && sel.id !== c.id && mergeKey(sel) === mergeKey(c) && ok;
    const cls = ['ytile', sel?.id === c.id ? 'sel' : '', twin ? 'twin' : '', ok ? '' : 'busy'].join(' ');
    const st = c.status !== 'ok' ? (c.status === 'servicing' ? '🔧' : c.status === 'impounded' ? '🚓' : '⛔') : c.drv ? '' : '💤';
    return `<button type="button" class="${cls}" data-yard="${c.id}" aria-label="${escapeXml(MODELS[c.m][0])} stage ${c.stage + 1}${mergeStarsOf(c) ? ', ' + mergeStarsOf(c) + ' merge stars' : ''}${ok ? '' : ', busy'}"><b>${CAR_ICON[c.m] || '🚗'}</b><span>T${c.m + 1}${c.stage ? ' S' + (c.stage + 1) : ''}</span><i>${'★'.repeat(Math.min(5, mergeStarsOf(c)))}${st}</i></button>`;
  }).join('');
  const pairs = mergePairs(S);
  let hint = 'Tap a car, then its identical twin (same model + stage) to merge. Or drag one onto the other.';
  if (sel) {
    const twin = cars.find((c) => c.id !== sel.id && mergeKey(c) === mergeKey(sel) && carMergeable(S, c));
    const g = twin ? canMergeCars(S, sel, twin) : null;
    hint = !twin ? `No twin for this ${MODELS[sel.m][0]} yet — buy another one.` : g.ok ? `Tap the glowing twin: → ${MODELS[sel.m + 1][0]} ${'★'.repeat(g.stars)} · weld fee ${fmt(g.fee)}${g.weldMs ? ' · ' + fmtDur(g.weldMs) + ' in the shop' : ''}` : g.error;
  }
  const p0 = pairs[0], pv = p0 && mergePreview(p0.a, p0.b), g0 = p0 && canMergeCars(S, p0.a, p0.b);
  const quick = p0 ? `<button class="btn ${g0.ok ? 'g' : ''}" data-act="merge" data-arg="${p0.a.id}:${p0.b.id}" ${g0.ok ? '' : 'disabled'}>🔀 Merge 2 ${escapeXml(MODELS[p0.m][0])} → ${escapeXml(MODELS[p0.m + 1][0])} · ${fmt(mergeFee(p0.m))}</button><div class="muted">${g0.ok ? `${fmt(pv.payBefore)} → ${fmt(pv.payAfter)} gross/trip on half the parking. Refill the freed spot with a cheap car = more total pay.` : escapeXml(g0.error)}</div>` : '';
  return `<div class="card yard"><h3>🔀 Merge yard</h3><div class="ygrid" id="ygrid">${tiles}</div><p class="muted" id="yhint" aria-live="polite">${escapeXml(hint)}</p>${quick}</div>`;
}
function upgradesHtml() {
  const rate = rateNow(), best = bestUpgrade(S, rate);
  return `<h3 class="sect">⬆️ Upgrades · fleet-wide</h3>` + Object.keys(UPG).map((k) => {
    const u = upgradeInfo(S, k, rate);
    const pb = u.paybackMin != null ? ` · pays for itself in ~${u.paybackMin < 90 ? Math.max(1, Math.round(u.paybackMin)) + ' min' : Math.round(u.paybackMin / 60) + ' h'}` : '';
    return `<div class="card upg ${best?.key === k ? 'best' : ''}"><h3>${escapeXml(u.name)} <span class="muted">Lv ${u.level}/${u.max}</span>${best?.key === k && !u.maxed ? ' <span class="stamp">BEST DEAL</span>' : ''}</h3><div class="muted">${escapeXml(u.desc)}</div>
      ${u.maxed ? '<div class="muted">Maxed.</div>' : `<div class="upgfx">Now: <b>${escapeXml(u.now)}</b> → Next: <b>${escapeXml(u.next)}</b>${pb}</div>`}
      <button class="btn sm g" data-u="${k}" ${u.maxed || !u.affordable ? 'disabled' : ''}>${u.maxed ? 'Maxed' : (u.affordable ? 'Buy · ' : 'Need ') + fmt(u.cost)}</button></div>`;
  }).join('');
}

function questsHtml() {
  const active = Object.values(S.quests.quests || {}).filter((q) => ['assigned', 'in_progress', 'completed'].includes(q.status));
  return `<p class="muted">Sidequests use <b>real wall-clock time</b>. Assigned driver <b>and</b> car pause normal deliveries until done. A manual quest overrides shift/sleep until its fixed deadline; it does not pay ordinary delivery income. Claim parts once.</p>` +
      active.map((q) => {
        const left = q.endsAt ? Math.max(0, q.endsAt - gameNow()) : q.durationMs;
        const mins = Math.ceil(left / 60000);
        return `<div class="card"><h3>${q.meta?.title || 'Quest'} · ${q.status}</h3>
          <div class="muted">${faceFor(drv(+q.driverId) || {})} driver #${q.driverId} · car #${q.carId}<br>
          ${q.status === 'completed' ? 'Ready to collect' : `~${mins} min left (real time)`}<br>
          Reward: ${PT[q.rewardPart.k][0]} L${q.rewardPart.t + 1}</div>
          ${q.status === 'completed' ? `<button class="btn sm g" data-claim="${q.id}">Collect part</button>` : ''}</div>`;
      }).join('') +
      `<h3>Available</h3>` + questBoard.map((qb, i) => `<div class="card"><h3>${qb.title}</h3>
        <div class="muted">${Math.round(qb.durationMs / 60000)} min real · ${PT[qb.rewardPart.k][0]} L${qb.rewardPart.t + 1}</div>
        <label class="muted">Car+driver pair</label>
        <select id="qp${i}">${S.cars.filter((c) => c.status === 'ok' && c.drv && !c.disabled && !carOnSidequest(S.quests, c.id) && !driverOnSidequest(S.quests, c.drv) && drv(c.drv)).map((c) => `<option value="${c.id}:${c.drv}">${carLabel(c)} + ${drv(c.drv)?.name}</option>`).join('')}</select>
        <button class="btn sm g" data-startq="${i}" ${!S.cars.some((c) => canAssignQuestGame({ car: c, driver: drv(c.drv), questState: S.quests }).ok) ? 'disabled' : ''}>Assign</button></div>`).join('');
}
function crateQuickHtml() {
  const cost = crateCost(crateDay().bought);
  return `<button class="btn" data-crate="1" ${S.cash < cost || S.inv.indexOf(null) < 0 ? 'disabled' : ''}>🗑️ Dig crate · ${fmt(cost)}</button>`;
}
function stageButtonHtml(c) {
  const cost = stageCertCost(c), ms = stageShopMs(c, maintenanceSpeedMul(S));
  return `<button class="btn sm g" data-stage="${c.id}" ${S.cash < cost ? 'disabled' : ''}>⭐ Stage ${c.stage + 2} · ${fmt(cost)} · ${fmtDur(ms)} in shop</button>`;
}
function stageCardHtml(c) {
  return `<div class="card wo"><h3>${carLabel(c)} → Stage ${c.stage + 2} · ${escapeXml(STAGES[c.stage + 1].n)}</h3><div class="muted">Parts ready. Sal certifies it (cash) and keeps it in the shop for real time. Faster wrenches shorten the wait.</div>${stageButtonHtml(c)}</div>`;
}
function fmtDur(ms) {
  const m = Math.round(ms / 60000);
  if (m < 1) return Math.round(ms / 1000) + 's';
  if (m < 60) return m + 'm';
  const h = Math.floor(m / 60), r = m % 60;
  return h + 'h' + (r ? ' ' + r + 'm' : '');
}
function crateDay() { ensureEcon(S); const k = dayKey(gameNow()); if (S.econ.crates.day !== k) S.econ.crates = { day: k, bought: 0 }; return S.econ.crates; }
function crateCardHtml() {
  const cost = crateCost(crateDay().bought);
  return `<div class="card wo"><h3>🗑️ Junkyard parts crate</h3><div class="muted">A random L1 part (10% chance of L2) dug out of a dumpster behind a car wash. Price climbs with each crate today (${crateDay().bought} opened). Resets at midnight NY.</div>
    <button class="btn sm" data-crate="1" ${S.cash < cost || S.inv.indexOf(null) < 0 ? 'disabled' : ''}>Dig · ${fmt(cost)}</button></div>`;
}
function lotCardHtml() {
  const slots = garageSlots(S), used = liveCars().length, cost = slotCost(slots);
  return `<div class="card lot"><h3>🅿️ Garage lot · ${used}/${slots} spots</h3><div class="muted">Every car needs a spot. Spots get pricier as the neighbors get angrier. Max ${MAX_SLOTS}.</div>
    <button class="btn sm" data-slot="1" ${slots >= MAX_SLOTS || S.cash < cost ? 'disabled' : ''}>${slots >= MAX_SLOTS ? 'Lot maxed (zoning board crying)' : 'Pave another spot · ' + fmt(cost)}</button></div>`;
}
function carShopCardHtml(m, i) {
  const cost = carCost(i), unlocked = modelUnlocked(S, i), full = liveCars().length >= garageSlots(S);
  const wait = MODEL_DELIVERY_MS[i] || 0;
  const lock = unlocked ? '' : `<div class="muted">🔒 Needs shop Grade ${MODEL_UNLOCK_GRADE[i]}.</div>`;
  const why = !unlocked ? 'Locked' : full ? 'Lot full — pave a spot' : 'Buy · ' + fmt(cost);
  return `<div class="card car ${unlocked ? '' : 'locked'}"><h3><i class="swatch" style="background:${paintColor(S) || m[4]}"></i>${escapeXml(m[0])}</h3><div class="muted">~${fmt(m[3])}/trip gross · ${fmt(cost)}${wait ? ' · dealer wait ' + fmtDur(wait) : ' · drive it home today'}</div>${lock}
    <button class="btn sm g" data-buy="${i}" ${!unlocked || full || S.cash < cost ? 'disabled' : ''}>${why}</button></div>`;
}

function drvCard(d, mine) {
  const car = mine && S.cars.find((c) => c.drv === d.id);
  return `<div class="card"><h3>${personFace(d)} ${d.name} <span class="stars">${'★'.repeat(drvStars(d))}</span> ${onShift(d, gameNow()) ? '<span title="On shift now">🟢</span>' : '<span title="Off shift">🌙</span>'}</h3>
    <div class="muted">Fictional ID ${d.personId||'pending'} · ${driverStatus(d)}</div>
    ${isAiDriver(d.personId)?'<div class="muted">Selectable autonomous robot · trash-talks traffic · beep-boop enabled</div>':''}
    ${(()=>{const p=d.personId&&getCharacter(d.personId);return p?`<div class="muted">${escapeXml(p.personality.quirk)} ${escapeXml(p.personality.clue)}</div>`:''})()}
    ${d.skill?`<div class="muted">✨ ${escapeXml(d.skill.name)} — ${escapeXml(d.skill.desc)}</div>`:''}
    ${d.quirk?`<div class="muted">${escapeXml(d.quirk)}</div>`:''}
    ${mine&&car&&canDrive(car)?`<button class="btn sm g" data-drive="${car.id}" type="button">Drive it yourself</button>`:''}
    <span class="trait">⚡ Ability ${d.spd.toFixed(2)}× (obeys road limits)</span>
    <span class="trait">⚠️ Risk ${Math.round(d.risk * 100)}%</span>
    <span class="trait">💵 Cut ${d.cut}%</span>
    ${mine ? `<span class="trait">🚗 ${car ? carLabel(car) : 'benched'}</span>
      <button class="btn sm r" data-f="${d.id}" ${driverOnSidequest(S.quests, d.id) || carOnSidequest(S.quests, car?.id) ? 'disabled title="Unavailable until sidequest completes"' : ''}>Fire</button>${driverOnSidequest(S.quests, d.id) ? '<div class="muted">Sidequest reserved — Fire unlocks at completion.</div>' : ''}` :
      `<button class="btn sm g" data-h="${d.id}" ${S.cash < d.fee && !(S.tokens?.hireVouchers > 0) ? 'disabled' : ''}>${S.tokens?.hireVouchers > 0 ? 'Hire FREE (voucher)' : 'Hire · ' + fmt(d.fee)}</button>`}</div>`;
}

function resize() {
  const r = cv().getBoundingClientRect();
  DPR = Math.min(2, devicePixelRatio || 1);
  VW = r.width; VH = r.height;
  cv().width = VW * DPR; cv().height = VH * DPR;
  const m = mm();
  if (m) {
    const s = m.getBoundingClientRect();
    m.width = s.width * DPR; m.height = s.height * DPR;
  }
}

function zMin() { return isBigMap(MAP) ? 0.022 : 0.15; }
function zMax() { return 2.5; }
function clampZ(z) { return Math.max(zMin(), Math.min(zMax(), z)); }
function worldT() { return { s: 1, ox: 0, oy: 0 }; } // canvas is already in world metres
function worldView() {
  const halfW = (VW / 2) / cam.z, halfH = (VH / 2) / cam.z;
  return { minX: cam.x - halfW, maxX: cam.x + halfW, minY: cam.y - halfH, maxY: cam.y + halfH };
}

function draw() {
  const c = cx();
  c.setTransform(DPR, 0, 0, DPR, 0, 0);
  c.fillStyle = '#4faa4a';
  c.fillRect(0, 0, VW, VH);
  c.setTransform(DPR * cam.z, 0, 0, DPR * cam.z, DPR * (VW / 2 - cam.x * cam.z), DPR * (VH / 2 - cam.y * cam.z));
  const view = worldView();
  const pad = 80;
  const eids = roadIdsForZoom(edgesInAABB(EDGE_GRID, view.minX - pad, view.minY - pad, view.maxX + pad, view.maxY + pad), cam.z);
  // R8 / metro: colourful land, then roads. The metro pack draws lazy 2 km tiles instead of buildMapColor.
  if (cam.z < ROAD_CACHE_MAX_Z) drawRoadCache(c, view);
  else {
    drawLand(c, view, cam.z);
    drawRoads(c, MAP, eids, cam.z, ROAD_DECOR, view);
    drawMedians(c, MAP, view, cam.z);
  }
  drawPlaces(c, view, cam.z);
  drawPlanes(c, view, cam.z, gameNow());
  drawNeighborhoodLabels(c, MAP, view, cam.z);
  drawFlipsCorner(c, MAP, view, cam.z, gameNow());
  drawPeds(c, PEDS, cam.z);
  c.lineCap = 'butt';
  // traffic signals (wall-clock cycle) — small icons
  if (SIGNALS && cam.z > 0.3) {
    const now = gameNow(), seen = new Set();
    for (const ei of eids) {
      const e = MAP.edges[ei];
      for (const n of [e.a, e.b]) {
        if (seen.has(n) || !SIGNALS.set.has(n)) continue; seen.add(n);
        const p = MAP.nodes[n];
        const s0 = signalState(n, 0, now).state, s1 = signalState(n, 1, now).state;
        const col = (st) => st === 'green' ? '#2fe36b' : st === 'yellow' ? '#ffc72c' : '#ff3b3b';
        c.fillStyle = '#111'; c.fillRect(p.x - 4.5, p.y - 4.5, 9, 9);
        c.fillStyle = col(s0); c.beginPath(); c.arc(p.x - 2, p.y, 1.8, 0, 7); c.fill();
        c.fillStyle = col(s1); c.beginPath(); c.arc(p.x + 2, p.y, 1.8, 0, 7); c.fill();
      }
    }
  }
  drawSpeedSigns(c, ROAD_DECOR, view, cam.z);
  drawShields(c, ROAD_DECOR, view, cam.z);
  // POIs
  const pids = poisInAABB(POI_GRID, MAP.pois, view.minX - 40, view.minY - 40, view.maxX + 40, view.maxY + 40);
  for (const id of pids) drawPoi(c, MAP.pois[id], cam.z);
  // HQ marker
  const hq = MAP.nodes[MAP.hq];
  c.fillStyle = '#7b2ff7'; c.beginPath(); c.arc(hq.x, hq.y, 14, 0, 7); c.fill();
  c.fillStyle = '#ffd23f'; c.font = 'bold 11px Arial'; c.textAlign = 'center'; c.fillText('HQ', hq.x, hq.y + 1);
  // ambient traffic cars (viewport + margin only); bridge traffic draws over the street below
  const ambDraw = AMB.cars.map((a) => ({ a, g: carGrade(MAP, a) })).sort((x, y) => x.g - y.g);
  for (const { a } of ambDraw) {
    const p = ambientPose(MAP, a);
    if (p.x < view.minX - 30 || p.x > view.maxX + 30 || p.y < view.minY - 30 || p.y > view.maxY + 30) continue;
    const crashed = a.crash && a.crash.until > gameNow();
    const wob = crashed ? Math.sin(performance.now() / 70) * 0.08 * Math.max(0, 1 - (gameNow() - (a.crash.at || 0)) / 1500) : 0;
    drawCarSprite(c, { x: p.x, y: p.y, ang: p.ang + wob, kind: a.kind, color: a.color, alpha: a.alpha, scale: AMB_SCALE, braking: a.braking || crashed });
    if (crashed) drawSmoke(c, p.x, p.y, gameNow() - (a.crash.at || 0), a.id);
  }
  drawCrashPopups(c, view);
  // fleet
  const livery = paintColor(S);
  const turboNow = (activeTurbo(S, gameNow())?.mult) || 0;
  for (const car of S.cars) {
    if (car.status === 'totaled') continue;
    ensureCarPos(car);
    if (car.x < view.minX - 40 || car.x > view.maxX + 40 || car.y < view.minY - 40 || car.y > view.maxY + 40) {
      // still drawn if following
      if (followId && car.drv === followId) {} else if (car.status === 'impounded') continue;
      else if (!isCarEarning(car) && car.status === 'ok') { /* park offscreen ok */ }
    }
    const moving = car.status === 'ok' && !!car.wp?.length && isCarEarning(car) && !(car.redUntil > gameNow());
    // player cars get a soft glow ring so they read against traffic
    const fp = fleetPose(car);
    c.fillStyle = 'rgba(255,199,44,.18)'; c.beginPath(); c.arc(fp.x, fp.y, 12, 0, 7); c.fill();
    drawCarSprite(c, { x: fp.x, y: fp.y, ang: car.ang || 0, kind: PLAYER_KINDS[car.m] || 'sedan', color: livery || MODELS[car.m][4], scale: FLEET_SCALE, stage: car.stage, servicing: car.status === 'servicing', impounded: car.status === 'impounded', turbo: moving ? turboNow : 0, moving, clock: performance.now(), braking: car.redUntil > gameNow() });
    if (car.crashUntil > gameNow()) drawSmoke(c, fp.x, fp.y, gameNow() - (car.crashAt || 0), car.id + 999);
    if (car.carry) { c.font = '14px serif'; c.fillText(STAGES[car.stage].ic, fp.x, fp.y - 12); }
  }
  for (const d of S.drops) {
    c.fillStyle = '#ffd23f88'; c.beginPath(); c.arc(d.x, d.y, 14, 0, 7); c.fill();
    c.font = '16px serif'; c.fillText(PT[d.k][0], d.x, d.y + 1);
  }
  for (const f of floats) {
    c.globalAlpha = Math.max(0, 1 - f.a);
    c.fillStyle = '#7dff9b'; c.font = 'bold 14px Arial';
    c.fillText(f.txt, f.x, f.y - f.a * 30);
  }
  c.globalAlpha = 1;
  // GPS refresh is throttled separately from the main map.
}

// ---- R8 fleet lane placement, crash smoke and popups (visual only; sim positions untouched)
const FLEET_SCALE = 0.65, FLEET_VIS = new WeakMap(); // R8.1: 0.8 → 0.65 so the fleet fits a lane
function fleetLane(car) {
  const ei = car.edgePath?.[car.pathI], e = MAP.edges[ei];
  if (!e || !car.wp?.length) return null;
  const dir = car.path?.[car.pathI] === e.b ? -1 : 1; // path[pathI] is the node we left: leaving b = travelling b→a
  const n = lanesFor(e, dir) || lanesFor(e, -dir) || 1;
  const A = MAP.nodes[dir === 1 ? e.a : e.b], B = MAP.nodes[dir === 1 ? e.b : e.a];
  const L = Math.hypot(B.x - A.x, B.y - A.y) || 1;
  const s = Math.max(0, Math.min(L, Math.hypot(car.x - A.x, car.y - A.y)));
  return { ei, dir: lanesFor(e, dir) ? dir : -dir, lane: n - 1, s, A, B, e };
}
function fleetPose(car) {
  const fl = fleetLane(car);
  let ox = 0, oy = 0;
  if (fl && lanesFor(fl.e, fl.dir)) {
    const nrm = rightNormal(fl.A.x, fl.A.y, fl.B.x, fl.B.y), off = laneOffset(fl.e, fl.dir, fl.lane);
    ox = nrm.x * off; oy = nrm.y * off;
  }
  // smooth the lane offset so turns and lane-count changes never snap
  let v = FLEET_VIS.get(car); if (!v) FLEET_VIS.set(car, (v = { ox, oy }));
  const k = 0.18; v.ox += (ox - v.ox) * k; v.oy += (oy - v.oy) * k;
  return { x: car.x + v.ox, y: car.y + v.oy };
}
function fleetObstacles() {
  const out = [];
  for (const car of S.cars) {
    if (car.status !== 'ok' || !isCarEarning(car)) continue;
    const fl = fleetLane(car); if (!fl) continue;
    // R8.1: the real drawn body (pose + sprite size) so ambient cars never drive through a fleet car
    const vis = FLEET_VIS.get(car), fp = { x: car.x + (vis?.ox || 0), y: car.y + (vis?.oy || 0) }, [len, wid] = carDims(PLAYER_KINDS[car.m] || 'sedan', FLEET_SCALE);
    out.push({ edge: fl.ei, dir: fl.dir, s: fl.s, len, wid, x: fp.x, y: fp.y, ang: car.ang || 0, v: car.redUntil > gameNow() ? 0 : (car.travel?.speedMps || 8) });
  }
  return out;
}
function drawSmoke(c, x, y, age, seed) {
  if (age < 1200) { // impact flash
    const k = 1 - age / 1200;
    c.fillStyle = `rgba(255,214,64,${(0.7 * k).toFixed(3)})`;
    c.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 4 : 10 * (0.6 + 0.4 * k); const a = (i / 10) * Math.PI * 2; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } c.closePath(); c.fill();
  }
  for (let i = 0; i < 6; i++) {
    const t = ((age / 1000) * 0.55 + i / 6 + ((seed * 0.137) % 1)) % 1;
    const r = 3 + t * 9, a = 0.6 * (1 - t);
    c.fillStyle = `rgba(205,205,205,${a.toFixed(3)})`;
    c.beginPath(); c.arc(x + Math.sin(i * 2.1 + seed) * 3 + t * 4, y - 3 - t * 16, r, 0, 7); c.fill();
  }
}
function drawCrashPopups(c, view) {
  const now = gameNow();
  AMB.popups = (AMB.popups || []).filter((p) => p.until > now);
  for (const p of AMB.popups) {
    if (p.x < view.minX || p.x > view.maxX || p.y < view.minY || p.y > view.maxY) continue;
    const t = (now - p.at) / Math.max(1, p.until - p.at), alpha = t > 0.85 ? (1 - t) / 0.15 : Math.min(1, t * 8);
    const s = 1 / cam.z;
    c.save(); c.font = 'bold 11px Arial'; c.textAlign = 'center';
    const lines = wrapText(c, '💥 ' + p.text, Math.min(190, VW - 40));
    const w = Math.max(...lines.map((l) => c.measureText(l).width)) + 14, h = lines.length * 14 + 8;
    // keep the bubble on screen even when the crash is near the edge
    const bx = Math.max(view.minX + (w / 2 + 8) * s, Math.min(view.maxX - (w / 2 + 8) * s, p.x));
    const by = Math.max(view.minY + (h + 12) * s, p.y - 14 * s - t * 8);
    c.globalAlpha = Math.max(0, alpha); c.translate(bx, by); c.scale(s, s);
    c.fillStyle = '#fff8e1'; c.strokeStyle = '#d84315'; c.lineWidth = 2;
    c.beginPath(); c.roundRect ? c.roundRect(-w / 2, -h, w, h, 7) : c.rect(-w / 2, -h, w, h); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(-5, 0); c.lineTo(0, 7); c.lineTo(5, 0); c.fill();
    c.fillStyle = '#3e2723'; lines.forEach((l, i) => c.fillText(l, 0, -h + 17 + i * 14));
    c.restore();
  }
}
function wrapText(c, text, maxW) {
  const out = []; let line = '';
  for (const w of text.split(' ')) { const t = line ? line + ' ' + w : w; if (c.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
  if (line) out.push(line); return out.slice(0, 4);
}
function fleetCrashCheck(c) {
  const t = c.trip; if (!t || t.crashDone) return;
  if (t.crash === undefined) t.crash = fleetCrashPlan(t.id);
  if (!t.crash || t.distanceM < t.crash.atM) return;
  t.crashDone = true;
  const at = worldAt ?? gameNow(), d = drv(c.drv);
  c.redUntil = Math.max(c.redUntil || 0, at + t.crash.delayMs); // persisted hold → offline-exact
  c.crashAt = at; c.crashUntil = at + Math.min(t.crash.delayMs, 25000);
  if (Number.isFinite(t.expectedAt)) t.expectedAt += t.crash.delayMs; // the delay is never billed to the customer
  const rec = fleetCrashReport(S, { tripId: t.id, driver: d ? { id: d.id, personId: d.personId, name: d.name } : null, at });
  if (rec) addLog('💥 ' + rec.name + ': fender-bender, back in ' + Math.round(t.crash.delayMs / 1000) + 's');
}

// Zoomed out, the road layer is static (no lane paint), so draw it once into a bitmap covering
// view + 25% margin and reuse it while panning; rebuilt when the zoom moves > 15% or we leave it.
const ROAD_CACHE_MAX_Z = 0.65;
const OVERVIEW_HW = new Set(['motorway', 'trunk', 'primary', 'motorway_link', 'trunk_link', 'primary_link']);
/** Below 0.03 px/m the metro pack draws overview land + arterials only (a full edge scan is too heavy). */
function roadIdsForZoom(ids, z) {
  if (!isBigMap(MAP) || z >= 0.03) return ids;
  return ids.filter((i) => OVERVIEW_HW.has(MAP.edges[i].hw));
}
let roadCache = null;
function drawRoadCache(c, view) {
  const z = cam.z, vw = view.maxX - view.minX, vh = view.maxY - view.minY;
  const rc = roadCache;
  const ok = rc && z / rc.z > 0.87 && z / rc.z < 1.15 && view.minX >= rc.minX && view.maxX <= rc.minX + rc.ww && view.minY >= rc.minY && view.maxY <= rc.minY + rc.wh;
  if (!ok) {
    const m = 0.25, minX = view.minX - vw * m, minY = view.minY - vh * m, ww = vw * (1 + 2 * m), wh = vh * (1 + 2 * m);
    const res = z * Math.min(DPR, 1.5);
    const cvs = rc?.cvs || document.createElement('canvas');
    cvs.width = Math.ceil(ww * res); cvs.height = Math.ceil(wh * res);
    const g = cvs.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cvs.width, cvs.height);
    g.setTransform(res, 0, 0, res, -minX * res, -minY * res);
    const cacheView = { minX, minY, maxX: minX + ww, maxY: minY + wh };
    drawLand(g, cacheView, z);
    const ids = roadIdsForZoom(edgesInAABB(EDGE_GRID, minX - 40, minY - 40, minX + ww + 40, minY + wh + 40), z);
    drawRoads(g, MAP, ids, z, ROAD_DECOR, cacheView);
    drawMedians(g, MAP, cacheView, z);
    roadCache = { cvs, z, minX, minY, ww, wh };
  }
  c.drawImage(roadCache.cvs, roadCache.minX, roadCache.minY, roadCache.ww, roadCache.wh);
}

function driverCenters() {
  const out = [];
  for (const c of S.cars) {
    if (!c.drv || !isCarEarning(c)) continue;
    ensureCarPos(c);
    out.push({ x: c.x, y: c.y, id: c.drv });
  }
  return out;
}

// R8.1: ambient traffic gets its own smooth congestion (the fleet's per-edge congAt stays for pay/timing):
// free-flowing by default, a touch heavier on arterials in rush hour, nothing on Bills days.
function ambCongAt(ei) {
  const now = gameNow(); if (billsActive(S.bills, now)) return 0;
  return rushFactor(now) < .8 && rank(MAP.edges[ei]) >= 4 ? 1 : 0;
}
let AMB_MAJOR = false; // zoomed-out "major roads only" mode, with hysteresis so it never flickers
function stepTraffic(dt) {
  const view = worldView(), box = viewBox(view, VIEW_MARGIN_M / Math.max(0.3, cam.z));
  const edgeIds = billsTrafficClear ? [] : edgesInAABB(EDGE_GRID, box.minX, box.minY, box.maxX, box.maxY);
  // Too zoomed out = too many edges: thin to major roads so phones stay smooth. Cars on the dropped
  // streets fade out (never pop); the mode only flips back well below the threshold.
  if (edgeIds.length > 1700) AMB_MAJOR = true; else if (edgeIds.length < 1300) AMB_MAJOR = false;
  const ids = AMB_MAJOR ? edgeIds.filter((ei) => rank(MAP.edges[ei]) >= 5) : edgeIds;
  // Traffic runs on the same clock as the fleet (2× base, turbo included).
  stepAmbient(AMB, MAP, ADJ, dt, { box, view, edgeIds: ids, congestionAt: ambCongAt, signals: SIGNALS, now: gameNow(), clear: billsTrafficClear, timeScale: speedScaleAt(S, gameNow()), obstacles: fleetObstacles() });
  const pedCars = [
    ...AMB.cars.filter((a) => !a.out).map((a) => { const p = ambientPose(MAP, a); return { id: 'a' + a.id, x: p.x, y: p.y, ang: p.ang, len: a.len || 5, wid: a.wid || 2 }; }),
    ...fleetObstacles().map((o, i) => ({ id: 'f' + i, x: o.x, y: o.y, ang: o.ang, len: o.len, wid: o.wid })),
  ];
  if (DRIVE) pedCars.push({ id: 'drive', x: DRIVE.x, y: DRIVE.y, ang: DRIVE.ang, len: 4.6, wid: 1.8 });
  stepPeds(PEDS, MAP, dt, { box, edgeIds: ids.filter((ei) => { const e = MAP.edges[ei]; return e && rank(e) <= 4; }), now: gameNow(), obstacles: pedCars });
}
function rebuildAmbient() { AMB = createAmbient(); PEDS = createPeds(); }

let gpsAcc = 0, ambAcc = 0;
const gpsLayers = new WeakMap();
function drawGps(force = false) {
  const canvas = mm(); if (!canvas) return;
  const { w, h, dpr } = sizeGpsCanvas(canvas, devicePixelRatio || 1);
  const fit = fitCity(MAP.bounds, w, h, gpsExpanded ? 24 : 6, gpsExpanded ? 54 : 0, gpsExpanded ? 42 : 0);
  const { scale: s, ox, oy } = fit;
  const g = canvas.getContext('2d');
  const key = `${canvas.width}:${canvas.height}:${gpsExpanded}`;
  let layer = gpsLayers.get(canvas);
  if (!layer || layer.key !== key) {
    const image = document.createElement('canvas'); image.width = canvas.width; image.height = canvas.height;
    const bg = image.getContext('2d'); bg.setTransform(dpr, 0, 0, dpr, 0, 0);
    bg.fillStyle = '#4faa4a'; bg.fillRect(0, 0, w, h);
    drawCityRoads(bg, MAP, fit, null, gpsExpanded); // city roads only; no per-edge traffic scan
    layer = { key, image }; gpsLayers.set(canvas, layer);
  }
  g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(layer.image, 0, 0);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  // R7: no congestion line overlays on the GPS either; traffic is cars on the main map.
  for (const c of S.cars) {
    if (c.status === 'totaled') continue;
    ensureCarPos(c); g.fillStyle = MODELS[c.m][4];
    g.beginPath(); g.arc(c.x * s + ox, c.y * s + oy, gpsExpanded ? 4 : 2.5, 0, 7); g.fill();
  }
  if (gpsExpanded) {
    $('gpsDrivers').innerHTML = S.drivers.map((d) => {
      const car = S.cars.find(c => c.drv === d.id && c.status !== 'totaled');
      if (!car) return '';
      ensureCarPos(car);
      const left = Math.max(18, Math.min(w - 18, car.x * s + ox));
      const top = Math.max(58, Math.min(h - 50, car.y * s + oy));
      return `<button type="button" aria-label="Follow ${d.name}" class="gpsBubble" data-follow="${d.id}" style="left:${left}px;top:${top}px">${personFace(d)}</button>`;
    }).join('');
  } else $('gpsDrivers').innerHTML = '';
  const v = worldView();
  g.strokeStyle = '#8de6ff'; g.lineWidth = 1;
  g.strokeRect(v.minX * s + ox, v.minY * s + oy, (v.maxX - v.minX) * s, (v.maxY - v.minY) * s);
}

function syncBillsTraffic(now) {
  const next = billsActive(S.bills, now);
  if (next !== billsTrafficClear) {
    billsTrafficClear = next;
    if (next && running) phoneMsg('bills-' + dayKey(now), 'bills', 'BILLS ARE ON. Food profit is 2×, the roads are empty, everybody’s at a bar. GO GO GO. (Uncle Ray is crying already.)', PRIO.urgent, { kind: 'ok', label: '🏈 Let’s go Buffalo' }, { ttlMs: 3 * 3600e3, cooldownMs: 6 * 3600e3 });
    pathCache.clear(); gpsAcc = 1;
    rebuildAmbient();
  }
}
/**
 * R7: offline catch-up in time slices (15 wall-minutes of game time per call, ~250 ms of
 * compute per animation frame) so a long absence — or a 24h ×25 turbo — never freezes
 * the tab. Same deterministic segments as one big call; the loading screen shows progress.
 */
const CATCHUP_SLICE_MS = 15 * 60e3, CATCHUP_FRAME_BUDGET_MS = 250;
async function catchUpInSlices() {
  const target = gameNow();
  ensureRuntime(S, target);
  const from = S.runtime.at;
  if (!(target - from > CATCHUP_SLICE_MS)) { applyRuntimeProgress(target, { offline: true }); return; }
  const el = $('loading');
  while (S.runtime.at < target) {
    const t0 = performance.now();
    while (S.runtime.at < target && performance.now() - t0 < CATCHUP_FRAME_BUDGET_MS) {
      const before = S.runtime.at;
      applyRuntimeProgress(Math.min(target, S.runtime.at + CATCHUP_SLICE_MS), { offline: true });
      if (!(S.runtime.at > before)) { S.runtime.at = target; break; } // never spin
    }
    const pct = Math.min(100, Math.round(((S.runtime.at - from) / (target - from)) * 100));
    if (el) el.textContent = `Catching up on ${fmtDur(target - from)} of Buffalo chaos… ${pct}% (Sal is counting receipts with his thumbs)`;
    await new Promise((r) => setTimeout(r, 0));
  }
}
function applyRuntimeProgress(now,{offline=false}={}) {
  if(worldAdvancing)return {advancedMs:0,segments:0};
  worldAdvancing=true;let result;
  try{result=advanceRealWorld(S,now,{offline,move:moveCar,tick:updateQuests,setClock:t=>{worldAt=t;}});}
  finally{worldAt=null;worldOffline=false;worldAdvancing=false;}
  const finished=tickService(S,now);
  for(const c of finished){ if(c.drv && c.status==='ok') plan(c); }
  if(!offline){
    const rec=S.reports?.items?.[0];
    if(rec && rec.at===now && !rec._toasted){ rec._toasted=true; toast(`${rec.name}: ${rec.text}`); if(tab==='disputes') renderSheet(); refreshNav(); }
  }
  if(worldAssignPending){worldAssignPending=false;assign();}
  if(worldNeedsSave||(offline&&result.advancedMs>0)||finished.length){worldNeedsSave=false;save();}
  return result;
}

async function refreshBillsStatus() {
  if (billsRefreshBusy || document.hidden) return;
  billsRefreshBusy = true;
  nextBillsPollAt = gameNow() + BILLS_POLL_MS;
  try {
    const reports = await readBillsPage();
    const now = gameNow();
    // Finish the OLD observed schedule first; new observations never back-pay.
    applyRuntimeProgress(now,{offline:!!document.hidden});
    S.bills = observeBillsPage(S.bills, reports, now);
    syncBillsTraffic(now); updateQuests(now); save(); hud();
  } catch (_) { /* Expiry restores baseline; never assume a game from kickoff/time. */ }
  finally { billsRefreshBusy = false; }
}

function step(dt) {
  S.st.play += dt;
  const now = gameNow();
  // Integrate event start/end AND quest boundaries, including long frame gaps.
  applyRuntimeProgress(now);
  maybeAiBeeps(now);
  stepR7(now);
  updateQuests(now);
  syncBillsTraffic(now);
  if (now >= nextBillsPollAt) void refreshBillsStatus();
  // Routes and payouts already advanced by the shared real-clock runtime above.
  // follow cam
  if (DRIVE && !DRIVE.finished) {
    const car = S.cars.find((c) => c.id === DRIVE.carId);
    if (car) {
      const ev = stepPlayerDrive(car, dt);
      cam.x += (DRIVE.x - cam.x) * Math.min(1, dt * 6);
      cam.y += (DRIVE.y - cam.y) * Math.min(1, dt * 6);
      for (const e of ev) {
        if (e.kind === 'honk') sfx(S, 'horn');
        else if (e.kind === 'squeak' || e.kind === 'skid') sfx(S, 'squeak');
        else if (e.kind === 'bump') sfx(S, 'bump');
        if (e.text) { toast(e.text); floats.push({ x: DRIVE.x, y: DRIVE.y - 8, txt: e.text, a: 0 }); }
      }
      updateDriveHud();
    }
  } else if (followId) {
    const car = S.cars.find((c) => c.drv === followId);
    if (car) { ensureCarPos(car); cam.x += (car.x - cam.x) * Math.min(1, dt * 4); cam.y += (car.y - cam.y) * Math.min(1, dt * 4); }
  }
  for (let i = S.drops.length - 1; i >= 0; i--) {
    S.drops[i].age += dt;
    if (S.drops[i].age > 40) S.drops.splice(i, 1);
  }
  floats.forEach((f) => (f.a += dt));
  floats = floats.filter((f) => f.a < 1);
  stepTraffic(dt); // continuous per-frame integration; no periodic respawn
  ensureBigmapTiles(worldView());
  maybePlaneCall(gameNow());
  const flipEv = stepFlipsCorner(S, S.cars, gameNow(), MAP);
  for (const ev of flipEv) {
    sfx(S, 'horn');
    toast(ev.text);
    floats.push({ x: ev.x, y: ev.y - 8, txt: ev.text, a: 0 });
  }
  if (gameNow() > S.appsAt) { rollApps(); if (tab === 'drivers') renderSheet(); }
  // auto recover timer display only — player must pay
}

let r7Acc = 0, lastReportSeen = null;
function stepR7(now) {
  if (performance.now() - r7Acc < 1000) return;
  r7Acc = performance.now();
  phoneTick(now);
  const r = tickEvents(S, now, { ratePerMin: rateNow(), hasFleet: S.cars.some((c) => c.drv) });
  if (r) {
    sfx(S, 'event');
    if (r.xp) passXp(r.xp);
    ensureReports(S, now);
    const cashTxt = r.cash ? ` (${r.cash > 0 ? '+' : '−'}${fmt(Math.abs(r.cash))})` : '';
    const payTxt = r.def.payMul !== 1 ? ` · trip pay ×${r.def.payMul} for ${r.def.mins} min` : '';
    S.reports.items.unshift({ id: 'evt-' + S.events.seq, at: now, kind: 'event', name: r.def.title, text: r.def.text + cashTxt + payTxt, unread: true });
    S.reports.items = S.reports.items.slice(0, 50); S.reports.unread = (S.reports.unread || 0) + 1;
    if (r.def.payMul > 1) phoneMsg('evt-' + S.events.seq, 'city', `🔥 ${r.def.title}: ${r.def.text}${payTxt}`, PRIO.urgent, { kind: 'ok', label: '🔥 Let’s go' }, { ttlMs: (r.def.mins || 10) * 60e3, cooldownMs: 0 });
    else if (r.cash < 0) phoneMsg('evt-' + S.events.seq, 'city', `${r.def.title}: ${r.def.text}${cashTxt}`, PRIO.urgent, { kind: 'ok', label: '😩 Fine. FINE.' }, { ttlMs: 30 * 60e3, cooldownMs: 0 });
    else toast(`📣 ${r.def.title}${cashTxt}${payTxt}`);
    refreshNav(); save();
  }
  // Ring for fresh driver call-ins (ocean "am lost" too).
  const top = S.reports?.items?.[0];
  if (top && top.id !== lastReportSeen) {
    if (lastReportSeen !== null && top.kind !== 'event') sfx(S, isAiDriver(top.personId) ? 'robot' : 'callin');
    lastReportSeen = top.id;
  }
  // Shop jobs that finished (stage certification / dealer delivery) — even inside catch-up.
  let finishedAny = false;
  for (const c of S.cars) {
    if (!c.finishedReason) continue;
    if (c.finishedReason === 'stage') { toast(`⭐ ${carLabel(c)} is certified Stage ${c.stage + 1} · ${STAGES[c.stage].n}. Sal is crying. Happy tears. Probably.`); sfx(S, 'tierUp'); }
    else if (c.finishedReason === 'dealer') { toast(`🚚 ${carLabel(c)} finally arrived. Sal says the dent was “already there.”`); sfx(S, 'horn'); }
    delete c.finishedReason; finishedAny = true;
  }
  if (finishedAny) { assign(); checkMiles(); save(); if (tab === 'fleet' || tab === 'parts') renderSheet(); }
  pruneTurbos(S, (S.runtime?.at || now) - 60000);
  document.body.classList.toggle('turbo-on', !!activeTurbo(S, now));
  // Boost expiry ping.
  const b = S.econ?.activeBoost;
  if (b && now >= b.until && !b.endedToast) { b.endedToast = true; toast(`⏱️ ${BOOSTS[b.id]?.name || 'Boost'} wore off. Drivers crashing (emotionally).`); save(); }
}

function loop(ts) {
  if (!running) { requestAnimationFrame(loop); return; }
  if (document.hidden) { last = ts; requestAnimationFrame(loop); return; }
  const dt = Math.min(0.25, (ts - (last || ts)) / 1000);
  last = ts;
  step(dt);
  draw();
  gpsAcc += dt;
  const need = gpsExpanded ? 0.15 : 1;
  if (gpsAcc >= need) { gpsAcc = 0; drawGps(); }
  if ((ts / 300 | 0) !== ((ts - dt * 1000) / 300 | 0)) hud();
  if ((ts / 5000 | 0) !== ((ts - dt * 1000) / 5000 | 0)) save();
  requestAnimationFrame(loop);
}

function turboFlash(mult) {
  const el = $('turboFx'); if (!el) return;
  el.dataset.mult = String(mult); el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
  el.querySelector('b').textContent = `TURBO ×${mult}`;
}
function checkGoalsQuiet() {
  const done = checkGoals(S, { addXp: (xp) => addPassXp(S, xp, gameNow()) });
  for (const d of done) earnTokens(S, TOKEN_EARN.goal, 'goal-' + d.goal.id, d.goal.title);
  if (done.length) setTimeout(() => toast(`🏆 Goal back-pay: ${done.length} goal${done.length > 1 ? 's' : ''} you already earned just paid out.`), 1500);
}
function handleR7Click(D) {
  const now = gameNow();
  const grant = (rw) => grantReward(S, rw, { addXp: passXp });
  if (D.crate) {
    const day = crateDay(), cost = crateCost(day.bought), slot = S.inv.indexOf(null);
    if (slot < 0) { toast('Parts bin full'); return true; }
    if (S.cash < cost) return true;
    S.cash -= cost; S.econ.spent += cost; day.bought++; S.st.cratesOpened = (S.st.cratesOpened || 0) + 1;
    const part = { k: PTK[(Math.random() * 4) | 0], t: Math.random() < 0.1 ? 1 : 0 };
    S.inv[slot] = part; S.best = Math.max(S.best || 0, part.t); track('crate', 1); sfx(S, 'wrench');
    toast(`🗑️ Found a level ${part.t + 1} ${PT[part.k][1]}. Also a raccoon. The raccoon stays.`);
    checkMiles(); save(); renderSheet(); hud(); return true;
  }
  if (D.slot) {
    const slots = garageSlots(S), cost = slotCost(slots);
    if (slots >= MAX_SLOTS || S.cash < cost) return true;
    S.cash -= cost; S.econ.spent += cost; S.econ.slots = slots + 1; track('upgrade', 1); sfx(S, 'upgrade');
    toast(`🅿️ Spot #${slots + 1} paved. Your neighbor called the city. The city laughed.`);
    save(); renderSheet(); hud(); return true;
  }
  if (D.checkin) {
    const r = checkIn(S, now);
    if (r.ok) { const wk = r.streak % 7 === 0 && earnTokens(S, TOKEN_EARN.checkInWeek, 'streak-' + dayKey(now), '7-day streak').ok; if (r.after > r.before) sfx(S, 'tierUp'); else sfx(S, 'cash'); toast(`⏰ Clocked in · ${r.streak}-day streak · +${r.xp} XP${wk ? ` · +${TOKEN_EARN.checkInWeek} 🔥 tokens` : ''}`); }
    else { sfx(S, 'error'); toast(r.error); }
    save(); renderSheet(); hud(); refreshNav(); return true;
  }
  if (D.task) {
    const r = claimTask(S, D.task, now, { fleet: liveCars().length, ratePerMin: rateNow() });
    if (r.ok) { const weekly = String(D.task).startsWith('w-'); const tk = weekly ? TOKEN_EARN.weeklyTask : TOKEN_EARN.dailyTask; earnTokens(S, tk, `task-${weekly ? S.pass.weekly.key : S.pass.daily.key}-${D.task}`, 'task'); sfx(S, r.after > r.before ? 'tierUp' : 'goal'); toast(`✅ Task done · +${r.xp} XP · +${tk} 🔥${r.after > r.before ? ` · Tier ${r.after}!` : ''}`); }
    else { sfx(S, 'error'); toast(r.error); }
    save(); renderSheet(); hud(); refreshNav(); return true;
  }
  if (D.tier) {
    const r = claimTier(S, +D.tier, now, { ratePerMin: rateNow(), grant });
    if (r.ok) { earnTokens(S, TOKEN_EARN.passTier, `tier-${S.pass.seasonId}-${r.tier}`, 'pass tier'); sfx(S, 'tierUp'); toast(`🥯 Tier ${r.tier}: ${r.summary} · +${TOKEN_EARN.passTier} 🔥`); } else { sfx(S, 'error'); toast(r.error); }
    checkMiles(); save(); renderSheet(); hud(); refreshNav(); return true;
  }
  if (D.schmear) {
    const r = claimBonusSchmear(S, now, { ratePerMin: rateNow(), grant });
    if (r.ok) { sfx(S, 'bigCash'); toast(`🥯 Bonus schmear: ${r.summary}`); } else toast(r.error);
    save(); renderSheet(); hud(); refreshNav(); return true;
  }
  if (D.boost) {
    const r = activateBoost(S, D.boost, now);
    if (r.ok) { sfx(S, 'upgrade'); track('boost', 1); toast(`⚡ ${r.def.name}: ${r.def.joke}`); } else { sfx(S, 'error'); toast(r.error); }
    save(); renderSheet(); hud(); return true;
  }
  if (D.pack) {
    const T = ensureTokens(S);
    const r = openPack(S, D.pack, `pack-${T.rolls + 1}-${T.seed}`);
    if (!r.ok) { sfx(S, 'error'); toast(r.error); return true; }
    const bits = applyPackReward(S, r.reward);
    if (Number.isInteger(r.reward.car)) {
      if (liveCars().length >= garageSlots(S)) S.econ.slots = Math.min(MAX_SLOTS, garageSlots(S) + 1);
      if (liveCars().length < garageSlots(S)) {
        const car = newCar(r.reward.car); S.cars.push(car); S.st.carsBought = (S.st.carsBought || 0) + 1; assign(); bits.push(`free ${MODELS[r.reward.car][0]}`);
        if (r.reward.car === 8) phoneMsg('roadstar', 'deb', roadstarLine(S.nid), PRIO.nudge, { kind: 'ok', label: '🚀 Whoa' }, { cooldownMs: 0 });
      }
      else { earnTokens(S, r.pack.cost, null, 'lot maxed refund'); bits.push('lot maxed → tokens refunded'); }
    }
    sfx(S, ['epic', 'legendary'].includes(r.entry.rarity) ? 'tierUp' : 'bigCash');
    S.lastPack = { packId: r.pack.id, label: r.entry.label, rarity: r.entry.rarity, bits };
    toast(`🎁 ${r.pack.name}: ${r.entry.rarity.toUpperCase()} — ${bits.join(' · ')}`);
    checkMiles(); save(); renderSheet(); hud(); return true;
  }
  if (D.bundle) { requestServerVerifiedPurchase(D.bundle).then((r) => toast(r.error || 'Coming soon.')); return true; }
  if (D.opentokens) { tab = 'tokens'; refreshNav(); renderSheet(); $('sheet').classList.add('open'); return true; }
  if (D.buyturbo) {
    const T = ensureTokens(S);
    const r = buyTurboWithTokens(S, D.buyturbo, `turbo-${T.spent}-${T.seed}-${D.buyturbo}`);
    if (r.ok) { sfx(S, 'bigCash'); toast(`🔥 ${r.def.name} added to your Locker (Pass tab).`); } else { sfx(S, 'error'); toast(r.error); }
    save(); renderSheet(); hud(); return true;
  }
  if (D.turbo) {
    applyRuntimeProgress(now); // settle time at the old speed before the scale changes
    const r = activateTurbo(S, D.turbo, gameNow());
    if (r.ok) {
      sfx(S, 'turbo'); turboFlash(r.def.mult);
      const line = TURBO_REACTIONS[(S.econ.turbos.length + (S.nid || 0)) % TURBO_REACTIONS.length];
      toast(`🔥 TURBO ×${r.def.mult}! ${line}${r.effective > r.def.mult ? ` (a ×${r.effective} turbo is already running — highest wins)` : ''}`);
    } else { sfx(S, 'error'); toast(r.error); }
    save(); renderSheet(); hud(); return true;
  }
  if (D.cosmetic) {
    const r = equipCosmetic(S, D.cosmetic);
    if (r.ok) { sfx(S, 'tap'); toast(r.def.kind === 'paint' ? (S.cosmetics.paint ? `🎨 Fleet repainted: ${r.def.name}` : '🎨 Back to factory colors (rust)') : (S.cosmetics.title ? `🏷️ You are now “${r.def.name}”` : '🏷️ Title removed. Just a regular hustler.')); }
    save(); renderSheet(); hud(); return true;
  }
  return false;
}


// ---------------------------------------------------------------- 0.8.0 one-tap actions
function hireApp(a, opts = {}) {
  if (!a) return false;
  const firstHire = (S.st.hires || 0) === 0 && (S.drivers || []).length === 0;
  if (!opts.interviewed && !firstHire) { openInterview(a); return false; }
  if (!a.skill) {
    const used = (S.drivers || []).map((d) => d.skill?.id).filter(Boolean);
    applyInterview(a, rollInterview(S.nid || 1, a.personId || a.id, used), opts.answers || []);
  }
  const vouch = ensureTokens(S).hireVouchers > 0;
  if (!a || (!vouch && S.cash < a.fee)) { if (a) { sfx(S, 'error'); toast(`Need ${fmt(a.fee)} to hire ${a.name}.`); } return false; }
  if (activeCustomerIds(S).has(a.personId) || hiredPeople(S).has(a.personId)) { toast('Already hired or on an active delivery — try another applicant'); return false; }
  applyRuntimeProgress(gameNow());
  if (vouch) { S.tokens.hireVouchers--; toast('🎟️ Cousin Vinny voucher used — hire is free. Vinny “knows a guy.”'); } else S.cash -= a.fee;
  S.drivers.push(a); S.apps = S.apps.filter((x) => x.id !== a.id); const next = newApp(); if (next) S.apps.push(next); reconcileCustomers(S);
  S.st.hires = (S.st.hires || 0) + 1; track('hire', 1); sfx(S, isAiDriver(a.personId) ? 'robot' : 'horn');
  assign(); if (S.tut === 1) S.tut = 2;
  const turbo = grantRookieTurbo(S, gameNow());
  if (turbo) { turboFlash(turbo.mult); toast(`🥤 Mom’s energy drink: driving ×${turbo.mult} for 5 min. ${a.name} can see sounds now.`); }
  else if (!vouch) toast(onShift(a, gameNow()) ? `Hired ${a.name}. Already in the car, somehow.` : `Hired ${a.name} — off shift right now, starts ${driverStatus(a).split('next ')[1]?.split(' NY')[0] || 'later'} NY.`);
  checkMiles(); save(); renderSheet(); hud(); refreshNav();
  return true;
}
function quickHire() {
  const a = pickHire(S, gameNow());
  if (!a) { sfx(S, 'error'); toast('Nobody affordable is applying. Earn a little, or check 🧑 Drivers.'); openTab('drivers'); return false; }
  return hireApp(a);
}
function buyCar(i) {
  const cost = carCost(i);
  if (!MODELS[i] || !modelUnlocked(S, i)) { sfx(S,'error'); toast(`🔒 Sal won't sell that until shop Grade ${MODEL_UNLOCK_GRADE[i]}.`); return false; }
  if (liveCars().length >= garageSlots(S)) { sfx(S,'error'); toast('🅿️ Lot is full. Pave another spot — or merge two identical cars to free one.'); return false; }
  if (S.cash < cost) { sfx(S,'error'); toast(`Need ${fmt(cost)}. Sal checked your pockets.`); return false; }
  applyRuntimeProgress(gameNow());
  S.cash -= cost; S.econ.spent += cost; const car = newCar(i); car.basis = cost; S.cars.push(car);
  S.st.carsBought = (S.st.carsBought || 0) + 1; track('buyCar', 1);
  const wait = MODEL_DELIVERY_MS[i] || 0;
  if (wait > 0) {
    sendToService(S, car, gameNow(), 'dealer'); car.serviceUntil = gameNow() + wait; car.trip = null;
    toast(`🚚 ${MODELS[i][0]} arrives in ${fmtDur(wait)}. ${DEALER_EXCUSES[car.id % DEALER_EXCUSES.length]}`);
  } else toast('New ' + MODELS[i][0] + ' — still smells like someone else’s fries.');
  sfx(S, 'bigCash'); assign();
  if (S.tut === 0) S.tut = 1; checkMiles(); save(); renderSheet(); hud();
  return true;
}
function buyUpgrade(k) {
  const c = upCost(k);
  if (!UPG[k] || S.up[k] >= UPG[k].max) return false;
  if (S.cash < c) { sfx(S, 'error'); toast(`Need ${fmt(c)} for ${UPG[k].n}.`); return false; }
  S.cash -= c; S.econ.spent += c; S.up[k]++; track('upgrade', 1); sfx(S, 'upgrade');
  const info = upgradeInfo(S, k, rateNow());
  toast(`⬆️ ${UPG[k].n} level ${S.up[k]}: now ${info.now}.`);
  checkMiles(); save(); renderSheet(); hud();
  return true;
}
function stageCar(c) {
  if (!c) return false;
  const cost = stageCertCost(c);
  if (!(stageReady(c) && S.cash >= cost)) return false;
  applyRuntimeProgress(gameNow());
  if (!stageReady(c)) return false;
  selectedPart = null; S.cash -= cost; S.econ.spent += cost;
  const ms = stageShopMs(c, maintenanceSpeedMul(S));
  sendToService(S, c, gameNow(), 'stage'); c.serviceUntil = gameNow() + ms; c.pendingStage = c.stage + 1; c.trip = null;
  S.st.stageUps = (S.st.stageUps || 0) + 1; track('stageUp', 1); sfx(S, 'wrench');
  toast(`⭐ Sal is certifying Stage ${c.pendingStage + 1}. Back in ${fmtDur(ms)}. He is wearing safety goggles on his forehead.`);
  assign(); save(); renderSheet(); hud();
  return true;
}
function paveSlot() { return handleR7Click({ slot: '1' }); }
let yardSel = null, yardTap = () => {};
function doMerge(idA, idB) {
  const a = S.cars.find((c) => c.id === +idA), b = S.cars.find((c) => c.id === +idB);
  const gate = canMergeCars(S, a, b);
  if (!gate.ok) { sfx(S, 'error'); toast(gate.error); yardSel = null; renderSheet(); return false; }
  applyRuntimeProgress(gameNow());
  const before = mergePreview(a, b);
  const r = mergeCars(S, idA, idB, gameNow());
  if (!r.ok) { sfx(S, 'error'); toast(r.error); return false; }
  if (r.weldMs > 0) { sendToService(S, r.car, gameNow(), 'dealer'); r.car.serviceUntil = gameNow() + r.weldMs; r.car.trip = null; }
  yardSel = null; track('merge', 1);
  sfx(S, 'tierUp'); turboFlashText(`MERGE! ${MODELS[r.target][0].toUpperCase()} ${'★'.repeat(r.stars)}`);
  floats.push({ x: r.car.x, y: (r.car.y || 0) - 14, txt: '🔀 ' + MODELS[r.target][0] + ' ' + '★'.repeat(r.stars), a: 0 });
  toast(`🔀 Sal welded them into a ${MODELS[r.target][0]} ${'★'.repeat(r.stars)} · pays ${fmt(before.payAfter)}/trip gross${r.weldMs ? ` · weld ${fmtDur(r.weldMs)}` : ''} · 1 spot freed. The seam whistles.`);
  assign(); checkMiles(); save(); renderSheet(); hud(); refreshNav();
  return true;
}
function quickMerge(arg) {
  if (arg) { const [a, b] = String(arg).split(':'); return doMerge(a, b); }
  const p = readyMergePairs(S)[0] || mergePairs(S)[0];
  if (!p) { toast('Need two identical cars (same model + stage). Buy a twin!'); openTab('fleet'); return false; }
  return doMerge(p.a.id, p.b.id);
}
function openTab(t) { tab = t; selectedPart = null; if (t === 'parts') { ensurePhone(S).flags.openedParts = true; } refreshNav(); renderSheet(); $('sheet').classList.add('open'); }
function followFirstCar() {
  const c = S.cars.find((x) => x.drv && x.status === 'ok') || S.cars[0];
  $('sheet').classList.remove('open');
  if (c?.drv) { followId = c.drv; renderDriverStrip(); }
  if (c) { ensureCarPos(c); cam.x = c.x; cam.y = c.y; cam.z = Math.max(cam.z, 0.9); }
}
/** One executor for phone buttons, the NEXT bar and the quick-action bar. */
function doAction(kind, arg) {
  switch (kind) {
    case 'hire': return quickHire();
    case 'buy': return buyCar(Number.isInteger(+arg) ? +arg : 0);
    case 'merge': return quickMerge(arg);
    case 'upgrade': return buyUpgrade(arg || bestUpgrade(S, rateNow())?.key);
    case 'stage': return stageCar(S.cars.find((c) => c.id === +arg));
    case 'slot': return paveSlot();
    case 'follow': followFirstCar(); return true;
    case 'collect': doCollectStash(); return true;
    case 'recover': recoverImpound(+arg); return true;
    case 'claim': claimQuest(arg); return true;
    case 'tab': openTab(arg); return true;
    case 'automerge': return autoMergePartsUi();
    case 'drive': return beginDrive(S.cars.find((c) => c.id === +arg) || S.cars.find((c) => canDrive(c)));
    case 'signin': accounts?.openLogin('signin'); return true;
    case 'board': accounts?.openBoard(); return true;
    default: return true;
  }
}
function autoMergePartsUi() {
  const r = autoMergeParts(S);
  if (!r.merged) { toast('No matching part pairs yet. Same part + same level merge.'); return false; }
  S.st.merges = (S.st.merges || 0) + r.merged; track('merge', r.merged); sfx(S, 'wrench');
  toast(`🧩 Merged ${r.merged} pair${r.merged > 1 ? 's' : ''}: ${r.made.map((p) => PT[p.k][0] + 'L' + (p.t + 1)).join(' ')}`);
  selectedPart = null; checkMiles(); save(); renderSheet(); hud(); refreshNav();
  return true;
}
function turboFlashText(text) {
  const el = $('turboFx'); if (!el) return;
  el.classList.remove('go'); void el.offsetWidth; el.querySelector('b').textContent = text; el.classList.add('go');
}


// ---------------------------------------------------------------- 0.8.0 📱 Boss Phone UI
let phoneOpen = false, phoneAuto = false, phoneHideT = 0, phoneView = 'msg';
function phoneMsg(key, from, text, priority, action, extra = {}) {
  if (!S) return null;
  const r = phoneEnqueue(S, { key, from, text, priority, action, ...extra }, gameNow());
  if (r.buzz) phoneBuzz();
  if (r.queued) { renderPhone(); maybeAutoOpenPhone(); updatePhoneBadge(); }
  return r;
}
function phoneBuzz() {
  if (!worldAdvancingOffline()) sfx(S, 'callin');
  try { navigator.vibrate?.([60, 40, 60]); } catch {}
  const b = $('phoneBtn'); if (!b) return;
  b.classList.remove('buzz'); void b.offsetWidth; b.classList.add('buzz');
}
const titleUp = () => { const t = $('title'); return !!t && !t.hidden && t.style.display !== 'none'; };
function phoneStale(m) {
  const a = m.action; if (!a) return false;
  if (a.kind === 'claim') return S.quests.quests?.[a.arg]?.status !== 'completed';
  if (a.kind === 'recover') return S.cars.find((c) => c.id === +a.arg)?.status !== 'impounded';
  if (a.kind === 'collect') return !(S.stash.amount > 0.5);
  if (a.kind === 'merge' && !m.tut) { const [x, y] = String(a.arg || '').split(':'); return !canMergeCars(S, S.cars.find((c) => c.id === +x), S.cars.find((c) => c.id === +y)).ok; }
  return false;
}
function prunePhone() {
  const P = ensurePhone(S), now = gameNow();
  for (const m of [...P.queue]) if (phoneStale(m)) phoneDismiss(S, m.id, now);
}
function maybeAutoOpenPhone() {
  if (!S || phoneOpen || titleUp() || document.querySelector('.modal')) return;
  const m = phoneCurrent(S, gameNow());
  if (m && shouldAutoOpen(S, m, gameNow())) { noteAutoOpen(S, m, gameNow()); openPhone({ auto: true }); }
}
function openPhone({ auto = false, view = 'msg' } = {}) {
  phoneOpen = true; phoneAuto = auto; phoneView = view;
  prunePhone(); renderPhone();
  const el = $('phone'); el.classList.add('open'); el.setAttribute('aria-hidden', 'false');
  $('phoneBtn')?.setAttribute('aria-expanded', 'true');
  clearTimeout(phoneHideT);
  if (auto) phoneHideT = setTimeout(() => { if (phoneAuto) closePhone(); }, AUTO_HIDE_MS);
  else { phoneMarkRead(S); (el.querySelector('[data-pact]') || el.querySelector('[data-pclose]'))?.focus(); }
  updatePhoneBadge();
}
function closePhone() {
  phoneOpen = false; phoneAuto = false; clearTimeout(phoneHideT);
  const el = $('phone'); if (!el) return;
  el.classList.remove('open'); el.setAttribute('aria-hidden', 'true');
  $('phoneBtn')?.setAttribute('aria-expanded', 'false');
  updatePhoneBadge();
}
function updatePhoneBadge() {
  const b = $('phoneBadge'); if (!b || !S) return;
  const n = badgeCount(S), calls = unreadReportCount(S) + S.disputes.length;
  b.hidden = !(n || calls); b.textContent = n ? String(n) : '•';
}
function renderPhone() {
  const body = $('phoneBody'); if (!body || !S) return;
  const now = gameNow(), P = ensurePhone(S), m = phoneCurrent(S, now);
  const ago = (t) => { const s = Math.max(0, Math.round((now - t) / 1000)); return s < 60 ? 'now' : s < 3600 ? Math.round(s / 60) + 'm' : Math.round(s / 3600) + 'h'; };
  const who = (id) => CONTACTS[id] || CONTACTS.deb;
  let html = '';
  if (phoneView === 'inbox' || !m) {
    const calls = unreadReportCount(S) + S.disputes.length;
    html = `<div class="pinbox">${P.queue.map((q) => `<button class="pthread ${q.priority >= PRIO.urgent ? 'urgent' : ''}" data-pshow="${q.id}"><b>${who(q.from).avatar} ${escapeXml(who(q.from).name)}</b><span>${escapeXml(q.text)}</span></button>`).join('')}
      <button class="pthread" data-pcalls="1"><b>📞 Driver call-ins & complaints${calls ? ` · ${calls} new` : ''}</b><span>Reports, compliments, complaints, the robot.</span></button>
      ${P.log.slice(0, 8).map((l) => `<div class="pold"><b>${who(l.from).avatar} ${escapeXml(who(l.from).name)}</b> <span class="muted">${ago(l.at)}</span><div>${escapeXml(l.text)}</div></div>`).join('') || (P.queue.length ? '' : '<p class="muted">No texts. Suspiciously quiet. Deb is probably at lunch.</p>')}</div>`;
  } else {
    const c = who(m.from), more = P.queue.length - 1;
    html = `<div class="pmsg ${m.priority >= PRIO.urgent ? 'urgent' : ''}"><div class="pfrom"><span class="pav" aria-hidden="true">${c.avatar}</span><b>${escapeXml(c.name)}</b><span class="muted">${ago(m.at)}${m.priority >= PRIO.urgent ? ' · URGENT' : m.tut ? ' · tutorial' : ''}</span></div>
      <div class="bubble">${escapeXml(m.text)}</div>
      <div class="pacts">${m.action && m.action.kind !== 'ok' ? `<button class="btn g" data-pact="${m.id}">${escapeXml(m.action.label)}</button>` : `<button class="btn g" data-pact="${m.id}">${escapeXml(m.action?.label || '👍 Got it')}</button>`}
      <button class="btn sm" data-pdismiss="${m.id}">${m.tut ? 'Skip step' : 'Later'}</button>${m.tut ? '<button class="btn sm" data-pskip="1">Skip tutorial</button>' : ''}</div>
      ${more > 0 ? `<button class="pmore" data-pinbox="1">+${more} more text${more > 1 ? 's' : ''}</button>` : ''}</div>`;
  }
  if (body._h !== html) { body.innerHTML = html; body._h = html; }
}
function phoneClick(e) {
  const t = e.target.closest('button'); if (!t) return;
  phoneAuto = false; clearTimeout(phoneHideT);
  const D = t.dataset, now = gameNow();
  if (D.pclose != null) { closePhone(); $('phoneBtn')?.focus(); return; }
  if (D.pinbox != null) { phoneView = phoneView === 'inbox' ? 'msg' : 'inbox'; renderPhone(); return; }
  if (D.pcalls) { closePhone(); openTab('disputes'); return; }
  if (D.pshow) { const P = ensurePhone(S), i = P.queue.findIndex((q) => q.id === D.pshow); if (i > 0) { const [q] = P.queue.splice(i, 1); P.queue.unshift(q); } phoneView = 'msg'; renderPhone(); return; }
  if (D.pskip) { phoneSkipTutorial(S, now); save(); renderPhone(); toast('Tutorial skipped. Deb sighs audibly.'); return; }
  if (D.pdismiss) { phoneDismiss(S, D.pdismiss, now); syncTutorial(S, now); save(); renderPhone(); if (!phoneCurrent(S, now)) closePhone(); updatePhoneBadge(); return; }
  if (D.pact) {
    const m = ensurePhone(S).queue.find((q) => q.id === D.pact); if (!m) return;
    const kind = m.action?.kind || 'ok';
    const ok = doAction(kind, m.action?.arg);
    if (ok === false) { renderPhone(); return; }
    // Tutorial steps leave on their own when the thing is actually done; everything else is handled now.
    if (!m.tut || kind === 'ok' || kind === 'tab') phoneDismiss(S, m.id, now, { acted: true });
    syncTutorial(S, gameNow()); save(); closePhone(); hud();
  }
}
/** Next-step objective: tutorial step → best quick action → goal ladder. */
function nextObjective() {
  const st = tutorialStep(S);
  if (st) return { text: `📱 NEXT: ${st.short}`, kind: st.action.kind, arg: st.action.arg, tut: true };
  const q = quickActions(S, { now: gameNow(), ratePerMin: rateNow() }, 1)[0];
  if (q?.enabled) return { text: `👉 NEXT: ${q.label} · ${q.sub}`, kind: q.kind, arg: q.arg };
  return { text: nextGoalLine(S), kind: 'tab', arg: 'goal' };
}
function renderQuickBar() {
  const el = $('quick'); if (!el) return;
  const qa = quickActions(S, { now: gameNow(), ratePerMin: rateNow() }, 3);
  const html = qa.map((q) => `<button type="button" class="qa ${q.kind}" data-qa="${q.kind}" data-arg="${q.arg ?? ''}" ${q.enabled ? '' : 'disabled'}><b>${q.icon} ${escapeXml(q.label)}</b><span>${escapeXml(q.sub)}</span></button>`).join('');
  if (el._h !== html) { el.innerHTML = html; el._h = html; }
}
let phoneAcc = 0, lastStashFull = false;
function phoneTick(now) {
  if (performance.now() - phoneAcc < 1000) return;
  phoneAcc = performance.now();
  const P = ensurePhone(S);
  const before = P.queue.length;
  const msg = syncTutorial(S, now);
  prunePhone();
  if (P.tut.finished) {
    const rp = readyMergePairs(S)[0];
    if (rp) phoneMsg('merge-' + rp.key, 'sal', `Two identical ${MODELS[rp.m][0]}s in your lot. I could weld ’em into a ${MODELS[rp.m + 1][0]} right now for ${fmt(mergeFee(rp.m))}. I have a torch and no supervision.`, PRIO.urgent, { kind: 'merge', arg: `${rp.a.id}:${rp.b.id}`, label: '🔀 Merge them' }, { cooldownMs: 15 * 60e3, ttlMs: 5 * 60e3 });
    if (carsWithoutDriver(S).length) phoneMsg('nodriver', 'deb', 'A car of yours has no driver. It’s just sitting there idling emotionally.', PRIO.nudge, { kind: 'hire', label: '🧑 Hire a driver' }, { cooldownMs: 10 * 60e3 });
    const crewed = liveCars().filter((c) => c.drv && c.status === 'ok');
    if (crewed.length && !crewed.some(isCarEarning) && !crewed.some((c) => carOnSidequest(S.quests, c.id))) phoneMsg('asleep', 'deb', 'Everybody clocked out or fell asleep. Hire someone who’s 🟢 on shift, or let ’em sleep — the stash fills while you’re away.', PRIO.urgent, { kind: 'hire', label: '🧑 Hire someone on shift' }, { cooldownMs: 30 * 60e3, ttlMs: 10 * 60e3 });
  }
  const full = S.stash.amount > 0.5 && (S.stash.accruedMs || 0) >= (S.stash.capMs || STASH_CAP_MS);
  if (full && !lastStashFull) phoneMsg('stashfull', 'deb', `The stash is FULL (${fmt(S.stash.amount)}). Money is literally falling out of the bag. Collect it so it refills.`, PRIO.urgent, { kind: 'collect', label: '💵 Collect' }, { cooldownMs: 60 * 60e3 });
  lastStashFull = full;
  if (msg || P.queue.length !== before) { renderPhone(); maybeAutoOpenPhone(); }
  else if (phoneOpen) renderPhone();
  else maybeAutoOpenPhone();
  updatePhoneBadge();
}

function victory() {
  const m = document.createElement('div');
  m.className = 'modal';
  m.innerHTML = `<div class="box"><h2>👑 Buffalo takeover!</h2><p>You bought out ${RIVAL} (in-game rival).</p><button class="btn g">Keep playing</button></div>`;
  document.body.appendChild(m);
  m.querySelector('button').onclick = () => m.remove();
  save();
}

function applyOfflineOnBoot() {
  const now = gameNow();
  // Quests tick + piecewise stash: reserved quest intervals earn 0; post-completion can earn
  applyRuntimeProgress(now,{offline:true});
  updateQuests(now);
  if (S.stash.amount >= 1) {
    // 0.8.0: a phone text with one Collect button instead of a blocking modal.
    phoneMsg('stash', 'deb', `While you were out, the crew finished real trips: ${fmt(S.stash.amount)} is in the stash (${STASH_CAP_MS / 3600e3}h cap). Home, sleep and quest time earned nothing. Collect it so it can refill.`, PRIO.urgent, { kind: 'collect', label: `💵 Collect ${fmt(S.stash.amount)}` }, { cooldownMs: 0 });
  }
}

function doCollectStash() {
  const { collected, stash } = collectStash(S.stash, gameNow());
  S.stash = stash;
  S.cash += collected;
  // Stash money was already counted in lifetime earnings when each offline trip settled.
  if (collected > 0) { track('collect', 1); sfx(S, 'bigCash'); }
  toast(collected > 0 ? `Collected ${fmt(collected)} from stash` : 'Stash empty');
  save(); hud();
}

function wireUi() {
  $('nav').onclick = (e) => {
    const t = e.target.closest('button')?.dataset.t;
    if (t) { yardSel = null; openTab(t); }
  };
  $('x').onclick = () => { selectedPart = null; yardSel = null; $('sheet').classList.remove('open'); };
  $('home').onclick = () => {
    followId = null;
    const p = MAP.nodes[MAP.hq];
    cam.x = p.x; cam.y = p.y; cam.z = 0.5;
  };
  $('collectStash').onclick = doCollectStash;
  // 0.8.0: one-tap quick bar, tappable NEXT objective, Boss Phone.
  if ($('quick')) $('quick').onclick = (e) => { const q = e.target.closest('[data-qa]'); if (q && !q.disabled) { sfx(S, 'tap'); doAction(q.dataset.qa, q.dataset.arg); } };
  if ($('nextGoal')) $('nextGoal').onclick = () => { const o = nextObjective(); doAction(o.kind, o.arg); };
  if ($('phoneBtn')) $('phoneBtn').onclick = () => { if (phoneOpen) closePhone(); else openPhone({ view: phoneCurrent(S, gameNow()) ? 'msg' : 'inbox' }); };
  if ($('phone')) { $('phone').onclick = phoneClick; $('phone').addEventListener('pointerdown', () => { phoneAuto = false; clearTimeout(phoneHideT); }); }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (INTERVIEW) { closeInterview(); return; }
      if (DRIVE) { endDrive('handback'); return; }
      if (phoneOpen) { closePhone(); $('phoneBtn')?.focus(); }
      else if ($('sheet').classList.contains('open')) { selectedPart = null; yardSel = null; $('sheet').classList.remove('open'); }
      return;
    }
    onDriveKey(e, true);
  });
  document.addEventListener('keyup', (e) => onDriveKey(e, false));
  wireDriveHud();
  wireInterviewHud();
  $('play')?.addEventListener('click', () => setTimeout(() => { syncTutorial(S, gameNow()); renderPhone(); maybeAutoOpenPhone(); hud(); }, 350));
  // Merge yard drag: drop one car tile onto its twin.
  let yardDrag = null, yardSuppress = false;
  $('sbody').addEventListener('pointerdown', (e) => { const t = e.target.closest('[data-yard]'); yardDrag = t ? { id: +t.dataset.yard, x: e.clientX, y: e.clientY } : null; });
  $('sbody').addEventListener('pointerup', (e) => {
    if (!yardDrag) return;
    const d = yardDrag; yardDrag = null;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 12) return;
    const t = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-yard]');
    if (t && +t.dataset.yard !== d.id) { yardSuppress = true; setTimeout(() => (yardSuppress = false), 400); doMerge(d.id, +t.dataset.yard); }
  });
  yardTap = (id) => {
    if (yardSuppress) return;
    const c = S.cars.find((x) => x.id === id); if (!c) return;
    if (yardSel === id) { yardSel = null; renderSheet(); return; }
    const sel = yardSel != null && S.cars.find((x) => x.id === yardSel);
    if (sel && mergeKey(sel) === mergeKey(c) && carMergeable(S, c)) { doMerge(sel.id, c.id); return; }
    if (!carMergeable(S, c)) { toast(c.m >= MODELS.length - 1 ? 'Top tier already. Sal’s torch can’t go higher.' : 'That car is busy (shop, quest, impound). Try again later.'); return; }
    yardSel = id; sfx(S, 'tap'); renderSheet();
  };
  if ($('muteBtn')) $('muteBtn').onclick = () => { const m = toggleMute(S); save(); hud(); if (!m) sfx(S, 'tap'); toast(m ? '🔇 Muted. The robot is sulking.' : '🔊 Sound on. Brace for beeps.'); };
  if ($('tokenChip')) $('tokenChip').onclick = () => { tab = 'tokens'; refreshNav(); renderSheet(); $('sheet').classList.add('open'); };
  if ($('passMini')) $('passMini').onclick = () => { tab = 'pass'; refreshNav(); renderSheet(); $('sheet').classList.add('open'); };
  $('minimapBtn').onclick = (e) => {
    if (e.target.closest('.gpsBubble')) return;
    gpsExpanded = !gpsExpanded;
    $('gpsOverlay').classList.toggle('open', gpsExpanded);
    $('minimapBtn').classList.toggle('expanded', gpsExpanded);
    drawGps(true);
  };
  $('gpsClose').onclick = () => {
    gpsExpanded = false;
    $('gpsOverlay').classList.remove('open');
    $('minimapBtn').classList.remove('expanded');
    drawGps(true);
  };
  document.addEventListener('click', (e) => {
    const f = e.target.closest('[data-follow]');
    if (f) {
      followId = +f.dataset.follow;
      gpsExpanded = false;
      $('gpsOverlay').classList.remove('open');
      toast('Following driver');
      renderDriverStrip();
    }
  });
  $('sbody').onclick = (e) => {
    const b = e.target.closest('button, [data-i]');
    if (!b || b.disabled) return;
    const D = b.dataset;
    if (D.act) { doAction(D.act, D.arg); return; }
    if (D.yard) { yardTap(+D.yard); return; }
    if (D.dashcam != null) { applyRuntimeProgress(gameNow());track('dashcam',1);openDashcam(S,D.dashcam,{now:gameNow,beforeAction:()=>applyRuntimeProgress(gameNow()),onChange:()=>{save();hud();}});return; }
    if (D.shopgrade != null) {
      const r=unlockShopGrade(S);
      toast(r.ok?`🔧 Shop ${r.def.label} is open. The tire fire sends its regards.`:(r.error||'Cannot upgrade shop'));
      if(r.ok){sfx(S,'upgrade');track('upgrade',1);checkMiles();save();renderSheet();hud();refreshNav();}else sfx(S,'error');
      return;
    }
    if (D.shoppassive) {
      const r=buyPassive(S,D.shoppassive);
      toast(r.ok?`🔧 ${PASSIVES[D.shoppassive].name} is now level ${r.level}.`:(r.error||'Cannot buy'));
      if(r.ok){sfx(S,'wrench');track('upgrade',1);save();renderSheet();hud();}else sfx(S,'error');
      return;
    }
    if (D.i != null) { tapInventoryPart(Number(D.i)); return; }
    if (D.install != null) {
      const result = installSelectedPart(S, selectedPart, D.install, Number(D.parttoken));
      finishPartAction(result, result.ok ? `${carLabel(result.car)}: ${PT[result.key][1]} level ${result.level}${stagePartsReady(result.car) ? ` — parts ready for Stage ${result.car.stage + 2}!` : ''}` : ''); return;
    }
    if (D.discard != null) {
      const token = Number(D.discard);
      if (!selectionCurrent(S, selectedPart, token)) { selectedPart = null; renderSheet(); return; }
      if (confirm(`Discard level ${selectedPart.t + 1} ${PT[selectedPart.k][1]}? This cannot be undone.`)) {
        finishPartAction(discardSelectedPart(S, selectedPart, token), 'Part discarded — one slot freed');
      }
      return;
    }
    if(D.moreapps){rollApps(true);save();renderSheet();return;}
    if(handleR7Click(D))return;
    if (D.drive) { beginDrive(S.cars.find((c) => c.id === +D.drive)); return; }
    if (D.h) hireApp(S.apps.find((x) => x.id === +D.h));
    if (D.f && confirm('Fire this driver?')) {
      const d = drv(+D.f); if (!d) return;
      if (driverOnSidequest(S.quests, d.id) || S.cars.some(c => c.drv === d.id && carOnSidequest(S.quests, c.id))) { toast('Driver reserved until sidequest completes'); return; }
      applyRuntimeProgress(gameNow());
      S.cash = Math.max(0, S.cash - Math.floor(d.fee * 0.3));
      S.drivers = S.drivers.filter((x) => x.id !== d.id);
      assign(); toast('Fired ' + d.name); save(); renderSheet();
    }
    if (D.buy != null) buyCar(+D.buy);
    if (D.u) buyUpgrade(D.u);
    if (D.stage) stageCar(S.cars.find((x) => x.id === +D.stage));
    if (D.sell) {
      const c = S.cars.find((x) => x.id === +D.sell);
      if (!c || carOnSidequest(S.quests, c.id) || driverOnSidequest(S.quests, c.drv) || c.status === 'impounded' || c.status === 'totaled') return;
      const value = carAssetValue(c);
      if (!confirm(`Sell ${carLabel(c)} to Sal for ${fmt(value)}? Sal will “take good care of it.”`)) return;
      applyRuntimeProgress(gameNow());
      S.cash += value; S.cars = S.cars.filter((x) => x.id !== c.id); S.st.carsSold = (S.st.carsSold || 0) + 1;
      sfx(S, 'cash'); toast(`💸 Sold for ${fmt(value)}. Sal already removed the steering wheel for “reasons.”`);
      assign(); save(); renderSheet(); hud();
    }
    if (D.recover) recoverImpound(+D.recover);
    if (D.salvage) salvageTotaled(+D.salvage);
    if (D.claim) claimQuest(D.claim);
    if (D.startq != null) {
      const qb = questBoard[+D.startq];
      const sel = document.getElementById('qp' + D.startq)?.value;
      if (!qb || !sel) return;
      const [carId, driverId] = sel.split(':').map(Number);
      startQuest(qb, carId, driverId);
    }
    if (D.car) {
      const c = S.cars.find((x) => x.id === +D.car);
      if (c) followId = c.drv;
    }
  };
  // map pan
  const ptrs = new Map();
  let moved = 0, pinch0 = null;
  cv().addEventListener('pointerdown', (e) => {
    cv().setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, [e.clientX, e.clientY]); moved = 0;
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      pinch0 = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: cam.z };
    }
  });
  cv().addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    const p = ptrs.get(e.pointerId), dx = e.clientX - p[0], dy = e.clientY - p[1];
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 2 && pinch0) {
      const [a, b] = [...ptrs.values()];
      cam.z = clampZ(pinch0.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch0.d);
      moved = 99; return;
    }
    moved += Math.abs(dx) + Math.abs(dy);
    followId = null;
    cam.x -= dx / cam.z; cam.y -= dy / cam.z;
  });
  cv().addEventListener('pointerup', (e) => {
    ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch0 = null;
    if (moved < 8) {
      const r = cv().getBoundingClientRect();
      const wx = (e.clientX - r.left - VW / 2) / cam.z + cam.x;
      const wy = (e.clientY - r.top - VH / 2) / cam.z + cam.y;
      for (let i = S.drops.length - 1; i >= 0; i--) {
        const d = S.drops[i];
        if (Math.hypot(d.x - wx, d.y - wy) < 28 / cam.z) {
          const k = S.inv.indexOf(null);
          if (k < 0) toast('Parts bin full');
          else { S.inv[k] = { k: d.k, t: d.t }; S.drops.splice(i, 1); toast('Part collected'); save(); renderSheet(); }
          return;
        }
      }
    }
  });
  cv().addEventListener('wheel', (e) => {
    e.preventDefault();
    cam.z = clampZ(cam.z * (e.deltaY < 0 ? 1.1 : 0.9));
  }, { passive: false });
}

// ---------------------------------------------------------------- Drive it yourself + interviews

function maybeDriveIntro() {
  if (!S || S.flow?.driveIntro) return;
  S.flow = S.flow || {};
  S.flow.driveIntro = true;
  phoneMsg('drive-intro', 'deb', driveIntroText(), 2, { kind: 'drive', label: '🕹️ Drive it yourself' });
  save();
}

function beginDrive(car) {
  if (DRIVE) endDrive('handback');
  if (!car || !canDrive(car)) { sfx(S, 'error'); toast('Nobody is mid-delivery to drive. Wait for a bag, then tap Drive.'); return false; }
  applyRuntimeProgress(gameNow());
  DRIVE = startDrive(car, gameNow(), MAP);
  if (car.trip) { car.trip.manual = true; car.trip.manualAt = gameNow(); car.trip.manualDist = DRIVE.startDist; }
  const view = worldView(), box = viewBox(view, 80);
  const eids = edgesInAABB(EDGE_GRID, box.minX, box.minY, box.maxX, box.maxY);
  DRIVE_PEDS = seedPedestrians(MAP, car.x, car.y, 8, eids);
  followId = car.drv;
  cam.x = car.x; cam.y = car.y; cam.z = Math.max(1.5, Math.min(2.5, cam.z < 1 ? 1.65 : cam.z));
  DRIVE_INPUT = { throttle: 0, brake: 0, steer: 0, honk: false, oneTap: true };
  if ($('drvTap')) $('drvTap').textContent = 'One-tap steer: ON';
  if ($('driveHud')) $('driveHud').hidden = false;
  sfx(S, 'horn');
  toast('🕹️ You’re driving. GAS to go, arrows or WASD to nudge, HONK is the funny button. You cannot fail.');
  updateDriveHud();
  return true;
}

function endDrive(reason) {
  if (!DRIVE) return;
  const car = S.cars.find((c) => c.id === DRIVE.carId);
  if (car) applyDrivePose(car, DRIVE);
  const dest = car && (car.st === 'toPick' ? (car.pickNode ?? car.trip?.pickNode) : car.st === 'toDrop' ? (car.dropNode ?? car.trip?.dropNode) : null);
  if (car && dest != null && (car.st === 'toPick' || car.st === 'toDrop') && reason !== 'arrive') {
    routeTo(car, dest, { preferAlleys: (drv(car.drv)?.risk || 0) > .6 });
  }
  DRIVE = null;
  DRIVE_PEDS = [];
  DRIVE_INPUT = { throttle: 0, brake: 0, steer: 0, honk: false, oneTap: true };
  if ($('driveHud')) $('driveHud').hidden = true;
  if (reason === 'handback') toast('Deb took the wheel back. The regular driver will finish the bag.');
}

function stepPlayerDrive(car, dt) {
  if (!DRIVE || !car) return [];
  const view = worldView(), box = viewBox(view, 80);
  const eids = edgesInAABB(EDGE_GRID, box.minX, box.minY, box.maxX, box.maxY);
  const traffic = AMB.cars.filter((a) => !a.out).map((a) => {
    const p = ambientPose(MAP, a); return { id: a.id, x: p.x, y: p.y, ang: p.ang, len: a.len || 5, wid: a.wid || 2 };
  });
  const ev = stepDrive(DRIVE, DRIVE_INPUT, dt, MAP, { edgeIds: eids, traffic, pedestrians: [...DRIVE_PEDS, ...PEDS.people] });
  applyDrivePose(car, DRIVE);
  DRIVE_INPUT.honk = false;
  const dest = DRIVE.dest != null ? MAP.nodes[DRIVE.dest] : null;
  if (dest && !DRIVE.arrived) {
    const d = Math.hypot(DRIVE.x - dest.x, DRIVE.y - dest.y);
    car.tripKm = (car.tripKm || 0) + (DRIVE.v * dt) / 1000;
    if (car.trip) car.trip.distanceM = (car.trip.distanceM || 0) + DRIVE.v * dt;
    if (d < 14) { DRIVE.arrived = true; car.wp = []; ev.push({ kind: 'arrive', text: car.st === 'toPick' ? 'Bag’s here. Hang tight.' : 'Drop-off. Nice driving.' }); }
  }
  if (DRIVE.finished) endDrive('arrive');
  return ev;
}

function updateDriveHud() {
  const el = $('driveHint'); if (!el || !DRIVE) return;
  const car = S.cars.find((c) => c.id === DRIVE.carId);
  const phase = car?.st === 'wait' ? 'Waiting on the bag…' : car?.st === 'dropWait' ? 'Handing it over…' : DRIVE.onRoad ? 'On the road. Easy does it.' : 'Off-road — the car will find its way back.';
  el.textContent = `${phase}  ·  ${DRIVE.oneTap ? 'one-tap steer ON' : 'steer with arrows'}  ·  Esc hands it back`;
  const pop = $('drivePop');
  if (pop) {
    const last = (DRIVE.pops || []).slice(-1)[0] || (DRIVE.shouts || []).slice(-1)[0];
    pop.textContent = (last && (last.text || last.line) || '') || '';
  }
}

function onDriveKey(e, down) {
  if (!DRIVE || INTERVIEW) return;
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
  const k = e.key;
  const set = (field, val) => { if (down) DRIVE_INPUT[field] = val; else if (DRIVE_INPUT[field] === val || field === 'throttle' || field === 'brake' || field === 'steer') { /* release handled below */ } };
  if (k === 'ArrowUp' || k === 'w' || k === 'W') { DRIVE_INPUT.throttle = down ? 1 : 0; e.preventDefault(); }
  else if (k === 'ArrowDown' || k === 's' || k === 'S') { DRIVE_INPUT.brake = down ? 1 : 0; e.preventDefault(); }
  else if (k === 'ArrowLeft' || k === 'a' || k === 'A') { DRIVE_INPUT.steer = down ? -1 : (DRIVE_INPUT.steer < 0 ? 0 : DRIVE_INPUT.steer); e.preventDefault(); }
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') { DRIVE_INPUT.steer = down ? 1 : (DRIVE_INPUT.steer > 0 ? 0 : DRIVE_INPUT.steer); e.preventDefault(); }
  else if (down && (k === ' ' || k === 'h' || k === 'H')) { DRIVE_INPUT.honk = true; e.preventDefault(); }
}

function wireDriveHud() {
  const gas = $('drvGas'), br = $('drvBrake'), hk = $('drvHonk'), tap = $('drvTap'), ex = $('drvExit');
  const hold = (el, field, val) => {
    if (!el) return;
    const go = (v) => (e) => { e.preventDefault(); DRIVE_INPUT[field] = v; };
    el.addEventListener('pointerdown', go(val));
    el.addEventListener('pointerup', go(field === 'steer' ? 0 : 0));
    el.addEventListener('pointerleave', go(0));
    el.addEventListener('pointercancel', go(0));
  };
  hold(gas, 'throttle', 1);
  hold(br, 'brake', 1);
  if (hk) hk.addEventListener('pointerdown', (e) => { e.preventDefault(); DRIVE_INPUT.honk = true; });
  if (tap) tap.onclick = () => {
    DRIVE_INPUT.oneTap = !DRIVE_INPUT.oneTap;
    if (DRIVE) DRIVE.oneTap = DRIVE_INPUT.oneTap;
    tap.textContent = DRIVE_INPUT.oneTap ? 'One-tap steer: ON' : 'One-tap steer: OFF';
  };
  if (ex) ex.onclick = () => endDrive('handback');
}

function openInterview(a) {
  if (!a) return;
  const used = (S.drivers || []).map((d) => d.skill?.id).filter(Boolean);
  INTERVIEW = { app: a, data: rollInterview(S.nid || 1, a.personId || a.id, used), qi: 0 };
  renderInterview();
  const el = $('interview');
  if (el) { el.hidden = false; el.setAttribute('aria-hidden', 'false'); }
}

function closeInterview() {
  INTERVIEW = null;
  const el = $('interview');
  if (el) { el.hidden = true; el.setAttribute('aria-hidden', 'true'); }
}

function renderInterview() {
  if (!INTERVIEW) return;
  const { app, data, qi } = INTERVIEW;
  const q = data.questions[qi];
  const last = qi >= data.questions.length - 1;
  if ($('ivTitle')) $('ivTitle').textContent = interviewTitle(app.name);
  const body = $('ivBody');
  if (body) {
    const answers = (data.answers || []).map((t) => `<li>${escapeXml(t)}</li>`).join('');
    const choices = (q?.answers || q?.choices || []).map((t, i) => `<button type="button" class="btn" data-ivans="${i}">${escapeXml(t)}</button>`).join('');
    body.innerHTML = `
      <div class="muted">${personFace(app)} ${escapeXml(app.name)} is waiting in the hallway, probably.</div>
      <p><b>✨ ${escapeXml(data.skill.name)}</b> — ${escapeXml(data.skill.desc)}</p>
      <p class="muted">${escapeXml(data.quirk)}</p>
      <p>${escapeXml(data.bio)}</p>
      ${answers ? `<ul class="ivsaid">${answers}</ul>` : ''}
      ${q ? `<p><b>${escapeXml(q.prompt)}</b></p><div class="ivq">${choices}</div>` : ''}
      ${last ? '<p class="muted">That’s the whole interview. Hire them, or hire them anyway. Same door.</p>' : ''}`;
  }
}

function answerInterview(i) {
  if (!INTERVIEW) return;
  const q = INTERVIEW.data.questions[INTERVIEW.qi];
  if (!q) return;
  INTERVIEW.data.answers.push((q.answers || q.choices)[i] ?? (q.answers || q.choices)[0]);
  if (INTERVIEW.qi + 1 >= INTERVIEW.data.questions.length) { commitInterviewHire(); return; }
  INTERVIEW.qi++;
  renderInterview();
}

function commitInterviewHire() {
  if (!INTERVIEW) return;
  const a = INTERVIEW.app;
  applyInterview(a, INTERVIEW.data, INTERVIEW.data.answers);
  const answers = INTERVIEW.data.answers.slice();
  closeInterview();
  hireApp(a, { interviewed: true, answers });
}

function wireInterviewHud() {
  const root = $('interview');
  if (!root) return;
  root.addEventListener('click', (e) => {
    const ans = e.target.closest('[data-ivans]');
    if (ans) { sfx(S, 'tap'); answerInterview(+ans.dataset.ivans); return; }
    if (e.target.closest('#ivAnyway') || e.target.closest('[data-ivanyway]')) { sfx(S, 'tap'); commitInterviewHire(); return; }
    if (e.target.closest('[data-ivclose]')) { closeInterview(); }
  });
}

function applyQaFlags(qs) {
  if (qs.has('hq')) { const p = MAP.nodes[MAP.hq]; cam.x = p.x; cam.y = p.y; cam.z = Number(qs.get('hq')) || 0.9; }
  if (qs.has('flip') && MAP.flips) { cam.x = MAP.flips.mx; cam.y = MAP.flips.my; cam.z = 2.45; }
  if (qs.has('roadstar')) {
    const p = MAP.nodes[MAP.hq];
    let c = S.cars.find((x) => x.m === 8) || S.cars[0];
    if (c) { c.m = 8; c.x = p.x + 12; c.y = p.y; c.ang = 0; c.status = 'ok'; cam.x = c.x; cam.y = c.y; cam.z = 2.35; }
  }
  if (qs.has('drive')) {
    const car = S.cars.find((c) => canDrive(c)) || S.cars.find((c) => c.status === 'ok');
    if (car) {
      if (!canDrive(car)) { car.st = 'toDrop'; car.status = 'ok'; car.trip = car.trip || { id: 'qa', dropNode: car.dropNode || MAP.hq, expectedAt: gameNow() + 120000 }; car.dropNode = car.dropNode ?? MAP.hq; }
      beginDrive(car);
    }
  }
  if (qs.has('interview')) {
    const a = (S.apps && S.apps[0]) || { id: 0, name: 'Casey from Kenmore', fee: 0, personId: 'qa-casey', spd: 1, risk: 0.2, cut: 30 };
    openInterview(a);
  }
}


function ensureBigmapTiles(view) {
  if (!MAP?.tiles || !view || cam.z < 0.03) return;
  const p = MAP.tiles.ensureView(view.minX, view.minY, view.maxX, view.maxY, 800);
  if (p && p.then) p.then(() => { roadCache = null; }, () => {});
}

function drawLand(c, view, z) {
  if (!isBigMap(MAP)) { drawMapColor(c, MAP, view, z); return; }
  const T = worldT();
  c.fillStyle = PALETTE.land;
  c.fillRect(view.minX - 40, view.minY - 40, (view.maxX - view.minX) + 80, (view.maxY - view.minY) + 80);
  if (z < 0.03) {
    if (MAP.overview) drawOverview(c, MAP.overview, T);
    return;
  }
  ensureBigmapTiles(view);
  for (const tile of MAP.tiles.visible(view.minX - 40, view.minY - 40, view.maxX + 40, view.maxY + 40)) {
    drawBigmapTile(c, tile, T, { zones: MAP.zones });
  }
}

function drawPlaces(c, view, z) {
  if (!isBigMap(MAP) || !MAP.places || z < 0.03 || z > 0.7) return;
  const alpha = z < 0.08 ? (z - 0.03) / 0.05 : z > 0.55 ? (0.7 - z) / 0.15 : 1;
  c.save();
  c.globalAlpha = Math.max(0, Math.min(0.9, alpha)) * 0.85;
  c.fillStyle = '#fff6c9';
  c.strokeStyle = 'rgba(0,0,0,0.55)';
  c.lineWidth = 2.2 / Math.max(z, 0.05);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const px = 11 / Math.max(z, 0.08);
  c.font = `bold ${px}px "Trebuchet MS", system-ui, sans-serif`;
  for (const pl of MAP.places) {
    const x = pl.x, y = pl.y;
    if (x < view.minX || x > view.maxX || y < view.minY || y > view.maxY) continue;
    const label = pl.name || pl.n || pl.label;
    if (!label) continue;
    c.strokeText(label, x, y);
    c.fillText(label, x, y);
  }
  c.restore();
}

function airportInView(view, margin = 9000) {
  const b = MAP?.airport?.bbox; if (!b) return false;
  const minX = b.minX ?? b[0], minY = b.minY ?? b[1], maxX = b.maxX ?? b[2], maxY = b.maxY ?? b[3];
  return !(maxX + margin < view.minX || minX - margin > view.maxX || maxY + margin < view.minY || minY - margin > view.maxY);
}

function drawPlanes(c, view, z, now) {
  if (!MAP?.airport || !airportInView(view) || z < 0.04) return;
  const end = activeEnd(MAP.airport, now);
  if (end && z < 0.8) {
    const line = approachLine(end);
    c.save();
    c.strokeStyle = 'rgba(255,255,255,0.35)';
    c.lineWidth = 6;
    c.setLineDash([18, 14]);
    c.beginPath(); c.moveTo(line[0], line[1]); c.lineTo(line[2], line[3]); c.stroke();
    c.setLineDash([]);
    c.restore();
  }
  const planes = planesAt(MAP.airport, now);
  for (const p of planes) {
    const sc = (p.scale || 1) * (p.fade ?? 1) * (z < 0.2 ? 1.6 : 1);
    const len = 28 * sc, wid = 24 * sc;
    c.save();
    // shadow first
    c.translate(p.x + (p.shadow || p.alt || 0) * 0.15, p.y + (p.shadow || p.alt || 0) * 0.25);
    c.rotate(p.rot || 0);
    c.globalAlpha = 0.28 * (p.fade ?? 1);
    c.fillStyle = '#111';
    c.beginPath(); c.moveTo(0, -len * 0.55); c.lineTo(wid * 0.45, len * 0.4); c.lineTo(0, len * 0.22); c.lineTo(-wid * 0.45, len * 0.4); c.closePath(); c.fill();
    c.restore();
    c.save();
    c.translate(p.x, p.y);
    c.rotate(p.rot || 0);
    c.globalAlpha = p.fade ?? 1;
    c.fillStyle = '#eef2f6';
    c.strokeStyle = '#2a3340';
    c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(0, -len * 0.55); c.lineTo(wid * 0.45, len * 0.4); c.lineTo(0, len * 0.22); c.lineTo(-wid * 0.45, len * 0.4); c.closePath();
    c.fill(); c.stroke();
    c.fillStyle = '#3a9fe0';
    c.beginPath(); c.moveTo(0, -len * 0.2); c.lineTo(wid * 0.18, len * 0.05); c.lineTo(-wid * 0.18, len * 0.05); c.closePath(); c.fill();
    c.restore();
  }
}

let lastPlaneCall = 0;
function maybePlaneCall(now) {
  if (!MAP?.airport) return;
  const ev = nextEvents(MAP.airport, now);
  if (ev.touchdownIn < 12 && ev.touchdownIn > 0 && now - lastPlaneCall > 80_000) {
    lastPlaneCall = now;
    toast('Deb: plane landing!! Runway ' + (ev.runway || '') + '. Don’t cut through the airport.');
    phoneMsg('plane-landing', 'deb', 'Plane landing!! Runway ' + (ev.runway || '23') + ' at BUF. Do not take a shortcut across the airport. The plane is very large and has opinions.', 1);
  }
}


async function boot() {
  $('loading').textContent = loadingTip();
  await loadInsideJokes();
  MAP = polishMap(await loadBigMap({ base: './data/bigmap/' })); // metro pack; v2 city pack stays on disk for tests
  placeFlipsCorner(MAP);
  ADJ = buildAdjacency(MAP);
  EDGE_GRID = buildEdgeGrid(MAP);
  POI_GRID = buildPoiGrid(MAP.pois);
  SIGNALS = buildSignals(MAP);
  ROAD_DECOR = buildRoadDecor(MAP);
  FOOD_POIS = MAP.pois.filter((p) => p.c === 'food' || p.c === 'cafe' || p.c === 'grocery');
  S = loadSave();
  migrateMapFrame(S, MAP); // R8: north-up map pack; mirror old-frame car coordinates once
  migrateParkedCarsToHq(S, MAP); // cars parked at the old City Hall HQ move to the First Ward garage
  if (S.packId !== MAP.packId) {
    for (const c of S.cars || []) resolveSavedCar(MAP, c, S.packId);
    S.packId = MAP.packId;
  }
  // 0.8.0: brand-new players start with Mom's Hatchback + the phone tutorial. Existing saves are untouched.
  const brandNew = isFreshSave(S);
  const starter = applyStarterKit(S, gameNow(), newCar);
  if (starter) { // Mom parked it outside the closest wing place, so the first bag is a short hop.
    const h = MAP.nodes[MAP.hq], f = pickFoodNear(h.x, h.y), n = f ? foodNode(f) : MAP.hq;
    starter.node = n; starter.x = MAP.nodes[n].x; starter.y = MAP.nodes[n].y;
  }
  ensurePhone(S, { fresh: brandNew && !!S.flow?.starter });
  if (ensureDriverSkills(S)) { /* existing drivers get a unique skill without overwriting */ }
  if (!S.bills) S.bills = emptyBillsEvent();
  ensureShop(S);ensureReports(S,gameNow());ensureEcon(S);ensureEvents(S,gameNow());ensurePass(S,gameNow(),{onReset:(r)=>{for(const n of r.unclaimed)claimTier(S,n,gameNow(),{ratePerMin:0,grant:(rw)=>grantReward(S,rw)});}});ensureAudio(S);ensureTokens(S);ensureTurbo(S);
  lastReportSeen = S.reports?.items?.[0]?.id ?? '';
  ensureRuntime(S,gameNow());reconcileCustomers(S);
  if (!S.apps?.length) rollApps();
  for (const c of S.cars) {
    if (c.status == null) c.status = 'ok';
    if (c.wear == null) c.wear = 0;
    ensureCarPos(c);
    // Existing waypoint/edge cursor, waits, customer and receipt survive reload.
  }
  await catchUpInSlices();
  assign();
  rollQuestBoard();
  checkGoalsQuiet();
  save(); // Persist one-time identity/lifecycle migration and selected glamour ID before UI use.
  const hq = MAP.nodes[MAP.hq];
  cam.x = hq.x; cam.y = hq.y; cam.z = 0.45;
  if (starter) { cam.x = starter.x; cam.y = starter.y; cam.z = 0.8; }
  // Dev/QA: ?cam=x,y,z jumps the camera (e.g. to the 190/198 interchange); ?debug=1 exposes read-only state on localhost only (no-op in production).
  const qs = new URLSearchParams(location.search);
  if (qs.has('cam')) { const [x, y, z] = qs.get('cam').split(',').map(Number); if (Number.isFinite(x) && Number.isFinite(y)) { cam.x = x; cam.y = y; } if (Number.isFinite(z)) cam.z = clampZ(z); }
  applyQaFlags(qs);
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) globalThis.__hbh = { get cam() { return cam; }, get amb() { return AMB; }, get S() { return S; }, get drive() { return DRIVE; }, get peds() { return PEDS; }, map: () => MAP, decor: () => ROAD_DECOR && { signs: ROAD_DECOR.nSigns, shields: ROAD_DECOR.nShields } };
  $('osmAttr').innerHTML = `<a href="${MAP.attribution.url}" target="_blank" rel="noopener">${MAP.attribution.text}</a>`;
  $('loading').hidden = true;
  // #app stays under #title until Play
  $('app').hidden = false;
  resize();
  addEventListener('resize', resize);
  wireUi();
  accounts = mountAccounts({
    getLeaderboardStats: () => getLeaderboardStats(),
    getPlayTimeSeconds: () => Math.max(0, S?.st?.play || 0),
    getDisplayName: () => accounts?.getState().user?.name,
    getSave: () => S,
    tutorialFinished: () => Boolean(S?.phone?.tut?.finished),
    onOfferNudge: (msg) => {
      phoneEnqueue(S, msg, gameNow());
      renderPhone();
      updatePhoneBadge();
    },
    onToast: (text) => toast(text),
  });
  globalThis.HBH = Object.assign(globalThis.HBH || {}, { accounts });
  refreshNav(); renderSheet(); hud();
  applyOfflineOnBoot();
  syncBillsTraffic(gameNow());
  void refreshBillsStatus();
  running = true;
  last = performance.now();
  requestAnimationFrame(loop);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (DRIVE) endDrive('hidden'); applyRuntimeProgress(gameNow());save();}
    else { last = performance.now(); applyOfflineOnBoot(); syncBillsTraffic(gameNow()); void refreshBillsStatus(); }
  });
  maybeDriveIntro();
}

boot().catch((e) => {
  console.error(e);
  $('loading').textContent = 'Failed to load map: ' + e.message;
});
