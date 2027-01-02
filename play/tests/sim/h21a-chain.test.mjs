import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, STATUS_LIST, createBattle, describeSkill,
  getStacks, mountLegacyMark, mountStatus, statusById, step,
} from '../../.test-dist/sim/index.js';
import { flushEffects, flushTriggers, resolveAction } from '../../.test-dist/sim/effects.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';

function dummy(id, col, row, hp = 500, atk = 0, line = 0, skills = [null, null, null, null], range = 1) {
  return {
    hero: {
      id, name: id, hp, atk, rate: 15, range, line,
      talent: { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills, policies: [null, null, null, null],
  };
}

test('h21A full chain literals, describe text, st_sewage upgrade, and catalog counts (67/36/27/31/26)', () => {
  const hero = MVP_HEROES.h21A;
  assert.equal(hero.talent.id, 't21A');
  assert.equal(hero.talent.cost, 2);
  assert.equal(hero.talent.chainLevel, 'L0');
  assert.equal(hero.talent.prerequisite, null);
  assert.deepEqual(hero.talent.when, { type: 'category_below', category: 'sewage', maxStacks: 1 });
  assert.deepEqual(hero.talent.effects, [
    { type: 'damage', dmg: 10 },
    { type: 'mount_status', statusId: 'st_sewage' },
    { type: 'mark', category: 'wound', ticks: 8 },
  ]);

  assert.equal(hero.chain.length, 3);
  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_21A');
  assert.equal(l2.name, '腐水漫溢');
  assert.equal(l2.chainLevel, 'L2');
  assert.equal(l2.prerequisite, 't21A');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 11);
  assert.equal(l2.cost, 2);
  assert.equal(l3.id, 'sk_l3_21A');
  assert.equal(l3.name, '贪欲发酵');
  assert.equal(l3.chainLevel, 'L3');
  assert.equal(l3.prerequisite, 'sk_l2_21A');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 9);
  assert.equal(l4.id, 'sk_l4_21A');
  assert.equal(l4.name, '仓爆清算');
  assert.equal(l4.chainLevel, 'L4');
  assert.equal(l4.prerequisite, 'sk_l3_21A');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 14);
  assert.equal(l4.shape, 'ring');
  assert.equal(l4.radius, 1);

  const sewageDef = statusById('st_sewage');
  assert.equal(sewageDef.duration, 16);
  assert.equal(sewageDef.maxStacks, 5);
  assert.equal(sewageDef.stackPolicy, 'refresh');
  assert.equal(sewageDef.trigger, 'on_tick');
  assert.equal(sewageDef.interval, 4);
  assert.deepEqual(sewageDef.effects, [{ type: 'damage', dmg: 4 }]);

  assert.match(describeSkill(hero.talent), /每 4 拍/);
  assert.match(describeSkill(hero.talent), /重伤.*8 拍/);
  assert.match(describeSkill(l2), /传染.*周围 1 格内至多 2 名其他敌人/);
  assert.match(describeSkill(l3), /施放过技能或天赋/);
  assert.match(describeSkill(l3), /翻倍.*最高 5 层/);
  assert.match(describeSkill(l3), /能量 -1/);
  assert.match(describeSkill(l4), /至少 3 层.*污水/);
  assert.match(describeSkill(l4), /引爆.*基础 12 \+ 每层 14/);

  assert.equal(CODEX_CATALOG.length, 161);
  assert.equal(PLAYABLE_CATALOG.length, 130);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 102);
  assert.equal(STATUS_LIST.length, 12);

  const run = createRun(321);
  run.roster.h21A = createHeroState('h21A', 0);
  const s0 = chainEligibleIds(run, 'h21A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_21A') && !s0.has('sk_l3_21A') && !s0.has('sk_l4_21A'));
  run.roster.h21A.slots = ['sk_l2_21A', null, null, null];
  const s1 = chainEligibleIds(run, 'h21A', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_21A') && s1.has('sk_l3_21A') && !s1.has('sk_l4_21A'));
  run.roster.h21A.slots = ['sk_l2_21A', 'sk_l3_21A', null, null];
  const s2 = chainEligibleIds(run, 'h21A', PLAYABLE_CATALOG);
  assert.ok(s2.has('sk_l4_21A'));
});

test('st_sewage deals periodic on_tick damage credited to caster team without triggering affliction reflect', () => {
  const battle = createBattle(11, {
    teams: [
      [dummy('caster', 4, 8, 500, 0, 1, [null, null, null, null], 3)],
      [{ hero: MVP_HEROES.h22B, col: 4, row: 5, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] }],
    ],
  });
  const caster = battle.units[0];
  const enemy = battle.units[1];
  mountStatus(battle, enemy, 'st_affliction', { sourceId: enemy.id });
  mountStatus(battle, enemy, 'st_sewage', { sourceId: caster.id });
  const hpEnemyStart = enemy.hp;
  const hpCasterStart = caster.hp;
  for (let i = 0; i < 4; i++) step(battle);
  assert.equal(hpEnemyStart - enemy.hp, 4, 'st_sewage 1 stack deals 4 DoT at tick 4');
  assert.equal(battle.metrics[0].damage, 4, 'DoT damage credits caster team 0');
  assert.equal(battle.metrics[1].damage, 0, 'DoT damage must not credit holder team 1');
  assert.equal(battle.metrics[1].damagedTrig, 0, 'DoT must not trigger on_damaged reflect');
  assert.equal(caster.hp, hpCasterStart, 'caster takes zero reflect damage from DoT');
  assert.equal(battle.metrics[0].reflectDmg, 0, 'DoT must not be counted as reflectDmg');
});

test('wound halves direct heal and status-triggered heal without reducing shields', () => {
  const healSkill = {
    id: 'test_heal_20', name: '测试奶', cd: 1, cost: 0, band: 1,
    when: { type: 'always' }, shape: 'single', target: { side: 'self', limit: 1 },
    effects: [{ type: 'heal', amount: 21 }, { type: 'shield', amount: 24, ticks: 8 }],
  };
  const battle = createBattle(12, {
    teams: [
      [dummy('patient', 4, 7, 300, 0, 0, [healSkill, null, null, null])],
      [dummy('foe', 4, 5, 500, 0)],
    ],
  });
  const patient = battle.units[0];
  patient.hp = 100;
  patient.targetId = battle.units[1].id;
  mountLegacyMark(battle, patient, 'wound', 8, battle.units[1].id);
  resolveAction(battle, patient, {
    band: 1, slot: 0, order: 0, kind: 'skill', skill: healSkill, label: '测试奶', reason: 'test',
  }, patient, true);
  flushEffects(battle);
  assert.equal(patient.hp, 110, 'wound halves 21 heal to floor(21/2)=10');
  assert.equal(patient.shields.reduce((sum, s) => sum + s.amount, 0), 24, 'wound does not reduce shield');

  // st_dawn on_expire heal 8 -> 4 under wound
  patient.hp = 100;
  mountStatus(battle, patient, 'st_dawn', { sourceId: patient.id });
  battle.pendingTriggers.push({ kind: 'on_expire', holderId: patient.id, attackerId: null, statusId: 'st_dawn', stacks: 1 });
  flushTriggers(battle);
  assert.equal(patient.hp, 104, 'wound halves st_dawn expire heal from 8 to 4');
});

test('L2 spreads sewage and wound to up to 2 adjacent enemies, excluding primary target and without chaining', () => {
  const l2 = MVP_HEROES.h21A.chain[0];
  const battle = createBattle(13, {
    teams: [
      [{ hero: MVP_HEROES.h21A, col: 4, row: 7, line: 1, skills: [l2, null, null, null], policies: [null, null, null, null] }],
      [
        dummy('main', 4, 5, 500, 0),
        dummy('n1', 3, 5, 500, 0),
        dummy('n2', 5, 5, 500, 0),
        dummy('n3', 4, 4, 500, 0), // 3rd adjacent enemy should be capped by limit:2
        dummy('far', 0, 0, 500, 0),
      ],
    ],
  });
  const caster = battle.units[0];
  const [main, n1, n2, n3, far] = battle.units.slice(1);
  caster.targetId = main.id;
  mountStatus(battle, main, 'st_sewage', { sourceId: caster.id });
  resolveAction(battle, caster, {
    band: 2, slot: 0, order: 0, kind: 'skill', skill: l2, label: l2.name, reason: 'test',
  }, main, true);
  flushEffects(battle);
  assert.equal(getStacks(main, 'sewage'), 2, 'primary target gains exactly +1 stack (no self-spread)');
  assert.equal(getStacks(main, 'wound'), 1);
  const adjacentWithSewage = [n1, n2, n3].filter((u) => getStacks(u, 'sewage') === 1);
  const adjacentWithWound = [n1, n2, n3].filter((u) => getStacks(u, 'wound') === 1);
  assert.equal(adjacentWithSewage.length, 2, 'spreads sewage to exactly 2 neighbors (limit:2)');
  assert.equal(adjacentWithWound.length, 2, 'spreads wound to exactly 2 neighbors (limit:2)');
  assert.equal(getStacks(far, 'sewage'), 0, 'distant enemy is untouched');
});

test('L3 amplifies sewage stacks 1->2->4->5 cap, refreshes duration, and skip-L2 [T,L3,L4] still triggers L4', () => {
  const [, l3, l4] = MVP_HEROES.h21A.chain;
  const battle = createBattle(14, {
    teams: [
      [{ hero: MVP_HEROES.h21A, col: 4, row: 7, line: 1, skills: [l3, l4, null, null], policies: [null, null, null, null] }],
      [dummy('target', 4, 5, 500, 0)],
    ],
  });
  const caster = battle.units[0];
  const target = battle.units[1];
  caster.targetId = target.id;
  mountStatus(battle, target, 'st_sewage', { sourceId: caster.id });
  target.statuses[0].remain = 5;

  const fireL3 = () => {
    resolveAction(battle, caster, { band: 3, slot: 0, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, target, true);
    flushEffects(battle);
  };
  fireL3();
  assert.equal(getStacks(target, 'sewage'), 2, '1 -> 2');
  assert.equal(target.statuses[0].remain, 16, 'duration refreshed to 16');
  fireL3();
  assert.equal(getStacks(target, 'sewage'), 4, '2 -> 4');
  fireL3();
  assert.equal(getStacks(target, 'sewage'), 5, '4 -> 5 capped by maxStacks');

  // Real tick rotation without L2: enemy casts skill so L3 triggers -> T(1) -> L3(2) -> L3(4) -> L4 detonate
  const casterTalent = {
    id: 't_dummy_cast', name: '挥击', cd: 4, cost: 0, band: 2,
    shape: 'single', target: { side: 'enemy', pick: 'stable', limit: 1 },
    when: { type: 'always' }, effects: [{ type: 'damage', dmg: 1 }],
  };
  const skipBattle = createBattle(15, {
    teams: [
      [{ hero: MVP_HEROES.h21A, col: 4, row: 7, line: 1, skills: [l3, l4, null, null], policies: [null, null, null, null] }],
      [{
        hero: { id: 'target', name: 'target', hp: 800, atk: 0, rate: 15, range: 3, line: 0, talent: casterTalent },
        col: 4, row: 5, line: 0, skills: [null, null, null, null], policies: [null, null, null, null],
      }],
    ],
  });
  const castSkills = [];
  for (let i = 0; i < 40 && !skipBattle.ended; i++) {
    const before = skipBattle.log.length;
    step(skipBattle);
    for (const ev of skipBattle.log.slice(before)) {
      if (ev.type === 'ActionResolved' && ev.team === 0 && ev.skillId) castSkills.push(ev.skillId);
    }
  }
  assert.ok(castSkills.includes('t21A'), 'talent fires');
  assert.ok(castSkills.includes('sk_l3_21A'), 'L3 fires without L2');
  assert.ok(castSkills.includes('sk_l4_21A'), 'L4 detonates without L2');
});

test('full h21A chain rotates cleanly in 20-tick loop, detonates neighbors, and is invariant to equip slot order', () => {
  const [l2, l3, l4] = MVP_HEROES.h21A.chain;
  const casterTalent = {
    id: 't_dummy_cast', name: '挥击', cd: 4, cost: 0, band: 2,
    shape: 'single', target: { side: 'enemy', pick: 'stable', limit: 1 },
    when: { type: 'always' }, effects: [{ type: 'damage', dmg: 1 }],
  };
  const runOrder = (skills) => {
    const battle = createBattle(16, {
      teams: [
        [{ hero: MVP_HEROES.h21A, col: 4, row: 7, line: 1, skills: [...skills, null], policies: [null, null, null, null] }],
        [
          {
            hero: { id: 'main', name: 'main', hp: 800, atk: 0, rate: 15, range: 3, line: 0, talent: casterTalent },
            col: 4, row: 5, line: 0, skills: [null, null, null, null], policies: [null, null, null, null],
          },
          dummy('n1', 3, 5, 800, 0),
          dummy('n2', 5, 5, 800, 0),
        ],
      ],
    });
    const seq = [];
    for (let i = 0; i < 45 && !battle.ended; i++) {
      const before = battle.log.length;
      step(battle);
      for (const ev of battle.log.slice(before)) {
        if (ev.type === 'ActionResolved' && ev.team === 0 && ev.skillId) seq.push(`${ev.tick}:${ev.skillId}`);
      }
    }
    return { seq, detonates: battle.metrics[0].detonate, spreads: battle.log.filter((e) => e.type === 'StatusSpread').length };
  };

  const base = runOrder([l2, l3, l4]);
  assert.ok(base.seq.some((x) => x.endsWith('t21A')));
  assert.ok(base.seq.some((x) => x.endsWith('sk_l2_21A')));
  assert.ok(base.seq.some((x) => x.endsWith('sk_l3_21A')));
  assert.ok(base.seq.some((x) => x.endsWith('sk_l4_21A')));
  assert.ok(base.spreads >= 1, 'L2 spreads sewage/wound in real loop');
  assert.ok(base.detonates >= 2, 'L4 ring detonates primary target AND spread neighbor(s)');

  const perms = [
    [l2, l4, l3], [l3, l2, l4], [l3, l4, l2], [l4, l2, l3], [l4, l3, l2],
  ];
  for (const perm of perms) {
    assert.deepEqual(runOrder(perm).seq, base.seq, 'four distinct bands make slot order irrelevant');
  }
});
