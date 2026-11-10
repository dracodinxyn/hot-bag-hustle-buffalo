/** HTML builders for the R7 panels (Pass, Stats, Token shop, ticker). DOM-free strings. */
import { escapeXml } from './characters.mjs';
import { passSummary, currentTasks, tierReward, TIER_COUNT, xpForTier } from './bagel-pass.mjs';
import { computeStats } from './stats.mjs';
import { GOALS, goalProgress, BOOSTS, COSMETICS, nextGoals, activeBoostMul } from './goals.mjs';
import { activeEvent, eventsForMonth } from './random-events.mjs';
import { PACKS, packOdds } from './hot-tokens.mjs';
import { TOKEN_BUNDLES } from './token-store-config.mjs';
import { TURBOS, TURBO_TOKEN_PRICE, activeTurbo, BASE_SPEED_SCALE } from './turbo.mjs';

const esc = (s) => escapeXml(String(s ?? ''));
const bar = (frac, cls = '') => `<div class="meter ${cls}"><i style="width:${Math.round(Math.max(0, Math.min(1, frac)) * 100)}%"></i></div>`;
const dur = (ms) => { const m = Math.max(0, Math.round(ms / 60000)); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`; };

export function renderEventTicker(S, now) {
  const e = activeEvent(S, now);
  const t = activeTurbo(S, now);
  const b = S?.econ?.activeBoost && now < S.econ.activeBoost.until && now >= S.econ.activeBoost.from ? S.econ.activeBoost : null;
  const bits = [];
  if (t) bits.push(`<span class="tick turbo">🔥 TURBO ×${t.mult} · ${dur(t.until - now)} left</span>`);
  if (e) bits.push(`<span class="tick ev">📣 ${esc(e.title)}${e.payMul !== 1 ? ` · pay ×${e.payMul}` : ''} · ${dur(e.until - now)}</span>`);
  if (b) bits.push(`<span class="tick bo">⚡ ${esc(BOOSTS[b.id]?.name || 'Boost')} · ${dur(b.until - now)}</span>`);
  if (!bits.length) bits.push(`<span class="tick idle">⏩ Driving at ${BASE_SPEED_SCALE}× · next random event: soon-ish (Sal is “working on it”)</span>`);
  return bits.join('');
}

export function nextGoalLine(S) {
  const g = nextGoals(S, 1)[0];
  if (!g) return '🏆 Every goal done. Go outside. (Don’t.)';
  const p = goalProgress(S, g);
  const have = g.metric === 'earned' ? '$' + Math.floor(p.have).toLocaleString('en-US') : g.metric === 'miles' ? p.have.toFixed(1) : Math.floor(Math.max(0, p.have));
  return `🎯 ${g.title} · ${have}/${g.metric === 'earned' ? '$' + g.target.toLocaleString('en-US') : g.target.toLocaleString('en-US')}`;
}

function lockerHtml(S, now) {
  const inv = S?.econ?.boostInv || {}, tinv = S?.econ?.turboInv || {};
  const boosts = Object.entries(inv).filter(([, n]) => n > 0).map(([id, n]) => `<div class="loot"><b>⚡ ${esc(BOOSTS[id]?.name || id)} ×${n}</b><span class="muted">${esc(BOOSTS[id]?.joke || '')}</span><button class="btn sm" data-boost="${id}">Pop it</button></div>`);
  const turbos = Object.entries(tinv).filter(([, n]) => n > 0).map(([id, n]) => `<div class="loot hot"><b>🔥 ${esc(TURBOS[id]?.name || id)} ×${n}</b><span class="muted">Driving speed ×${TURBOS[id]?.mult} on top of the ${BASE_SPEED_SCALE}× base. Highest active turbo wins; they don’t stack. Runs on the real clock.</span><button class="btn sm hotbtn" data-turbo="${id}">IGNITE</button></div>`);
  const owned = S?.cosmetics?.owned || [];
  const cos = owned.map((id) => { const c = COSMETICS[id]; if (!c) return ''; const on = S.cosmetics.paint === id || S.cosmetics.title === id; return `<button class="chip ${on ? 'on' : ''}" data-cosmetic="${id}">${c.kind === 'paint' ? `<i class="swatch" style="background:${c.color}"></i>` : '🏷️'} ${esc(c.name)}</button>`; }).join('');
  return `<div class="card"><h3>🧰 Locker</h3>${turbos.join('') || ''}${boosts.join('') || ''}${!turbos.length && !boosts.length ? '<p class="muted">No boosts or turbos yet. Earn them from goals, pass tiers and booster packs.</p>' : ''}
    <h4>Cosmetics</h4>${cos || '<p class="muted">Nothing yet. Your fleet is wearing factory rust.</p>'}</div>`;
}

export function renderPassHtml(S, now, { fmt = (n) => '$' + Math.round(n), ratePerMin = 0, fleet = 1 } = {}) {
  const ps = passSummary(S, now);
  const tasks = currentTasks(S, now, { fleet, ratePerMin });
  const taskRow = (t, weekly) => `<div class="task ${t.done ? 'done' : ''}"><div><b>${esc(t.text)}</b>${bar(t.have / t.target)}<span class="muted">${t.counter === 'earn' ? fmt(t.have) : Math.floor(t.have)}/${t.counter === 'earn' ? fmt(t.target) : t.target} · +${t.xp} XP · +${weekly ? 10 : 2} 🔥</span></div>${t.done ? '<span class="stamp">PAID</span>' : `<button class="btn sm ${t.ready ? 'g' : ''}" data-task="${t.id}" ${t.ready ? '' : 'disabled'}>Claim</button>`}</div>`;
  const tiers = [];
  for (let n = 1; n <= TIER_COUNT; n++) {
    const r = tierReward(n), reached = ps.tier >= n, claimed = (S.pass?.claimed || []).includes(n);
    tiers.push(`<div class="tier ${reached ? 'reached' : ''} ${claimed ? 'claimed' : ''} ${n % 5 === 0 ? 'big' : ''}"><span class="tn">${n}</span><span class="tl">${esc(r.label)}</span>${reached && !claimed ? `<button class="btn sm g" data-tier="${n}">Claim</button>` : claimed ? '<span class="stamp">✓</span>' : ''}</div>`);
  }
  return `<div class="passHead"><div class="bagel">🥯</div><div><h3>${esc(ps.season.name)}</h3><div class="muted">${esc(ps.season.tagline || '')}</div><div class="muted">${ps.daysLeft} days left · free track only · no real money</div></div></div>
    <div class="card"><h3>Tier ${ps.tier}/${TIER_COUNT} <span class="muted">· ${ps.xp.toLocaleString('en-US')} XP</span></h3>${bar(ps.into / ps.need, 'xp')}<div class="muted">${ps.tier < TIER_COUNT ? `${ps.into}/${ps.need} XP to tier ${ps.tier + 1}` : `Bonus schmear: ${ps.into}/${ps.need}`}</div>
    <div class="row"><button class="btn sm ${ps.checkedIn ? '' : 'g'}" data-checkin="1" ${ps.checkedIn ? 'disabled' : ''}>${ps.checkedIn ? `Clocked in · ${ps.streak}-day streak` : '⏰ Clock in (daily XP)'}</button>${ps.bonusAvail > 0 ? '<button class="btn sm g" data-schmear="1">Claim bonus schmear</button>' : ''}<button class="btn sm" data-opentokens="1">🔥 ${(S.tokens?.balance || 0).toLocaleString('en-US')} Hot Tokens · shop</button></div></div>
    <div class="card"><h3>📋 Today’s hustle <span class="muted">(resets midnight NY)</span></h3>${tasks.daily.map((t) => taskRow(t, false)).join('')}</div>
    <div class="card"><h3>🗓️ This week</h3>${tasks.weekly.map((t) => taskRow(t, true)).join('')}</div>
    ${lockerHtml(S, now)}
    <div class="card"><h3>🎟️ Reward track</h3><div class="tiers">${tiers.join('')}</div></div>
    ${(S.pass?.archive || []).length ? `<div class="card muted">Past seasons: ${(S.pass.archive).map((a) => `${esc(a.seasonId)} (tier ${a.tier})`).join(' · ')}</div>` : ''}`;
}

export function renderStatsHtml(S, now, { fmt = (n) => '$' + Math.round(n), rival = 'Speedy Spoon Co.', isWorking } = {}) {
  const st = computeStats(S, now, { isWorking });
  const cell = (k, v, sub = '') => `<div class="stat"><span class="k">${k}</span><b>${v}</b>${sub ? `<span class="muted">${sub}</span>` : ''}</div>`;
  const grid = [
    cell('Total wealth', fmt(st.total_wealth), 'cash + stash + fleet + shop'),
    cell('Current rate', fmt(st.current_rate) + '/min', st.live_rate == null ? 'estimate (no trips last 15m)' : 'last 15 min, actual'),
    cell('Lifetime cash', fmt(st.total_cash_earned)),
    cell('Miles driven', st.miles_driven.toLocaleString('en-US')),
    cell('Drivers', st.drivers_count),
    cell('Cars', `${st.cars_count}`, `${st.cars_working} working · ${st.cars_in_shop} in shop`),
    cell('Deliveries', st.deliveries.toLocaleString('en-US'), `avg ${fmt(st.avg_pay)}/trip`),
    cell('Missions', st.missions_completed, `${st.ride_missions}/30 ride · ${st.sidequests} sidequests`),
    cell('Fleet value', fmt(st.fleet_value)),
    cell('Peak rate', fmt(st.peak_rate) + '/min'),
    cell('Stage-ups', st.stage_ups),
    cell('Shop grade', st.shop_grade + '/4'),
    cell('Pass tier', st.pass_tier),
    cell('Events survived', st.events_seen),
    cell('Rating', st.rating.toFixed(2) + '★'),
    cell('Play time', st.play_hours.toFixed(1) + 'h'),
  ].join('');
  const goals = GOALS.map((g) => { const p = goalProgress(S, g); return `<div class="goal ${p.done ? 'done' : ''}"><div><b>${p.done ? '✅' : '⬜'} ${esc(g.title)}</b>${p.done ? '' : bar(p.frac)}<span class="muted">${esc(g.joke)}</span></div><span class="rw">${g.reward.cash ? fmt(g.reward.cash) : ''}${g.reward.cosmetic ? ' 🎨' : ''}${g.reward.boost ? ' ⚡' : ''}</span></div>`; }).join('');
  const m = eventsForMonth(now);
  const evs = m.monthly.map((e) => `<li><b>${esc(e.title)}</b> <span class="muted">${e.payMul !== 1 ? `pay ×${e.payMul}` : e.cashMin > 0 ? 'windfall' : e.cashMin < 0 ? 'small fine' : ''}</span></li>`).join('');
  const hist = (S.events?.history || []).slice(0, 5).map((h) => `<li>${esc(h.title)} <span class="muted">${h.cash ? (h.cash > 0 ? '+' : '−') + fmt(Math.abs(h.cash)) : h.payMul !== 1 ? 'pay ×' + h.payMul : ''}</span></li>`).join('');
  return `<div class="card"><h3>${S.owned ? '👑 You own Buffalo deliveries!' : 'Beat ' + esc(rival)}</h3>${bar((S.share || 0) / 100, 'share')}<div class="muted">Simulated market share ${Math.floor(S.share || 0)}%. Not a real company. Best car: ${esc(st.best_car)}</div></div>
    <div class="stats">${grid}</div>
    <div class="card"><h3>📅 This month’s events (${esc(m.key)})</h3><ul class="evlist">${evs}</ul><div class="muted">Plus ${m.evergreen.length} evergreen disasters. New sets rotate in monthly.</div>${hist ? `<h4>Recently</h4><ul class="evlist">${hist}</ul>` : ''}</div>
    <div class="card"><h3>🏆 Goals ${st.goals_done}/${st.goals_total}</h3>${goals}</div>`;
}

export function renderTokenShopHtml(S, now, { fmt, purchasesEnabled = false } = {}) {
  const bal = S?.tokens?.balance || 0;
  const packs = Object.values(PACKS).map((p) => `<div class="card pack"><h3>🎁 ${esc(p.name)} <span class="price">🔥 ${p.cost}</span></h3><div class="muted">${esc(p.joke)}</div>
    <details><summary>Odds (shown, exact)</summary><table class="odds">${packOdds(p.id).map((o) => `<tr class="${o.rarity}"><td>${esc(o.label)}</td><td>${o.pct}%</td></tr>`).join('')}</table></details>
    <button class="btn sm g" data-pack="${p.id}" ${bal < p.cost ? 'disabled' : ''}>Open · 🔥 ${p.cost}</button></div>`).join('');
  const turbos = Object.values(TURBOS).map((t) => `<button class="btn sm hotbtn" data-buyturbo="${t.id}" ${bal < TURBO_TOKEN_PRICE[t.id] ? 'disabled' : ''}>${esc(t.name)} · 🔥 ${TURBO_TOKEN_PRICE[t.id]}</button>`).join('');
  const bundles = TOKEN_BUNDLES.map((b) => `<div class="bundle"><b>${esc(b.name)}</b><span>🔥 ${b.tokens.toLocaleString('en-US')}</span><span class="muted">${esc(b.joke)}</span><button class="btn sm" disabled aria-disabled="true">${esc(b.priceLabel)} · Coming soon</button></div>`).join('');
  const last = S?.lastPack ? `<div class="card reveal ${esc(S.lastPack.rarity)}"><h3>Last pull: ${esc(S.lastPack.rarity.toUpperCase())}</h3><p>${esc(S.lastPack.label)}</p><div class="muted">${esc((S.lastPack.bits || []).join(' · '))}</div></div>` : '';
  return `<div class="card tokenHead"><h3>🔥 ${bal.toLocaleString('en-US')} Hot Tokens</h3><div class="muted">Earn them: daily tasks (+2), weekly tasks (+10), Bagel Pass tiers (+3), goals (+5), 7-day clock-in streaks (+5). Packs roll on a fixed seed — reloading won’t reroll.</div></div>
    ${last}${packs}
    <div class="card"><h3>🚀 Turbo boosters</h3><div class="muted">Multiply driving speed (not cash) on top of the 2× base. Only the highest active one applies. Real-clock timers keep running offline.</div><div class="row">${turbos}</div></div>
    <div class="card"><h3>💳 Token bundles</h3><div class="muted">${purchasesEnabled ? '' : 'Real-money bundles are <b>coming soon</b>. Buttons are disabled. No payment code ships in this build.'}</div><div class="bundles">${bundles}</div></div>`;
}
