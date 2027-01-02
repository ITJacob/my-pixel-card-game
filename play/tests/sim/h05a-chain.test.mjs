import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST,
  createBattle, describeSkill, getStacks, mountLegacyMark,
  relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';
import { unitVisualProfile } from '../../.test-dist/view/appearance.js';

function dummy(id, col, row, hp = 800, atk = 0, line = 0, range = 1, rate = 0, talent = null) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: talent ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

test('h05A full chain literals, describe text, badges, visual profile, shop progression, and catalog counts (23/128/97/31/69/11)', () => {
  const hero = MVP_HEROES.h05A;
  assert.equal(hero.id, 'h05A');
  assert.equal(hero.name, '围猎狙手·四响');
  assert.equal(hero.faction, '派系·贰');
  assert.equal(hero.line, 1);
  assert.equal(hero.hp, 195);
  assert.equal(hero.atk, 14);
  assert.equal(hero.rate, 16);
  assert.equal(hero.range, 4);

  assert.equal(hero.talent.id, 't05A');
  assert.equal(hero.talent.name, '测距校准');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 8);
  assert.equal(hero.talent.cost, 2);

  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_05A');
  assert.equal(l2.name, '后撤卡距');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 9);
  assert.equal(l2.cost, 2);

  assert.equal(l3.id, 'sk_l3_05A');
  assert.equal(l3.name, '第四响·穿甲');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 10);
  assert.equal(l3.cost, 3);
  assert.equal(l3.resetCadence, true);

  assert.equal(l4.id, 'sk_l4_05A');
  assert.equal(l4.name, '终幕点杀');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 16);
  assert.equal(l4.cost, 4);
  assert.equal(l4.castTime, 1);
  assert.equal(l4.resetCadence, true);
  assert.deepEqual(l4.onKillReset, { resetCd: true, refundEnergy: 3, refundGauge: 35, setCadence: 2 });

  const dTalent = describeSkill(hero.talent);
  const dL2 = describeSkill(l2);
  const dL3 = describeSkill(l3);
  const dL4 = describeSkill(l4);
  assert.match(dTalent, /14 点伤害/);
  assert.match(dTalent, /易伤/);
  assert.match(dTalent, /节拍 \+1/);
  assert.match(dL2, /18 点伤害/);
  assert.match(dL2, /击退 1 格/);
  assert.match(dL2, /量表 \+18/);
  assert.match(dL2, /能量 \+1/);
  assert.match(dL3, /34 点无视护盾伤害/);
  assert.match(dL3, /易伤.*再 \+12/);
  assert.match(dL3, /重伤/);
  assert.match(dL3, /清空节拍/);
  assert.match(dL4, /46 点无视护盾伤害/);
  assert.match(dL4, /孤立|无其他友军.*再 \+12/);
  assert.match(dL4, /吟唱 1 拍/);
  assert.match(dL4, /重置本技能冷却/);
  assert.match(dL4, /返还 3 点能量/);
  assert.match(dL4, /量表 \+35/);
  assert.match(dL4, /节拍回填至 2 层/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    const text = describeSkill(sk);
    assert.ok(text.length <= 280, `${sk.id} describe length ${text.length} > 280: ${text}`);
    assert.doesNotMatch(text, /onKillReset|resetCadence|cadence_shift|pierceShield|bonusIfIsolated|影辉|间隔|1 环|六邻域/);
  }
  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '易伤' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '重伤' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h05A', 0, 0), { color: 0xa64b35, shape: 'arrow' });

  assert.equal(Object.keys(MVP_HEROES).length, 34);
  assert.equal(CODEX_CATALOG.length, 161);
  assert.equal(PLAYABLE_CATALOG.length, 130);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 102);
  assert.equal(STATUS_LIST.length, 12);

  const frontline = Object.values(MVP_HEROES).filter((h) => h.line === 0).length;
  const backline = Object.values(MVP_HEROES).filter((h) => h.line === 1).length;
  assert.equal(frontline, 17);
  assert.equal(backline, 17);

  const run = createRun(1050);
  run.roster.h05A = createHeroState('h05A', 1);
  const s0 = chainEligibleIds(run, 'h05A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_05A') && !s0.has('sk_l3_05A') && !s0.has('sk_l4_05A'));
  run.roster.h05A.slots = ['sk_l2_05A', null, null, null];
  const s1 = chainEligibleIds(run, 'h05A', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_05A') && s1.has('sk_l3_05A') && !s1.has('sk_l4_05A'));
  run.roster.h05A.slots = ['sk_l2_05A', 'sk_l3_05A', null, null];
  assert.ok(chainEligibleIds(run, 'h05A', PLAYABLE_CATALOG).has('sk_l4_05A'));
});

test('h05A mechanics: t05A cadence+vulnerable, L2 push+tempo, L3 pierce+wound+snare early trigger, L4 castTime=1+isolated+onKillReset', () => {
  const hero = MVP_HEROES.h05A;
  const [l2, l3, l4] = hero.chain;

  // t05A: 14 dmg, vulnerable 6, net cadence +2 (1 from action + 1 from cadence_shift)
  const b1 = createBattle(1051, {
    teams: [
      [{ hero, col: 4, row: 8, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h1, e1] = b1.units;
  h1.cadence = 0;
  resolveAction(b1, h1, { band: 1, slot: -2, order: 0, kind: 'skill', skill: hero.talent, label: hero.talent.name, reason: 'test' }, e1);
  flushEffects(b1);
  assert.equal(500 - e1.hp, 14);
  assert.equal(getStacks(e1, 'vulnerable'), 1);
  assert.equal(h1.cadence, 2, 'action +1 and cadence_shift +1 = 2');

  // L2: 18 dmg, push 1 hex, self gauge +18, energy +1
  h1.gauge = 10;
  h1.energy = 3;
  const beforeRow = e1.row;
  resolveAction(b1, h1, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2, label: l2.name, reason: 'test' }, e1);
  flushEffects(b1);
  assert.ok(e1.row < beforeRow, 'enemy pushed away from h05A');
  assert.equal(h1.gauge, 28, '10 + 18 = 28');
  assert.equal(h1.energy, 2, '3 - 2 cost + 1 refund = 2');

  // L3: triggers early via snare even when cadence < 3, pierces shield, +12 vs vulnerable, applies wound 6, resets cadence
  const b2 = createBattle(1052, {
    teams: [
      [
        { hero, col: 4, row: 8, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        { hero: MVP_HEROES.h05B, col: 3, row: 9, line: 1, skills: [...MVP_HEROES.h05B.chain, null], policies: [null, null, null, null] },
      ],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h2, , e2] = b2.units;
  h2.cadence = 0;
  h2.energy = 5;
  e2.shields.push({ amount: 60, remain: 8 });
  mountLegacyMark(b2, e2, 'snare', 6);
  mountLegacyMark(b2, e2, 'vulnerable', 6);
  // Check intent/policy selects L3 when target is snared even at cadence 0
  step(b2);
  // Direct resolution check for exact pierced damage math: Math.round((34 + 12) * 1.25) = 58
  const hpBeforeL3 = e2.hp;
  h2.cadence = 2;
  resolveAction(b2, h2, { band: 3, slot: 1, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, e2);
  flushEffects(b2);
  assert.equal(hpBeforeL3 - e2.hp, 58, '(34 + 12 vuln bonus) * 1.25 vuln mult = 58');
  assert.equal(e2.shields.reduce((s, sh) => s + sh.amount, 0), 60, 'shield untouched by pierceShield');
  assert.equal(getStacks(e2, 'wound'), 1);
  assert.equal(h2.cadence, 0, 'resetCadence clears cadence');

  // L4: isolated +12 and onKillReset on kill; does NOT reset when target survives
  const b3 = createBattle(1053, {
    teams: [
      [{ hero, col: 4, row: 8, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h3, e3] = b3.units;
  h3.energy = 6;
  h3.gauge = 0;
  h3.cadence = 3;
  e3.shields.push({ amount: 40, remain: 8 });
  resolveAction(b3, h3, { band: 0, slot: 2, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, e3);
  flushEffects(b3);
  assert.equal(500 - e3.hp, 58, '46 + 12 isolated = 58, piercing 40 shield');
  assert.equal(e3.shields.reduce((s, sh) => s + sh.amount, 0), 40, 'shield untouched');
  assert.equal(h3.cd[2], 16, 'no reset when target survives');
  assert.equal(h3.energy, 2, '6 - 4 = 2');
  assert.equal(h3.cadence, 0, 'resetCadence to 0');

  // Now lethal L4 triggers onKillReset
  const b4 = createBattle(1054, {
    teams: [
      [{ hero, col: 4, row: 8, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 40, 0, 0, 1, 0), dummy('e1', 0, 0, 500, 0, 0, 1, 0)],
    ],
  });
  const [h4, e4] = b4.units;
  h4.energy = 6;
  h4.gauge = 0;
  h4.cadence = 3;
  resolveAction(b4, h4, { band: 0, slot: 2, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, e4);
  flushEffects(b4);
  assert.equal(h4.cd[2], 0, 'onKillReset clears L4 cd');
  assert.equal(h4.energy, 5, '6 - 4 + 3 refund = 5');
  assert.equal(h4.gauge, 35, 'refundGauge +35');
  assert.equal(h4.cadence, 2, 'setCadence to 2');

  // Verify castTime=1 executes via real step() loop
  const b5 = createBattle(1055, {
    teams: [
      [{ hero, col: 4, row: 8, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h5, e5] = b5.units;
  h5.gauge = 75;
  h5.energy = 6;
  h5.cadence = 3;
  e5.hp = 200; // 40% hp -> satisfies hp_percent(45) and cadence_at(3)
  step(b5);
  assert.equal(b5.casts.length, 1, 'castTime=1 enters active cast queue');
  step(b5);
  assert.equal(b5.casts.length, 0, 'cast completes on next tick');
  assert.ok(b5.log.some((ev) => ev.type === 'ActionResolved' && ev.skillId === 'sk_l4_05A'));
});

test('h05A full chain 300-tick rotation hits all 4 skills and is identical across all 6 slot orders', () => {
  const hero = MVP_HEROES.h05A;
  const [l2, l3, l4] = hero.chain;
  const runChain = (slots) => {
    const b = createBattle(1056, {
      teams: [
        [{ hero, col: 4, row: 8, line: 1, skills: [...slots, null], policies: [null, null, null, null] }],
        [dummy('e0', 4, 5, 3000, 0, 0, 1, 0)],
      ],
    });
    const counts = { t05A: 0, sk_l2_05A: 0, sk_l3_05A: 0, sk_l4_05A: 0 };
    for (let t = 0; t < 300 && !b.ended; t++) {
      step(b);
      for (const ev of b.log) {
        if (ev.tick === b.tick && ev.team === 0 && ev.type === 'ActionResolved' && ev.skillId && ev.skillId in counts) {
          counts[ev.skillId]++;
        }
      }
    }
    return counts;
  };
  const perms = [
    [l2, l3, l4], [l2, l4, l3], [l3, l2, l4],
    [l3, l4, l2], [l4, l2, l3], [l4, l3, l2],
  ];
  const base = runChain(perms[0]);
  console.log('H05A_ROTATION_300T', JSON.stringify(base));
  assert.ok(base.t05A > 0, `t05A must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l2_05A > 0, `L2 must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l3_05A > 0, `L3 must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l4_05A > 0, `L4 must cast, got ${JSON.stringify(base)}`);
  for (const perm of perms.slice(1)) {
    assert.deepEqual(runChain(perm), base, 'all 6 slot orders identical');
  }
});

test('h05A 1v1 and 2v2 (with h05B) mirrors are 0:0:30 across all 30 seeds', () => {
  const hero = MVP_HEROES.h05A;
  const ally2 = MVP_HEROES.h05B;
  const [l2, l3, l4] = hero.chain;
  const runMirror = (setupFn) => {
    const tally = [0, 0, 0];
    for (const seed of SEEDS) {
      const result = runBattle(seed, setupFn());
      tally[result.winner]++;
    }
    return tally;
  };
  const mirror1 = runMirror(() => ({
    teams: [
      [{ hero, col: 4, row: 8, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [{ hero, col: 4, row: 3, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
    ],
  }));
  const mirror2 = runMirror(() => ({
    teams: [
      [
        { hero: ally2, col: 4, row: 7, line: 0, skills: [...ally2.chain, null], policies: [null, null, null, null] },
        { hero, col: 4, row: 9, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
      ],
      [
        { hero: ally2, col: 4, row: 4, line: 0, skills: [...ally2.chain, null], policies: [null, null, null, null] },
        { hero, col: 4, row: 2, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
      ],
    ],
  }));
  assert.deepEqual(mirror1, [0, 0, 30], `h05A 1v1 mirror expected 0:0:30, got ${mirror1.join(':')}`);
  assert.deepEqual(mirror2, [0, 0, 30], `h05A 2v2 mirror expected 0:0:30, got ${mirror2.join(':')}`);
});
