import type { Battle } from '../sim/types.js';

export interface HudActions {
  speed: () => void;
  pause: () => void;
  skip: () => void;
  surrender: () => void;
}

export class BattleHud {
  readonly element = document.createElement('div');
  private readonly summary = document.createElement('div');
  private readonly intents = document.createElement('div');
  private readonly speedButton = document.createElement('button');
  private readonly pauseButton = document.createElement('button');

  constructor(private readonly actions: HudActions) {
    this.element.className = 'battle-hud';
    const controls = document.createElement('div');
    controls.className = 'battle-controls';
    this.speedButton.textContent = '1×';
    this.speedButton.onclick = actions.speed;
    this.pauseButton.textContent = '暂停';
    this.pauseButton.onclick = actions.pause;
    const skip = document.createElement('button');
    skip.textContent = '跳过';
    skip.onclick = actions.skip;
    const surrender = document.createElement('button');
    surrender.textContent = '投降';
    surrender.onclick = actions.surrender;
    controls.append(this.speedButton, this.pauseButton, skip, surrender);
    this.summary.className = 'battle-summary';
    this.intents.className = 'intent-list';
    this.element.append(this.summary, controls, this.intents);
  }

  update(battle: Battle, speed: number, paused: boolean): void {
    this.speedButton.textContent = `${speed}×`;
    this.pauseButton.textContent = paused ? '继续' : '暂停';
    this.summary.textContent = `tick ${battle.tick} · ${battle.phase === 'day' ? '白昼' : '夜晚'} · 影辉 ${battle.shadow[0]}/${battle.shadow[1]}${battle.ward?.active ? ' · 绝对护壁' : ''}`;
    this.intents.replaceChildren();
    for (const unit of battle.units.filter((item) => item.alive)) {
      const row = document.createElement('div');
      const skill = unit.skills.find((item) => item.id === unit.intent.skillId);
      const action = unit.intent.action === 'basic' ? '普攻' : skill?.name ?? skill?.displayName ?? unit.intent.action;
      const move = unit.intent.moveDest ? ` → (${unit.intent.moveDest.col},${unit.intent.moveDest.row})` : '';
      row.textContent = `${unit.team === 0 ? '我' : '敌'} ${unit.def.name ?? unit.def.id}：${action} · ${unit.intent.reason}${move}`;
      this.intents.append(row);
    }
  }
}
