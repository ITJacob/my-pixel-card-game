import { MVP_HEROES, skillById } from '../sim/content/index.js';
import { mvpUnits } from '../sim/content/fixtures.js';
import { ROUNDS } from './config.js';
import { derive, SALT } from './seed.js';
import type { EnemyIntel, EnemyUnitIntel } from './types.js';
import type { HeroDef, UnitSetup } from '../sim/types.js';

const F2 = ['h04A', 'h05B', 'h04A', 'h05B'];
const F7 = ['h14A', 'h15A', 'h14A', 'h15A'];
const MIX_A = ['h04A', 'h05B', 'h14A', 'h21A'];
const MIX_B = ['h15A', 'h22B', 'h05B', 'h14A'];

function skillsForRound(hero: HeroDef, round: number) {
  const count = round < 10 ? 0 : round < 25 ? 1 : 2;
  return [hero.talent, ...(hero.chain ?? []).slice(0, count)];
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
  }));
  return { type, name: boss ? '第 50 轮 · 终局 Boss' : `${type} · ${count} 人`, boss, units };
}

export function enemyUnitSetups(enemy: EnemyIntel): UnitSetup[] {
  return enemy.units.map((unit, index) => {
    const hero = MVP_HEROES[unit.heroId];
    return {
      hero,
      col: unit.col,
      row: unit.row,
      line: unit.line,
      skills: unit.skillIds.map(skillById),
      policies: unit.skillIds.map(() => null),
      idx: index,
    } as UnitSetup;
  });
}
