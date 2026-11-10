/** Real elapsed time / NY wall clock / OSM units; no accelerated simulation. */
export const HOUR=3600000;
const good=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
const nyFormat=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'numeric',day:'numeric',weekday:'short',hour:'numeric',minute:'numeric',second:'numeric',hourCycle:'h23'});
const WD=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
function nyClockSlow(at){
 const p=Object.fromEntries(nyFormat.formatToParts(at).map(x=>[x.type,x.value]));
 return {year:+p.year,month:+p.month,day:+p.day,hour:+p.hour,minute:+p.minute,second:+p.second,weekday:WD.indexOf(p.weekday)};
}
// R7 perf: Intl formatting dominated offline catch-up. New York's UTC offset is a whole
// number of hours and only changes on UTC hour boundaries, so the local clock inside one
// UTC hour is the hour-start clock plus elapsed minutes/seconds. Cached per UTC hour.
const hourCache=new Map();
export function nyClock(at){
 if(!good(at))throw Error('Invalid clock');
 const h0=Math.floor(at/HOUR)*HOUR;
 let b=hourCache.get(h0);
 if(!b){b=nyClockSlow(h0);if(b.minute!==0||b.second!==0)b=null;else{if(hourCache.size>512)hourCache.clear();hourCache.set(h0,b);}}
 if(!b)return nyClockSlow(at);
 const into=at-h0;
 return {year:b.year,month:b.month,day:b.day,hour:b.hour,minute:Math.floor(into/60000),second:Math.floor((into%60000)/1000),weekday:b.weekday};
}
export function elapsedWindow(checkpoint,now,capMs=8*HOUR){
 if(!good(checkpoint))throw Error('A finite persisted high-water checkpoint is required');
 if(!good(capMs))throw Error('Invalid income cap');
 const to=good(now)?Math.max(checkpoint,now):checkpoint;
 // Budget only, not automatic earnings: the runtime consumes it in eligible
 // work intervals in chronological order. Full/home/quest time is not back-paid.
 return {from:checkpoint,to,elapsedMs:to-checkpoint,incomeBudgetMs:Math.min(capMs,to-checkpoint)};
}
/** Returns both repeated instants on fall-back, none for a nonexistent spring minute. */
export function nyMinuteInstants({year,month,day,hour,minute}){
 const local=Date.UTC(year,month-1,day,hour,minute);
 if(!Number.isFinite(local))return [];
 const offsets=new Set();
 for(const delta of [-86400000,86400000]){
  const t=local+delta,p=nyClock(t);
  offsets.add(Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second)-t);
 }
 return [...offsets].map(o=>local-o).filter(t=>{const p=nyClock(t);return p.year===year&&p.month===month&&p.day===day&&p.hour===hour&&p.minute===minute;}).sort((a,b)=>a-b);
}
/** NY local wall-minute boundary, not a fixed 24h UTC increment.
 * Overlap: next actual occurrence. Gap: first valid local minute after the gap. */
export function nextNYMinute(at,minuteOfDay){
 if(!good(at)||!Number.isInteger(minuteOfDay)||minuteOfDay<0||minuteOfDay>=1440)throw Error('Invalid boundary');
 const p=nyClock(at);
 for(let d=0;d<3;d++){
  const date=new Date(Date.UTC(p.year,p.month-1,p.day+d));
  for(let gap=0;gap<=120;gap++){
   const local=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate(),0,minuteOfDay+gap));
   const hits=nyMinuteInstants({year:local.getUTCFullYear(),month:local.getUTCMonth()+1,day:local.getUTCDate(),hour:local.getUTCHours(),minute:local.getUTCMinutes()});
   if(!hits.length)continue;
   const next=hits.find(t=>t>at);if(next!==undefined)return next;
   break;
  }
 }
 throw Error('No NY boundary found');
}
/** Explicitly SIMULATED profile, not a measurement or a posted road limit. */
export function rushFactor(at,bills=false){
 if(bills)return 1;
 const p=nyClock(at),m=p.hour*60+p.minute;
 if(p.weekday>=1&&p.weekday<=5){if(m>=420&&m<540)return .65;if(m>=960&&m<1080)return .6;}
 else if(m>=660&&m<1020)return .92;
 return 1;
}
export function parseMaxspeed(value){
 const m=String(value??'').trim().match(/^(\d+(?:\.\d+)?)\s*(mph|km\/h|kph)?$/i);
 if(!m)return null;
 const n=Number(m[1]);if(!Number.isFinite(n)||n<=0)return null;
 const mps=n*(m[2]?.toLowerCase()==='mph'?.44704:1/3.6);
 return Number.isFinite(mps)?mps:null;
}
/** Uninterpreted conditional/lane limits must not be claimed as known posted limits. */
export function roadLimit(tags={},direction='forward',estimatedMph=18){
 if(!good(estimatedMph)||estimatedMph===0)throw Error('Invalid estimated speed');
 const conditional=Object.keys(tags).some(k=>k.startsWith('maxspeed')&&(k.includes('conditional')||k.includes('lanes')));
 const raw=tags['maxspeed:'+direction]??tags.maxspeed;
 const limit=conditional?null:parseMaxspeed(raw);
 return {mps:limit??estimatedMph*.44704,source:limit===null?'estimated':'osm',raw:raw??null};
}
export function roadSpeed(limit,at,{desiredMps=limit.mps,congestion=0,bills=false}={}){
 if(!Number.isFinite(limit.mps)||limit.mps<=0||!Number.isFinite(desiredMps)||desiredMps<=0)throw Error('Invalid speed');
 if(!Number.isFinite(congestion))throw Error('Invalid simulated congestion');
 const factor=bills?1:rushFactor(at)*(1-.7*Math.max(0,Math.min(1,congestion)));
 return Math.min(limit.mps,desiredMps)*factor;
}
/** Persistable distance cursor. Work is proportional to traversed edges, never seconds. */
export function advanceRoute(edges,cursor,elapsedMs,speedForEdge){
 if(!Array.isArray(edges)||!good(elapsedMs))throw Error('Invalid route');
 const state={edgeIndex:cursor?.edgeIndex??0,remainingM:cursor?.remainingM??null,completed:!!cursor?.completed};
 if(!Number.isInteger(state.edgeIndex)||state.edgeIndex<0||state.edgeIndex>edges.length)throw Error('Invalid route cursor');
 let leftMs=elapsedMs,movedM=0,steps=0;
 if(state.completed)return {state,leftMs,movedM,steps};
 while(state.edgeIndex<edges.length){
  const edge=edges[state.edgeIndex];if(!good(edge.l))throw Error('Invalid edge length');
  const remain=state.remainingM??edge.l;if(!good(remain)||remain>edge.l)throw Error('Invalid remaining distance');
  const speed=speedForEdge(edge,state.edgeIndex);if(!Number.isFinite(speed)||speed<=0)throw Error('Invalid road speed');
  const needMs=remain/speed*1000;steps++;
  if(leftMs<needMs){const moved=leftMs/1000*speed;movedM+=moved;state.remainingM=remain-moved;leftMs=0;break;}
  leftMs-=needMs;movedM+=remain;state.edgeIndex++;state.remainingM=null;
 }
 if(state.edgeIndex===edges.length){state.completed=true;state.remainingM=0;}
 return {state,leftMs,movedM,steps};
}
export function routeETA(edges,cursor,speedForEdge,{pickupSeconds=0,dropoffSeconds=0}={}){
 if(!good(pickupSeconds)||!good(dropoffSeconds))throw Error('Invalid wait');
 if(cursor?.completed)return 0;
 let seconds=pickupSeconds+dropoffSeconds;
 for(let i=cursor?.edgeIndex??0;i<edges.length;i++){
  const meters=i===(cursor?.edgeIndex??0)?cursor?.remainingM??edges[i].l:edges[i].l;
  const speed=speedForEdge(edges[i],i);if(!good(meters)||!Number.isFinite(speed)||speed<=0)throw Error('Invalid ETA');
  seconds+=meters/speed;
 }
 return seconds;
}
