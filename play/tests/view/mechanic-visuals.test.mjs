import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  MVP_HEROES, buildReport, cellKey, createBattle, mountLegacyMark, runToEnd,
} from '../../.test-dist/sim/index.js';
import { hudClockSummary } from '../../.test-dist/view/hud.js';
import { collectBoardLinks, collectTotemRangeCells } from '../../.test-dist/view/board.js';
import { formatKeyEventText } from '../../.test-dist/view/report-panel.js';

function dummy(id, col, row, hp = 400, atk = 10, line = 0, range = 1, rate = 0) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

test('hudClockSummary accounts for clockBonus and shows fast-forward badge', () => {
  const battle = createBattle(5001, {
    teams: [[dummy('a0', 4, 7)], [dummy('e0', 4, 4)]],
  });
  battle.tick = 10;
  battle.clockBonus = 0;
  const base = hudClockSummary(battle);
  assert.equal(base.clockTick, 10);
  assert.equal(base.remainSec, 8);
  assert.doesNotMatch(base.text, /⏩/);

  battle.clockBonus = 25;
  const boosted = hudClockSummary(battle);
  assert.equal(boosted.clockTick, 35);
  assert.equal(boosted.remainSec, 3);
  assert.match(boosted.text, /⏩ \+25拍/);
});

test('collectTotemRangeCells and collectBoardLinks extract totem radius and fatal_link/soul_link/cover tethers', () => {
  const battle = createBattle(5002, {
    teams: [
      [dummy('a0', 3, 7), dummy('a1', 5, 7)],
      [dummy('e0', 3, 4), dummy('e1', 5, 4), dummy('e2', 4, 3)],
    ],
  });
  const [a0, a1, e0, e1, e2] = battle.units;
  const centerKey = cellKey(4, 5);
  battle.zones.push({
    cells: new Set([centerKey]),
    remain: 8,
    team: 0,
    kind: 'totem',
    tick: 1,
    used: false,
    pulseRadius: 2,
  });
  const rangeCells = collectTotemRangeCells(battle);
  assert.ok(rangeCells.length > 6, 'radius 2 totem range should cover ring 1 and ring 2');
  assert.equal(rangeCells.some((c) => c.key === centerKey), false, 'center cell itself excluded from pulse range');

  mountLegacyMark(battle, a0, 'soul_link', 8, a0.id);
  mountLegacyMark(battle, a1, 'soul_link', 8, a0.id);
  mountLegacyMark(battle, a1, 'cover', 8, a0.id);
  mountLegacyMark(battle, e0, 'fatal_link', 8, a0.id);
  mountLegacyMark(battle, e1, 'fatal_link', 8, a0.id);
  mountLegacyMark(battle, e2, 'fatal_link', 8, a0.id);

  const links = collectBoardLinks(battle);
  assert.equal(links.filter((l) => l.kind === 'soul_link').length, 1);
  assert.equal(links.filter((l) => l.kind === 'cover').length, 1);
  assert.equal(links.filter((l) => l.kind === 'fatal_link').length, 3);
  const coverLink = links.find((l) => l.kind === 'cover');
  assert.deepEqual(coverLink.from, { col: a0.col, row: a0.row });
  assert.deepEqual(coverLink.to, { col: a1.col, row: a1.row });
});

test('buildReport retains new mechanic events and formatKeyEventText renders clean Chinese with zero forbidden terms', () => {
  const battle = createBattle(5003, {
    teams: [[dummy('a0', 4, 7)], [dummy('e0', 4, 4)]],
  });
  const [a0, e0] = battle.units;
  const samples = [
    { tick: 1, type: 'TotemPulse', unitId: a0.id, team: 0, from: { col: 4, row: 5 }, value: 10, data: { radius: 2, pulled: 2, hit: 3 } },
    { tick: 2, type: 'ClockAdvanced', unitId: a0.id, team: 0, value: 50, data: { clockTick: 52, phase: 'day', subPhase: 'morning', hell: false } },
    { tick: 3, type: 'PhaseChanged', value: 1, data: { phase: 'night', subPhase: 'dusk', hell: false } },
    { tick: 4, type: 'HellEntered', value: 1, data: { hell: true, phase: 'night', subPhase: 'midnight' } },
    { tick: 5, type: 'FatalLinkTriggered', unitId: e0.id, team: 0, value: 14, data: { count: 2, targets: ['x1', 'x2'] } },
    { tick: 6, type: 'CharmAttack', unitId: e0.id, targetId: e0.id, team: 1, value: 8, data: { selfBacklash: true } },
    { tick: 7, type: 'CharmAttack', unitId: e0.id, targetId: a0.id, team: 1, value: 12, data: { friendlyFire: true } },
    { tick: 8, type: 'DamageRedirected', unitId: a0.id, targetId: a0.id, team: 0, value: 15 },
    { tick: 9, type: 'DamageShared', unitId: a0.id, team: 0, value: 30, data: { count: 2 } },
    { tick: 10, type: 'ShieldBroken', unitId: a0.id, targetId: e0.id, team: 0 },
    { tick: 11, type: 'DebtSettled', unitId: a0.id, targetId: e0.id, team: 0, value: 45 },
    { tick: 12, type: 'DeathLegacy', unitId: a0.id, team: 0, value: 3 },
    { tick: 13, type: 'DeathBillDetonated', unitId: e0.id, team: 0 },
    { tick: 14, type: 'BuffStolen', unitId: a0.id, targetId: e0.id, team: 0, value: 1 },
    { tick: 15, type: 'DebuffTransferred', unitId: a0.id, targetId: e0.id, team: 0, value: 2, data: { fallback: false } },
    { tick: 16, type: 'DebuffTransferred', unitId: a0.id, targetId: e0.id, team: 0, value: 0, data: { fallback: true } },
    { tick: 17, type: 'AtkStolen', unitId: a0.id, targetId: e0.id, team: 0, value: 6 },
    { tick: 18, type: 'StatusMounted', unitId: e0.id, team: 1, data: { statusId: 'legacy_mark_exile', category: 'exile', stacks: 1 } },
  ];
  for (const ev of samples) battle.log.push(ev);

  const report = buildReport(battle);
  assert.equal(report.keyEvents.length, samples.length, 'all new mechanic sample events should be retained');

  const unitLabel = (id) => (id === a0.id ? '我方「a0」' : id === e0.id ? '敌方「e0」' : '目标单位');
  for (const ev of report.keyEvents) {
    const line = formatKeyEventText(ev, unitLabel);
    assert.ok(line.length > 0);
    assert.doesNotMatch(line, /undefined|NaN|\[object|影辉|间隔|1 环|六邻域/);
    assert.doesNotMatch(line, /TotemPulse|ClockAdvanced|FatalLinkTriggered|CharmAttack|DamageRedirected|StatusMounted/);
  }
});

test('real battles with new mechanics emit clean report key events', () => {
  const teams = [
    [
      { hero: MVP_HEROES.h03B, col: 3, row: 7, line: 0 },
      { hero: MVP_HEROES.h07B, col: 5, row: 7, line: 0 },
      { hero: MVP_HEROES.h12B, col: 3, row: 9, line: 1 },
      { hero: MVP_HEROES.h04B, col: 5, row: 9, line: 1 },
    ],
    [
      { hero: MVP_HEROES.h13B, col: 4, row: 4, line: 0 },
      { hero: MVP_HEROES.h09B, col: 4, row: 2, line: 1 },
      { hero: MVP_HEROES.h14A, col: 6, row: 2, line: 1 },
    ],
  ];
  const battle = runToEnd(createBattle(5004, { teams, resonances: true }));
  const report = buildReport(battle);
  assert.ok(report.keyEvents.length > 0);
  const unitLabel = (id) => {
    const u = id ? battle.units.find((x) => x.id === id) : undefined;
    return u ? `${u.team === 0 ? '我方' : '敌方'}「${u.def.name ?? u.def.id}」` : '目标单位';
  };
  for (const ev of report.keyEvents) {
    const text = formatKeyEventText(ev, unitLabel);
    assert.doesNotMatch(text, /undefined|NaN|影辉|间隔|1 环|六邻域/);
  }
});

test('battle-view.ts and unit-view.ts wire visual hooks for new mechanics', () => {
  const battleViewSrc = fs.readFileSync(new URL('../../src/view/battle-view.ts', import.meta.url), 'utf8');
  const unitViewSrc = fs.readFileSync(new URL('../../src/view/unit-view.ts', import.meta.url), 'utf8');
  for (const marker of ['TotemPulse', 'ClockAdvanced', 'FatalLinkTriggered', 'CharmAttack', 'ConduitArc', 'DamageRedirected', 'st_seal_order', 'ImmuneBlocked', 'BuffStolen', 'DebuffTransferred', 'AtkStolen', 'spawnPulseRing', 'spawnBeam']) {
    assert.ok(battleViewSrc.includes(marker), `battle-view.ts should handle ${marker}`);
  }
  for (const marker of ['exiled', 'charmed', 'fatalLinked', 'undying', '放逐离场']) {
    assert.ok(unitViewSrc.includes(marker), `unit-view.ts should render ${marker}`);
  }
});
