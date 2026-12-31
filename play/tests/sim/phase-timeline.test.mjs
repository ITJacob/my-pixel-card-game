import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_TICKS, PHASE_SEGMENT_TICKS, PHASE_SEQUENCE, SUBPHASE_TICKS, SUBPHASE_SEQUENCE, SUBPHASE_LABELS,
  HELL_START_TICK, HELL_DAMAGE_MULT, isHellTick,
  MVP_HEROES, STATUS_LIST, createBattle, getSnapshot, buildReport, step, mvpSetup, phaseForTick, subPhaseForTick, evalWhen, describeSkill,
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

test('day/night cycles 3 full 30s rounds independently from hell environment (tick >= 601)', () => {
  assert.equal(PHASE_SEGMENT_TICKS, 150);
  assert.equal(MAX_TICKS, 900);
  assert.equal(HELL_START_TICK, 601);
  assert.deepEqual([...PHASE_SEQUENCE], ['day', 'night', 'day', 'night', 'day', 'night']);

  const boundaries = [
    [1, 'day', false], [150, 'day', false], [151, 'night', false], [300, 'night', false],
    [301, 'day', false], [450, 'day', false], [451, 'night', false], [600, 'night', false],
    [601, 'day', true], [750, 'day', true], [751, 'night', true], [900, 'night', true],
  ];
  for (const [tick, phase, hell] of boundaries) {
    assert.equal(phaseForTick(tick), phase, `phaseForTick(${tick})`);
    assert.equal(isHellTick(tick), hell, `isHellTick(${tick})`);
  }

  for (const seed of [1, 42, 99991, 20261226]) {
    const b = longBattle(seed);
    assert.equal(b.phase, 'day');
    assert.equal(b.hell, false);
    advanceTo(b, 600);
    assert.equal(b.phase, 'night');
    assert.equal(b.hell, false);
    advanceTo(b, 601);
    assert.equal(b.phase, 'day', 'tick 601 is still day in the 3rd cycle');
    assert.equal(b.hell, true, 'tick 601 enters hell environment');
    advanceTo(b, 750);
    assert.equal(b.phase, 'day');
    assert.equal(b.hell, true);
    advanceTo(b, 751);
    assert.equal(b.phase, 'night', 'tick 751 enters 3rd night while hell stays active');
    assert.equal(b.hell, true);

    const changes = b.log.filter((e) => e.type === 'PhaseChanged');
    assert.deepEqual(changes.map((e) => [e.tick, e.data.phase, e.value, e.data.hell]), [
      [151, 'night', 1, false],
      [301, 'day', 0, false],
      [451, 'night', 1, false],
      [601, 'day', 0, true],
      [751, 'night', 1, true],
    ]);
    const hellEvents = b.log.filter((e) => e.type === 'HellEntered');
    assert.equal(hellEvents.length, 1);
    assert.equal(hellEvents[0].tick, 601);
  }
});

test('six sub-phases (dawn/morning/noon/dusk/evening/midnight) replace shadow and stay orthogonal to hell', () => {
  assert.equal(SUBPHASE_TICKS, 50);
  assert.deepEqual([...SUBPHASE_SEQUENCE], ['dawn', 'morning', 'noon', 'dusk', 'evening', 'midnight']);
  assert.equal(SUBPHASE_LABELS.dawn, '黎明');
  assert.equal(SUBPHASE_LABELS.midnight, '深夜');

  const subBounds = [
    [1, 'dawn', 'day', false], [50, 'dawn', 'day', false],
    [51, 'morning', 'day', false], [100, 'morning', 'day', false],
    [101, 'noon', 'day', false], [150, 'noon', 'day', false],
    [151, 'dusk', 'night', false], [200, 'dusk', 'night', false],
    [201, 'evening', 'night', false], [250, 'evening', 'night', false],
    [251, 'midnight', 'night', false], [300, 'midnight', 'night', false],
    [601, 'dawn', 'day', true], [750, 'noon', 'day', true],
    [751, 'dusk', 'night', true], [801, 'evening', 'night', true],
    [851, 'midnight', 'night', true], [900, 'midnight', 'night', true],
  ];
  for (const [tick, sub, phase, hell] of subBounds) {
    assert.equal(subPhaseForTick(tick), sub, `subPhaseForTick(${tick})`);
    assert.equal(phaseForTick(tick), phase, `phaseForTick(${tick})`);
    assert.equal(isHellTick(tick), hell, `isHellTick(${tick})`);
  }

  const b = longBattle(77);
  assert.equal('shadow' in b, false, 'Battle must not carry shadow');
  assert.equal('shadow' in getSnapshot(b), false, 'Snapshot must not carry shadow');
  assert.equal('shadow' in buildReport(b), false, 'Report must not carry shadow');

  advanceTo(b, 1);
  assert.equal(b.subPhase, 'dawn');
  assert.equal(evalWhen(b, b.units[0], { type: 'phase_is', phase: 'dawn' }), true);
  assert.equal(evalWhen(b, b.units[0], { type: 'phase_is', phase: 'day' }), true);
  assert.equal(evalWhen(b, b.units[0], { type: 'night_shadow' }), false);

  advanceTo(b, 160);
  assert.equal(b.subPhase, 'dusk');
  assert.equal(evalWhen(b, b.units[0], { type: 'phase_is', phase: 'dusk' }), true);
  assert.equal(evalWhen(b, b.units[0], { type: 'night_shadow' }), false, 'dusk is too early for night_shadow');

  advanceTo(b, 201);
  assert.equal(b.subPhase, 'evening');
  assert.equal(evalWhen(b, b.units[0], { type: 'phase_is', phase: 'evening' }), true);
  assert.equal(evalWhen(b, b.units[0], { type: 'night_shadow' }), true);

  advanceTo(b, 251);
  assert.equal(b.subPhase, 'midnight');
  assert.equal(evalWhen(b, b.units[0], { type: 'phase_is', phase: 'midnight' }), true);
  assert.equal(evalWhen(b, b.units[0], { type: 'night_shadow' }), true);

  advanceTo(b, 601);
  assert.equal(b.subPhase, 'dawn');
  assert.equal(b.phase, 'day');
  assert.equal(b.hell, true);
  assert.equal(evalWhen(b, b.units[0], { type: 'phase_is', phase: 'day' }), true);
  assert.equal(evalWhen(b, b.units[0], { type: 'phase_is', phase: 'hell_day' }), true);
  assert.equal(evalWhen(b, b.units[0], { type: 'phase_is', phase: 'hell_night' }), false);
  assert.equal(evalWhen(b, b.units[0], { type: 'night_shadow' }), false);

  advanceTo(b, 851);
  assert.equal(b.subPhase, 'midnight');
  assert.equal(b.phase, 'night');
  assert.equal(b.hell, true);
  assert.equal(evalWhen(b, b.units[0], { type: 'phase_is', phase: 'midnight' }), true);
  assert.equal(evalWhen(b, b.units[0], { type: 'phase_is', phase: 'hell_night' }), true);
  assert.equal(evalWhen(b, b.units[0], { type: 'night_shadow' }), true);
  assert.equal(b.log.some((e) => e.type === 'MeterGrown' && e.data?.meter === 'shadow'), false, 'no shadow MeterGrown events');
});

test('hell environment amplifies damage by 25% regardless of day or night', () => {
  for (const [phase, hell] of [['day', false], ['night', false], ['day', true], ['night', true]]) {
    const b = longBattle(5);
    const attacker = b.units[0], victim = b.units[1];
    b.phase = phase;
    b.hell = hell;
    const expected = hell ? 45 : 36;
    const hpBefore = victim.hp;
    assert.equal(dealDamage(b, attacker, victim, 36), expected, `dealDamage 36 in ${phase}/hell=${hell}`);
    assert.equal(hpBefore - victim.hp, expected);
    assert.equal(b.metrics[0].damage, expected);

    const strike = {
      id: `test_strike_${phase}_${hell}`, name: '测试打击', band: 3, cd: 0, cost: 0, shape: 'single',
      target: { side: 'enemy', pick: 'stable', limit: 1 }, when: { type: 'always' },
      effects: [{ type: 'damage', dmg: 40 }],
    };
    attacker.energy = 10;
    const beforeSkill = victim.hp;
    resolveAction(b, attacker, { band: 3, slot: 0, order: 0, kind: 'skill', skill: strike, label: strike.name, reason: '测试' }, victim);
    flushEffects(b);
    assert.equal(beforeSkill - victim.hp, hell ? 50 : 40, `skill 40 dmg in ${phase}/hell=${hell}`);
  }
  assert.equal(HELL_DAMAGE_MULT, 1.25);
});

test('phase_is labels render natural Chinese and a full match ends at 900 ticks (180s) in night under hell', () => {
  const labels = [
    ['day', '白天'], ['night', '黑夜'], ['hell', '炼狱'], ['hell_day', '炼狱白天'], ['hell_night', '炼狱黑夜'],
    ['dawn', '黎明'], ['morning', '晨午'], ['noon', '正午'], ['dusk', '傍晚'], ['evening', '夜晚'], ['midnight', '深夜'],
  ];
  for (const [p, word] of labels) {
    const sk = { ...MVP_HEROES.h04A.talent, id: `cond_${p}`, when: { type: 'phase_is', phase: p } };
    assert.ok(describeSkill(sk).includes(word), `describeSkill phase ${p}`);
    assert.ok(predicateSummary(sk.when).includes(word), `predicateSummary phase ${p}`);
    assert.doesNotMatch(describeSkill(sk), /hell_day|hell_night|\bhell\b|\bphase_is\b|影辉/);
  }

  const b = longBattle(123);
  while (!b.ended && b.tick < MAX_TICKS) step(b);
  assert.equal(b.tick, 900);
  assert.ok(b.ended);
  assert.equal(b.ended.reason, 'timeout');
  assert.equal(b.phase, 'night');
  assert.equal(b.hell, true);
  assert.equal(STATUS_LIST.length, 11);
});
