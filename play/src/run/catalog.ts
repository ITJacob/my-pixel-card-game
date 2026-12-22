import { LEGACY_SKILL_LIST, MVP_HEROES } from '../sim/content/index.js';
import type { SkillDef } from '../sim/types.js';
import type { CatalogEntry } from './types.js';

function chainLevel(skill: SkillDef): CatalogEntry['chainLevel'] {
  if (skill.chainLevel && skill.chainLevel !== 'L0') return skill.chainLevel;
  const match = skill.id.match(/_l(\d)_/);
  return `L${match?.[1] ?? '1'}` as CatalogEntry['chainLevel'];
}

export const PLAYABLE_CATALOG: CatalogEntry[] = [
  ...LEGACY_SKILL_LIST.map((skill) => ({ skill, chainLevel: chainLevel(skill), rarity: null })),
  ...Object.values(MVP_HEROES).flatMap((hero) => (hero.chain ?? []).map((skill) => ({
    skill: structuredClone(skill), chainLevel: chainLevel(skill), rarity: null,
  }))),
];

export function catalogEntry(skillId: string, catalog: CatalogEntry[] = PLAYABLE_CATALOG): CatalogEntry | undefined {
  return catalog.find((entry) => entry.skill.id === skillId);
}
