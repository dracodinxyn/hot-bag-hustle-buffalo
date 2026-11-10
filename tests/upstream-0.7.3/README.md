These are the other worker's tests copied read-only from /workspace/games/hbh-comedy-randomness-20261109/tests
(written for their unshipped 0.7.3 build), with import paths fixed for this folder. Run:
  node --test tests/upstream-0.7.3/*.test.mjs
7 of them fail on the CURRENT PRODUCTION build (0.7.1) too, because they assert 0.7.3-only things
(build label 0.7.3, shop Grade 1 = $15,000, dev-cheats.mjs, R8.3 shop gates). This flow build fails exactly the same 7.
