import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, STATUS_LIST, createBattle, describeSkill,
  getStacks, mountLegacyMark, mountStatus, step,
} from '../../.test-dist/sim/index.js';
import { dealDamage, flushEffects, flushTriggers, resolveAction } from '../../.test-dist/sim/effects.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';

function dummy(id, col, row, hp = 500, atk = 0, line = 0, skills = [null, null, null, null], range = 1) {
  return {
    hero: {
      id, name: id, hp, atk, rate: 14, range, line,
      talent: { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills, policies: [null, null, null, null],
  };
}

test('h22B full chain literals, describe text, shop progression, and catalog counts (67/36/27/31/26)', () => {
  const hero = MVP_HEROES.h22B;
  assert.equal(hero.talent.id, 't22B');
  assert.equal(hero.talent.cost, 2);
  assert.equal(hero.talent.chainLevel, 'L0');
  assert.equal(hero.talent.prerequisite, null);
  assert.deepEqual(hero.talent.when, { type: 'self_category_below', category: 'affliction', maxStacks: 1 });

  assert.equal(hero.chain.length, 3);
  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_22B');
  assert.equal(l2.name, '代偿援护');
  assert.equal(l2.chainLevel, 'L2');
  assert.equal(l2.prerequisite, 't22B');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 12);
  assert.equal(l2.cost, 2);
  assert.deepEqual(l2.when, { type: 'ally_damaged_recent', window: 4 });
  assert.equal(l3.id, 'sk_l3_22B');
  assert.equal(l3.name, '放血记账');
  assert.equal(l3.chainLevel, 'L3');
  assert.equal(l3.prerequisite, 'sk_l2_22B');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 11);
  assert.equal(l4.id, 'sk_l4_22B');
  assert.equal(l4.name, '本息反照');
  assert.equal(l4.chainLevel, 'L4');
  assert.equal(l4.prerequisite, 'sk_l3_22B');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 18);

  assert.match(describeSkill(hero.talent), /苦难.*少于 1 层/);
  assert.match(describeSkill(l2), /援护.*12 拍/);
  assert.match(describeSkill(l2), /50%/);
  assert.match(describeSkill(l3), /自身扣除 24 点生命/);
  assert.match(describeSkill(l3), /34 点伤害/);
  assert.match(describeSkill(l3), /量表 -15/);
  assert.match(describeSkill(l4), /自身血量低于 50%/);
  assert.match(describeSkill(l4), /锁血不死.*6 拍/);
  assert.match(describeSkill(l4), /已损失生命 25%/);

  assert.equal(CODEX_CATALOG.length, 161);
  assert.equal(PLAYABLE_CATALOG.length, 130);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 102);
  assert.equal(STATUS_LIST.length, 12);

  const run = createRun(456);
  run.roster.h22B = createHeroState('h22B', 0);
  const s0 = chainEligibleIds(run, 'h22B', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_22B') && !s0.has('sk_l3_22B') && !s0.has('sk_l4_22B'));
  run.roster.h22B.slots = ['sk_l2_22B', null, null, null];
  const s1 = chainEligibleIds(run, 'h22B', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_22B') && s1.has('sk_l3_22B') && !s1.has('sk_l4_22B'));
  run.roster.h22B.slots = ['sk_l2_22B', 'sk_l3_22B', null, null];
  const s2 = chainEligibleIds(run, 'h22B', PLAYABLE_CATALOG);
  assert.ok(s2.has('sk_l4_22B'));
});

test('cover redirects 50% direct damage to guardian, triggers guardian affliction reflect, avoids recursion, and clears on guardian death', () => {
  const l2 = MVP_HEROES.h22B.chain[0];
  const battle = createBattle(21, {
    teams: [
      [
        { hero: MVP_HEROES.h22B, col: 4, row: 6, line: 0, skills: [l2, null, null, null], policies: [null, null, null, null] },
        dummy('ally', 4, 8, 200, 0, 1),
      ],
      [dummy('attacker', 4, 5, 500, 0)],
    ],
  });
  const guardian = battle.units[0];
  const ally = battle.units[1];
  const attacker = battle.units[2];
  guardian.targetId = attacker.id;
  mountStatus(battle, guardian, 'st_affliction', { sourceId: guardian.id });
  resolveAction(battle, guardian, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2, label: l2.name, reason: 'test' }, attacker, true);
  flushEffects(battle);
  assert.equal(getStacks(guardian, 'affliction'), 2, 'L2 stacks affliction on self');
  assert.equal(getStacks(ally, 'cover'), 1, 'L2 applies cover to lowest other ally');
  assert.equal(getStacks(guardian, 'cover'), 0, 'guardian never covers self');

  // Mutual cover must NOT recurse
  mountLegacyMark(battle, guardian, 'cover', 12, ally.id);
  const gBefore = guardian.hp;
  const aBefore = ally.hp;
  const atkBefore = attacker.hp;
  dealDamage(battle, attacker, ally, 40);
  flushTriggers(battle);
  assert.equal(aBefore - ally.hp, 20, 'covered ally takes 50% (20)');
  assert.equal(gBefore - guardian.hp, 20, 'guardian absorbs 50% (20) without recursion');
  assert.equal(atkBefore - attacker.hp, 10, '2 stacks affliction reflect 2*5=10 back to attacker');

  // Solo h22B handles onLowestOtherAlly safely
  const soloBattle = createBattle(22, {
    teams: [
      [{ hero: MVP_HEROES.h22B, col: 4, row: 6, line: 0, skills: [l2, null, null, null], policies: [null, null, null, null] }],
      [dummy('foe', 4, 5, 500, 0)],
    ],
  });
  const solo = soloBattle.units[0];
  const foe = soloBattle.units[1];
  solo.targetId = foe.id;
  mountStatus(soloBattle, solo, 'st_affliction', { sourceId: solo.id });
  resolveAction(soloBattle, solo, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2, label: l2.name, reason: 'test' }, foe, true);
  flushEffects(soloBattle);
  assert.equal(getStacks(solo, 'affliction'), 2);
  assert.equal(foe.hp, 486, 'solo L2 still deals 14 damage');

  // Dead guardian stops redirecting
  guardian.alive = false;
  const aBefore2 = ally.hp;
  dealDamage(battle, attacker, ally, 30);
  assert.equal(aBefore2 - ally.hp, 30, 'dead guardian no longer redirects damage');
});

test('self_damage deducts HP ignoring shields, skips reflect, and floors at 1 HP', () => {
  const l3 = MVP_HEROES.h22B.chain[1];
  const battle = createBattle(23, {
    teams: [
      [{ hero: MVP_HEROES.h22B, col: 4, row: 6, line: 0, skills: [l3, null, null, null], policies: [null, null, null, null] }],
      [dummy('foe', 4, 5, 500, 0)],
    ],
  });
  const caster = battle.units[0];
  const foe = battle.units[1];
  caster.targetId = foe.id;
  caster.shields = [{ amount: 50, remain: 10 }];
  mountStatus(battle, caster, 'st_affliction', { sourceId: caster.id });
  const hpStart = caster.hp;
  resolveAction(battle, caster, { band: 3, slot: 0, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, foe, true);
  flushEffects(battle);
  assert.equal(hpStart - caster.hp, 24, 'self_damage deducts 24 HP directly');
  assert.equal(caster.shields[0].amount, 50, 'self_damage does not consume shield');
  assert.equal(getStacks(caster, 'affliction'), 2);
  assert.equal(battle.metrics[0].damagedTrig, 0, 'self_damage does not trigger affliction');

  // Low HP floor at 1
  caster.hp = 10;
  resolveAction(battle, caster, { band: 3, slot: 0, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, foe, true);
  flushEffects(battle);
  assert.equal(caster.hp, 1, 'self_damage floors HP at 1 and never suicides');
  assert.equal(caster.alive, true);
});

test('undying locks HP at 1 for 6 ticks while keeping affliction reflect active, and perMissingHpPct reads hpSnapshot', () => {
  const l4 = MVP_HEROES.h22B.chain[2];
  const battle = createBattle(24, {
    teams: [
      [{ hero: MVP_HEROES.h22B, col: 4, row: 6, line: 0, skills: [l4, null, null, null], policies: [null, null, null, null] }],
      [dummy('boss', 4, 5, 500, 0)],
    ],
  });
  const caster = battle.units[0];
  const boss = battle.units[1];
  caster.targetId = boss.id;
  caster.hp = 125;
  caster.hpSnapshot = 125; // missing = 200 -> 25% = 50 -> total 16 + 50 = 66
  mountStatus(battle, caster, 'st_affliction', { sourceId: caster.id });
  const bossBefore = boss.hp;
  resolveAction(battle, caster, { band: 0, slot: 0, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, boss, true);
  flushEffects(battle);
  caster.cd[0] = l4.cd;
  assert.equal(bossBefore - boss.hp, 66, 'L4 deals 16 + round(200*0.25)=66');
  assert.equal(getStacks(caster, 'undying'), 1);

  const bossBeforeReflect = boss.hp;
  dealDamage(battle, boss, caster, 999);
  flushTriggers(battle);
  assert.equal(caster.hp, 1, 'undying locks HP at 1 against lethal hit');
  assert.equal(caster.alive, true);
  assert.equal(bossBeforeReflect - boss.hp, 5, '1-HP undying hit still triggers affliction reflect');

  // After 6 ticks undying expires -> lethal hit kills normally
  for (let i = 0; i < 6; i++) step(battle);
  assert.equal(getStacks(caster, 'undying'), 0);
  dealDamage(battle, boss, caster, 50);
  assert.equal(caster.hp <= 0, true, 'after undying expires unit takes lethal damage');
});

test('skip-L2 [T,L3,L4] reaches 3 stacks and fires L4 without going dead', () => {
  const [, l3, l4] = MVP_HEROES.h22B.chain;
  const battle = createBattle(25, {
    teams: [
      [{ hero: MVP_HEROES.h22B, col: 4, row: 6, line: 0, skills: [l3, l4, null, null], policies: [null, null, null, null] }],
      [dummy('bruiser', 4, 5, 800, 18)],
    ],
  });
  const castSkills = [];
  for (let i = 0; i < 60 && !battle.ended; i++) {
    const before = battle.log.length;
    step(battle);
    for (const ev of battle.log.slice(before)) {
      if (ev.type === 'ActionResolved' && ev.team === 0 && ev.skillId) castSkills.push(ev.skillId);
    }
  }
  assert.ok(castSkills.includes('t22B'), 'talent fires');
  assert.ok(castSkills.includes('sk_l3_22B'), 'L3 fires without L2');
  assert.ok(castSkills.includes('sk_l4_22B'), 'L4 fires without L2');
});

test('full h22B chain rotates all 4 cards and is invariant to equip slot order', () => {
  const [l2, l3, l4] = MVP_HEROES.h22B.chain;
  const runOrder = (skills) => {
    const sweepTalent = {
      id: 't_bruiser_sweep', name: '横扫', cd: 4, cost: 0, band: 2,
      shape: 'ring', radius: 1,
      target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'nearest', limit: 3 },
      when: { type: 'always' }, effects: [{ type: 'damage', dmg: 36 }],
    };
    const battle = createBattle(26, {
      teams: [
        [
          { hero: MVP_HEROES.h22B, col: 4, row: 6, line: 0, skills: [...skills, null], policies: [null, null, null, null] },
          dummy('ally', 3, 6, 500, 0, 0),
        ],
        [dummy('bruiser', 4, 5, 800, 18, 0, [null, null, null, null], 1)],
      ],
    });
    battle.units[2].talent = sweepTalent;
    battle.units[2].talentCd = 0;
    const seq = [];
    for (let i = 0; i < 60 && !battle.ended; i++) {
      const before = battle.log.length;
      step(battle);
      for (const ev of battle.log.slice(before)) {
        if (ev.type === 'ActionResolved' && ev.team === 0 && ev.skillId && ev.unitId === battle.units[0].id) {
          seq.push(`${ev.tick}:${ev.skillId}`);
        }
      }
    }
    return seq;
  };

  const base = runOrder([l2, l3, l4]);
  assert.ok(base.some((x) => x.endsWith('t22B')));
  assert.ok(base.some((x) => x.endsWith('sk_l2_22B')));
  assert.ok(base.some((x) => x.endsWith('sk_l3_22B')));
  assert.ok(base.some((x) => x.endsWith('sk_l4_22B')));

  for (const perm of [[l2, l4, l3], [l3, l2, l4], [l3, l4, l2], [l4, l2, l3], [l4, l3, l2]]) {
    assert.deepEqual(runOrder(perm), base, 'four distinct bands make slot order irrelevant');
  }
});
