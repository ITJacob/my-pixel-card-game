import { MVP_HEROES, skillById } from '../sim/content/index.js';
import { mvpUnits } from '../sim/content/fixtures.js';
import { ROUNDS } from './config.js';
import { derive, SALT } from './seed.js';
import type { EnemyIntel, EnemyUnitIntel } from './types.js';
import type { HeroDef, SkillDef, UnitSetup } from '../sim/types.js';

const F2 = ['h04A', 'h05B', 'h15A', 'h22B'];
const F7 = ['h14A', 'h15A', 'h22B', 'h21A'];
const MIX_A = ['h04A', 'h05B', 'h14A', 'h21A'];
const MIX_B = ['h15A', 'h22B', 'h05B', 'h14A'];

function skillsForRound(hero: HeroDef, round: number): SkillDef[] {
  const chain = hero.chain ?? [];
  if (round < 10 || chain.length === 0) return [hero.talent];
  return [hero.talent, ...(round < 25 ? chain.slice(0, 1) : chain.slice(1))];
}

export function generateEnemy(runSeed: number, round: number): EnemyIntel {
  const boss = round >= ROUNDS;
  const random = (derive(runSeed, round, SALT.enemy) % 1000) / 1000;
  const t = (round - 1) / (ROUNDS - 1);
  const pHard = 1.1 * t * t;
  const pMid = 1.8 * t;
  let ids = F2;
  let type = '冲突前压';
  if (boss || random < pHard) {
    ids = boss ? MIX_B : F7;
    type = boss ? '终局混编' : '养命成长';
  } else if (random < pHard + pMid) {
    ids = MIX_A;
    type = '跨派系混编';
  }
  const count = boss ? 4 : round <= 10 ? 1 : round <= 25 ? 2 : round <= 40 ? 3 : 4;
  const heroes = ids.slice(0, count).map((id) => MVP_HEROES[id]);
  const setups = mvpUnits(heroes, 1, true);
  const units: EnemyUnitIntel[] = setups.map((setup, index) => ({
    heroId: heroes[index].id,
    col: setup.col,
    row: setup.row,
    line: setup.line,
    skillIds: skillsForRound(heroes[index], round).map((skill) => skill.id),
    policies: skillsForRound(heroes[index], round).map((skill) => skill.defaultPolicy ?? null),
  }));
  return { type, name: boss ? '第 50 轮 · 终局 Boss' : `${type} · ${count} 人`, boss, units };
}

export function enemyUnitSetups(enemy: EnemyIntel): UnitSetup[] {
  return enemy.units.map((unit) => {
    const hero = MVP_HEROES[unit.heroId];
    return {
      hero,
      col: unit.col,
      row: unit.row,
      line: unit.line,
      talent: skillById(unit.skillIds[0]),
      talentPolicy: unit.policies ? (unit.policies[0] ?? null) : null,
      skills: [0, 1, 2, 3].map((slot) => unit.skillIds[slot + 1] ? skillById(unit.skillIds[slot + 1]) : null),
      policies: [0, 1, 2, 3].map((slot) => unit.policies ? (unit.policies[slot + 1] ?? null) : null),
    };
  });
}
