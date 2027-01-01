import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST, choose, createBattle, describeSkill,
  getStacks, mountLegacyMark, mountStatus, relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { dealDamage, flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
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

test('h13A full chain literals, describe text, silence badge, shop progression, visual profile, and catalog counts (67/36/27/31/26)', () => {
  const hero = MVP_HEROES.h13A;
  assert.equal(hero.id, 'h13A');
  assert.equal(hero.name, '星轨庄家·定拍');
  assert.equal(hero.faction, '派系·陆');
  assert.equal(hero.hp, 210);
  assert.equal(hero.atk, 14);
  assert.equal(hero.rate, 16);
  assert.equal(hero.range, 4);
  assert.equal(hero.line, 1);

  assert.equal(hero.talent.id, 't13A');
  assert.equal(hero.talent.name, '第四响');
  assert.equal(hero.talent.chainLevel, 'L0');
  assert.equal(hero.talent.prerequisite, null);
  assert.equal(hero.talent.band, 2);
  assert.equal(hero.talent.cd, 0);
  assert.equal(hero.talent.cost, 2);
  assert.equal(hero.talent.resetCadence, true);
  assert.deepEqual(hero.talent.when, { type: 'cadence_at', min: 3 });

  assert.equal(hero.chain.length, 3);
  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_13A');
  assert.equal(l2.name, '快手加注');
  assert.equal(l2.chainLevel, 'L2');
  assert.equal(l2.prerequisite, 't13A');
  assert.equal(l2.band, 1);
  assert.equal(l2.cd, 10);
  assert.equal(l2.cost, 2);
  assert.deepEqual(l2.when, { type: 'cadence_below', max: 2 });

  assert.equal(l3.id, 'sk_l3_13A');
  assert.equal(l3.name, '封喉定音');
  assert.equal(l3.chainLevel, 'L3');
  assert.equal(l3.prerequisite, 'sk_l2_13A');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 12);
  assert.equal(l3.cost, 3);
  assert.deepEqual(l3.when, { type: 'cadence_at', min: 2 });

  assert.equal(l4.id, 'sk_l4_13A');
  assert.equal(l4.name, '终局清台');
  assert.equal(l4.chainLevel, 'L4');
  assert.equal(l4.prerequisite, 'sk_l3_13A');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 16);
  assert.equal(l4.cost, 4);
  assert.equal(l4.resetCadence, true);
  assert.deepEqual(l4.onKillReset, { resetCd: true, refundEnergy: 4, setCadence: 3 });

  assert.match(describeSkill(hero.talent), /节拍达到 3 层/);
  assert.match(describeSkill(hero.talent), /24 点无视护盾伤害/);
  assert.match(describeSkill(hero.talent), /能量 \+2/);
  assert.doesNotMatch(describeSkill(hero.talent), /量表 \+0/);
  assert.match(describeSkill(hero.talent), /释放后清空节拍/);

  assert.match(describeSkill(l2), /节拍低于 2 层/);
  assert.match(describeSkill(l2), /14 点伤害/);
  assert.match(describeSkill(l2), /量表 \+20/);
  assert.match(describeSkill(l2), /节拍 \+1/);

  assert.match(describeSkill(l3), /节拍达到 2 层/);
  assert.match(describeSkill(l3), /22 点伤害/);
  assert.match(describeSkill(l3), /沉默.*6 拍/);
  const l3Badges = relatedInfoForSkill(l3);
  assert.ok(l3Badges.some((item) => item.name === '沉默' && item.role === 'apply'));

  assert.match(describeSkill(l4), /节拍达到 3 层/);
  assert.match(describeSkill(l4), /44 点无视护盾伤害/);
  assert.match(describeSkill(l4), /重置本技能冷却/);
  assert.match(describeSkill(l4), /返还 4 点能量/);
  assert.match(describeSkill(l4), /回填至 3 层/);

  assert.deepEqual(unitVisualProfile('h13A', 0, 0), { color: 0x3e628f, shape: 'star' });

  assert.equal(CODEX_CATALOG.length, 106);
  assert.equal(PLAYABLE_CATALOG.length, 75);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 66);
  assert.equal(STATUS_LIST.length, 11);

  const run = createRun(701);
  run.roster.h13A = createHeroState('h13A', 0);
  const s0 = chainEligibleIds(run, 'h13A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_13A') && !s0.has('sk_l3_13A') && !s0.has('sk_l4_13A'));
  run.roster.h13A.slots = ['sk_l2_13A', null, null, null];
  const s1 = chainEligibleIds(run, 'h13A', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_13A') && s1.has('sk_l3_13A') && !s1.has('sk_l4_13A'));
  run.roster.h13A.slots = ['sk_l2_13A', 'sk_l3_13A', null, null];
  const s2 = chainEligibleIds(run, 'h13A', PLAYABLE_CATALOG);
  assert.ok(s2.has('sk_l4_13A'));
});

test('beat-by-beat cadence: naked t13A fires on tick 19; L2+L3 compresses cycle to ticks 5 -> 9 -> 13', () => {
  const hero = MVP_HEROES.h13A;
  // Naked h13A
  const naked = createBattle(101, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [dummy('wall', 4, 4, 500, 0, 0, 1, 0)],
    ],
  });
  const dealerNaked = naked.units[0];
  const wallNaked = naked.units[1];
  wallNaked.shields = [{ amount: 200, remain: 100 }];

  const nakedCadence = {};
  for (let i = 0; i < 20; i++) {
    step(naked);
    if ([5, 10, 15, 19].includes(naked.tick)) nakedCadence[naked.tick] = dealerNaked.cadence;
  }
  assert.deepEqual(nakedCadence, { 5: 1, 10: 2, 15: 3, 19: 0 });
  const t13Evt = naked.log.find((e) => e.type === 'ActionResolved' && e.skillId === 't13A');
  assert.ok(t13Evt && t13Evt.tick === 19, `expected t13A at tick 19, got ${t13Evt?.tick}`);
  assert.equal(wallNaked.shields[0].amount, 200 - 14 * 3, 'basic attacks hit shield, t13A bypasses shield');
  assert.equal(500 - wallNaked.hp, 24, 't13A deals full 24 HP piercing shield');

  // With L2 + L3
  const [l2, l3] = hero.chain;
  const accelerated = createBattle(102, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, skills: [l2, l3, null, null], policies: [null, null, null, null] }],
      [dummy('foe', 4, 4, 500, 0, 0, 1, 0)],
    ],
  });
  const dealer = accelerated.units[0];
  const foe = accelerated.units[1];
  const logCadence = {};
  for (let i = 0; i < 14; i++) {
    step(accelerated);
    if ([5, 9, 13].includes(accelerated.tick)) logCadence[accelerated.tick] = dealer.cadence;
  }
  assert.deepEqual(logCadence, { 5: 2, 9: 3, 13: 0 });
  const actions = accelerated.log
    .filter((e) => e.type === 'ActionResolved' && e.unitId === dealer.id)
    .map((e) => ({ tick: e.tick, skillId: e.skillId }));
  assert.deepEqual(actions, [
    { tick: 5, skillId: 'sk_l2_13A' },
    { tick: 9, skillId: 'sk_l3_13A' },
    { tick: 13, skillId: 't13A' },
  ]);
  assert.ok(getStacks(foe, 'silence') === 1, 'foe is still silenced when t13A lands on tick 13');
});

test('silence interrupts casts, blocks skills and talent while allowing movement and basic attacks, and counters h22B undying', () => {
  const casterHero = {
    id: 'test_caster', name: '施法测试', hp: 300, atk: 10, rate: 16, range: 4, line: 1,
    talent: {
      id: 't_cast_slow', name: '长吟', cd: 0, cost: 0, castTime: 2, band: 1,
      shape: 'single', target: { side: 'enemy', pick: 'stable', limit: 1 },
      when: { type: 'always' }, effects: [{ type: 'damage', dmg: 50 }],
    },
  };
  const [l2, l3] = MVP_HEROES.h13A.chain;
  const battle = createBattle(201, {
    teams: [
      [{ hero: MVP_HEROES.h13A, col: 4, row: 7, line: 1, skills: [l2, l3, null, null], policies: [null, null, null, null] }],
      [{ hero: casterHero, col: 4, row: 4, line: 1, skills: [null, null, null, null], policies: [null, null, null, null] }],
    ],
  });
  const dealer = battle.units[0];
  const caster = battle.units[1];
  dealer.targetId = caster.id;
  caster.targetId = dealer.id;

  // Start a cast on caster
  battle.casts.push({
    unitId: caster.id,
    choice: { band: 1, slot: -2, order: 0, kind: 'skill', skill: casterHero.talent, label: '长吟', reason: 'test' },
    targetId: dealer.id,
    remain: 2,
    startedTick: 0,
  });
  caster.casting = -2;

  // Apply L3 silence
  resolveAction(battle, dealer, { band: 3, slot: 1, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, caster, true);
  flushEffects(battle);
  assert.equal(getStacks(caster, 'silence'), 1);
  assert.equal(battle.casts.length, 0, 'silence interrupts active cast');
  assert.ok(battle.log.some((e) => e.type === 'CastVoided' && e.reason === '被沉默打断'));

  // Silenced unit still chooses basic attack (never blocked into null/wait)
  const silencedChoice = choose(battle, caster);
  assert.ok(silencedChoice && silencedChoice.kind === 'basic');
  assert.match(silencedChoice.reason, /沉默/);

  // Silenced unit still moves
  const moveBattle = createBattle(202, {
    teams: [
      [dummy('silenced_walker', 4, 8, 500, 0, 0, 1, 0)],
      [dummy('target', 4, 3, 500, 0, 0, 1, 0)],
    ],
  });
  const walker = moveBattle.units[0];
  mountLegacyMark(moveBattle, walker, 'silence', 6);
  const startRow = walker.row;
  step(moveBattle);
  assert.notEqual(walker.row, startRow, 'silenced unit still moves');

  // Counter h22B undying: h13A L2+L3 silences h22B so h22B cannot cast L4 undying even below 50% HP
  const vsBank = createBattle(203, {
    teams: [
      [{ hero: MVP_HEROES.h13A, col: 4, row: 7, line: 1, skills: [l2, l3, null, null], policies: [null, null, null, null] }],
      [{ hero: MVP_HEROES.h22B, col: 4, row: 5, line: 0, skills: [MVP_HEROES.h22B.chain[2], null, null, null], policies: [null, null, null, null] }],
    ],
  });
  const bank = vsBank.units[1];
  bank.hp = 100;
  bank.hpSnapshot = 100;
  bank.targetId = vsBank.units[0].id;
  mountLegacyMark(vsBank, bank, 'silence', 6);
  const bankChoice = choose(vsBank, bank);
  assert.equal(bankChoice, null, 'out of melee range so no attack');
  bank.row = 6;
  vsBank.occ.add(4 + 6 * 9);
  const inRangeChoice = choose(vsBank, bank);
  assert.ok(inRangeChoice && inRangeChoice.kind === 'basic', 'even below 50% HP, silenced h22B cannot cast undying L4');
});

test('pierceShield bypasses shields while respecting vulnerable, undying, and cover (also piercing guardian shield)', () => {
  const hero = MVP_HEROES.h13A;
  const l4 = hero.chain[2];
  const battle = createBattle(301, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, skills: [l4, null, null, null], policies: [null, null, null, null] }],
      [
        dummy('ally_target', 4, 4, 300, 0, 0, 1, 0),
        dummy('guardian', 5, 4, 300, 0, 0, 1, 0),
      ],
    ],
  });
  const dealer = battle.units[0];
  const target = battle.units[1];
  const guardian = battle.units[2];
  target.shields = [{ amount: 100, remain: 20 }];
  guardian.shields = [{ amount: 100, remain: 20 }];
  mountLegacyMark(battle, target, 'vulnerable', 10);
  mountLegacyMark(battle, target, 'cover', 10, guardian.id);

  // 44 * 1.25 = 55 -> split 28 (target) + 27 (guardian), both piercing shields
  dealDamage(battle, dealer, target, 44, false, false, false, true);
  assert.equal(target.shields[0].amount, 100, 'target shield untouched');
  assert.equal(guardian.shields[0].amount, 100, 'guardian shield untouched');
  assert.equal(300 - target.hp, 28);
  assert.equal(300 - guardian.hp, 27);

  // undying still floors at 1 HP
  mountLegacyMark(battle, target, 'undying', 6);
  target.hp = 20;
  dealDamage(battle, dealer, target, 44, false, false, false, true);
  assert.equal(target.hp, 1, 'pierceShield still respects undying floor');
});

test('onKillReset: non-kill enters cd 16 and falls back to t13A; kill resets cd/energy/cadence for next turn without same-tick recursion; undying & mutual death block reset', () => {
  const hero = MVP_HEROES.h13A;
  const l4 = hero.chain[2];

  // Non-kill shot
  const nonKill = createBattle(401, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, skills: [l4, null, null, null], policies: [null, null, null, null] }],
      [dummy('tank', 4, 4, 500, 0, 0, 1, 0)],
    ],
  });
  const d1 = nonKill.units[0];
  d1.cadence = 3;
  d1.energy = 6;
  d1.targetId = nonKill.units[1].id;
  d1.gauge = 60;
  step(nonKill);
  assert.equal(d1.cd[0], 16, 'non-kill enters 16-tick cd');
  assert.equal(d1.cadence, 0, 'cadence resets to 0');
  assert.equal(d1.energy, 2, 'energy 6-4=2 (odd tick 1 does not regen)');
  assert.equal(nonKill.log.some((e) => e.type === 'SkillReset'), false);

  // Kill shot -> next turn chain execute (no same-tick second shot)
  const killChain = createBattle(402, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, skills: [l4, null, null, null], policies: [null, null, null, null] }],
      [
        dummy('low1', 4, 4, 30, 0, 0, 1, 0),
        dummy('low2', 4, 3, 30, 0, 0, 1, 0),
      ],
    ],
  });
  const d2 = killChain.units[0];
  d2.cadence = 3;
  d2.energy = 6;
  d2.targetId = killChain.units[1].id;
  d2.gauge = 60;
  step(killChain);
  assert.equal(killChain.units[1].alive, false, 'first target killed');
  assert.equal(killChain.units[2].alive, true, 'second target NOT killed on same tick');
  assert.equal(d2.cd[0], 0, 'onKillReset resets L4 cd to 0');
  assert.equal(d2.cadence, 3, 'onKillReset refills cadence to 3');
  assert.equal(d2.energy, 6, 'energy 6-4+4=6 (odd tick 1 does not regen)');
  assert.equal(killChain.log.filter((e) => e.type === 'ActionResolved' && e.skillId === 'sk_l4_13A').length, 1);

  for (let i = 0; i < 6 && killChain.units[2].alive; i++) step(killChain);
  assert.equal(killChain.units[2].alive, false, 'second L4 shot executes on next opportunity');
  assert.equal(killChain.log.filter((e) => e.type === 'ActionResolved' && e.skillId === 'sk_l4_13A').length, 2);

  // undying blocks onKillReset
  const undyingBlock = createBattle(403, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, skills: [l4, null, null, null], policies: [null, null, null, null] }],
      [dummy('immortal', 4, 4, 20, 0, 0, 1, 0)],
    ],
  });
  const d3 = undyingBlock.units[0];
  const imm = undyingBlock.units[1];
  mountLegacyMark(undyingBlock, imm, 'undying', 6);
  d3.cadence = 3;
  d3.energy = 6;
  d3.targetId = imm.id;
  d3.gauge = 60;
  step(undyingBlock);
  assert.equal(imm.hp, 1);
  assert.equal(imm.alive, true);
  assert.equal(d3.cd[0], 16, 'undying prevents kill reset');
  assert.equal(undyingBlock.log.some((e) => e.type === 'SkillReset'), false);

  // Mutual death via affliction reflect blocks SkillReset
  const mutualDeath = createBattle(404, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, skills: [l4, null, null, null], policies: [null, null, null, null] }],
      [dummy('thorns', 4, 4, 20, 0, 0, 1, 0)],
    ],
  });
  const d4 = mutualDeath.units[0];
  const thorns = mutualDeath.units[1];
  d4.hp = 5;
  d4.hpSnapshot = 5;
  d4.cadence = 3;
  d4.energy = 6;
  d4.targetId = thorns.id;
  d4.gauge = 60;
  mountStatus(mutualDeath, thorns, 'st_affliction', { sourceId: thorns.id });
  step(mutualDeath);
  assert.equal(thorns.alive, false);
  assert.equal(d4.alive, false, 'reflect kills caster on same tick');
  assert.equal(mutualDeath.log.some((e) => e.type === 'SkillReset'), false, 'dead caster does not trigger SkillReset');
});

test('h13A mirror symmetry across 30 seeds (0:0:30) and full-chain battle sanity', () => {
  const hero = MVP_HEROES.h13A;
  const fullSkills = [...hero.chain, null];
  const makeMirror = (flip) => ({
    flip,
    teams: [
      [{ hero, col: 4, row: 9, line: 1, skills: fullSkills, policies: [null, null, null, null] }],
      [{ hero, col: 4, row: 2, line: 1, skills: fullSkills, policies: [null, null, null, null] }],
    ],
  });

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
  assert.deepEqual([w0, w1, draws], [0, 0, 30], `expected 0:0:30 mirror, got ${w0}:${w1}:${draws}`);

  const sample = runBattle(SEEDS[0], makeMirror(false));
  assert.ok(sample.tick > 10 && sample.tick < 400, `reasonable duration: ${sample.tick} ticks`);
  assert.ok((sample.metrics[0].castsBySkill.sk_l2_13A ?? 0) >= 1, 'L2 fired');
  assert.ok((sample.metrics[0].castsBySkill.sk_l3_13A ?? 0) >= 1, 'L3 fired');
  assert.ok((sample.metrics[0].castsBySkill.sk_l4_13A ?? 0) >= 1, 'L4 fired');
});
