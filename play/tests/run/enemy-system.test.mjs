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

  assert.equal(STATUS_LIST.length, 26);
  assert.ok(ENEMY_UNIT_LIST.length >= 21);
  assert.equal(MID_BOSS_IDS.length, 4);
  assert.equal(FINAL_BOSS_IDS.length, 3);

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

  for (let s = 1; s <= 40; s++) {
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

  assert.equal(seenMidBoss.size, 4, 'all 4 mid bosses appear across seeds');
  assert.equal(seenFinalBoss.size, 3, 'all 3 final bosses appear across seeds');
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
  assert.equal(lossSettled.gold, goldBefore + 1);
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
