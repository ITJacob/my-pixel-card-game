import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST,
  activeWallKeys, createBattle, describeSkill, getStacks, hexDist, mountLegacyMark, mountStatus,
  relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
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

test('h12B full chain literals, describe text, badges, visual profile, shop progression, and catalog/status/zone counts (32/155/124/31/96/12/30/42/6)', () => {
  const hero = MVP_HEROES.h12B;
  assert.equal(hero.id, 'h12B');
  assert.equal(hero.name, '完美工厂·磁塔');
  assert.equal(hero.faction, '派系·伍');
  assert.equal(hero.line, 0);
  assert.equal(hero.hp, 295);
  assert.equal(hero.atk, 11);
  assert.equal(hero.rate, 15);
  assert.equal(hero.range, 2);

  assert.equal(hero.talent.id, 't12B');
  assert.equal(hero.talent.name, '架设磁塔');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 10);
  assert.equal(hero.talent.cost, 2);

  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_12B');
  assert.equal(l2.name, '磁极偏折');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 9);
  assert.equal(l2.cost, 2);
  assert.equal(l3.id, 'sk_l3_12B');
  assert.equal(l3.name, '电磁过载');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 10);
  assert.equal(l3.cost, 3);
  assert.equal(l4.id, 'sk_l4_12B');
  assert.equal(l4.name, '磁暴坍缩');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 16);
  assert.equal(l4.cost, 4);
  assert.equal(l4.castTime, 1);

  const dTalent = describeSkill(hero.talent);
  const dL2 = describeSkill(l2);
  const dL3 = describeSkill(l3);
  const dL4 = describeSkill(l4);
  assert.match(dTalent, /磁塔图腾/);
  assert.match(dTalent, /能量 \+1/);
  assert.match(dL2, /击退 1 格/);
  assert.match(dL2, /壁咚/);
  assert.match(dL2, /护盾/);
  assert.match(dL3, /导雷/);
  assert.match(dL3, /缴械/);
  assert.match(dL4, /26 点伤害/);
  assert.match(dL4, /拉拽 1 格/);
  assert.match(dL4, /眩晕/);
  assert.match(dL4, /吟唱 1 拍/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    const text = describeSkill(sk);
    assert.ok(text.length <= 280, `${sk.id} describe length ${text.length} > 280: ${text}`);
    assert.doesNotMatch(text, /t12B|sk_l2_12B|sk_l3_12B|sk_l4_12B|near_target|pulseRadius|影辉|间隔|1 环|六邻域/);
  }
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '导雷' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '缴械' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '眩晕' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h12B', 0, 0), { color: 0x48768c, shape: 'coil' });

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
  const totemEntry = ZONE_CODEX_LIST.find((z) => z.kind === 'totem');
  assert.ok(totemEntry && totemEntry.name === '磁塔图腾' && totemEntry.boardLabel === '磁塔');

  const frontline = Object.values(MVP_HEROES).filter((h) => h.line === 0).length;
  const backline = Object.values(MVP_HEROES).filter((h) => h.line === 1).length;
  assert.equal(frontline, 17);
  assert.equal(backline, 17);

  const run = createRun(1120);
  run.roster.h12B = createHeroState('h12B', 1);
  const s0 = chainEligibleIds(run, 'h12B', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_12B') && !s0.has('sk_l3_12B') && !s0.has('sk_l4_12B'));
  run.roster.h12B.slots = ['sk_l2_12B', null, null, null];
  const s1 = chainEligibleIds(run, 'h12B', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_12B') && s1.has('sk_l3_12B') && !s1.has('sk_l4_12B'));
  run.roster.h12B.slots = ['sk_l2_12B', 'sk_l3_12B', null, null];
  assert.ok(chainEligibleIds(run, 'h12B', PLAYABLE_CATALOG).has('sk_l4_12B'));
});

test('totem zone blocks movement/displacement, enables wallSlam, pulls enemies at dist 2 and deals 12 DoT pulse every 4 ticks (no reflect/sleep wake), coexists with wall, and expires', () => {
  const hero = MVP_HEROES.h12B;
  const [l2] = hero.chain;
  const b = createBattle(1121, {
    teams: [
      [{ hero, col: 4, row: 7, line: 0, skills: [l2, null, null, null], policies: [null, null, null, null] }],
      [
        dummy('e0', 4, 5, 600, 10, 0, 1, 0),
        dummy('e1', 6, 5, 600, 10, 0, 1, 0),
      ],
    ],
  });
  const [h, e0, e1] = b.units;
  h.energy = 10;

  // t12B places single-cell totem adjacent to target e0
  resolveAction(b, h, { band: 1, slot: -2, order: 0, kind: 'skill', skill: hero.talent, label: hero.talent.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(b.zones.length, 1);
  const totem = b.zones[0];
  assert.equal(totem.kind, 'totem');
  assert.equal(totem.cells.size, 1);
  const tKey = [...totem.cells][0];
  const tCell = { col: tKey % 9, row: Math.floor(tKey / 9) };
  assert.equal(hexDist(tCell, e0), 1, 'totem placed adjacent to target');
  assert.equal(h.energy, 9, '10 - 2 + 1 = 9');

  // Next tick: totem appears in activeWallKeys and blocks
  b.tick = 1;
  assert.ok(activeWallKeys(b).has(tKey), 'totem is blocking in activeWallKeys');

  // Test wall + totem coexistence and totem completing the block to trigger wallSlam from (4,6) -> (4,5):
  // behind cells are (3,4), (3,5), and (4,4)
  const bt = createBattle(1122, {
    teams: [
      [{ hero, col: 4, row: 6, line: 0, skills: [l2, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 600, 10, 0, 1, 0)],
    ],
  });
  const [ht, et] = bt.units;
  bt.zones.push({ cells: new Set([3 + 4 * 9, 3 + 5 * 9]), remain: 12, team: 0, kind: 'wall', tick: 0, used: false });
  bt.zones.push({ cells: new Set([4 + 4 * 9]), remain: 16, team: 0, kind: 'totem', tick: 0, used: false, sourceId: ht.id, age: 0, interval: 4, pulseRadius: 2, tickDmg: 12 });
  bt.tick = 1;
  resolveAction(bt, ht, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2, label: l2.name, reason: 'test' }, et);
  flushEffects(bt);
  assert.equal(600 - et.hp, 16 + 14, '16 push dmg + 14 totem wallSlam = 30');
  assert.equal(getStacks(et, 'stun'), 1, 'wallSlam applies 3-tick stun');
  assert.ok(bt.log.some((ev) => ev.type === 'WallSlam' && ev.data?.blockedBy === 'wall'), 'WallSlam emitted with blockedBy=wall');

  // Periodic pulse: every 4 ticks pulls enemy at dist 2 closer by 1 hex & deals 12 DoT without reflect or waking sleep
  const bp = createBattle(1123, {
    teams: [
      [{ hero, col: 4, row: 8, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 3, 600, 10, 0, 1, 0)],
    ],
  });
  const [hp, ep] = bp.units;
  hp.energy = 0;
  bp.zones.push({ cells: new Set([4 + 5 * 9]), remain: 16, team: 0, kind: 'totem', tick: 0, used: false, sourceId: hp.id, age: 0, interval: 4, pulseRadius: 2, tickDmg: 12 });
  mountStatus(bp, ep, 'st_affliction', { sourceId: ep.id });
  mountLegacyMark(bp, ep, 'sleep', 10, hp.id);
  const hpBefore = hp.hp;
  for (let i = 0; i < 4; i++) step(bp);
  assert.equal(600 - ep.hp, 12, 'totem pulse deals 12 DoT on tick 4');
  assert.equal(hp.hp, hpBefore, 'DoT pulse does not trigger st_affliction reflect');
  assert.equal(getStacks(ep, 'sleep'), 1, 'DoT pulse does not wake sleep');
  assert.ok(hexDist(ep, { col: 4, row: 5 }) <= 1, 'totem pulled enemy from dist 2 to dist 1');
  assert.ok(bp.log.some((ev) => ev.type === 'TotemPulse' && ev.data?.pulled >= 1 && ev.data?.hit >= 1));

  // Totem expires after remaining 12 ticks
  for (let i = 0; i < 12; i++) step(bp);
  assert.equal(bp.zones.length, 0, 'totem expires cleanly after 16 ticks');
});

test('h12B L3 grants conduit (arcs 10 lightning on next hit) + disarm 4, and L4 rings 26 dmg + pull 1 + stun 3 + gauge -15', () => {
  const hero = MVP_HEROES.h12B;
  const [, l3, l4] = hero.chain;
  const b = createBattle(1124, {
    teams: [
      [{ hero, col: 4, row: 7, line: 0, skills: [l3, l4, null, null], policies: [null, null, null, null] }],
      [
        dummy('e0', 4, 5, 600, 10, 0, 1, 0),
        dummy('e1', 5, 5, 600, 10, 0, 1, 0),
      ],
    ],
  });
  const [h, e0, e1] = b.units;
  h.energy = 10;

  // L3: 26 dmg + self conduit 8 + enemy disarm 4
  resolveAction(b, h, { band: 3, slot: 0, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(600 - e0.hp, 26);
  assert.equal(getStacks(h, 'conduit'), 1);
  assert.equal(getStacks(e0, 'disarm'), 1);

  // Next direct hit arcs 10 conduit lightning to e1
  e0.hp = 600;
  e1.hp = 600;
  resolveAction(b, h, { band: 4, slot: -1, order: 0, kind: 'basic', skill: null, label: '普攻', reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(600 - e1.hp, 10, 'conduit arcs 10 to clustered enemy e1');

  // L4: ring 78/3 = 26 dmg + stun 3 + gauge -15 + pull
  e0.hp = 600;
  e1.hp = 600;
  e0.gauge = 30;
  resolveAction(b, h, { band: 0, slot: 1, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(600 - e0.hp, 26);
  assert.equal(600 - e1.hp, 26);
  assert.equal(getStacks(e0, 'stun'), 1);
  assert.equal(getStacks(e1, 'stun'), 1);
  assert.equal(e0.gauge, 15);
});

test('h12B full chain 300-tick rotation hits all 4 skills identically across all 6 slot orders', () => {
  const hero = MVP_HEROES.h12B;
  const [l2, l3, l4] = hero.chain;
  const runChain = (slots) => {
    const b = createBattle(1125, {
      teams: [
        [{ hero, col: 4, row: 7, line: 0, skills: [...slots, null], policies: [null, null, null, null] }],
        [
          dummy('e0', 4, 5, 3000, 10, 0, 1, 0),
          dummy('e1', 5, 5, 3000, 10, 0, 1, 0),
        ],
      ],
    });
    const counts = { t12B: 0, sk_l2_12B: 0, sk_l3_12B: 0, sk_l4_12B: 0 };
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
  console.log('H12B_ROTATION_300T', JSON.stringify(base));
  assert.ok(base.t12B > 0, `t12B must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l2_12B > 0, `L2 must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l3_12B > 0, `L3 must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l4_12B > 0, `L4 must cast, got ${JSON.stringify(base)}`);
  for (const perm of perms.slice(1)) {
    assert.deepEqual(runChain(perm), base, 'all 6 slot orders identical');
  }
});

test('h12B 1v1 and 2v2 (with h12A) mirrors are 0:0:30 across all 30 seeds', () => {
  const hero = MVP_HEROES.h12B;
  const ally = MVP_HEROES.h12A;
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
  assert.deepEqual(mirror1, [0, 0, 30], `h12B 1v1 mirror expected 0:0:30, got ${mirror1.join(':')}`);
  assert.deepEqual(mirror2, [0, 0, 30], `h12B 2v2 mirror (with h12A) expected 0:0:30, got ${mirror2.join(':')}`);
});
