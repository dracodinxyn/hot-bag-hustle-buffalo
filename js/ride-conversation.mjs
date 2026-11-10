/** Persistent local minigame. UI/rendering never owns clock, identity or settlement. */
import { missionById, MAX_MISSION, FAILURE_THRESHOLD } from './ride-missions.mjs';
import { workEligibility, hiredPeople, addComplaint, personName, driverActivity } from './real-runtime.mjs';
import { getCharacter } from './characters.mjs';
import { billsActive } from './bills-event.mjs';
import { FINALE } from './story-content.mjs';
import { conversationReaction, conversationFiller, conversationWildcard, dashcamAntic, radioChatter, gpsVoiceLine, DEREHW_GAG } from './comedy.mjs';
import { isAiDriver, aiRideLine } from './ai-driver.mjs';
const good=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
export function conversationGuard(S,{carId,tripId,now}, {settled=false}={}){
 if(!good(now)||now<(S.runtime?.at||0))return {ok:false,error:'Invalid wall clock'};
 const c=S.cars?.find(c=>String(c.id)===String(carId));if(!c)return {ok:false,error:'Vehicle unavailable'};
 const t=c.trip,d=S.drivers?.find(d=>d.id===c.drv);
 if(!t||t.id!==tripId||!d||t.driverId!==d.id)return {ok:false,error:'That ride or driver changed'};
 if(c.stage<1||t.kind!=='passenger')return {ok:false,error:'Stage 2 passenger rides only; food customers stay outside'};
 if(!settled&&(!c.carry||t.settled||t.handoff||good(t.fulfilledAt)))return {ok:false,error:'Wait until the actual rider is aboard'};
 if(c.status!=='ok'||c.disabled||(!settled&&!workEligibility(S,c,now)))return {ok:false,error:'Paused: off duty, sleeping, sidequest or vehicle unavailable'};
 try{if(!getCharacter(t.customerId)||isAiDriver(t.customerId))throw Error('unknown');}catch{return {ok:false,error:'No valid human booking customer'};}
 if(hiredPeople(S).has(t.customerId))return {ok:false,error:'Hired people cannot be riders'};
 return {ok:true,c,t,d};
}
export function nextConversationMission(S){const done=new Set(S.entertain?.completed||[]);for(let i=1;i<=MAX_MISSION;i++)if(!done.has(i))return i;return MAX_MISSION+1;}
const same=(e,c,t)=>e&&e.tripId===t.id&&e.carId===c.id&&e.driverId===c.drv&&e.customerId===t.customerId;
export function startConversation(S,request){
 const g=conversationGuard(S,request);if(!g.ok)return g;const {c,t,d}=g;
 if(t.entertainment){if(!same(t.entertainment,c,t))return {ok:false,error:'Ride identity mismatch'};return {ok:true,repeated:true};}
 if((t.progress||0)>=.35)return {ok:false,error:'Too late to start fairly. Try the next passenger; watching is always free.'};
 const level=nextConversationMission(S),mission=missionById(level);if(!mission)return {ok:false,error:'All 30 missions completed'};
 S.entertain ||= {v:1,unlocked:1,completed:[],history:[]};
 S.entertain.unlocked=level;
 t.entertainment={v:1,missionId:level,tripId:t.id,carId:c.id,driverId:d.id,customerId:t.customerId,startedAt:request.now,lastActionAt:request.now,answers:[],wrong:0,score:0,status:'active',flags:{},failureApplied:false};
 syncConversation(S,c,request.now);return {ok:true,missionId:level};
}
export function syncConversation(S,c,now){
 const t=c?.trip,e=t?.entertainment;if(!same(e,c,t)||!good(now))return;
 const p=Math.max(0,Math.min(1,t.progress||0));
 if(e.missionId===30){for(const [flag,at]of [['briefcase',0],['radio',0],['potato',.5],['clowns',.68],['streamers',.78],['blackout',.82],['ufo',.86],['space',.92],['gps',.94]])if(p>=at&&!e.flags[flag]){e.flags[flag]=true;(e.milestoneAt||={})[flag]={at:now,progress:p};}if(e.status==='failed'&&e.flags.streamers&&!e.failureSceneAt)e.failureSceneAt=now;}
}
export function availableQuestion(S,c,now){
 const g=conversationGuard(S,{carId:c.id,tripId:c.trip?.id,now});if(!g.ok)return null;
 const e=c.trip.entertainment;if(!same(e,c,c.trip)||!(e.status==='active'||e.status==='failed'&&e.missionId===30))return null;
 const q=missionById(e.missionId)?.questions.find(q=>(e.status!=='failed'||q.id==='potato-drive')&&!e.answers.some(a=>a.questionId===q.id));
 if(!q||(c.trip.progress||0)<q.at)return null;
 if(q.id==='potato-drive')return q; // mission-30 wording stays verbatim; no extra branches
 const wild=conversationWildcard({tripId:c.trip.id,missionId:e.missionId,questionId:q.id});
 return {...q,choices:[...q.choices,wild]};
}
export function chooseConversation(S,request){
 const g=conversationGuard(S,request);if(!g.ok)return g;const {c,t,d}=g,e=t.entertainment;
 if(!same(e,c,t)||!(e.status==='active'||e.status==='failed'&&e.missionId===30&&request.questionId==='potato-drive'))return {ok:false,error:'No active conversation on this ride'};
 if(request.now<e.lastActionAt)return {ok:false,error:'Clock moved backward; choice not applied'};
 if(e.answers.some(a=>a.questionId===request.questionId))return {ok:false,error:'Already answered'};
 const q=availableQuestion(S,c,request.now);if(!q||q.id!==request.questionId)return {ok:false,error:'That question is not due on the actual route'};
 const a=q.choices.find(a=>a.id===request.choiceId);if(!a)return {ok:false,error:'Unknown response'};
 e.answers.push({questionId:q.id,choiceId:a.id,at:request.now,progress:t.progress||0});e.lastActionAt=request.now;e.score+=a.points;e.wrong+=a.bad?1:0;e.lastReaction=conversationReaction({bad:!!a.bad,points:a.points,tripId:t.id,questionId:q.id,choiceId:a.id});
 if(q.id==='potato-drive'){e.potatoChoice=a.id;e.flags[a.id==='yes'?'potatoActingDriver':'cartoonPropGun']=true;e.lastReaction=a.id==='no'?FINALE.noLine:'The potato grabs an imaginary steering wheel. Your actual employee remains assigned.';}
 if(e.wrong>=FAILURE_THRESHOLD&&!e.failureApplied){e.status='failed';e.failureApplied=true;e.failureAt=request.now;d.inc=(d.inc||0)+1;S.rating=Math.max(1,(S.rating||4)-.02);addComplaint(S,c,request.now,'disrespect');e.lastReaction=missionById(e.missionId).failure.text;}
 syncConversation(S,c,request.now);return {ok:true,failed:e.status==='failed',reaction:e.lastReaction};
}
/** Pure quote; only the existing one-time trip settlement may pay this tip. */
export function conversationTip(S,c,baseProfit,now=Date.now()){
 if(!conversationGuard(S,{carId:c?.id,tripId:c?.trip?.id,now}).ok)return 0;
 const e=c.trip?.entertainment,m=missionById(e?.missionId);
 if(!same(e,c,c.trip)||e.status!=='active'||!m||!good(baseProfit)||e.wrong>=FAILURE_THRESHOLD||e.score<1)return 0;
 if(m.questions.some(q=>!e.answers.some(a=>a.questionId===q.id)))return 0;
 return Math.round(baseProfit*Math.min(.2,Math.max(0,e.score)*.1)*100)/100;
}
export function completeConversation(S,c,now,tip){
 const t=c.trip,e=t?.entertainment;if(!same(e,c,t)||!t.settled||e.settlementRecorded||!good(now))return false;
 const m=missionById(e.missionId);if(!m)return false;
 const allAnswered=m.questions.every(q=>e.answers.some(a=>a.questionId===q.id));
 e.status=e.status==='failed'?'failed':allAnswered&&e.score>=1?'completed':allAnswered?'neutral':'unplayed';e.settlementRecorded=true;e.tip=good(tip)?tip:0;e.finishedAt=now;
 S.entertain ||= {v:1,unlocked:1,completed:[],history:[]};
 if(e.status==='completed'&&!S.entertain.completed.includes(m.id)){S.entertain.completed.push(m.id);S.entertain.unlocked=Math.min(MAX_MISSION+1,Math.max(S.entertain.unlocked,m.id+1));}
 S.entertain.history.unshift({tripId:t.id,carId:c.id,customerId:t.customerId,missionId:m.id,status:e.status,score:e.score,wrong:e.wrong,tip:e.tip,at:now});S.entertain.history=S.entertain.history.slice(0,40);return true;
}
export function dashcamSnapshot(S,carId,now){
 const c=S.cars?.find(c=>String(c.id)===String(carId));if(!c)return null;const d=S.drivers?.find(d=>d.id===c.drv),t=c.trip,e=t?.entertainment;
 const guarded=conversationGuard(S,{carId:c.id,tripId:t?.id,now});
 const f=e?.flags||{},storyLine=e?.missionId===30?(f.gps?FINALE.gps:f.space?FINALE.flavor[0]:f.ufo?'BRO. THE PARKING GARAGE HAS ABDUCTED US.':f.blackout?'Who switched off the entire budget?!':f.streamers?'That clown was ninety percent folded stationery!':f.clowns?'Why do the clowns keep getting WEIRDER?!':f.potato?(e.potatoChoice==='no'?FINALE.noLine:e.potatoChoice==='yes'?'The potato grabs an imaginary steering wheel. Your actual employee remains assigned.':FINALE.firstLine):f.radio?FINALE.radio:''):'';
 let validRider=false;try{validRider=!!getCharacter(t?.customerId)&&!hiredPeople(S).has(t?.customerId)&&!isAiDriver(t?.customerId);}catch{}
 const activity=d?driverActivity(d,now).state:'unassigned', moving=activity==='working'&&['toPick','toDrop'].includes(c.st)&&c.wp?.length;
 const antic=e?.missionId===30?'':dashcamAntic({tripId:t?.id,customerId:t?.customerId,now,progress:t?.progress||0});
 const aiLine=isAiDriver(d?.personId)&&e?.missionId!==30?aiRideLine({now,tripId:t?.id,billsClear:billsActive(S.bills,now)}):'';
 const filler=e&&e.status==='active'&&e.missionId!==30?conversationFiller({tripId:t.id,missionId:e.missionId,progress:t.progress||0,now}):'';
 const radio=radioChatter({now,carId:c.id});
 const gpsQuip=d?.personId===S.people?.derehwId||t?.customerId===S.people?.derehwId?DEREHW_GAG:gpsVoiceLine({now,billsClear:billsActive(S.bills,now),derehw:false,space:!!f.space});
 return {derehwLost:d?.personId===S.people?.derehwId||!!t?.customerId&&t.customerId===S.people?.derehwId,storyLine,carId:c.id,driverId:d?.id||null,driverPersonId:d?.personId||null,driverName:d?.name||'Empty driver seat',customerId:t?.customerId||null,customerName:t?.customerId?personName(S,t.customerId):'No customer',riderPersonId:c.stage>=1&&t?.kind==='passenger'&&c.carry&&!t?.settled&&validRider?t.customerId:null,kind:t?.kind||'none',stage:c.stage,tripId:t?.id||null,phase:c.st,progress:t?.progress||0,distanceM:t?.rideDistanceM||0,totalM:t?.rideTotalM||0,heading:c.ang||0,position:{x:c.x,y:c.y},speedMps:moving?(c.travel?.speedMps||0):0,awakeHours:(d?.life?.awakeMs||0)/3600000,tired:Math.min(1,(d?.life?.fatigueMs||0)/(48*3600000)),reckless:d?.risk||0,activity,billsClear:billsActive(S.bills,now),glamourId:S.people?.glamourId||null,entertainment:e?structuredClone(e):null,mission:e?missionById(e.missionId):null,question:guarded.ok?availableQuestion(S,c,now):null,canStart:guarded.ok&&!e&&(t.progress||0)<.35&&nextConversationMission(S)<=30,guardReason:guarded.ok?'':guarded.error,nextMission:nextConversationMission(S),antic,filler,radio,gpsQuip,aiLine};
}
