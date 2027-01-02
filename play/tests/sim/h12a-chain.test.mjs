import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST, createBattle, describeSkill,
  getStacks, mountLegacyMark, relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { dealDamage, flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
import { cellKey, hexDist } from '../../.test-dist/sim/geometry.js';
import { activeWallKeys } from '../../.test-dist/sim/policy.js';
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

test('h12A full chain literals, describe text, guard/wall badges, visual profile, shop progression, and catalog counts (15/85/54/45/31/6)', () => {
  const hero = MVP_HEROES.h12A;
  assert.equal(hero.id, 'h12A');
  assert.equal(hero.name, '完美工厂·筑壁');
  assert.equal(hero.faction, '派系·伍');
  assert.equal(hero.line, 0);
  assert.equal(hero.hp, 310);
  assert.equal(hero.atk, 11);
  assert.equal(hero.rate, 14);
  assert.equal(hero.range, 1);

  const [l2, l3, l4] = hero.chain;
  assert.equal(hero.talent.id, 't12A');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 8);
  assert.equal(l2.id, 'sk_l2_12A');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 10);
  assert.equal(l3.id, 'sk_l3_12A');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 9);
  assert.equal(l4.id, 'sk_l4_12A');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 18);
  assert.equal(l4.castTime, 2);

  const dTalent = describeSkill(hero.talent);
  const dL2 = describeSkill(l2);
  const dL3 = describeSkill(l3);
  const dL4 = describeSkill(l4);
  assert.match(dTalent, /阻挡地形/);
  assert.match(dTalent, /身后空位筑起持续 12 拍/);
  assert.match(dL2, /坚壁/);
  assert.match(dL2, /25%/);
  assert.match(dL3, /击退 2 格/);
  assert.match(dL3, /16 点撞伤/);
  assert.match(dL3, /4 拍眩晕/);
  assert.match(dL4, /7 格直线上所有敌人/);
  assert.match(dL4, /吟唱 2 拍/);
  assert.match(dL4, /眩晕/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    assert.doesNotMatch(describeSkill(sk), /has_zone|behind_target|nearTarget|zoneKind|zoneSide|self_has_category/);
  }
  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '阻挡地形' && item.kind === 'zone'));
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '坚壁' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '眩晕' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '眩晕' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h12A', 0, 0), { color: 0x5c6e78, shape: 'bastion' });

  assert.equal(Object.keys(MVP_HEROES).length, 34);
  assert.equal(CODEX_CATALOG.length, 161);
  assert.equal(PLAYABLE_CATALOG.length, 130);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 102);
  assert.equal(STATUS_LIST.length, 12);

  const run = createRun(1212);
  run.roster.h12A = createHeroState('h12A', 1);
  const s0 = chainEligibleIds(run, 'h12A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_12A') && !s0.has('sk_l3_12A') && !s0.has('sk_l4_12A'));
  run.roster.h12A.slots = ['sk_l2_12A', null, null, null];
  const s1 = chainEligibleIds(run, 'h12A', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_12A') && s1.has('sk_l3_12A') && !s1.has('sk_l4_12A'));
  run.roster.h12A.slots = ['sk_l2_12A', 'sk_l3_12A', null, null];
  assert.ok(chainEligibleIds(run, 'h12A', PLAYABLE_CATALOG).has('sk_l4_12A'));
});

test('t12A builds wall behind target, skips occupied/out-of-bounds hexes, blocks moveAll, and allows leap over wall', () => {
  const hero = MVP_HEROES.h12A;
  const b = createBattle(1201, {
    teams: [
      [{ hero, col: 4, row: 6, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 1500, 0, 0, 1, 0)],
    ],
  });
  const [h, e] = b.units;
  h.energy = 10;
  resolveAction(b, h, { band: 1, slot: -2, order: 0, kind: 'skill', skill: hero.talent, label: hero.talent.name, reason: 'test' }, e);
  flushEffects(b);
  assert.equal(b.zones.length, 1);
  const wallZone = b.zones[0];
  assert.equal(wallZone.kind, 'wall');
  assert.equal(wallZone.remain, 12);
  assert.ok(wallZone.cells.size >= 1 && wallZone.cells.size <= 3);
  for (const key of wallZone.cells) {
    assert.ok(!b.occ.has(key), 'wall must not spawn on occupied cell');
  }
  // Not visible on same tick
  assert.equal(activeWallKeys(b).size, 0);
  // Advance 1 tick -> wall becomes active
  step(b);
  const activeKeys = activeWallKeys(b);
  assert.equal(activeKeys.size, wallZone.cells.size);

  // Board-edge target with 0 empty cells behind must not create empty wall
  const edge = createBattle(1202, {
    teams: [
      [{ hero, col: 0, row: 6, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [dummy('e_edge', 0, 5, 500, 0, 0, 1, 0), dummy('b1', 1, 4, 500, 0, 0, 1, 0), dummy('b2', 0, 4, 500, 0, 0, 1, 0)],
    ],
  });
  const [he, ee] = edge.units;
  resolveAction(edge, he, { band: 1, slot: -2, order: 0, kind: 'skill', skill: hero.talent, label: hero.talent.name, reason: 'test' }, ee);
  flushEffects(edge);
  for (const z of edge.zones) {
    assert.ok(z.cells.size > 0, 'empty behind_target wall must not be created');
  }

  // moveAll must never move a unit into a wall hex
  const blockerBattle = createBattle(1203, {
    teams: [
      [dummy('m0', 4, 6, 500, 0, 0, 1, 1)],
      [dummy('e_far', 4, 3, 500, 0, 0, 1, 0)],
    ],
  });
  // Block row 5 directly between (4,6) and (4,3)
  blockerBattle.zones.push({
    cells: new Set([cellKey(3, 5), cellKey(4, 5), cellKey(5, 5)]),
    remain: 10, team: 1, kind: 'wall', tick: 0, used: false,
  });
  step(blockerBattle);
  const movedUnit = blockerBattle.units[0];
  assert.ok(!activeWallKeys(blockerBattle).has(cellKey(movedUnit.col, movedUnit.row)), 'unit must not step onto wall hex');

  // h04A leap can jump over wall without landing on a wall hex
  const leapBattle = createBattle(1204, {
    teams: [
      [{ hero: MVP_HEROES.h04A, col: 4, row: 6, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [dummy('e_back', 4, 2, 500, 0, 0, 1, 0)],
    ],
  });
  leapBattle.zones.push({
    cells: new Set([cellKey(3, 4), cellKey(4, 4), cellKey(5, 4)]),
    remain: 10, team: 1, kind: 'wall', tick: 0, used: false,
  });
  leapBattle.tick = 1;
  const [ass, targetBack] = leapBattle.units;
  resolveAction(leapBattle, ass, { band: 1, slot: -2, order: 0, kind: 'skill', skill: MVP_HEROES.h04A.talent, label: '影步切入', reason: 'test' }, targetBack);
  flushEffects(leapBattle);
  assert.ok(hexDist(ass, targetBack) <= 1, 'leap must cross over the wall to reach target');
  assert.ok(!activeWallKeys(leapBattle).has(cellKey(ass.col, ass.row)), 'leap must not land on wall hex');
});

test('wall triggers WallSlam for both h12A L3 and cross-hero push wallSlam skill', () => {
  const h12 = MVP_HEROES.h12A;
  const slamSkill = {
    id: 'syn_cross_slam', name: '重撞投递', band: 1, cd: 7, cost: 2,
    shape: 'single', target: { side: 'enemy', pick: 'stable', limit: 1 },
    when: { type: 'always' },
    effects: [{ type: 'damage', dmg: 20 }, { type: 'displace', n: 1, dir: 'push', wallSlam: { dmg: 14, stunTicks: 4, markCategory: 'waybill', markTicks: 6 } }],
  };
  const b = createBattle(1205, {
    teams: [
      [
        { hero: h12, col: 4, row: 6, line: 0, skills: [h12.chain[0], h12.chain[1], h12.chain[2], null], policies: [null, null, null, null] },
      ],
      [dummy('e0', 4, 5, 1000, 0, 0, 1, 0)],
    ],
  });
  const [u12, e] = b.units;
  // Build real behind_target wall from (4,6) -> (4,5): (3,4), (4,4), (3,5)
  b.zones.push({
    cells: new Set([cellKey(3, 4), cellKey(4, 4), cellKey(3, 5)]),
    remain: 12, team: 0, kind: 'wall', tick: 0, used: false,
  });
  b.tick = 1;
  const hpBefore = e.hp;
  // h12A L3 pushes e into wall -> 22 + 16 = 38 + stun 4
  resolveAction(b, u12, { band: 3, slot: 1, order: 0, kind: 'skill', skill: h12.chain[1], label: '压壁重撞', reason: 'test' }, e);
  flushEffects(b);
  assert.equal(hpBefore - e.hp, 38, 'L3 slam into wall must deal 22 + 16 = 38');
  assert.ok(getStacks(e, 'stun') >= 1, 'L3 wall slam must stun');
  assert.ok(b.log.some((ev) => ev.type === 'WallSlam' && ev.data?.blockedBy === 'wall'));

  // Cross-hero: ally push slams e into h12A's wall -> waybill + stun
  const bCross = createBattle(1207, {
    teams: [
      [{ hero: MVP_HEROES.h04A, col: 4, row: 6, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 1000, 0, 0, 1, 0)],
    ],
  });
  bCross.zones.push({
    cells: new Set([cellKey(3, 4), cellKey(4, 4), cellKey(3, 5)]),
    remain: 12, team: 0, kind: 'wall', tick: 0, used: false,
  });
  bCross.tick = 1;
  const [uSlam, ec] = bCross.units;
  const hpBefore2 = ec.hp;
  resolveAction(bCross, uSlam, { band: 2, slot: -2, order: 0, kind: 'skill', skill: slamSkill, label: '重撞投递', reason: 'test' }, ec);
  flushEffects(bCross);
  assert.ok(bCross.log.some((ev) => ev.type === 'WallSlam' && ev.data?.blockedBy === 'wall'), 'cross-hero must slam into h12A wall');
  assert.ok(hpBefore2 - ec.hp > 18, 'cross-hero slam into h12A wall must deal bonus slam damage');
  assert.ok(getStacks(ec, 'waybill') >= 1, 'wall slam must apply waybill');
});

test('guard reduces direct and pierceShield damage by 25%, ignores reflect, and is strippable by h07A L3', () => {
  const b = createBattle(1206, {
    teams: [
      [dummy('atk', 4, 6, 800, 0, 0, 1, 0)],
      [dummy('def', 4, 5, 800, 0, 0, 1, 0)],
    ],
  });
  const [atk, def] = b.units;
  mountLegacyMark(b, def, 'guard', 8, def.id);
  const direct = dealDamage(b, atk, def, 40, false, false, false, false);
  assert.equal(direct, 30, 'guard must cut 40 direct damage to 30');
  const pierced = dealDamage(b, atk, def, 40, false, false, false, true);
  assert.equal(pierced, 30, 'guard must also reduce pierceShield damage');
  const reflected = dealDamage(b, atk, def, 20, true, false, false, false);
  assert.equal(reflected, 20, 'guard must not reduce reflect damage');

  // Strippable by h07A L3
  const h07L3 = MVP_HEROES.h07A.chain[1];
  resolveAction(b, atk, { band: 3, slot: 0, order: 0, kind: 'skill', skill: h07L3, label: '逆向拆解', reason: 'test' }, def);
  flushEffects(b);
  assert.equal(getStacks(def, 'guard'), 0, 'guard must be strippable by h07A L3');
});

test('h12A 300-tick golden rotation uses all 4 skills cleanly and is identical across slot orders', () => {
  const hero = MVP_HEROES.h12A;
  const [l2, l3, l4] = hero.chain;
  const perms = [
    [l2, l3, l4, null],
    [l2, l4, l3, null],
    [l3, l2, l4, null],
    [l3, l4, l2, null],
    [l4, l2, l3, null],
    [l4, l3, l2, null],
  ];
  const counts = [];
  for (const skills of perms) {
    const b = createBattle(1210, {
      teams: [
        [{ hero, col: 4, row: 6, line: 0, skills, policies: [null, null, null, null] }],
        [dummy('tank', 4, 5, 5000, 0, 0, 1, 0), dummy('back', 4, 2, 5000, 0, 1, 3, 0)],
      ],
    });
    for (let t = 0; t < 300 && !b.ended; t++) step(b);
    const casts = b.metrics[0].castsBySkill;
    counts.push({
      t12A: casts.t12A ?? 0,
      l2: casts.sk_l2_12A ?? 0,
      l3: casts.sk_l3_12A ?? 0,
      l4: casts.sk_l4_12A ?? 0,
    });
  }
  const base = counts[0];
  console.log('H12A_ROTATION_300T', JSON.stringify(base));
  assert.ok(base.t12A >= 4 && base.l2 >= 4 && base.l3 >= 3 && base.l4 >= 3, `rotation starved: ${JSON.stringify(base)}`);
  for (const c of counts.slice(1)) {
    assert.deepEqual(c, base, 'distinct bands must make rotation invariant to slot order');
  }
});

test('h12A 1v1 and 2v2 mirrors are exact 0:0:30 draws', () => {
  const hero = MVP_HEROES.h12A;
  const fullSkills = [hero.chain[0], hero.chain[1], hero.chain[2], null];
  const res1 = { 0: 0, 1: 0, 2: 0 };
  const res2 = { 0: 0, 1: 0, 2: 0 };
  for (const seed of SEEDS) {
    const b1 = runBattle(seed, {
      teams: [
        [{ hero, col: 4, row: 7, line: 0, skills: fullSkills, policies: [null, null, null, null] }],
        [{ hero, col: 4, row: 4, line: 0, skills: fullSkills, policies: [null, null, null, null] }],
      ],
    });
    res1[b1.winner]++;

    const b2 = runBattle(seed, {
      teams: [
        [
          { hero, col: 3, row: 7, line: 0, skills: fullSkills, policies: [null, null, null, null] },
          { hero: MVP_HEROES.h04A, col: 5, row: 7, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] },
        ],
        [
          { hero, col: 5, row: 4, line: 0, skills: fullSkills, policies: [null, null, null, null] },
          { hero: MVP_HEROES.h04A, col: 3, row: 4, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] },
        ],
      ],
    });
    res2[b2.winner]++;
  }
  console.log('H12A_MIRRORS', JSON.stringify({ mirror1v1: res1, mirror2v2: res2 }));
  assert.deepEqual(res1, { 0: 0, 1: 0, 2: 30 });
  assert.deepEqual(res2, { 0: 0, 1: 0, 2: 30 });
});
