import { MVP_HEROES } from '../sim/content/index.js';
import { INTEREST_CAP, INTEREST_RATE, ROUNDS } from '../run/config.js';
import type { RunHistoryEntry, Settlement } from '../run/types.js';

export function expectedInterest(gold: number): number {
  return Math.min(INTEREST_CAP, Math.floor(Math.max(0, gold) * INTEREST_RATE + 1e-9));
}

export function bossCountdownText(round: number): string {
  if (round >= ROUNDS) return `本轮为第 ${ROUNDS} 轮 Boss`;
  return `距第 ${ROUNDS} 轮 Boss 还有 ${ROUNDS - round} 轮`;
}

export function settlementGoldText(settlement: Settlement): string {
  const streakLabel = settlement.winner === 0 ? '连胜奖金' : settlement.winner === 1 ? '连败奖金' : '平局连胜中断奖金';
  const total = settlement.baseGold + settlement.streakGold + settlement.interestGold;
  return `金币合计 +${total}（基础 +${settlement.baseGold} · ${streakLabel} +${settlement.streakGold} · 利息 +${settlement.interestGold}） · 生命 -${settlement.lifeLost}`;
}

export function runHistoryTitle(entry: Pick<RunHistoryEntry, 'team' | 'enemyType'>): string {
  const names = entry.team.map((id) => MVP_HEROES[id]?.name ?? '英雄');
  return `出战：${names.join('、') || '无'} · 敌方类型：${entry.enemyType || '未知'}`;
}
