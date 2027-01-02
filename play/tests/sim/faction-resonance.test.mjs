import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FACTION_RESONANCES, MVP_HEROES, SEEDS,
  buildReport, createBattle, evaluateFactionResonances,
  getStacks, mountLegacyMark, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { dealDamage, resolveAction } from '../../.test-dist/sim/effects.js';
import { HERO_FACTIONS } from '../../.test-dist/view/hero-taxonomy.js';
import { chooseEnemy, chooseOpeningHero, createRun, prepareBattle } from '../../.test-dist/run/index.js';

function dummy(id, col, row, hp = 800, atk = 20, line = 0, range = 1, rate = 0, faction = undefined, talentOverride = undefined) {
  return {
    hero: {
      id, name: id, faction, hp, atk, rate, range, line,
      talent: talentOverride ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

function makeSkillChoice(skill, slot = -2) {
  return {
    band: skill.band ?? 2,
    slot,
    order: 0,
    kind: 'skill',
    skill,
    label: skill.name ?? skill.id,
    reason: 'test',
  };
}

function makeBasicChoice() {
  return {
    band: 4,
    slot: -1,
    order: 0,
    kind: 'basic',
    skill: null,
    label: '普攻',
    reason: 'test',
  };
}

test('FACTION_RESONANCES covers all 9 canonical factions with valid 2/3 tiers and zero forbidden terms', () => {
  assert.equal(FACTION_RESONANCES.length, 9);
  assert.deepEqual(FACTION_RESONANCES.map((r) => r.faction), HERO_FACTIONS.map((f) => f.id));
  for (const def of FACTION_RESONANCES) {
    assert.equal(def.tiers.length, 2);
    assert.equal(def.tiers[0].threshold, 2);
    assert.equal(def.tiers[1].threshold, 3);
    for (const tier of def.tiers) {
      assert.ok(tier.summary && tier.summary.length > 0);
      assert.doesNotMatch(tier.summary, /影辉|间隔|1 环|六邻域/);
    }
  }
  const ev = evaluateFactionResonances(['派系·壹', '派系·壹', '派系·陆']);
  assert.equal(ev.length, 2);
  assert.equal(ev[0].faction, '派系·壹');
  assert.equal(ev[0].activeTier?.threshold, 2);
  assert.equal(ev[0].nextThreshold, 3);
  assert.equal(ev[1].faction, '派系·陆');
  assert.equal(ev[1].activeTier, null);
  assert.equal(ev[1].nextThreshold, 2);
});

test('createBattle keeps resonances off by default, preserves ResonanceActivated in report, and prepareBattle enables them', () => {
  const teams = [
    [
      dummy('a0', 3, 6, 300, 10, 0, 1, 10, '派系·玖'),
      dummy('a1', 5, 6, 300, 10, 0, 1, 10, '派系·玖'),
      dummy('a2', 4, 8, 300, 10, 1, 3, 10, '派系·贰'),
    ],
    [
      dummy('e0', 3, 5, 300, 10, 0, 1, 10, '派系·叁'),
      dummy('e1', 5, 5, 300, 10, 0, 1, 10, '派系·叁'),
      dummy('e2', 4, 3, 300, 10, 1, 3, 10, '派系·叁'),
    ],
  ];

  const off = createBattle(4100, { teams });
  assert.equal(off.units[0].maxHp, 300);
  assert.equal(Object.keys(off.activeResonances[0]).length, 0);
  assert.equal(off.log.some((e) => e.type === 'ResonanceActivated'), false);

  const on = createBattle(4100, { teams, resonances: true });
  const [a0, a1, a2, e0, e1, e2] = on.units;
  assert.equal(a0.maxHp, 325);
  assert.equal(a1.maxHp, 325);
  assert.equal(a2.maxHp, 300);
  for (const eu of [e0, e1, e2]) {
    assert.equal(getStacks(eu, 'immune'), 1);
  }
  const evs = on.log.filter((e) => e.type === 'ResonanceActivated');
  assert.equal(evs.length, 2);

  for (let i = 0; i < 40; i++) {
    on.log.push({ tick: i + 1, type: 'UnitDisplaced', team: 0, unitId: a0.id, targetId: e0.id });
  }
  const report = buildReport(on);
  assert.equal(report.keyEvents.filter((e) => e.type === 'ResonanceActivated').length, 2);

  const created = createRun(4200);
  const picked = chooseOpeningHero(created, created.opening[0]).state;
  const ready = chooseEnemy(picked, picked.enemyChoices[0].id).state;
  const prepared = prepareBattle(ready);
  assert.equal(prepared.setup.resonances, true);
});

test('派系·壹: low-HP / night dmg bonus and advance_clock phase shift shield/energy/gauge', () => {
  const clockSkill = {
    id: 't_clock', name: '拨钟', cd: 0, cost: 0, band: 1,
    when: { type: 'always' },
    effects: [{ type: 'advance_clock', amount: 160, target: { side: 'self', limit: 1 } }],
  };
  const teams = [
    [
      dummy('a0', 3, 6, 400, 100, 0, 1, 0, '派系·壹', clockSkill),
      dummy('a1', 5, 6, 400, 100, 0, 1, 0, '派系·壹'),
      dummy('a2', 4, 8, 400, 100, 1, 3, 0, '派系·壹'),
    ],
    [dummy('e0', 3, 5, 1000, 10, 0, 1, 0)],
  ];
  const off = createBattle(1, { teams, immediateEffects: true });
  assert.equal(dealDamage(off, off.units[0], off.units[3], 100), 100);

  const on = createBattle(1, { teams, resonances: true, immediateEffects: true });
  const [a0, a1, a2, e0] = on.units;
  assert.equal(dealDamage(on, a0, e0, 100), 100, 'full HP day hit gets no bonus');
  e0.hp = 400;
  e0.hpSnapshot = 400;
  assert.equal(dealDamage(on, a0, e0, 100), 122, 'low HP target takes +22% at 3-piece');
  e0.hp = 1000;
  e0.hpSnapshot = 1000;
  a0.energy = 2;
  a0.gauge = 0;
  resolveAction(on, a0, makeSkillChoice(clockSkill), a0, true, 0);
  assert.equal(on.phase, 'night');
  assert.equal(a1.shields.reduce((s, sh) => s + sh.amount, 0), 30, 'entering night grants 30 shield at 3-piece');
  assert.equal(a1.energy, 4, '3 base + 1 phase shift energy');
  assert.equal(a1.gauge, 18, '3-piece grants +18 gauge on night entry');
  assert.equal(dealDamage(on, a2, e0, 100), 122, 'night phase boosts non-passive dmg +22%');
});

test('派系·贰: close-range dmg bonus and hero kill snowball', () => {
  const teams = [
    [
      dummy('a0', 3, 6, 400, 100, 0, 3, 0, '派系·贰'),
      dummy('a1', 5, 6, 400, 100, 0, 3, 0, '派系·贰'),
      dummy('a2', 4, 8, 400, 100, 1, 3, 0, '派系·贰'),
    ],
    [
      dummy('e0', 3, 5, 50, 10, 0, 1, 0),
      dummy('e1', 5, 1, 1000, 10, 1, 1, 0),
    ],
  ];
  const on = createBattle(2, { teams, resonances: true });
  const [a0, , , e0, e1] = on.units;
  assert.equal(dealDamage(on, a0, e1, 100), 100, 'far enemy (> 2 hex) gets no bonus');
  assert.equal(dealDamage(on, a0, e0, 100), 118, 'close enemy (<= 2 hex) takes +18% at 3-piece');
  a0.gauge = 10;
  a0.energy = 3;
  step(on); // settle deferred death of e0
  assert.equal(e0.alive, false);
  assert.equal(a0.gauge, 38, '10 + 28 kill gauge at 3-piece (rate=0)');
  assert.equal(a0.energy, 4, '3 + 1 kill energy');
  assert.equal(getStacks(a0, 'empower'), 1, '3-piece grants empower on kill');
});

test('派系·叁: debuffed target bonus and skill-cast gauge drain', () => {
  const hitSkill = {
    id: 't_hit', name: '法击', cd: 4, cost: 0, band: 2,
    when: { type: 'always' },
    effects: [{ type: 'damage', dmg: 50 }],
  };
  const teams = [
    [
      dummy('a0', 3, 6, 400, 50, 0, 2, 0, '派系·叁', hitSkill),
      dummy('a1', 5, 6, 400, 50, 0, 2, 0, '派系·叁'),
    ],
    [dummy('e0', 3, 5, 1000, 10, 0, 1, 0)],
  ];
  const on = createBattle(3, { teams, resonances: true, immediateEffects: true });
  const [a0, , e0] = on.units;
  assert.equal(dealDamage(on, a0, e0, 100), 100, 'clean target takes base dmg');
  mountLegacyMark(on, e0, 'weak', 6, a0.id);
  mountLegacyMark(on, e0, 'weaken', 6, a0.id);
  assert.equal(dealDamage(on, a0, e0, 100), 110, 'debuffed target takes +10% at 2-piece');
  e0.gauge = 40;
  resolveAction(on, a0, makeSkillChoice(hitSkill), e0, true, 0);
  assert.equal(e0.gauge, 32, 'skill cast drains 8 gauge from main target at 2-piece');
});

test('派系·肆: permanent rate bonus and every-2-casts tempo/CD reduction', () => {
  const freeSkill = {
    id: 't_free', name: '借拍', cd: 0, cost: 0, band: 2,
    when: { type: 'always' },
    effects: [{ type: 'damage', dmg: 10 }],
  };
  const teams = [
    [
      dummy('a0', 3, 6, 400, 10, 0, 2, 10, '派系·肆', freeSkill),
      dummy('a1', 5, 6, 400, 10, 0, 2, 10, '派系·肆'),
      dummy('a2', 4, 8, 400, 10, 1, 2, 10, '派系·肆'),
    ],
    [dummy('e0', 3, 5, 1000, 10, 0, 1, 0)],
  ];
  const on = createBattle(4, { teams, resonances: true, immediateEffects: true });
  const [a0, a1, , e0] = on.units;
  step(on);
  assert.equal(a1.gauge, 14, 'rate 10 + 4 resonance = 14');
  a0.gauge = 0;
  a0.energy = 2;
  a0.cd[0] = 5;
  resolveAction(on, a0, makeSkillChoice(freeSkill, -2), e0, true, 0);
  assert.equal(a0.gauge, 0, '1st cast does not trigger everyNCasts');
  resolveAction(on, a0, makeSkillChoice(freeSkill, -2), e0, true, 0);
  assert.equal(a0.gauge, 22, '2nd cast grants +22 gauge at 3-piece');
  assert.equal(a0.energy, 3, '2nd cast grants +1 energy');
  assert.equal(a0.cd[0], 4, '3-piece reduces other skill CD by 1');
});

test('派系·伍: skill-cast self shield and ally-zone dmg bonus', () => {
  const zoneSkill = {
    id: 't_zone', name: '立域', cd: 0, cost: 0, band: 2,
    when: { type: 'always' },
    effects: [{ type: 'hex_zone', zoneKind: 'hunt', ticks: 8, radius: 0, target: { side: 'self', limit: 1 } }],
  };
  const teams = [
    [
      dummy('a0', 3, 6, 400, 10, 0, 2, 0, '派系·伍', zoneSkill),
      dummy('a1', 5, 6, 400, 10, 0, 2, 0, '派系·伍'),
    ],
    [dummy('e0', 3, 5, 1000, 10, 0, 1, 0)],
  ];
  const on = createBattle(5, { teams, resonances: true, immediateEffects: true });
  const [a0, , e0] = on.units;
  assert.equal(dealDamage(on, a0, e0, 100), 100, 'no ally zone -> base dmg');
  resolveAction(on, a0, makeSkillChoice(zoneSkill), a0, true, 0);
  assert.equal(a0.shields.reduce((s, sh) => s + sh.amount, 0), 10, 'skill cast grants 10 shield at 2-piece');
  assert.equal(dealDamage(on, a0, e0, 100), 112, 'active ally zone boosts dmg +12% at 2-piece');
});

test('派系·陆: every 3rd resolved action triggers fate boon', () => {
  const teams = [
    [
      dummy('a0', 3, 6, 400, 10, 0, 2, 0, '派系·陆'),
      dummy('a1', 5, 6, 400, 10, 0, 2, 0, '派系·陆'),
      dummy('a2', 4, 8, 400, 10, 1, 2, 0, '派系·陆'),
    ],
    [dummy('e0', 3, 5, 1000, 10, 0, 1, 0)],
  ];
  const on = createBattle(6, { teams, resonances: true, immediateEffects: true });
  const [a0, , , e0] = on.units;
  a0.hp = 300;
  a0.hpSnapshot = 300;
  a0.gauge = 0;
  a0.energy = 2;
  resolveAction(on, a0, makeBasicChoice(), e0, true, 0);
  resolveAction(on, a0, makeBasicChoice(), e0, true, 0);
  assert.equal(a0.hp, 300);
  resolveAction(on, a0, makeBasicChoice(), e0, true, 0);
  assert.equal(a0.hp, 326, '3rd action heals 26 at 3-piece');
  assert.equal(a0.shields.reduce((s, sh) => s + sh.amount, 0), 16, '3rd action grants 16 shield at 3-piece');
  assert.equal(a0.gauge, 24, '3rd action pushes gauge +24');
  assert.equal(a0.energy, 3, '3rd action restores energy +1');
});

test('派系·柒: sustain bonus (+15%) and periodic missing-HP regen', () => {
  const healSkill = {
    id: 't_heal', name: '疗愈', cd: 0, cost: 0, band: 2,
    when: { type: 'always' },
    effects: [
      { type: 'heal', amount: 100, target: { side: 'self', limit: 1 } },
      { type: 'shield', amount: 100, ticks: 6, target: { side: 'self', limit: 1 } },
    ],
  };
  const teams = [
    [
      dummy('a0', 3, 6, 400, 10, 0, 1, 0, '派系·柒', healSkill),
      dummy('a1', 5, 6, 400, 10, 0, 1, 0, '派系·柒'),
    ],
    [dummy('e0', 3, 5, 1000, 0, 0, 1, 0)],
  ];
  const on = createBattle(7, { teams, resonances: true, immediateEffects: true });
  const [a0, a1] = on.units;
  a0.hp = 100;
  resolveAction(on, a0, makeSkillChoice(healSkill), a0, true, 0);
  assert.equal(a0.hp, 215, '100 heal scaled by +15% = 115');
  assert.equal(a0.shields.reduce((s, sh) => s + sh.amount, 0), 115, '100 shield scaled by +15% = 115');
  a1.hp = 200; // missing 200 -> 8% = 16
  for (let i = 0; i < 10; i++) step(on);
  assert.equal(a1.hp, 216, 'tick 10 periodic regen heals 8% of 200 = 16');
});

test('派系·捌: periodic energy pulse and high-energy dmg bonus', () => {
  const teams = [
    [
      dummy('a0', 3, 6, 400, 10, 0, 1, 0, '派系·捌'),
      dummy('a1', 5, 6, 400, 10, 0, 1, 0, '派系·捌'),
    ],
    [dummy('e0', 3, 5, 1000, 0, 0, 1, 0)],
  ];
  const on = createBattle(8, { teams, resonances: true });
  const [a0, , e0] = on.units;
  a0.energySnapshot = 5;
  assert.equal(dealDamage(on, a0, e0, 100), 100, 'energy 5 < 6 -> base dmg');
  a0.energySnapshot = 6;
  assert.equal(dealDamage(on, a0, e0, 100), 112, 'energy 6 >= 6 -> +12% dmg at 2-piece');
  a0.energy = 0;
  for (let i = 0; i < 8; i++) step(on);
  // ticks 2,4,6,8 base regen (+4) + tick 8 resonance (+1) = 5
  assert.equal(a0.energy, 5, 'base 4 regen + 1 periodic resonance energy');
});

test('派系·玖: maxHp bonus, non-recursive per-tick reflect, and low-HP dmg reduction', () => {
  const teams = [
    [
      dummy('a0', 3, 6, 400, 10, 0, 1, 0, '派系·玖'),
      dummy('a1', 5, 6, 400, 10, 0, 1, 0, '派系·玖'),
    ],
    [
      dummy('e0', 3, 5, 1000, 10, 0, 1, 0, '派系·玖'),
      dummy('e1', 5, 5, 1000, 10, 0, 1, 0, '派系·玖'),
    ],
  ];
  const on = createBattle(9, { teams, resonances: true, immediateEffects: true });
  const [a0, , e0, e1] = on.units;
  assert.equal(a0.maxHp, 425);
  assert.equal(e0.maxHp, 1025);
  const e0Before = e0.hp;
  const e1Before = e1.hp;
  assert.equal(dealDamage(on, e0, a0, 100), 100, 'high HP takes base dmg');
  assert.equal(e0Before - e0.hp, 6, 'first direct hit reflects 6 (non-recursive)');
  dealDamage(on, e1, a0, 50);
  assert.equal(e1Before - e1.hp, 0, 'second direct hit same tick does not reflect again');
  a0.hpSnapshot = 150; // < 50% of 425
  assert.equal(dealDamage(on, e0, a0, 100), 88, 'low HP reduces incoming non-passive dmg by 12%');
});

test('all 9 faction resonance mirrors hold 0:0:30 across all 30 seeds', () => {
  const runMirror = (heroes) => {
    const tally = [0, 0, 0];
    const team0 = heroes.map((h, i) => ({
      hero: h,
      col: [3, 5, 4][i],
      row: (h.line ?? 0) === 1 ? 9 : 7,
      line: h.line ?? 0,
    }));
    const team1 = heroes.map((h, i) => ({
      hero: h,
      col: [5, 3, 4][i],
      row: (h.line ?? 0) === 1 ? 2 : 4,
      line: h.line ?? 0,
    }));
    for (const seed of SEEDS) {
      const res = runBattle(seed, { teams: [team0, team1], resonances: true });
      tally[res.winner]++;
    }
    return tally;
  };
  const mirrors = [
    ['派系·壹 2v2', [MVP_HEROES.h01A, MVP_HEROES.h03B]],
    ['派系·贰 2v2', [MVP_HEROES.h04A, MVP_HEROES.h05A]],
    ['派系·叁 2v2', [MVP_HEROES.h06A, MVP_HEROES.h07A]],
    ['派系·肆 2v2', [MVP_HEROES.h08A, MVP_HEROES.h09A]],
    ['派系·伍 2v2', [MVP_HEROES.h11A, MVP_HEROES.h12A]],
    ['派系·陆 2v2', [MVP_HEROES.h13A, MVP_HEROES.h13B]],
    ['派系·柒 2v2', [MVP_HEROES.h14A, MVP_HEROES.h15A]],
    ['派系·捌 3v3', [MVP_HEROES.h16A, MVP_HEROES.h17A, MVP_HEROES.h18A]],
    ['派系·玖 2v2', [MVP_HEROES.h21A, MVP_HEROES.h22A]],
  ];
  for (const [label, heroes] of mirrors) {
    const tally = runMirror(heroes);
    assert.deepEqual(tally, [0, 0, 30], `${label} mirror expected 0:0:30, got ${tally.join(':')}`);
  }
});
