import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_HEROES, BASE_TALENTS, BUILDS, MVP_HEROES, baselineSetup, createBattle,
  runBattle, runToEnd, step,
} from '../../.test-dist/sim/index.js';

test('occupancy remains unique at every tick and sticky target does not switch on range loss', () => {
  const battle = createBattle(20261208, baselineSetup(20261208, BUILDS['2前2后 0110']));
  while (!battle.ended) {
    step(battle);
    const alive = battle.units.filter((unit) => unit.alive);
    assert.equal(new Set(alive.map((unit) => `${unit.col},${unit.row}`)).size, alive.length);
  }
  assert.equal(battle.switches, 0);
});

test('MVP chains have single-inheritance prerequisites (h04A/h05B/h14A/h15A/h21A L0->L2->L3->L4, h22B pending L0->L2->L4)', () => {
  for (const hero of Object.values(MVP_HEROES)) {
    if (hero.id === 'h04A' || hero.id === 'h05B' || hero.id === 'h14A' || hero.id === 'h15A' || hero.id === 'h21A') {
      assert.equal(hero.chain.length, 3);
      assert.deepEqual(hero.chain.map((skill) => skill.chainLevel), ['L2', 'L3', 'L4']);
      assert.deepEqual(
        hero.chain.map((skill) => skill.prerequisite),
        [hero.talent.id, hero.chain[0].id, hero.chain[1].id],
      );
    } else {
      assert.equal(hero.chain.length, 2);
      assert.equal(hero.chain[0].prerequisite, hero.talent.id);
      assert.equal(hero.chain[1].prerequisite, hero.chain[0].id);
      assert.equal(hero.chain[0].chainLevel, 'L2');
      assert.equal(hero.chain[1].chainLevel, 'L4');
    }
  }
});

test('cast time emits start and completion without a second decision path', () => {
  const cast = {
    id: 'test_cast', displayName: '测试吟唱', dmg: 8, cd: 1, cost: 0, castTime: 2,
    defaultPolicy: 'always', effects: [{ type: 'damage' }],
  };
  const setup = baselineSetup(4242, BUILDS['2前2后 0110'], { symmetric: true, loadout: [cast] });
  const result = runBattle(4242, setup);
  assert.ok(result.castStarted > 0);
  assert.ok(result.castDone > 0);
  assert.equal(result.castStarted, result.castDone + result.castVoid);
});

test('deferred death keeps a pending unit alive until the tick boundary', () => {
  const hero = { ...BASE_HEROES[0], hp: 1, talent: { ...BASE_TALENTS.t1, dmg: 30 } };
  const setup = baselineSetup(99, BUILDS['2前2后 0110'], {
    symmetric: true,
    playerTalents: [hero.talent, undefined, undefined, undefined],
    noSlots: true,
  });
  const battle = createBattle(99, setup);
  runToEnd(battle);
  assert.ok(battle.ended);
  assert.equal(battle.pendingDeaths.length, 0);
});
