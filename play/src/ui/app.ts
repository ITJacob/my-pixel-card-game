import { createBattle, summarize } from '../sim/battle.js';
import {
  ENEMY_UNIT_LIST, MVP_HEROES, STATUS_LIST, anySkillById, anyUnitDef, anyUnitName, skillById,
} from '../sim/content/index.js';
import { BattleView } from '../view/battle-view.js';
import {
  bandLabel, categoryLabel, endReasonLabel, relatedStatuses, skillSummary,
  statusFullText, statusName,
} from '../view/labels.js';
import {
  CODEX_CATALOG, HERO_OFFER_CHANCE_PERCENT, HERO_PRICES, MAX_TEAM, MIN_ROUND, PITY_K, PLAYABLE_CATALOG, QUOTAS, REFRESH_COST,
  advanceAfterSettlement, buyHero, buySkill, catalogPrice, chainDepthProgress, chooseEnemy, chooseOpeningHero, createRun,
  heroPrice, inspectSkillPurchase, prepareBattle, refreshShop, scaledEnemySkill, setHeroActive, setHeroPosition,
  settleBattle, swapHeroPositions,
} from '../run/index.js';
import { describeSkill } from '../sim/describe.js';
import type { CommandResult, EnemyIntel, RunState, ShopOffer } from '../run/types.js';
import type { Battle, SkillDef, StatusDef } from '../sim/types.js';
import { installMode, onInstallAvailabilityChange, requestAppInstall, type AppInstallMode } from '../pwa.js';
import { renderHexMap } from './hex-map.js';
import { attachTip, closeTipsNow, helpDot, tipChip } from './tips.js';
import { closeGameDialog, confirmDialog, showContentModal } from './dialog.js';
import { bossCountdownText, expectedInterest, runHistoryTitle, settlementGoldText } from './format.js';
import { iconStat, iconStatRow, skillMetaBar, unitStatsBar } from './icons.js';
import {
  browserStorage, buildRunRecord, clearRecords, clearSavedRun, createRunId,
  loadRecords, loadSavedRun, rankRecords, saveRecord, saveRun, summarizeRecords,
  type StorageLike,
} from '../persistence.js';

function node(tag: string, className = '', text = ''): HTMLElement {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function button(text: string, action: () => void, disabled = false, className = ''): HTMLButtonElement {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = text;
  element.onclick = action;
  element.disabled = disabled;
  if (className) element.className = className;
  return element;
}

const WIKI_URL = './wiki/';

type ScreenName = 'home' | 'opening' | 'choose-enemy' | 'battle' | 'preparation' | 'records' | 'codex' | 'run-end';
type PrepTab = 'formation' | 'loadout' | 'skill-shop';
type CodexTab = 'heroes' | 'enemies' | 'skills' | 'statuses';

const PREP_TABS: Array<{ id: PrepTab; label: string; title: string }> = [
  { id: 'formation', label: '布阵', title: '调整上阵名册与站位：点选己子后点另一己子换位、点空格移动' },
  { id: 'loadout', label: '装配', title: '查看独立天赋与 4 个装配槽；点技能或状态标签看详情' },
  { id: 'skill-shop', label: '商店', title: '技能与新英雄共用 4 格货架；买技能时直接点选目标槽位' },
];

const heroName = (id: string): string => anyUnitName(id);

const skillName = (id: string | null | undefined): string => {
  if (!id) return '空槽';
  try {
    const skill = anySkillById(id);
    return skill.name ?? skill.displayName ?? '未命名技能';
  } catch {
    return '未知技能';
  }
};

const tierBadgeText = (tier?: string): string => (
  tier === 'boss' ? 'Boss' : tier === 'elite' ? '精英' : tier === 'minion' ? '小怪' : '敌方'
);

const riskBadgeText = (enemy: EnemyIntel): string => (
  enemy.risk === 'boss'
    ? (enemy.bossStage === 'final' ? '终局 Boss' : '中段 Boss')
    : enemy.risk === 'high' ? `高危 +${enemy.bonusGold}金` : '常规'
);

const formationBadgeText = (formation: EnemyIntel['formation']): string => (
  formation === 'boss' ? '首领战' : formation === 'swarm' ? '群怪' : formation === 'elite' ? '精英' : '精英+群怪'
);

const levelLabel = (skill: SkillDef): string => {
  if (skill.chainLevel === 'L0') return '天赋';
  return skill.chainLevel ?? (skill.prerequisite ? '进阶' : '基础');
};

function randomSeed(): number {
  try {
    const values = new Uint32Array(1);
    crypto.getRandomValues(values);
    return values[0];
  } catch {
    return Math.floor(Math.random() * 0xffffffff);
  }
}

function formatTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const date = new Date(ms);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function codexPageSize(tab: CodexTab, width: number, height: number): number {
  const unit = tab === 'heroes' ? 200 : tab === 'enemies' ? 165 : tab === 'skills' ? 135 : 125;
  const cols = width >= 1000 ? 3 : width >= 640 ? 2 : 1;
  const rows = Math.max(1, Math.floor((height - 235) / unit));
  const max = tab === 'heroes' ? 6 : tab === 'enemies' ? 9 : tab === 'skills' ? 15 : 21;
  return Math.min(max, Math.max(cols, rows * cols));
}

export class App {
  private run: RunState;
  private runId = createRunId();
  private screen: ScreenName = 'home';
  private battleView: BattleView | null = null;
  private battleToken = 0;
  private notice = '';
  private noticeSeq = 0;
  private installHint = '';
  private prepTab: PrepTab = 'formation';
  private selectedHeroId = '';
  private loadoutHeroId = '';
  private intelFocusKey = '';
  private sidePanelMode: 'ally' | 'enemy' = 'ally';
  private prepBodyEl: HTMLElement | null = null;
  private prepStatsEl: HTMLElement | null = null;
  private prepMetaEl: HTMLElement | null = null;
  private prepStartBtn: HTMLButtonElement | null = null;
  private codexTab: CodexTab = 'heroes';
  private codexPage = 1;
  private codexQuery = '';
  private codexLevel = '';
  private codexEnemyTier = '';
  private codexResultsEl: HTMLElement | null = null;
  private recordsPage = 1;
  private recordsContentEl: HTMLElement | null = null;
  private runEndPage = 1;
  private storage: StorageLike | null;

  constructor(private readonly root: HTMLElement, seed = 20261222, storage?: StorageLike | null) {
    this.run = createRun(seed);
    this.storage = storage !== undefined ? storage : browserStorage();
  }

  start(): void {
    onInstallAvailabilityChange(() => {
      if (this.screen === 'home') this.renderHome();
    });
    window.addEventListener('resize', () => {
      if (this.screen === 'codex') this.renderCodexResults();
      else if (this.screen === 'records') this.renderRecordsContent();
      else if (this.screen === 'run-end') this.renderRunEndHistory();
    });
    this.renderHome();
  }

  private persist(): void {
    if (this.run.ended || this.run.mode === 'ended') {
      clearSavedRun(this.storage);
      return;
    }
    saveRun(this.storage, this.run, this.runId);
  }

  private syncFinishedRecord(): void {
    const record = buildRunRecord(this.run, this.runId);
    if (record) saveRecord(this.storage, record);
  }

  private setNotice(message: string): void {
    this.notice = message;
    this.noticeSeq++;
  }

  private clearView(): void {
    closeTipsNow();
    closeGameDialog(false);
    this.battleToken++;
    this.battleView?.destroy();
    this.battleView = null;
    this.prepBodyEl = null;
    this.prepStatsEl = null;
    this.prepMetaEl = null;
    this.prepStartBtn = null;
    this.codexResultsEl = null;
    this.recordsContentEl = null;
    this.root.replaceChildren();
  }

  private apply(result: CommandResult): void {
    this.setNotice(result.ok ? '' : result.reason ?? '操作失败');
    this.run = result.state;
    if (result.ok) this.persist();
    if (this.screen === 'preparation') this.refreshPreparation();
  }

  private wikiAnchor(label: string, className = ''): HTMLAnchorElement {
    const link = document.createElement('a');
    link.href = WIKI_URL;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.className = `wiki-link ${className}`.trim();
    link.textContent = label;
    return link;
  }

  private openHome(): void {
    this.clearView();
    this.setNotice('');
    this.renderHome();
  }

  private leaveRunToHome(): void {
    if (this.run.ended || this.run.mode === 'ended') {
      this.syncFinishedRecord();
      clearSavedRun(this.storage);
    } else {
      this.persist();
    }
    this.openHome();
  }

  private leaveEndedRunHome(): void {
    this.syncFinishedRecord();
    clearSavedRun(this.storage);
    this.run = createRun(randomSeed());
    this.runId = createRunId();
    this.openHome();
  }

  private homeMenuItem(label: string, desc: string, action: () => void, extraClass = '', disabled = false): HTMLButtonElement {
    const item = button('', action, disabled, `home-menu-item ${extraClass}`.trim());
    item.append(node('span', 'menu-label', label));
    if (desc) item.append(node('span', 'menu-desc', desc));
    return item;
  }

  private renderHome(): void {
    this.clearView();
    this.screen = 'home';
    const screen = node('main', 'screen home-screen');

    const hero = node('div', 'home-hero');
    hero.append(node('h1', 'home-title', '简笔画自动战斗构筑'));
    screen.append(hero);

    const saved = loadSavedRun(this.storage);
    const records = loadRecords(this.storage);
    const summary = summarizeRecords(records);

    const menu = node('nav', 'home-menu');
    menu.setAttribute('aria-label', '主菜单');
    menu.append(
      this.homeMenuItem('新游戏', '', () => void this.startNewGame(), 'menu-new'),
      this.homeMenuItem(
        '继续游戏',
        saved ? `第 ${saved.run.round} 轮 · 生命 ${saved.run.life}` : '',
        () => this.continueGame(),
        'menu-continue',
        !saved,
      ),
      this.homeMenuItem(
        '记录/排名',
        summary.total > 0 ? `最高第 ${summary.bestRound} 轮` : '',
        () => this.openRecords(),
        'menu-records',
      ),
      this.homeMenuItem('图鉴', '', () => this.openCodex('heroes'), 'menu-codex'),
    );
    screen.append(menu);

    const footer = node('div', 'home-footer');
    footer.append(this.wikiAnchor('资料 Wiki ↗', 'home-wiki-link'));
    footer.append(helpDot('进度与排名只存在这台设备的浏览器里；打完整局或主动结束战役后才会计入记录。', '存档说明'));
    const mode = installMode();
    if (mode) {
      footer.append(button(mode === 'prompt' ? '安装到桌面' : '安装 App', () => {
        void this.handleInstall(mode);
      }, false, 'install-btn'));
    }
    if (this.installHint) footer.append(node('p', 'install-hint', this.installHint));
    screen.append(footer);

    this.root.append(screen);
  }

  private async startNewGame(): Promise<void> {
    const existing = loadSavedRun(this.storage);
    if (existing && existing.run.mode !== 'opening' && existing.run.mode !== 'ended') {
      const ok = await confirmDialog({
        title: '开始新游戏？',
        message: `已有一场未打完的战役（第 ${existing.run.round} 轮）。开始新游戏会覆盖当前进度。`,
        confirmText: '覆盖并开新局',
        cancelText: '继续旧战役',
        danger: true,
      });
      if (!ok) return;
    }
    this.run = createRun(randomSeed());
    this.runId = createRunId();
    this.resetRunUiState();
    this.persist();
    this.renderOpening();
  }

  private resetRunUiState(): void {
    this.setNotice('');
    this.prepTab = 'formation';
    this.selectedHeroId = '';
    this.loadoutHeroId = '';
    this.intelFocusKey = '';
    this.sidePanelMode = 'ally';
    this.runEndPage = 1;
  }

  private continueGame(): void {
    const saved = loadSavedRun(this.storage);
    if (!saved) {
      this.renderHome();
      return;
    }
    this.clearView();
    this.run = saved.run;
    this.runId = saved.runId;
    this.resetRunUiState();
    if (this.run.mode === 'opening') {
      this.renderOpening();
      return;
    }
    if (this.run.mode === 'choose_enemy') {
      this.renderChooseEnemy();
      return;
    }
    if (this.run.mode === 'preparation') {
      this.renderPreparation();
      return;
    }
    if (this.run.mode === 'settlement') {
      try {
        this.run = advanceAfterSettlement(this.run);
        this.persist();
      } catch (error) {
        this.setNotice(error instanceof Error ? error.message : '无法进入下一轮');
      }
      this.renderPreparation();
      return;
    }
    if (this.run.mode === 'battle' && this.run.team.length >= 1 && this.run.enemy) {
      void this.startBattle();
      return;
    }
    if (this.run.mode === 'ended') {
      this.syncFinishedRecord();
      this.renderRunEnd();
      return;
    }
    this.renderOpening();
  }

  private async handleInstall(mode: AppInstallMode): Promise<void> {
    if (mode !== 'prompt') {
      this.installHint = '在 Safari 中点底部「分享」图标 → 下滑选择「添加到主屏幕」，即可像 App 一样独立打开。';
      if (this.screen === 'home') this.renderHome();
      return;
    }
    this.installHint = '正在打开系统安装面板…';
    if (this.screen === 'home') this.renderHome();
    const outcome = await requestAppInstall();
    this.installHint = outcome === 'accepted'
      ? '已添加到主屏幕，之后可直接从桌面图标启动。'
      : '已取消安装；也可在浏览器菜单中选择「安装应用」或「添加到主屏幕」。';
    if (this.screen === 'home') this.renderHome();
  }

  private subTopbar(title: string, active: 'records' | 'codex'): HTMLElement {
    const header = node('header', 'sub-topbar');
    const left = node('div', 'sub-topbar-left');
    left.append(
      button('← 首页', () => this.openHome(), false, 'back-home-btn'),
      node('h1', '', title),
    );
    const nav = node('nav', 'sub-nav');
    nav.setAttribute('aria-label', '资料页面导航');
    if (active === 'records') nav.append(button('图鉴', () => this.openCodex(this.codexTab), false, 'nav-to-codex'));
    else nav.append(button('记录/排名', () => this.openRecords(), false, 'nav-to-records'));
    nav.append(this.wikiAnchor('Wiki ↗', 'sub-nav-wiki'));
    header.append(left, nav);
    return header;
  }

  private renderOpening(): void {
    this.clearView();
    this.screen = 'opening';
    const screen = node('main', 'screen opening-screen');

    const top = node('header', 'opening-topbar');
    top.append(button('← 返回首页', () => {
      if (this.run.mode === 'opening') this.persist();
      this.openHome();
    }, false, 'back-home-btn'));
    const seedBox = node('div', 'seed-controls');
    const label = node('label', 'seed-label', '种子');
    label.setAttribute('for', 'opening-seed-input');
    const input = document.createElement('input');
    input.id = 'opening-seed-input';
    input.type = 'number';
    input.className = 'seed-input-field';
    input.value = String(this.run.runSeed);
    input.setAttribute('aria-label', '主种子');
    input.onchange = () => {
      const parsed = Number(input.value);
      const nextSeed = input.value.trim() !== '' && Number.isFinite(parsed) ? Math.trunc(parsed) : randomSeed();
      this.run = createRun(nextSeed);
      this.setNotice('');
      this.persist();
      this.renderOpening();
    };
    const randomBtn = button('换一批', () => {
      this.run = createRun(randomSeed());
      this.setNotice('');
      this.persist();
      this.renderOpening();
    }, false, 'seed-random-btn');
    randomBtn.title = '使用新的随机主种子并重摇三名候选英雄';
    seedBox.append(label, input, randomBtn);
    top.append(seedBox);
    screen.append(top);

    const intro = node('div', 'opening-intro');
    intro.append(
      node('h2', '', '选一名英雄出发'),
      helpDot('开局免费三选一；战斗中纯观战。之后每轮整备可在同一商店买英雄（凑齐最多 4 人出战）或买专属/通用技能（独立天赋外还有 4 个装配槽）。', '玩法简述'),
    );
    screen.append(intro);

    const cards = node('div', 'hero-grid');
    for (const heroId of this.run.opening) {
      const hero = MVP_HEROES[heroId];
      const card = node('article', 'hero-card');
      card.dataset.heroId = heroId;
      const main = node('div', 'hero-card-main');
      main.append(node('h3', 'hero-name', hero.name ?? hero.displayName ?? hero.id));
      main.append(node('p', 'tag', hero.faction ?? ''));
      main.append(unitStatsBar({ hp: hero.hp, atk: hero.atk, rate: hero.rate, range: hero.range, line: hero.line }));
      const talentBox = node('div', 'talent-box');
      talentBox.append(node('div', 'talent-name', `天赋 · ${skillName(hero.talent.id)}`));
      talentBox.append(node('p', 'talent-desc', skillSummary(hero.talent)));
      attachTip(talentBox, () => this.buildSkillTipContent(hero.talent));
      main.append(talentBox);
      if (hero.chain?.length) {
        const chainBox = node('div', 'chain-links-box');
        chainBox.append(node('span', 'chain-links-label', '专属链'));
        hero.chain.forEach((chainSkill, index) => {
          if (index > 0) chainBox.append(node('span', 'chain-arrow', '→'));
          chainBox.append(tipChip(skillName(chainSkill.id), () => this.buildSkillTipContent(chainSkill), 'chain-skill-chip'));
        });
        main.append(chainBox);
      }
      card.append(main);
      card.append(button('选择英雄', () => {
        const result = chooseOpeningHero(this.run, heroId);
        if (!result.ok) {
          this.setNotice(result.reason ?? '选择失败');
          this.renderOpening();
          return;
        }
        this.run = result.state;
        this.selectedHeroId = heroId;
        this.loadoutHeroId = heroId;
        this.prepTab = 'formation';
        this.setNotice('');
        this.persist();
        if (this.run.mode === 'choose_enemy') this.renderChooseEnemy();
        else void this.startBattle();
      }, false, 'choose-hero-btn'));
      cards.append(card);
    }
    screen.append(cards);
    if (this.notice) screen.append(this.noticeToast(this.notice));
    this.root.append(screen);
  }

  private renderChooseEnemy(): void {
    this.clearView();
    this.screen = 'choose-enemy';
    const screen = node('main', 'screen choose-enemy-screen');

    const top = node('header', 'opening-topbar');
    top.append(button('← 返回首页', () => {
      this.persist();
      this.openHome();
    }, false, 'back-home-btn'));
    const chosenId = this.run.team[0];
    if (chosenId) {
      const chip = iconStatRow([
        { kind: 'hp', value: this.run.life, label: '生命' },
        { kind: 'gold', value: this.run.gold, label: '金币' },
      ], 'opening-stats-bar');
      top.append(node('span', 'tag', heroName(chosenId)), chip);
    }
    screen.append(top);

    const intro = node('div', 'opening-intro');
    intro.append(
      node('h2', '', `第 ${this.run.round} 轮 · 选择首战对手`),
      helpDot('每轮普通遭遇提供两个选项：常规更稳健，高危更难但胜利额外奖励金币。点击单位标签可查看技能与属性详情。', '遭遇规则'),
    );
    screen.append(intro);

    const grid = node('div', 'encounter-grid');
    for (const enemy of this.run.enemyChoices) {
      const card = node('article', `encounter-card risk-${enemy.risk}`);
      card.dataset.enemyId = enemy.id;
      const head = node('div', 'encounter-card-head');
      head.append(
        node('span', `risk-badge is-${enemy.risk}`, riskBadgeText(enemy)),
        node('span', 'tag', `${formationBadgeText(enemy.formation)} · ${enemy.units.length} 敌`),
      );
      const body = node('div', 'encounter-card-body');
      body.append(head, node('h3', 'encounter-title', enemy.name), node('p', 'encounter-summary', enemy.summary));
      const chips = node('div', 'enemy-skill-chips');
      for (const unit of enemy.units) {
        const def = anyUnitDef(unit.heroId);
        const label = `${tierBadgeText(unit.tier)}·${heroName(unit.heroId)}`;
        chips.append(tipChip(label, () => {
          const box = node('div', 'tip-skill-box');
          box.append(node('div', 'tip-title', `${heroName(unit.heroId)}（${tierBadgeText(unit.tier)}）`));
          box.append(unitStatsBar({ hp: unit.hp ?? def?.hp, atk: unit.atk ?? def?.atk, rate: def?.rate, range: def?.range, line: unit.line }));
          for (const skillId of unit.skillIds) {
            const sk = scaledEnemySkill(skillId, unit.dmgScalePct);
            box.append(skillMetaBar(sk));
            box.append(node('p', 'tip-line', `${skillName(skillId)}：${describeSkill(sk)}`));
          }
          return box;
        }, `enemy-tier-chip tier-${unit.tier ?? 'minion'}`));
      }
      body.append(chips);
      card.append(body);
      card.append(button(enemy.bonusGold > 0 ? `挑战（胜奖 +${enemy.bonusGold}金）` : '挑战此敌', () => {
        const result = chooseEnemy(this.run, enemy.id);
        if (!result.ok) {
          this.setNotice(result.reason ?? '选择对手失败');
          this.renderChooseEnemy();
          return;
        }
        this.run = result.state;
        this.setNotice('');
        this.persist();
        void this.startBattle();
      }, false, `choose-enemy-btn${enemy.risk === 'high' ? ' is-high' : ''}`));
      grid.append(card);
    }
    screen.append(grid);
    if (this.notice) screen.append(this.noticeToast(this.notice));
    this.root.append(screen);
  }

  private noticeToast(text: string): HTMLElement {
    const seq = this.noticeSeq;
    const toast = node('div', 'notice-toast', text);
    toast.setAttribute('role', 'status');
    toast.title = '点击关闭提示';
    toast.onclick = () => {
      if (this.noticeSeq === seq) this.setNotice('');
      toast.remove();
    };
    window.setTimeout(() => {
      if (this.noticeSeq === seq && toast.isConnected) {
        this.setNotice('');
        toast.remove();
      }
    }, 3200);
    return toast;
  }

  private async startBattle(): Promise<void> {
    this.clearView();
    let prepared: ReturnType<typeof prepareBattle>;
    let battle: Battle;
    try {
      prepared = prepareBattle(this.run);
      battle = createBattle(prepared.seed, prepared.setup);
    } catch (error) {
      this.setNotice(error instanceof Error ? error.message : '当前无法开战');
      if (this.run.mode === 'battle') this.run = { ...this.run, mode: 'preparation' };
      this.renderPreparation();
      return;
    }
    this.run = prepared.state;
    this.persist();
    this.screen = 'battle';
    const token = this.battleToken;

    const screen = node('main', 'screen battle-screen');
    const header = node('header', 'app-header battle-header');
    const titleBox = node('div', 'battle-title-box');
    titleBox.append(node('h1', '', `第 ${this.run.round} 轮 · ${this.run.enemy?.name ?? ''}`));
    titleBox.append(iconStatRow([
      { kind: 'hp', value: this.run.life, label: '生命' },
      { kind: 'gold', value: this.run.gold, label: '金币' },
    ], 'run-stats'));
    header.append(titleBox);
    header.append(button('保存回首页', () => {
      if (this.run.mode === 'battle') this.persist();
      this.openHome();
    }, false, 'battle-home-btn'));
    screen.append(header);
    const host = node('div', 'battle-host');
    screen.append(host);
    this.root.append(screen);

    const view = new BattleView(host, battle, (ended) => this.battleEnded(host, ended, token));
    this.battleView = view;
    try {
      await view.init();
      if (token !== this.battleToken || this.battleView !== view) view.destroy();
    } catch (error) {
      if (token === this.battleToken) {
        this.setNotice(error instanceof Error ? error.message : '战场初始化失败');
        this.openHome();
      }
    }
  }

  private battleEnded(host: HTMLElement, battle: Battle, token: number): void {
    if (token !== this.battleToken || this.screen !== 'battle' || !host.isConnected || this.run.mode !== 'battle') return;
    this.run = settleBattle(this.run, summarize(battle));
    this.persist();
    if (this.run.ended) this.syncFinishedRecord();
    const settlement = this.run.lastSettlement;
    const bar = node('div', 'settlement-bar');
    bar.append(node('div', 'settlement-strip',
      settlement ? `结算：${settlementGoldText(settlement)}` : '结算完成'));
    const actions = node('div', 'settlement-actions');
    const nextLabel = this.run.ended
      ? '查看战役结果'
      : settlement?.winner === 0
        ? '进入下一轮整备'
        : `整备重战第 ${this.run.round} 轮`;
    actions.append(button(nextLabel, () => {
      if (this.run.ended) {
        this.syncFinishedRecord();
        this.renderRunEnd();
      } else {
        this.run = advanceAfterSettlement(this.run);
        this.resetRunUiStateForNextRound();
        this.persist();
        this.renderPreparation();
      }
    }, false, 'settlement-next-btn'));
    actions.append(button('返回首页', () => this.leaveRunToHome(), false, 'settlement-home-btn'));
    bar.append(actions);
    host.append(bar);
  }

  private resetRunUiStateForNextRound(): void {
    this.prepTab = 'formation';
    this.setNotice('');
    this.intelFocusKey = '';
    this.sidePanelMode = 'ally';
    this.runEndPage = 1;
    if (!this.run.team.includes(this.selectedHeroId)) this.selectedHeroId = this.run.team[0] ?? '';
  }

  private renderPreparation(): void {
    this.clearView();
    this.screen = 'preparation';
    const screen = node('main', 'screen preparation-screen');

    const header = node('header', 'app-header prep-header');
    const titleBox = node('div', 'prep-title-box');
    const isRetry = Boolean(
      this.run.lastSettlement
      && this.run.lastSettlement.winner !== 0
      && this.run.lastSettlement.round === this.run.round,
    );
    titleBox.append(node('h1', '', `第 ${this.run.round} 轮整备${isRetry ? '（重战）' : ''}`));
    this.prepStatsEl = node('div', 'run-stats prep-stats');
    titleBox.append(this.prepStatsEl);
    header.append(titleBox);
    const headerActions = node('div', 'header-actions');
    const topIntelBtn = button(`敌情 ${this.run.enemy?.units.length ?? 0}`, () => this.openEnemyDetailModal(), false, 'open-intel-btn prep-intel-btn');
    headerActions.append(topIntelBtn);
    headerActions.append(button('首页', () => {
      this.persist();
      this.openHome();
    }, false, 'prep-home-btn'));
    this.prepStartBtn = button('开战', () => void this.startBattle(), this.run.team.length < 1, 'prep-start-btn');
    headerActions.append(this.prepStartBtn);
    header.append(headerActions);
    screen.append(header);

    const toolbar = node('div', 'prep-toolbar');
    const tabs = node('nav', 'prep-tabs');
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', '整备页面导航');
    for (const tab of PREP_TABS) {
      const tabBtn = button(tab.label, () => {
        this.switchPrepTab(tab.id);
      }, false, `prep-tab-btn prep-tab-${tab.id}`);
      tabBtn.dataset.tab = tab.id;
      tabBtn.title = tab.title;
      tabBtn.setAttribute('role', 'tab');
      tabs.append(tabBtn);
    }
    toolbar.append(tabs);
    this.prepMetaEl = node('div', 'prep-meta-line');
    toolbar.append(this.prepMetaEl);
    screen.append(toolbar);

    this.prepBodyEl = node('section', 'prep-body');
    screen.append(this.prepBodyEl);
    this.root.append(screen);
    this.refreshPreparation();
  }

  private ensurePrepSelection(): void {
    const rosterIds = Object.keys(this.run.roster);
    if (!this.selectedHeroId || !this.run.roster[this.selectedHeroId]) {
      this.selectedHeroId = this.run.team[0] ?? rosterIds[0] ?? '';
    }
    if (!this.loadoutHeroId || !this.run.roster[this.loadoutHeroId]) {
      this.loadoutHeroId = this.selectedHeroId || rosterIds[0] || '';
    }
  }

  private refreshPreparation(): void {
    if (!this.prepBodyEl || !this.prepStatsEl || !this.prepMetaEl) return;
    closeTipsNow();
    this.ensurePrepSelection();
    const statsBar = iconStatRow([
      { kind: 'hp', value: this.run.life, label: '生命' },
      { kind: 'gold', value: this.run.gold, label: '金币' },
      { kind: 'team', value: `${this.run.team.length}/${MAX_TEAM}`, label: '出战' },
    ], 'prep-stats-icons');
    attachTip(statsBar, `预计利息 +${expectedInterest(this.run.gold)} 金 · 连胜 ${this.run.streakWin} · 连败 ${this.run.streakLoss} · ${bossCountdownText(this.run.round)} · 种子 ${this.run.runSeed}`);
    this.prepStatsEl.replaceChildren(statsBar);
    if (this.prepStartBtn) {
      this.prepStartBtn.disabled = this.run.team.length < 1;
      this.prepStartBtn.textContent = '开战';
    }
    this.prepBodyEl.parentElement?.querySelectorAll<HTMLButtonElement>('.prep-tab-btn').forEach((tabBtn) => {
      const active = tabBtn.dataset.tab === this.prepTab;
      tabBtn.classList.toggle('active', active);
      tabBtn.setAttribute('aria-selected', String(active));
    });

    const choices = this.run.enemyChoices;
    const settlement = this.run.lastSettlement;
    this.prepMetaEl.replaceChildren();
    if (choices.length >= 2) {
      const picker = node('div', 'encounter-picker');
      picker.setAttribute('role', 'group');
      picker.setAttribute('aria-label', '选择本轮对手');
      for (const option of choices) {
        const active = this.run.enemy?.id === option.id;
        const btn = button(
          `${riskBadgeText(option)} · ${formationBadgeText(option.formation)} ${option.units.length}敌`,
          () => {
            if (active) {
              this.showEnemyPanel();
              return;
            }
            this.sidePanelMode = 'enemy';
            this.apply(chooseEnemy(this.run, option.id));
          },
          false,
          `encounter-choice-btn risk-${option.risk}${active ? ' active' : ''}`,
        );
        btn.dataset.enemyId = option.id;
        btn.setAttribute('aria-pressed', String(active));
        attachTip(btn, () => {
          const box = node('div', 'tip-skill-box');
          box.append(node('div', 'tip-title', `${option.name}（${riskBadgeText(option)}）`));
          box.append(node('p', 'tip-line', option.summary));
          if (settlement) box.append(node('p', 'tip-line', `上轮结算：${settlementGoldText(settlement)}`));
          return box;
        });
        picker.append(btn);
      }
      this.prepMetaEl.append(picker);
    } else {
      const enemy = this.run.enemy;
      const bossBtn = button(
        enemy ? `${riskBadgeText(enemy)} · ${enemy.name}` : '查看对手',
        () => this.showEnemyPanel(),
        false,
        `encounter-boss-pill${enemy?.boss ? ' is-boss' : ''}`,
      );
      if (enemy) {
        attachTip(bossBtn, () => {
          const box = node('div', 'tip-skill-box');
          box.append(node('div', 'tip-title', enemy.name));
          box.append(node('p', 'tip-line', enemy.summary));
          if (settlement) box.append(node('p', 'tip-line', `上轮结算：${settlementGoldText(settlement)}`));
          return box;
        });
      }
      this.prepMetaEl.append(bossBtn);
    }
    if (settlement) {
      this.prepMetaEl.append(helpDot(
        `上轮结果：${settlement.winner === 0 ? '胜利' : settlement.winner === 1 ? '失败' : '平局'}（${endReasonLabel(settlement.reason)}）\n${settlementGoldText(settlement)}`,
        '上轮结算',
      ));
    }

    const panel = this.buildPrepTabPanel();
    this.prepBodyEl.replaceChildren(panel);
    const intelBtn = this.prepBodyEl.parentElement?.querySelector<HTMLButtonElement>('.open-intel-btn');
    if (intelBtn) intelBtn.textContent = `敌情 ${this.run.enemy?.units.length ?? 0}`;
    this.prepBodyEl.parentElement?.querySelector('.notice-toast')?.remove();
    if (this.notice) this.prepBodyEl.parentElement?.append(this.noticeToast(this.notice));
  }

  private buildPrepTabPanel(): HTMLElement {
    switch (this.prepTab) {
      case 'formation': return this.formationPanel();
      case 'loadout': return this.loadoutPanel();
      case 'skill-shop': return this.shopPanel();
    }
  }

  private switchPrepTab(tab: PrepTab): void {
    this.prepTab = tab;
    this.setNotice('');
    this.refreshPreparation();
  }

  private showEnemyPanel(focusKey = ''): void {
    if (focusKey) this.intelFocusKey = focusKey;
    if ((window.innerWidth || 1024) <= 900) {
      this.openEnemyDetailModal(focusKey || this.intelFocusKey);
      return;
    }
    this.prepTab = 'formation';
    this.sidePanelMode = 'enemy';
    this.setNotice('');
    this.refreshPreparation();
  }

  private openSkillDetailModal(skill: SkillDef, heroId?: string): void {
    const content = node('div', 'modal-section');
    content.append(skillMetaBar(skill, 'modal-skill-meta'));
    content.append(node('p', 'modal-desc', describeSkill(skill)));
    const related = relatedStatuses(skill);
    if (related.length) {
      const statusList = node('div', 'modal-status-list');
      for (const info of related) {
        const row = node('div', `modal-status-item role-${info.role}`);
        row.append(
          node('div', 'tip-status-tag', info.role === 'read' ? `条件读取 · ${info.name}` : info.name),
          node('p', 'tip-status-text', info.full),
        );
        statusList.append(row);
      }
      content.append(statusList);
    }
    if (heroId && MVP_HEROES[heroId]) {
      content.append(this.chainTipContent(heroId, skill));
    }
    showContentModal({
      title: skill.name ?? skill.displayName ?? skill.id,
      subtitle: `${levelLabel(skill)} · ${bandLabel(skill)}${heroId ? ` · ${heroName(heroId)}` : ''}`,
      content,
    });
  }

  private openHeroDetailModal(heroId: string, recruitPrice?: number): void {
    const heroDef = MVP_HEROES[heroId];
    if (!heroDef) return;
    const heroState = this.run.roster[heroId];
    const content = node('div', 'modal-section');
    content.append(unitStatsBar({ hp: heroDef.hp, atk: heroDef.atk, rate: heroDef.rate, range: heroDef.range, line: heroDef.line }));
    const metaText = heroState
      ? `(${heroState.col},${heroState.row}) · ${this.run.team.includes(heroId) ? '已上阵' : '替补'}`
      : recruitPrice !== undefined ? `未拥有 · 招募价 ${recruitPrice} 金` : '未拥有';
    content.append(node('p', 'modal-meta-line', metaText));

    const talentBox = node('div', 'modal-status-item role-apply');
    talentBox.append(
      node('div', 'tip-status-tag', `独立天赋 · ${skillName(heroDef.talent.id)}`),
      node('p', 'tip-status-text', describeSkill(heroDef.talent)),
    );
    const tRelated = relatedStatuses(heroDef.talent);
    if (tRelated.length) {
      talentBox.append(node('p', 'modal-inline-status', `关联：${tRelated.map((r) => r.name).join('、')}`));
    }
    content.append(talentBox);

    if (heroState) {
      const slotList = node('div', 'modal-slot-list');
      heroState.slots.forEach((skillId, idx) => {
        if (skillId) {
          const sk = skillById(skillId);
          const row = button('', () => this.openSkillDetailModal(sk, heroId), false, 'slot-pick-btn modal-slot-row');
          row.append(
            node('span', 'modal-slot-left', `槽 ${idx + 1} · ${skillName(skillId)}`),
            node('span', 'modal-slot-right', `${levelLabel(sk)} · 详情`),
          );
          slotList.append(row);
        } else {
          const row = button('', () => {
            closeGameDialog(true);
            this.switchPrepTab('skill-shop');
          }, false, 'slot-pick-btn modal-slot-row is-empty');
          row.append(
            node('span', 'modal-slot-left', `槽 ${idx + 1} · 空槽`),
            node('span', 'modal-slot-right', '去商店'),
          );
          slotList.append(row);
        }
      });
      content.append(slotList);
      content.append(button('前往装配页', () => {
        closeGameDialog(true);
        this.loadoutHeroId = heroId;
        this.switchPrepTab('loadout');
      }, false, 'modal-primary-btn'));
    } else if (heroDef.chain?.length) {
      const chainBox = node('div', 'modal-chain-box');
      chainBox.append(node('div', 'tip-status-tag', '专属进阶链'));
      chainBox.append(node('p', 'tip-status-text', heroDef.chain.map((s) => `${levelLabel(s)}·${skillName(s.id)}`).join(' → ')));
      content.append(chainBox);
    }

    showContentModal({
      title: heroName(heroId),
      subtitle: `${heroDef.faction ?? ''} · ${heroDef.line === 0 ? '前排' : '后排'}`,
      content,
    });
  }

  private openShopBuyModal(offer: Extract<ShopOffer, { kind: 'skill' }>): void {
    const heroId = offer.heroId;
    const heroState = this.run.roster[heroId];
    const skill = skillById(offer.skillId);
    const content = node('div', 'modal-section');
    content.append(skillMetaBar(skill, 'modal-skill-meta'));
    content.append(node('p', 'modal-desc', describeSkill(skill)));
    const related = relatedStatuses(skill);
    if (related.length) {
      const statusList = node('div', 'modal-status-list');
      for (const info of related) {
        const row = node('div', `modal-status-item role-${info.role}`);
        row.append(
          node('div', 'tip-status-tag', info.role === 'read' ? `条件读取 · ${info.name}` : info.name),
          node('p', 'tip-status-text', info.full),
        );
        statusList.append(row);
      }
      content.append(statusList);
    }

    const slotTitle = node('div', 'modal-subhead', `点击槽位立即装入（${heroName(heroId)}${heroState && !this.run.team.includes(heroId) ? '·替补' : ''}）`);
    content.append(slotTitle);
    const slotList = node('div', 'modal-slot-list');
    slotList.setAttribute('role', 'group');
    slotList.setAttribute('aria-label', `选择${heroName(heroId)}的目标装配槽位`);
    for (let slot = 0; slot < 4; slot++) {
      const check = inspectSkillPurchase(this.run, offer.id, slot);
      const occupant = heroState?.slots[slot] ?? null;
      const btn = button('', () => {
        if (!check.ok) return;
        const result = buySkill(this.run, offer.id, slot);
        closeGameDialog(result.ok);
        this.apply(result);
      }, !check.ok, `slot-pick-btn modal-slot-row${occupant ? ' occupied' : ''}`);
      btn.dataset.slot = String(slot);
      btn.append(
        node('span', 'modal-slot-left', `槽 ${slot + 1} · ${occupant ? skillName(occupant) : '空槽'}`),
        node('span', 'modal-slot-right', check.ok ? (occupant ? `覆盖 · ${offer.price}金` : `装入 · ${offer.price}金`) : (check.reason ?? '不可购')),
      );
      slotList.append(btn);
    }
    content.append(slotList);

    showContentModal({
      title: skillName(skill.id),
      subtitle: `${offer.rarity ? `${offer.rarity} · ` : ''}${levelLabel(skill)} · ${bandLabel(skill)} · ${offer.price} 金`,
      content,
    });
  }

  private openEnemyDetailModal(focusKey = ''): void {
    if (focusKey) this.intelFocusKey = focusKey;
    const renderBody = (): HTMLElement => {
      const wrap = node('div', 'modal-section modal-enemy-detail');
      if (this.run.enemyChoices.length >= 2) {
        const switcher = node('div', 'sidebar-enemy-switcher');
        switcher.setAttribute('role', 'group');
        switcher.setAttribute('aria-label', '切换本轮对手');
        for (const option of this.run.enemyChoices) {
          const active = this.run.enemy?.id === option.id;
          const swBtn = button(
            `${riskBadgeText(option)} · ${option.units.length}敌`,
            () => {
              if (active) return;
              this.apply(chooseEnemy(this.run, option.id));
              this.intelFocusKey = '';
              this.openEnemyDetailModal();
            },
            false,
            `encounter-choice-btn risk-${option.risk}${active ? ' active' : ''}`,
          );
          swBtn.setAttribute('aria-pressed', String(active));
          switcher.append(swBtn);
        }
        wrap.append(switcher);
      }

      const enemy = this.run.enemy;
      if (!enemy) {
        wrap.append(node('p', 'hint', '当前暂无敌方情报'));
        return wrap;
      }
      const head = node('div', 'sidebar-enemy-head');
      head.append(node('span', `risk-badge is-${enemy.risk}`, riskBadgeText(enemy)), node('strong', '', enemy.name));
      wrap.append(head);
      if (enemy.summary) wrap.append(node('p', 'modal-meta-line', enemy.summary));

      const units = enemy.units;
      let focusIdx = units.findIndex((u) => `${u.col},${u.row}` === this.intelFocusKey);
      if (focusIdx < 0) focusIdx = 0;

      if (units.length > 1) {
        const chips = node('div', 'enemy-unit-chips');
        chips.setAttribute('role', 'tablist');
        chips.setAttribute('aria-label', '切换敌方单位');
        units.forEach((unit, idx) => {
          const cellKey = `${unit.col},${unit.row}`;
          const chip = button(
            `${tierBadgeText(unit.tier)}·${heroName(unit.heroId)}`,
            () => {
              this.intelFocusKey = cellKey;
              this.openEnemyDetailModal(cellKey);
            },
            false,
            `enemy-unit-chip tier-${unit.tier ?? 'minion'}${idx === focusIdx ? ' active' : ''}`,
          );
          chip.setAttribute('role', 'tab');
          chip.setAttribute('aria-selected', String(idx === focusIdx));
          chips.append(chip);
        });
        wrap.append(chips);
      }

      const focused = units[focusIdx];
      if (focused) {
        const hero = anyUnitDef(focused.heroId);
        const unitBox = node('div', 'modal-enemy-unit-box');
        const uHead = node('div', 'enemy-card-head-row');
        uHead.append(
          node('strong', '', heroName(focused.heroId)),
          node('span', `enemy-tier-badge tier-${focused.tier ?? 'minion'}`, tierBadgeText(focused.tier)),
        );
        unitBox.append(uHead);
        unitBox.append(unitStatsBar({ hp: focused.hp ?? hero?.hp, atk: focused.atk ?? hero?.atk, rate: hero?.rate, range: hero?.range, line: focused.line }));
        const skillsBox = node('div', 'modal-status-list');
        focused.skillIds.forEach((skillId, idx) => {
          const skill = scaledEnemySkill(skillId, focused.dmgScalePct);
          const item = node('div', 'modal-status-item');
          const sHead = node('div', 'modal-enemy-skill-head');
          sHead.append(
            node('span', 'tip-status-tag', idx === 0 ? `天赋 · ${skillName(skillId)}` : skillName(skillId)),
            skillMetaBar(skill),
          );
          item.append(sHead, node('p', 'tip-status-text', describeSkill(skill)));
          skillsBox.append(item);
        });
        unitBox.append(skillsBox);
        wrap.append(unitBox);
      }
      return wrap;
    };

    const enemy = this.run.enemy;
    showContentModal({
      title: `敌方情报 · ${enemy?.units.length ?? 0} 敌`,
      subtitle: enemy ? `${formationBadgeText(enemy.formation)} · ${riskBadgeText(enemy)}` : '',
      content: renderBody(),
    });
  }

  private buildSkillTipContent(skill: SkillDef): HTMLElement {
    const box = node('div', 'tip-skill-box');
    box.append(node('div', 'tip-title', skill.name ?? skill.displayName ?? skill.id));
    box.append(skillMetaBar(skill));
    box.append(node('p', 'tip-line', describeSkill(skill)));
    for (const info of relatedStatuses(skill)) {
      const row = node('div', 'tip-status-row');
      row.append(node('span', 'tip-status-tag', info.role === 'read' ? `条件读取 · ${info.name}` : info.name));
      row.append(node('p', 'tip-status-text', info.full));
      box.append(row);
    }
    return box;
  }

  private statusBadgesRow(skill: SkillDef, limit?: number): HTMLElement | null {
    const items = relatedStatuses(skill);
    if (!items.length) return null;
    const row = node('div', 'skill-status-badges');
    const shown = limit !== undefined ? items.slice(0, limit) : items;
    for (const info of shown) {
      const label = info.role === 'read' ? `需·${info.name}` : info.name;
      row.append(node('span', `status-badge role-${info.role}`, label));
    }
    if (limit !== undefined && items.length > limit) {
      row.append(node('span', 'tag', `+${items.length - limit}`));
    }
    return row;
  }

  private unitSkillButton(prefix: string, label: string, onClick: () => void, extraClass = ''): HTMLButtonElement {
    const btn = button('', (event?: MouseEvent) => {
      void event;
      onClick();
    }, false, `unit-skill-btn${extraClass ? ` ${extraClass}` : ''}`);
    btn.append(node('span', 'unit-skill-prefix', prefix), node('span', 'unit-skill-name', label));
    btn.onclick = (event) => {
      event.stopPropagation();
      onClick();
    };
    return btn;
  }

  private buildCodexUnitCard(options: {
    name: string;
    badgeText: string;
    badgeClass: string;
    subtitle: string;
    stats: { hp?: number; atk?: number; rate?: number; range?: number; line?: number };
    skills: Array<{ prefix: string; skill: SkillDef; heroId?: string }>;
    extraClass?: string;
    note?: string;
  }): HTMLElement {
    const card = node('article', `codex-card unit-detail-card codex-unit-card${options.extraClass ? ` ${options.extraClass}` : ''}`);
    const head = node('div', 'codex-card-head');
    head.append(
      node('h3', '', options.name),
      node('span', `unit-role-badge ${options.badgeClass}`, options.badgeText),
    );
    card.append(head);
    if (options.subtitle) card.append(node('p', 'tag', options.subtitle));
    card.append(unitStatsBar(options.stats));
    if (options.note) card.append(node('p', 'codex-effects', options.note));
    const skillGrid = node('div', 'unit-skill-grid');
    options.skills.forEach(({ prefix, skill, heroId }) => {
      skillGrid.append(this.unitSkillButton(
        prefix,
        skillName(skill.id),
        () => this.openSkillDetailModal(skill, heroId),
        prefix === '天赋' ? 'is-talent' : '',
      ));
    });
    card.append(skillGrid);
    return card;
  }

  private chainTipContent(heroId: string, skill: SkillDef | null): HTMLElement {
    const box = node('div', 'tip-skill-box');
    const heroDef = MVP_HEROES[heroId];
    const chainNames = (heroDef.chain ?? []).map((s) => skillName(s.id)).join(' → ');
    box.append(node('div', 'tip-title', skill ? skillName(skill.id) : '装配槽'));
    box.append(node('p', 'tip-line', `专属链：${skillName(heroDef.talent.id)} → ${chainNames}。独立天赋不占装配槽，专属后继装进 4 个装配槽即可。`));
    if (skill) {
      const parts: string[] = [];
      if (skill.prerequisite) parts.push(`族谱前置：${skillName(skill.prerequisite)}`);
      const nextSkills = PLAYABLE_CATALOG.filter((entry) => entry.skill.prerequisite === skill.id).map((entry) => skillName(entry.skill.id));
      if (nextSkills.length) parts.push(`后继：${nextSkills.join('、')}`);
      const progress = chainDepthProgress(skill);
      if (parts.length) box.append(node('p', 'tip-line', parts.join('；')));
      box.append(node('p', 'tip-line', `${progress.text}。链层只是商店可见与价格标签，买后覆盖任意槽自由重练。`));
    }
    return box;
  }

  private formationPanel(): HTMLElement {
    const panel = node('section', 'tab-panel formation-tab');
    const main = node('div', 'formation-main');
    const boardPanel = node('div', 'panel formation-board-panel');
    const boardHead = node('div', 'panel-head');
    const boardActions = node('div', 'board-head-actions');
    boardActions.append(
      node('span', 'tag selected-hero-tag', `选中：${this.selectedHeroId ? heroName(this.selectedHeroId) : '无'}`),
      helpDot('点己方棋子选中；再点另一名己方棋子直接交换位置；点己方空格把选中英雄移过去。点敌方棋子或右上「敌情」查看敌方配置。', '布阵操作'),
    );
    boardHead.append(node('h2', '', '站位'), boardActions);
    boardPanel.append(boardHead);

    const tokens: Parameters<typeof renderHexMap>[0]['tokens'] = [];
    this.run.team.forEach((heroId, index) => {
      const state = this.run.roster[heroId];
      const heroDef = MVP_HEROES[heroId];
      tokens.push({
        key: heroId,
        col: state.col,
        row: state.row,
        name: heroName(heroId),
        team: 0,
        line: heroDef?.line ?? state.line,
        colorIndex: index,
        selected: this.selectedHeroId === heroId,
      });
    });
    (this.run.enemy?.units ?? []).forEach((unit, index) => {
      tokens.push({
        key: `enemy-${index}-${unit.heroId}`,
        col: unit.col,
        row: unit.row,
        name: heroName(unit.heroId),
        team: 1,
        line: unit.line,
        colorIndex: index,
        ghost: true,
      });
    });

    boardPanel.append(renderHexMap({
      ariaLabel: '己方站位蜂窝六边形格盘',
      className: 'formation-hex-map',
      tokens,
      enemyLabel: '敌方',
      allyLabel: '己方半场',
      extraCellClass: () => 'formation-cell',
      isCellInteractive: (_col, row, token) => (row >= 6 && row < 12) || token?.team === 1,
      isCellPlaceable: (_col, row, token) => row >= 6 && row < 12 && !token,
      cellTitle: (col, row, token) => {
        if (token?.team === 0) {
          const role = token.line === 0 ? '前排' : '后排';
          return this.selectedHeroId && token.key !== this.selectedHeroId
            ? `${token.name} · ${role} (${col},${row}) · 点击与选中英雄换位`
            : `${token.name} · ${role} (${col},${row}) · 已选中`;
        }
        if (token?.team === 1) {
          const intel = this.run.enemy?.units.find((item) => item.col === col && item.row === row);
          const skills = intel ? `：${intel.skillIds.map(skillName).join(' / ')}` : '';
          return `敌方 ${token.name} (${col},${row})${skills} · 点击看情报`;
        }
        return row >= 6 && row < 12 ? `空格 (${col},${row}) · 点击移入选中英雄` : `敌方半场`;
      },
      onCellClick: (col, row, token) => {
        if (token && token.team === 1) {
          this.showEnemyPanel(`${col},${row}`);
          return;
        }
        if (token && token.team === 0 && row >= 6 && row < 12) {
          const prev = this.selectedHeroId;
          if (prev && prev !== token.key && this.run.team.includes(prev) && this.run.team.includes(token.key)) {
            this.selectedHeroId = token.key;
            this.sidePanelMode = 'ally';
            this.apply(swapHeroPositions(this.run, prev, token.key));
            return;
          }
          this.selectedHeroId = token.key;
          this.sidePanelMode = 'ally';
          this.setNotice('');
          this.refreshPreparation();
          return;
        }
        if (row < 6 || row >= 12) return;
        if (!this.selectedHeroId || !this.run.team.includes(this.selectedHeroId)) {
          this.setNotice('先点「上阵」让选中英雄上场');
          this.refreshPreparation();
          return;
        }
        this.apply(setHeroPosition(this.run, this.selectedHeroId, col, row));
      },
    }));
    main.append(boardPanel);

    const detail = node('aside', 'panel selected-hero-panel');
    const modeSwitch = node('div', 'sidebar-mode-switch');
    modeSwitch.setAttribute('role', 'group');
    modeSwitch.setAttribute('aria-label', '右侧详情切换');
    const allyBtn = button(`己方 ${Object.keys(this.run.roster).length}`, () => {
      this.sidePanelMode = 'ally';
      this.refreshPreparation();
    }, false, `sidebar-mode-btn${this.sidePanelMode === 'ally' ? ' active' : ''}`);
    const enemyBtn = button(`敌方 ${this.run.enemy?.units.length ?? 0}`, () => {
      this.sidePanelMode = 'enemy';
      this.refreshPreparation();
    }, false, `sidebar-mode-btn${this.sidePanelMode === 'enemy' ? ' active' : ''}`);
    modeSwitch.append(allyBtn, enemyBtn);
    detail.append(modeSwitch);

    const sideBody = node('div', 'sidebar-panel-body');
    if (this.sidePanelMode === 'enemy') {
      sideBody.append(this.inlineEnemyPanel());
    } else {
      const selector = node('div', 'unit-selector-strip');
      selector.setAttribute('role', 'tablist');
      selector.setAttribute('aria-label', '切换己方英雄');
      for (const heroId of Object.keys(this.run.roster)) {
        const active = this.run.team.includes(heroId);
        const chip = node('div', `roster-chip${active ? ' active' : ''}${this.selectedHeroId === heroId ? ' selected' : ''}`);
        const nameBtn = button(heroName(heroId), () => {
          this.selectedHeroId = heroId;
          this.sidePanelMode = 'ally';
          this.setNotice('');
          this.refreshPreparation();
        }, false, 'chip-name-btn');
        const toggleBtn = button(active ? '下阵' : '上阵', () => {
          this.apply(setHeroActive(this.run, heroId, !active));
        }, false, 'chip-toggle-btn');
        chip.append(nameBtn, toggleBtn);
        selector.append(chip);
      }
      sideBody.append(selector);

      if (this.selectedHeroId && this.run.roster[this.selectedHeroId]) {
        const heroId = this.selectedHeroId;
        const heroDef = MVP_HEROES[heroId];
        const heroState = this.run.roster[heroId];
        const card = node('article', 'unit-detail-card');
        const allyHead = node('div', 'sidebar-ally-head');
        const allyTitle = node('div', 'sidebar-ally-title');
        allyTitle.append(
          node('strong', 'sidebar-enemy-name', heroName(heroId)),
          node('span', `unit-role-badge ${this.run.team.includes(heroId) ? 'role-ally' : 'role-bench'}`,
            this.run.team.includes(heroId) ? `上阵 (${heroState.col},${heroState.row})` : '替补'),
        );
        const allyBtns = node('div', 'sidebar-ally-actions');
        allyBtns.append(
          button('详情', () => this.openHeroDetailModal(heroId), false, 'sidebar-mini-btn'),
          button('装配', () => {
            this.loadoutHeroId = heroId;
            this.switchPrepTab('loadout');
          }, false, 'sidebar-mini-btn goto-loadout-btn'),
        );
        allyHead.append(allyTitle, allyBtns);
        card.append(
          allyHead,
          unitStatsBar({ hp: heroDef.hp, atk: heroDef.atk, rate: heroDef.rate, range: heroDef.range, line: heroDef.line }),
        );
        const skillGrid = node('div', 'unit-skill-grid');
        skillGrid.append(this.unitSkillButton('天赋', skillName(heroDef.talent.id), () => this.openSkillDetailModal(heroDef.talent, heroId), 'is-talent'));
        heroState.slots.forEach((skillId, index) => {
          if (skillId) {
            skillGrid.append(this.unitSkillButton(`槽${index + 1}`, skillName(skillId), () => this.openSkillDetailModal(skillById(skillId), heroId)));
          } else {
            skillGrid.append(this.unitSkillButton(`槽${index + 1}`, '空槽', () => {
              this.loadoutHeroId = heroId;
              this.switchPrepTab('skill-shop');
            }, 'is-empty'));
          }
        });
        card.append(skillGrid);
        sideBody.append(card);
      }
    }
    detail.append(sideBody);
    main.append(detail);
    panel.append(main);
    return panel;
  }

  private loadoutPanel(): HTMLElement {
    const panel = node('section', 'tab-panel loadout-tab');
    const picker = node('div', 'hero-picker');
    for (const heroId of Object.keys(this.run.roster)) {
      const activeTeam = this.run.team.includes(heroId);
      const state = this.run.roster[heroId];
      const filled = state.slots.filter(Boolean).length;
      const heroBtn = button(`${heroName(heroId)} · ${filled}/4${activeTeam ? '' : '（替补）'}`, () => {
        this.loadoutHeroId = heroId;
        this.setNotice('');
        this.refreshPreparation();
      }, false, `loadout-hero-btn${this.loadoutHeroId === heroId ? ' active' : ''}`);
      picker.append(heroBtn);
    }
    panel.append(picker);

    const heroId = this.loadoutHeroId || this.selectedHeroId;
    if (!heroId || !this.run.roster[heroId]) {
      panel.append(node('p', 'hint', '名册暂无英雄'));
      return panel;
    }
    const heroState = this.run.roster[heroId];
    const heroDef = MVP_HEROES[heroId];
    const box = node('div', 'loadout-detail');
    const head = node('div', 'loadout-detail-head');
    head.append(node('strong', 'loadout-hero-name', heroName(heroId)));
    head.append(unitStatsBar({ hp: heroDef.hp, atk: heroDef.atk, rate: heroDef.rate, range: heroDef.range, line: heroDef.line }));
    head.append(helpDot('点任意技能卡查看完整说明、关联状态与专属链族谱；链层只决定商店先刷哪层，不影响装配位置。', '装配说明'));
    box.append(head);

    const slotsGrid = node('div', 'loadout-slot-grid');
    const talent = heroDef.talent;
    const talentCard = node('article', 'loadout-slot-card slot-card-talent clickable-card');
    talentCard.setAttribute('role', 'button');
    talentCard.tabIndex = 0;
    talentCard.onclick = () => this.openSkillDetailModal(talent, heroId);
    talentCard.onkeydown = (event) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.openSkillDetailModal(talent, heroId); }
    };
    const talentHead = node('div', 'slot-card-head');
    talentHead.append(
      node('span', 'slot-badge', '天赋'),
      node('span', 'tag', bandLabel(talent)),
      skillMetaBar(talent),
      node('span', 'card-detail-hint', '详情'),
    );
    const talentBody = node('div', 'slot-card-compact-body');
    talentBody.append(node('h3', 'slot-skill-name', skillName(talent.id)));
    const talentBadges = this.statusBadgesRow(talent);
    if (talentBadges) talentBody.append(talentBadges);
    talentCard.append(talentHead, talentBody);
    slotsGrid.append(talentCard);

    heroState.slots.forEach((skillId, index) => {
      const card = node('article', `loadout-slot-card slot-card-${index}${skillId ? ' clickable-card' : ' is-empty clickable-empty'}`);
      card.setAttribute('role', 'button');
      card.tabIndex = 0;
      const titleRow = node('div', 'slot-card-head');
      titleRow.append(node('span', 'slot-badge', `槽 ${index + 1}`));
      if (!skillId) {
        card.append(titleRow, node('p', 'empty-slot-text', '空槽'), node('p', 'hint empty-slot-hint', '去商店选购'));
        const goShop = () => this.switchPrepTab('skill-shop');
        card.onclick = goShop;
        card.onkeydown = (event) => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); goShop(); }
        };
      } else {
        const skill = skillById(skillId);
        titleRow.append(node('span', 'tag', `${levelLabel(skill)} · ${bandLabel(skill)}`));
        card.append(
          titleRow,
          node('h3', 'slot-skill-name', skillName(skillId)),
          skillMetaBar(skill),
        );
        const badges = this.statusBadgesRow(skill);
        if (badges) card.append(badges);
        card.append(node('span', 'card-detail-hint slot-foot-hint', '点看详情'));
        const openDetail = () => this.openSkillDetailModal(skill, heroId);
        card.onclick = openDetail;
        card.onkeydown = (event) => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openDetail(); }
        };
      }
      slotsGrid.append(card);
    });
    box.append(slotsGrid);
    panel.append(box);
    return panel;
  }

  private skillDescription(skill: SkillDef): HTMLElement {
    const desc = node('p', 'skill-desc', skillSummary(skill));
    attachTip(desc, () => this.buildSkillTipContent(skill));
    return desc;
  }

  private shopRulesTipContent(): HTMLElement {
    const box = node('div', 'tip-skill-box');
    box.append(node('div', 'tip-title', '商店规则'));
    box.append(node('p', 'tip-line', `每次刷新 ${REFRESH_COST} 金；金币足够时有 ${HERO_OFFER_CHANCE_PERCENT}% 概率出现 1 名未拥有英雄（至多 1 名），英雄价 ${HERO_PRICES.join('/')} 金（第 4 笔起 ${HERO_PRICES[HERO_PRICES.length - 1]} 金），下次招募 ${heroPrice(this.run.purchasedHeroes)} 金。买到进名册不自动上阵。`));
    box.append(node('p', 'tip-line', '技能绑定刷给归属英雄，按（英雄，技能）对去重：同一技能可被不同英雄同批刷出，本人已装备的不会再刷。'));
    box.append(node('p', 'tip-line', '可见链层 = 该英雄已装节点「更低层 + 直接后继」并集（没装则刷入口层）。未定档链层价 L1/L2/L3/L4 = 2/3/5/8 金，权重 100/60/30/12。'));
    const pityText = this.run.round >= MIN_ROUND.T4
      ? `${this.run.pityDry}/${PITY_K}`
      : `第 ${MIN_ROUND.T4} 轮起累计（当前 ${this.run.pityDry}）`;
    box.append(node('p', 'tip-line', `保底进度 ${pityText} · 配额 T3 ${this.run.quotaUsed.T3}/${QUOTAS.T3} · T4 ${this.run.quotaUsed.T4}/${QUOTAS.T4} · T5 ${this.run.quotaUsed.T5}/${QUOTAS.T5}`));
    return box;
  }

  private shopPanel(): HTMLElement {
    const panel = node('section', 'tab-panel shop-tab skill-shop-tab');
    const offers = this.run.shop;
    const head = node('div', 'panel-head shop-head');
    head.append(node('h2', '', '商店'));
    head.append(node('span', 'tag skill-shop-count', `${offers.length}/4`));
    head.append(helpDot(() => this.shopRulesTipContent(), '商店规则'));
    head.append(button(`刷新 · ${REFRESH_COST} 金`, () => this.apply(refreshShop(this.run)), this.run.gold < REFRESH_COST, 'refresh-shop-btn'));
    panel.append(head);

    const grid = node('div', 'skill-offer-grid');
    for (const offer of offers) {
      if (offer.kind === 'hero') {
        const hero = MVP_HEROES[offer.heroId];
        const card = node('article', 'skill-offer hero-recruit-offer clickable-card');
        card.dataset.offerId = offer.id;
        card.dataset.kind = 'hero';
        const topRow = node('div', 'offer-top-row');
        topRow.append(node('h3', '', heroName(offer.heroId)), iconStat('gold', offer.price, '价格', 'offer-price'));
        card.append(topRow);
        card.append(node('p', 'tag offer-tag', '新英雄 · 点看详情'));
        if (hero) card.append(unitStatsBar({ hp: hero.hp, atk: hero.atk, rate: hero.rate, range: hero.range, line: hero.line }));
        if (hero) {
          const heroSkills = node('div', 'unit-skill-grid');
          heroSkills.append(this.unitSkillButton('天赋', skillName(hero.talent.id), () => this.openSkillDetailModal(hero.talent, offer.heroId), 'is-talent'));
          card.append(heroSkills);
        }
        const recruitBtn = button(`招募 · ${offer.price}金`, () => this.apply(buyHero(this.run, offer.id)), this.run.gold < offer.price, 'buy-hero-btn');
        recruitBtn.onclick = (event) => { event.stopPropagation(); this.apply(buyHero(this.run, offer.id)); };
        card.append(recruitBtn);
        card.onclick = () => this.openHeroDetailModal(offer.heroId, offer.price);
        grid.append(card);
        continue;
      }

      const heroId = offer.heroId;
      const heroState = this.run.roster[heroId];
      const skill = skillById(offer.skillId);
      const card = node('article', 'skill-offer clickable-card');
      card.dataset.offerId = offer.id;
      card.dataset.kind = 'skill';
      card.dataset.heroId = heroId;
      const topRow = node('div', 'offer-top-row');
      topRow.append(node('h3', '', skillName(skill.id)), iconStat('gold', offer.price, '价格', 'offer-price'));
      card.append(topRow);
      const ownerLabel = `${heroName(heroId)}${heroState && !this.run.team.includes(heroId) ? '·替补' : ''}`;
      const tagParts = [levelLabel(skill), bandLabel(skill), ownerLabel];
      if (offer.rarity) tagParts.unshift(offer.rarity);
      card.append(node('p', 'tag offer-tag', tagParts.join(' · ')));
      card.append(skillMetaBar(skill));
      const badges = this.statusBadgesRow(skill, 3);
      if (badges) card.append(badges);
      card.append(node('span', 'card-detail-hint shop-detail-hint', '点看完整说明'));

      const anySlotOk = [0, 1, 2, 3].some((slot) => inspectSkillPurchase(this.run, offer.id, slot).ok);
      const fallbackReason = inspectSkillPurchase(this.run, offer.id, 0).reason;
      const actionLabel = anySlotOk ? `选槽购买 · ${offer.price}金` : `详情 · ${fallbackReason ?? '不可购'}`;
      const buyBtn = button(actionLabel, () => {
        this.openShopBuyModal(offer);
      }, false, `buy-skill-btn${anySlotOk ? '' : ' is-unaffordable'}`);
      buyBtn.onclick = (event) => {
        event.stopPropagation();
        this.openShopBuyModal(offer);
      };
      card.append(buyBtn);
      card.onclick = () => this.openShopBuyModal(offer);
      grid.append(card);
    }
    for (let i = offers.length; i < 4; i++) {
      grid.append(node('div', 'shop-slot-empty', offers.length === 0 ? '空位 · 点上方刷新' : '空位'));
    }
    panel.append(grid);
    return panel;
  }

  private inlineEnemyPanel(): HTMLElement {
    const enemy = this.run.enemy;
    const wrap = node('div', 'sidebar-enemy-panel');
    const units = enemy?.units ?? [];
    if (!units.length) {
      wrap.append(node('p', 'hint', '暂无敌方情报'));
      return wrap;
    }
    let focusIdx = units.findIndex((u) => `${u.col},${u.row}` === this.intelFocusKey);
    if (focusIdx < 0) focusIdx = 0;

    const selector = node('div', 'unit-selector-strip enemy-unit-chips');
    selector.setAttribute('role', 'tablist');
    selector.setAttribute('aria-label', '切换敌方单位');
    units.forEach((unit, idx) => {
      const cellKey = `${unit.col},${unit.row}`;
      const chip = button(
        heroName(unit.heroId),
        () => {
          this.intelFocusKey = cellKey;
          this.refreshPreparation();
        },
        false,
        `enemy-unit-chip tier-${unit.tier ?? 'minion'}${idx === focusIdx ? ' active' : ''}`,
      );
      chip.setAttribute('role', 'tab');
      chip.setAttribute('aria-selected', String(idx === focusIdx));
      selector.append(chip);
    });
    wrap.append(selector);

    const focused = units[focusIdx];
    const hero = anyUnitDef(focused.heroId);
    const cellKey = `${focused.col},${focused.row}`;
    const card = node('article', 'unit-detail-card sidebar-enemy-card selected');
    card.dataset.cellKey = cellKey;
    const headRow = node('div', 'sidebar-ally-head');
    const titleGroup = node('div', 'sidebar-ally-title');
    titleGroup.append(
      node('strong', 'sidebar-enemy-name', heroName(focused.heroId)),
      node('span', `unit-role-badge tier-${focused.tier ?? 'minion'}`, tierBadgeText(focused.tier)),
    );
    const detailBtn = button('详情', () => this.openEnemyDetailModal(cellKey), false, 'sidebar-mini-btn');
    headRow.append(titleGroup, detailBtn);
    card.append(headRow);
    card.append(unitStatsBar({ hp: focused.hp ?? hero?.hp, atk: focused.atk ?? hero?.atk, rate: hero?.rate, range: hero?.range, line: focused.line }));
    const skillGrid = node('div', 'unit-skill-grid');
    focused.skillIds.forEach((skillId, index) => {
      const skill = scaledEnemySkill(skillId, focused.dmgScalePct);
      skillGrid.append(this.unitSkillButton(
        index === 0 ? '天赋' : `技${index}`,
        skillName(skillId),
        () => this.openSkillDetailModal(skill),
        index === 0 ? 'is-talent' : '',
      ));
    });
    card.append(skillGrid);
    wrap.append(card);
    return wrap;
  }

  private openRecords(): void {
    this.clearView();
    this.screen = 'records';
    this.recordsPage = 1;
    const screen = node('main', 'screen records-screen');
    screen.append(this.subTopbar('记录/排名', 'records'));

    const records = loadRecords(this.storage);
    const summary = summarizeRecords(records);
    const stats = node('div', 'summary-cards');
    const pct = `${(summary.clearRate * 100).toFixed(summary.clearRate > 0 && summary.clearRate < 1 ? 1 : 0)}%`;
    stats.append(
      this.statCard('总场次', String(summary.total)),
      this.statCard('通关次数', String(summary.victories)),
      this.statCard('最高轮次', summary.total ? `第 ${summary.bestRound} 轮` : '—'),
      this.statCard('通关率', summary.total ? pct : '—'),
    );
    screen.append(stats);

    const ruleBar = node('div', 'records-rule-bar');
    ruleBar.append(node('span', 'hint', '排名规则：通关优先 → 轮次更高 → 剩余生命更多（本机已结束战役）'));
    if (summary.total > 0) {
      ruleBar.append(button('清空记录', () => {
        void confirmDialog({
          title: '清空全部记录？',
          message: '本机保存的所有战役成绩与排名都会被删除，且无法恢复。',
          confirmText: '确认清空',
          cancelText: '取消',
          danger: true,
        }).then((ok) => {
          if (!ok) return;
          clearRecords(this.storage);
          this.recordsPage = 1;
          this.renderRecords();
        });
      }, false, 'clear-records-btn'));
    }
    screen.append(ruleBar);

    this.recordsContentEl = node('div', 'records-content');
    screen.append(this.recordsContentEl);
    this.root.append(screen);
    this.renderRecordsContent();
  }

  private statCard(label: string, value: string): HTMLElement {
    const card = node('div', 'stat-card');
    card.append(node('span', 'stat-value', value), node('span', 'stat-label', label));
    return card;
  }

  private renderRecords(): void {
    this.openRecords();
  }

  private renderRecordsContent(): void {
    if (!this.recordsContentEl) return;
    const ranked = rankRecords(loadRecords(this.storage));
    const content = node('div', 'records-content-inner');
    if (!ranked.length) {
      const empty = node('div', 'empty-state');
      empty.append(
        node('p', 'empty-title', '还没有已完成的战役记录'),
        node('p', 'hint', '通关第 50 轮或生命归零后，战役成绩会自动写入本机记录并参与排名。'),
        button('去开新一局', () => void this.startNewGame(), false, 'empty-new-game-btn'),
      );
      content.append(empty);
      this.recordsContentEl.replaceChildren(content);
      return;
    }

    const height = window.innerHeight || 800;
    const pageSize = Math.max(2, Math.min(10, Math.floor((height - 300) / 62)));
    const totalPages = Math.max(1, Math.ceil(ranked.length / pageSize));
    if (this.recordsPage > totalPages) this.recordsPage = totalPages;
    if (this.recordsPage < 1) this.recordsPage = 1;
    const start = (this.recordsPage - 1) * pageSize;

    const list = node('div', 'records-list');
    ranked.slice(start, start + pageSize).forEach((record, index) => {
      const rank = start + index + 1;
      const row = node('div', `record-row${record.outcome === 'victory' ? ' is-victory' : ''}`);
      row.append(node('span', `record-rank rank-${rank}`, `#${rank}`));
      row.append(node('span', `record-outcome ${record.outcome === 'victory' ? 'outcome-victory' : 'outcome-defeat'}`,
        record.outcome === 'victory' ? '通关' : '止步'));
      const main = node('div', 'record-main');
      main.append(node('div', 'record-line1', `第 ${record.round} 轮 · 生命 ${record.life} · ${record.wins} 胜 ${record.losses} 负`));
      const teamText = (record.team.length ? record.team : record.rosterIds).map(heroName).join('、');
      main.append(node('div', 'record-team', teamText || '—'));
      const meta = node('div', 'record-meta');
      meta.append(node('span', '', `种子 ${record.runSeed}`), node('span', '', formatTime(record.recordedAt)));
      row.append(main, meta);
      list.append(row);
    });
    content.append(list, this.pagerBar(this.recordsPage, totalPages, (page) => {
      this.recordsPage = page;
      this.renderRecordsContent();
    }));
    this.recordsContentEl.replaceChildren(content);
  }

  private pagerBar(page: number, totalPages: number, onChange: (page: number) => void): HTMLElement {
    const bar = node('div', 'pager-bar');
    bar.append(
      button('上一页', () => onChange(page - 1), page <= 1, 'pager-prev'),
      node('span', 'pager-info', `第 ${page} / ${totalPages} 页`),
      button('下一页', () => onChange(page + 1), page >= totalPages, 'pager-next'),
    );
    return bar;
  }

  private openCodex(tab: CodexTab = 'heroes'): void {
    this.codexTab = tab;
    this.codexPage = 1;
    this.codexQuery = '';
    this.codexLevel = '';
    this.codexEnemyTier = '';
    this.clearView();
    this.screen = 'codex';
    const screen = node('main', 'screen codex-screen');
    screen.append(this.subTopbar('图鉴', 'codex'));

    const toolbar = node('div', 'codex-toolbar');
    const tabs = node('div', 'codex-tabs');
    const tabDefs: Array<{ id: CodexTab; label: string }> = [
      { id: 'heroes', label: `英雄 ${Object.keys(MVP_HEROES).length}` },
      { id: 'enemies', label: `敌方 ${ENEMY_UNIT_LIST.length}` },
      { id: 'skills', label: `技能 ${CODEX_CATALOG.length}` },
      { id: 'statuses', label: `状态 ${STATUS_LIST.length}` },
    ];
    for (const def of tabDefs) {
      const tabBtn = button(def.label, () => {
        if (this.codexTab === def.id) return;
        this.codexTab = def.id;
        this.codexPage = 1;
        this.codexQuery = '';
        this.codexLevel = '';
        this.codexEnemyTier = '';
        const input = screen.querySelector<HTMLInputElement>('.codex-search');
        if (input) input.value = '';
        this.syncCodexToolbarState(screen);
        this.renderCodexResults();
      }, false, `codex-tab codex-tab-${def.id}`);
      tabBtn.dataset.codexTab = def.id;
      tabs.append(tabBtn);
    }
    toolbar.append(tabs);

    const filters = node('div', 'codex-filters');
    const levelGroup = node('div', 'codex-level-group');
    levelGroup.setAttribute('role', 'group');
    levelGroup.setAttribute('aria-label', '按技能层级筛选');
    const levelOptions: Array<[string, string]> = [['', '全部'], ['L1', 'L1'], ['L2', 'L2'], ['L3', 'L3'], ['L4', 'L4']];
    for (const [value, text] of levelOptions) {
      const btn = button(text, () => {
        this.codexLevel = value;
        this.codexPage = 1;
        this.syncCodexToolbarState(screen);
        this.renderCodexResults();
      }, false, `codex-level-btn${this.codexLevel === value ? ' active' : ''}`);
      btn.dataset.level = value;
      levelGroup.append(btn);
    }
    const tierGroup = node('div', 'codex-tier-group');
    tierGroup.setAttribute('role', 'group');
    tierGroup.setAttribute('aria-label', '按敌方阶级筛选');
    const tierOptions: Array<[string, string]> = [['', '全部'], ['minion', '小怪'], ['elite', '精英'], ['boss', 'Boss']];
    for (const [value, text] of tierOptions) {
      const btn = button(text, () => {
        this.codexEnemyTier = value;
        this.codexPage = 1;
        this.syncCodexToolbarState(screen);
        this.renderCodexResults();
      }, false, `codex-tier-btn${this.codexEnemyTier === value ? ' active' : ''}`);
      btn.dataset.tier = value;
      tierGroup.append(btn);
    }
    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'codex-search';
    search.placeholder = '搜索名称 / 技能 / 状态';
    search.setAttribute('aria-label', '搜索图鉴');
    search.oninput = () => {
      this.codexQuery = search.value;
      this.codexPage = 1;
      this.renderCodexResults();
    };
    filters.append(levelGroup, tierGroup, search);
    toolbar.append(filters);
    screen.append(toolbar);

    this.codexResultsEl = node('div', 'codex-results');
    screen.append(this.codexResultsEl);
    this.root.append(screen);
    this.syncCodexToolbarState(screen);
    this.renderCodexResults();
  }

  private syncCodexToolbarState(screen: HTMLElement): void {
    screen.querySelectorAll<HTMLButtonElement>('.codex-tab').forEach((tabBtn) => {
      tabBtn.classList.toggle('active', tabBtn.dataset.codexTab === this.codexTab);
    });
    const levelGroup = screen.querySelector<HTMLElement>('.codex-level-group');
    if (levelGroup) levelGroup.hidden = this.codexTab !== 'skills';
    const tierGroup = screen.querySelector<HTMLElement>('.codex-tier-group');
    if (tierGroup) tierGroup.hidden = this.codexTab !== 'enemies';
    screen.querySelectorAll<HTMLButtonElement>('.codex-level-btn').forEach((btn) => {
      btn.classList.toggle('active', (btn.dataset.level ?? '') === this.codexLevel);
    });
    screen.querySelectorAll<HTMLButtonElement>('.codex-tier-btn').forEach((btn) => {
      btn.classList.toggle('active', (btn.dataset.tier ?? '') === this.codexEnemyTier);
    });
  }

  private renderCodexResults(): void {
    if (!this.codexResultsEl) return;
    const query = this.codexQuery.trim().toLowerCase();
    const matchText = (text: string): boolean => !query || text.toLowerCase().includes(query);
    const width = window.innerWidth || 1024;
    const height = window.innerHeight || 800;
    const pageSize = codexPageSize(this.codexTab, width, height);

    let cards: HTMLElement[] = [];
    if (this.codexTab === 'heroes') {
      const heroes = Object.values(MVP_HEROES).filter((hero) => matchText([
        hero.id, hero.name ?? '', hero.faction ?? '', hero.talent.name ?? '', hero.talent.describe ?? '',
        ...(hero.chain ?? []).map((skill) => skill.name ?? skill.id),
      ].join(' ')));
      cards = heroes.map((hero) => this.buildCodexUnitCard({
        name: hero.name ?? '未命名英雄',
        badgeText: '英雄',
        badgeClass: 'role-ally',
        subtitle: hero.faction ?? '',
        stats: { hp: hero.hp, atk: hero.atk, rate: hero.rate, range: hero.range, line: hero.line },
        extraClass: 'codex-hero-card',
        skills: [
          { prefix: '天赋', skill: hero.talent, heroId: hero.id },
          ...(hero.chain ?? []).map((sk) => ({ prefix: levelLabel(sk), skill: sk, heroId: hero.id })),
        ],
      }));
    } else if (this.codexTab === 'enemies') {
      const enemies = ENEMY_UNIT_LIST.filter((unit) => {
        if (this.codexEnemyTier && unit.tier !== this.codexEnemyTier) return false;
        const skillText = [unit.talent, ...(unit.extraSkills ?? [])].map((sk) => `${sk.name ?? ''} ${sk.describe ?? ''}`).join(' ');
        return matchText(`${unit.id} ${unit.name ?? ''} ${unit.role} ${unit.summary} ${unit.faction ?? ''} ${skillText}`);
      });
      cards = enemies.map((unit) => {
        const badgeLabel = unit.id.startsWith('eb_final_') ? '终局 Boss'
          : unit.id.startsWith('eb_mid_') ? '中段 Boss'
            : tierBadgeText(unit.tier);
        return this.buildCodexUnitCard({
          name: unit.name ?? unit.id,
          badgeText: badgeLabel,
          badgeClass: `tier-${unit.tier}`,
          subtitle: `${unit.faction ?? ''} · ${unit.role}`,
          stats: { hp: unit.hp, atk: unit.atk, rate: unit.rate, range: unit.range, line: unit.line },
          note: unit.summary,
          extraClass: `codex-enemy-card tier-${unit.tier}`,
          skills: [unit.talent, ...(unit.extraSkills ?? [])].map((sk, idx) => ({
            prefix: idx === 0 ? '天赋' : `技${idx}`,
            skill: sk,
          })),
        });
      });
    } else if (this.codexTab === 'skills') {
      const entries = CODEX_CATALOG.filter((entry) => {
        if (this.codexLevel && entry.chainLevel !== this.codexLevel) return false;
        const skill = entry.skill;
        return matchText(`${skill.id} ${skill.name ?? ''} ${skill.displayName ?? ''} ${skillSummary(skill)} ${entry.chainLevel}`);
      });
      cards = entries.map((entry) => {
        const skill = entry.skill;
        const inShopPool = PLAYABLE_CATALOG.some((item) => item.skill.id === skill.id);
        const card = node('article', 'codex-card codex-skill-card clickable-card');
        card.setAttribute('role', 'button');
        card.tabIndex = 0;
        const head = node('div', 'codex-card-head');
        head.append(node('h3', '', skillName(skill.id)), inShopPool ? iconStat('gold', catalogPrice(entry), '价格', 'codex-price') : node('span', 'codex-price', '商店外'));
        card.append(head);
        const tagRow = node('div', 'offer-tag-row');
        tagRow.append(node('span', 'tag', `${levelLabel(skill)} · ${bandLabel(skill)}`), skillMetaBar(skill));
        card.append(tagRow);
        const badges = this.statusBadgesRow(skill);
        if (badges) card.append(badges);
        const foot = node('p', 'codex-foot');
        foot.append(node('span', 'codex-id', inShopPool ? (entry.rarity ? entry.rarity : '未定档') : '商店外'));
        if (skill.prerequisite) foot.append(node('span', 'codex-pre', `前置：${skillName(skill.prerequisite)}`));
        foot.append(node('span', 'card-detail-hint', '点看详情'));
        card.append(foot);
        card.onclick = () => this.openSkillDetailModal(skill);
        card.onkeydown = (event) => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.openSkillDetailModal(skill); }
        };
        return card;
      });
    } else {
      const statuses = STATUS_LIST.filter((status) => matchText([
        statusName(status.id), categoryLabel(status.category), statusFullText(status), status.id, status.category,
      ].join(' ')));
      cards = statuses.map((status) => this.statusCard(status));
    }

    const totalPages = Math.max(1, Math.ceil(cards.length / pageSize));
    if (this.codexPage > totalPages) this.codexPage = totalPages;
    if (this.codexPage < 1) this.codexPage = 1;
    const start = (this.codexPage - 1) * pageSize;

    const wrap = node('div', `codex-grid codex-grid-${this.codexTab}`);
    const pageCards = cards.slice(start, start + pageSize);
    if (!pageCards.length) wrap.append(node('p', 'hint codex-empty', '没有匹配的条目，换个关键词或层级试试。'));
    for (const card of pageCards) wrap.append(card);

    const resultInner = node('div', 'codex-result-inner');
    const countBar = node('div', 'codex-count-bar', `共 ${cards.length} 项${this.codexQuery ? ` · 筛选「${this.codexQuery}」` : ''}`);
    resultInner.append(countBar, wrap, this.pagerBar(this.codexPage, totalPages, (page) => {
      this.codexPage = page;
      this.renderCodexResults();
    }));
    this.codexResultsEl.replaceChildren(resultInner);
  }

  private statusCard(status: StatusDef): HTMLElement {
    const card = node('article', 'codex-card codex-status-card');
    const head = node('div', 'codex-card-head');
    head.append(node('h3', '', statusName(status.id)), node('span', 'status-category', categoryLabel(status.category)));
    card.append(head);
    card.append(node('p', 'tag', `持续 ${status.duration} 拍 · 最多 ${status.maxStacks} 层`));
    card.append(node('p', 'codex-effects', statusFullText(status)));
    return card;
  }

  private renderRunEnd(): void {
    this.clearView();
    this.screen = 'run-end';
    this.runEndPage = 1;
    this.syncFinishedRecord();
    this.persist();
    const screen = node('main', 'screen run-end-screen');
    const header = node('header', 'run-end-header');
    const titleBox = node('div', '');
    titleBox.append(
      node('h1', '', this.run.ended?.outcome === 'victory' ? '通关第 50 轮' : '战役结束'),
      node('p', 'lede', `${this.run.ended?.reason ?? ''} · 到达轮次 ${this.run.round} · 剩余生命 ${this.run.life}`),
    );
    header.append(titleBox);
    screen.append(header);

    const stats = node('div', 'summary-cards run-end-stats');
    const wins = this.run.history.filter((entry) => entry.winner === 0).length;
    stats.append(
      this.statCard('到达轮次', `${this.run.round}`),
      this.statCard('胜负场次', `${wins} / ${Math.max(0, this.run.history.length - wins)}`),
      this.statCard('购买英雄', `${this.run.stats.heroPurchases}`),
      this.statCard('购买技能', `${this.run.stats.skillPurchases}`),
      this.statCard('商店刷新', `${this.run.stats.refreshes}`),
    );
    screen.append(stats);
    screen.append(node('p', 'run-end-team hint', `阵容名册：${Object.keys(this.run.roster).map(heroName).join('、') || '无'}`));

    const loadoutBox = node('section', 'panel run-end-loadout');
    loadoutBox.append(node('h2', '', '终局阵容'));
    const loadoutGrid = node('div', 'run-end-loadout-grid');
    for (const heroId of this.run.team) {
      const heroState = this.run.roster[heroId];
      const heroDef = MVP_HEROES[heroId];
      const card = node('article', 'run-end-loadout-card');
      card.append(node('h3', '', heroName(heroId)));
      card.append(node('p', 'run-end-slot-line', `天赋：${skillName(heroDef.talent.id)}`));
      heroState.slots.forEach((skillId, slot) => {
        if (!skillId) return;
        card.append(node('p', 'run-end-slot-line', `槽 ${slot + 1}：${skillName(skillId)}`));
      });
      loadoutGrid.append(card);
    }
    loadoutBox.append(loadoutGrid);
    screen.append(loadoutBox);

    const historyWrap = node('div', 'run-end-history');
    historyWrap.dataset.role = 'run-end-history';
    screen.append(historyWrap);

    const actions = node('div', 'run-end-actions');
    actions.append(
      button('返回首页', () => this.leaveEndedRunHome(), false, 'run-end-home-btn'),
      button('使用新种子再来一局', () => void this.startNewGame(), false, 'run-end-new-btn'),
    );
    screen.append(actions);
    this.root.append(screen);
    this.renderRunEndHistory();
  }

  private renderRunEndHistory(): void {
    const wrap = this.root.querySelector<HTMLElement>('[data-role="run-end-history"]');
    if (!wrap || this.screen !== 'run-end') return;
    const height = window.innerHeight || 800;
    const pageSize = Math.max(2, Math.min(10, Math.floor((height - 540) / 32)));
    const totalPages = Math.max(1, Math.ceil(this.run.history.length / pageSize));
    if (this.runEndPage > totalPages) this.runEndPage = totalPages;
    if (this.runEndPage < 1) this.runEndPage = 1;
    const start = (this.runEndPage - 1) * pageSize;

    const box = node('div', 'run-end-history-inner');
    const list = node('div', 'history-list');
    const entries = this.run.history.slice(start, start + pageSize);
    if (!entries.length) list.append(node('div', 'hint', '本局暂无已完成轮次记录'));
    for (const entry of entries) {
      const row = node('div', 'history-entry', `轮 ${entry.round} · ${entry.winner === 0 ? '胜' : '负'} · ${entry.tick} tick · 金币 ${entry.goldAfter} · 生命 ${entry.lifeAfter}`);
      row.title = runHistoryTitle(entry);
      list.append(row);
    }
    box.append(list, this.pagerBar(this.runEndPage, totalPages, (page) => {
      this.runEndPage = page;
      this.renderRunEndHistory();
    }));
    wrap.replaceChildren(box);
  }
}
