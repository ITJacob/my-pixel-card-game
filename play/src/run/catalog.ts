import { LEGACY_SKILL_LIST, MVP_HEROES } from '../sim/content/index.js';
import type { SkillDef } from '../sim/types.js';
import type { CatalogEntry } from './types.js';

const CATALOG_VERSION = '2026-12-25';

function chainLevel(skill: SkillDef): CatalogEntry['chainLevel'] {
  if (skill.chainLevel && skill.chainLevel !== 'L0') return skill.chainLevel;
  const match = skill.id.match(/_l(\d)_/);
  return `L${match?.[1] ?? '1'}` as CatalogEntry['chainLevel'];
}

const BASE_ENTRIES: CatalogEntry[] = [
  ...LEGACY_SKILL_LIST.map((skill) => ({ skill, chainLevel: chainLevel(skill), rarity: null })),
  ...Object.values(MVP_HEROES).flatMap((hero) => (hero.chain ?? []).map((skill) => ({
    skill: structuredClone(skill), chainLevel: chainLevel(skill), rarity: null,
  }))),
];

function reachableCatalog(entries: CatalogEntry[]): CatalogEntry[] {
  const talentIds = new Set(Object.values(MVP_HEROES).map((hero) => hero.talent.id));
  const unlocked = new Set<string>();
  for (const entry of entries) {
    const prerequisite = entry.skill.prerequisite ?? null;
    if (!prerequisite || talentIds.has(prerequisite)) unlocked.add(entry.skill.id);
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const entry of entries) {
      const prerequisite = entry.skill.prerequisite ?? null;
      if (!unlocked.has(entry.skill.id) && prerequisite && unlocked.has(prerequisite)) {
        unlocked.add(entry.skill.id);
        changed = true;
      }
    }
  }
  return entries.filter((entry) => unlocked.has(entry.skill.id));
}

function chainRootOf(skill: SkillDef, byId: Map<string, SkillDef>): string {
  let current = skill;
  const seen = new Set<string>([current.id]);
  while (current.prerequisite) {
    if (seen.has(current.prerequisite)) return current.prerequisite;
    seen.add(current.prerequisite);
    const parent = byId.get(current.prerequisite);
    if (!parent) return current.prerequisite;
    current = parent;
  }
  return current.id;
}

export const SHOP_EXCLUDED_SKILL_IDS: ReadonlySet<string> = new Set([
  'sk_f01_guard',
  'sk_f01_ledger',
  'sk_f01_vigil',
  'sk_f01_reclaim',
  'sk_f02_courier',
  'sk_f02_hunt',
  'sk_f02_pincer',
  'sk_f03_court',
  'sk_f03_hack',
  'sk_f04_courier',
  'sk_f04_broker',
  'sk_f04_pawn',
  'sk_f05_broker',
  'sk_f05_factory',
  'sk_f05_appraise',
  'sk_f06_starbet',
  'sk_f07_pharmacy',
  'sk_f07_growth',
  'sk_f08_pipeline',
  'sk_f08_notary',
  'sk_f08_bourse',
  'sk_f08_audience',
  'sk_f08_pasture',
  'sk_f09_refinery',
  'sk_f09_bank',
]);

const PLAYABLE_IDS = new Set(reachableCatalog(BASE_ENTRIES).map((entry) => entry.skill.id));
const BY_ID = new Map(BASE_ENTRIES.map((entry) => [entry.skill.id, entry.skill]));

export const CODEX_CATALOG: CatalogEntry[] = BASE_ENTRIES.map((entry) => ({
  ...entry,
  shopPool: PLAYABLE_IDS.has(entry.skill.id) && !SHOP_EXCLUDED_SKILL_IDS.has(entry.skill.id),
  contentVersion: CATALOG_VERSION,
  chainRoot: chainRootOf(entry.skill, BY_ID),
}));

export const PLAYABLE_CATALOG: CatalogEntry[] = CODEX_CATALOG.filter((entry) => entry.shopPool);

export function catalogEntry(skillId: string, catalog: CatalogEntry[] = PLAYABLE_CATALOG): CatalogEntry | undefined {
  return catalog.find((entry) => entry.skill.id === skillId);
}
