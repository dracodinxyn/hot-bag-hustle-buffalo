/** Free public Bills schedule-page observations, NOT real-world traffic data.
 * Only explicit rendered live labels activate. Calendar kickoff slots never do.
 * Observations expire after 90s; unknown/stale/postponed/final fail closed.
 */
export const BILLS_SOURCE_URL = 'https://www.buffalobills.com/schedule/';
export const BILLS_CALENDAR_URL = 'https://www.buffalobills.com/api/addToCalendar/ag/s?text=';
export const BILLS_POLL_MS = 60_000;
export const BILLS_TTL_MS = 90_000;
const time = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
export const emptyBillsEvent = () => ({ v: 1, source: BILLS_SOURCE_URL, checkedAt: 0, status: 'unavailable', windows: [] });
const attr = (tag, name) => tag.match(new RegExp('\\b'+name+'=["\']([^"\']*)["\']','i'))?.[1] || '';
const text = html => html.replace(/<[^>]*>/g, ' ').replace(/&(?:nbsp|middot);/g,' ').replace(/\s+/g,' ').trim();
function kickoff(value) {
  const m = value.match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2}) ([+-]\d{2}:\d{2})$/);
  return m ? Date.parse(`${m[3]}-${m[1]}-${m[2]}T${m[4]}:${m[5]}:${m[6]}${m[7]}`) : NaN;
}
/** Parse public, visible card headers only. Never execute scripts or call hidden feeds. */
export function parseOfficialBillsPage(html, observedAt) {
  if (typeof html !== 'string' || !time(observedAt)) throw Error('Invalid Bills observation');
  const clean = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,'');
  const cards = [...clean.matchAll(/<div\b[^>]*\bdata-livehandler=["']schedule["'][^>]*>/gi)];
  if (!cards.length) throw Error('Official Bills page format unavailable');
  const reports = [];
  for (let i = 0; i < cards.length; i++) {
    const tag = cards[i][0], id = attr(tag,'data-gameid');
    if (!id) continue;
    const body = clean.slice(cards[i].index, cards[i+1]?.index ?? clean.length);
    const header = body.match(/<p\b[^>]*class=["'][^"']*nfl-o-matchup-cards__date-info[^"']*["'][^>]*>([\s\S]*?)<\/p>/i);
    if (!header) continue;
    const label = text(header[1]).toUpperCase(), at = kickoff(attr(tag,'data-gametime'));
    let status = 'unknown';
    if (/\b(?:FINAL|CANCELLED|CANCELED|POSTPONED|SUSPENDED|DELAYED)\b/.test(label)) status = 'inactive';
    else if (/\b(?:LIVE|IN PROGRESS|Q[1-4]|[1-4](?:ST|ND|RD|TH) QUARTER|HALFTIME|OVERTIME|OT)\b/.test(label)
      && time(at) && at <= observedAt + 300_000 && observedAt - at < 12*3600_000) status = 'live';
    else if (/\bTBD\b|\b[AP]M\b/.test(label)) status = 'scheduled';
    reports.push({ id, kickoffAt: time(at) ? at : null, status });
  }
  if (!reports.length) throw Error('Official Bills card statuses unavailable');
  return reports;
}
export function billsWindows(state) {
  return (Array.isArray(state?.windows) ? state.windows : []).filter(w =>
    time(w.startAt) && time(w.endAt) && w.endAt > w.startAt);
}
export function billsActive(state, now) {
  return time(now) && billsWindows(state).some(w => now >= w.startAt && now < w.endAt);
}
export const foodProfitMultiplier = (car, active) => active && (car?.stage ?? 0) === 0 ? 2 : 1;
/** Observations start NOW, never at an earlier kickoff; no retroactive absence bonus. */
export function observeBillsPage(previous, reports, now) {
  const prev = previous || emptyBillsEvent();
  if (!time(now) || now < (prev.checkedAt || 0) || !Array.isArray(reports)) return prev;
  const live = reports.filter(r => r.status === 'live');
  // A malformed page with >1 concurrent Bills game is not a trustworthy live signal.
  const current = live.length === 1 ? live[0] : null;
  const windows = billsWindows(prev).filter(w => w.endAt >= now - 48*3600_000)
    .map(w => ({ ...w, endAt: w.endAt > now && w.id !== current?.id ? now : w.endAt }))
    .filter(w => w.endAt > w.startAt);
  if (current) {
    const recent = windows.findLast(w => w.id === current.id && w.endAt >= now);
    if (recent) recent.endAt = now + BILLS_TTL_MS;
    else windows.push({ id: current.id, startAt: now, endAt: now + BILLS_TTL_MS });
  }
  return { v: 1, source: BILLS_SOURCE_URL, checkedAt: now, status: current ? 'live' : reports.length > 0 && reports.every(r => r.status === 'scheduled' || r.status === 'inactive') ? 'not-playing' : 'unavailable', windows };
}
export function billsBreakpoints(state) {
  return billsWindows(state).flatMap(w => [w.startAt,w.endAt]);
}
export async function readBillsPage(fetcher = globalThis.fetch, now = Date.now()) {
  if (!time(now)) throw Error('Invalid wall clock');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const r = await fetcher(BILLS_SOURCE_URL, { mode: 'cors', credentials: 'omit', cache: 'no-store', signal: controller.signal });
    if (!r.ok) throw Error(`Bills public page HTTP ${r.status}`);
    const date = Date.parse(r.headers?.get('date') || '');
    const age = Number(r.headers?.get('age') || 0);
    if (Number.isFinite(date) && (now - date > BILLS_TTL_MS || date - now > 300_000) || age > BILLS_TTL_MS/1000) throw Error('Bills public page is stale');
    return parseOfficialBillsPage(await r.text(), now);
  } finally { clearTimeout(timeout); }
}
