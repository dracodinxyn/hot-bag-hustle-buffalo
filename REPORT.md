# Hot Bag Hustle 0.8.0 "flow" build (preview only)
Preview: https://hot-bag-hustle-buffalo-k1sq9tox1-sirkunselman-4087.vercel.app (dpl_4eusSkoxsBfHEyA1ww5sxaUcsdFA, target=preview; production still 0.7.1)
Base: prod dpl_HphK9UZhZBK4knUYmVXayDERY4Kt (0.7.1), SHA1-verified.
Tests: `node --test tests/*.test.mjs` (23/23). Upstream 0.7.3 tests: `node --test tests/upstream-0.7.3/*.test.mjs`, 44/56 pass. The 12 failures are identical on unmodified prod 0.7.1 (they test the other worker's unshipped 0.7.3 code).
Pacing: `node tools/pacing-sim.mjs`; browser bot: screens/browser-pacing-flow.txt
