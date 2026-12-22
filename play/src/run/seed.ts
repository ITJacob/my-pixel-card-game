export const SALT = {
  opening: 101,
  enemy: 201,
  battle: 301,
  shop: 401,
  shopCard: 501,
  refresh: 601,
} as const;

export { derive } from '../sim/rng.js';
