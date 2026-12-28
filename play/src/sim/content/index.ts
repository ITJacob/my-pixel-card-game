import type { HeroDef, SkillDef, StatusDef } from '../types.js';
import { describeSkill } from '../describe.js';
import {
  BASELINE_HEROES, BASELINE_TALENTS, BASELINE_SHOP_SKILLS, LEGACY_SKILLS,
  LEGACY_STATUSES, COUNTER_TALENT, COUNTER_WARD_TALENT,
} from './legacy.js';
import { MVP_HERO_DATA, MVP_STATUS_DATA, SUMMON_DATA, COUNTER_BREACH_DATA, NO_BREACH_CTRL_DATA } from './mvp.js';
import { ENEMY_UNITS, ENEMY_SKILLS, enemyUnitById, enemySkillById } from './enemies.js';

export * from './enemies.js';

const runtimeSkill = (skill: unknown): SkillDef => {
  const value = structuredClone(skill) as SkillDef;
  value.fx = value.presentation?.fx ?? value.fx;
  value.describe = describeSkill(value);
  return value;
};

export const BASE_TALENTS = Object.fromEntries(
  Object.entries(BASELINE_TALENTS).map(([id, skill]) => [id, runtimeSkill(skill)]),
) as Record<string, SkillDef>;

export const BASE_SHOP_SKILLS = Object.fromEntries(
  Object.entries(BASELINE_SHOP_SKILLS).map(([id, skill]) => [id, runtimeSkill(skill)]),
) as Record<string, SkillDef>;

export const BASE_HEROES: HeroDef[] = BASELINE_HEROES.map((hero) => ({
  id: hero.id,
  hp: hero.hp,
  atk: hero.atk,
  rate: hero.rate,
  range: hero.range,
  talent: BASE_TALENTS[hero.talent],
}));

export const MVP_HEROES = Object.fromEntries(
  Object.entries(MVP_HERO_DATA).map(([id, source]) => {
    const hero = structuredClone(source) as unknown as HeroDef;
    hero.talent.chainLevel = 'L0';
    hero.talent.prerequisite = null;
    hero.chain = hero.chain?.map((skill) => ({
      ...skill,
      chainLevel: skill.chainLevel ?? (skill.id.includes('_l4_') ? 'L4' : 'L2'),
      prerequisite: skill.prerequisite !== undefined
        ? skill.prerequisite
        : (skill.id.includes('_l4_') ? hero.chain?.[0]?.id : hero.talent.id),
    }));
    hero.talent.describe = describeSkill(hero.talent);
    hero.chain = hero.chain?.map((skill) => ({ ...skill, describe: describeSkill(skill) }));
    return [id, hero];
  }),
) as Record<string, HeroDef>;

export const COUNTER_BREACH_HERO = structuredClone(COUNTER_BREACH_DATA) as unknown as HeroDef;
export const NO_BREACH_CTRL_HERO = structuredClone(NO_BREACH_CTRL_DATA) as unknown as HeroDef;
COUNTER_BREACH_HERO.chain = COUNTER_BREACH_HERO.chain?.map((skill, index) => ({
  ...skill,
  prerequisite: index === 0 ? COUNTER_BREACH_HERO.talent.id : COUNTER_BREACH_HERO.chain?.[0]?.id,
}));
NO_BREACH_CTRL_HERO.chain = NO_BREACH_CTRL_HERO.chain?.map((skill, index) => ({
  ...skill,
  prerequisite: index === 0 ? NO_BREACH_CTRL_HERO.talent.id : NO_BREACH_CTRL_HERO.chain?.[0]?.id,
}));
for (const hero of [COUNTER_BREACH_HERO, NO_BREACH_CTRL_HERO]) {
  hero.talent.describe = describeSkill(hero.talent);
  hero.chain = hero.chain?.map((skill) => ({ ...skill, describe: describeSkill(skill) }));
}

export const LEGACY_SKILL_LIST = LEGACY_SKILLS.map(runtimeSkill);
export const COUNTER_SKILLS = [runtimeSkill(COUNTER_TALENT), runtimeSkill(COUNTER_WARD_TALENT)];
export const STATUS_LIST: StatusDef[] = [
  ...LEGACY_STATUSES.map((status) => structuredClone(status) as unknown as StatusDef),
  ...Object.values(MVP_STATUS_DATA).map((status) => structuredClone(status) as unknown as StatusDef),
];
export const STATUS_BY_ID = new Map(STATUS_LIST.map((status) => [status.id, status]));

export const SUMMON_DEFS = Object.fromEntries(
  Object.entries(SUMMON_DATA).map(([id, def]) => [id, structuredClone(def)]),
) as Record<string, (typeof SUMMON_DATA)[keyof typeof SUMMON_DATA]>;

export function summonById(id: string) {
  return SUMMON_DEFS[id];
}

export const ALL_SKILLS: SkillDef[] = [
  ...Object.values(BASE_TALENTS),
  ...Object.values(BASE_SHOP_SKILLS),
  ...LEGACY_SKILL_LIST,
  ...COUNTER_SKILLS,
  ...Object.values(MVP_HEROES).flatMap((hero) => [hero.talent, ...(hero.chain ?? [])]),
];
export const SKILL_BY_ID = new Map(ALL_SKILLS.map((skill) => [skill.id, skill]));

export function skillById(id: string): SkillDef {
  const skill = SKILL_BY_ID.get(id);
  if (!skill) throw new Error('未知技能资产');
  return skill;
}

export function anySkillById(id: string): SkillDef {
  const skill = SKILL_BY_ID.get(id) ?? enemySkillById(id);
  if (!skill) throw new Error('未知技能资产');
  return skill;
}

export function anyUnitDef(id: string): HeroDef | undefined {
  return MVP_HEROES[id] ?? enemyUnitById(id);
}

export function anyUnitName(id: string): string {
  const def = MVP_HEROES[id] ?? ENEMY_UNITS[id];
  return def ? def.name ?? def.displayName ?? id : '未知单位';
}

export function statusById(id: string): StatusDef | undefined {
  return STATUS_BY_ID.get(id);
}
