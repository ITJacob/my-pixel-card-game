import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST,
  choose, createBattle, describeSkill, getStacks, isSelectableBy, mountLegacyMark,
  relatedInfoForSkill, runBattle, selectVictims, step,
} from '../../.test-dist/sim/index.js';
import { dealDamage, flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';
import { unitVisualProfile } from '../../.test-dist/view/appearance.js';
import { AUTONOMOUS_STATUS_CODEX_LIST, RULE_STATUS_CODEX_LIST, STATUS_CODEX_LIST } from '../../.test-dist/view/codex-meta.js';

function dummy(id, col, row, hp = 800, atk = 10, line = 0, range = 1, rate = 16, talent = null) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: talent ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

test('h11B full chain literals, describe text, badges, visual profile, shop progression, and catalog/status counts (31/152/121/31/93/12/30/42)', () => {
  const hero = MVP_HEROES.h11B;
  assert.equal(hero.id, 'h11B');
  assert.equal(hero.name, '知识掮客·放逐');
  assert.equal(hero.faction, '派系·伍');
  assert.equal(hero.line, 1);
  assert.equal(hero.hp, 205);
  assert.equal(hero.atk, 11);
  assert.equal(hero.rate, 16);
  assert.equal(hero.range, 3);

  assert.equal(hero.talent.id, 't11B');
  assert.equal(hero.talent.name, '秘境税契');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 8);
  assert.equal(hero.talent.cost, 2);

  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_11B');
  assert.equal(l2.name, '开局放逐');
  assert.equal(l2.passive?.trigger, 'on_battle_start');
  assert.equal(l2.passive?.stats?.startEnergy, 1);
  assert.equal(l3.id, 'sk_l3_11B');
  assert.equal(l3.name, '落单清算');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 9);
  assert.equal(l3.cost, 3);
  assert.equal(l4.id, 'sk_l4_11B');
  assert.equal(l4.name, '禁域放逐');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 18);
  assert.equal(l4.cost, 4);
  assert.equal(l4.castTime, 1);
  assert.equal(l4.ignoreRange, true);

  const dTalent = describeSkill(hero.talent);
  const dL2 = describeSkill(l2);
  const dL3 = describeSkill(l3);
  const dL4 = describeSkill(l4);
  assert.match(dTalent, /能量 -1/);
  assert.match(dTalent, /量表 -10/);
  assert.match(dTalent, /能量 \+1/);
  assert.match(dL2, /开局能量 \+1/);
  assert.match(dL2, /放逐/);
  assert.match(dL2, /对称位/);
  assert.match(dL3, /无其他友军/);
  assert.match(dL3, /凝滞/);
  assert.match(dL4, /无视护盾/);
  assert.match(dL4, /放逐/);
  assert.match(dL4, /吟唱 1 拍/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    const text = describeSkill(sk);
    assert.ok(text.length <= 280, `${sk.id} describe length ${text.length} > 280: ${text}`);
    assert.doesNotMatch(text, /t11B|sk_l2_11B|sk_l3_11B|sk_l4_11B|onSymmetricEnemy|freeze_gauge|影辉|间隔|1 环|六邻域/);
  }
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '放逐' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '凝滞' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '放逐' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h11B', 0, 0), { color: 0x2d8a9e, shape: 'prism' });

  assert.equal(Object.keys(MVP_HEROES).length, 34);
  assert.equal(CODEX_CATALOG.length, 161);
  assert.equal(PLAYABLE_CATALOG.length, 130);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 102);
  assert.equal(STATUS_LIST.length, 12);
  assert.equal(AUTONOMOUS_STATUS_CODEX_LIST.length, 12);
  assert.equal(RULE_STATUS_CODEX_LIST.length, 30);
  assert.equal(STATUS_CODEX_LIST.length, 42);
  const exileEntry = RULE_STATUS_CODEX_LIST.find((e) => e.id === 'rule_exile');
  assert.ok(exileEntry && exileEntry.group === 'control' && exileEntry.name === '放逐' && /不可净化/.test(exileEntry.dispelText));

  const frontline = Object.values(MVP_HEROES).filter((h) => h.line === 0).length;
  const backline = Object.values(MVP_HEROES).filter((h) => h.line === 1).length;
  assert.equal(frontline, 17);
  assert.equal(backline, 17);

  const run = createRun(1110);
  run.roster.h11B = createHeroState('h11B', 1);
  const s0 = chainEligibleIds(run, 'h11B', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_11B') && !s0.has('sk_l3_11B') && !s0.has('sk_l4_11B'));
  run.roster.h11B.slots = ['sk_l2_11B', null, null, null];
  const s1 = chainEligibleIds(run, 'h11B', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_11B') && s1.has('sk_l3_11B') && !s1.has('sk_l4_11B'));
  run.roster.h11B.slots = ['sk_l2_11B', 'sk_l3_11B', null, null];
  assert.ok(chainEligibleIds(run, 'h11B', PLAYABLE_CATALOG).has('sk_l4_11B'));
});

test('on_battle_start exiles exact symmetric enemy before moveAll, exile isolates/freezes/skips AoE/blocks damage/resists cleanse, falls back to nearest mirror, and expires cleanly', () => {
  const hero = MVP_HEROES.h11B;
  const [l2, , l4] = hero.chain;
  // h11B at (3, 8) -> mirror cell is (8-3, 11-8) = (5, 3)
  const b = createBattle(1111, {
    teams: [
      [{ hero, col: 3, row: 8, line: 1, skills: [l2, l4, null, null], policies: [null, null, null, null] }],
      [
        dummy('exact', 5, 3, 500, 10, 1, 3, 16),
        dummy('other', 2, 5, 500, 10, 0, 1, 16),
      ],
    ],
  });
  const [h, exact, other] = b.units;
  assert.equal(h.energy, 4, 'startEnergy +1 -> 3 + 1 = 4');

  step(b);
  assert.equal(b.tick, 1);
  assert.equal(getStacks(exact, 'exile'), 1, 'exact mirror enemy exiled on tick 1');
  assert.equal(getStacks(other, 'exile'), 0);
  assert.deepEqual({ col: exact.col, row: exact.row }, { col: 5, row: 3 }, 'exiled enemy did not move on tick 1');
  assert.equal(exact.gauge, 0, 'exiled enemy gauge frozen');
  assert.equal(choose(b, exact), null, 'exiled enemy cannot act');
  assert.equal(isSelectableBy(b, 0, exact), false, 'exiled enemy not selectable');
  assert.equal(b.ended, null, 'exiled enemy still counts alive');

  // selectVictims skips exiled enemy even in ring AoE
  const ringHits = selectVictims(b, h, exact, {
    shape: 'ring', radius: 3, target: { side: 'enemy', area: { center: 'target', n: 3 }, pick: 'stable', limit: 3 },
  });
  assert.ok(!ringHits.some((u) => u.id === exact.id), 'ring AoE must skip exiled unit');

  // Immune to direct and pierceShield damage while exiled
  assert.equal(dealDamage(b, h, exact, 100), 0);
  assert.equal(dealDamage(b, h, exact, 100, false, false, false, true), 0);
  assert.equal(exact.hp, 500);

  // Cleanse does NOT remove exile
  b.pendingEffects.push({ unitId: other.id, targetId: exact.id, effect: { type: 'cleanse', count: 3 } });
  flushEffects(b);
  assert.equal(getStacks(exact, 'exile'), 1, 'exile is uncleanseable');

  // Advance until 10-tick exile expires -> returns to combat
  for (let i = 0; i < 12; i++) step(b);
  assert.equal(getStacks(exact, 'exile'), 0, 'exile expired after 10 ticks');
  assert.equal(isSelectableBy(b, 0, exact), true, 'unit selectable again');
  assert.ok(exact.gauge > 0, 'gauge resumes after exile expires');

  // Nearest-to-mirror fallback when (5, 3) is empty
  const bf = createBattle(1112, {
    teams: [
      [{ hero, col: 3, row: 8, line: 1, skills: [l2, null, null, null], policies: [null, null, null, null] }],
      [
        dummy('near', 5, 4, 500, 10, 0, 1, 16),
        dummy('far', 1, 5, 500, 10, 0, 1, 16),
      ],
    ],
  });
  step(bf);
  assert.equal(getStacks(bf.units[1], 'exile'), 1, 'nearest to (5,3) exiled');
  assert.equal(getStacks(bf.units[2], 'exile'), 0);

  // Active L4 exile interrupts cast and lands 32 pierceShield dmg before applying 8-tick exile + cd -2 (skipSelfSlot)
  const b4 = createBattle(1113, {
    teams: [
      [{ hero, col: 3, row: 8, line: 1, skills: [l4, null, null, null], policies: [null, null, null, null] }],
      [dummy('target', 5, 3, 500, 10, 1, 3, 16)],
    ],
  });
  const [h4, tgt] = b4.units;
  h4.energy = 10;
  h4.gauge = 10;
  h4.talentCd = 5;
  h4.cd[0] = 10;
  tgt.shields.push({ amount: 40, remain: 6 });
  b4.casts.push({
    unitId: tgt.id, remain: 2, targetId: h4.id,
    choice: { band: 0, slot: 0, order: 0, kind: 'skill', skill: l4, label: 'charge', reason: 'charge' },
  });
  tgt.casting = 0;
  resolveAction(b4, h4, { band: 0, slot: 0, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, tgt);
  flushEffects(b4);
  assert.equal(500 - tgt.hp, 32, '32 pierceShield landed before exile');
  assert.equal(tgt.shields.reduce((s, sh) => s + sh.amount, 0), 40, 'shield untouched');
  assert.equal(getStacks(tgt, 'exile'), 1, '8-tick exile mounted');
  assert.equal(b4.casts.length, 0, 'exile interrupted active cast');
  assert.equal(h4.talentCd, 3, 'skipSelfSlot shortened talentCd by 2');
  assert.equal(h4.gauge, 28, 'self gauge +18');
});

test('h11B t11B drains energy/gauge with zero beacon conflict, and L3 hits 44 vs isolated + freeze_gauge 3 + triggers off h11A beacon', () => {
  const hero = MVP_HEROES.h11B;
  const h11a = MVP_HEROES.h11A;
  const [, l3] = hero.chain;
  const b = createBattle(1114, {
    teams: [
      [
        { hero, col: 3, row: 8, line: 1, skills: [l3, null, null, null], policies: [null, null, null, null] },
        { hero: h11a, col: 5, row: 8, line: 1, skills: [null, null, null, null], policies: [null, null, null, null] },
      ],
      [dummy('e0', 4, 5, 600, 10, 0, 1, 0)],
    ],
  });
  const [h, ally11a, e0] = b.units;
  h.energy = 10;
  h.gauge = 10;
  e0.energy = 5;
  e0.gauge = 30;

  // t11B: 14 dmg + enemy gauge -10/energy -1 + self gauge +12/energy +1, zero beacon created
  resolveAction(b, h, { band: 1, slot: -2, order: 0, kind: 'skill', skill: hero.talent, label: hero.talent.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(600 - e0.hp, 14);
  assert.equal(e0.energy, 4);
  assert.equal(e0.gauge, 20);
  assert.equal(h.gauge, 22);
  assert.equal(h.energy, 9, '10 - 2 + 1 = 9');
  assert.equal(b.zones.length, 0, 't11B must not lay beacon zone and conflict with h11A');

  // h11A lays beacon zone via t11A -> h11B L3 borrows beacon to trigger even at low energy
  resolveAction(b, ally11a, { band: 1, slot: -2, order: 0, kind: 'skill', skill: h11a.talent, label: h11a.talent.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.ok(b.zones.some((z) => z.kind === 'beacon' && z.team === 0));
  b.tick = 2; // zone visible next tick
  h.energy = 3; // below self_energy_at(5), so beacon is what enables L3
  h.targetId = e0.id;
  e0.hp = 600;
  e0.gauge = 30;
  const cL3 = choose(b, h);
  assert.equal(cL3?.skill?.id, 'sk_l3_11B', 'L3 borrows ally beacon zone without conflict');
  resolveAction(b, h, cL3, e0);
  flushEffects(b);
  assert.equal(600 - e0.hp, 48, '28 base + 16 isolated + 4 brittle (from h11A t11A) = 48');
  assert.equal(getStacks(e0, 'freeze_gauge'), 1, 'freeze_gauge applied');
  assert.equal(e0.gauge, 20, 'enemy gauge -10');
});

test('h11B full chain 300-tick rotation hits all 4 skills (passive on tick 1 + 3 active) identically across all 6 slot orders', () => {
  const hero = MVP_HEROES.h11B;
  const [l2, l3, l4] = hero.chain;
  const runChain = (slots) => {
    const b = createBattle(1115, {
      teams: [
        [{ hero, col: 3, row: 8, line: 1, skills: [...slots, null], policies: [null, null, null, null] }],
        [
          dummy('e0', 4, 5, 3000, 10, 0, 1, 0),
          dummy('e1', 5, 3, 3000, 10, 1, 3, 0),
        ],
      ],
    });
    const counts = { t11B: 0, sk_l3_11B: 0, sk_l4_11B: 0 };
    for (let t = 0; t < 300 && !b.ended; t++) {
      step(b);
      for (const ev of b.log) {
        if (ev.tick === b.tick && ev.team === 0 && ev.type === 'ActionResolved' && ev.skillId && ev.skillId in counts) {
          counts[ev.skillId]++;
        }
      }
    }
    return { ...counts, sk_l2_11B: b.metrics[0].castsBySkill.sk_l2_11B ?? 0 };
  };
  const perms = [
    [l2, l3, l4], [l2, l4, l3], [l3, l2, l4],
    [l3, l4, l2], [l4, l2, l3], [l4, l3, l2],
  ];
  const base = runChain(perms[0]);
  console.log('H11B_ROTATION_300T', JSON.stringify(base));
  assert.equal(base.sk_l2_11B, 1, 'on_battle_start passive triggers once on tick 1');
  assert.ok(base.t11B > 0, `t11B must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l3_11B > 0, `L3 must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l4_11B > 0, `L4 must cast, got ${JSON.stringify(base)}`);
  for (const perm of perms.slice(1)) {
    assert.deepEqual(runChain(perm), base, 'all 6 slot orders identical');
  }
});

test('h11B 1v1 and 2v2 (with h11A) mirrors are 0:0:30 across all 30 seeds', () => {
  const hero = MVP_HEROES.h11B;
  const ally = MVP_HEROES.h11A;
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
        { hero: ally, col: 5, row: 8, line: 1, skills: [...ally.chain, null], policies: [null, null, null, null] },
      ],
      [
        { hero, col: 5, row: 3, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        { hero: ally, col: 3, row: 3, line: 1, skills: [...ally.chain, null], policies: [null, null, null, null] },
      ],
    ],
  }));
  assert.deepEqual(mirror1, [0, 0, 30], `h11B 1v1 mirror expected 0:0:30, got ${mirror1.join(':')}`);
  assert.deepEqual(mirror2, [0, 0, 30], `h11B 2v2 mirror (with h11A) expected 0:0:30, got ${mirror2.join(':')}`);
});
