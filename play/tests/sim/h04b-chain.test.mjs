import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST,
  choose, createBattle, describeSkill, getStacks, mountLegacyMark, mountStatus,
  relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';
import { unitVisualProfile } from '../../.test-dist/view/appearance.js';
import { AUTONOMOUS_STATUS_CODEX_LIST, RULE_STATUS_CODEX_LIST, STATUS_CODEX_LIST } from '../../.test-dist/view/codex-meta.js';

function dummy(id, col, row, hp = 800, atk = 14, line = 0, range = 1, rate = 0, talent = null) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: talent ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

test('h04B full chain literals, describe text, badges, visual profile, shop progression, and catalog/status counts (28/143/112/31/84/12/28/40)', () => {
  const hero = MVP_HEROES.h04B;
  assert.equal(hero.id, 'h04B');
  assert.equal(hero.name, '灾祸影刃·魅心');
  assert.equal(hero.faction, '派系·贰');
  assert.equal(hero.line, 0);
  assert.equal(hero.hp, 250);
  assert.equal(hero.atk, 12);
  assert.equal(hero.rate, 16);
  assert.equal(hero.range, 2);

  assert.equal(hero.talent.id, 't04B');
  assert.equal(hero.talent.name, '迷心低语');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 9);
  assert.equal(hero.talent.cost, 2);

  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_04B');
  assert.equal(l2.name, '镜影脱身');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 10);
  assert.equal(l2.cost, 2);
  assert.equal(l3.id, 'sk_l3_04B');
  assert.equal(l3.name, '煽风点火');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 10);
  assert.equal(l3.cost, 3);
  assert.equal(l4.id, 'sk_l4_04B');
  assert.equal(l4.name, '欢愉狂宴');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 16);
  assert.equal(l4.cost, 4);
  assert.equal(l4.castTime, 1);

  const dTalent = describeSkill(hero.talent);
  const dL2 = describeSkill(l2);
  const dL3 = describeSkill(l3);
  const dL4 = describeSkill(l4);
  assert.match(dTalent, /魅惑/);
  assert.match(dTalent, /能量 \+1/);
  assert.match(dL2, /潜行/);
  assert.match(dL2, /护盾/);
  assert.match(dL2, /量表 \+15/);
  assert.match(dL3, /魅惑/);
  assert.match(dL3, /易伤/);
  assert.match(dL3, /量表 \+18/);
  assert.match(dL4, /24 点伤害/);
  assert.match(dL4, /魅惑/);
  assert.match(dL4, /碎甲/);
  assert.match(dL4, /吟唱 1 拍/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    const text = describeSkill(sk);
    assert.ok(text.length <= 280, `${sk.id} describe length ${text.length} > 280: ${text}`);
    assert.doesNotMatch(text, /st_charm|charm_mark|影辉|间隔|1 环|六邻域/);
  }
  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '魅惑' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '易伤' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '碎甲' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h04B', 0, 0), { color: 0xb54b7a, shape: 'mask' });

  assert.equal(Object.keys(MVP_HEROES).length, 34);
  assert.equal(CODEX_CATALOG.length, 161);
  assert.equal(PLAYABLE_CATALOG.length, 130);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 102);
  assert.equal(STATUS_LIST.length, 12);
  assert.equal(AUTONOMOUS_STATUS_CODEX_LIST.length, 12);
  assert.equal(RULE_STATUS_CODEX_LIST.length, 30);
  assert.equal(STATUS_CODEX_LIST.length, 42);
  const charmEntry = RULE_STATUS_CODEX_LIST.find((e) => e.id === 'rule_charm');
  assert.ok(charmEntry && charmEntry.group === 'control' && charmEntry.name === '魅惑' && /可被净化/.test(charmEntry.dispelText));

  const frontline = Object.values(MVP_HEROES).filter((h) => h.line === 0).length;
  const backline = Object.values(MVP_HEROES).filter((h) => h.line === 1).length;
  assert.equal(frontline, 17);
  assert.equal(backline, 17);

  const run = createRun(1040);
  run.roster.h04B = createHeroState('h04B', 1);
  const s0 = chainEligibleIds(run, 'h04B', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_04B') && !s0.has('sk_l3_04B') && !s0.has('sk_l4_04B'));
  run.roster.h04B.slots = ['sk_l2_04B', null, null, null];
  const s1 = chainEligibleIds(run, 'h04B', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_04B') && s1.has('sk_l3_04B') && !s1.has('sk_l4_04B'));
  run.roster.h04B.slots = ['sk_l2_04B', 'sk_l3_04B', null, null];
  assert.ok(chainEligibleIds(run, 'h04B', PLAYABLE_CATALOG).has('sk_l4_04B'));
});

test('charm interrupts cast, forces basic-only friendly fire (no energy/talentCd reset, isDerived blocks affliction/soul_link recursion), 1v1 backlash, and respects cleanse/immune/disarm', () => {
  const hero = MVP_HEROES.h04B;
  const b = createBattle(1041, {
    teams: [
      [{ hero, col: 4, row: 7, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [
        dummy('e0', 4, 5, 500, 14, 0, 1, 0),
        dummy('e1', 5, 5, 500, 10, 0, 1, 0),
        dummy('e2', 7, 5, 500, 10, 0, 1, 0),
      ],
    ],
  });
  const [h, e0, e1, e2] = b.units;

  // Interrupts active cast when charm is applied
  b.casts.push({
    unitId: e0.id, remain: 2, targetId: h.id,
    choice: { band: 0, slot: 0, order: 0, kind: 'skill', skill: hero.chain[2], label: 'test', reason: 'test' },
  });
  e0.casting = 0;
  b.pendingEffects.push({ unitId: h.id, targetId: e0.id, effect: { type: 'mark', category: 'charm', ticks: 6 } });
  flushEffects(b);
  assert.equal(getStacks(e0, 'charm'), 1);
  assert.equal(b.casts.length, 0, 'charm must interrupt active cast');
  assert.equal(e0.casting, -1);

  // choose() forces basic even when enemy is out of range (e0 range=1, h at dist=2)
  e0.targetId = h.id;
  e0.talentCd = 5;
  e0.energy = 3;
  const choice = choose(b, e0);
  assert.equal(choice?.kind, 'basic');
  assert.match(choice?.reason ?? '', /被魅惑/);

  // Friendly fire hits nearest ally e1 (dist 1) rather than e2, with isDerived=true (no affliction/soul_link recursion), no energy/talentCd reset
  mountStatus(b, e1, 'st_affliction', { sourceId: e1.id });
  mountLegacyMark(b, e1, 'soul_link', 8, e1.id);
  mountLegacyMark(b, e2, 'soul_link', 8, e1.id);
  const e0HpBefore = e0.hp;
  const e1HpBefore = e1.hp;
  const e2HpBefore = e2.hp;
  resolveAction(b, e0, choice, h);
  assert.equal(e1HpBefore - e1.hp, 14, 'nearest ally e1 takes full 14 ATK friendly fire without soul_link split');
  assert.equal(e2.hp, e2HpBefore, 'e2 untouched because isDerived skips soul_link');
  assert.equal(e0.hp, e0HpBefore, 'e0 untouched because isDerived skips st_affliction reflect');
  assert.equal(e0.talentCd, 5, 'charmed basic must not reset talentCd');
  assert.equal(e0.energy, 3, 'charmed basic must not grant energy');
  assert.ok(b.log.some((ev) => ev.type === 'CharmAttack' && ev.unitId === e0.id && ev.targetId === e1.id && ev.data?.friendlyFire));

  // Disarm while charmed returns null from choose()
  mountLegacyMark(b, e0, 'disarm', 4, h.id);
  assert.equal(choose(b, e0), null, 'charmed + disarmed cannot attack');

  // Immune blocks charm
  mountLegacyMark(b, e2, 'immune', 6, e2.id);
  b.pendingEffects.push({ unitId: h.id, targetId: e2.id, effect: { type: 'mark', category: 'charm', ticks: 6 } });
  flushEffects(b);
  assert.equal(getStacks(e2, 'charm'), 0, 'immune must block charm');
  assert.equal(getStacks(e2, 'immune'), 0, 'immune consumed');

  // Cleanse removes charm
  b.pendingEffects.push({ unitId: h.id, targetId: e1.id, effect: { type: 'mark', category: 'charm', ticks: 6 } });
  flushEffects(b);
  assert.equal(getStacks(e1, 'charm'), 1);
  b.pendingEffects.push({ unitId: e2.id, targetId: e1.id, effect: { type: 'cleanse', count: 1 } });
  flushEffects(b);
  assert.equal(getStacks(e1, 'charm'), 0, 'cleanse must remove charm');

  // 1v1 isolated backlash = floor(atk / 2)
  const b1 = createBattle(1042, {
    teams: [
      [{ hero, col: 4, row: 7, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [dummy('solo', 4, 5, 500, 15, 0, 1, 0)],
    ],
  });
  const [hs, solo] = b1.units;
  mountLegacyMark(b1, solo, 'charm', 6, hs.id);
  solo.targetId = hs.id;
  solo.talentCd = 4;
  solo.energy = 2;
  const cSolo = choose(b1, solo);
  assert.equal(cSolo?.kind, 'basic');
  resolveAction(b1, solo, cSolo, hs);
  assert.equal(500 - solo.hp, 7, 'floor(15 / 2) = 7 self backlash');
  assert.equal(solo.talentCd, 4);
  assert.equal(solo.energy, 2);
  assert.ok(b1.log.some((ev) => ev.type === 'CharmAttack' && ev.unitId === solo.id && ev.targetId === solo.id && ev.data?.selfBacklash));
});

test('h04B L2 (untargetable+shield+gauge), L3 (32 vs charmed + charm + vulnerable + enemy gauge +18), and L4 (ring 36 vs charmed + charm + brittle)', () => {
  const hero = MVP_HEROES.h04B;
  const [l2, l3, l4] = hero.chain;
  const b = createBattle(1043, {
    teams: [
      [{ hero, col: 4, row: 7, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [
        dummy('e0', 4, 5, 600, 12, 0, 1, 0),
        dummy('e1', 5, 5, 600, 12, 0, 1, 0),
      ],
    ],
  });
  const [h, e0, e1] = b.units;
  h.energy = 10;

  // L2: 16 dmg + untargetable 4 + shield 20 + self gauge +15
  h.gauge = 10;
  resolveAction(b, h, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2, label: l2.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(600 - e0.hp, 16);
  assert.equal(getStacks(h, 'untargetable'), 1);
  assert.equal(h.shields.reduce((s, sh) => s + sh.amount, 0), 20);
  assert.equal(h.gauge, 25);

  // L3: 22 + 10 bonus vs charmed = 32 dmg + charm 5 + vulnerable 6 + enemy gauge +18
  e0.hp = 600;
  e0.gauge = 10;
  mountLegacyMark(b, e0, 'charm', 4, h.id);
  resolveAction(b, h, { band: 3, slot: 1, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(600 - e0.hp, 32, '22 base + 10 charm bonus = 32');
  assert.equal(getStacks(e0, 'charm'), 1);
  assert.equal(getStacks(e0, 'vulnerable'), 1);
  assert.equal(e0.gauge, 28, 'enemy gauge shifted +18');

  // L4: ring 72/3 = 24 (+12 vs charmed = 36) + charm 5 + brittle 6 (e0 has vulnerable so 36*1.25=45)
  e0.hp = 600;
  e1.hp = 600;
  resolveAction(b, h, { band: 0, slot: 2, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(600 - e0.hp, 45, '(24 + 12) * 1.25 vulnerable = 45');
  assert.equal(600 - e1.hp, 24, 'uncharmed ring target takes 24');
  assert.equal(getStacks(e1, 'charm'), 1, 'charm applied to ring target');
  assert.equal(getStacks(e1, 'brittle'), 1, 'brittle applied to ring target');
});

test('h04B full chain 300-tick rotation hits all 4 skills and is identical across all 6 slot orders', () => {
  const hero = MVP_HEROES.h04B;
  const [l2, l3, l4] = hero.chain;
  const runChain = (slots) => {
    const b = createBattle(1044, {
      teams: [
        [{ hero, col: 4, row: 7, line: 0, skills: [...slots, null], policies: [null, null, null, null] }],
        [
          dummy('e0', 4, 5, 3000, 10, 0, 1, 0),
          dummy('e1', 5, 5, 3000, 10, 0, 1, 0),
        ],
      ],
    });
    const counts = { t04B: 0, sk_l2_04B: 0, sk_l3_04B: 0, sk_l4_04B: 0 };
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
  console.log('H04B_ROTATION_300T', JSON.stringify(base));
  assert.ok(base.t04B > 0, `t04B must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l2_04B > 0, `L2 must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l3_04B > 0, `L3 must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l4_04B > 0, `L4 must cast, got ${JSON.stringify(base)}`);
  for (const perm of perms.slice(1)) {
    assert.deepEqual(runChain(perm), base, 'all 6 slot orders identical');
  }
});

test('h04B 1v1 and 2v2 (with h04A) mirrors are 0:0:30 across all 30 seeds', () => {
  const hero = MVP_HEROES.h04B;
  const ally = MVP_HEROES.h04A;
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
  assert.deepEqual(mirror1, [0, 0, 30], `h04B 1v1 mirror expected 0:0:30, got ${mirror1.join(':')}`);
  assert.deepEqual(mirror2, [0, 0, 30], `h04B 2v2 mirror (with h04A) expected 0:0:30, got ${mirror2.join(':')}`);
});
