/**
 * Token Shop real-money config — THE ONLY place a future purchase flow plugs in.
 * Today: disabled. There is NO payment code and NO networking anywhere in the game.
 * A future build must verify purchases on a server and then call
 * creditVerifiedPurchase(S, receipt) from hot-tokens.mjs with a server-signed receipt.
 */
export const TOKEN_PURCHASES_ENABLED = false;

/** Shown in the shop as "coming soon". Prices are display text only. */
export const TOKEN_BUNDLES = Object.freeze([
  Object.freeze({ id: 'pouch', name: 'Pouch of Tokens', tokens: 100, priceLabel: '$0.99', joke: 'Fits in a cup holder next to a cold fry.' }),
  Object.freeze({ id: 'bucket', name: 'Wing Bucket of Tokens', tokens: 550, priceLabel: '$4.99', joke: 'Comes with celery nobody eats.' }),
  Object.freeze({ id: 'cooler', name: 'Tailgate Cooler of Tokens', tokens: 1200, priceLabel: '$9.99', joke: 'Smells faintly of bratwurst and hope.' }),
  Object.freeze({ id: 'truck', name: 'Armored Truck of Tokens', tokens: 6500, priceLabel: '$49.99', joke: 'Sal insists on riding shotgun.' }),
]);

/**
 * Future hook. Must return a server-verified receipt { id, bundleId, tokens, signature }.
 * Intentionally unimplemented while TOKEN_PURCHASES_ENABLED is false.
 */
export async function requestServerVerifiedPurchase(_bundleId) {
  return { ok: false, error: 'Token bundles are coming soon. No purchase was made.' };
}
