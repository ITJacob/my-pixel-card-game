import type { Battle } from '../sim/types.js';
import { PHASE_SEGMENT_TICKS, TALENT_SLOT, TICK_MS } from '../sim/constants.js';
import { reasonLabel } from './labels.js';

export interface HudActions {
  speed: () => void;
  pause: () => void;
  skip: () => void;
  surrender: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetView: () => void;
}

function controlButton(text: string, action: () => void, title: string, ariaLabel = title): HTMLButtonElement {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = text;
  element.title = title;
  element.setAttribute('aria-label', ariaLabel);
  element.onclick = action;
  return element;
}

export class BattleHud {
  readonly element = document.createElement('div');
  readonly cameraElement = document.createElement('div');
  private readonly summary = document.createElement('div');
  private readonly intents = document.createElement('div');
  private readonly speedButton = document.createElement('button');
  private readonly pauseButton = document.createElement('button');

  constructor(private readonly actions: HudActions) {
    this.element.className = 'battle-hud';
    const controls = document.createElement('div');
    controls.className = 'battle-controls';
    this.speedButton.textContent = '1×';
    this.speedButton.type = 'button';
    this.speedButton.onclick = actions.speed;
    this.pauseButton.textContent = '暂停';
    this.pauseButton.type = 'button';
    this.pauseButton.onclick = actions.pause;
    const skip = controlButton('跳过', actions.skip, '跳过观战直接结算');
    const surrender = controlButton('弃局', actions.surrender, '放弃观战并推进至真实终局（需确认）');
    const reset = controlButton('全图', actions.resetView, '复位视角（滚轮或双指缩放，拖动平移）', '全图');
    controls.append(this.speedButton, this.pauseButton, skip, surrender, reset);
    this.summary.className = 'battle-summary';
    this.intents.className = 'intent-list';
    this.element.append(this.summary, controls, this.intents);

    this.cameraElement.className = 'battle-camera-controls';
  }

  update(battle: Battle, speed: number, paused: boolean): void {
    this.speedButton.textContent = `${speed}×`;
    this.pauseButton.textContent = paused ? '继续' : '暂停';
    const phaseName = battle.phase === 'night' ? '☾ 黑夜' : '☀ 白天';
    const endTick = Math.ceil(battle.tick / PHASE_SEGMENT_TICKS) * PHASE_SEGMENT_TICKS;
    const remainSec = Math.max(0, Math.ceil((endTick - battle.tick) * TICK_MS / 1000));
    this.summary.dataset.phase = battle.phase;
    this.summary.dataset.hell = battle.hell ? '1' : '0';
    this.summary.textContent = `${phaseName}${battle.hell ? ' · 🔥 炼狱' : ''} · 剩 ${remainSec} 秒${battle.ward?.active ? ' · 护壁' : ''}`;
    this.intents.replaceChildren();
    this.intents.title = '我方存活单位当前行动意向';
    for (const unit of battle.units.filter((item) => item.alive && item.team === 0)) {
      const row = document.createElement('div');
      const skill = unit.skills.find((item) => item?.id === unit.intent.skillId) ?? (unit.talent.id === unit.intent.skillId ? unit.talent : undefined);
      const cast = battle.casts.find((item) => item.unitId === unit.id);
      const castSlotLabel = cast?.choice.slot === TALENT_SLOT ? '天赋' : `槽 ${(cast?.choice.slot ?? 0) + 1}`;
      const action = cast
        ? `吟唱「${cast.choice.skill?.name ?? '技能'}」（剩 ${cast.remain} 拍）`
        : unit.intent.action === 'basic' ? '普攻' : unit.intent.action === 'wait' ? '移动/待命' : skill?.name ?? skill?.displayName ?? '技能';
      row.textContent = `${unit.team === 0 ? '我' : '敌'}·${unit.def.name ?? '单位'}：${action}`;
      row.title = `${reasonLabel(unit.intent.reason)}${unit.intent.moveDest ? ` → (${unit.intent.moveDest.col},${unit.intent.moveDest.row})` : ''}`;
      this.intents.append(row);
    }
  }
}
