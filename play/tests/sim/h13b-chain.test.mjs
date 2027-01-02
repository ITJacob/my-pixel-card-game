import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST,
  createBattle, describeSkill, getStacks, mountLegacyMark,
  relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { dealDamage, flushEffects, flushShieldBreaks, resolveAction } from '../../.test-dist/sim/effects.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';
import { unitVisualProfile } from '../../.test-dist/view/appearance.js';
import { AUTONOMOUS_STATUS_CODEX_LIST, RULE_STATUS_CODEX_LIST, STATUS_CODEX_LIST, ZONE_CODEX_LIST } from '../../.test-dist/view/codex-meta.js';

function dummy(id, col, row, hp = 800, atk = 10, line = 0, range = 1, rate = 0, talent = null) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: talent ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

test('h13B full chain literals, describe text, badges, visual profile, shop progression, and catalog/status/zone counts (34/161/130/31/102/12/30/42/6, 17:17)', () => {
  const hero = MVP_HEROES.h13B;
  assert.equal(hero.id, 'h13B');
  assert.equal(hero.name, '星轨庄家·借运');
  assert.equal(hero.faction, '派系·陆');
  assert.equal(hero.line, 0);
  assert.equal(hero.hp, 290);
  assert.equal(hero.atk, 12);
  assert.equal(hero.rate, 15);
  assert.equal(hero.range, 2);

  assert.equal(hero.talent.id, 't13B');
  assert.equal(hero.talent.name, '借运顺手');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 8);
  assert.equal(hero.talent.cost, 2);

  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_13B');
  assert.equal(l2.name, '吉凶护持');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 10);
  assert.equal(l2.cost, 2);
  assert.equal(l3.id, 'sk_l3_13B');
  assert.equal(l3.name, '转厄承运');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 10);
  assert.equal(l3.cost, 3);
  assert.equal(l4.id, 'sk_l4_13B');
  assert.equal(l4.name, '命运天平');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 16);
  assert.equal(l4.cost, 4);
  assert.equal(l4.castTime, 1);
  assert.equal(l4.resetCadence, true);

  const dTalent = describeSkill(hero.talent);
  const dL2 = describeSkill(l2);
  const dL3 = describeSkill(l3);
  const dL4 = describeSkill(l4);
  assert.match(dTalent, /窃取 40% 量表/);
  assert.match(dL2, /援护/);
  assert.match(dL2, /被伤害击破时/);
  assert.match(dL3, /转嫁/);
  assert.match(dL3, /碎甲/);
  assert.match(dL3, /免控护膜/);
  assert.match(dL4, /无视护盾/);
  assert.match(dL4, /已损失生命/);
  assert.match(dL4, /窃取护盾或正面增益/);
  assert.match(dL4, /吟唱 1 拍/);
  assert.match(dL4, /清空节拍/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    const text = describeSkill(sk);
    assert.ok(text.length <= 280, `${sk.id} describe length ${text.length} > 280: ${text}`);
    assert.doesNotMatch(text, /t13B|sk_l2_13B|sk_l3_13B|sk_l4_13B|steal_gauge|transfer_debuff|steal_buff|onBreak|perMissingHpPct|resetCadence|影辉|间隔|1 环|六邻域/);
  }
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '援护' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '碎甲' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '免控护膜' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h13B', 0, 0), { color: 0x5273a8, shape: 'dice' });

  assert.equal(Object.keys(MVP_HEROES).length, 34);
  assert.equal(CODEX_CATALOG.length, 161);
  assert.equal(PLAYABLE_CATALOG.length, 130);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 102);
  assert.equal(STATUS_LIST.length, 12);
  assert.equal(AUTONOMOUS_STATUS_CODEX_LIST.length, 12);
  assert.equal(RULE_STATUS_CODEX_LIST.length, 30);
  assert.equal(STATUS_CODEX_LIST.length, 42);
  assert.equal(ZONE_CODEX_LIST.length, 6);
  assert.equal(ZONE_CODEX_LIST.filter((z) => z.implemented).length, 6);

  const frontline = Object.values(MVP_HEROES).filter((h) => h.line === 0).length;
  const backline = Object.values(MVP_HEROES).filter((h) => h.line === 1).length;
  assert.equal(frontline, 17);
  assert.equal(backline, 17);

  const run = createRun(1034);
  run.roster.h13B = createHeroState('h13B', 1);
  const s0 = chainEligibleIds(run, 'h13B', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_13B') && !s0.has('sk_l3_13B') && !s0.has('sk_l4_13B'));
  run.roster.h13B.slots = ['sk_l2_13B', null, null, null];
  const s1 = chainEligibleIds(run, 'h13B', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_13B') && s1.has('sk_l3_13B') && !s1.has('sk_l4_13B'));
  run.roster.h13B.slots = ['sk_l2_13B', 'sk_l3_13B', null, null];
  assert.ok(chainEligibleIds(run, 'h13B', PLAYABLE_CATALOG).has('sk_l4_13B'));
});

test('h13B mechanics: steal_gauge clamp, cover redirection + onBreak burst, transfer_debuff + fallback brittle, and missing-HP pierce + steal_buff shield', () => {
  const hero = MVP_HEROES.h13B;
  const h13a = MVP_HEROES.h13A;
  const [l2, l3, l4] = hero.chain;
  const b = createBattle(1035, {
    teams: [
      [
        { hero, col: 4, row: 6, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        { hero: h13a, col: 3, row: 7, line: 1, skills: [null, null, null, null], policies: [null, null, null, null] },
      ],
      [
        dummy('e0', 4, 5, 800, 10, 0, 1, 0),
        dummy('e1', 5, 5, 800, 10, 0, 1, 0),
      ],
    ],
  });
  const [h, ally, e0, e1] = b.units;
  h.energy = 10;
  h.targetId = e0.id;

  // t13B: steal 40% of 50 gauge = 20 (within [10, 24]), 14 dmg, self energy +1 (net 10 - 2 + 1 = 9)
  e0.gauge = 50;
  h.gauge = 10;
  resolveAction(b, h, { band: 1, slot: -2, order: 0, kind: 'skill', skill: hero.talent, label: hero.talent.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(800 - e0.hp, 14);
  assert.equal(e0.gauge, 30, 'enemy loses 20 gauge');
  assert.equal(h.gauge, 30, 'caster gains 20 stolen gauge');
  assert.equal(h.energy, 9, '10 - 2 cost + 1 refund = 9');

  // sk_l2_13B: cover on lowest other ally (h13A), 24 onBreak shield on self
  ally.hp = ally.hpSnapshot = 120;
  e0.hp = 800;
  e0.gauge = 40;
  e1.hp = 800;
  e1.gauge = 40;
  h.shields = [];
  resolveAction(b, h, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2, label: l2.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(800 - e0.hp, 14);
  assert.equal(getStacks(ally, 'cover'), 1, 'lowest other ally receives cover');
  assert.equal(h.shields.reduce((s, sh) => s + sh.amount, 0), 24, 'self receives 24 burst shield');

  // Direct 20 dmg to ally redirects 10 to h (absorbed by shield: 24 -> 14)
  dealDamage(b, e0, ally, 20);
  assert.ok(b.log.some((ev) => ev.type === 'DamageRedirected' && ev.targetId === h.id && ev.value === 10));
  assert.equal(120 - ally.hp, 10, 'ally takes only half');
  assert.equal(h.shields.reduce((s, sh) => s + sh.amount, 0), 14, 'shield absorbed 10 redirected dmg');

  // Direct 20 dmg to h breaks remaining 14 shield -> ShieldBreakBurst hits both e0 and e1 (radius 1) for 16 dmg & -12 gauge
  e0.hp = 800;
  e1.hp = 800;
  dealDamage(b, e0, h, 20);
  flushShieldBreaks(b);
  assert.ok(b.log.some((ev) => ev.type === 'ShieldBroken' && ev.unitId === h.id));
  assert.equal(800 - e0.hp, 16, 'e0 hit by shield break burst');
  assert.equal(800 - e1.hp, 16, 'e1 hit by shield break burst');
  assert.equal(e0.gauge, 28, 'e0 gauge 40 - 12');
  assert.equal(e1.gauge, 28, 'e1 gauge 40 - 12');

  // sk_l3_13B (a): transfers weaken from h to e0 (no fallback brittle), grants immune to h
  e0.hp = 800;
  e0.statuses = [];
  h.statuses = [];
  mountLegacyMark(b, h, 'weaken', 8, e0.id);
  resolveAction(b, h, { band: 3, slot: 1, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(getStacks(h, 'weaken'), 0, 'weaken removed from caster');
  assert.equal(getStacks(e0, 'weaken'), 1, 'weaken transferred to enemy');
  assert.equal(getStacks(e0, 'brittle'), 0, 'no fallback brittle when debuff transferred');
  assert.equal(getStacks(h, 'immune'), 1, 'self receives immune');

  // sk_l3_13B (b): no debuffs on h -> fallback mounts brittle on e0
  e0.hp = 800;
  e0.statuses = [];
  h.statuses = [];
  resolveAction(b, h, { band: 3, slot: 1, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(getStacks(e0, 'brittle'), 1, 'fallback brittle mounted when caster clean');
  assert.equal(getStacks(h, 'immune'), 1);

  // sk_l4_13B: 30 + 30% of CASTER's own missing HP (100 -> +30 = 60 pierceShield), steal shield, self heal 22, resetCadence
  e0.hp = 800;
  e0.statuses = [];
  e0.shields = [{ amount: 40, remain: 8 }];
  h.shields = [];
  h.statuses = [];
  h.hp = h.hpSnapshot = 190;
  h.cadence = 3;
  resolveAction(b, h, { band: 0, slot: 2, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(800 - e0.hp, 60, '30 base + round(100 * 30 / 100) = 60 pierced');
  assert.equal(e0.shields.length, 0, 'enemy shield stolen');
  assert.equal(h.shields.reduce((s, sh) => s + sh.amount, 0), 40, 'caster gained stolen shield');
  assert.equal(h.hp, 212, '190 + 22 self heal');
  assert.equal(h.cadence, 0, 'resetCadence clears cadence');
});

test('h13B full chain 300-tick rotation hits all 4 skills identically across all 6 slot orders', () => {
  const hero = MVP_HEROES.h13B;
  const h13a = MVP_HEROES.h13A;
  const [l2, l3, l4] = hero.chain;
  const runChain = (slots) => {
    const b = createBattle(1036, {
      teams: [
        [
          { hero, col: 4, row: 6, line: 0, skills: [...slots, null], policies: [null, null, null, null] },
          { hero: h13a, col: 3, row: 8, line: 1, skills: [null, null, null, null], policies: [null, null, null, null] },
        ],
        [
          dummy('e0', 4, 5, 3000, 12, 0, 1, 14),
          dummy('e1', 3, 5, 3000, 12, 0, 1, 14),
        ],
      ],
    });
    const counts = { t13B: 0, sk_l2_13B: 0, sk_l3_13B: 0, sk_l4_13B: 0 };
    for (let t = 0; t < 300 && !b.ended; t++) {
      step(b);
      for (const ev of b.log) {
        if (ev.tick !== b.tick) continue;
        if (ev.team === 0 && ev.type === 'ActionResolved' && ev.skillId && ev.skillId in counts) {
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
  console.log('H13B_ROTATION_300T', JSON.stringify(base));
  assert.ok(base.t13B > 0, `t13B must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l2_13B > 0, `L2 must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l3_13B > 0, `L3 must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l4_13B > 0, `L4 must cast, got ${JSON.stringify(base)}`);
  for (const perm of perms.slice(1)) {
    assert.deepEqual(runChain(perm), base, 'all 6 slot orders identical');
  }
});

test('h13B 1v1 and 2v2 (with h13A) mirrors are 0:0:30 across all 30 seeds', () => {
  const hero = MVP_HEROES.h13B;
  const ally = MVP_HEROES.h13A;
  const [l2, l3, l4] = hero.chain;
  const runMirror = (setupFn) => {
    const tally = [0, 0, 0];
    for (const seed of SEEDS) {
      const res = runBattle(seed, setupFn());
      tally[res.winner]++;
    }
    return tally;
  };
  const mirror1 = runMirror(() => ({
    teams: [
      [{ hero, col: 4, row: 7, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [{ hero, col: 4, row: 4, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
    ],
  }));
  const mirror2 = runMirror(() => ({
    teams: [
      [
        { hero, col: 4, row: 7, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        { hero: ally, col: 3, row: 9, line: 1, skills: [...ally.chain, null], policies: [null, null, null, null] },
      ],
      [
        { hero, col: 4, row: 4, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        { hero: ally, col: 5, row: 2, line: 1, skills: [...ally.chain, null], policies: [null, null, null, null] },
      ],
    ],
  }));
  assert.deepEqual(mirror1, [0, 0, 30], `h13B 1v1 mirror expected 0:0:30, got ${mirror1.join(':')}`);
  assert.deepEqual(mirror2, [0, 0, 30], `h13B 2v2 mirror (with h13A) expected 0:0:30, got ${mirror2.join(':')}`);
});
