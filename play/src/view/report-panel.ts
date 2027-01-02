import { buildReport } from '../sim/report.js';
import { BAND_NAMES } from '../sim/describe.js';
import { SUBPHASE_LABELS } from '../sim/constants.js';
import type { Battle, BattleEvent, SubPhase } from '../sim/types.js';
import {
  endReasonLabel, reasonLabel, skillDisplayName, statusName, triggerLabel,
} from './labels.js';

function battlePhaseLabel(subPhase: SubPhase, hell = false): string {
  const base = SUBPHASE_LABELS[subPhase] ?? '白天';
  return hell ? `${base}（炼狱）` : base;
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
    if (event.type === 'ResonanceActivated') {
      const side = event.team === 0 ? '我方' : '敌方';
      const faction = typeof event.data?.faction === 'string' ? event.data.faction : '';
      const title = typeof event.data?.title === 'string' ? event.data.title : '';
      const count = typeof event.data?.count === 'number' ? event.data.count : (event.value ?? 2);
      const summary = typeof event.data?.summary === 'string' ? event.data.summary : '';
      row.textContent = `开局 · 派系共鸣（${side}）：${faction}（${count}人）激活「${title}」— ${summary}`;
    } else if (event.type === 'WardBroken') {
      row.textContent = `第 ${event.tick} 拍 · 破防：敌方绝对护壁失效`;
    } else if (event.type === 'UnitDisplaced') {
      const dir = event.data?.dir === 'swap' ? '交换位置' : event.data?.dir === 'pull' ? '拉拽' : '击退';
      const from = event.from ? `(${event.from.col},${event.from.row})` : '';
      const to = event.to ? `(${event.to.col},${event.to.row})` : '';
      row.textContent = `第 ${event.tick} 拍 · 位移：${unitLabel(event.unitId)} 使 ${unitLabel(event.targetId)}${dir}${from && to ? `（${from} → ${to}）` : ''}`;
    } else if (event.type === 'StatusTriggered') {
      const statusId = typeof event.data?.statusId === 'string' ? event.data.statusId : '';
      const trigger = typeof event.data?.trigger === 'string' ? event.data.trigger : '';
      const stacks = typeof event.data?.stacks === 'number' ? event.data.stacks : 1;
      row.textContent = `第 ${event.tick} 拍 · 状态触发：${unitLabel(event.unitId)} 的「${statusName(statusId)}」在${triggerLabel(trigger)}触发（${stacks} 层）`;
    } else {
      row.textContent = `第 ${event.tick} 拍 · 吟唱作废：${unitLabel(event.unitId)} 的「${skillDisplayName(event.skillId)}」${event.reason ? `（${reasonLabel(event.reason)}）` : ''}`;
    }
    return row;
  }

  destroy(): void {
    this.element.remove();
  }
}
