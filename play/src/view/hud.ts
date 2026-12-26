import type { Battle } from '../sim/types.js';
import { TALENT_SLOT } from '../sim/constants.js';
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
    const intentsToggle = controlButton('意图', () => {
      const visible = getComputedStyle(this.intents).display !== 'none';
      this.intents.classList.toggle('force-open', !visible);
      this.intents.classList.toggle('force-closed', visible);
    }, '展开或收起意图预告');
    controls.append(this.speedButton, this.pauseButton, skip, surrender, intentsToggle);
    this.summary.className = 'battle-summary';
    this.intents.className = 'intent-list';
    this.element.append(this.summary, controls, this.intents);

    this.cameraElement.className = 'battle-camera-controls';
    const zoomOut = controlButton('－', actions.zoomOut, '缩小视野', '缩小视野');
    const reset = controlButton('全图', actions.resetView, '复位并完整显示整个棋盘', '全图');
    const zoomIn = controlButton('＋', actions.zoomIn, '放大视野（支持双指捏合或滚轮缩放）', '放大视野');
    this.cameraElement.append(zoomOut, reset, zoomIn);
  }

  update(battle: Battle, speed: number, paused: boolean): void {
    this.speedButton.textContent = `${speed}×`;
    this.pauseButton.textContent = paused ? '继续' : '暂停';
    this.summary.textContent = `tick ${battle.tick} · ${battle.phase === 'day' ? '白昼' : '夜晚'} · 影辉 ${battle.shadow[0]}/${battle.shadow[1]}${battle.ward?.active ? ' · 绝对护壁' : ''}`;
    this.intents.replaceChildren();
    for (const unit of battle.units.filter((item) => item.alive)) {
      const row = document.createElement('div');
      const skill = unit.skills.find((item) => item?.id === unit.intent.skillId) ?? (unit.talent.id === unit.intent.skillId ? unit.talent : undefined);
      const cast = battle.casts.find((item) => item.unitId === unit.id);
      const castSlotLabel = cast?.choice.slot === TALENT_SLOT ? '天赋' : `槽 ${(cast?.choice.slot ?? 0) + 1}`;
      const action = cast
        ? `吟唱「${cast.choice.skill?.name ?? '技能'}」（${castSlotLabel}，剩 ${cast.remain} 拍）`
        : unit.intent.action === 'basic' ? '普攻' : unit.intent.action === 'wait' ? '待命' : skill?.name ?? skill?.displayName ?? '技能';
      const move = unit.intent.moveDest ? ` → (${unit.intent.moveDest.col},${unit.intent.moveDest.row})` : '';
      row.textContent = `${unit.team === 0 ? '我' : '敌'} ${unit.def.name ?? '单位'}：${action} · ${reasonLabel(unit.intent.reason)}${move}`;
      this.intents.append(row);
    }
  }
}
