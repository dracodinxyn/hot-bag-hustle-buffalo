/**
 * R8 map-frame migration. Map packs v1 stored y = +north, which the canvas (y down) drew
 * upside-down (Lake Erie ended up on the wrong side). v2 packs (map.yDown) are north-up.
 * Saves written against v1 hold car / drop coordinates in the old frame: mirror them once.
 */
export const MAP_FRAME = 2;
export function migrateMapFrame(S, map) {
  if (!S || !map?.yDown) return false;
  if ((S.mapFrame | 0) >= MAP_FRAME) return false;
  for (const c of S.cars || []) {
    if (Number.isFinite(c.y)) c.y = -c.y;
    if (Number.isFinite(c.ang)) c.ang = -c.ang;
    if (Array.isArray(c.wp)) c.wp = c.wp.map((w) => (Array.isArray(w) && Number.isFinite(w[1]) ? [w[0], -w[1], ...w.slice(2)] : w));
  }
  for (const d of S.drops || []) if (Number.isFinite(d.y)) d.y = -d.y;
  S.mapFrame = MAP_FRAME;
  return true;
}
