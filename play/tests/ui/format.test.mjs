import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bossCountdownText, expectedInterest, runHistoryTitle, settlementGoldText } from '../../.test-dist/ui/format.js';

test('run-end history hover title summarizes team without dumping battle log JSON', () => {
  const title = runHistoryTitle({ team: ['h04A', 'h05B'], enemyType: '冲突前压' });
  assert.match(title, /出战/);
  assert.match(title, /冲突前压/);
  assert.doesNotMatch(title, /[{}[\]"\\]/);
  assert.ok(!title.includes('tick":'));

  const source = readFileSync('src/ui/app.ts', 'utf8');
  assert.ok(!source.includes('冻结 Setup'));
  assert.ok(!source.includes('entry.signature}'));
});

test('preparation economy helpers compute interest cap, boss countdown and separated settlement rewards', () => {
  assert.equal(expectedInterest(49), 4);
  assert.equal(expectedInterest(50), 5);
  assert.equal(expectedInterest(200), 5);
  assert.match(bossCountdownText(1), /第 10 轮 Boss/);
  assert.match(bossCountdownText(1), /49 轮/);
  assert.match(bossCountdownText(10), /中段 Boss/);
  assert.match(bossCountdownText(50), /本轮.*终局 Boss/);

  const winText = settlementGoldText({ round: 2, winner: 0, reason: 'clear', baseGold: 3, streakGold: 1, interestGold: 2, bonusGold: 3, lifeLost: 0 });
  assert.match(winText, /基础 \+3/);
  assert.match(winText, /连胜奖金 \+1/);
  assert.match(winText, /利息 \+2/);
  assert.match(winText, /赏金 \+3/);
  const lossText = settlementGoldText({ round: 3, winner: 1, reason: 'clear', baseGold: 0, streakGold: 2, interestGold: 1, bonusGold: 0, lifeLost: 1 });
  assert.match(lossText, /连败奖金 \+2/);
  assert.match(lossText, /生命 -1/);

  const source = readFileSync('src/ui/app.ts', 'utf8');
  for (const marker of ['chainDepthProgress', 'policyControls', 'setPolicy', 'swapHeroPositions', 'inspectSkillPurchase', '沿用缺省', 'topIntelBtn', 'settlementGoldText', 'run-end-loadout']) {
    assert.ok(source.includes(marker), `app.ts should wire ${marker}`);
  }
  assert.ok(!source.includes("foot.append(node('span', 'codex-id', skill.id))"));
});
