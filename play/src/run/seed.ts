export const SALT = {
  opening: 101,
  enemy: 201,
  enemyOption: 202,
  bossOrder: 203,
  battle: 301,
  shop: 401,
  shopCard: 501,
  refresh: 601,
  heroOffer: 701,
  heroOfferSlot: 702,
  heroOfferPick: 703,
} as const;

export { derive } from '../sim/rng.js';
