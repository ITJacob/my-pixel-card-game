import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_SKILLS, describeSkill, MVP_HEROES, SEEDS, createBattle, describeBranch,
  mvpSetup, policyBandValue, runToEnd, skillById, step,
} from '../../.test-dist/sim/index.js';
import { buildReport } from '../../.test-dist/sim/report.js';
import { BattlePlayback } from '../../.test-dist/view/playback.js';
import { intentPreviewCells } from '../../.test-dist/view/board.js';
import { unitVisualProfile } from '../../.test-dist/view/appearance.js';
import { consumeTickEvents } from '../../.test-dist/view/trajectory.js';
import { endReasonLabel } from '../../.test-dist/view/labels.js';

test('INV-11: every content skill has computed describe matching describeBranch and real effect numbers', () => {
  assert.ok(ALL_SKILLS.length >= 60);
  for (const skill of ALL_SKILLS) {
    assert.equal(typeof skill.describe, 'string', skill.id);
    assert.match(skill.describe, skill.passive ? /^被动 · / : /档/);
    assert.match(skill.describe, /\d/);
    assert.equal(skill.describe, describeSkill(skill), skill.id);
  }
  const ringDamage = skillById('sk_l2_t3_arc');
  const desc = describeBranch({ when: ringDamage.when, band: ringDamage.band ?? policyBandValue(ringDamage.defaultPolicy) }, ringDamage);
  assert.match(desc, /4 点伤害/, '12 点 ring 伤害按 3 命中折价后描述应为 4');
  const h04L4 = MVP_HEROES.h04A.chain.find((skill) => skill.id === 'sk_l4_04A');
  assert.match(h04L4.describe, /解除自身「潜行」/);
});

test('report exposes representative action, zero-damage functional actions, key events and end reason', () => {
  const battle = runToEnd(createBattle(4242, mvpSetup(MVP_HEROES.h14A ? [MVP_HEROES.h14A, MVP_HEROES.h04A] : [], [MVP_HEROES.h15A, MVP_HEROES.h05B])));
  const report = buildReport(battle);
  assert.match(endReasonLabel(report.reason), /全灭|生命|结束/);
  assert.ok(report.topDamage.length > 0);
  assert.ok(report.topDamage[0].representative, '伤害第一单位应有代表出手事件');
  assert.ok(report.conditions.length > 0);
  assert.ok(report.conditions.every((row) => row.cells !== undefined && row.targetId !== undefined));
  assert.ok(Array.isArray(report.keyEvents));
});

test('policyBandValue maps five bands closed values and battle emits PhaseChanged/BattleCreated setup', () => {
  assert.deepEqual([policyBandValue('peril'), policyBandValue('always'), policyBandValue('night_shadow'), policyBandValue('other')], [0, 2, 3, 3]);
  const battle = runToEnd(createBattle(SEEDS[0], mvpSetup(
    [{ ...MVP_HEROES.h04A, atk: 0, hp: 5000 }],
    [{ ...MVP_HEROES.h05B, atk: 0, hp: 5000 }],
  )));
  assert.equal(battle.log[0].type, 'BattleCreated');
  assert.ok(battle.log[0].data.setup);
  assert.equal(battle.log.filter((event) => event.type === 'PhaseChanged').length, 5);
  assert.ok(battle.log.some((event) => event.type === 'ActionChosen'));
  assert.ok(battle.log.every((event) => !(event.from && 'x' in event.from) && !(event.to && 'x' in event.to)));
});

test('intentPreviewCells yields ring/line previews only for matching skill intents and six heroes differ in shape/color', () => {
  const hero = MVP_HEROES.h04A;
  const ringSkill = { ...hero.talent, shape: 'ring', radius: 1, target: { side: 'enemy', limit: 2 } };
  const setup = mvpSetup([hero], [MVP_HEROES.h05B], false);
  setup.teams[0][0] = { ...setup.teams[0][0], talent: ringSkill, skills: [] };
  const battle = createBattle(77, setup);
  const unit = battle.units[0];
  unit.targetId = battle.units[1].id;
  unit.intent = { action: 'skill', skillId: ringSkill.id, band: 2, reason: '', targetId: unit.targetId, moveDest: null };
  const previews = intentPreviewCells(battle, 0);
  assert.ok(previews.length > 1, 'ring 意图应提供多格预览');
  unit.intent = { ...unit.intent, skillId: 'unknown-single' };
  unit.talent = { ...ringSkill, id: 'single_shape', shape: 'single' };
  unit.intent.skillId = 'single_shape';
  assert.deepEqual(intentPreviewCells(battle, 0), []);

  const profiles = ['h04A', 'h05B', 'h14A', 'h15A', 'h21A', 'h22B', 'h13A', 'h08A', 'h18A'].map((id) => unitVisualProfile(id, 0, 0));
  assert.equal(new Set(profiles.map((p) => p.shape)).size, 9);
  assert.equal(new Set(profiles.map((p) => p.color)).size, 9);

  const coneSkill = { ...hero.talent, id: 'cone_preview', shape: 'cone', length: 2, target: { side: 'enemy', limit: 3 } };
  unit.talent = coneSkill;
  unit.intent = { action: 'skill', skillId: coneSkill.id, band: 0, reason: '', targetId: battle.units[1].id, moveDest: null };
  assert.ok(intentPreviewCells(battle, 0).length >= 5, 'cone 意图应提供扇面多格预览');

  const castRing = { ...ringSkill, id: 'cast_ring_preview', shape: 'ring', castTime: 2 };
  unit.talent = castRing;
  unit.intent = { action: 'wait', skillId: null, band: 4, reason: '', targetId: null, moveDest: null };
  battle.casts = [{
    unitId: unit.id, targetId: battle.units[1].id, remain: 1, startedTick: 0,
    choice: { band: 3, slot: 0, order: 0, kind: 'skill', skill: castRing, label: 'cast_ring_preview', reason: '' },
  }];
  assert.ok(intentPreviewCells(battle, 0).length > 1, '多拍吟唱期间 ring 预览应持续可见');
});

test('multi-cell displacement replay preserves every intermediate cell', () => {
  const from = { col: 2, row: 8 };
  const path = [{ col: 2, row: 7 }, { col: 2, row: 6 }];
  const summary = consumeTickEvents([{
    tick: 3, type: 'UnitDisplaced', unitId: 'a', targetId: 'b', from, to: path[1], cells: path, data: { dir: 'push' },
  }]);
  assert.deepEqual(summary.paths.get('b'), [from, path[0], path[1]]);
  assert.equal(summary.displaced.get('b'), 'push');
});

test('BattlePlayback pauses both simulation ticks and frame FX callbacks until resumed', () => {
  const battle = createBattle(123, mvpSetup([MVP_HEROES.h04A], [MVP_HEROES.h05B]));
  const originalRaf = globalThis.requestAnimationFrame;
  const originalCancel = globalThis.cancelAnimationFrame;
  let callback = null;
  globalThis.requestAnimationFrame = (cb) => { callback = cb; return 1; };
  globalThis.cancelAnimationFrame = () => {};
  const frames = [];
  const playback = new BattlePlayback(battle, () => {}, (dt) => frames.push(dt), () => {});
  try {
    const t0 = performance.now();
    playback.start();
    callback(t0 + 100);
    assert.equal(frames.length, 1);
    playback.togglePause();
    const tickAtPause = battle.tick;
    callback(t0 + 220);
    callback(t0 + 340);
    assert.equal(battle.tick, tickAtPause);
    assert.equal(frames.length, 1, '暂停时不得回调推进 PathMotion/tickFx');
  } finally {
    playback.destroy();
    globalThis.requestAnimationFrame = originalRaf;
    globalThis.cancelAnimationFrame = originalCancel;
  }
});
