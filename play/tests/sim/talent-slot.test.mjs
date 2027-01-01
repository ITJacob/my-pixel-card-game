import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, TALENT_SLOT, choose, createBattle, mvpSetup, step,
} from '../../.test-dist/sim/index.js';
import { flushEffects, payChoice, resolveAction } from '../../.test-dist/sim/effects.js';
import {
  PLAYABLE_CATALOG, buySkill, chainEligibleIds, createHeroState, createRun, chooseOpeningHero,
  enemyUnitSetups, generateEnemy, playerUnitSetups, setPolicy, setTalentPolicy,
} from '../../.test-dist/run/index.js';

const hero = MVP_HEROES.h04A;
const l2 = hero.chain.find((s) => s.id === 'sk_l2_04A');
const l3 = hero.chain.find((s) => s.id === 'sk_l3_04A');
const l4 = hero.chain.find((s) => s.id === 'sk_l4_04A');

function skill(id, extra = {}) {
  return {
    id, name: id, band: 3, cd: 6, cost: 2, castTime: 0, shape: 'single',
    target: { side: 'enemy', pick: 'stable', limit: 1 },
    when: { type: 'always' }, effects: [{ type: 'damage', dmg: 10 }], ...extra,
  };
}

function passiveEnemy() {
  const t = skill('passive_enemy_talent', { cost: 99, when: { type: 'chance' } });
  return { ...hero, id: 'talent_slot_dummy', hp: 500000, atk: 0, talent: t, chain: [] };
}

test('G0-T: unit keeps talent outside 4 equip slots and unit.skills/cd/policies all align to 0..3', () => {
  const eq = [skill('eq_a'), skill('eq_b'), skill('eq_c'), skill('eq_d')];
  const battle = createBattle(11, {
    teams: [
      [{ hero, col: 4, row: 8, line: 0, talent: hero.talent, skills: eq, policies: ['always', null, 'peril', null] }],
      [{ hero: passiveEnemy(), col: 4, row: 3, line: 0, skills: [] }],
    ],
  });
  const unit = battle.units[0];
  assert.equal(unit.talent.id, hero.talent.id);
  assert.equal(unit.talentCd, 0);
  assert.deepEqual(unit.skills.map((s) => s?.id), eq.map((s) => s.id));
  assert.ok(!unit.skills.some((s) => s?.id === unit.talent.id));
  assert.equal(unit.cd.length, 4);
  assert.equal(unit.policies.length, 4);
  assert.deepEqual(unit.policies, ['always', null, 'peril', null]);
});

test('G0-T: talent competes by band first, wins same-band tie against all 4 equip slots, and uses its own cd/cost', () => {
  const t = skill('tie_talent', { band: 2, cd: 10, cost: 3, when: { type: 'always' } });
  const eq = [
    skill('eq_band3', { band: 3 }),
    skill('eq_band2', { band: 2 }),
    skill('eq_band2_slot3', { band: 2 }),
    skill('eq_band3_last', { band: 3 }),
  ];
  const battle = createBattle(12, {
    teams: [
      [{ hero: { ...hero, range: 4, talent: t }, col: 4, row: 8, line: 0, talent: t, skills: eq, policies: [] }],
      [{ hero: passiveEnemy(), col: 4, row: 4, line: 0, skills: [] }],
    ],
  });
  const unit = battle.units[0];
  unit.targetId = battle.units[1].id;
  unit.energy = 10;

  const first = choose(battle, unit);
  assert.equal(first.skill.id, 'tie_talent', 'talent wins band:2 tie over equip slots regardless of equip order');
  assert.equal(first.slot, TALENT_SLOT);
  payChoice(battle, unit, first);
  assert.equal(unit.talentCd, 10, 'talent cooldown stored on talentCd');
  assert.deepEqual(unit.cd, [0, 0, 0, 0], 'equip CDs untouched by talent cast');
  assert.equal(unit.energy, 7, 'talent cost deducted');

  const second = choose(battle, unit);
  assert.equal(second.skill.id, 'eq_band2', 'equip band:2 next in line while talent on cooldown');
  payChoice(battle, unit, second);
  assert.equal(unit.cd[1], second.skill.cd, 'equip cooldown stored at its own index 1');
  assert.equal(unit.talentCd, 10, 'equip cast does not touch talentCd');
});

test('G0-T: basic attack resets talentCd only, and untargeted gauge_shift cd delta shifts talent and all 4 equip CDs', () => {
  const t = skill('reset_talent', { cd: 10 });
  const eq = [skill('cd_a'), skill('cd_b'), null, null];
  const battle = createBattle(13, {
    teams: [
      [{ hero: { ...hero, talent: t }, col: 4, row: 8, line: 0, talent: t, skills: eq }],
      [{ hero: passiveEnemy(), col: 4, row: 4, line: 0, skills: [] }],
    ],
  });
  const unit = battle.units[0];
  unit.talentCd = 5;
  unit.cd = [4, 3, 2, 1];
  payChoice(battle, unit, { band: 4, slot: -1, order: 0, kind: 'basic', skill: null, label: '普攻', reason: '' });
  assert.equal(unit.talentCd, 0, 'basic attack resets talent cooldown');
  assert.deepEqual(unit.cd, [4, 3, 2, 1], 'basic attack no longer wipes cd[0] of equip slots');

  const shiftSkill = skill('cd_shift_skill', {
    effects: [{ type: 'gauge_shift', cd: -2, target: { side: 'self', area: { center: 'self', n: 0 }, limit: 1 } }],
  });
  unit.talentCd = 5;
  unit.cd = [4, 3, 2, 1];
  unit.targetId = battle.units[1].id;
  resolveAction(battle, unit, { band: 3, slot: 0, order: 0, kind: 'skill', skill: shiftSkill, label: 'shift', reason: '' }, unit, true);
  flushEffects(battle);
  assert.equal(unit.talentCd, 3, 'untargeted gauge_shift cd applies to talentCd too');
  assert.deepEqual(unit.cd, [2, 1, 0, 0], 'untargeted gauge_shift cd applies to all 4 equip CDs');
});

test('G0-T: Run state has 4 empty equip slots, allows exclusive L2/L3/L4 plus a generic in slot 4 via real purchases', () => {
  const base = chooseOpeningHero(createRun(77), createRun(77).opening[0]).state;
  let state = structuredClone(base);
  state.roster = { h04A: createHeroState('h04A', 0) };
  state.team = ['h04A'];
  state.policies = { h04A: [null, null, null, null] };
  state.mode = 'preparation';
  state.gold = 100;
  assert.deepEqual(state.roster.h04A.slots, [null, null, null, null]);
  assert.equal(chainEligibleIds(state, 'h04A', PLAYABLE_CATALOG).has('sk_l2_04A'), true);

  state.shop = [
    { id: 'b-l2', kind: 'skill', heroId: 'h04A', skillId: l2.id, rarity: null, price: 3 },
    { id: 'b-l3', kind: 'skill', heroId: 'h04A', skillId: l3.id, rarity: null, price: 5 },
    { id: 'b-l4', kind: 'skill', heroId: 'h04A', skillId: l4.id, rarity: null, price: 8 },
    { id: 'b-gen', kind: 'skill', heroId: 'h04A', skillId: 'sk_l1_siege', rarity: null, price: 3 },
  ];
  assert.equal(buySkill(state, 'b-l2', 0).ok, true);
  state = buySkill(state, 'b-l2', 0).state;
  assert.equal(buySkill(state, 'b-l3', 1).ok, true);
  state = buySkill(state, 'b-l3', 1).state;
  assert.equal(buySkill(state, 'b-l4', 2).ok, true);
  state = buySkill(state, 'b-l4', 2).state;

  assert.deepEqual(state.roster.h04A.slots, [l2.id, l3.id, l4.id, null]);
  assert.equal(buySkill(state, 'b-gen', 3).ok, true, '4th equip slot still accepts a generic after full exclusive chain');
  state = buySkill(state, 'b-gen', 3).state;
  assert.deepEqual(state.roster.h04A.slots, [l2.id, l3.id, l4.id, 'sk_l1_siege']);
  assert.equal(state.stats.filledSlotsRound, 1, 'filledSlotsRound triggers on all 4 equip slots filled');

  const setup = playerUnitSetups(state)[0];
  assert.equal(setup.talent.id, 't04A');
  assert.deepEqual(setup.skills.map((s) => s?.id), [l2.id, l3.id, l4.id, 'sk_l1_siege']);
  assert.equal(setup.skills.length, 4);

  assert.equal(setPolicy(state, 'h04A', 4, 'always').ok, false);
  assert.equal(setPolicy(state, 'h04A', 3, 'always').ok, true);
  assert.equal(setTalentPolicy(state, 'h04A', 'not-a-policy').ok, false);
  const s2 = setTalentPolicy(setPolicy(state, 'h04A', 3, 'always').state, 'h04A', 'peril').state;
  const setup2 = playerUnitSetups(s2)[0];
  assert.equal(setup2.talentPolicy, 'peril');
  assert.deepEqual(setup2.policies, [null, null, null, 'always']);
});

test('G0-T: 4th equip generic and separate talent both cast in a real 5-skill battle', () => {
  const gen = skill('extra_generic_dmg', { band: 2, cd: 40, cost: 1 });
  const frontDummy = { ...passiveEnemy(), id: 'talent_slot_front', range: 1 };
  const backDummy = { ...passiveEnemy(), id: 'talent_slot_back', line: 1, range: 10 };
  const battle = createBattle(13, {
    teams: [
      [{ hero, col: 4, row: 8, line: 0, talent: hero.talent, skills: [gen, l2, l3, l4], policies: [null, null, null, null] }],
      [
        { hero: frontDummy, col: 4, row: 4, line: 0, skills: [] },
        { hero: backDummy, col: 0, row: 0, line: 1, skills: [] },
      ],
    ],
  });
  while (!battle.ended && battle.tick < 100) step(battle);
  const byId = battle.metrics[0].castsBySkill;
  assert.ok(byId.t04A > 0, 'talent still casts');
  assert.ok(byId.extra_generic_dmg > 0, 'generic in equip slot 0 casts');
  assert.ok(byId.sk_l2_04A > 0, 'L2 casts');
  assert.ok(byId.sk_l3_04A > 0, 'L3 casts');
  assert.ok(byId.sk_l4_04A > 0, 'L4 in equip slot 3 casts');
});

test('G0-T: enemy unit setups separate skillIds[0] into talent and rest into 4 equip slots', () => {
  for (const round of [1, 12, 30, 50]) {
    const enemy = generateEnemy(12345, round);
    const setups = enemyUnitSetups(enemy);
    for (let i = 0; i < setups.length; i++) {
      const u = setups[i];
      assert.equal(u.talent.id, enemy.units[i].skillIds[0]);
      assert.deepEqual(u.skills.map((s) => s?.id ?? null), [0, 1, 2, 3].map((idx) => enemy.units[i].skillIds[idx + 1] ?? null));
      assert.ok(!u.skills.some((s) => s?.id === u.talent.id), 'enemy talent not duplicated into equip skills');
    }
  }
  assert.ok(createHeroState('h05B', 0).slots.every((slot) => slot === null));
  assert.deepEqual(mvpSetup([hero], [MVP_HEROES.h05B]).teams[0][0].skills.map((s) => s?.id), [l2.id, l3.id, l4.id]);
});
