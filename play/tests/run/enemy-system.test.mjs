import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_SKILLS, ENEMY_SKILL_LIST, ENEMY_UNIT_LIST, ENEMY_UNITS, FINAL_BOSS_IDS, MID_BOSS_IDS,
  MVP_HEROES, STATUS_LIST, createBattle, describeSkill, runBattle,
} from '../../.test-dist/sim/index.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, advanceAfterSettlement, chooseEnemy, chooseOpeningHero,
  createRun, enemyUnitSetups, generateEnemyChoices, playerUnitSetups, prepareBattle, settleBattle,
} from '../../.test-dist/run/index.js';
import { SAVE_VERSION, isValidRunState } from '../../.test-dist/persistence.js';

const RAW_KEYS_RE = /\bst_[a-z0-9_]+|\bon_(applied|tick|expire|damaged|opportunity|kill)\b|\b(refresh|independent|stackPolicy|maxStacks|StatusDef)\b|\b[a-z]+_[a-z]+\b/;
const STATUS_TOKEN_RE = /\b(prey|dawn|root|sewage|affliction|breach|snare|waybill)\b/;

test('independent enemy roster and skills stay isolated from player catalog and use clean Chinese copy', () => {
  const playerHeroIds = new Set(Object.keys(MVP_HEROES));
  const playerSkillIds = new Set([
    ...ALL_SKILLS.map((s) => s.id),
    ...CODEX_CATALOG.map((e) => e.skill.id),
    ...PLAYABLE_CATALOG.map((e) => e.skill.id),
  ]);

  assert.equal(STATUS_LIST.length, 11);
  assert.equal(ENEMY_UNIT_LIST.length, 31);
  assert.equal(MID_BOSS_IDS.length, 5);
  assert.equal(FINAL_BOSS_IDS.length, 4);

  for (const unit of ENEMY_UNIT_LIST) {
    assert.equal(playerHeroIds.has(unit.id), false, `enemy ${unit.id} must not collide with player hero`);
    assert.ok(unit.summary.length >= 6);
  }
  for (const skill of ENEMY_SKILL_LIST) {
    assert.equal(playerSkillIds.has(skill.id), false, `enemy skill ${skill.id} must not pollute player pool`);
    const desc = describeSkill(skill);
    assert.equal(skill.describe, desc);
    assert.doesNotMatch(desc, RAW_KEYS_RE, `${skill.id} leaked raw key: ${desc}`);
    assert.doesNotMatch(desc, STATUS_TOKEN_RE, `${skill.id} leaked status token: ${desc}`);
    assert.doesNotMatch(desc, /间隔/, `${skill.id} used banned word`);
  }
});

test('regular rounds give two distinct risk/reward options and boss rounds give one varied boss', () => {
  const seenMidBoss = new Set();
  const seenFinalBoss = new Set();
  const seenFormations = new Set();
  let sawSixUnits = false;

  for (let s = 1; s <= 60; s++) {
    const seed = 5000 + s * 131;
    const midThisRun = new Set();
    for (let round = 1; round <= 50; round++) {
      const choices = generateEnemyChoices(seed, round);
      if (round % 10 === 0) {
        assert.equal(choices.length, 1, `round ${round} boss must have 1 option`);
        const boss = choices[0];
        assert.equal(boss.boss, true);
        assert.equal(boss.risk, 'boss');
        const leadId = boss.units[0].heroId;
        assert.equal(ENEMY_UNITS[leadId].tier, 'boss');
        if (round < 50) {
          assert.equal(boss.bossStage, 'mid');
          assert.equal(boss.bonusGold, 4);
          assert.equal(midThisRun.has(leadId), false, `mid boss ${leadId} repeated in same run seed ${seed}`);
          midThisRun.add(leadId);
          seenMidBoss.add(leadId);
        } else {
          assert.equal(boss.bossStage, 'final');
          assert.equal(boss.bonusGold, 0);
          seenFinalBoss.add(leadId);
        }
      } else {
        assert.equal(choices.length, 2, `round ${round} must offer 2 options`);
        assert.equal(choices[0].risk, 'normal');
        assert.equal(choices[0].bonusGold, 0);
        assert.equal(choices[1].risk, 'high');
        assert.ok(choices[1].bonusGold >= 2);
        assert.notEqual(choices[0].id, choices[1].id);
        for (const c of choices) {
          seenFormations.add(c.formation);
          if (c.units.length === 6) sawSixUnits = true;
          assert.ok(c.units.length >= 1 && c.units.length <= 6);
        }
      }
    }
  }

  assert.equal(seenMidBoss.size, 5, 'all 5 mid bosses appear across seeds');
  assert.equal(seenFinalBoss.size, 4, 'all 4 final bosses appear across seeds');
  assert.ok(seenFormations.has('swarm') && seenFormations.has('elite') && seenFormations.has('mixed'));
  assert.equal(sawSixUnits, true, 'swarm/mixed encounters reach 6 enemies');
});

test('six-enemy battle runs deterministically and validates team size limits properly', () => {
  const created = createRun(8888);
  const picked = chooseOpeningHero(created, created.opening[0]).state;
  const setupChoice = generateEnemyChoices(8888, 50).find((e) => e.units.length >= 4)
    ?? generateEnemyChoices(8888, 45).find((e) => e.units.length === 6);
  const playerTeam = playerUnitSetups(picked);
  const enemyTeam = enemyUnitSetups(setupChoice);

  const a = runBattle(9001, { teams: [playerTeam, enemyTeam] });
  const b = runBattle(9001, { teams: [playerTeam, enemyTeam] });
  assert.equal(a.signature, b.signature);
  assert.ok(a.tick > 0);

  // Confirm 6-enemy battle specifically
  let sixEnemy = null;
  for (let s = 1; s <= 30 && !sixEnemy; s++) {
    for (const c of generateEnemyChoices(s * 77, 45)) {
      if (c.units.length === 6) sixEnemy = c;
    }
  }
  assert.ok(sixEnemy, 'found a 6-enemy encounter');
  const sixBattle = createBattle(9002, { teams: [playerTeam, enemyUnitSetups(sixEnemy)] });
  assert.equal(sixBattle.units.filter((u) => u.team === 1).length, 6);
  const sixSummary = runBattle(9002, { teams: [playerTeam, enemyUnitSetups(sixEnemy)] });
  assert.ok(sixSummary.tick > 0 && (sixSummary.winner === 0 || sixSummary.winner === 1 || sixSummary.winner === 2));

  // Player team >4 still rejected, enemy team >6 rejected
  const fivePlayers = Array.from({ length: 5 }, (_, i) => ({ ...playerTeam[0], col: i, row: 7 }));
  assert.throws(() => createBattle(1, { teams: [fivePlayers, enemyTeam.slice(0, 1)] }), /我方上场人数/);
  const sevenEnemies = Array.from({ length: 7 }, (_, i) => ({ ...enemyTeam[0], col: i, row: 2 }));
  assert.throws(() => createBattle(1, { teams: [playerTeam, sevenEnemies] }), /敌方上场人数/);
});

test('choose_enemy opening flow, prep switching and high-risk bonus gold settlement work end to end', () => {
  assert.equal(SAVE_VERSION, 3);
  const created = createRun(4242);
  const opened = chooseOpeningHero(created, created.opening[0]);
  assert.equal(opened.ok, true);
  assert.equal(opened.state.mode, 'choose_enemy');
  assert.equal(opened.state.enemy, null);
  assert.equal(opened.state.enemyChoices.length, 2);
  assert.equal(isValidRunState(opened.state), true);

  const highOption = opened.state.enemyChoices[1];
  assert.ok(highOption.bonusGold > 0);
  const chosen = chooseEnemy(opened.state, highOption.id);
  assert.equal(chosen.ok, true);
  assert.equal(chosen.state.mode, 'battle');
  assert.equal(chosen.state.enemy.id, highOption.id);
  assert.equal(isValidRunState(chosen.state), true);

  const goldBefore = chosen.state.gold;
  const winSettled = settleBattle(chosen.state, { winner: 0, tick: 90, reason: 'clear', signature: 's1' });
  assert.equal(winSettled.lastSettlement.bonusGold, highOption.bonusGold);
  assert.equal(winSettled.gold, goldBefore + 3 + 1 + highOption.bonusGold);

  const lossSettled = settleBattle(chosen.state, { winner: 1, tick: 90, reason: 'clear', signature: 's2' });
  assert.equal(lossSettled.lastSettlement.bonusGold, 0);
  assert.equal(lossSettled.gold, goldBefore + 2 + 1);
  const retryPrep = advanceAfterSettlement(lossSettled);
  assert.equal(retryPrep.round, chosen.state.round, 'failed battle retries the same round');
  assert.equal(retryPrep.enemy.id, chosen.state.enemy.id, 'failed battle keeps current encounter');
  assert.deepEqual(retryPrep.enemyChoices.map((c) => c.id), chosen.state.enemyChoices.map((c) => c.id));
  assert.equal(retryPrep.shopRefresh, chosen.state.shopRefresh + 1);

  const prep = advanceAfterSettlement(winSettled);
  assert.equal(prep.mode, 'preparation');
  assert.equal(prep.enemyChoices.length, 2);
  assert.equal(prep.selectedEnemyId, prep.enemyChoices[0].id);

  const switched = chooseEnemy(prep, prep.enemyChoices[1].id);
  assert.equal(switched.ok, true);
  assert.equal(switched.state.mode, 'preparation');
  assert.equal(switched.state.enemy.id, prep.enemyChoices[1].id);
  const round = prepareBattle(switched.state);
  assert.ok(round.setup.teams[1].length >= 1);
});

test('reworked old enemies and new passive/mechanic enemies work in live combat and obey wave gating', async () => {
  const { resolveAction, flushEffects } = await import('../../.test-dist/sim/effects.js');
  const { getStacks } = await import('../../.test-dist/sim/statuses.js');
  const { step } = await import('../../.test-dist/sim/battle.js');
  const { evalWhen } = await import('../../.test-dist/sim/policy.js');
  const { GAUGE } = await import('../../.test-dist/sim/constants.js');

  // Wave gating: R1-5 never spawns new late enemies
  const lateMinions = new Set(['em_aegis', 'em_herald', 'em_chant', 'em_hexer']);
  const lateElites = new Set(['ee_bastion', 'ee_inquisitor', 'ee_pyromancer', 'ee_reaper']);
  for (let s = 1; s <= 25; s++) {
    for (let r = 1; r <= 5; r++) {
      for (const ch of generateEnemyChoices(3000 + s * 41, r)) {
        for (const u of ch.units) {
          assert.equal(lateMinions.has(u.heroId), false, `R${r} leaked late minion ${u.heroId}`);
          assert.equal(lateElites.has(u.heroId), false, `R${r} leaked late elite ${u.heroId}`);
        }
      }
    }
  }

  // em_shield gives shield, em_leech drains energy, em_aegis starts with shield
  const b1 = createBattle(4041, {
    teams: [
      [{ hero: MVP_HEROES.h15A, col: 4, row: 6, line: 0, skills: [null, null, null, null] }],
      [
        { hero: ENEMY_UNITS.em_shield, col: 4, row: 5, line: 0, skills: [] },
        { hero: ENEMY_UNITS.em_leech, col: 4, row: 2, line: 1, skills: [] },
        { hero: ENEMY_UNITS.em_aegis, col: 3, row: 5, line: 0, skills: [ENEMY_UNITS.em_aegis.passive] },
      ],
    ],
  });
  const [player, shUnit, leechUnit, aegisUnit] = b1.units;
  assert.equal(aegisUnit.shields.reduce((s, sh) => s + sh.amount, 0), 22, 'em_aegis passive grants 22 start shield');
  resolveAction(b1, shUnit, { band: 0, slot: -2, order: 0, kind: 'skill', skill: ENEMY_UNITS.em_shield.talent, label: '举盾', reason: 'test' }, shUnit);
  flushEffects(b1);
  assert.equal(shUnit.shields.reduce((s, sh) => s + sh.amount, 0), 24, 'em_shield grants 24 shield instead of heal');
  player.energy = 5;
  resolveAction(b1, leechUnit, { band: 2, slot: -2, order: 0, kind: 'skill', skill: ENEMY_UNITS.em_leech.talent, label: '汲条', reason: 'test' }, player);
  flushEffects(b1);
  assert.equal(player.energy, 4, 'em_leech drains 1 energy');

  // ee_reaper leaps onto farthest enemy; ee_inquisitor checks enemy_cast_recent; eb_final_arbiter 3-tick cast interruptible
  const b2 = createBattle(4042, {
    teams: [
      [
        { hero: MVP_HEROES.h15A, col: 4, row: 6, line: 0, skills: [null, null, null, null] },
        { hero: MVP_HEROES.h09A, col: 4, row: 10, line: 1, skills: [null, null, null, null] },
      ],
      [
        { hero: ENEMY_UNITS.ee_reaper, col: 4, row: 5, line: 0, skills: [...ENEMY_UNITS.ee_reaper.extraSkills] },
        { hero: ENEMY_UNITS.ee_inquisitor, col: 2, row: 2, line: 1, skills: [...ENEMY_UNITS.ee_inquisitor.extraSkills] },
        { hero: ENEMY_UNITS.eb_final_arbiter, col: 6, row: 2, line: 1, skills: [...ENEMY_UNITS.eb_final_arbiter.extraSkills, ENEMY_UNITS.eb_final_arbiter.passive] },
      ],
    ],
  });
  const [front, back, reaper, inq, arbiter] = b2.units;
  assert.equal(arbiter.shields.reduce((s, sh) => s + sh.amount, 0), 42, 'arbiter passive grants 42 start shield');
  resolveAction(b2, reaper, { band: 1, slot: -2, order: 0, kind: 'skill', skill: ENEMY_UNITS.ee_reaper.talent, label: '跃迁', reason: 'test' }, back);
  flushEffects(b2);
  assert.ok(reaper.row >= 9, `reaper should leap near backline row 10 (landed row ${reaper.row})`);
  b2.tick = 10;
  front.lastSkillCastTick = 8;
  inq.targetId = front.id;
  assert.equal(evalWhen(b2, inq, ENEMY_UNITS.ee_inquisitor.talent.when), true, 'inquisitor reads recent cast');
  b2.casts.push({
    unitId: arbiter.id, targetId: front.id, remain: 3, startedTick: b2.tick,
    choice: { band: 3, slot: 1, order: 0, kind: 'skill', skill: ENEMY_UNITS.eb_final_arbiter.extraSkills[1], label: '终律降罚', reason: 'test' },
  });
  resolveAction(b2, front, { band: 0, slot: 0, order: 0, kind: 'skill', skill: { id: 'test_int', name: '晕', cd: 1, cost: 0, band: 0, when: { type: 'always' }, effects: [{ type: 'mark', category: 'stun', ticks: 3 }] }, label: '晕', reason: 'test' }, arbiter);
  arbiter.gauge = 0;
  step(b2);
  assert.equal(b2.casts.length, 0, 'arbiter 3-tick cast must be interruptible');
  assert.ok(getStacks(arbiter, 'stun') > 0);
});
