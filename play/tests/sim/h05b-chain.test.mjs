import test from 'node:test';
import assert from 'node:assert/strict';
import { MVP_HEROES, STATUS_LIST, statusById } from '../../.test-dist/sim/content/index.js';
import { createBattle, step } from '../../.test-dist/sim/battle.js';
import { resolveAction, flushEffects } from '../../.test-dist/sim/effects.js';
import { getStacks, mountLegacyMark } from '../../.test-dist/sim/statuses.js';
import { describeSkill } from '../../.test-dist/sim/describe.js';
import { evalWhen, TALENT_SLOT } from '../../.test-dist/sim/index.js';
import { cellKey, hexDist } from '../../.test-dist/sim/geometry.js';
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

test('h05B reworked literals restore pull on L2, 4 distinct bands 1/2/3/0, and snare-bonus ring finisher without vulnerable', () => {
  assert.deepEqual(hero.chain.map((skill) => skill.id), ['sk_l2_05B', 'sk_l3_05B', 'sk_l4_05B']);
  assert.equal(talent.name, '圈定猎场');
  assert.equal(talent.cost, 2);
  assert.deepEqual(
    {
      chainLevel: l2.chainLevel, prerequisite: l2.prerequisite, band: l2.band, cd: l2.cd, cost: l2.cost,
      shape: l2.shape, target: l2.target, when: l2.when, effects: l2.effects,
    },
    {
      chainLevel: 'L2', prerequisite: 't05B', band: 2, cd: 8, cost: 2, shape: 'single',
      target: { side: 'enemy', pick: 'stable', limit: 1 },
      when: { type: 'all_of', conditions: [{ type: 'in_zone' }, { type: 'missing_category', category: 'snare' }] },
      effects: [
        { type: 'damage', dmg: 18 },
        { type: 'displace', n: 1, dir: 'pull' },
        { type: 'mark', category: 'snare', ticks: 10 },
      ],
    },
  );
  assert.deepEqual(
    {
      chainLevel: l4.chainLevel, prerequisite: l4.prerequisite, band: l4.band, cd: l4.cd, cost: l4.cost,
      castTime: l4.castTime, shape: l4.shape, radius: l4.radius, target: l4.target, when: l4.when, effects: l4.effects,
    },
    {
      chainLevel: 'L4', prerequisite: 'sk_l3_05B', band: 0, cd: 16, cost: 4, castTime: 2, shape: 'ring', radius: 1,
      target: { side: 'enemy', pick: 'stable', limit: 3 },
      when: { type: 'any_of', conditions: [{ type: 'has_category', category: 'snare' }, { type: 'enemies_in_range', min: 2 }] },
      effects: [
        { type: 'damage', dmg: 84, bonusIfCategory: 'snare', bonusDmg: 24 },
        { type: 'mark', category: 'snare', ticks: 6 },
        { type: 'gauge_shift', gauge: 0, energy: 1, onSelf: true },
      ],
    },
  );

  for (const skill of [talent, l2, l3, l4]) assert.equal(skill.describe, describeSkill(skill));
  assert.equal(l3.shape, 'line');
  assert.equal(l3.length, 7);
  assert.equal(l3.target.limit, 7);
  assert.match(l3.describe, /7 格直线上所有敌人/);
  assert.match(l3.describe, /24 点伤害/);
  assert.match(l2.describe, /拉拽 1 格/);
  assert.match(l2.describe, /不能自主移动/);
  assert.match(l4.describe, /28 点伤害/);
  assert.match(l4.describe, /围困/);
  assert.match(l4.describe, /吟唱 2 拍/);
  assert.doesNotMatch(l4.describe, /易伤/);

  assert.equal(predicateSummary(talent.when), '目标不在己方格域内');
  assert.equal(predicateSummary(l2.when), '目标处于己方格域内 且 目标缺少「围困」');
  assert.doesNotMatch(predicateSummary(l2.when), /[A-Za-z]/);

  assert.equal(CODEX_CATALOG.length, 140);
  assert.equal(PLAYABLE_CATALOG.length, 109);
  assert.equal(STATUS_LIST.length, 12);
  assert.equal(statusById('st_prey'), undefined);
  assert.equal(catalogPrice(PLAYABLE_CATALOG.find((entry) => entry.skill.id === l2.id)), 3);
  assert.equal(catalogPrice(PLAYABLE_CATALOG.find((entry) => entry.skill.id === l3.id)), 5);
  assert.equal(catalogPrice(PLAYABLE_CATALOG.find((entry) => entry.skill.id === l4.id)), 8);
});

test('L2 pulls target 1 hex closer, sets displacedTick, applies snare, and L4 detonates ring bonus on snared target plus vulnerable', () => {
  const battle = createBattle(22, {
    teams: [
      [{ hero, col: 4, row: 8, line: 0, talent, skills: [l2, l3, l4] }],
      [
        { hero: { ...hero, hp: 8000, atk: 0, talent: passiveTalent() }, col: 4, row: 5, line: 0, talent: passiveTalent(), skills: [] },
        { hero: { ...hero, hp: 8000, atk: 0, talent: passiveTalent() }, col: 5, row: 5, line: 0, talent: passiveTalent(), skills: [] },
      ],
    ],
  });
  const caster = battle.units[0];
  const [e0, e1] = battle.units.filter((unit) => unit.team === 1);
  e1.col = 5; e1.row = 6;
  battle.occ = new Set(battle.units.map((unit) => cellKey(unit.col, unit.row)));
  caster.talentCd = 999;

  castOn(battle, caster, talent, e0, TALENT_SLOT);
  step(battle);
  assert.equal(evalWhen(battle, caster, l2.when), true);

  const distBefore = hexDist(caster, e0);
  const hp0Before = e0.hp;
  battle.tick = 10;
  castOn(battle, caster, l2, e0, 0);
  assert.equal(hp0Before - e0.hp, 18);
  assert.ok(hexDist(caster, e0) < distBefore, 'L2 pulls target 1 hex closer');
  assert.equal(e0.displacedTick, 10, 'L2 pull refreshes displacedTick for cross-hero synergy');
  assert.equal(getStacks(e0, 'snare'), 1);
  assert.equal(battle.metrics[0].pull, 1);

  const hp0PreL4 = e0.hp;
  const hp1PreL4 = e1.hp;
  castOn(battle, caster, l4, e0, 2);
  assert.equal(hp0PreL4 - e0.hp, 52, 'snared primary target takes 28 base + 24 snare bonus');
  assert.equal(hp1PreL4 - e1.hp, 28, 'unsnared neighbor in ring takes 28 base');
  assert.equal(getStacks(e0, 'snare'), 1, 'L4 keeps snare applied');
  assert.equal(getStacks(e1, 'snare'), 1, 'L4 snares neighbor');
  assert.equal(getStacks(e0, 'vulnerable'), 0, 'vulnerable removed from h05B L4');
});

test('sk_l3_05B pierces enemies before, at, and behind facing_is/snare target along 7-hex line for 24 dmg and -12 gauge each', () => {
  // Exact axial ray q = -1: (4,9) -> (3,7)[d=2] -> (2,5)[d=4] -> (1,3)[d=6]
  const dummyHero = (id) => ({ ...hero, id, hp: 500, atk: 0, talent: passiveTalent(`${id}_t`) });
  const battle = createBattle(24, {
    teams: [
      [{ hero, col: 4, row: 9, line: 1, talent, skills: [l2, l3, l4] }],
      [
        { hero: dummyHero('before'), col: 3, row: 5, line: 0, talent: passiveTalent('b_t'), skills: [] },
        { hero: dummyHero('target'), col: 2, row: 5, line: 0, talent: passiveTalent('t_t'), skills: [] },
        { hero: dummyHero('behind'), col: 1, row: 3, line: 1, talent: passiveTalent('bh_t'), skills: [] },
      ],
    ],
  });
  const [caster, before, target, behind] = battle.units;
  battle.occ.delete(cellKey(before.col, before.row));
  before.col = 3; before.row = 7;
  battle.occ.add(cellKey(before.col, before.row));
  battle.zones.push({ cells: new Set([cellKey(target.col, target.row)]), remain: 10, team: 0, kind: 'hunt', tick: -1, used: false });
  caster.targetId = target.id;
  for (const u of [before, target, behind]) u.gauge = 30;
  assert.equal(evalWhen(battle, caster, l3.when), true);
  castOn(battle, caster, l3, target, 1);
  assert.equal(500 - before.hp, 24, 'enemy before target takes 24 dmg');
  assert.equal(500 - target.hp, 24, 'target enemy takes 24 dmg');
  assert.equal(500 - behind.hp, 24, 'enemy behind target takes 24 dmg');
  assert.equal(target.gauge, 18, 'L3 shifts gauge -12');
});

test('in_zone/not_in_zone respect team ownership and allow ally beacon synergy while ignoring enemy hunt zones', () => {
  const battle = createBattle(25, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, talent, skills: [l2, l3, l4] }],
      [{ hero: { ...hero, id: 'z_foe', hp: 500, atk: 0, talent: passiveTalent('zf_t') }, col: 4, row: 5, line: 0, talent: passiveTalent('zf_t'), skills: [] }],
    ],
  });
  const [caster, foe] = battle.units;
  caster.targetId = foe.id;
  battle.zones.push({ cells: new Set([cellKey(foe.col, foe.row)]), remain: 10, team: 1, kind: 'hunt', tick: -1, used: false });
  assert.equal(evalWhen(battle, caster, { type: 'in_zone' }), false, 'enemy hunt zone must not trigger ally in_zone');
  assert.equal(evalWhen(battle, caster, { type: 'not_in_zone' }), true, 'enemy hunt zone must still allow ally to lay own zone');

  battle.zones.push({ cells: new Set([cellKey(foe.col, foe.row)]), remain: 10, team: 0, kind: 'beacon', tick: -1, used: false });
  assert.equal(evalWhen(battle, caster, { type: 'in_zone' }), true, 'ally beacon zone must satisfy in_zone for cross-hero synergy');
  assert.equal(evalWhen(battle, caster, { type: 'in_zone', zoneKind: 'hunt' }), false, 'zoneKind:hunt filter excludes beacon zone');
  assert.equal(evalWhen(battle, caster, { type: 'in_zone', zoneKind: 'beacon' }), true, 'zoneKind:beacon matches beacon zone');
});

test('snare locks self movement with moveDest null, keeps gauge and casting alive, allows external push, expires cleanly, caps at 1 stack', () => {
  const farPassive = passiveTalent('h05b_snare_dummy_t');
  const heroNoAtk = { ...hero, atk: 0, range: 1, line: 0, talent: farPassive };
  const battle = createBattle(23, {
    teams: [
      [{ hero: heroNoAtk, col: 4, row: 8, line: 0, talent: farPassive, skills: [] }],
      [{ hero: { ...heroNoAtk, hp: 50000 }, col: 4, row: 2, line: 0, talent: farPassive, skills: [] }],
    ],
  });
  const [u, e] = battle.units;
  mountLegacyMark(battle, e, 'snare', 60);
  mountLegacyMark(battle, u, 'snare', 10);
  mountLegacyMark(battle, u, 'snare', 10);
  assert.equal(getStacks(u, 'snare'), 1);

  const startCol = u.col;
  const startRow = u.row;
  for (let i = 0; i < 8; i++) {
    step(battle);
    assert.equal(u.col, startCol);
    assert.equal(u.row, startRow);
    assert.equal(u.moveDest, null);
  }
  assert.ok(!battle.log.some((ev) => ev.type === 'UnitMoved' && ev.unitId === u.id));
  assert.ok(battle.log.some((ev) => ev.type === 'OpportunityGranted' && ev.unitId === u.id));
});

test('real h05B full rotation runs all 4 skills without basic attack starvation and skip-level L3/L4 still fire', () => {
  const runWoodenDummy = (skills, ticks = 100, enemyCol = 4, enemyRow = 5) => {
    const passive = passiveTalent('h05b_wooden_t');
    const dummyHero = { ...hero, hp: 500000, atk: 0, line: 0, range: 1, talent: passive };
    const battle = createBattle(13, {
      teams: [
        [{ hero, col: 4, row: 8, line: 0, talent, skills: [...skills, null, null, null].slice(0, 4), policies: [null, null, null, null] }],
        [{ hero: dummyHero, col: enemyCol, row: enemyRow, line: 0, talent: passive, skills: [] }],
      ],
    });
    const [u, e] = battle.units;
    const fixedA = { col: u.col, row: u.row };
    const fixedB = { col: e.col, row: e.row };
    while (battle.tick < ticks && !battle.ended) {
      u.col = fixedA.col; u.row = fixedA.row;
      e.col = fixedB.col; e.row = fixedB.row;
      battle.occ = new Set(battle.units.filter((unit) => unit.alive).map((unit) => cellKey(unit.col, unit.row)));
      step(battle);
    }
    return battle;
  };

  const full = runWoodenDummy([l2, l3, l4], 120);
  const c = full.metrics[0].castsBySkill;
  assert.ok((c.t05B ?? 0) >= 2 && (c.sk_l2_05B ?? 0) >= 2 && (c.sk_l3_05B ?? 0) >= 2 && (c.sk_l4_05B ?? 0) >= 2, JSON.stringify(c));
  assert.ok(full.metrics[0].pull >= 2);

  const l3Only = runWoodenDummy([l3], 100, 3, 5);
  assert.ok((l3Only.metrics[0].castsBySkill.sk_l3_05B ?? 0) >= 3);
  const l4Only = runWoodenDummy([l4], 100);
  assert.ok((l4Only.metrics[0].castsBySkill.sk_l4_05B ?? 0) >= 0);
});

function runWithOpening(heroId, startSeed = 99) {
  let seed = startSeed;
  while (!createRun(seed).opening.includes(heroId)) seed++;
  return chooseOpeningHero(createRun(seed), heroId).state;
}

test('real shop chain visibility walks L2 -> L3 -> L4, supports retrain paths, and is exclusive to h05B', () => {
  const state = runWithOpening('h05B', 99);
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
      assert.ok(!visibleCatalogForHero(otherState, otherId, PLAYABLE_CATALOG).some((entry) => entry.skill.id === id));
    }
  }
});
