import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { ACCOUNTS_SW_FILES } from '../js/sw-accounts-snippet.mjs';
import { BUILD_VERSION, CACHE_NAME } from '../js/version.mjs';

const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

describe('accounts service worker patch', () => {
  it('is version 0.8.8 and cache name matches sw derivation', () => {
    assert.equal(BUILD_VERSION, '0.8.8');
    const C = 'hbh-v' + BUILD_VERSION.replace(/[^0-9a-z.\-]/gi, '') + '-r8';
    assert.equal(C, CACHE_NAME);
    assert.match(sw, /'\-r8'/);
  });

  it('never intercepts /api or /api/*', () => {
    assert.match(sw, /reqUrl\.pathname === '\/api' \|\| reqUrl\.pathname\.startsWith\('\/api\/'\)\) return;/);
    const after = sw.split("if (!safeGet) return;")[1] || '';
    assert.match(after.slice(0, 250), /\/api\//);
  });

  it('precaches every accounts UI file', () => {
    for (const f of ACCOUNTS_SW_FILES) {
      assert.ok(sw.includes(`'${f}'`) || sw.includes(`"${f}"`), `missing precache ${f}`);
    }
  });
});
