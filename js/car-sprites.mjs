/**
 * Layered top-down car sprites for the canvas map (no image files).
 * Every car faces its direction of travel (+x = forward after rotate(ang)).
 * Body shape, cabin, windshield/rear glass, wheels, head/tail lights, mirrors,
 * plus per-kind details (pickup bed, bus windows, stripes, spoiler, rivets).
 */
export const PLAYER_KINDS = Object.freeze(['hatch', 'sedan', 'van', 'muscle', 'sport', 'exec', 'limo', 'armored', 'roadstar']);
const DIM = Object.freeze({
  hatch: [20, 10], sedan: [23, 10.5], van: [25, 12], pickup: [25, 11.5], bus: [40, 13],
  muscle: [24, 11], sport: [24, 10.5], exec: [27, 11], limo: [36, 11], armored: [32, 14], roadstar: [24, 9],
});

function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
}
function shade(hex, k) {
  const n = parseInt(String(hex).replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

export function carDims(kind, scale = 1) { const d = DIM[kind] || DIM.sedan; return [d[0] * scale, d[1] * scale]; }

/**
 * Draw one car. o: {x,y,ang,kind,color,alpha,scale,stage,servicing,impounded,turbo,clock,moving,label}
 */
export function drawCarSprite(c, o) {
  const [L, W] = carDims(o.kind, o.scale || 1);
  const color = o.impounded ? '#666' : o.servicing ? '#8a7f6a' : (o.color || '#4a9ccf');
  c.save();
  c.globalAlpha = Math.max(0, Math.min(1, o.alpha ?? 1));
  c.translate(o.x, o.y); c.rotate(o.ang || 0);
  if (o.turbo && o.moving) drawTurboFx(c, L, W, o.turbo, o.clock || 0);
  // shadow
  c.fillStyle = 'rgba(0,0,0,.35)'; rr(c, -L / 2 + 1.5, -W / 2 + 2, L, W, W * 0.3); c.fill();
  // wheels
  c.fillStyle = '#111';
  const wx = L * 0.3, ww = Math.max(3, L * 0.16), wh = 2.2;
  for (const sx of [-wx, wx]) for (const sy of [-1, 1]) c.fillRect(sx - ww / 2, sy * (W / 2) - (sy > 0 ? wh - 0.6 : 0.6), ww, wh);
  if (o.kind === 'bus' || o.kind === 'limo' || o.kind === 'armored') for (const sy of [-1, 1]) c.fillRect(-ww / 2, sy * (W / 2) - (sy > 0 ? wh - 0.6 : 0.6), ww, wh);
  // body
  c.fillStyle = color; rr(c, -L / 2, -W / 2, L, W, o.kind === 'bus' || o.kind === 'van' || o.kind === 'armored' ? 2 : W * 0.35); c.fill();
  c.fillStyle = shade(color, 1.25); rr(c, -L / 2 + 1, -W / 2 + 1, L - 2, W * 0.35, 2); c.fill(); // highlight
  c.strokeStyle = shade(color, 0.45); c.lineWidth = 0.8; rr(c, -L / 2, -W / 2, L, W, W * 0.3); c.stroke();
  // cabin + glass
  const glass = '#9fd3ff';
  if (o.kind === 'bus') {
    c.fillStyle = glass; for (let x = -L / 2 + 4; x < L / 2 - 6; x += 5) { c.fillRect(x, -W / 2 + 1, 3.2, 1.6); c.fillRect(x, W / 2 - 2.6, 3.2, 1.6); }
    c.fillRect(L / 2 - 4, -W / 2 + 2, 2.5, W - 4);
  } else if (o.kind === 'pickup') {
    c.fillStyle = shade(color, 0.7); c.fillRect(-L / 2 + 1.5, -W / 2 + 1.5, L * 0.42, W - 3); // bed
    c.fillStyle = glass; c.fillRect(L * 0.08, -W / 2 + 1.8, 3, W - 3.6);
    c.fillStyle = shade(color, 0.85); c.fillRect(L * 0.08 - 6, -W / 2 + 1.5, 6, W - 3);
  } else {
    const cabFront = o.kind === 'van' || o.kind === 'armored' ? L * 0.32 : L * 0.18;
    const cabBack = o.kind === 'hatch' ? -L * 0.36 : o.kind === 'limo' ? -L * 0.38 : -L * 0.24;
    c.fillStyle = shade(color, 0.72); rr(c, cabBack, -W / 2 + 1.6, cabFront - cabBack, W - 3.2, 2); c.fill();
    c.fillStyle = glass; c.fillRect(cabFront - 3.2, -W / 2 + 2, 3, W - 4); // windshield
    c.fillStyle = shade(glass, 0.8); c.fillRect(cabBack, -W / 2 + 2.2, 2.2, W - 4.4); // rear glass
    c.fillStyle = shade(glass, 0.9); c.fillRect(cabBack + 3, -W / 2 + 1.6, cabFront - cabBack - 7, 1.1); c.fillRect(cabBack + 3, W / 2 - 2.7, cabFront - cabBack - 7, 1.1); // side windows
  }
  // per-kind detail
  if (o.kind === 'muscle') { c.fillStyle = '#fff'; c.fillRect(-L / 2, -1.2, L, 0.9); c.fillRect(-L / 2, 0.4, L, 0.9); }
  if (o.kind === 'sport') { c.fillStyle = shade(color, 0.5); c.fillRect(-L / 2 - 1, -W / 2, 2, W); }
  if (o.kind === 'armored') { c.fillStyle = '#222'; for (let x = -L / 2 + 3; x < L / 2 - 3; x += 4) { c.fillRect(x, -W / 2 + 0.6, 0.9, 0.9); c.fillRect(x, W / 2 - 1.5, 0.9, 0.9); } }
  if (o.kind === 'limo') { c.fillStyle = '#9fd3ff55'; c.fillRect(-L * 0.1, -2, 6, 4); }
  if (o.kind === 'roadstar') {
    // sleek low roadster + twin rocket boosters (no wordmark)
    c.fillStyle = shade(color, 0.45); c.fillRect(-L / 2 - 0.6, -W / 2 + 1.2, 2.2, W - 2.4); // nose stripe, not a logo
    c.fillStyle = '#3a3a3a';
    for (const sy of [-1, 1]) { c.fillRect(-L / 2 - 3.2, sy * (W * 0.28) - 1.1, 3.4, 2.2); c.fillStyle = '#ff7a18'; c.beginPath(); c.moveTo(-L / 2 - 3.2, sy * (W * 0.28) - 1.1); c.lineTo(-L / 2 - 6.5, sy * (W * 0.28)); c.lineTo(-L / 2 - 3.2, sy * (W * 0.28) + 1.1); c.fill(); c.fillStyle = '#3a3a3a'; }
  }
  // mirrors
  c.fillStyle = shade(color, 0.6); c.fillRect(L * 0.12, -W / 2 - 1.1, 1.6, 1.1); c.fillRect(L * 0.12, W / 2, 1.6, 1.1);
  // lights
  c.fillStyle = '#fff6c9'; c.fillRect(L / 2 - 1.4, -W / 2 + 1, 1.4, 2.2); c.fillRect(L / 2 - 1.4, W / 2 - 3.2, 1.4, 2.2);
  c.fillStyle = o.braking ? '#ff2a2a' : '#b3121f'; c.fillRect(-L / 2, -W / 2 + 1, 1.2, 2); c.fillRect(-L / 2, W / 2 - 3, 1.2, 2);
  if (o.stage >= 1) { c.fillStyle = '#ffc72c'; c.beginPath(); c.arc(-L * 0.05, 0, 1.8, 0, 7); c.fill(); } // roof light for passenger stages
  if (o.servicing) { c.fillStyle = '#ffc72c'; c.fillRect(-L / 2, -0.8, L, 1.6); }
  c.restore();
}

/** Speed lines + exhaust flames behind the car (local coords, car faces +x). */
export function drawTurboFx(c, L, W, mult, clock) {
  const n = mult >= 25 ? 7 : mult >= 10 ? 5 : 3;
  const len = mult >= 25 ? 70 : mult >= 10 ? 48 : 30;
  c.save();
  c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const y = (i - (n - 1) / 2) * (W / (n - 1 || 1)) * 1.4;
    const phase = ((clock / 90 + i * 37) % 10) / 10;
    const x0 = -L / 2 - 4 - phase * 12;
    c.strokeStyle = `rgba(255,255,255,${0.55 - phase * 0.4})`; c.lineWidth = 1.1;
    c.beginPath(); c.moveTo(x0, y); c.lineTo(x0 - len * (0.6 + 0.4 * ((i * 7) % 3) / 2), y); c.stroke();
  }
  const flick = 0.7 + 0.3 * Math.sin(clock / 40);
  for (const sy of [-W * 0.22, W * 0.22]) {
    const fl = (8 + mult * 0.5) * flick;
    c.fillStyle = '#ff5a1f'; c.beginPath(); c.moveTo(-L / 2, sy - 2); c.quadraticCurveTo(-L / 2 - fl, sy, -L / 2, sy + 2); c.fill();
    c.fillStyle = '#ffd23f'; c.beginPath(); c.moveTo(-L / 2, sy - 1); c.quadraticCurveTo(-L / 2 - fl * 0.55, sy, -L / 2, sy + 1); c.fill();
  }
  c.restore();
}
