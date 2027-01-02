import { buildReport } from '../sim/report.js';
import { BAND_NAMES } from '../sim/describe.js';
import { SUBPHASE_LABELS } from '../sim/constants.js';
import type { Battle, BattleEvent, SubPhase } from '../sim/types.js';
import {
  categoryLabel, endReasonLabel, reasonLabel, skillDisplayName, statusName, triggerLabel,
} from './labels.js';

function battlePhaseLabel(subPhase: SubPhase, hell = false): string {
  const base = SUBPHASE_LABELS[subPhase] ?? '白天';
  return hell ? `${base}（炼狱）` : base;
}

export function formatKeyEventText(event: BattleEvent, unitLabel: (id: string | undefined) => string): string {
  if (event.type === 'ResonanceActivated') {
    const side = event.team === 0 ? '我方' : '敌方';
    const faction = typeof event.data?.faction === 'string' ? event.data.faction : '';
    const title = typeof event.data?.title === 'string' ? event.data.title : '';
    const count = typeof event.data?.count === 'number' ? event.data.count : (event.value ?? 2);
    const summary = typeof event.data?.summary === 'string' ? event.data.summary : '';
    return `开局 · 派系共鸣（${side}）：${faction}（${count}人）激活「${title}」— ${summary}`;
  }
  if (event.type === 'WardBroken') {
    return `第 ${event.tick} 拍 · 破防：敌方绝对护壁失效`;
  }
  if (event.type === 'UnitDisplaced') {
    const dir = event.data?.dir === 'swap' ? '交换位置' : event.data?.dir === 'pull' ? '拉拽' : '击退';
    const from = event.from ? `(${event.from.col},${event.from.row})` : '';
    const to = event.to ? `(${event.to.col},${event.to.row})` : '';
    return `第 ${event.tick} 拍 · 位移：${unitLabel(event.unitId)} 使 ${unitLabel(event.targetId)}${dir}${from && to ? `（${from} → ${to}）` : ''}`;
  }
  if (event.type === 'StatusTriggered') {
    const statusId = typeof event.data?.statusId === 'string' ? event.data.statusId : '';
    const trigger = typeof event.data?.trigger === 'string' ? event.data.trigger : '';
    const stacks = typeof event.data?.stacks === 'number' ? event.data.stacks : 1;
    return `第 ${event.tick} 拍 · 状态触发：${unitLabel(event.unitId)} 的「${statusName(statusId)}」在${triggerLabel(trigger)}触发（${stacks} 层）`;
  }
  if (event.type === 'TotemPulse') {
    const pos = event.from ? `(${event.from.col},${event.from.row})` : '场上';
    const pulled = typeof event.data?.pulled === 'number' ? event.data.pulled : 0;
    const hit = typeof event.data?.hit === 'number' ? event.data.hit : 0;
    return `第 ${event.tick} 拍 · 磁塔脉冲：${unitLabel(event.unitId)} 在 ${pos} 释放脉冲（拉拽 ${pulled} 人，命中 ${hit} 人）`;
  }
  if (event.type === 'ClockAdvanced') {
    const rawSub = event.data?.subPhase;
    const subPhase: SubPhase = (typeof rawSub === 'string' && rawSub in SUBPHASE_LABELS ? rawSub : 'dawn') as SubPhase;
    const hell = Boolean(event.data?.hell);
    return `第 ${event.tick} 拍 · 催钟快进：${unitLabel(event.unitId)} 推进时钟 +${event.value ?? 0} 拍（当前${battlePhaseLabel(subPhase, hell)}）`;
  }
  if (event.type === 'PhaseChanged') {
    return `第 ${event.tick} 拍 · 相位切换：进入黑夜`;
  }
  if (event.type === 'HellEntered') {
    return `第 ${event.tick} 拍 · 炼狱降临：全伤害提高 25%`;
  }
  if (event.type === 'FatalLinkTriggered') {
    const targetsLen = Array.isArray(event.data?.targets) ? event.data.targets.length : 1;
    const count = typeof event.data?.count === 'number' ? event.data.count : targetsLen;
    return `第 ${event.tick} 拍 · 连坐传导：${unitLabel(event.unitId)} 受击向 ${count} 名连坐队友各传导 ${event.value ?? 0} 点伤害`;
  }
  if (event.type === 'CharmAttack') {
    const actionText = event.data?.selfBacklash ? '孤立反噬自身' : `受魅惑攻击 ${unitLabel(event.targetId)}`;
    return `第 ${event.tick} 拍 · 魅惑出手：${unitLabel(event.unitId)} ${actionText}，造成 ${event.value ?? 0} 点伤害`;
  }
  if (event.type === 'DamageRedirected') {
    return `第 ${event.tick} 拍 · 援护代承：${unitLabel(event.targetId)} 为 ${unitLabel(event.unitId)} 代为承受 ${event.value ?? 0} 点伤害`;
  }
  if (event.type === 'DamageShared') {
    const count = typeof event.data?.count === 'number' ? event.data.count : 2;
    return `第 ${event.tick} 拍 · 涓流平摊：${unitLabel(event.unitId)} 等 ${count} 名连线队友均分 ${event.value ?? 0} 点伤害`;
  }
  if (event.type === 'ShieldBroken') {
    return `第 ${event.tick} 拍 · 破盾反炸：${unitLabel(event.unitId)} 的爆裂护盾击破并触发反震`;
  }
  if (event.type === 'DebtSettled') {
    return `第 ${event.tick} 拍 · 期票清算：${unitLabel(event.unitId)} 对 ${unitLabel(event.targetId)} 结算记账造成 ${event.value ?? 0} 点伤害`;
  }
  if (event.type === 'DeathLegacy') {
    return `第 ${event.tick} 拍 · 遗嘱兑现：${unitLabel(event.unitId)} 阵亡为 ${event.value ?? 0} 名队友兑现遗嘱契约`;
  }
  if (event.type === 'DeathBillDetonated') {
    return `第 ${event.tick} 拍 · 死账爆裂：${unitLabel(event.unitId)} 阵亡引爆催命账单`;
  }
  if (event.type === 'BuffStolen') {
    return `第 ${event.tick} 拍 · 窃取增益：${unitLabel(event.unitId)} 从 ${unitLabel(event.targetId)} 窃取 ${event.value ?? 0} 项增益`;
  }
  if (event.type === 'DebuffTransferred') {
    const actionText = event.data?.fallback ? '附加兜底负面' : `转嫁 ${event.value ?? 0} 项负面`;
    return `第 ${event.tick} 拍 · 转嫁负面：${unitLabel(event.unitId)} 向 ${unitLabel(event.targetId)} ${actionText}`;
  }
  if (event.type === 'AtkStolen') {
    return `第 ${event.tick} 拍 · 窃取攻击：${unitLabel(event.unitId)} 从 ${unitLabel(event.targetId)} 窃取 ${event.value ?? 0} 点攻击`;
  }
  if (event.type === 'StatusMounted' && event.data?.category === 'exile') {
    return `第 ${event.tick} 拍 · ${categoryLabel('exile')}离场：${unitLabel(event.unitId)} 被放逐出战场`;
  }
  return `第 ${event.tick} 拍 · 吟唱作废：${unitLabel(event.unitId)} 的「${skillDisplayName(event.skillId)}」${event.reason ? `（${reasonLabel(event.reason)}）` : ''}`;
}

function cellsText(cells: Array<{ col: number; row: number }> | undefined): string {
  if (!cells?.length) return '';
  const shown = cells.slice(0, 4).map((cell) => `(${cell.col},${cell.row})`).join('、');
  return `${shown}${cells.length > 4 ? ` 等 ${cells.length} 格` : ''}`;
}

export class ReportPanel {
  readonly element = document.createElement('section');

  constructor(battle: Battle, abandoned = false) {
    const report = buildReport(battle);
    this.element.className = 'report-panel';
    const title = document.createElement('h2');
    title.textContent = `${abandoned ? '弃局 · ' : ''}${report.winner === 0 ? '胜利' : report.winner === 1 ? '失败' : '平局'} · ${report.tick} 拍 · ${endReasonLabel(report.reason)}`;
    this.element.append(title);

    const unitLabel = (id: string | undefined): string => {
      const unit = id ? battle.units.find((item) => item.id === id) : undefined;
      return unit ? `${unit.team === 0 ? '我方' : '敌方'}「${unit.def.name ?? '单位'}」` : '目标单位';
    };
    const phaseText = battlePhaseLabel(report.subPhase, report.hell);
    const summary = document.createElement('p');
    summary.textContent = `终局原因：${endReasonLabel(report.reason)} · 总伤害 ${report.totalDamage[0]} : ${report.totalDamage[1]} · 出手 ${report.totalActions} 次 · 终局${phaseText}`;
    this.element.append(summary);

    const topHeading = document.createElement('h3');
    topHeading.textContent = '胜负手（伤害前三与代表出手）';
    this.element.append(topHeading);
    const top = document.createElement('ol');
    top.className = 'report-top';
    for (const row of report.topDamage) {
      const item = document.createElement('li');
      const headline = document.createElement('strong');
      headline.textContent = `${unitLabel(row.unitId)}：累计 ${row.damage} 伤害`;
      item.append(headline);
      if (row.representative) {
        const rep = document.createElement('p');
        const band = typeof row.representative.data?.band === 'number' ? row.representative.data.band : undefined;
        rep.textContent = `代表出手：第 ${row.representative.tick} 拍 · ${row.representative.skillId ? `「${skillDisplayName(row.representative.skillId)}」` : '普攻'}${band !== undefined ? `（${BAND_NAMES[band] ?? '基础'}档）` : ''} 命中 ${unitLabel(row.representative.targetId)}，造成 ${row.representative.value ?? 0} 点伤害`;
        item.append(rep);
      } else {
        const empty = document.createElement('p');
        empty.textContent = '本局尚无代表性出手';
        item.append(empty);
      }
      top.append(item);
    }
    this.element.append(top);

    const conditions = document.createElement('details');
    const summaryNode = document.createElement('summary');
    summaryNode.textContent = `条件回放（${report.conditions.length} 条）与关键事件（${report.keyEvents.length} 条）`;
    conditions.append(summaryNode);
    const list = document.createElement('div');
    list.className = 'report-events';
    for (const event of report.conditions) {
      const row = document.createElement('p');
      const reasonText = event.reason ? reasonLabel(event.reason) : '';
      const bandText = event.band !== undefined && !reasonText.includes('档') ? `${BAND_NAMES[event.band] ?? '基础'}档` : '';
      const targetText = event.damage > 0
        ? `命中 ${unitLabel(event.targetId)}${event.cells.length ? `（${cellsText(event.cells)}）` : ''}`
        : `作用于 ${unitLabel(event.targetId)}${event.cells.length ? `（${cellsText(event.cells)}）` : ''}`;
      const outcomeText = event.damage > 0 ? `造成 ${event.damage} 点伤害` : '功能/状态生效';
      row.textContent = [
        `第 ${event.tick} 拍`, unitLabel(event.unitId),
        bandText, reasonText,
        `→ ${event.skillId ? `「${skillDisplayName(event.skillId)}」` : '普攻'}`,
        targetText, outcomeText,
      ].filter(Boolean).join(' · ');
      list.append(row);
    }
    if (report.keyEvents.length) {
      const keyHeading = document.createElement('h4');
      keyHeading.textContent = '关键局面事件';
      list.append(keyHeading);
    }
    for (const event of report.keyEvents) {
      list.append(this.keyEventRow(event, unitLabel));
    }
    conditions.append(list);
    this.element.append(conditions);
  }

  private keyEventRow(event: BattleEvent, unitLabel: (id: string | undefined) => string): HTMLElement {
    const row = document.createElement('p');
    row.className = 'report-key-event';
    row.textContent = formatKeyEventText(event, unitLabel);
    return row;
  }

  destroy(): void {
    this.element.remove();
  }
}
