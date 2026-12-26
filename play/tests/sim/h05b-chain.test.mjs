import test from 'node:test';
import assert from 'node:assert/strict';
import { MVP_HEROES, STATUS_LIST, statusById } from '../../.test-dist/sim/content/index.js';
import { createBattle, step } from '../../.test-dist/sim/battle.js';
import { resolveAction, flushEffects } from '../../.test-dist/sim/effects.js';
import { getStacks, mountLegacyMark } from '../../.test-dist/sim/statuses.js';
import { describeSkill } from '../../.test-dist/sim/describe.js';
import { evalWhen, TALENT_SLOT } from '../../.test-dist/sim/index.js';
import { cellKey } from '../../.test-dist/sim/geometry.js';
import { predicateSummary } from '../../.test-dist/view/labels.js';
import {
  PLAYABLE_CATALOG, CODEX_CATALOG, chainEligibleIds, visibleCatalogForHero, catalogPrice,
  createRun, chooseOpeningHero,
} from '../../.test-dist/run/index.js';

const hero = MVP_HEROES.h05B;
const talent = hero.talent;
const l2 = hero.chain.find((skill) => skill.id === 'sk_l2_05B');
const l3 = hero.chain.find((skill) => skill.id === 'sk_l3_05B');
const l4 = hero.chain.find((skill) => skill.id === 'sk_l4_05B');

function passiveTalent(id = 'h05b_passive_talent') {
  return { ...talent, id, cost: 99, when: { type: 'chance' } };
}

function castOn(battle, caster, skill, target, slot = 0) {
  caster.targetId = target.id;
  resolveAction(battle, caster, {
    band: skill.band ?? 2, slot, order: 0, kind: 'skill', skill, label: skill.name ?? skill.id, reason: '测试',
  }, target);
  flushEffects(battle);
}

test('h05B literals, chain order, prerequisites, exact describes and pool counts match approved H02 v2', () => {
  assert.deepEqual(hero.chain.map((skill) => skill.id), ['sk_l2_05B', 'sk_l3_05B', 'sk_l4_05B']);
  assert.equal(talent.name, '圈定猎场');
  assert.deepEqual(
    {
      chainLevel: talent.chainLevel, prerequisite: talent.prerequisite, band: talent.band, cd: talent.cd, cost: talent.cost,
      shape: talent.shape, target: talent.target, when: talent.when, effects: talent.effects,
    },
    {
      chainLevel: 'L0', prerequisite: null, band: 1, cd: 7, cost: 3, shape: 'single',
      target: { side: 'enemy', pick: 'stable', limit: 1 }, when: { type: 'not_in_zone' },
      effects: [{ type: 'damage', dmg: 12 }, { type: 'hex_zone', radius: 1, ticks: 15 }],
    },
  );
  assert.deepEqual(
    {
      chainLevel: l2.chainLevel, prerequisite: l2.prerequisite, band: l2.band, cd: l2.cd, cost: l2.cost,
      shape: l2.shape, target: l2.target, when: l2.when, effects: l2.effects,
    },
    {
      chainLevel: 'L2', prerequisite: 't05B', band: 2, cd: 8, cost: 3, shape: 'single',
      target: { side: 'enemy', pick: 'stable', limit: 1 },
      when: { type: 'all_of', conditions: [{ type: 'in_zone' }, { type: 'missing_category', category: 'snare' }] },
      effects: [{ type: 'damage', dmg: 18 }, { type: 'mark', category: 'snare', ticks: 10 }],
    },
  );
  assert.deepEqual(
    {
      chainLevel: l3.chainLevel, prerequisite: l3.prerequisite, band: l3.band, cd: l3.cd, cost: l3.cost,
      shape: l3.shape, length: l3.length, target: l3.target, when: l3.when, effects: l3.effects,
    },
    {
      chainLevel: 'L3', prerequisite: 'sk_l2_05B', band: 3, cd: 14, cost: 3, shape: 'line', length: 3,
      target: { side: 'enemy', pick: 'stable', limit: 3 }, when: { type: 'in_zone' },
      effects: [{ type: 'damage', dmg: 66 }],
    },
  );
  assert.deepEqual(
    {
      chainLevel: l4.chainLevel, prerequisite: l4.prerequisite, band: l4.band, cd: l4.cd, cost: l4.cost,
      shape: l4.shape, target: l4.target, when: l4.when, effects: l4.effects,
    },
    {
      chainLevel: 'L4', prerequisite: 'sk_l3_05B', band: 3, cd: 18, cost: 4, shape: 'single',
      target: { side: 'enemy', pick: 'stable', limit: 1 }, when: { type: 'in_zone' },
      effects: [{ type: 'damage', dmg: 36 }],
    },
  );
  for (const skill of [l2, l3, l4]) {
    assert.ok(!('radius' in skill), `${skill.id} must not keep legacy radius`);
    assert.ok(!('displace' in skill), `${skill.id} must not keep legacy displace`);
    assert.ok(skill.effects.every((effect) => effect.type !== 'displace' && effect.type !== 'gauge_shift' && effect.type !== 'mount_status'));
  }
  assert.ok(!('bonusIfCategory' in l4.effects[0]) && !('bonusDmg' in l4.effects[0]));

  assert.equal(talent.describe, '布设档 · 当目标不在格域内时：对目标敌人造成 12 点伤害，并铺出持续 15 拍的地面格域（耗 3 能量，冷却 7 拍）。');
  assert.equal(l2.describe, '生产档 · 当目标在格域内，且目标没有「围困」时：对目标敌人造成 18 点伤害，并施加「围困」10 拍（定身：不能自主移动，可原地出手）（耗 3 能量，冷却 8 拍）。');
  assert.equal(l3.describe, '兑现档 · 当目标在格域内时：对直线方向上至多 3 名敌人造成 22 点伤害（耗 3 能量，冷却 14 拍）。');
  assert.equal(l4.describe, '兑现档 · 当目标在格域内时：对目标敌人造成 36 点伤害（耗 4 能量，冷却 18 拍）。');
  for (const skill of [talent, l2, l3, l4]) assert.equal(skill.describe, describeSkill(skill));

  assert.equal(predicateSummary(talent.when), '目标不在格域内');
  assert.equal(predicateSummary(l2.when), '目标处于格域内 且 目标缺少「围困」');
  assert.doesNotMatch(predicateSummary(l2.when), /[A-Za-z]/);

  assert.equal(CODEX_CATALOG.length, 55);
  assert.equal(PLAYABLE_CATALOG.length, 47);
  assert.equal(STATUS_LIST.length, 26);
  assert.ok(statusById('st_prey'), 'st_prey definition stays in codex');
  assert.equal(PLAYABLE_CATALOG.filter((entry) => (entry.skill.prerequisite ?? null) === null).length, 32);
  assert.equal(catalogPrice(PLAYABLE_CATALOG.find((entry) => entry.skill.id === l2.id)), 3);
  assert.equal(catalogPrice(PLAYABLE_CATALOG.find((entry) => entry.skill.id === l3.id)), 5);
  assert.equal(catalogPrice(PLAYABLE_CATALOG.find((entry) => entry.skill.id === l4.id)), 8);
});

test('talent paints hunting zone only when target outside zone and never produces prey', () => {
  const battle = createBattle(21, {
    teams: [
      [{ hero, col: 4, row: 8, line: 0, talent, skills: [] }],
      [{ hero: { ...hero, hp: 8000, atk: 0, talent: passiveTalent() }, col: 4, row: 2, line: 0, talent: passiveTalent(), skills: [] }],
    ],
  });
  const [caster, enemy] = battle.units;
  enemy.col = 4; enemy.row = 6;
  battle.occ = new Set(battle.units.map((unit) => cellKey(unit.col, unit.row)));
  caster.targetId = enemy.id;

  assert.equal(evalWhen(battle, caster, talent.when), true);
  castOn(battle, caster, talent, enemy, TALENT_SLOT);
  assert.equal(enemy.hp, 8000 - 12, 'talent deals 12 damage');
  assert.equal(getStacks(enemy, 'prey'), 0, 'talent no longer mounts prey');
  assert.ok(enemy.statuses.every((status) => status.category !== 'prey'));
  assert.ok(battle.zones.some((zone) => zone.remain > 0 && zone.cells.has(cellKey(enemy.col, enemy.row))), 'zone covers enemy cell');

  step(battle);
  assert.equal(evalWhen(battle, caster, talent.when), false, 'target inside active zone does not satisfy not_in_zone');
  assert.ok(battle.zones.length >= 1);
  assert.equal(evalWhen(battle, caster, l2.when), true, 'L2 condition satisfied inside zone without prey and without snare');
  mountLegacyMark(battle, enemy, 'snare', 10);
  assert.equal(evalWhen(battle, caster, l2.when), false, 'L2 condition blocked while snare present');

  enemy.col = 0; enemy.row = 0;
  battle.occ = new Set(battle.units.map((unit) => cellKey(unit.col, unit.row)));
  assert.equal(evalWhen(battle, caster, talent.when), true, 'target outside zone satisfies not_in_zone again');
});

test('L2 applies snare and L3/L4 read in_zone without needing prey or L2 itself', () => {
  const battle = createBattle(22, {
    teams: [
      [{ hero, col: 4, row: 8, line: 0, talent, skills: [l2, l3, l4] }],
      [
        { hero: { ...hero, hp: 8000, atk: 0, talent: passiveTalent() }, col: 4, row: 2, line: 0, talent: passiveTalent(), skills: [] },
        { hero: { ...hero, hp: 8000, atk: 0, talent: passiveTalent() }, col: 5, row: 2, line: 0, talent: passiveTalent(), skills: [] },
      ],
    ],
  });
  const caster = battle.units[0];
  const [e0, e1] = battle.units.filter((unit) => unit.team === 1);
  e0.col = 4; e0.row = 6; e1.col = 5; e1.row = 6;
  battle.occ = new Set(battle.units.map((unit) => cellKey(unit.col, unit.row)));
  caster.talentCd = 999;

  castOn(battle, caster, talent, e0, TALENT_SLOT);
  step(battle);

  assert.equal(evalWhen(battle, caster, l2.when), true, 'L2 fires inside talent zone without prey');
  const hp0Before = e0.hp;
  castOn(battle, caster, l2, e0, 0);
  assert.equal(hp0Before - e0.hp, 18, 'L2 deals 18 damage');
  assert.equal(getStacks(e0, 'snare'), 1);
  assert.equal(getStacks(e1, 'snare'), 0, 'L2 is single target');
  assert.equal(evalWhen(battle, caster, l2.when), false, 'L2 does not recast on already snared target');

  assert.equal(evalWhen(battle, caster, l3.when), true, 'L3 in_zone satisfied by talent zone');
  assert.equal(evalWhen(battle, caster, l4.when), true, 'L4 in_zone satisfied by talent zone');

  const hp1Before = e1.hp;
  castOn(battle, caster, l4, e0, 2);
  assert.equal(hp0Before - 18 - e0.hp, 36, 'L4 deals fixed 36 damage');
  assert.equal(hp1Before - e1.hp, 0, 'L4 no longer splashes ring neighbors');

  e0.col = 0; e0.row = 0;
  assert.equal(evalWhen(battle, caster, l3.when), false);
  assert.equal(evalWhen(battle, caster, l4.when), false);
});

test('snare locks self movement with moveDest null, keeps gauge and casting alive, allows external push, expires cleanly, caps at 1 stack', () => {
  const farPassive = passiveTalent('h05b_snare_dummy_t');
  const heroNoAtk = { ...hero, atk: 0, range: 1, line: 0, talent: farPassive };
  const battle = createBattle(23, {
    teams: [
      [{ hero: heroNoAtk, col: 4, row: 8, line: 0, talent: farPassive, skills: [] }],
      [
        { hero: { ...heroNoAtk, hp: 50000 }, col: 4, row: 2, line: 0, talent: farPassive, skills: [] },
      ],
    ],
  });
  const [u, e] = battle.units;
  mountLegacyMark(battle, e, 'snare', 60);
  mountLegacyMark(battle, u, 'snare', 10);
  mountLegacyMark(battle, u, 'snare', 10);
  assert.equal(getStacks(u, 'snare'), 1, 'snare caps at 1 stack via fallback mark');
  const inst = u.statuses.find((status) => status.category === 'snare');
  assert.ok(inst && !statusById(inst.id), 'snare uses pure fallback mark without autonomous StatusDef');

  const startCol = u.col;
  const startRow = u.row;
  const hpBefore = u.hp;
  for (let i = 0; i < 8; i++) {
    step(battle);
    assert.equal(u.col, startCol);
    assert.equal(u.row, startRow);
    assert.equal(u.moveDest, null);
  }
  assert.equal(u.displacedTick, -1, 'snare itself is not displacement and does not write displacedTick');
  assert.equal(u.hp, hpBefore, 'snare deals no autonomous damage');
  assert.ok(!battle.log.some((ev) => ev.type === 'UnitMoved' && ev.unitId === u.id), 'no UnitMoved while snared');
  assert.ok(battle.log.some((ev) => ev.type === 'OpportunityGranted' && ev.unitId === u.id), 'gauge still fills to opportunity while snared');

  const beforePush = { col: u.col, row: u.row };
  const pushSkill = {
    id: 'test_h05b_push', name: '测试推击', band: 2, cd: 4, cost: 0, shape: 'single',
    target: { side: 'enemy', pick: 'stable', limit: 1 }, when: { type: 'always' },
    effects: [{ type: 'displace', dir: 'push', n: 1 }],
  };
  castOn(battle, e, pushSkill, u, 0);
  assert.ok(u.col !== beforePush.col || u.row !== beforePush.row, 'external push still moves snared unit');
  assert.ok(getStacks(u, 'snare') === 1, 'external push does not strip snare');

  for (let i = 0; i < 30 && getStacks(u, 'snare') > 0; i++) step(battle);
  assert.equal(getStacks(u, 'snare'), 0, 'snare expires naturally');

  u.targetId = e.id;
  const afterExpiryPos = `${u.col},${u.row}`;
  let movedAfterExpiry = false;
  for (let i = 0; i < 12; i++) {
    step(battle);
    if (`${u.col},${u.row}` !== afterExpiryPos) movedAfterExpiry = true;
  }
  assert.ok(movedAfterExpiry, 'unit resumes self movement after snare expires');
});

test('snared unit can still cast skills in place during lock window', () => {
  const farPassive = passiveTalent('h05b_snare_cast_t');
  const strike = {
    id: 'test_h05b_strike', name: '原地刺击', band: 2, cd: 2, cost: 0, castTime: 0, shape: 'single',
    target: { side: 'enemy', pick: 'stable', limit: 1 }, when: { type: 'always_in_range' },
    effects: [{ type: 'damage', dmg: 10 }],
  };
  const unitHero = { ...hero, atk: 0, range: 1, line: 0, talent: farPassive };
  const battle = createBattle(24, {
    teams: [
      [{ hero: unitHero, col: 4, row: 7, line: 0, talent: farPassive, skills: [strike] }],
      [{ hero: { ...unitHero, hp: 50000 }, col: 4, row: 2, line: 0, talent: farPassive, skills: [] }],
    ],
  });
  const [u, e] = battle.units;
  e.col = 4; e.row = 6;
  battle.occ = new Set(battle.units.map((unit) => cellKey(unit.col, unit.row)));
  u.policies = ['always', null, null, null];
  mountLegacyMark(battle, u, 'snare', 20);
  const pos = `${u.col},${u.row}`;
  for (let i = 0; i < 15; i++) step(battle);
  assert.equal(`${u.col},${u.row}`, pos);
  assert.ok((battle.metrics[0].castsBySkill[strike.id] ?? 0) > 0, 'snared unit casts skill at adjacent target');
  assert.ok(getStacks(u, 'snare') === 1 && u.statuses.filter((s) => s.category === 'snare' && s.remain > 0).length === 1);
  void e;
});

function runWoodenDummy(skills, ticks = 100, seed = 13) {
  const passive = passiveTalent('h05b_wooden_t');
  const dummyHero = { ...hero, hp: 500000, atk: 0, line: 1, range: 1, talent: passive };
  const battle = createBattle(seed, {
    teams: [
      [{ hero, col: 4, row: 8, line: 0, talent, skills: [...skills, null, null, null].slice(0, 4), policies: [null, null, null, null] }],
      [{ hero: dummyHero, col: 4, row: 5, line: 1, talent: passive, skills: [] }],
    ],
  });
  const [u, e] = battle.units;
  const fixedA = { col: u.col, row: u.row };
  const fixedB = { col: e.col, row: e.row };
  const initialHp = e.hp;
  while (battle.tick < ticks && !battle.ended) {
    u.col = fixedA.col; u.row = fixedA.row;
    e.col = fixedB.col; e.row = fixedB.row;
    battle.occ = new Set(battle.units.filter((unit) => unit.alive).map((unit) => cellKey(unit.col, unit.row)));
    step(battle);
  }
  const basicActions = battle.log.filter((ev) => ev.type === 'ActionChosen' && ev.unitId === u.id && ev.data?.action !== 'skill').length;
  const snareTicks = battle.log.filter((ev) => ev.type === 'StatusMounted' && ev.unitId === e.id && ev.data?.category === 'snare').length;
  return { battle, damage: initialHp - e.hp, basicActions, snareCasts: snareTicks };
}

test('full h05B rotation and skip-level pieces fire via talent zone with consistent slot-order totals', () => {
  const all = runWoodenDummy([l2, l3, l4], 100);
  assert.equal(all.basicActions, 0, 'full chain never falls back to basic attacks');
  assert.equal(all.battle.metrics[0].castsBySkill.t05B, 6);
  assert.equal(all.battle.metrics[0].castsBySkill.sk_l2_05B, 5);
  assert.equal(all.battle.metrics[0].castsBySkill.sk_l3_05B, 5);
  assert.equal(all.battle.metrics[0].castsBySkill.sk_l4_05B, 5);
  assert.equal(all.damage, 452);
  assert.equal(all.snareCasts, 5);
  assert.equal(runWoodenDummy([l2, l3, l4], 200).damage, 910);

  const perms = [
    [l2, l3, l4], [l2, l4, l3], [l3, l2, l4],
    [l3, l4, l2], [l4, l2, l3], [l4, l3, l2],
  ];
  for (const perm of perms) {
    const result = runWoodenDummy(perm, 100);
    assert.equal(result.damage, 452, `slot order ${perm.map((s) => s.id).join(',')} total damage`);
    assert.equal(result.battle.metrics[0].castsBySkill.sk_l2_05B, 5);
    assert.equal(result.battle.metrics[0].castsBySkill.sk_l3_05B, 5);
    assert.equal(result.battle.metrics[0].castsBySkill.sk_l4_05B, 5);
  }

  const l3Only = runWoodenDummy([l3], 100);
  assert.equal(l3Only.battle.metrics[0].castsBySkill.sk_l3_05B, 5, 'L3 alone works via talent zone without L2');
  assert.equal(l3Only.damage, 292);
  const l4Only = runWoodenDummy([l4], 100);
  assert.equal(l4Only.battle.metrics[0].castsBySkill.sk_l4_05B, 5, 'L4 alone works via talent zone without L2');
  assert.equal(l4Only.damage, 362);
  assert.equal(runWoodenDummy([l3, l4], 100).damage, 417);
  assert.equal(runWoodenDummy([l2], 100).damage, 272);
  const bareTalent = runWoodenDummy([], 100);
  assert.equal(bareTalent.damage, 237);
  assert.ok(runWoodenDummy([l2], 100).damage > bareTalent.damage, 'single L2 outperforms bare talent on damage');
});

test('real shop chain visibility walks L2 -> L3 -> L4, supports retrain paths, and is exclusive to h05B', () => {
  const state = chooseOpeningHero(createRun(99), 'h05B').state;
  const exclusiveIds = new Set(['sk_l2_05B', 'sk_l3_05B', 'sk_l4_05B']);
  const vis = (slots) => {
    const copy = structuredClone(state);
    copy.roster.h05B.slots = slots;
    return [...chainEligibleIds(copy, 'h05B', PLAYABLE_CATALOG)].filter((id) => exclusiveIds.has(id)).sort();
  };
  assert.deepEqual(vis([null, null, null, null]), ['sk_l2_05B']);
  assert.deepEqual(vis([l2.id, null, null, null]), ['sk_l3_05B']);
  assert.deepEqual(vis([l2.id, l3.id, null, null]), ['sk_l4_05B']);
  assert.deepEqual(vis([l2.id, l3.id, l4.id, null]), []);
  assert.deepEqual(vis([l3.id, null, null, null]), ['sk_l2_05B', 'sk_l4_05B']);
  assert.deepEqual(vis([l4.id, null, null, null]), ['sk_l2_05B', 'sk_l3_05B']);
  assert.deepEqual(vis([l2.id, l4.id, null, null]), ['sk_l3_05B']);

  for (const otherId of ['h04A', 'h14A', 'h15A', 'h21A', 'h22B']) {
    const otherState = structuredClone(state);
    otherState.roster[otherId] = { ...structuredClone(otherState.roster.h05B), heroId: otherId, slots: [null, null, null, null] };
    for (const id of exclusiveIds) {
      assert.ok(!visibleCatalogForHero(otherState, otherId, PLAYABLE_CATALOG).some((entry) => entry.skill.id === id), `${id} must not leak to ${otherId}`);
    }
  }
});
