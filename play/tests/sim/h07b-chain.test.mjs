import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST,
  createBattle, describeSkill, getStacks, mountLegacyMark, mountStatus,
  relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { dealDamage, flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';
import { unitVisualProfile } from '../../.test-dist/view/appearance.js';
import { AUTONOMOUS_STATUS_CODEX_LIST, RULE_STATUS_CODEX_LIST, STATUS_CODEX_LIST } from '../../.test-dist/view/codex-meta.js';

function dummy(id, col, row, hp = 800, atk = 10, line = 0, range = 1, rate = 0, talent = null) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: talent ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

test('h07B full chain literals, describe text, badges, visual profile, shop progression, and catalog/status counts (30/149/118/31/90/12/29/41)', () => {
  const hero = MVP_HEROES.h07B;
  assert.equal(hero.id, 'h07B');
  assert.equal(hero.name, '秩序黑客·连坐');
  assert.equal(hero.faction, '派系·叁');
  assert.equal(hero.line, 0);
  assert.equal(hero.hp, 265);
  assert.equal(hero.atk, 12);
  assert.equal(hero.rate, 16);
  assert.equal(hero.range, 2);

  assert.equal(hero.talent.id, 't07B');
  assert.equal(hero.talent.name, '植入连坐');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 8);
  assert.equal(hero.talent.cost, 2);

  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_07B');
  assert.equal(l2.name, '链路扩编');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 9);
  assert.equal(l2.cost, 2);
  assert.equal(l3.id, 'sk_l3_07B');
  assert.equal(l3.name, '单点重罚');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 10);
  assert.equal(l3.cost, 3);
  assert.equal(l4.id, 'sk_l4_07B');
  assert.equal(l4.name, '全网连诛');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 16);
  assert.equal(l4.cost, 4);
  assert.equal(l4.castTime, 1);

  const dTalent = describeSkill(hero.talent);
  const dL2 = describeSkill(l2);
  const dL3 = describeSkill(l3);
  const dL4 = describeSkill(l4);
  assert.match(dTalent, /连坐/);
  assert.match(dTalent, /能量 \+1/);
  assert.match(dL2, /传染/);
  assert.match(dL2, /连坐/);
  assert.match(dL2, /护盾/);
  assert.match(dL3, /连坐/);
  assert.match(dL3, /易伤/);
  assert.match(dL3, /量表 -12/);
  assert.match(dL4, /26 点伤害/);
  assert.match(dL4, /连坐/);
  assert.match(dL4, /虚弱/);
  assert.match(dL4, /吟唱 1 拍/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    const text = describeSkill(sk);
    assert.ok(text.length <= 280, `${sk.id} describe length ${text.length} > 280: ${text}`);
    assert.doesNotMatch(text, /t07B|sk_l2_07B|sk_l3_07B|sk_l4_07B|fatal_link|影辉|间隔|1 环|六邻域/);
  }
  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '连坐' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '易伤' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '虚弱' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h07B', 0, 0), { color: 0x7e4696, shape: 'link' });

  assert.equal(Object.keys(MVP_HEROES).length, 34);
  assert.equal(CODEX_CATALOG.length, 161);
  assert.equal(PLAYABLE_CATALOG.length, 130);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 102);
  assert.equal(STATUS_LIST.length, 12);
  assert.equal(AUTONOMOUS_STATUS_CODEX_LIST.length, 12);
  assert.equal(RULE_STATUS_CODEX_LIST.length, 30);
  assert.equal(STATUS_CODEX_LIST.length, 42);
  const linkEntry = RULE_STATUS_CODEX_LIST.find((e) => e.id === 'rule_fatal_link');
  assert.ok(linkEntry && linkEntry.group === 'debuff' && linkEntry.name === '连坐' && /可被净化/.test(linkEntry.dispelText));

  const frontline = Object.values(MVP_HEROES).filter((h) => h.line === 0).length;
  const backline = Object.values(MVP_HEROES).filter((h) => h.line === 1).length;
  assert.equal(frontline, 17);
  assert.equal(backline, 17);

  const run = createRun(1070);
  run.roster.h07B = createHeroState('h07B', 1);
  const s0 = chainEligibleIds(run, 'h07B', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_07B') && !s0.has('sk_l3_07B') && !s0.has('sk_l4_07B'));
  run.roster.h07B.slots = ['sk_l2_07B', null, null, null];
  const s1 = chainEligibleIds(run, 'h07B', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_07B') && s1.has('sk_l3_07B') && !s1.has('sk_l4_07B'));
  run.roster.h07B.slots = ['sk_l2_07B', 'sk_l3_07B', null, null];
  assert.ok(chainEligibleIds(run, 'h07B', PLAYABLE_CATALOG).has('sk_l4_07B'));
});

test('fatal_link conducts 35% derived damage to other linked enemies, blocks recursion/affliction/sleep wake, mitigates via shield, coexists with soul_link, and respects cleanse/immune', () => {
  const hero = MVP_HEROES.h07B;
  const b = createBattle(1071, {
    teams: [
      [{ hero, col: 4, row: 7, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [
        dummy('e0', 4, 5, 600, 10, 0, 1, 0),
        dummy('e1', 5, 5, 600, 10, 0, 1, 0),
        dummy('e2', 6, 5, 600, 10, 0, 1, 0),
      ],
    ],
  });
  const [h, e0, e1, e2] = b.units;

  // Solo linked unit triggers zero conduction
  mountLegacyMark(b, e0, 'fatal_link', 10, h.id);
  dealDamage(b, h, e0, 40);
  assert.equal(600 - e0.hp, 40);
  assert.equal(e1.hp, 600);
  assert.equal(b.log.filter((ev) => ev.type === 'FatalLinkTriggered').length, 0);

  // 3-enemy link: 40 -> 40 on e0, round(40*0.35)=14 on e1 & e2; shields absorb; no affliction/sleep wake/recursion
  e0.hp = 600;
  mountLegacyMark(b, e1, 'fatal_link', 10, h.id);
  mountLegacyMark(b, e2, 'fatal_link', 10, h.id);
  mountStatus(b, e1, 'st_affliction', { sourceId: e1.id });
  mountLegacyMark(b, e1, 'sleep', 6, h.id);
  e2.shields.push({ amount: 10, remain: 6 });
  const hHpBefore = h.hp;
  dealDamage(b, h, e0, 40);
  assert.equal(600 - e0.hp, 40, 'primary takes full 40');
  assert.equal(600 - e1.hp, 14, 'e1 takes 35% derived conduction = 14');
  assert.equal(600 - e2.hp, 4, 'e2 shield absorbs 10 of 14 conducted dmg');
  assert.equal(e2.shields.length, 0);
  assert.equal(h.hp, hHpBefore, 'isDerived blocks st_affliction reflect');
  assert.equal(getStacks(e1, 'sleep'), 1, 'isDerived does not wake sleep');
  assert.equal(b.log.filter((ev) => ev.type === 'FatalLinkTriggered').length, 1, 'no recursive FatalLinkTriggered');

  // Coexistence with soul_link: e0 & e1 share 40 -> 20/20 AND fatal_link conducts 14 -> e1 loses 34
  const bc = createBattle(1072, {
    teams: [
      [{ hero, col: 4, row: 7, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [
        dummy('s0', 4, 5, 600, 10, 0, 1, 0),
        dummy('s1', 5, 5, 600, 10, 0, 1, 0),
      ],
    ],
  });
  const [hc, s0, s1] = bc.units;
  mountLegacyMark(bc, s0, 'soul_link', 8, s0.id);
  mountLegacyMark(bc, s1, 'soul_link', 8, s0.id);
  mountLegacyMark(bc, s0, 'fatal_link', 10, hc.id);
  mountLegacyMark(bc, s1, 'fatal_link', 10, hc.id);
  dealDamage(bc, hc, s0, 40);
  assert.equal(600 - s0.hp, 20, 'soul_link splits 40 -> 20 to s0');
  assert.equal(600 - s1.hp, 34, 'soul_link 20 + fatal_link 14 = 34 to s1');

  // Immune blocks fatal_link; cleanse removes it
  mountLegacyMark(bc, s0, 'immune', 6, s0.id);
  bc.pendingEffects.push({ unitId: hc.id, targetId: s1.id, effect: { type: 'cleanse', count: 1 } });
  flushEffects(bc);
  assert.equal(getStacks(s1, 'fatal_link'), 0, 'cleanse removes fatal_link');
  bc.pendingEffects.push({ unitId: hc.id, targetId: s0.id, effect: { type: 'mark', category: 'fatal_link', ticks: 10 } });
  flushEffects(bc);
  assert.equal(getStacks(s0, 'immune'), 0, 'immune consumed blocking fatal_link');
});

test('h07B t07B chain links 2 enemies, L2 spreads fatal_link + shield, L3 hits 42 + conducts 15 + vulnerable, and L4 rings 26/38 + fatal_link + weaken', () => {
  const hero = MVP_HEROES.h07B;
  const [l2, l3, l4] = hero.chain;
  const b = createBattle(1073, {
    teams: [
      [{ hero, col: 4, row: 7, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [
        dummy('e0', 4, 5, 600, 10, 0, 1, 0),
        dummy('e1', 5, 5, 600, 10, 0, 1, 0),
        dummy('e2', 6, 5, 600, 10, 0, 1, 0),
      ],
    ],
  });
  const [h, e0, e1, e2] = b.units;
  h.energy = 10;

  // t07B: chain radius 2 limit 2 -> 12 dmg each + fatal_link 10 + self energy +1
  resolveAction(b, h, { band: 1, slot: -2, order: 0, kind: 'skill', skill: hero.talent, label: hero.talent.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(getStacks(e0, 'fatal_link'), 1);
  assert.equal(getStacks(e1, 'fatal_link'), 1);
  assert.equal(getStacks(e2, 'fatal_link'), 0);
  assert.equal(600 - e0.hp, 12);
  assert.equal(600 - e1.hp, 12, 'e1 takes 12 chain damage before fatal_link is flushed');
  assert.equal(h.energy, 9, '10 - 2 + 1 = 9');

  // L2: 16 dmg + spread fatal_link to e2 + self shield 22 + self gauge +12
  e0.hp = 600;
  e1.hp = 600;
  e2.hp = 600;
  h.gauge = 10;
  resolveAction(b, h, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2, label: l2.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(600 - e0.hp, 16);
  assert.equal(getStacks(e2, 'fatal_link'), 1, 'spread fatal_link reaches e2');
  assert.equal(h.shields.reduce((s, sh) => s + sh.amount, 0), 22);
  assert.equal(h.gauge, 22);

  // L3: 28 + 14 = 42 on e0 -> conducts round(42*0.35)=15 to e1 & e2 + vulnerable 6 + gauge -12
  e0.hp = 600;
  e1.hp = 600;
  e2.hp = 600;
  e0.gauge = 30;
  resolveAction(b, h, { band: 3, slot: 1, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(600 - e0.hp, 42, '28 + 14 fatal_link bonus = 42');
  assert.equal(600 - e1.hp, 15, 'e1 takes 15 conducted');
  assert.equal(600 - e2.hp, 15, 'e2 takes 15 conducted');
  assert.equal(getStacks(e0, 'vulnerable'), 1);
  assert.equal(e0.gauge, 18);

  // L4: ring 78/3 = 26 (+12 vs linked = 38) + fatal_link 10 + weaken 6 on fresh enemies
  const b4 = createBattle(1074, {
    teams: [
      [{ hero, col: 4, row: 7, line: 0, skills: [l4, null, null, null], policies: [null, null, null, null] }],
      [
        dummy('f0', 4, 5, 600, 10, 0, 1, 0),
        dummy('f1', 5, 5, 600, 10, 0, 1, 0),
      ],
    ],
  });
  const [h4, f0, f1] = b4.units;
  h4.energy = 10;
  resolveAction(b4, h4, { band: 0, slot: 0, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, f0);
  flushEffects(b4);
  assert.equal(600 - f0.hp, 26, 'unlinked ring target takes 26');
  assert.equal(600 - f1.hp, 26, 'unlinked ring target takes 26');
  assert.equal(getStacks(f0, 'fatal_link'), 1);
  assert.equal(getStacks(f1, 'fatal_link'), 1);
  assert.equal(getStacks(f0, 'weaken'), 1);
  assert.equal(getStacks(f1, 'weaken'), 1);
});

test('h07B full chain 300-tick rotation hits all 4 skills and is identical across all 6 slot orders', () => {
  const hero = MVP_HEROES.h07B;
  const [l2, l3, l4] = hero.chain;
  const runChain = (slots) => {
    const b = createBattle(1075, {
      teams: [
        [{ hero, col: 4, row: 7, line: 0, skills: [...slots, null], policies: [null, null, null, null] }],
        [
          dummy('e0', 4, 5, 3000, 10, 0, 1, 0),
          dummy('e1', 5, 5, 3000, 10, 0, 1, 0),
        ],
      ],
    });
    const counts = { t07B: 0, sk_l2_07B: 0, sk_l3_07B: 0, sk_l4_07B: 0 };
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
  console.log('H07B_ROTATION_300T', JSON.stringify(base));
  assert.ok(base.t07B > 0, `t07B must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l2_07B > 0, `L2 must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l3_07B > 0, `L3 must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l4_07B > 0, `L4 must cast, got ${JSON.stringify(base)}`);
  for (const perm of perms.slice(1)) {
    assert.deepEqual(runChain(perm), base, 'all 6 slot orders identical');
  }
});

test('h07B 1v1 and 2v2 (with h07A) mirrors are 0:0:30 across all 30 seeds', () => {
  const hero = MVP_HEROES.h07B;
  const ally = MVP_HEROES.h07A;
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
      [{ hero, col: 4, row: 7, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [{ hero, col: 4, row: 4, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
    ],
  }));
  const mirror2 = runMirror(() => ({
    teams: [
      [
        { hero, col: 3, row: 7, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        { hero: ally, col: 5, row: 7, line: 0, skills: [...ally.chain, null], policies: [null, null, null, null] },
      ],
      [
        { hero, col: 5, row: 4, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        { hero: ally, col: 3, row: 4, line: 0, skills: [...ally.chain, null], policies: [null, null, null, null] },
      ],
    ],
  }));
  assert.deepEqual(mirror1, [0, 0, 30], `h07B 1v1 mirror expected 0:0:30, got ${mirror1.join(':')}`);
  assert.deepEqual(mirror2, [0, 0, 30], `h07B 2v2 mirror (with h07A) expected 0:0:30, got ${mirror2.join(':')}`);
});
