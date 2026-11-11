/**
 * Compact, gzip-friendly array codecs for the Hot Bag Hustle metro pack (pure, no DOM).
 * Coordinates are integer DECIMETRES in the shipped pack (x10 of the game's metre units).
 */
export const DM = 10;

/** Delta-encode an int array: [a0, a1-a0, a2-a1, ...]. */
export function deltaEncode(arr) {
  const out = new Array(arr.length);
  let prev = 0;
  for (let i = 0; i < arr.length; i++) { out[i] = arr[i] - prev; prev = arr[i]; }
  return out;
}
export function deltaDecode(arr, Out = Int32Array) {
  const out = new Out(arr.length);
  let acc = 0;
  for (let i = 0; i < arr.length; i++) { acc += arr[i]; out[i] = acc; }
  return out;
}
/** Run-length: [value, count, value, count, ...]. */
export function rleEncode(arr) {
  const out = [];
  for (let i = 0; i < arr.length;) {
    let j = i + 1;
    while (j < arr.length && arr[j] === arr[i]) j++;
    out.push(arr[i], j - i);
    i = j;
  }
  return out;
}
export function rleDecode(rle, n, Out = Int32Array) {
  const out = new Out(n);
  let p = 0;
  for (let k = 0; k < rle.length; k += 2) { out.fill(rle[k], p, p + rle[k + 1]); p += rle[k + 1]; }
  if (p !== n) throw new Error(`rle: expected ${n} values, got ${p}`);
  return out;
}
/** Sparse column: {i: delta-encoded indices, v: values} for columns that are mostly empty. */
export function sparseEncode(arr, empty = 0) {
  const i = [], v = [];
  for (let k = 0; k < arr.length; k++) if (arr[k] !== empty && arr[k] != null) { i.push(k); v.push(arr[k]); }
  return { i: deltaEncode(i), v };
}
export function sparseDecode(sp, n, empty = 0) {
  const out = new Array(n).fill(empty);
  if (!sp) return out;
  const idx = deltaDecode(sp.i);
  for (let k = 0; k < idx.length; k++) out[idx[k]] = sp.v[k];
  return out;
}
/** Polyline/ring of metre coords [x0,y0,x1,y1,...] → delta decimetres relative to (ox,oy). */
export function encodePath(pts, ox = 0, oy = 0) {
  const out = new Array(pts.length);
  let px = 0, py = 0;
  for (let i = 0; i < pts.length; i += 2) {
    const x = Math.round((pts[i] - ox) * DM), y = Math.round((pts[i + 1] - oy) * DM);
    out[i] = x - px; out[i + 1] = y - py; px = x; py = y;
  }
  return out;
}
export function decodePath(enc, ox = 0, oy = 0) {
  const out = new Float64Array(enc.length);
  let x = 0, y = 0;
  for (let i = 0; i < enc.length; i += 2) {
    x += enc[i]; y += enc[i + 1];
    out[i] = x / DM + ox; out[i + 1] = y / DM + oy;
  }
  return out;
}

export const EDGE_FLAG = Object.freeze({ OW_FWD: 1, OW_REV: 2, ALLEY: 4, BRIDGE: 8, TUNNEL: 16, CENTRE: 32, NO_MARK: 64, LANES: 128 });
export const NODE_FLAG = Object.freeze({ MAIN: 1, DROP: 2, LOCAL: 4, JUNCTION: 8, DEAD_END: 16 });
