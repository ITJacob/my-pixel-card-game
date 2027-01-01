import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILDS, COLUMN_BUILDS, ENEMY_ARCHETYPES, SEEDS, baselineSetup, createBattle,
  runBattle, runToEnd, canonicalSignature, summarize, mvpSetup, SQUADS, step,
  COUNTER_BREACH_HERO, NO_BREACH_CTRL_HERO, MVP_HEROES, F2, F7, MIX_A, MIX_B,
} from '../../.test-dist/sim/index.js';

function aggregate(factory) {
  const results = SEEDS.map((seed) => runBattle(seed, factory(seed)));
  const wins = [0, 0, 0];
  for (const result of results) wins[result.winner]++;
  return {
    results, wins,
    tick: results.reduce((sum, result) => sum + result.tick, 0) / results.length,
    timeouts: results.filter((result) => result.reason === 'timeout').length,
  };
}

test('GATE 1a: row formations differ by at least five wins', () => {
  const rows = Object.values(BUILDS).map((picks) => aggregate((seed) => baselineSetup(seed, picks)));
  const wins = rows.map((row) => row.wins[0]);
  assert.ok(Math.max(...wins) - Math.min(...wins) >= 5, wins.join(','));
});

test('GATE 1b: column formations differ by at least five wins', () => {
  const columns = Object.values(COLUMN_BUILDS).map((picks) => aggregate((seed) => baselineSetup(seed, picks)));
  const wins = columns.map((row) => row.wins[0]);
  assert.ok(Math.max(...wins) - Math.min(...wins) >= 5, wins.join(','));
});

test('GATE 2: baseline mirror and flipped initiative are draws', () => {
  for (const flip of [false, true]) {
    const result = aggregate((seed) => baselineSetup(seed, BUILDS['2前2后 0110'], { symmetric: true, flip }));
    assert.deepEqual(result.wins, [0, 0, 30]);
  }
});

test('GATE 3: baseline duration is 25..40 seconds with at most three timeouts', () => {
  const result = aggregate((seed) => baselineSetup(seed, BUILDS['2前2后 0110']));
  const seconds = result.tick * 0.2;
  assert.ok(seconds >= 25 && seconds <= 40, String(seconds));
  assert.ok(result.timeouts <= 3, String(result.timeouts));
});

test('GATE 4: deterministic event stream, unique occupancy and sticky targets', () => {
  const seed = 20261208;
  const setup = baselineSetup(seed, BUILDS['2前2后 0110']);
  const a = runToEnd(createBattle(seed, setup));
  const b = runToEnd(createBattle(seed, setup));
  assert.equal(canonicalSignature(a), canonicalSignature(b));
  assert.equal(a.switches, 0);
  assert.equal(a.sameTickReads, 0);
  const replay = createBattle(seed, baselineSetup(seed, BUILDS['2前2后 0110']));
  while (!replay.ended) {
    step(replay);
    const living = replay.units.filter((unit) => unit.alive);
    assert.equal(new Set(living.map((unit) => `${unit.col},${unit.row}`)).size, living.length);
  }
});

test('five MVP and mixed mirrors are all 0:0:30', () => {
  for (const [name, squad] of Object.entries(SQUADS)) {
    const results = Array.from({ length: 30 }, (_, index) => runBattle(1000 + (index + 1) * 37, mvpSetup(squad, squad)));
    const wins = [0, 0, 0];
    for (const result of results) wins[result.winner]++;
    assert.deepEqual(wins, [0, 0, 30], name);
  }
});

test('WARD four controls prove the breach mechanism and determinism', () => {
  const boss = F7.map((hero) => ({
    ...hero,
    atk: 0,
    talent: { ...hero.talent, effects: [] },
  }));
  const breachSquad = [COUNTER_BREACH_HERO, MVP_HEROES.h05B, MVP_HEROES.h04A, MVP_HEROES.h05B];
  const controlSquad = [NO_BREACH_CTRL_HERO, MVP_HEROES.h05B, MVP_HEROES.h04A, MVP_HEROES.h05B];
  const run = (squad, ward) => aggregateMvp(squad, boss, ward);
  assert.equal(run(controlSquad, false).wins[0], 30);
  const stopped = run(controlSquad, true);
  assert.equal(stopped.wins[0], 0);
  assert.ok(stopped.results.every((result) => result.ward?.brokenTick === null));
  const fixed = run(breachSquad, true);
  assert.equal(fixed.wins[0], 30);
  assert.ok(fixed.results.every((result) => result.ward?.brokenTick !== null));
  assert.equal(run(controlSquad, true).wins[0], 0);
  assert.notDeepEqual(
    fixed.results.map((result) => result.winner),
    stopped.results.map((result) => result.winner),
  );
  const a = runBattle(4242, mvpSetup(breachSquad, boss, true, true));
  const b = runBattle(4242, mvpSetup(breachSquad, boss, true, true));
  assert.equal(a.signature, b.signature);
});

function aggregateMvp(a, b, ward) {
  const results = Array.from({ length: 30 }, (_, index) => runBattle(1000 + (index + 1) * 37, mvpSetup(a, b, true, ward)));
  const wins = [0, 0, 0];
  for (const result of results) wins[result.winner]++;
  return { results, wins };
}

test('MIX coexists with real displacement, expiry, healing, reflect and detonation', () => {
  const mixed = aggregateMvp(MIX_A, MIX_B, false);
  assert.ok(mixed.results.some((result) => result.maxDistinctCategoriesOnUnit >= 2));
  assert.ok(mixed.results.some((result) => result.coexistTicks > 0));
  const pushSwapProbe = {
    id: 'test_mix_push_swap_skill', name: '测试推换', band: 2, cd: 2, cost: 0, castTime: 0, shape: 'single',
    target: { side: 'enemy', pick: 'stable', limit: 1 }, when: { type: 'always_in_range' },
    effects: [{ type: 'displace', dir: 'push', n: 1 }, { type: 'displace', dir: 'swap', n: 1 }],
  };
  const psHero = MVP_HEROES.h04A;
  const psPassiveTalent = { ...psHero.talent, id: 'test_mix_passive_talent', cost: 99, when: { type: 'chance' } };
  const psBattle = createBattle(4242, {
    teams: [
      [{ hero: { ...psHero, range: 12, talent: psPassiveTalent }, col: 4, row: 6, line: 0, talent: psPassiveTalent, skills: [pushSwapProbe] }],
      [{ hero: { ...psHero, hp: 50000, atk: 0, talent: psPassiveTalent }, col: 4, row: 5, line: 0, talent: psPassiveTalent, skills: [] }],
    ],
  });
  for (let i = 0; i < 40 && (psBattle.metrics[0].push === 0 || psBattle.metrics[0].swap === 0); i++) step(psBattle);
  assert.ok(psBattle.metrics[0].push > 0 && psBattle.metrics[0].swap > 0, 'push & swap 位移与 metrics 统计仍由引擎正常结算');
  const pullProbe = {
    id: 'test_mix_pull_skill', name: '测试拉拽', band: 2, cd: 2, cost: 0, castTime: 0, shape: 'single',
    target: { side: 'enemy', pick: 'stable', limit: 1 }, when: { type: 'always_in_range' },
    effects: [{ type: 'displace', dir: 'pull', n: 1 }],
  };
  const baseHero = MVP_HEROES.h04A;
  const passiveTalent = { ...baseHero.talent, id: 'test_mix_passive_talent', cost: 99, when: { type: 'chance' } };
  const pullBattle = createBattle(4242, {
    teams: [
      [{ hero: { ...baseHero, range: 12, talent: passiveTalent }, col: 4, row: 9, line: 0, talent: passiveTalent, skills: [pullProbe] }],
      [{ hero: { ...baseHero, hp: 50000, atk: 0, talent: passiveTalent }, col: 4, row: 4, line: 0, talent: passiveTalent, skills: [] }],
    ],
  });
  for (let i = 0; i < 40 && pullBattle.metrics[0].pull === 0; i++) {
    pullBattle.units[0].col = 4; pullBattle.units[0].row = 9;
    pullBattle.units[1].col = 4; pullBattle.units[1].row = 4;
    pullBattle.occ = new Set(pullBattle.units.map((unit) => unit.col + unit.row * 9));
    step(pullBattle);
  }
  assert.ok(pullBattle.metrics[0].pull > 0, 'pull 位移与 metrics 统计仍由引擎正常结算');
  const f7 = aggregateMvp(F7, F2, false).results[0].metrics[0];
  assert.ok(f7.healing > 0 && f7.expireTrig > 0);
  const f9 = aggregateMvp([MVP_HEROES.h21A, MVP_HEROES.h22B, MVP_HEROES.h21A, MVP_HEROES.h22B], F2, false).results[0].metrics[0];
  assert.ok(f9.damagedTrig > 0 && f9.reflectDmg > 0 && f9.detonate > 0);
});

test('SKIP_EQUIVALENT: mid-battle fast forward preserves log, summary and report inputs', () => {
  for (const stop of [0, 1, 17, 50]) {
    const setup = mvpSetup(MIX_A, MIX_B);
    const a = runToEnd(createBattle(4242, setup));
    const b = createBattle(4242, setup);
    while (b.tick < stop && !b.ended) {
      const { step } = sim;
      step(b);
    }
    runToEnd(b);
    assert.equal(canonicalSignature(b), canonicalSignature(a), `stop=${stop}`);
    assert.deepEqual(summarize(b), summarize(a), `stop=${stop}`);
    assert.deepEqual(sim.getSnapshot(b), sim.getSnapshot(a), `snapshot stop=${stop}`);
  }
});

import * as sim from '../../.test-dist/sim/index.js';
