import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASIC_ATTACK_ENERGY, ENERGY_MAX, ENERGY_REGEN_INTERVAL, ENERGY_START,
  SEEDS, createBattle, mountLegacyMark, predicateText, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { payChoice } from '../../.test-dist/sim/effects.js';
import { evalWhen } from '../../.test-dist/sim/policy.js';
import { countUnitBuffs } from '../../.test-dist/sim/targeting.js';
import { MVP_HEROES } from '../../.test-dist/sim/content/index.js';

function dummy(id, col, row, hp = 900, atk = 10, line = 0, range = 1, rate = 0, talent = null) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: talent ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

test('E1 energy economy: starts at 3, regenerates +1 every 2 ticks, basic attack grants +1 capped at 10, mirror symmetric', () => {
  assert.equal(ENERGY_START, 3);
  assert.equal(ENERGY_MAX, 10);
  assert.equal(ENERGY_REGEN_INTERVAL, 2);
  assert.equal(BASIC_ATTACK_ENERGY, 1);

  const b = createBattle(100, {
    teams: [
      [dummy('a0', 4, 6, 900, 10, 0, 1, 0)],
      [dummy('b0', 4, 5, 900, 10, 0, 1, 0)],
    ],
  });
  const a = b.units[0];
  assert.equal(a.energy, 3);

  step(b);
  assert.equal(b.tick, 1);
  assert.equal(a.energy, 3, 'odd tick 1 should not regen energy');

  step(b);
  assert.equal(b.tick, 2);
  assert.equal(a.energy, 4, 'even tick 2 should regen +1 energy');

  step(b);
  assert.equal(b.tick, 3);
  assert.equal(a.energy, 4, 'odd tick 3 should not regen energy');

  step(b);
  assert.equal(b.tick, 4);
  assert.equal(a.energy, 5, 'even tick 4 should regen +1 energy');

  // Basic attack gives +1 energy and clamps at ENERGY_MAX
  const basicChoice = { band: 4, slot: -1, order: 0, kind: 'basic', skill: null, label: '普攻', reason: '' };
  payChoice(b, a, basicChoice);
  assert.equal(a.energy, 6, 'basic attack grants +1 energy');

  a.energy = 10;
  payChoice(b, a, basicChoice);
  assert.equal(a.energy, 10, 'basic attack energy respects ENERGY_MAX');

  // Mirror symmetry remains 0:0:30
  let w0 = 0, w1 = 0, draw = 0;
  const setup0 = [{ hero: MVP_HEROES.h04A, col: 4, row: 6, line: 0, skills: MVP_HEROES.h04A.chain }];
  const setup1 = [{ hero: MVP_HEROES.h04A, col: 4, row: 5, line: 0, skills: MVP_HEROES.h04A.chain }];
  for (const seed of SEEDS) {
    const res = runBattle(seed, { teams: [setup0, setup1] });
    const winner = res.winner ?? res.ended?.winner;
    if (winner === 0) w0++;
    else if (winner === 1) w1++;
    else draw++;
  }
  assert.deepEqual([w0, w1, draw], [0, 0, 30]);
});

test('long castTime=4 completes at tick+4, and sleep interrupts active cast with CastVoided', () => {
  const longCast = {
    id: 'test_cast_4', name: '长吟', cd: 10, cost: 2, castTime: 4, band: 2,
    shape: 'single', target: { side: 'enemy', pick: 'stable', limit: 1 },
    when: { type: 'always' }, effects: [{ type: 'damage', dmg: 40 }],
  };
  const b1 = createBattle(101, {
    teams: [
      [{ ...dummy('c0', 4, 6, 900, 10, 0, 2, 0), skills: [longCast, null, null, null] }],
      [dummy('e0', 4, 5, 900, 0, 0, 1, 0)],
    ],
  });
  const c0 = b1.units[0];
  const e0 = b1.units[1];
  c0.gauge = 75;
  c0.energy = 5;
  step(b1); // tick 1 starts cast (remain 4)
  assert.equal(b1.castStarted, 1);
  assert.equal(b1.castDone, 0);
  assert.equal(e0.hp, 900);

  step(b1); // tick 2 (remain 3)
  step(b1); // tick 3 (remain 2)
  step(b1); // tick 4 (remain 1)
  assert.equal(b1.castDone, 0, 'castTime=4 must not resolve early');

  step(b1); // tick 5 (remain 0 -> completes)
  assert.equal(b1.castDone, 1, 'castTime=4 resolves at startTick + 4');
  assert.ok(e0.hp < 900, 'completed cast deals damage');

  // Sleep interrupts active cast
  const b2 = createBattle(102, {
    teams: [
      [{ ...dummy('c1', 4, 6, 900, 10, 0, 2, 0), skills: [longCast, null, null, null] }],
      [dummy('e1', 4, 5, 900, 0, 0, 1, 0)],
    ],
  });
  const c1 = b2.units[0];
  c1.gauge = 75;
  c1.energy = 5;
  step(b2); // tick 1 starts cast
  assert.equal(b2.castStarted, 1);
  mountLegacyMark(b2, c1, 'sleep', 6, b2.units[1].id);
  step(b2); // tick 2 voidInvalidCasts cancels due to sleep
  assert.equal(b2.castVoid, 1);
  assert.equal(b2.castDone, 0);
  const voidEvent = b2.log.find((ev) => ev.type === 'CastVoided');
  assert.equal(voidEvent?.reason, '被沉睡打断');
});

test('new strategic predicates (target_has_shield, enemy_buff_count, enemy_cast_recent, enemies_in_range) and Chinese descriptions', () => {
  const b = createBattle(103, {
    teams: [
      [dummy('a0', 4, 6, 900, 10, 0, 2, 0)],
      [dummy('e0', 4, 5, 900, 0, 0, 1, 0), dummy('e1', 5, 5, 900, 0, 0, 1, 0), dummy('e2', 4, 0, 900, 0, 0, 1, 0)],
    ],
  });
  const a0 = b.units[0];
  const e0 = b.units[1];
  a0.targetId = e0.id;

  // target_has_shield uses shieldSnapshot
  assert.equal(evalWhen(b, a0, { type: 'target_has_shield', min: 10 }), false);
  e0.shieldSnapshot = 10;
  assert.equal(evalWhen(b, a0, { type: 'target_has_shield', min: 10 }), true);
  assert.equal(evalWhen(b, a0, { type: 'target_has_shield', min: 15 }), false);

  // enemy_buff_count counts shield (as 1) + distinct buff categories (deduped)
  assert.equal(countUnitBuffs(e0, true), 1);
  assert.equal(evalWhen(b, a0, { type: 'enemy_buff_count', min: 2 }), false);
  mountLegacyMark(b, e0, 'haste', 6, e0.id);
  mountLegacyMark(b, e0, 'haste', 6, e0.id);
  assert.equal(countUnitBuffs(e0, true), 2, 'duplicate category counts once');
  assert.equal(evalWhen(b, a0, { type: 'enemy_buff_count', min: 2 }), true);
  mountLegacyMark(b, e0, 'guard', 6, e0.id);
  assert.equal(countUnitBuffs(e0, true), 3);
  assert.equal(evalWhen(b, a0, { type: 'enemy_buff_count', min: 3 }), true);

  // enemy_cast_recent enforces strict < battle.tick (no same-tick asymmetry)
  b.tick = 10;
  e0.lastSkillCastTick = 10;
  assert.equal(evalWhen(b, a0, { type: 'enemy_cast_recent', window: 6 }), false, 'same-tick cast must not trigger');
  b.tick = 11;
  assert.equal(evalWhen(b, a0, { type: 'enemy_cast_recent', window: 6 }), true, 'next tick triggers');
  b.tick = 16;
  assert.equal(evalWhen(b, a0, { type: 'enemy_cast_recent', window: 6 }), true, 'boundary tick 6 triggers');
  b.tick = 17;
  assert.equal(evalWhen(b, a0, { type: 'enemy_cast_recent', window: 6 }), false, 'expired past window');

  // enemies_in_range counts alive selectable enemies within effective range
  assert.equal(evalWhen(b, a0, { type: 'enemies_in_range', min: 2 }), true, 'e0 and e1 are within range 2');
  assert.equal(evalWhen(b, a0, { type: 'enemies_in_range', min: 3 }), false, 'e2 is far away');

  // Chinese predicate texts without English leaks
  const texts = [
    predicateText({ type: 'target_has_shield' }),
    predicateText({ type: 'target_has_shield', min: 20 }),
    predicateText({ type: 'enemy_buff_count', min: 2 }),
    predicateText({ type: 'enemy_cast_recent', window: 5 }),
    predicateText({ type: 'enemies_in_range', min: 2 }),
  ];
  assert.deepEqual(texts, [
    '目标拥有护盾',
    '目标护盾至少达到 20 点',
    '目标至少带有 2 项护盾或正面增益',
    '目标近 5 拍内施放过技能或天赋',
    '射程内至少有 2 名敌人',
  ]);
  for (const t of texts) {
    assert.ok(!/[a-zA-Z_]/.test(t), `predicateText leaked English: ${t}`);
  }
});
