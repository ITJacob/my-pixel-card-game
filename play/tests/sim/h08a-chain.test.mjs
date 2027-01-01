import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST, choose, createBattle, describeSkill,
  getStacks, hexDist, mountLegacyMark, relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';
import { unitVisualProfile } from '../../.test-dist/view/appearance.js';

function dummy(id, col, row, hp = 500, atk = 0, line = 0, range = 1, rate = 0, talent = null) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: talent ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

test('h08A full chain literals, describe text, stealth/disarm badges, visual profile, shop progression, and catalog counts (67/36/27/31/26)', () => {
  const hero = MVP_HEROES.h08A;
  assert.equal(hero.id, 'h08A');
  assert.equal(hero.name, '命运掮客·切影');
  assert.equal(hero.faction, '派系·肆');
  assert.equal(hero.line, 0);
  assert.equal(hero.hp, 215);
  assert.equal(hero.atk, 15);
  assert.equal(hero.rate, 18);
  assert.equal(hero.range, 1);

  assert.equal(hero.talent.id, 't08A');
  assert.equal(hero.talent.name, '影步切入');
  assert.equal(hero.talent.chainLevel, 'L0');
  assert.equal(hero.talent.prerequisite, null);
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 14);
  assert.equal(hero.talent.cost, 2);
  assert.equal(hero.talent.ignoreRange, true);
  assert.deepEqual(hero.talent.when, { type: 'has_far_enemy', min: 2 });

  assert.equal(hero.chain.length, 3);
  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_08A');
  assert.equal(l2.name, '匿影脱身');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 12);
  assert.equal(l2.cost, 2);

  assert.equal(l3.id, 'sk_l3_08A');
  assert.equal(l3.name, '卸刃断势');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 11);
  assert.equal(l3.cost, 3);

  assert.equal(l4.id, 'sk_l4_08A');
  assert.equal(l4.name, '孤影绝杀');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 14);
  assert.equal(l4.cost, 4);
  assert.equal(l4.clearSelfCategory, 'untargetable');

  assert.match(describeSkill(hero.talent), /相隔至少 2 格/);
  assert.match(describeSkill(hero.talent), /跃迁/);
  assert.match(describeSkill(hero.talent), /16 点伤害/);
  assert.match(describeSkill(hero.talent), /无视射程/);

  assert.match(describeSkill(l2), /潜行.*少于 1 层/);
  assert.match(describeSkill(l2), /16 点伤害/);
  assert.match(describeSkill(l2), /潜行.*6 拍/);
  assert.match(describeSkill(l2), /量表 \+20/);
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '潜行' && item.role === 'apply'));

  assert.match(describeSkill(l3), /没有「缴械」/);
  assert.match(describeSkill(l3), /24 点伤害/);
  assert.match(describeSkill(l3), /缴械.*6 拍/);
  assert.match(describeSkill(l3), /能量 -2/);
  assert.doesNotMatch(describeSkill(l3), /量表 \+0/);
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '缴械' && item.role === 'apply'));

  assert.match(describeSkill(l4), /潜行.*或.*缴械/);
  assert.match(describeSkill(l4), /36 点伤害/);
  assert.match(describeSkill(l4), /无其他友军再 \+16/);
  assert.match(describeSkill(l4), /缴械」再 \+10/);
  assert.match(describeSkill(l4), /解除自身「潜行」/);

  assert.deepEqual(unitVisualProfile('h08A', 0, 0), { color: 0x465266, shape: 'chevron' });

  assert.equal(CODEX_CATALOG.length, 106);
  assert.equal(PLAYABLE_CATALOG.length, 75);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 66);
  assert.equal(STATUS_LIST.length, 11);

  const run = createRun(808);
  run.roster.h08A = createHeroState('h08A', 0);
  const s0 = chainEligibleIds(run, 'h08A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_08A') && !s0.has('sk_l3_08A') && !s0.has('sk_l4_08A'));
  run.roster.h08A.slots = ['sk_l2_08A', null, null, null];
  const s1 = chainEligibleIds(run, 'h08A', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_08A') && s1.has('sk_l3_08A') && !s1.has('sk_l4_08A'));
  run.roster.h08A.slots = ['sk_l2_08A', 'sk_l3_08A', null, null];
  const s2 = chainEligibleIds(run, 'h08A', PLAYABLE_CATALOG);
  assert.ok(s2.has('sk_l4_08A'));
});

test('leap ignores range, jumps over frontline tank to farthest backliner on tick 5, switches lock, and emits UnitDisplaced', () => {
  const hero = MVP_HEROES.h08A;
  const battle = createBattle(101, {
    teams: [
      [{ hero, col: 4, row: 6, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [
        dummy('front_tank', 4, 5, 500, 0, 0, 1, 0),
        dummy('back_carry', 4, 1, 500, 0, 1, 4, 0),
      ],
    ],
  });
  const assassin = battle.units[0];
  const tank = battle.units[1];
  const carry = battle.units[2];

  for (let i = 0; i < 5; i++) step(battle);
  assert.equal(battle.tick, 5);
  assert.equal(500 - carry.hp, 16, 't08A damages farthest backliner across board');
  assert.equal(tank.hp, 500, 'frontline tank bypassed completely');
  assert.equal(hexDist(assassin, carry), 1, 'assassin lands adjacent to backliner');
  assert.equal(assassin.targetId, carry.id, 'assassin switches target lock to backliner');
  const disp = battle.log.find((e) => e.type === 'UnitDisplaced' && e.unitId === assassin.id && e.data?.dir === 'leap');
  assert.ok(disp && disp.targetId === assassin.id, 'leap emits UnitDisplaced targeting caster for animation');
});

test('untargetable stealth redirects enemy lock, voids enemy casts targeting self, still takes AOE ring dmg, and falls back when whole team stealthed', () => {
  const hero = MVP_HEROES.h08A;
  const [l2] = hero.chain;
  const slowCastTalent = {
    id: 't_lock_spell', name: '锁魂', cd: 0, cost: 0, castTime: 2, band: 1,
    shape: 'single', target: { side: 'enemy', pick: 'stable', limit: 1 },
    when: { type: 'always' }, effects: [{ type: 'damage', dmg: 60 }],
  };
  const battle = createBattle(201, {
    teams: [
      [
        { hero, col: 4, row: 6, line: 0, skills: [l2, null, null, null], policies: [null, null, null, null] },
        dummy('ally_tank', 2, 7, 500, 0, 0, 1, 0),
      ],
      [dummy('enemy_mage', 4, 5, 500, 10, 0, 3, 16, slowCastTalent)],
    ],
  });
  const assassin = battle.units[0];
  const allyTank = battle.units[1];
  const mage = battle.units[2];
  assassin.targetId = mage.id;
  mage.targetId = assassin.id;

  // Put an active cast locked on assassin
  battle.casts.push({
    unitId: mage.id,
    choice: { band: 1, slot: -2, order: 0, kind: 'skill', skill: slowCastTalent, label: '锁魂', reason: 'test' },
    targetId: assassin.id,
    remain: 2,
    startedTick: 0,
  });
  mage.casting = -2;

  // Assassin casts L2 -> enters stealth (untargetable)
  resolveAction(battle, assassin, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2, label: l2.name, reason: 'test' }, mage, true);
  flushEffects(battle);
  assert.equal(getStacks(assassin, 'untargetable'), 1);

  step(battle);
  assert.equal(battle.casts.length, 0, 'stealth voids cast locked onto assassin');
  assert.ok(battle.log.some((e) => e.type === 'CastVoided' && e.reason === '目标潜行丢失'));
  assert.equal(mage.targetId, allyTank.id, 'enemy retargets visible ally tank');

  // AOE ring centered on allyTank (put adjacent to assassin) still hits stealthed assassin
  const aoeBattle = createBattle(202, {
    teams: [
      [
        { hero, col: 4, row: 6, line: 0, skills: [l2, null, null, null], policies: [null, null, null, null] },
        dummy('ally_anchor', 5, 6, 500, 0, 0, 1, 0),
      ],
      [dummy('bomber', 5, 5, 500, 0, 0, 3, 0)],
    ],
  });
  const sAssassin = aoeBattle.units[0];
  const sAnchor = aoeBattle.units[1];
  const bomber = aoeBattle.units[2];
  mountLegacyMark(aoeBattle, sAssassin, 'untargetable', 6);
  const ringSkill = {
    id: 't_ring_aoe', name: '环爆', cd: 0, cost: 0, band: 2, shape: 'ring', radius: 1,
    target: { side: 'enemy', pick: 'nearest', limit: 3 }, when: { type: 'always' }, effects: [{ type: 'damage', dmg: 60 }],
  };
  resolveAction(aoeBattle, bomber, { band: 2, slot: -2, order: 0, kind: 'skill', skill: ringSkill, label: '环爆', reason: 'test' }, sAnchor, true);
  assert.equal(215 - sAssassin.hp, 20, 'AOE ring damage still hits stealthed assassin (60/3=20)');

  // Solo stealthed team falls back to selectable (prevents deadlock) while retaining untargetable status
  const soloBattle = createBattle(203, {
    teams: [
      [{ hero, col: 4, row: 6, line: 0, skills: [l2, null, null, null], policies: [null, null, null, null] }],
      [dummy('duelist', 4, 5, 500, 10, 0, 1, 16)],
    ],
  });
  const solo = soloBattle.units[0];
  const duelist = soloBattle.units[1];
  solo.targetId = duelist.id;
  duelist.targetId = solo.id;
  mountLegacyMark(soloBattle, solo, 'untargetable', 6);
  assert.equal(getStacks(solo, 'untargetable'), 1);
  const duelistChoice = choose(soloBattle, duelist);
  assert.ok(duelistChoice && duelistChoice.kind === 'basic', 'fallback allows targeting when whole enemy team is stealthed');
});

test('disarm blocks basic attack (and talent CD reset) while keeping movement and skills, drains energy, and coexists safely with taunt/silence', () => {
  const hero = MVP_HEROES.h08A;
  const [, l3] = hero.chain;
  const activeTalent = {
    id: 't_ready', name: '挥砍', cd: 10, cost: 2, band: 2, shape: 'single',
    target: { side: 'enemy', pick: 'stable', limit: 1 }, when: { type: 'always' }, effects: [{ type: 'damage', dmg: 20 }],
  };
  const battle = createBattle(301, {
    teams: [
      [{ hero, col: 4, row: 6, line: 0, skills: [l3, null, null, null], policies: [null, null, null, null] }],
      [dummy('fighter', 4, 5, 500, 15, 0, 1, 16, activeTalent)],
    ],
  });
  const assassin = battle.units[0];
  const fighter = battle.units[1];
  assassin.targetId = fighter.id;
  fighter.targetId = assassin.id;
  fighter.energy = 5;

  // Apply L3 disarm + energy drain -2
  resolveAction(battle, assassin, { band: 3, slot: 0, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, fighter, true);
  flushEffects(battle);
  assert.equal(getStacks(fighter, 'disarm'), 1);
  assert.equal(fighter.energy, 3, 'L3 drains 2 energy');

  // Disarmed unit CAN still cast eligible skill/talent
  fighter.talentCd = 0;
  const skillChoice = choose(battle, fighter);
  assert.ok(skillChoice && skillChoice.kind === 'skill' && skillChoice.skill.id === 't_ready');

  // Disarmed unit with talent on CD gets null (cannot basic attack to reset talentCd)
  fighter.talentCd = 8;
  assert.equal(choose(battle, fighter), null, 'disarmed unit cannot basic attack when skills are unavailable');

  // Taunt + disarm and silence + disarm both cleanly return null
  fighter.talentCd = 0;
  mountLegacyMark(battle, fighter, 'taunt', 6, assassin.id);
  assert.equal(choose(battle, fighter), null, 'taunt + disarm yields null safely');
  fighter.statuses = fighter.statuses.filter((st) => st.category !== 'taunt');
  mountLegacyMark(battle, fighter, 'silence', 6);
  assert.equal(choose(battle, fighter), null, 'silence + disarm yields null safely');

  // Disarmed unit still moves
  const moveBattle = createBattle(302, {
    teams: [
      [dummy('walker', 4, 8, 500, 0, 0, 1, 0)],
      [dummy('far_foe', 4, 3, 500, 0, 0, 1, 0)],
    ],
  });
  mountLegacyMark(moveBattle, moveBattle.units[0], 'disarm', 6);
  step(moveBattle);
  assert.notEqual(moveBattle.units[0].row, 8, 'disarmed unit still moves');
});

test('L4 isolated backstab deals 36 grouped / 52 isolated / 62 isolated+disarmed, respects shields, clears stealth, and works on skip-L2', () => {
  const hero = MVP_HEROES.h08A;
  const [, l3, l4] = hero.chain;

  // Grouped target (adjacent ally) -> 36 dmg (and shield absorbs it)
  const grouped = createBattle(401, {
    teams: [
      [{ hero, col: 4, row: 6, line: 0, skills: [l4, null, null, null], policies: [null, null, null, null] }],
      [
        dummy('target', 4, 5, 300, 0, 0, 1, 0),
        dummy('bodyguard', 5, 5, 300, 0, 0, 1, 0),
      ],
    ],
  });
  const a1 = grouped.units[0];
  const t1 = grouped.units[1];
  t1.shields = [{ amount: 20, remain: 20 }];
  mountLegacyMark(grouped, a1, 'untargetable', 6);
  resolveAction(grouped, a1, { band: 0, slot: 0, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, t1, true);
  flushEffects(grouped);
  assert.equal(t1.shields.length, 0, 'L4 does NOT pierce shield');
  assert.equal(300 - t1.hp, 16, '36 - 20 shield = 16 HP damage');
  assert.equal(getStacks(a1, 'untargetable'), 0, 'L4 clears stealth after use');

  // Isolated target -> 52 dmg (36 + 16)
  const isolated = createBattle(402, {
    teams: [
      [{ hero, col: 4, row: 6, line: 0, skills: [l4, null, null, null], policies: [null, null, null, null] }],
      [
        dummy('lonely', 4, 5, 300, 0, 0, 1, 0),
        dummy('far_ally', 4, 1, 300, 0, 1, 1, 0),
      ],
    ],
  });
  const a2 = isolated.units[0];
  const t2 = isolated.units[1];
  mountLegacyMark(isolated, a2, 'untargetable', 6);
  resolveAction(isolated, a2, { band: 0, slot: 0, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, t2, true);
  flushEffects(isolated);
  assert.equal(300 - t2.hp, 52, 'isolated bonus +16 yields 52');

  // Isolated + disarmed -> 62 dmg (36 + 16 + 10); skip-L2 chooses L4 off disarm
  const both = createBattle(403, {
    teams: [
      [{ hero, col: 4, row: 6, line: 0, skills: [l3, l4, null, null], policies: [null, null, null, null] }],
      [dummy('lonely2', 4, 5, 300, 0, 0, 1, 0)],
    ],
  });
  const a3 = both.units[0];
  const t3 = both.units[1];
  a3.energy = 4;
  a3.targetId = t3.id;
  mountLegacyMark(both, t3, 'disarm', 6);
  const pickL4 = choose(both, a3);
  assert.ok(pickL4 && pickL4.skill?.id === 'sk_l4_08A', 'skip-L2 triggers L4 off target disarm');
  resolveAction(both, a3, pickL4, t3, true);
  flushEffects(both);
  assert.equal(300 - t3.hp, 62, 'isolated + disarm yields 36+16+10 = 62');
});

test('h08A mirror symmetry across 30 seeds (1v1 and 2v2 with frontline tank) is 0:0:30', () => {
  const hero = MVP_HEROES.h08A;
  const tank = MVP_HEROES.h15A;
  const fullSkills = [...hero.chain, null];
  const tankSkills = [...tank.chain, null];

  for (const mode of ['1v1', '2v2']) {
    const makeMirror = (flip) => mode === '1v1'
      ? {
          flip,
          teams: [
            [{ hero, col: 4, row: 8, line: 0, skills: fullSkills, policies: [null, null, null, null] }],
            [{ hero, col: 4, row: 3, line: 0, skills: fullSkills, policies: [null, null, null, null] }],
          ],
        }
      : {
          flip,
          teams: [
            [
              { hero, col: 2, row: 7, line: 0, skills: fullSkills, policies: [null, null, null, null] },
              { hero: tank, col: 5, row: 6, line: 0, skills: tankSkills, policies: [null, null, null, null] },
            ],
            [
              { hero, col: 6, row: 4, line: 0, skills: fullSkills, policies: [null, null, null, null] },
              { hero: tank, col: 3, row: 5, line: 0, skills: tankSkills, policies: [null, null, null, null] },
            ],
          ],
        };

    let w0 = 0;
    let w1 = 0;
    let draws = 0;
    for (const seed of SEEDS) {
      const a = runBattle(seed, makeMirror(false));
      const b = runBattle(seed, makeMirror(true));
      if (a.winner === 0 && b.winner === 1) draws++;
      else if (a.winner === 1 && b.winner === 0) draws++;
      else if (a.winner === 2 && b.winner === 2) draws++;
      else if (a.winner === 0) w0++;
      else w1++;
    }
    assert.deepEqual([w0, w1, draws], [0, 0, 30], `${mode} mirror expected 0:0:30, got ${w0}:${w1}:${draws}`);
  }
});
