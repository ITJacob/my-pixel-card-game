import test from 'node:test';
import assert from 'node:assert/strict';
import { GAUGE, MVP_HEROES, SKILL_BY_ID, STATUS_LIST, choose, createBattle, describeSkill, step } from '../../.test-dist/sim/index.js';
import { getStacks } from '../../.test-dist/sim/statuses.js';
import { catalogPrice, chainLevelKey } from '../../.test-dist/run/shop.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, UNRATED_CHAIN_WEIGHTS,
  chainEligibleIds, chooseOpeningHero, createRun,
} from '../../.test-dist/run/index.js';

const phaseSkill = SKILL_BY_ID.get('sk_l1_phase');
const nightfall = SKILL_BY_ID.get('sk_l1_nightfall');
const baseHero = MVP_HEROES.h15A;

function dummy(id, col, row, hp = 500, atk = 0, lineIdx = 0, skills = [null, null, null, null]) {
  const passiveTalent = { ...baseHero.talent, id: `${id}_t`, cost: 99, when: { type: 'chance' } };
  return {
    hero: { ...baseHero, id, hp, atk, rate: 0, range: 1, line: lineIdx, talent: passiveTalent, chain: [] },
    col, row, line: lineIdx, talent: passiveTalent, skills, policies: [null, null, null, null],
  };
}

test('L13/L14 literals, describeSkill, 6 L1 + 2 L2 + 1 L3 generic pyramid, and catalog counts (67/36/31/26)', () => {
  assert.equal(CODEX_CATALOG.length, 106);
  assert.equal(PLAYABLE_CATALOG.length, 75);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(STATUS_LIST.length, 11);

  assert.equal(phaseSkill.chainLevel, 'L1');
  assert.equal(phaseSkill.prerequisite, null);
  assert.equal(phaseSkill.band, 1);
  assert.equal(phaseSkill.dmg, 12);
  assert.equal(phaseSkill.cd, 11);
  assert.equal(phaseSkill.cost, 3);
  assert.equal(phaseSkill.defaultPolicy, undefined);
  assert.equal(phaseSkill.describe, describeSkill(phaseSkill));
  assert.match(phaseSkill.describe, /^布设档 · 当当前是白天时：/);
  assert.match(phaseSkill.describe, /12 点伤害/);
  assert.match(phaseSkill.describe, /日耀格域/);
  assert.match(phaseSkill.describe, /24 点护盾/);

  assert.equal(nightfall.chainLevel, 'L3');
  assert.equal(nightfall.prerequisite, null);
  assert.equal(nightfall.band, 3);
  assert.equal(nightfall.dmg, 84);
  assert.equal(nightfall.cd, 12);
  assert.equal(nightfall.cost, 4);
  assert.equal(nightfall.shape, 'ring');
  assert.equal(nightfall.radius, 1);
  assert.equal(nightfall.defaultPolicy, undefined);
  assert.equal(nightfall.describe, describeSkill(nightfall));
  assert.match(nightfall.describe, /^兑现档 · 当当前是夜晚，或当前是深夜时：/);
  assert.match(nightfall.describe, /28 点伤害/);
  assert.match(nightfall.describe, /易伤.*8 拍/);

  const generic = PLAYABLE_CATALOG.filter((e) => (e.skill.prerequisite ?? null) === null);
  assert.equal(generic.length, 9);
  const counts = { L1: 0, L2: 0, L3: 0, L4: 0 };
  for (const e of generic) counts[chainLevelKey(e)]++;
  assert.deepEqual(counts, { L1: 6, L2: 2, L3: 1, L4: 0 });

  const phaseEntry = PLAYABLE_CATALOG.find((e) => e.skill.id === 'sk_l1_phase');
  const nightEntry = PLAYABLE_CATALOG.find((e) => e.skill.id === 'sk_l1_nightfall');
  assert.equal(catalogPrice(phaseEntry), 2);
  assert.equal(UNRATED_CHAIN_WEIGHTS.L1, 100);
  assert.equal(catalogPrice(nightEntry), 5);
  assert.equal(UNRATED_CHAIN_WEIGHTS.L3, 30);

  const created = createRun(909);
  const state = chooseOpeningHero(created, created.opening[0]).state;
  const heroId = state.team[0];
  state.roster[heroId].slots = [null, null, null, null];
  const eligible = chainEligibleIds(state, heroId, PLAYABLE_CATALOG);
  assert.ok(eligible.has('sk_l1_phase'));
  assert.ok(eligible.has('sk_l1_nightfall'), 'standalone L3 sk_l1_nightfall must be visible with empty slots');
});

test('L13 sk_l1_phase triggers in day phase (12 dmg, 8-tick zone, 24 shield on lowest HP% ally) and skips at night', () => {
  const b = createBattle(501, {
    teams: [
      [
        dummy('caster', 4, 6, 500, 0, 0, [phaseSkill, null, null, null]),
        dummy('ally', 4, 8, 200, 0, 1),
      ],
      [dummy('foe', 4, 5, 500, 0, 0)],
    ],
  });
  const caster = b.units[0];
  const ally = b.units[1];
  const foe = b.units[2];
  ally.hp = ally.hpSnapshot = 60;
  caster.targetId = foe.id;
  caster.energy = 10;
  b.phase = 'day';
  assert.equal(choose(b, caster)?.skill?.id, 'sk_l1_phase');

  caster.gauge = GAUGE;
  step(b);
  assert.equal(500 - foe.hp, 12);
  assert.equal(b.zones.length, 1);
  assert.equal(b.zones[0].remain, 8);
  assert.equal(ally.shields.reduce((s, x) => s + x.amount, 0), 24, 'lowest HP% ally gets 24 shield');
  assert.equal(caster.cd[0], 11);

  // Night phase skips sk_l1_phase
  b.tick = 151;
  b.phase = 'night';
  caster.cd[0] = 0;
  assert.equal(choose(b, caster)?.kind, 'basic');
});

test('L14 sk_l1_nightfall skips in dawn/morning/noon/dusk, and blasts up to 3 foes for 28 dmg + 8-tick vulnerable in evening/midnight', () => {
  const b = createBattle(502, {
    teams: [
      [dummy('caster', 4, 6, 500, 0, 0, [nightfall, null, null, null])],
      [
        dummy('f1', 4, 5, 500, 0, 0),
        dummy('f2', 5, 5, 500, 0, 0),
        dummy('f3', 3, 5, 500, 0, 0),
      ],
    ],
  });
  const caster = b.units[0];
  const foes = b.units.slice(1);
  caster.targetId = foes[0].id;
  caster.energy = 10;
  for (const f of foes) {
    f.statuses.push({ id: 'legacy:snare', category: 'snare', remain: 10, stacks: 1 });
  }

  for (const [sub, phase] of [['dawn', 'day'], ['morning', 'day'], ['noon', 'day'], ['dusk', 'night']]) {
    b.phase = phase;
    b.subPhase = sub;
    assert.equal(choose(b, caster)?.kind, 'basic', `${sub} must skip sk_l1_nightfall`);
  }

  b.tick = 201;
  b.phase = 'night';
  b.subPhase = 'evening';
  assert.equal(choose(b, caster)?.skill?.id, 'sk_l1_nightfall');
  caster.gauge = GAUGE;
  step(b);
  for (const f of foes) {
    assert.equal(500 - f.hp, 28, `${f.id} takes 28 dmg`);
    assert.ok(getStacks(f, 'vulnerable') > 0, `${f.id} receives vulnerable`);
  }
  assert.equal(caster.cd[0], 12);

  // Midnight also satisfies sk_l1_nightfall
  b.tick = 251;
  b.phase = 'night';
  b.subPhase = 'midnight';
  caster.cd[0] = 0;
  assert.equal(choose(b, caster)?.skill?.id, 'sk_l1_nightfall');
});
