import { createBattle, summarize } from '../sim/battle.js';
import { MVP_HEROES, skillById } from '../sim/content/index.js';
import { BattleView } from '../view/battle-view.js';
import {
  advanceAfterSettlement, buyHero, buySkill, chooseOpeningHero, createRun,
  prepareBattle, refreshShop, setHeroActive, setHeroPosition, settleBattle,
} from '../run/index.js';
import type { CommandResult, RunState } from '../run/types.js';
import type { Battle } from '../sim/types.js';
import { installMode, onInstallAvailabilityChange, requestAppInstall, type AppInstallMode } from '../pwa.js';

function node(tag: string, className = '', text = ''): HTMLElement {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function button(text: string, action: () => void, disabled = false): HTMLButtonElement {
  const element = document.createElement('button');
  element.textContent = text;
  element.onclick = action;
  element.disabled = disabled;
  return element;
}

const heroName = (id: string): string => MVP_HEROES[id]?.name ?? id;
const skillName = (id: string | null): string => {
  if (!id) return '空槽';
  const skill = skillById(id);
  return skill.name ?? skill.displayName ?? id;
};

export class App {
  private run: RunState;
  private battleView: BattleView | null = null;
  private notice = '';
  private installHint = '';
  private installHintEl: HTMLElement | null = null;

  constructor(private readonly root: HTMLElement, seed = 20261222) {
    this.run = createRun(seed);
  }

  start(): void {
    onInstallAvailabilityChange(() => {
      if (this.root.querySelector('.opening-screen')) this.renderOpening();
    });
    this.renderOpening();
  }

  private apply(result: CommandResult): void {
    this.notice = result.ok ? '' : result.reason ?? '操作失败';
    this.run = result.state;
    this.renderPreparation();
  }

  private clearView(): void {
    this.battleView?.destroy();
    this.battleView = null;
    this.installHintEl = null;
    this.root.replaceChildren();
  }

  private header(title: string): HTMLElement {
    const header = node('header', 'app-header');
    header.append(node('h1', '', title));
    const stats = node('div', 'run-stats',
      `轮次 ${this.run.round}/50 · 生命 ${this.run.life} · 金币 ${this.run.gold} · 出战 ${this.run.team.length}/4 · 种子 ${this.run.runSeed}`);
    header.append(stats);
    return header;
  }

  private renderOpening(): void {
    this.clearView();
    const screen = node('main', 'opening-screen');
    screen.append(node('h1', '', '简笔画自动战斗构筑'));
    screen.append(node('p', 'lede', '选择一名免费英雄开始。出战人数可以是 1–4 人，后续在整备期扩充名册与技能链。'));
    const seedRow = node('label', 'seed-input', '主种子 ');
    const input = document.createElement('input');
    input.type = 'number';
    input.value = String(this.run.runSeed);
    input.onchange = () => {
      this.run = createRun(Number(input.value) || 20261222);
      this.renderOpening();
    };
    seedRow.append(input);
    screen.append(seedRow);
    const cards = node('div', 'hero-grid');
    for (const heroId of this.run.opening) {
      const hero = MVP_HEROES[heroId];
      const card = node('article', 'hero-card');
      card.append(node('h2', '', hero.name ?? hero.id));
      card.append(node('p', 'tag', `${hero.faction} · ${hero.line === 0 ? '前排' : '后排'} · 射程 ${hero.range}`));
      card.append(node('p', '', `生命 ${hero.hp} · 攻击 ${hero.atk} · 速率 ${hero.rate}`));
      card.append(node('p', '', `天赋：${skillName(hero.talent.id)}`));
      card.append(button('选择英雄', () => {
        const result = chooseOpeningHero(this.run, heroId);
        if (result.ok) {
          this.run = result.state;
          this.startBattle();
        }
      }));
      cards.append(card);
    }
    screen.append(cards);
    const mode = installMode();
    if (mode || this.installHint) {
      const installRow = node('div', 'install-row');
      if (mode) {
        installRow.append(button(mode === 'prompt' ? '安装到手机桌面' : '安装为独立 App', () => {
          void this.handleInstall(mode);
        }));
      }
      this.installHintEl = node('p', 'install-hint', this.installHint);
      this.installHintEl.hidden = !this.installHint;
      installRow.append(this.installHintEl);
      screen.append(installRow);
    }
    this.root.append(screen);
  }

  private showInstallHint(): void {
    if (this.installHintEl?.isConnected) {
      this.installHintEl.textContent = this.installHint;
      this.installHintEl.hidden = !this.installHint;
    }
  }

  private async handleInstall(mode: AppInstallMode): Promise<void> {
    if (mode !== 'prompt') {
      this.installHint = '在 Safari 中点底部「分享」图标 → 下滑选择「添加到主屏幕」，即可像 App 一样独立打开。';
      this.showInstallHint();
      return;
    }
    this.installHint = '正在打开系统安装面板…';
    this.showInstallHint();
    const outcome = await requestAppInstall();
    this.installHint = outcome === 'accepted'
      ? '已添加到主屏幕，之后可直接从桌面图标启动。'
      : '已取消安装；也可在浏览器菜单中选择「安装应用」或「添加到主屏幕」。';
    this.showInstallHint();
  }

  private async startBattle(): Promise<void> {
    this.clearView();
    const prepared = prepareBattle(this.run);
    this.run = prepared.state;
    const battle = createBattle(prepared.seed, prepared.setup);
    const screen = node('main', 'battle-screen');
    screen.append(this.header(`第 ${this.run.round} 轮 · ${this.run.enemy?.name ?? ''}`));
    const host = node('div', 'battle-host');
    screen.append(host);
    this.root.append(screen);
    this.battleView = new BattleView(host, battle, (ended) => this.battleEnded(host, ended));
    await this.battleView.init();
  }

  private battleEnded(host: HTMLElement, battle: Battle): void {
    if (this.run.mode !== 'battle') return;
    this.run = settleBattle(this.run, summarize(battle));
    const settlement = this.run.lastSettlement;
    const bar = node('div', 'settlement-bar');
    const summary = node('div', 'settlement-strip',
      `结算：金币 +${(settlement?.baseGold ?? 0) + (settlement?.streakGold ?? 0) + (settlement?.interestGold ?? 0)}（利息 ${settlement?.interestGold ?? 0}）· 生命 -${settlement?.lifeLost ?? 0}`);
    bar.append(summary);
    bar.append(button(this.run.ended ? '查看战役结果' : '进入整备期', () => {
      if (this.run.ended) this.renderRunEnd();
      else {
        this.run = advanceAfterSettlement(this.run);
        this.renderPreparation();
      }
    }));
    host.append(bar);
  }

  private renderPreparation(): void {
    this.clearView();
    const screen = node('main', 'preparation-screen');
    screen.append(this.header(`第 ${this.run.round} 轮整备`));
    if (this.notice) screen.append(node('div', 'notice', this.notice));
    screen.append(this.enemyPanel());
    const columns = node('div', 'prep-columns');
    const left = node('div', 'prep-main');
    left.append(this.formationPanel(), this.loadoutPanel());
    const right = node('div', 'prep-side');
    right.append(this.heroShopPanel(), this.skillShopPanel());
    columns.append(left, right);
    screen.append(columns);
    screen.append(button('冻结 Setup 并开战', () => void this.startBattle(), this.run.team.length < 1));
    this.root.append(screen);
  }

  private enemyPanel(): HTMLElement {
    const panel = node('section', 'panel enemy-panel');
    panel.append(node('h2', '', `敌方情报 · ${this.run.enemy?.name ?? ''}`));
    const list = node('div', 'enemy-list');
    for (const unit of this.run.enemy?.units ?? []) {
      const row = node('div', 'enemy-unit');
      row.append(node('strong', '', heroName(unit.heroId)));
      row.append(node('span', '', ` (${unit.col},${unit.row}) · ${unit.skillIds.map(skillName).join(' / ')}`));
      list.append(row);
    }
    panel.append(list);
    return panel;
  }

  private formationPanel(): HTMLElement {
    const panel = node('section', 'panel');
    panel.append(node('h2', '', `名册与站位 · ${this.run.team.length}/4`));
    const roster = node('div', 'roster-list');
    let selected = this.run.team[0];
    for (const heroId of Object.keys(this.run.roster)) {
      const active = this.run.team.includes(heroId);
      const row = node('div', `roster-row${active ? ' active' : ''}`);
      row.append(button(heroName(heroId), () => {
        selected = heroId;
        roster.querySelectorAll('.selected').forEach((item) => item.classList.remove('selected'));
        row.classList.add('selected');
      }));
      row.append(button(active ? '下阵' : '上阵', () => this.apply(setHeroActive(this.run, heroId, !active))));
      roster.append(row);
    }
    panel.append(roster, node('p', 'hint', '先选英雄，再点击己方格位调整站位。'));
    const grid = node('div', 'formation-grid');
    for (let row = 6; row < 12; row++) {
      for (let col = 0; col < 9; col++) {
        const occupant = this.run.team.find((id) => this.run.roster[id].col === col && this.run.roster[id].row === row);
        const cell = button(occupant ? heroName(occupant).slice(0, 2) : `${col},${row}`, () => {
          this.apply(setHeroPosition(this.run, selected, col, row));
        });
        cell.className = occupant ? 'occupied' : '';
        grid.append(cell);
      }
    }
    panel.append(grid);
    return panel;
  }

  private loadoutPanel(): HTMLElement {
    const panel = node('section', 'panel');
    panel.append(node('h2', '', '4 槽装配与前置链'));
    for (const heroId of this.run.team) {
      const hero = this.run.roster[heroId];
      const row = node('div', 'loadout-row');
      row.append(node('strong', '', heroName(heroId)));
      const slots = node('div', 'slot-list');
      hero.slots.forEach((skillId, index) => {
        const skill = node('span', `slot slot-${index}`, `${index === 0 ? '天赋' : `槽 ${index}`} · ${skillName(skillId)}`);
        slots.append(skill);
      });
      row.append(slots);
      panel.append(row);
    }
    return panel;
  }

  private heroShopPanel(): HTMLElement {
    const panel = node('section', 'panel hero-shop-panel');
    panel.append(node('h2', '', '英雄商店'));
    panel.append(node('p', 'hint', '价格按已购买次数为 30 / 50 / 75；购买后需在名册中上阵。'));
    for (const heroId of this.run.heroShop) {
      const row = node('div', 'shop-row');
      row.append(node('span', '', heroName(heroId)));
      row.append(button('购买', () => this.apply(buyHero(this.run, heroId)), this.run.purchasedHeroes >= 3));
      panel.append(row);
    }
    if (!this.run.heroShop.length) panel.append(node('p', '', '英雄已买齐'));
    this.run.heroShop.length && this.run.purchasedHeroes >= 3 && panel.append(node('p', 'hint', '既有三档英雄价格已用完，其余内容留待后续扩展。'));
    return panel;
  }

  private skillShopPanel(): HTMLElement {
    const panel = node('section', 'panel skill-shop');
    const title = node('div', 'shop-title');
    title.append(node('h2', '', '技能商店 · 4 槽'));
    title.append(button('刷新 · 1 金', () => this.apply(refreshShop(this.run)), this.run.gold < 1));
    panel.append(title);
    for (const offer of this.run.shop) {
      const skill = skillById(offer.skillId);
      const card = node('article', 'skill-offer');
      card.append(node('h3', '', skillName(skill.id)));
      card.append(node('p', 'tag', `${offer.rarity ?? '未定档'} · ${offer.price} 金 · ${skill.chainLevel ?? '基础'}`));
      card.append(node('p', 'skill-desc', skill.describe ?? '机制说明待补充'));
      const controls = node('div', 'buy-controls');
      const heroSelect = document.createElement('select');
      for (const heroId of this.run.team) {
        const option = document.createElement('option');
        option.value = heroId;
        option.textContent = heroName(heroId);
        heroSelect.append(option);
      }
      const slotSelect = document.createElement('select');
      for (let slot = 1; slot <= 3; slot++) {
        const option = document.createElement('option');
        option.value = String(slot);
        option.textContent = `槽 ${slot}`;
        slotSelect.append(option);
      }
      controls.append(heroSelect, slotSelect, button('购买', () => {
        this.apply(buySkill(this.run, offer.id, heroSelect.value, Number(slotSelect.value)));
      }));
      card.append(controls);
      panel.append(card);
    }
    return panel;
  }

  private renderRunEnd(): void {
    this.clearView();
    const screen = node('main', 'run-end-screen');
    screen.append(node('h1', '', this.run.ended?.outcome === 'victory' ? '通关第 50 轮' : '战役结束'));
    screen.append(node('p', 'lede', `${this.run.ended?.reason ?? ''} · 到达轮次 ${this.run.round} · 剩余生命 ${this.run.life}`));
    screen.append(node('p', '', `购买英雄 ${this.run.stats.heroPurchases} · 购买技能 ${this.run.stats.skillPurchases} · 刷新 ${this.run.stats.refreshes}`));
    const history = node('div', 'history-list');
    for (const entry of this.run.history) {
      history.append(node('div', '', `轮 ${entry.round} · ${entry.enemyType} · ${entry.winner === 0 ? '胜' : '负'} · ${entry.tick} tick · 生命 ${entry.lifeAfter}`));
    }
    screen.append(history);
    screen.append(button('使用新种子重开', () => {
      const values = new Uint32Array(1);
      crypto.getRandomValues(values);
      this.run = createRun(values[0]);
      this.renderOpening();
    }));
    this.root.append(screen);
  }
}
