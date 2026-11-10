/** Category pictograms — drawn, no business names / photos. */
export const CAT = {
  food: { fill: '#d9344a', glyph: '🍜' },
  cafe: { fill: '#a0522d', glyph: '☕' },
  grocery: { fill: '#2fbf71', glyph: '🛒' },
  hardware: { fill: '#f2a900', glyph: '🔧' },
  auto: { fill: '#4a9ccf', glyph: '🛞' },
  clothes: { fill: '#9a6cff', glyph: '👕' },
  pharmacy: { fill: '#e8e8e8', glyph: '💊' },
  fuel: { fill: '#333', glyph: '⛽' },
  electronics: { fill: '#4b6cf7', glyph: '📱' },
  retail: { fill: '#ff9f1c', glyph: '🏬' },
  furniture: { fill: '#8b5a2b', glyph: '🪑' },
  books: { fill: '#5c4033', glyph: '📚' },
  shop: { fill: '#6b7280', glyph: '🏪' },
};

export function drawPoi(cx, p, z) {
  const s = CAT[p.c] || CAT.shop;
  const r = Math.max(6, 10 / Math.sqrt(z));
  cx.fillStyle = s.fill;
  cx.beginPath();
  cx.arc(p.x, p.y, r, 0, Math.PI * 2);
  cx.fill();
  cx.font = `${Math.max(10, 14 / Math.sqrt(z))}px serif`;
  cx.textAlign = 'center';
  cx.textBaseline = 'middle';
  cx.fillText(s.glyph, p.x, p.y + 1);
}

/** Simple illustrated face from driver id — not real photos. */
export function faceFor(driver) {
  if (driver?.face) return driver.face;
  const FACES = ['🧑', '👩', '👨', '🧔', '👱', '👩‍🦱', '👨‍🦰', '🧑‍🦲', '👵', '🧓'];
  return FACES[(driver?.id || 0) % FACES.length];
}
