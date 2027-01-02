import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, STATUS_LIST, choose, createBattle, describeSkill, evalWhen,
  mountLegacyMark, runToEnd, step,
} from '../../.test-dist/sim/index.js';
import { resolveAction } from '../../.test-dist/sim/effects.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';

function dummy(id, col, row, hp = 500, atk = 0, line = 0, skills = [null, null, null, null]) {
  return {
    hero: {
      id, name: id, hp, atk, rate: 15, range: 1, line,
      talent: { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills, policies: [null, null, null, null],
  };
}

test('h15A full chain literals, describe text, and catalog counts (67/36/27/31/26)', () => {
  const hero = MVP_HEROES.h15A;
  assert.equal(hero.talent.id, 't15A');
  assert.equal(hero.talent.cost, 2);
  assert.deepEqual(hero.talent.when, { type: 'self_category_below', category: 'root', maxStacks: 1 });
  assert.deepEqual(hero.talent.effects, [
    { type: 'mount_status', statusId: 'st_root' },
    { type: 'shield', amount: 18, ticks: 10 },
  ]);

  assert.equal(hero.chain.length, 3);
  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_15A');
  assert.equal(l2.name, '根墙引火');
  assert.equal(l2.chainLevel, 'L2');
  assert.equal(l2.prerequisite, 't15A');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 12);
  assert.equal(l2.cost, 2);
  assert.equal(l2.radius, 2);
  assert.equal(l3.id, 'sk_l3_15A');
  assert.equal(l3.name, '沃土生根');
  assert.equal(l3.chainLevel, 'L3');
  assert.equal(l3.prerequisite, 'sk_l2_15A');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 12);
  assert.equal(l3.radius, 1);
  assert.equal(l4.id, 'sk_l4_15A');
  assert.equal(l4.name, '磐石盾撞');
  assert.equal(l4.chainLevel, 'L4');
  assert.equal(l4.prerequisite, 'sk_l3_15A');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 20);

  assert.match(describeSkill(hero.talent), /18 点护盾/);
  assert.match(describeSkill(l2), /嘲讽.*8 拍/);
  assert.match(describeSkill(l2), /打断吟唱/);
  assert.match(describeSkill(l2), /22 点护盾/);
  assert.match(describeSkill(l3), /13 点伤害.*嘲讽.*10/);
  assert.match(describeSkill(l3), /庇护格域/);
  assert.match(describeSkill(l3), /每 4 拍/);
  assert.match(describeSkill(l4), /自身护盾至少达到 20 点/);
  assert.match(describeSkill(l4), /100%/);
  assert.match(describeSkill(l4), /眩晕.*4 拍/);

  assert.equal(CODEX_CATALOG.length, 149);
  assert.equal(PLAYABLE_CATALOG.length, 118);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(STATUS_LIST.length, 12);

  // Shop visibility progression
  const run = createRun(123);
  run.roster.h15A = createHeroState('h15A', 0);
  const s0 = chainEligibleIds(run, 'h15A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_15A') && !s0.has('sk_l3_15A') && !s0.has('sk_l4_15A'));
  run.roster.h15A.slots = ['sk_l2_15A', null, null, null];
  const s1 = chainEligibleIds(run, 'h15A', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_15A') && s1.has('sk_l3_15A') && !s1.has('sk_l4_15A'));
  run.roster.h15A.slots = ['sk_l2_15A', 'sk_l3_15A', null, null];
  const s2 = chainEligibleIds(run, 'h15A', PLAYABLE_CATALOG);
  assert.ok(s2.has('sk_l4_15A'));
});

test('taunt interrupts active cast, forces target lock and basic attack only, and clears on taunter death', () => {
  const casterSkill = {
    id: 'test_taunt_cast', name: '慢吟唱', cd: 1, cost: 0, band: 0, castTime: 2,
    when: { type: 'always' }, shape: 'single', target: { side: 'enemy', limit: 1 },
    effects: [{ type: 'damage', dmg: 10 }],
  };
  const battle = createBattle(7, {
    teams: [
      [{ hero: MVP_HEROES.h15A, col: 4, row: 6, line: 0, skills: [MVP_HEROES.h15A.chain[0], null, null, null], policies: [null, null, null, null] }],
      [
        dummy('front', 4, 5, 400, 5, 0),
        {
          hero: {
            id: 'chan', name: 'chan', hp: 400, atk: 5, rate: 15, range: 3, line: 1,
            talent: casterSkill,
          },
          col: 4, row: 4, line: 1, skills: [null, null, null, null], policies: [null, null, null, null],
        },
      ],
    ],
  });
  const taunter = battle.units[0];
  const chan = battle.units[2];
  chan.targetId = taunter.id;
  battle.casts.push({
    unitId: chan.id, targetId: taunter.id, remain: 2, startedTick: 0,
    choice: { band: 0, slot: -2, order: 0, kind: 'skill', skill: casterSkill, label: '慢吟唱', reason: '测试' },
  });
  chan.casting = -2;
  taunter.targetId = chan.id;
  const l2 = MVP_HEROES.h15A.chain[0];
  // Trigger L2 directly via resolveAction + boundary step
  resolveAction(battle, taunter, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2, label: l2.name, reason: '测试' }, chan);
  step(battle);

  assert.ok(battle.castVoid >= 1, 'taunt must void active cast');
  assert.ok(battle.log.some((e) => e.type === 'CastVoided' && e.unitId === chan.id && e.reason === '被嘲讽打断'));
  assert.equal(chan.casting, -1);
  assert.equal(chan.targetId, taunter.id);
  const tauntedChoice = choose(battle, chan);
  assert.equal(tauntedChoice?.kind, 'basic', 'taunted unit must only use basic attack');
  assert.match(tauntedChoice?.reason ?? '', /被嘲讽强制普攻/);

  // Killing taunter immediately clears taunt and unlocks skill choice again
  taunter.alive = false;
  taunter.hp = 0;
  const otherAlly = { ...taunter, id: 'other_ally', alive: true, hp: 200, col: 3, row: 6 };
  battle.units.push(otherAlly);
  chan.targetId = otherAlly.id;
  chan.talentCd = 0;
  chan.energy = 10;
  const freeChoice = choose(battle, chan);
  assert.equal(freeChoice?.kind, 'skill', 'taunt must clear immediately when taunter dies');
});

test('self_has_shield(min:20) gates L4 against bare 18 shield and triggers on 28/24 shield with 100% shield slam + stun', () => {
  const l4 = MVP_HEROES.h15A.chain[2];
  const battle = createBattle(11, {
    teams: [
      [{ hero: MVP_HEROES.h15A, col: 4, row: 6, line: 0, skills: [l4, null, null, null], policies: [null, null, null, null] }],
      [dummy('target', 4, 5, 500, 0, 0)],
    ],
  });
  const tank = battle.units[0];
  const target = battle.units[1];
  tank.targetId = target.id;
  tank.shields = [{ amount: 18, remain: 10 }];
  tank.shieldSnapshot = 18;
  assert.equal(evalWhen(battle, tank, l4.when), false, 'bare talent 18 shield must not trigger min:20 L4');

  // Ally shield (24) crosses threshold -> 20 + 24 = 44 dmg + 4-tick stun
  tank.shields = [{ amount: 24, remain: 8 }];
  tank.shieldSnapshot = 24;
  assert.equal(evalWhen(battle, tank, l4.when), true);
  const hpBefore = target.hp;
  resolveAction(battle, tank, { band: 0, slot: 0, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: '测试' }, target);
  assert.equal(hpBefore - target.hp, 44, 'shield slam deals 20 + 100% * 24 = 44');
  step(battle);
  assert.ok(target.statuses.some((s) => s.category === 'stun' && s.remain > 0), 'shield slam mounts stun');
});

test('h15A L3 deals 13 base and 23 with taunt bonus, lays sanctuary zone on self, and skips L2 without going dead', () => {
  const l3 = MVP_HEROES.h15A.chain[1];
  const battle = createBattle(19, {
    teams: [
      [{ hero: MVP_HEROES.h15A, col: 4, row: 6, line: 0, skills: [l3, null, null, null], policies: [null, null, null, null] }],
      [dummy('plain', 4, 5, 400, 0, 0), dummy('taunted', 5, 5, 400, 0, 0)],
    ],
  });
  const tank = battle.units[0];
  const plain = battle.units[1];
  const taunted = battle.units[2];
  tank.targetId = plain.id;
  mountLegacyMark(battle, taunted, 'taunt', 8, tank.id);
  resolveAction(battle, tank, { band: 3, slot: 0, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: '测试' }, plain);
  assert.equal(400 - plain.hp, 13);
  assert.equal(400 - taunted.hp, 23);
  step(battle);
  assert.ok(battle.zones.some((z) => z.kind === 'sanctuary' && z.team === 0), 'L3 creates ally sanctuary zone');

  // Run full battle with L3 only (no L2) -> L3 casts > 0
  const solo = createBattle(23, {
    teams: [
      [{ hero: MVP_HEROES.h15A, col: 4, row: 6, line: 0, skills: [l3, null, null, null], policies: [null, null, null, null] }],
      [dummy('bag', 4, 5, 250, 0, 0)],
    ],
  });
  const end = runToEnd(solo);
  assert.ok((end.metrics[0].castsBySkill.sk_l3_15A ?? 0) > 0, 'L3 works without L2');
});

test('h15A full chain rotates all four cards cleanly and is invariant to equip slot order', () => {
  const [l2, l3, l4] = MVP_HEROES.h15A.chain;
  const runOrder = (skills) => {
    const b = createBattle(31, {
      teams: [
        [{ hero: MVP_HEROES.h15A, col: 4, row: 6, line: 0, skills: [...skills, null], policies: [null, null, null, null] }],
        [dummy('bag', 4, 5, 600, 0, 0)],
      ],
    });
    for (let t = 0; t < 80 && !b.ended; t++) step(b);
    return b.metrics[0].castsBySkill;
  };
  const a = runOrder([l2, l3, l4]);
  const b = runOrder([l4, l3, l2]);
  assert.deepEqual(a, b, 'distinct bands 1/2/3/0 make full chain invariant to slot order');
  for (const id of ['t15A', 'sk_l2_15A', 'sk_l3_15A', 'sk_l4_15A']) {
    assert.ok((a[id] ?? 0) >= 1, `${id} should cast at least once in 80 ticks`);
  }
});
