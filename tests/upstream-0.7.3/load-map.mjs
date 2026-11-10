// Test helper: the shipped map pack is two parts; stitch them exactly as the game does.
import { readFileSync } from 'node:fs';
import { stitchMap } from '../../js/map-load.mjs';
const part = (n) => JSON.parse(readFileSync(new URL(`../../data/buffalo-map.part${n}.json`, import.meta.url)));
export function loadBuffaloMap() { return stitchMap(part(1), part(2)); }
