import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_TICKS, PHASE_SEGMENT_TICKS, PHASE_SEQUENCE, HELL_DAMAGE_MULT, MVP_HEROES, STATUS_LIST,
  createBattle, step, mvpSetup, phaseForTick, evalWhen, describeSkill,
} from '../../.test-dist/sim/index.js';
import { dealDamage, resolveAction, flushEffects } from '../../.test-dist/sim/effects.js';
import { predicateSummary } from '../../.test-dist/view/labels.js';

const dummyHero = { ...MVP_HEROES.h04A, hp: 100000, atk: 0 };

function longBattle(seed = 1) {
  return createBattle(seed, mvpSetup([dummyHero], [{ ...dummyHero }]));
}

function advanceTo(b, targetTick) {
  while (!b.ended && b.tick < targetTick) step(b);
}

test('six fixed 30s phases: two (day30+night30) cycles then hell day 30s and hell night 30s, no seed jitter', () => {
  assert.equal(PHASE_SEGMENT_TICKS, 150);
  assert.equal(MAX_TICKS, 900);
  assert.deepEqual([...PHASE_SEQUENCE], ['day', 'night', 'day', 'night', 'hell_day', 'hell_night']);

  const boundaries = [
    [1, 'day'], [150, 'day'], [151, 'night'], [300, 'night'],
    [301, 'day'], [450, 'day'], [451, 'night'], [600, 'night'],
    [601, 'hell_day'], [750, 'hell_day'], [751, 'hell_night'], [900, 'hell_night'],
  ];
  for (const [tick, expected] of boundaries) assert.equal(phaseForTick(tick), expected, `phaseForTick(${tick})`);

  for (const seed of [1, 42, 99991, 20261226]) {
    const b = longBattle(seed);
    assert.equal(b.phase, 'day');
    advanceTo(b, 150);
    assert.equal(b.phase, 'day');
    advanceTo(b, 151);
    assert.equal(b.phase, 'night', 'tick 151 enters first night (30s)');
    advanceTo(b, 300);
    assert.equal(b.phase, 'night');
    advanceTo(b, 301);
    assert.equal(b.phase, 'day', 'tick 301 enters second day cycle');
    advanceTo(b, 450);
    assert.equal(b.phase, 'day');
    advanceTo(b, 451);
    assert.equal(b.phase, 'night', 'tick 451 enters second night');
    advanceTo(b, 600);
    assert.equal(b.phase, 'night');
    advanceTo(b, 601);
    assert.equal(b.phase, 'hell_day', 'tick 601 enters hell day');
    advanceTo(b, 750);
    assert.equal(b.phase, 'hell_day');
    advanceTo(b, 751);
    assert.equal(b.phase, 'hell_night', 'tick 751 enters hell night');

    const changes = b.log.filter((e) => e.type === 'PhaseChanged');
    assert.deepEqual(changes.map((e) => [e.tick, e.data.phase, e.value]), [
      [151, 'night', 1],
      [301, 'day', 0],
      [451, 'night', 1],
      [601, 'hell_day', 2],
      [751, 'hell_night', 3],
    ]);
  }
});

test('shadow grows only outside normal day (night, hell day, hell night) every 12 ticks; phase_is scopes match rules', () => {
  const b = longBattle(77);
  advanceTo(b, 150);
  assert.equal(b.phase, 'day');
  assert.deepEqual(b.shadow, [0, 0], 'first 30s daylight has zero shadow');
  assert.equal(evalWhen(b, b.units[0], { type: 'phase_is', phase: 'day' }), true);

  advanceTo(b, 155);
  assert.equal(b.shadow[0], 0, 'tick 155 not yet at 12-tick mark');
  advanceTo(b, 156);
  assert.equal(b.shadow[0], 1, 'first shadow gain at tick 156 in first night');
  advanceTo(b, 300);
  assert.equal(b.shadow[0], 9, 'shadow caps at 9 by end of first 30s night');
  assert.equal(evalWhen(b, b.units[0], { type: 'night_shadow' }), true, 'night_shadow works in normal night');

  advanceTo(b, 301);
  b.shadow = [2, 2];
  advanceTo(b, 450);
  assert.equal(b.phase, 'day');
  assert.deepEqual(b.shadow, [2, 2], 'second daylight cycle does not grow shadow');

  advanceTo(b, 600);
  assert.equal(b.phase, 'night', 'second night at 451..600');
  assert.equal(evalWhen(b, b.units[0], { type: 'phase_is', phase: 'night' }), true);
  assert.equal(evalWhen(b, b.units[0], { type: 'phase_is', phase: 'hell' }), false);

  advanceTo(b, 601);
  assert.equal(b.phase, 'hell_day');
  b.shadow = [4, 4];
  advanceTo(b, 611);
  assert.equal(b.shadow[0], 4);
  advanceTo(b, 612);
  assert.equal(b.shadow[0], 5, 'hell day keeps shadow growth');
  assert.equal(evalWhen(b, b.units[0], { type: 'phase_is', phase: 'hell' }), true, 'phase_is hell matches hell_day');
  assert.equal(evalWhen(b, b.units[0], { type: 'phase_is', phase: 'hell_day' }), true);
  assert.equal(evalWhen(b, b.units[0], { type: 'phase_is', phase: 'hell_night' }), false);
  assert.equal(evalWhen(b, b.units[0], { type: 'phase_is', phase: 'night' }), false, 'hell day is not normal night');
  assert.equal(evalWhen(b, b.units[0], { type: 'night_shadow' }), false, 'night_shadow not active in hell');

  advanceTo(b, 751);
  assert.equal(b.phase, 'hell_night');
  b.shadow = [4, 4];
  advanceTo(b, 755);
  assert.equal(b.shadow[0], 4);
  advanceTo(b, 756);
  assert.equal(b.shadow[0], 5, 'hell night also keeps shadow growth');
  assert.equal(evalWhen(b, b.units[0], { type: 'phase_is', phase: 'hell' }), true, 'phase_is hell matches hell_night');
  assert.equal(evalWhen(b, b.units[0], { type: 'phase_is', phase: 'hell_night' }), true);
  assert.equal(evalWhen(b, b.units[0], { type: 'phase_is', phase: 'hell_day' }), false);
  assert.equal(evalWhen(b, b.units[0], { type: 'phase_is', phase: 'night' }), false, 'hell night is still hell, not normal night');
});

test('hell day and hell night both amplify damage by 25%; normal day and night do not', () => {
  for (const phase of ['day', 'night', 'hell_day', 'hell_night']) {
    const b = longBattle(5);
    const attacker = b.units[0], victim = b.units[1];
    b.phase = phase;
    const expected = phase.startsWith('hell') ? 45 : 36;
    const hpBefore = victim.hp;
    assert.equal(dealDamage(b, attacker, victim, 36), expected, `dealDamage 36 in ${phase}`);
    assert.equal(hpBefore - victim.hp, expected);
    assert.equal(b.metrics[0].damage, expected);

    const strike = {
      id: `test_strike_${phase}`, name: '测试打击', band: 3, cd: 0, cost: 0, shape: 'single',
      target: { side: 'enemy', pick: 'stable', limit: 1 }, when: { type: 'always' },
      effects: [{ type: 'damage', dmg: 40 }],
    };
    b.phase = phase;
    attacker.energy = 10;
    const beforeSkill = victim.hp;
    resolveAction(b, attacker, { band: 3, slot: 0, order: 0, kind: 'skill', skill: strike, label: strike.name, reason: '测试' }, victim);
    flushEffects(b);
    assert.equal(beforeSkill - victim.hp, phase.startsWith('hell') ? 50 : 40, `skill 40 dmg in ${phase}`);
  }
  assert.equal(HELL_DAMAGE_MULT, 1.25);
});

test('phase_is labels render natural Chinese and a full match ends at 900 ticks (180s) in hell night', () => {
  const labels = [
    ['day', '白天'], ['night', '黑夜'], ['hell', '炼狱'], ['hell_day', '炼狱白天'], ['hell_night', '炼狱黑夜'],
  ];
  for (const [p, word] of labels) {
    const sk = { ...MVP_HEROES.h04A.talent, id: `cond_${p}`, when: { type: 'phase_is', phase: p } };
    assert.ok(describeSkill(sk).includes(word), `describeSkill phase ${p}`);
    assert.ok(predicateSummary(sk.when).includes(word), `predicateSummary phase ${p}`);
    assert.doesNotMatch(describeSkill(sk), /hell_day|hell_night|\bhell\b|\bphase_is\b/);
  }

  const b = longBattle(123);
  while (!b.ended && b.tick < MAX_TICKS) step(b);
  assert.equal(b.tick, 900);
  assert.ok(b.ended);
  assert.equal(b.ended.reason, 'timeout');
  assert.equal(b.phase, 'hell_night');
  assert.equal(STATUS_LIST.length, 26);
});
