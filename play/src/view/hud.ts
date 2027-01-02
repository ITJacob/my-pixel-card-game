import type { Battle } from '../sim/types.js';
import { SUBPHASE_TICKS, TALENT_SLOT, TICK_MS } from '../sim/constants.js';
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

const SUBPHASE_ICON_LABELS: Record<Battle['subPhase'], string> = {
  dawn: '🌅 黎明',
  morning: '🌤 晨午',
  noon: '☀ 正午',
  dusk: '🌆 傍晚',
  evening: '☾ 夜晚',
  midnight: '🌑 深夜',
};

export function hudClockSummary(battle: Battle): { text: string; remainSec: number; clockTick: number } {
  const phaseName = SUBPHASE_ICON_LABELS[battle.subPhase] ?? (battle.phase === 'night' ? '☾ 夜晚' : '☀ 正午');
  const clockTick = battle.tick + battle.clockBonus;
  const endTick = Math.ceil(Math.max(1, clockTick) / SUBPHASE_TICKS) * SUBPHASE_TICKS;
  const remainSec = Math.max(0, Math.ceil((endTick - clockTick) * TICK_MS / 1000));
  const clockNote = battle.clockBonus > 0 ? ` · ⏩ +${battle.clockBonus}拍` : '';
  const text = `${phaseName}${battle.hell ? ' · 🔥 炼狱' : ''} · 剩 ${remainSec} 秒${clockNote}${battle.ward?.active ? ' · 护壁' : ''}`;
  return { text, remainSec, clockTick };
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

  setVisible(visible: boolean): void {
    this.element.hidden = !visible;
    this.cameraElement.hidden = !visible;
  }

  update(battle: Battle, speed: number, paused: boolean): void {
    this.speedButton.textContent = `${speed}×`;
    this.pauseButton.textContent = paused ? '继续' : '暂停';
    const clock = hudClockSummary(battle);
    this.summary.dataset.phase = battle.phase;
    this.summary.dataset.subphase = battle.subPhase;
    this.summary.dataset.hell = battle.hell ? '1' : '0';
    this.summary.textContent = clock.text;
    this.intents.replaceChildren();
    this.intents.title = '我方存活单位当前行动意向';
    for (const unit of battle.units.filter((item) => item.alive && item.team === 0)) {
      const row = document.createElement('div');
      const skill = unit.skills.find((item) => item?.id === unit.intent.skillId) ?? (unit.talent.id === unit.intent.skillId ? unit.talent : undefined);
      const cast = battle.casts.find((item) => item.unitId === unit.id);
      const hasStatus = (cat: string) => unit.statuses.some((st) => st.remain > 0 && st.category === cat);
      const castSlotLabel = cast?.choice.slot === TALENT_SLOT ? '天赋' : `槽 ${(cast?.choice.slot ?? 0) + 1}`;
      void castSlotLabel;
      const action = hasStatus('exile')
        ? '放逐离场'
        : hasStatus('charm')
          ? '魅惑攻友'
          : hasStatus('stun')
            ? '眩晕'
            : hasStatus('sleep')
              ? '沉睡'
              : cast
                ? `吟唱「${cast.choice.skill?.name ?? '技能'}」（剩 ${cast.remain} 拍）`
                : unit.intent.action === 'basic' ? '普攻' : unit.intent.action === 'wait' ? '移动/待命' : skill?.name ?? skill?.displayName ?? '技能';
      row.textContent = `${unit.team === 0 ? '我' : '敌'}·${unit.def.name ?? '单位'}：${action}`;
      row.title = `${reasonLabel(unit.intent.reason)}${unit.intent.moveDest ? ` → (${unit.intent.moveDest.col},${unit.intent.moveDest.row})` : ''}`;
      this.intents.append(row);
    }
  }
}
