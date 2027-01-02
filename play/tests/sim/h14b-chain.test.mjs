import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST,
  choose, createBattle, describeSkill, getStacks, mountLegacyMark,
  relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { dealDamage, flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';
import { unitVisualProfile } from '../../.test-dist/view/appearance.js';
import { AUTONOMOUS_STATUS_CODEX_LIST, RULE_STATUS_CODEX_LIST, STATUS_CODEX_LIST } from '../../.test-dist/view/codex-meta.js';

function dummy(id, col, row, hp = 800, atk = 14, line = 0, range = 4, rate = 16, talent = null) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: talent ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

test('h14B full chain literals, describe text, badges, visual profile, shop progression, and catalog/status counts (29/146/115/31/87/12/28/40)', () => {
  const hero = MVP_HEROES.h14B;
  assert.equal(hero.id, 'h14B');
  assert.equal(hero.name, '月圆药房·续命');
  assert.equal(hero.faction, '派系·柒');
  assert.equal(hero.line, 1);
  assert.equal(hero.hp, 185);
  assert.equal(hero.atk, 11);
  assert.equal(hero.rate, 16);
  assert.equal(hero.range, 3);

  assert.equal(hero.talent.id, 't14B');
  assert.equal(hero.talent.name, '放血熬药');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 8);
  assert.equal(hero.talent.cost, 2);

  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_14B');
  assert.equal(l2.name, '净血回春');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 9);
  assert.equal(l2.cost, 2);
  assert.equal(l3.id, 'sk_l3_14B');
  assert.equal(l3.name, '血月借命');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 10);
  assert.equal(l3.cost, 3);
  assert.equal(l4.id, 'sk_l4_14B');
  assert.equal(l4.name, '薄葬续命');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 18);
  assert.equal(l4.cost, 4);
  assert.equal(l4.castTime, 0);

  const dTalent = describeSkill(hero.talent);
  const dL2 = describeSkill(l2);
  const dL3 = describeSkill(l3);
  const dL4 = describeSkill(l4);
  assert.match(dTalent, /扣除 14 点生命/);
  assert.match(dTalent, /16 点护盾/);
  assert.match(dTalent, /量表 \+10/);
  assert.match(dTalent, /能量 \+1/);
  assert.match(dL2, /净化/);
  assert.match(dL2, /22 点生命/);
  assert.match(dL2, /坚壁/);
  assert.match(dL3, /已损失生命 25%/);
  assert.match(dL3, /18 点生命/);
  assert.match(dL3, /强击/);
  assert.match(dL4, /净化/);
  assert.match(dL4, /锁血不死/);
  assert.match(dL4, /量表 \+25/);
  assert.match(dL4, /能量 \+2/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    const text = describeSkill(sk);
    assert.ok(text.length <= 280, `${sk.id} describe length ${text.length} > 280: ${text}`);
    assert.doesNotMatch(text, /t14B|sk_l2_14B|sk_l3_14B|sk_l4_14B|影辉|间隔|1 环|六邻域/);
  }
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '坚壁' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '强击' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '锁血不死' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h14B', 0, 0), { color: 0x5aa391, shape: 'vial' });

  assert.equal(Object.keys(MVP_HEROES).length, 34);
  assert.equal(CODEX_CATALOG.length, 161);
  assert.equal(PLAYABLE_CATALOG.length, 130);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 102);
  assert.equal(STATUS_LIST.length, 12);
  assert.equal(AUTONOMOUS_STATUS_CODEX_LIST.length, 12);
  assert.equal(RULE_STATUS_CODEX_LIST.length, 30);
  assert.equal(STATUS_CODEX_LIST.length, 42);

  const frontline = Object.values(MVP_HEROES).filter((h) => h.line === 0).length;
  const backline = Object.values(MVP_HEROES).filter((h) => h.line === 1).length;
  assert.equal(frontline, 17);
  assert.equal(backline, 17);

  const run = createRun(1140);
  run.roster.h14B = createHeroState('h14B', 1);
  const s0 = chainEligibleIds(run, 'h14B', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_14B') && !s0.has('sk_l3_14B') && !s0.has('sk_l4_14B'));
  run.roster.h14B.slots = ['sk_l2_14B', null, null, null];
  const s1 = chainEligibleIds(run, 'h14B', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_14B') && s1.has('sk_l3_14B') && !s1.has('sk_l4_14B'));
  run.roster.h14B.slots = ['sk_l2_14B', 'sk_l3_14B', null, null];
  assert.ok(chainEligibleIds(run, 'h14B', PLAYABLE_CATALOG).has('sk_l4_14B'));
});

test('h14B t14B self_damage floored at 1 HP + shield, L2 cleanses wound before healing (+32 total + guard), and L3 scales off missing HP + empowers lowest ally', () => {
  const hero = MVP_HEROES.h14B;
  const [l2, l3] = hero.chain;
  const b = createBattle(1141, {
    teams: [
      [
        { hero, col: 3, row: 8, line: 1, skills: [l2, l3, null, null], policies: [null, null, null, null] },
        dummy('a0', 5, 7, 500, 10, 0, 1, 0),
      ],
      [dummy('e0', 4, 5, 600, 12, 0, 1, 0)],
    ],
  });
  const [h, a0, e0] = b.units;
  h.energy = 10;
  h.gauge = 10;
  a0.hp = 400;
  a0.hpSnapshot = 400;

  // t14B: self_damage 14 + 14 dmg + 16 shield on lowest ally (a0: 80% < h: 100%) + self gauge +10 & energy +1
  resolveAction(b, h, { band: 1, slot: -2, order: 0, kind: 'skill', skill: hero.talent, label: hero.talent.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(h.hp, 185 - 14, 'self_damage 14');
  assert.equal(600 - e0.hp, 14, 'enemy takes 14 dmg');
  assert.equal(a0.shields.reduce((s, sh) => s + sh.amount, 0), 16, 'lowest ally gains 16 shield');
  assert.equal(h.gauge, 20, 'self gauge +10');
  assert.equal(h.energy, 9, '10 - 2 cost + 1 refund = 9');

  // self_damage floors at 1 HP
  h.hp = 10;
  h.hpSnapshot = 10;
  resolveAction(b, h, { band: 1, slot: -2, order: 0, kind: 'skill', skill: hero.talent, label: hero.talent.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(h.hp, 1, 'self_damage never kills caster');

  // L2: cleanse removes wound BEFORE heal 22 -> +10 cleanse heal + full 22 heal = +32 + guard 5 ticks
  a0.hp = 100;
  a0.hpSnapshot = 100;
  h.hp = 185;
  h.hpSnapshot = 185;
  mountLegacyMark(b, a0, 'wound', 8, e0.id);
  resolveAction(b, h, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2, label: l2.name, reason: 'test' }, a0);
  flushEffects(b);
  assert.equal(getStacks(a0, 'wound'), 0, 'wound cleansed first');
  assert.equal(a0.hp, 132, '100 + 10 cleanse heal + 22 full heal = 132');
  assert.equal(getStacks(a0, 'guard'), 1, 'guard applied');

  // L3: missing HP 40 -> 22 + round(40 * 0.25) = 32 dmg + lowest ally heal 18 + empower 6 ticks
  e0.hp = 600;
  h.hp = 145;
  h.hpSnapshot = 145;
  a0.hp = 200;
  a0.hpSnapshot = 200;
  resolveAction(b, h, { band: 3, slot: 1, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(600 - e0.hp, 32, '22 base + 10 missing HP bonus = 32');
  assert.equal(a0.hp, 218, 'lowest ally healed 18');
  assert.equal(getStacks(a0, 'empower'), 1, 'lowest ally empowered');
});

test('h14B L4 Shallow Grave triggers on ally_hp_below(55) or enemy_charging, cleanses + grants undying/gauge/energy, clamps lethal pierceShield to 1 HP, and strip removes undying', () => {
  const hero = MVP_HEROES.h14B;
  const [, , l4] = hero.chain;
  const b = createBattle(1142, {
    teams: [
      [
        { hero, col: 3, row: 8, line: 1, skills: [l4, null, null, null], policies: [null, null, null, null] },
        dummy('a0', 5, 7, 500, 10, 0, 1, 0),
      ],
      [dummy('e0', 4, 5, 600, 12, 0, 4, 0)],
    ],
  });
  const [h, a0, e0] = b.units;
  h.energy = 10;
  h.targetId = e0.id;
  e0.targetId = a0.id;

  // Trigger via enemy_charging even when allies are at full HP
  b.casts.push({
    unitId: e0.id, remain: 2, targetId: a0.id,
    choice: { band: 0, slot: 0, order: 0, kind: 'skill', skill: l4, label: 'charge', reason: 'charge' },
  });
  e0.casting = 0;
  const cCharge = choose(b, h);
  assert.equal(cCharge?.skill?.id, 'sk_l4_14B', 'L4 triggers on enemy_charging');
  b.casts = [];
  e0.casting = -1;

  // Trigger via ally_hp_below(55) + cleanse + undying 7 + gauge +25 + energy +2
  a0.hp = 200;
  a0.hpSnapshot = 200;
  a0.gauge = 10;
  a0.energy = 2;
  mountLegacyMark(b, a0, 'vulnerable', 6, e0.id);
  const cLow = choose(b, h);
  assert.equal(cLow?.skill?.id, 'sk_l4_14B', 'L4 triggers on ally_hp_below(55)');
  resolveAction(b, h, cLow, a0);
  flushEffects(b);
  assert.equal(getStacks(a0, 'vulnerable'), 0, 'debuff cleansed');
  assert.equal(getStacks(a0, 'undying'), 1, 'undying applied');
  assert.equal(a0.gauge, 35, 'gauge +25');
  assert.equal(a0.energy, 4, 'energy +2');

  // Lethal pierceShield damage clamps saved ally to 1 HP and keeps alive
  a0.shields.push({ amount: 30, remain: 6 });
  dealDamage(b, e0, a0, 999, false, false, false, true);
  assert.equal(a0.alive, true, 'undying prevents death');
  assert.equal(b.pendingDeaths.includes(a0.id), false, 'undying prevents entering pendingDeaths');
  assert.equal(a0.hp, 1, 'clamped to 1 HP');
  assert.equal(a0.shields.reduce((s, sh) => s + sh.amount, 0), 30, 'shield untouched by pierceShield');

  // strip removes undying first (BUFF_PRIORITY[0]), then lethal damage kills ally
  mountLegacyMark(b, a0, 'empower', 6, h.id);
  b.pendingEffects.push({ unitId: e0.id, targetId: a0.id, effect: { type: 'strip', count: 1 } });
  flushEffects(b);
  assert.equal(getStacks(a0, 'undying'), 0, 'strip removes undying first');
  assert.equal(getStacks(a0, 'empower'), 1, 'empower remains after 1-count strip');
  dealDamage(b, e0, a0, 50, false, false, false, true);
  assert.equal(a0.hp <= 0, true, 'lethal damage drops HP <= 0 once undying is stripped');
  assert.equal(b.pendingDeaths.includes(a0.id), true, 'queued for death once undying is stripped');
});

test('h14B full chain 300-tick rotation hits all 4 skills and is identical across all 6 slot orders', () => {
  const hero = MVP_HEROES.h14B;
  const [l2, l3, l4] = hero.chain;
  const runChain = (slots) => {
    const b = createBattle(1144, {
      teams: [
        [{ hero, col: 4, row: 8, line: 1, skills: [...slots, null], policies: [null, null, null, null] }],
        [dummy('e0', 4, 5, 3000, 14, 0, 4, 16)],
      ],
    });
    const counts = { t14B: 0, sk_l2_14B: 0, sk_l3_14B: 0, sk_l4_14B: 0 };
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
  console.log('H14B_ROTATION_300T', JSON.stringify(base));
  assert.ok(base.t14B > 0, `t14B must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l2_14B > 0, `L2 must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l3_14B > 0, `L3 must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l4_14B > 0, `L4 must cast, got ${JSON.stringify(base)}`);
  for (const perm of perms.slice(1)) {
    assert.deepEqual(runChain(perm), base, 'all 6 slot orders identical');
  }
});

test('h14B 1v1 and 2v2 (with h15A) mirrors are 0:0:30 across all 30 seeds', () => {
  const hero = MVP_HEROES.h14B;
  const ally = MVP_HEROES.h15A;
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
        { hero, col: 3, row: 8, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        { hero: ally, col: 5, row: 7, line: 0, skills: [...ally.chain, null], policies: [null, null, null, null] },
      ],
      [
        { hero, col: 5, row: 3, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        { hero: ally, col: 3, row: 4, line: 0, skills: [...ally.chain, null], policies: [null, null, null, null] },
      ],
    ],
  }));
  assert.deepEqual(mirror1, [0, 0, 30], `h14B 1v1 mirror expected 0:0:30, got ${mirror1.join(':')}`);
  assert.deepEqual(mirror2, [0, 0, 30], `h14B 2v2 mirror (with h15A) expected 0:0:30, got ${mirror2.join(':')}`);
});
