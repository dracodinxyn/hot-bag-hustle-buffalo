/** One persisted real wall clock for route work, shifts, fatigue and manual offline stash. */
import { renderGlamourCutout } from './glamour-cutout.mjs';
import { turboBreakpoints } from './turbo.mjs';
import { CHARACTERS, renderPortraitSvg, escapeXml } from './characters.mjs';
import { AI_DRIVER, AI_DRIVER_ID, isAiDriver } from './ai-driver.mjs';
import { complaintText, complimentText } from './comedy.mjs';
import { tickService, ensureShop } from './mechanic-shop.mjs';
import { ensureReports, maybeDriverReport, maybeNewsBlip } from './reports.mjs';
import { HOUR, nyClock, nextNYMinute } from './clock-road.mjs';
import { billsBreakpoints } from './bills-event.mjs';
import { emptyStash, STASH_CAP_MS } from './offline-stash.mjs';
const peopleById=new Map(CHARACTERS.map(p=>[p.id,p]));
peopleById.set(AI_DRIVER_ID,AI_DRIVER);
const getCharacter=id=>isAiDriver(id)?AI_DRIVER:peopleById.get(id);
const activityCache=new WeakMap();
const valid=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
export const REALTIME_VERSION=1;
export function personName(S,id){return id===S.people?.derehwId?'D’erehw':S.people?.aliases?.[id]||getCharacter(id)?.name.display||'Mystery customer';}
export function portraitForPerson(S,id,opts={}){const p=getCharacter(id);if(!p)return '';const name=personName(S,id);if(!isAiDriver(id)){const glamour=renderGlamourCutout(S,id,{...opts,name});if(glamour)return glamour;}return renderPortraitSvg({...p,name:{...p.name,display:name}},opts).replace(/(<svg\b[^>]*>)/,'$1<title>'+escapeXml(name)+'</title>');}
export function hiredPeople(S){return new Set((S.drivers||[]).map(d=>d.personId).filter(Boolean));}
export function activeCustomerIds(S){return new Set((S.cars||[]).map(c=>c.trip&&!c.trip.settled?c.trip.customerId:null).filter(Boolean));}
export function availablePeople(S,{applicants=false}={}){const used=hiredPeople(S);if(applicants){for(const id of activeCustomerIds(S))used.add(id);const humans=CHARACTERS.filter(p=>!used.has(p.id));return used.has(AI_DRIVER_ID)?humans:[AI_DRIVER,...humans];}return CHARACTERS.filter(p=>!used.has(p.id));}
export function ensurePeople(S){
 if(!S.people||S.people.v!==1){const women=CHARACTERS.filter(p=>p.pronouns==='she/her');S.people={v:1,glamourId:women[Math.floor(Math.random()*women.length)].id,derehwId:CHARACTERS.find(p=>p.pronouns==='he/him').id};}
 if(getCharacter(S.people.glamourId)?.pronouns!=='she/her'){const women=CHARACTERS.filter(p=>p.pronouns==='she/her');S.people.glamourId=women[Math.floor(Math.random()*women.length)].id;}
 S.people.glamourAgeYears=28; // authored adult; only this one stable pool identity receives the cutout
 const used=new Set();
 for(const d of [...(S.drivers||[]),...(S.apps||[])]){
  if(!getCharacter(d.personId)||used.has(d.personId)){
   const offset=Math.abs(Number(d.id)||0)%CHARACTERS.length;
   const p=CHARACTERS.find((_,i)=>{const id=CHARACTERS[(i+offset)%CHARACTERS.length].id;return !used.has(id)&&id!==S.people.derehwId;});
   // Stable assignment without changing legacy driver IDs/names/stats or quest references.
   if(p){const i=CHARACTERS.indexOf(p);d.personId=CHARACTERS[(i+offset)%CHARACTERS.length].id;}
  }
  if(d.personId)used.add(d.personId);
 }
 S.people.aliases ||= {};
 for(const d of S.drivers||[]){if(!d.personId)continue;if(d.personId===S.people.derehwId)d.name='D’erehw';else if(!S.people.aliases[d.personId])S.people.aliases[d.personId]=d.name||getCharacter(d.personId)?.name.display;d.name=personName(S,d.personId);}
 for(const a of S.apps||[])if(a.personId)a.name=personName(S,a.personId);
 return S.people;
}
export function questReservedAt(S,c,t){return Object.values(S.quests?.quests||{}).some(q=>valid(q.assignedAt)&&valid(q.endsAt)&&t>=q.assignedAt&&t<q.endsAt&&(String(q.carId)===String(c.id)||String(q.driverId)===String(c.drv)));}
function driverReservedAt(S,d,t){return Object.values(S.quests?.quests||{}).some(q=>valid(q.assignedAt)&&valid(q.endsAt)&&t>=q.assignedAt&&t<q.endsAt&&String(q.driverId)===String(d.id));}
export function initDriverLife(d,at){
 if(isAiDriver(d.personId)){
  d.schedule={startMin:0,endMin:1440,sleepStartMin:0,sleepEndMin:0,days:[0,1,2,3,4,5,6]};
  if(d.life&&valid(d.life.at)){d.life.fatigueMs=0;d.life.deferSleepUntil=0;return d.life;}
  d.life={v:1,at,awakeSince:at,awakeMs:0,fatigueMs:0,sleepRunMs:0,trackedSince:at,deferSleepUntil:0,autonomous:true};
  return d.life;
 }
 if(d.life&&valid(d.life.at))return d.life;
 const p=getCharacter(d.personId),start=[0,240,480,720,960,1200][(p?.index??Math.abs(Number(d.id)||0))%6];
 d.schedule ||= {startMin:start,endMin:(start+480)%1440,sleepStartMin:(start+960)%1440,sleepEndMin:start,days:p?.index%3===0?[0,2,3,5,6]:[1,2,3,4,5]};
 d.life={v:1,at,awakeSince:at,awakeMs:0,fatigueMs:0,sleepRunMs:0,trackedSince:at,
  // This authored trait can defer sleep for actual 72 hours, never simulated days.
  deferSleepUntil:p?.gameplay.sleepDeprivationProne?at+72*HOUR:0};return d.life;
}
const inBand=(m,start,end)=>start<end?m>=start&&m<end:m>=start||m<end;
function activityState(d,t){
 if(isAiDriver(d.personId))return t<(d.life?.cooldownUntil||0)?'recovering':'working';
 const p=nyClock(t),m=p.hour*60+p.minute,s=d.schedule;
 let day=p.weekday;if(s.endMin<s.startMin&&m<s.endMin)day=(day+6)%7;
 const sleeping=inBand(m,s.sleepStartMin,s.sleepEndMin)&&!(t<(d.life?.deferSleepUntil||0));
 const working=(s.days||[0,1,2,3,4,5,6]).includes(day)&&inBand(m,s.startMin,s.endMin);
 return sleeping?'sleeping':t<(d.life?.cooldownUntil||0)?'recovering':working?'working':'home';
}
export function driverActivity(d,t,{reserved=false}={}){
 if(isAiDriver(d?.personId)&&!reserved){const state=activityState(d,t);const cd=d.life?.cooldownUntil||0;return {state,canWork:state==='working',nextAt:cd>t?cd:Infinity};}
 if(!d?.schedule||reserved)return {state:reserved?'quest':'working',canWork:!reserved,nextAt:Infinity};
 const key=Math.floor(t/60000)+':'+(d.life?.deferSleepUntil||0)+':'+(d.life?.cooldownUntil||0)+':'+JSON.stringify(d.schedule);
 const cached=activityCache.get(d);if(cached?.key===key&&t<cached.value.nextAt)return cached.value;
 const s=d.schedule,state=activityState(d,t);let cursor=t,nextAt=Infinity;
 // Skip no-op off-day shift boundaries: nextAt means an actual state change.
 for(let i=0;i<32;i++){
  const boundaries=[s.startMin,s.endMin,s.sleepStartMin,s.sleepEndMin].map(m=>nextNYMinute(cursor,m));
  for(const b of [d.life?.deferSleepUntil,d.life?.cooldownUntil])if(b>cursor)boundaries.push(b);
  const next=Math.min(...boundaries);if(activityState(d,next)!==state){nextAt=next;break;}cursor=next;
 }
 const value={state,canWork:state==='working',nextAt};activityCache.set(d,{key,value});return value;
}

export function workEligibility(S,c,t){
 if(!c||c.status!=='ok'||c.disabled||!c.drv||questReservedAt(S,c,t))return false;
 if(valid(c.assignedAt)&&t<c.assignedAt||valid(c.trip?.startedAt)&&t<c.trip.startedAt)return false;
 const d=S.drivers.find(d=>d.id===c.drv);return !!d&&driverActivity(d,t).canWork;
}
export function fatigueRisk(d,c){if(isAiDriver(d?.personId))return Math.max(.01,(Number(d.risk)||0)*.07);const awake=(d.life?.awakeMs||0)/HOUR,debt=(d.life?.fatigueMs||0)/HOUR;
 const severe=awake>=72?12:awake>=48?6:awake>=24?2.5:1;
 return Math.max(.01,(Number(d.risk)||0)*.07+(1-(Number(d.rel)||0))*.03)*severe*(1+Math.min(3,debt/24))*(1-.08*(c.p?.tir||0))*(1-.07*(c.p?.bod||0));}
export function advanceDriverLife(S,d,to){
 if(isAiDriver(d?.personId)){const l=initDriverLife(d,to);if(!valid(to)||to<=l.at)return;l.awakeMs=(l.awakeMs||0)+(to-l.at);l.at=to;l.fatigueMs=0;l.sleepRunMs=0;return;}
 const l=initDriverLife(d,to);if(!valid(to)||to<=l.at)return;
 // Standard 8h sleep/16h awake pattern + <=72h authored deferral has recovered
 // capped fatigue after 14d; skip old cycles analytically rather than iterating years.
 if(to-l.at>14*24*HOUR&&to>(l.deferSleepUntil||0)+14*24*HOUR){l.at=to-14*24*HOUR;l.fatigueMs=0;l.awakeSince=l.at;l.awakeMs=0;l.sleepRunMs=0;}
 let guard=0;
 while(l.at<to&&guard++<256){
  const reserved=driverReservedAt(S,d,l.at),a=driverActivity(d,l.at,{reserved});
  let end=Math.min(to,a.nextAt);
  for(const q of Object.values(S.quests?.quests||{}))for(const b of [q.assignedAt,q.endsAt])if(valid(b)&&b>l.at&&b<end&&String(q.driverId)===String(d.id))end=b;
  if(!(end>l.at))break;
  const dt=end-l.at;
  if(a.state==='sleeping'){l.sleepRunMs+=dt;l.fatigueMs=Math.max(0,l.fatigueMs-dt*3);if(l.sleepRunMs>=6*HOUR){l.awakeSince=end;l.awakeMs=0;}}
  else{if(l.sleepRunMs>=6*HOUR)l.awakeSince=l.at;l.sleepRunMs=0;l.awakeMs=Math.max(0,end-l.awakeSince);l.fatigueMs=Math.min(96*HOUR,l.fatigueMs+dt);}
  l.at=end;
 }
 if(l.at<to)l.at=to; // bounded fail-closed catch-up; never grants work/rewards here
}
export function ensureRuntime(S,now){
 if(!valid(now))return false;
 ensurePeople(S);ensureShop(S);ensureReports(S,now);S.complaints ||= [];S.compliments ||= [];
 if(!S.runtime||S.runtime.v!==REALTIME_VERSION||!valid(S.runtime.at)){
  const high=valid(S.stash?.lastAccountedAt)?S.stash.lastAccountedAt:0;
  const at=Math.max(now,high);S.runtime={v:REALTIME_VERSION,at,seq:0,receipts:[],migratedAt:at};
  for(const c of S.cars||[]){c.trip=null;/* No replay/back-pay of pre-runtime jobs. */}
 }
 for(const d of S.drivers||[])initDriverLife(d,S.runtime.at);
 S.stash ||= emptyStash(S.runtime.at);
 S.stash.amount=valid(S.stash.amount)?S.stash.amount:0;
 S.stash.accruedMs=valid(S.stash.accruedMs)?Math.min(STASH_CAP_MS,S.stash.accruedMs):0;
 S.stash.lastAccountedAt=Math.max(valid(S.stash.lastAccountedAt)?S.stash.lastAccountedAt:0,S.runtime.at);
 return true;
}
/** Actual app calls this for BOTH foreground and background. No scalar /90 estimator. */
export function advanceRealWorld(S,now,{offline=false,move,tick=()=>{},setClock=()=>{}}={}){
 if(!ensureRuntime(S,now)||now<=S.runtime.at){if(ensureRuntime(S,now))tickService(S,now);return {advancedMs:0,segments:0};}
 tickService(S,S.runtime.at);
 const from=S.runtime.at;let at=from,segments=0;let limited=false;
 while(at<now&&segments++<4096){
  setClock(at);tick(at);
  if(segments>1)tickService(S,at); // R7: cars that finish shop service mid-catch-up go back to work
  const eligible=(S.cars||[]).filter(c=>workEligibility(S,c,at));
  let end=now;
  if(eligible.length)end=Math.min(end,(Math.floor(at/60000)+1)*60000);
  for(const d of S.drivers||[])end=Math.min(end,driverActivity(d,at,{reserved:driverReservedAt(S,d,at)}).nextAt);
  for(const q of Object.values(S.quests?.quests||{}))for(const b of [q.assignedAt,q.endsAt])if(valid(b)&&b>at)end=Math.min(end,b);
  for(const b of billsBreakpoints(S.bills))if(b>at)end=Math.min(end,b);
  for(const b of turboBreakpoints(S))if(b>at)end=Math.min(end,b); // R7: constant driving scale per segment
  for(const c of S.cars||[])if(c.status==='servicing'&&valid(c.serviceUntil)&&c.serviceUntil>at)end=Math.min(end,c.serviceUntil);
  for(const c of S.cars||[])for(const b of [c.assignedAt,c.trip?.startedAt])if(valid(b)&&b>at)end=Math.min(end,b);
  const remaining=STASH_CAP_MS-S.stash.accruedMs;
  if(offline&&remaining<=0){limited=true;break;}
  if(offline&&eligible.length)end=Math.min(end,at+remaining);
  if(!(end>at)){limited=true;break;}
  for(const c of eligible)move?.(c,(end-at)/1000,at,{offline});
  if(offline&&eligible.length)S.stash.accruedMs=Math.min(STASH_CAP_MS,S.stash.accruedMs+end-at);
  for(const d of S.drivers||[])advanceDriverLife(S,d,end);
  at=end;
 }
 for(const d of S.drivers||[])advanceDriverLife(S,d,now);
 S.runtime.at=now;S.stash.lastAccountedAt=Math.max(S.stash.lastAccountedAt,now);setClock(now);tick(now);setClock(null);
 tickService(S,now);
 if(!offline){maybeDriverReport(S,now);maybeNewsBlip(S,now);}
 if(limited||at<now)S.runtime.catchupLimitedAt=now;
 return {advancedMs:now-from,segments:Math.min(segments,4096),limited:limited||at<now};
}
export function settleTrip(S,c,amount,at,{offline=false}={}){
 const t=c.trip;if(!t||t.settled||!valid(amount)||!valid(at)||!workEligibility(S,c,at))return false;
 S.runtime.receipts ||= [];if(S.runtime.receipts.includes(t.id))return false;
 if(!Number.isFinite((offline?S.stash.amount:S.cash)+amount))return false;
 t.settled=true;t.settledAt=at;t.paid=amount;t.payment=offline?'stash':'cash';
 if(offline)S.stash.amount+=amount;else S.cash+=amount;
 S.st.earned+=amount;S.st.del++;c.trips=(c.trips||0)+1;
 S.runtime.receipts.push(t.id);S.runtime.receipts=S.runtime.receipts.slice(-256);
 S.tripHistory ||= [];S.tripHistory.unshift({id:t.id,carId:c.id,driverId:c.drv,customerId:t.customerId,kind:t.kind,startedAt:t.startedAt,fulfilledAt:t.fulfilledAt??at,settledAt:at,distanceM:t.distanceM,paid:amount,payment:t.payment});S.tripHistory=S.tripHistory.slice(0,40);
 return true;
}
export function reconcileCustomers(S){const hired=hiredPeople(S);
 for(const c of S.cars||[]){const t=c.trip;if(!t||t.settled||!hired.has(t.customerId))continue;
  // Hiring onboard customers is guarded in UI/handler; this repairs malformed/legacy states.
  const replacement=availablePeople(S).find(p=>!activeCustomerIds(S).has(p.id));
  t.customerId=replacement?.id||null;if(!replacement){c.trip=null;c.st='idle';c.wp=[];c.carry=false;}
 }
}
export function addComplaint(S,c,at,reason){const t=c.trip;if(!t?.customerId)return;
 S.complaints ||= [];if(S.complaints.some(q=>q.tripId===t.id&&q.reason===reason))return;
 const text=complaintText({reason,tripId:t.id,customerId:t.customerId,at});
 S.complaints.unshift({id:t.id+':'+reason,tripId:t.id,customerId:t.customerId,driverId:c.drv,at,reason,text});S.complaints=S.complaints.slice(0,40);
}
export function addCompliment(S,c,at){const t=c.trip;if(!t?.customerId)return;
 S.compliments ||= [];if(S.compliments.some(q=>q.tripId===t.id))return;
 const text=complimentText({tripId:t.id,customerId:t.customerId,at});
 S.compliments.unshift({id:t.id+':nice',tripId:t.id,customerId:t.customerId,driverId:c.drv,at,reason:'compliment',text});S.compliments=S.compliments.slice(0,40);
}
