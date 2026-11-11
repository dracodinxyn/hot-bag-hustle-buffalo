/** Single source of truth for the build label. index.html shows it; sw.js gets it via ?v= on registration. */
export const BUILD_VERSION = '0.8.1';
export const BUILD_DATE = '2026-11-11';
export const BUILD_LABEL = `Build ${BUILD_VERSION} · ${BUILD_DATE}`;
export const CACHE_NAME = `hbh-v${BUILD_VERSION}-r8`;
