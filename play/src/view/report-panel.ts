import { buildReport } from '../sim/report.js';
import type { Battle } from '../sim/types.js';
import { reasonLabel, skillDisplayName } from './labels.js';

export class ReportPanel {
  readonly element = document.createElement('section');

  constructor(battle: Battle, abandoned = false) {
    const report = buildReport(battle);
    this.element.className = 'report-panel';
    const title = document.createElement('h2');
    title.textContent = `${abandoned ? '放弃观战 · ' : ''}${report.winner === 0 ? '胜利' : report.winner === 1 ? '失败' : '平局'} · ${report.tick} tick`;
    this.element.append(title);
    const unitLabel = (id: string): string => {
      const unit = battle.units.find((item) => item.id === id);
      return unit ? `${unit.team === 0 ? '我' : '敌'}·${unit.def.name ?? '单位'}` : '单位';
    };
    const phaseText = report.phase === 'day' ? '白昼' : report.phase === 'night' ? '夜晚' : '相位';
    const summary = document.createElement('p');
    summary.textContent = `总伤害 ${report.totalDamage[0]} : ${report.totalDamage[1]} · 出手 ${report.totalActions} · ${phaseText} · 影辉 ${report.shadow.join('/')}`;
    this.element.append(summary);
    const top = document.createElement('ol');
    for (const row of report.topDamage) {
      const item = document.createElement('li');
      item.textContent = `${unitLabel(row.unitId)}：${row.damage} 伤害`;
      top.append(item);
    }
    this.element.append(top);
    const conditions = document.createElement('details');
    const summaryNode = document.createElement('summary');
    summaryNode.textContent = '条件回放与关键事件';
    conditions.append(summaryNode);
    const list = document.createElement('div');
    list.className = 'report-events';
    for (const event of report.conditions.slice(-12)) {
      const row = document.createElement('p');
      row.textContent = [
        `第 ${event.tick} tick`, unitLabel(event.unitId), skillDisplayName(event.skillId),
        event.reason ? reasonLabel(event.reason) : '', `${event.damage} 伤害`,
      ].filter(Boolean).join(' · ');
      list.append(row);
    }
    conditions.append(list);
    this.element.append(conditions);
  }
}
