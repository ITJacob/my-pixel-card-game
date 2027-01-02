import { createBattle, createPreviewUnits, summarize } from '../sim/battle.js';
import {
  ENEMY_UNIT_LIST, MVP_HEROES, STATUS_LIST, anySkillById, anyUnitDef, anyUnitName, skillById,
} from '../sim/content/index.js';
import { BattleView } from '../view/battle-view.js';
import {
  bandLabel, categoryLabel, endReasonLabel, relatedStatuses, skillSummary,
  statusFullText,
} from '../view/labels.js';
import {
  FACTION_RESONANCES, evaluateFactionResonances,
} from '../sim/resonances.js';
import {
  STATUS_CODEX_LIST, ZONE_CODEX_LIST,
  type CodexStatusEntry, type CodexZoneEntry, type StatusCodexGroup,
} from '../view/codex-meta.js';
import {
  HERO_FACTIONS, familiesForFaction, heroTaxonomy, sortHeroesByTaxonomy,
} from '../view/hero-taxonomy.js';
import {
  HERO_OFFER_CHANCE_PERCENT, HERO_OFFER_EARLY_CHANCE_PERCENT, HERO_PRICES, MAX_TEAM, PITY_K, PLAYABLE_CATALOG, QUOTAS, REFRESH_COST,
  SHOP_ACTIVE_TEAM_MULTIPLIER, SHOP_FOCUS_MULTIPLIER, SHOP_SLOTS,
  advanceAfterSettlement, buyHero, buySkill, catalogPrice, chainDepthProgress, chooseEnemy, chooseOpeningHero, createRun,
  heroPrice, heroSellRefund, inspectSkillPurchase, prepareBattle, refreshShop, scaledEnemySkill, sellHero, setHeroActive, setHeroPosition,
  setShopFocusHero, settleBattle, skillChainInfo, skillRefundPrice, swapHeroPositions, swapHeroSlots, toggleShopLock, playerUnitSetups, enemyUnitSetups,
} from '../run/index.js';
import { describeSkill } from '../sim/describe.js';
import type { CommandResult, EnemyIntel, RunState, ShopOffer } from '../run/types.js';
import type { Battle, Cell, SkillDef, Unit } from '../sim/types.js';
import { installMode, onInstallAvailabilityChange, requestAppInstall, type AppInstallMode } from '../pwa.js';
import { PALETTE } from '../view/palette.js';
import { ReportPanel } from '../view/report-panel.js';
import { attachTip, closeTipsNow, helpDot } from './tips.js';
import { lockPortraitOrientation, setupPortraitOrientation } from './orientation.js';
import { applyFactionWatermark, applySkillVisual, skillIdentityPills, skillTierPill, skillVisualMeta } from './skill-visual.js';
import {
  PREP_NAV_ITEMS, shellPresentationFor, type PrepTab, type ShellScreen, type ShellWindowKey,
} from './shell-layout.js';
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
type CodexTab = 'heroes' | 'enemies' | 'skills' | 'statuses' | 'zones';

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
  const unit = tab === 'heroes' ? 200
    : tab === 'enemies' ? 165
      : tab === 'zones' ? 155
        : tab === 'statuses' ? 138
          : 135;
  const cols = width >= 1000 ? 3 : width >= 640 ? 2 : 1;
  const rows = Math.max(1, Math.floor((height - 235) / unit));
  const max = tab === 'heroes' ? 6
    : tab === 'enemies' ? 9
      : tab === 'skills' ? 15
        : tab === 'zones' ? 6
          : 12;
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
  private loadoutReorderMode = false;
  private loadoutSwapSlot: number | null = null;
  private intelFocusKey = '';
  private formationCollapsed = false;
  private runShellEl: HTMLElement | null = null;
  private battlefieldHostEl: HTMLElement | null = null;
  private runTopbarEl: HTMLElement | null = null;
  private gameWindowLayerEl: HTMLElement | null = null;
  private bottomNavEl: HTMLElement | null = null;
  private noticeHostEl: HTMLElement | null = null;
  private readonly prepWindowEls = new Map<PrepTab, HTMLElement>();
  private transientWindowEl: HTMLElement | null = null;
  private battleViewReady: Promise<void> | null = null;
  private previewEnemyId = '';
  private lastBattleForReport: { battle: Battle; abandoned: boolean } | null = null;
  private prepStatsEl: HTMLElement | null = null;
  private prepStartBtn: HTMLButtonElement | null = null;
  private codexTab: CodexTab = 'heroes';
  private codexPage = 1;
  private codexQuery = '';
  private codexLevel = '';
  private codexSkillScope: '' | 'exclusive' | 'faction' | 'generic' = '';
  private codexHeroGroupBy: 'faction' | 'family' | 'flat' = 'faction';
  private codexHeroFaction = '';
  private codexHeroFamily = '';
  private codexEnemyTier = '';
  private codexStatusGroup: '' | StatusCodexGroup = '';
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
    setupPortraitOrientation((blocked) => {
      this.battleView?.setSuspended(blocked);
    });
    onInstallAvailabilityChange(() => {
      if (this.screen === 'home') this.renderHome();
    });
    window.addEventListener('resize', () => {
      this.syncTopbarHeightVar();
      this.battleView?.refreshViewport();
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

  private syncTopbarHeightVar(): void {
    if (!this.runShellEl || !this.runTopbarEl) return;
    const h = Math.max(38, this.runTopbarEl.offsetHeight);
    this.runShellEl.style.setProperty('--run-topbar-h', `${h}px`);
  }

  private clearView(): void {
    closeTipsNow();
    closeGameDialog(false);
    this.battleToken++;
    this.battleView?.destroy();
    this.battleView = null;
    this.battleViewReady = null;
    this.runShellEl = null;
    this.battlefieldHostEl = null;
    this.runTopbarEl = null;
    this.gameWindowLayerEl = null;
    this.bottomNavEl = null;
    this.noticeHostEl = null;
    this.prepWindowEls.clear();
    this.transientWindowEl = null;
    this.lastBattleForReport = null;
    this.prepStatsEl = null;
    this.prepStartBtn = null;
    this.codexResultsEl = null;
    this.recordsContentEl = null;
    this.root.replaceChildren();
  }

  private apply(result: CommandResult): void {
    this.setNotice(result.ok ? '' : result.reason ?? '操作失败');
    this.run = result.state;
    if (result.ok) this.persist();
    if (this.screen === 'preparation' || this.screen === 'choose-enemy') this.refreshPreparation();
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
    void lockPortraitOrientation();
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
    this.loadoutReorderMode = false;
    this.loadoutSwapSlot = null;
    this.intelFocusKey = '';
    this.formationCollapsed = false;
    this.previewEnemyId = '';
    this.lastBattleForReport = null;
    this.runEndPage = 1;
  }

  private continueGame(): void {
    const saved = loadSavedRun(this.storage);
    if (!saved) {
      this.renderHome();
      return;
    }
    void lockPortraitOrientation();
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
    this.ensureRunShell();
    this.screen = 'opening';
    this.removeTransientWindow();
    const content = node('div', 'float-window-content opening-window-content');

    const seedRow = node('div', 'opening-window-seed-row');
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
    seedRow.append(
      node('span', 'opening-window-title', '开局三选一'),
      seedBox,
      helpDot('开局免费三选一；战斗中纯观战。之后每轮整备可在商店买英雄或技能。', '玩法简述'),
    );
    content.append(seedRow);

    const cards = node('div', 'hero-grid opening-float-hero-grid');
    for (const heroId of this.run.opening) {
      const hero = MVP_HEROES[heroId];
      const card = node('article', 'hero-card unit-detail-card game-hero-card');
      card.dataset.heroId = heroId;
      applyFactionWatermark(card, hero.faction);
      const topRow = node('div', 'opening-card-top');
      const head = node('div', 'opening-card-head');
      head.append(
        node('h3', 'hero-name', hero.name ?? hero.displayName ?? hero.id),
        node('span', 'tag faction-pill', hero.faction ?? ''),
      );
      const chooseBtn = button('选择英雄', () => {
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
        this.previewEnemyId = this.run.enemyChoices[0]?.id ?? '';
        this.run = { ...this.run, selectedEnemyId: this.previewEnemyId || null };
        this.setNotice('');
        this.persist();
        if (this.run.mode === 'choose_enemy') this.renderChooseEnemy();
        else void this.startBattle();
      }, false, 'choose-hero-btn');
      topRow.append(head);
      const stats = unitStatsBar({ hp: hero.hp, atk: hero.atk, rate: hero.rate, range: hero.range, line: hero.line });
      const skillGrid = node('div', 'unit-skill-grid opening-skill-grid');
      skillGrid.append(this.unitSkillButton('天赋', skillName(hero.talent.id), () => this.openSkillDetailModal(hero.talent, heroId), 'is-talent', hero.talent));
      for (const chainSkill of hero.chain ?? []) {
        skillGrid.append(this.unitSkillButton(levelLabel(chainSkill), skillName(chainSkill.id), () => this.openSkillDetailModal(chainSkill, heroId), '', chainSkill));
      }
      card.append(topRow, stats, skillGrid, chooseBtn);
      cards.append(card);
    }
    content.append(cards);
    this.showTransientWindow('opening', content, 'opening-float-window');
    this.syncShellPresentation();
    this.updateBattlefieldPreview();
  }

  private renderChooseEnemy(): void {
    if (!this.previewEnemyId || !this.run.enemyChoices.some((option) => option.id === this.previewEnemyId)) {
      const savedChoice = this.run.selectedEnemyId && this.run.enemyChoices.some((option) => option.id === this.run.selectedEnemyId)
        ? this.run.selectedEnemyId
        : '';
      this.previewEnemyId = savedChoice || this.run.enemyChoices[0]?.id || '';
    }
    this.prepTab = 'formation';
    this.renderPreparation();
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

  private ensureRunShell(): void {
    if (this.runShellEl?.isConnected && this.battleView && this.gameWindowLayerEl && this.bottomNavEl && this.runTopbarEl) return;
    this.clearView();

    const shell = node('main', 'run-shell');
    const stage = node('div', 'battlefield-stage');
    const topbar = node('header', 'run-topbar');
    const windowLayer = node('div', 'game-window-layer');
    for (const item of PREP_NAV_ITEMS) {
      const win = node('section', `game-float-window prep-float-window game-window-${item.id}`);
      win.id = item.windowId;
      win.dataset.window = item.id;
      win.setAttribute('role', 'tabpanel');
      win.setAttribute('aria-label', item.label);
      win.hidden = true;
      win.inert = true;
      windowLayer.append(win);
      this.prepWindowEls.set(item.id, win);
    }

    const bottomNav = node('nav', 'game-bottom-nav');
    bottomNav.setAttribute('role', 'tablist');
    bottomNav.setAttribute('aria-label', '游戏主导航');
    for (const item of PREP_NAV_ITEMS) {
      const navBtn = button(item.label, () => this.handleBottomNav(item.id), false, `game-nav-btn game-nav-${item.id}`);
      navBtn.dataset.tab = item.id;
      navBtn.title = item.title;
      navBtn.setAttribute('role', 'tab');
      navBtn.setAttribute('aria-controls', item.windowId);
      bottomNav.append(navBtn);
    }

    const noticeHost = node('div', 'run-notice-host');
    shell.append(stage, topbar, windowLayer, bottomNav, noticeHost);
    this.root.replaceChildren(shell);

    this.runShellEl = shell;
    this.battlefieldHostEl = stage;
    this.runTopbarEl = topbar;
    this.gameWindowLayerEl = windowLayer;
    this.bottomNavEl = bottomNav;
    this.noticeHostEl = noticeHost;

    const view = new BattleView(stage, {
      showReportPanel: false,
      getExtraInsets: () => this.extraViewportInsets(),
      canDragUnits: () => (this.screen === 'preparation' || this.screen === 'choose-enemy') && this.prepTab === 'formation',
      onBoardTap: (cell, unit) => this.handleBoardTap(cell, unit),
      onBoardDragMove: (from, to, unit) => this.handleBoardDragMove(from, to, unit),
    });
    this.battleView = view;
    this.battleViewReady = view.init();
    void this.battleViewReady.catch(() => {});

    windowLayer.addEventListener('transitionend', (event) => {
      if ((event.target as HTMLElement | null)?.classList?.contains('game-float-window')) this.battleView?.refreshViewport();
    });
    bottomNav.addEventListener('transitionend', () => this.battleView?.refreshViewport());
  }

  private removeTransientWindow(): void {
    this.transientWindowEl?.remove();
    this.transientWindowEl = null;
  }

  private showTransientWindow(key: ShellWindowKey, content: HTMLElement, extraClass = ''): void {
    if (!this.gameWindowLayerEl) return;
    this.removeTransientWindow();
    const win = node('section', `game-float-window transient-float-window transient-window-${key}${extraClass ? ` ${extraClass}` : ''}`.trim());
    win.id = key === 'opening' ? 'game-window-opening' : key === 'run-end' ? 'game-window-run-end' : `game-window-${key}`;
    win.dataset.window = key;
    win.setAttribute('role', 'region');
    win.setAttribute('aria-label', key === 'opening' ? '开局选英雄' : key === 'run-end' ? '战役结果' : key);
    win.append(content);
    this.gameWindowLayerEl.append(win);
    this.transientWindowEl = win;
  }

  private renderRunTopbar(): void {
    if (!this.runTopbarEl) return;
    const isRetry = Boolean(
      this.run.lastSettlement
      && this.run.lastSettlement.winner !== 0
      && this.run.lastSettlement.round === this.run.round,
    );
    const title = this.screen === 'opening'
      ? '新战役 · 开局'
      : this.screen === 'choose-enemy'
        ? `第 ${this.run.round} 轮 · 选敌布局`
        : this.screen === 'battle'
          ? `第 ${this.run.round} 轮 · ${this.run.enemy?.name ?? ''}`
          : this.screen === 'run-end'
            ? '战役结算'
            : `第 ${this.run.round} 轮 · ${isRetry ? '整备重战' : '整备'}`;

    const left = node('div', 'run-topbar-left');
    left.append(
      button('首页', () => {
        this.persist();
        this.openHome();
      }, false, 'run-topbar-home-btn back-home-btn'),
      node('strong', 'run-topbar-title', title),
    );

    this.prepStatsEl = node('div', 'run-stats prep-stats');
    const statsBar = iconStatRow([
      { kind: 'hp', value: this.run.life, label: '生命' },
      { kind: 'gold', value: this.run.gold, label: '金币' },
    ], 'prep-stats-icons run-topbar-stats');
    attachTip(statsBar, `出战 ${this.run.team.length}/${MAX_TEAM} · 预计利息 +${expectedInterest(this.run.gold)} 金 · 连胜 ${this.run.streakWin} · 连败 ${this.run.streakLoss} · ${bossCountdownText(this.run.round)} · 种子 ${this.run.runSeed}`);
    this.prepStatsEl.append(statsBar);
    this.runTopbarEl.replaceChildren(left, this.prepStatsEl);
    this.syncTopbarHeightVar();
  }

  private syncNoticeToast(): void {
    if (!this.noticeHostEl) return;
    this.noticeHostEl.replaceChildren();
    if (this.notice) this.noticeHostEl.append(this.noticeToast(this.notice));
  }

  private syncShellPresentation(): void {
    if (!this.runShellEl || !this.bottomNavEl) return;
    const shellScreen: ShellScreen = this.screen === 'opening' || this.screen === 'choose-enemy' || this.screen === 'battle'
      || this.screen === 'preparation' || this.screen === 'run-end'
      ? this.screen
      : 'opening';
    const presentation = shellPresentationFor({
      screen: shellScreen,
      prepTab: this.prepTab,
      battleActive: shellScreen === 'battle',
    });

    this.runShellEl.dataset.mode = presentation.battleInProgress ? 'battle' : shellScreen;
    this.runShellEl.classList.toggle('is-battle-active', presentation.battleInProgress);

    for (const item of PREP_NAV_ITEMS) {
      const win = this.prepWindowEls.get(item.id);
      if (!win) continue;
      win.hidden = shellScreen === 'opening' || shellScreen === 'run-end';
      const active = presentation.activeWindow === item.id && !presentation.battleInProgress;
      const entering = active && !win.classList.contains('is-active') && !win.hidden;
      if (!active || entering) win.classList.remove('is-active');
      if (entering) void win.offsetWidth;
      win.classList.toggle('is-active', active);
      win.inert = !active;
      win.setAttribute('aria-hidden', String(!active));
    }

    const navVisible = presentation.bottomNavVisible;
    this.bottomNavEl.classList.toggle('is-offscreen', !navVisible);
    this.bottomNavEl.inert = !navVisible;
    this.bottomNavEl.setAttribute('aria-hidden', String(!navVisible));
    this.bottomNavEl.querySelectorAll<HTMLButtonElement>('.game-nav-btn').forEach((navBtn) => {
      const active = presentation.activeWindow === navBtn.dataset.tab;
      const locked = navBtn.dataset.tab === 'skill-shop' && this.run.mode === 'choose_enemy';
      navBtn.classList.toggle('active', active);
      navBtn.classList.toggle('is-locked', locked);
      navBtn.setAttribute('aria-selected', String(active));
      navBtn.tabIndex = navVisible ? 0 : -1;
    });

    if (this.transientWindowEl) {
      const transientKey = this.transientWindowEl.dataset.window as ShellWindowKey | undefined;
      const active = Boolean(transientKey && presentation.activeWindow === transientKey);
      const entering = active && !this.transientWindowEl.classList.contains('is-active');
      if (entering) void this.transientWindowEl.offsetWidth;
      this.transientWindowEl.classList.toggle('is-active', active);
      this.transientWindowEl.inert = !active;
      this.transientWindowEl.setAttribute('aria-hidden', String(!active));
    }

    this.renderRunTopbar();
    this.syncTopbarHeightVar();
    this.syncNoticeToast();
    this.battleView?.refreshViewport();
    requestAnimationFrame(() => {
      this.syncTopbarHeightVar();
      this.battleView?.refreshViewport();
    });
  }

  private extraViewportInsets(): Partial<{ top: number; right: number; bottom: number; left: number }> {
    const topbarHeight = this.runTopbarEl?.offsetHeight ?? 40;
    const top = topbarHeight + 14;
    const navVisible = Boolean(this.bottomNavEl && !this.bottomNavEl.classList.contains('is-offscreen'));
    const navSpace = navVisible ? (this.bottomNavEl?.offsetHeight ?? 56) + 18 : 10;
    if ((this.screen === 'preparation' || this.screen === 'choose-enemy') && this.prepTab === 'formation') {
      const formationHeight = this.prepWindowEls.get('formation')?.offsetHeight ?? 0;
      return { top, bottom: navSpace + formationHeight + 8, left: 8, right: 8 };
    }
    return { top, bottom: navSpace, left: 8, right: 8 };
  }

  private handleBottomNav(tab: PrepTab): void {
    if (this.screen !== 'preparation' && this.screen !== 'choose-enemy') return;
    if (this.run.mode !== 'preparation' && this.run.mode !== 'choose_enemy') return;
    this.switchPrepTab(tab);
  }

  private displayedEnemy(): EnemyIntel | null {
    if (this.run.mode === 'choose_enemy') {
      const preferredId = this.previewEnemyId || this.run.selectedEnemyId || '';
      return this.run.enemyChoices.find((option) => option.id === preferredId)
        ?? this.run.enemyChoices[0]
        ?? null;
    }
    return this.run.enemy ?? this.run.enemyChoices[0] ?? null;
  }

  private selectEnemyOption(option: EnemyIntel): void {
    this.intelFocusKey = '';
    if (this.run.mode === 'choose_enemy') {
      this.previewEnemyId = option.id;
      this.run = { ...this.run, selectedEnemyId: option.id };
      this.persist();
      this.setNotice('');
      this.refreshPreparation();
      return;
    }
    this.apply(chooseEnemy(this.run, option.id));
  }

  private updateBattlefieldPreview(preserveCamera = false): void {
    if (!this.battleView || this.screen === 'battle' || this.screen === 'run-end' || this.run.mode === 'ended') return;
    const enemy = this.displayedEnemy();
    const units = createPreviewUnits([
      playerUnitSetups(this.run),
      enemy ? enemyUnitSetups(enemy) : [],
    ]);
    const highlights: Array<{ cell: Cell; color: number; alpha?: number }> = [];
    if ((this.screen === 'preparation' || this.screen === 'choose-enemy') && this.prepTab === 'formation') {
      for (let row = 6; row < 12; row++) {
        for (let col = 0; col < 9; col++) {
          const occupied = this.run.team.some((heroId) => {
            const hero = this.run.roster[heroId];
            return hero.col === col && hero.row === row;
          });
          if (!occupied) highlights.push({ cell: { col, row }, color: PALETTE.ally, alpha: 0.09 });
        }
      }
      const selected = this.run.roster[this.selectedHeroId];
      if (selected && this.run.team.includes(this.selectedHeroId)) {
        highlights.push({ cell: { col: selected.col, row: selected.row }, color: PALETTE.gold, alpha: 0.26 });
      }
    }
    this.battleView.showPreview(units, {
      highlights,
      selectedUnitId: this.run.team.includes(this.selectedHeroId) ? this.selectedHeroId : null,
      preserveCamera,
    });
  }

  private handleBoardTap(cell: Cell, tappedUnit: Unit | null): void {
    if ((this.screen !== 'preparation' && this.screen !== 'choose-enemy') || this.prepTab !== 'formation') return;
    if (this.run.mode !== 'preparation' && this.run.mode !== 'choose_enemy') return;

    const allyId = this.run.team.find((heroId) => {
      const hero = this.run.roster[heroId];
      return hero.col === cell.col && hero.row === cell.row;
    });
    if (allyId) {
      this.selectedHeroId = this.selectedHeroId === allyId ? '' : allyId;
      this.setNotice('');
      this.refreshPreparation({ preserveCamera: true });
      return;
    }

    if (tappedUnit?.team === 1 || (cell.row < 6 && this.displayedEnemy()?.units.some((unit) => unit.col === cell.col && unit.row === cell.row))) {
      this.openEnemyDetailModal(`${cell.col},${cell.row}`, this.displayedEnemy() ?? undefined);
      return;
    }

    if (cell.row < 6 || cell.row >= 12) {
      this.setNotice('只能布阵在己方半场（下方 6 行）');
      this.syncNoticeToast();
      return;
    }
    if (!this.selectedHeroId || !this.run.team.includes(this.selectedHeroId)) {
      this.setNotice('先点选己方英雄再点空格，或直接拖动棋子');
      this.syncNoticeToast();
      return;
    }
    this.apply(setHeroPosition(this.run, this.selectedHeroId, cell.col, cell.row));
  }

  private handleBoardDragMove(from: Cell, to: Cell, unit: Unit): void {
    if ((this.screen !== 'preparation' && this.screen !== 'choose-enemy') || this.prepTab !== 'formation') return;
    if (this.run.mode !== 'preparation' && this.run.mode !== 'choose_enemy') return;

    const heroId = this.run.team.find((id) => id === unit.def.id)
      ?? this.run.team.find((id) => this.run.roster[id].col === from.col && this.run.roster[id].row === from.row);
    if (!heroId) return;
    if (to.row < 6 || to.row >= 12) {
      this.setNotice('只能布阵在己方半场（下方 6 行）');
      this.syncNoticeToast();
      this.updateBattlefieldPreview(true);
      return;
    }
    const occupantId = this.run.team.find((id) => id !== heroId && this.run.roster[id].col === to.col && this.run.roster[id].row === to.row);
    this.selectedHeroId = heroId;
    if (occupantId) {
      this.apply(swapHeroPositions(this.run, heroId, occupantId));
    } else {
      this.apply(setHeroPosition(this.run, heroId, to.col, to.row));
    }
  }

  private startFromLayout(): void {
    if (this.run.mode === 'choose_enemy') {
      const targetId = this.previewEnemyId || this.run.selectedEnemyId || this.run.enemyChoices[0]?.id;
      if (!targetId) {
        this.setNotice('请先选择首战对手');
        this.refreshPreparation();
        return;
      }
      const chosen = chooseEnemy(this.run, targetId);
      if (!chosen.ok) {
        this.setNotice(chosen.reason ?? '选择对手失败');
        this.refreshPreparation();
        return;
      }
      this.run = chosen.state;
      this.persist();
    }
    void this.startBattle();
  }

  private async startBattle(): Promise<void> {
    if (this.screen === 'battle' && this.run.mode === 'battle') return;
    this.loadoutReorderMode = false;
    this.loadoutSwapSlot = null;
    this.ensureRunShell();
    closeTipsNow();
    closeGameDialog(false);
    void lockPortraitOrientation();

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
    const token = ++this.battleToken;
    this.removeTransientWindow();
    this.syncShellPresentation();

    const view = this.battleView;
    const ready = this.battleViewReady;
    if (!view || !ready) return;
    try {
      await ready;
      if (token !== this.battleToken || this.battleView !== view || this.screen !== 'battle' || this.run.mode !== 'battle') return;
      view.startBattle(battle, (ended, abandoned) => this.battleEnded(ended, abandoned, token));
      view.setSuspended(document.documentElement.classList.contains('is-landscape-blocked'));
    } catch (error) {
      if (token === this.battleToken) {
        this.setNotice(error instanceof Error ? error.message : '战场初始化失败');
        this.openHome();
      }
    }
  }

  private battleEnded(battle: Battle, abandoned: boolean, token: number): void {
    if (token !== this.battleToken || this.screen !== 'battle' || this.run.mode !== 'battle' || !this.runShellEl?.isConnected) return;
    closeTipsNow();
    this.run = settleBattle(this.run, summarize(battle));
    this.lastBattleForReport = { battle, abandoned };
    if (this.run.ended) {
      this.syncFinishedRecord();
      this.persist();
      this.renderRunEnd();
      return;
    }

    this.run = advanceAfterSettlement(this.run);
    this.resetRunUiStateForNextRound();
    this.previewEnemyId = this.run.enemy?.id ?? '';
    this.persist();
    this.screen = 'preparation';
    this.removeTransientWindow();
    this.refreshPreparation({ preserveCamera: false });
  }

  private openBattleReportModal(): void {
    if (!this.lastBattleForReport) return;
    const { battle, abandoned } = this.lastBattleForReport;
    const wrap = node('div', 'modal-report-wrap');
    const report = new ReportPanel(battle, abandoned);
    wrap.append(report.element);
    showContentModal({
      title: '本场战报',
      subtitle: `第 ${battle.tick} 拍结束 · 关闭后返回布局整备`,
      content: wrap,
    });
  }

  private resetRunUiStateForNextRound(): void {
    this.prepTab = 'formation';
    this.setNotice('');
    this.intelFocusKey = '';
    this.formationCollapsed = false;
    this.loadoutReorderMode = false;
    this.loadoutSwapSlot = null;
    this.runEndPage = 1;
    if (!this.run.team.includes(this.selectedHeroId)) this.selectedHeroId = this.run.team[0] ?? '';
  }

  private renderPreparation(): void {
    this.ensureRunShell();
    this.screen = this.run.mode === 'choose_enemy' ? 'choose-enemy' : 'preparation';
    this.removeTransientWindow();
    this.refreshPreparation({ preserveCamera: false });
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

  private refreshPreparation(options: { preserveCamera?: boolean } = {}): void {
    if (!this.gameWindowLayerEl || !this.runShellEl) return;
    if (this.run.mode !== 'preparation' && this.run.mode !== 'choose_enemy') return;
    closeTipsNow();
    this.ensurePrepSelection();
    this.screen = this.run.mode === 'choose_enemy' ? 'choose-enemy' : 'preparation';

    for (const item of PREP_NAV_ITEMS) {
      const win = this.prepWindowEls.get(item.id);
      if (win) win.replaceChildren(this.buildPrepTabPanel(item.id));
    }
    this.syncShellPresentation();
    this.updateBattlefieldPreview(options.preserveCamera ?? true);
  }

  private buildPrepTabPanel(tab: PrepTab = this.prepTab): HTMLElement {
    switch (tab) {
      case 'formation': return this.formationPanel();
      case 'loadout': return this.loadoutPanel();
      case 'skill-shop': return this.shopPanel();
    }
  }

  private switchPrepTab(tab: PrepTab): void {
    if (this.run.mode !== 'preparation' && this.run.mode !== 'choose_enemy') return;
    this.prepTab = tab;
    this.loadoutReorderMode = false;
    this.loadoutSwapSlot = null;
    this.setNotice('');
    this.refreshPreparation();
  }

  private openSkillDetailModal(skill: SkillDef, heroId?: string, onBack?: () => void): void {
    const content = node('div', 'modal-section');
    const idBar = node('div', 'modal-skill-id-row');
    idBar.append(skillIdentityPills(skill), node('span', 'tag', bandLabel(skill)));
    content.append(idBar);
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
    const chainBox = this.chainTipContent(skill);
    if (chainBox) content.append(chainBox);
    showContentModal({
      title: skill.name ?? skill.displayName ?? skill.id,
      subtitle: `${levelLabel(skill)} · ${bandLabel(skill)}${heroId ? ` · ${heroName(heroId)}` : ''}`,
      content,
      onBack,
    });
  }

  private openHeroDetailModal(heroId: string, recruitPrice?: number): void {
    const heroDef = MVP_HEROES[heroId];
    if (!heroDef) return;
    const heroState = this.run.roster[heroId];
    const content = node('div', 'modal-section');
    const card = node('div', 'unit-detail-card modal-unit-card game-hero-card');
    applyFactionWatermark(card, heroDef.faction);
    const metaText = heroState
      ? `(${heroState.col},${heroState.row}) · ${this.run.team.includes(heroId) ? '已上阵' : '替补'}`
      : recruitPrice !== undefined ? `未拥有 · 招募价 ${recruitPrice} 金` : '未拥有';
    card.append(
      unitStatsBar({ hp: heroDef.hp, atk: heroDef.atk, rate: heroDef.rate, range: heroDef.range, line: heroDef.line }),
      node('p', 'modal-meta-line', metaText),
    );
    const skillGrid = node('div', 'unit-skill-grid');
    skillGrid.append(this.unitSkillButton(
      '天赋',
      skillName(heroDef.talent.id),
      () => this.openSkillDetailModal(heroDef.talent, heroId, () => this.openHeroDetailModal(heroId, recruitPrice)),
      'is-talent',
      heroDef.talent,
    ));
    if (heroState) {
      const shopAvailable = this.run.mode === 'preparation';
      heroState.slots.forEach((skillId, idx) => {
        if (skillId) {
          const sk = skillById(skillId);
          skillGrid.append(this.unitSkillButton(
            `槽${idx + 1}`,
            skillName(skillId),
            () => this.openSkillDetailModal(sk, heroId, () => this.openHeroDetailModal(heroId, recruitPrice)),
            '',
            sk,
          ));
        } else if (shopAvailable) {
          skillGrid.append(this.unitSkillButton(`槽${idx + 1}`, '空槽 · 去商店', () => {
            closeGameDialog(true);
            this.switchPrepTab('skill-shop');
          }, 'is-empty'));
        } else {
          const lockedBtn = this.unitSkillButton(`槽${idx + 1}`, '空槽 · 首战后开放', () => {}, 'is-empty');
          lockedBtn.disabled = true;
          skillGrid.append(lockedBtn);
        }
      });
    } else if (heroDef.chain?.length) {
      for (const sk of heroDef.chain) {
        skillGrid.append(this.unitSkillButton(
          levelLabel(sk),
          skillName(sk.id),
          () => this.openSkillDetailModal(sk, heroId, () => this.openHeroDetailModal(heroId, recruitPrice)),
          '',
          sk,
        ));
      }
    }
    card.append(skillGrid);
    content.append(card);

    if (heroState) {
      content.append(button('前往装配页', () => {
        closeGameDialog(true);
        this.loadoutHeroId = heroId;
        this.switchPrepTab('loadout');
      }, false, 'modal-primary-btn'));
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
    const idBar = node('div', 'modal-skill-id-row');
    idBar.append(skillIdentityPills(skill), node('span', 'tag', `${offer.rarity ? `${offer.rarity} · ` : ''}${bandLabel(skill)}`));
    content.append(idBar);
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
    const chainBox = this.chainTipContent(skill);
    if (chainBox) content.append(chainBox);

    const slotTitle = node('div', 'modal-subhead', `点击槽位立即装入（${heroName(heroId)}${heroState && !this.run.team.includes(heroId) ? '·替补' : ''}）`);
    content.append(slotTitle);
    const slotList = node('div', 'modal-slot-list');
    slotList.setAttribute('role', 'group');
    slotList.setAttribute('aria-label', `选择${heroName(heroId)}的目标装配槽位`);
    for (let slot = 0; slot < 4; slot++) {
      const check = inspectSkillPurchase(this.run, offer.id, slot);
      const occupant = heroState?.slots[slot] ?? null;
      const refund = occupant ? skillRefundPrice(occupant) : 0;
      const netCost = Math.max(0, offer.price - refund);
      const btn = button('', () => {
        if (!check.ok) return;
        const result = buySkill(this.run, offer.id, slot);
        closeGameDialog(result.ok);
        this.apply(result);
      }, !check.ok, `slot-pick-btn modal-slot-row${occupant ? ' occupied' : ''}`);
      btn.dataset.slot = String(slot);
      const left = node('span', 'modal-slot-left');
      left.append(node('span', '', `槽 ${slot + 1} · ${occupant ? skillName(occupant) : '空槽'}`));
      if (occupant) left.append(skillIdentityPills(skillById(occupant), true));
      const rightText = check.ok
        ? (occupant
          ? (refund > 0 ? `覆盖 · 净花 ${netCost}金（返${refund}）` : `覆盖 · ${offer.price}金`)
          : `装入 · ${offer.price}金`)
        : (check.reason ?? '不可购');
      btn.append(
        left,
        node('span', 'modal-slot-right', rightText),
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

  private openEnemyDetailModal(focusKey = '', encounterOverride?: EnemyIntel): void {
    if (focusKey) this.intelFocusKey = focusKey;
    const initialEncounter = encounterOverride ?? this.displayedEnemy() ?? undefined;
    const renderBody = (encounter: EnemyIntel | undefined): HTMLElement => {
      const wrap = node('div', 'modal-section modal-enemy-detail');
      if (this.run.enemyChoices.length >= 2) {
        const switcher = node('div', 'sidebar-enemy-switcher');
        switcher.setAttribute('role', 'group');
        switcher.setAttribute('aria-label', '切换本轮对手');
        for (const option of this.run.enemyChoices) {
          const active = encounter?.id === option.id;
          const swBtn = button(
            `${riskBadgeText(option)} · ${option.units.length}敌`,
            () => {
              if (active) return;
              if (this.run.mode === 'choose_enemy') {
                this.previewEnemyId = option.id;
                this.run = { ...this.run, selectedEnemyId: option.id };
                this.persist();
                this.intelFocusKey = '';
                this.refreshPreparation();
                this.openEnemyDetailModal('', option);
              } else {
                this.apply(chooseEnemy(this.run, option.id));
                this.intelFocusKey = '';
                this.openEnemyDetailModal('', this.run.enemy ?? option);
              }
            },
            false,
            `encounter-choice-btn risk-${option.risk}${active ? ' active' : ''}`,
          );
          swBtn.setAttribute('aria-pressed', String(active));
          switcher.append(swBtn);
        }
        wrap.append(switcher);
      }

      if (!encounter) {
        wrap.append(node('p', 'hint', '当前暂无敌方情报'));
        return wrap;
      }
      const head = node('div', 'sidebar-enemy-head');
      head.append(node('span', `risk-badge is-${encounter.risk}`, riskBadgeText(encounter)), node('strong', '', encounter.name));
      wrap.append(head);
      if (encounter.summary) wrap.append(node('p', 'modal-meta-line', encounter.summary));

      const units = encounter.units;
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
              this.openEnemyDetailModal(cellKey, encounter);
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
        const focusedKey = `${focused.col},${focused.row}`;
        const unitBox = node('div', 'unit-detail-card modal-unit-card');
        const uHead = node('div', 'enemy-card-head-row');
        uHead.append(
          node('strong', '', heroName(focused.heroId)),
          node('span', `unit-role-badge tier-${focused.tier ?? 'minion'}`, tierBadgeText(focused.tier)),
        );
        unitBox.append(uHead);
        unitBox.append(unitStatsBar({ hp: focused.hp ?? hero?.hp, atk: focused.atk ?? hero?.atk, rate: hero?.rate, range: hero?.range, line: focused.line }));
        const skillGrid = node('div', 'unit-skill-grid encounter-unit-grid');
        focused.skillIds.forEach((skillId, idx) => {
          const skill = scaledEnemySkill(skillId, focused.dmgScalePct);
          skillGrid.append(this.unitSkillButton(
            idx === 0 ? '天赋' : `技${idx}`,
            skillName(skillId),
            () => this.openSkillDetailModal(skill, undefined, () => this.openEnemyDetailModal(focusedKey, encounter)),
            idx === 0 ? 'is-talent' : '',
          ));
        });
        unitBox.append(skillGrid);
        wrap.append(unitBox);
      }
      return wrap;
    };

    showContentModal({
      title: `敌方情报 · ${initialEncounter?.units.length ?? 0} 敌`,
      subtitle: initialEncounter ? `${formationBadgeText(initialEncounter.formation)} · ${riskBadgeText(initialEncounter)}` : '',
      content: renderBody(initialEncounter),
    });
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

  private unitSkillButton(prefix: string, label: string, onClick: () => void, extraClass = '', skill?: SkillDef): HTMLButtonElement {
    const btn = button('', (event?: MouseEvent) => {
      void event;
      onClick();
    }, false, `unit-skill-btn${extraClass ? ` ${extraClass}` : ''}`);
    if (skill) {
      applySkillVisual(btn, skill, { watermark: false });
      if (prefix.startsWith('槽')) btn.append(node('span', 'unit-skill-prefix', prefix));
      btn.append(skillTierPill(skill, true), node('span', 'unit-skill-name', label));
    } else {
      btn.append(node('span', 'unit-skill-prefix', prefix), node('span', 'unit-skill-name', label));
    }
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
    faction?: string;
    family?: string;
  }): HTMLElement {
    const isHero = Boolean(options.faction);
    const card = node('article', `codex-card unit-detail-card codex-unit-card${isHero ? ' game-hero-card' : ''}${options.extraClass ? ` ${options.extraClass}` : ''}`);
    if (options.faction) applyFactionWatermark(card, options.faction);
    const head = node('div', 'codex-card-head');
    if (isHero && options.faction) {
      const titleGroup = node('div', 'opening-card-head');
      titleGroup.append(node('h3', 'hero-name', options.name), node('span', 'tag faction-pill', options.faction));
      if (options.family) titleGroup.append(node('span', 'tag family-pill', options.family));
      head.append(titleGroup, node('span', `unit-role-badge ${options.badgeClass}`, options.badgeText));
    } else {
      head.append(
        node('h3', '', options.name),
        node('span', `unit-role-badge ${options.badgeClass}`, options.badgeText),
      );
    }
    card.append(head);
    if (!isHero && options.subtitle) card.append(node('p', 'tag', options.subtitle));
    card.append(unitStatsBar(options.stats));
    if (options.note) card.append(node('p', 'codex-effects', options.note));
    const skillGrid = node('div', 'unit-skill-grid');
    options.skills.forEach(({ prefix, skill, heroId }) => {
      skillGrid.append(this.unitSkillButton(
        prefix,
        skillName(skill.id),
        () => this.openSkillDetailModal(skill, heroId),
        prefix === '天赋' ? 'is-talent' : '',
        heroId ? skill : undefined,
      ));
    });
    card.append(skillGrid);
    return card;
  }

  private chainTipContent(skill: SkillDef): HTMLElement | null {
    const info = skillChainInfo(skill);
    if (info.kind === 'none') return null;
    const box = node('div', 'modal-chain-box');
    const chainPath = info.nodes
      .map((n) => (n.id === skill.id ? `【${skillName(n.id)}】` : skillName(n.id)))
      .join(' → ');
    const relationParts: string[] = [];
    if (info.prerequisiteId) relationParts.push(`前置：${skillName(info.prerequisiteId)}`);
    if (info.nextIds.length) relationParts.push(`后继：${info.nextIds.map((id) => skillName(id)).join('、')}`);

    if (info.kind === 'exclusive') {
      box.append(node('div', 'tip-status-tag', `专属进阶链${info.ownerHeroId ? ` · ${heroName(info.ownerHeroId)}` : ''}`));
      box.append(node('p', 'tip-status-text', `${chainPath}。独立天赋不占装配槽，专属后继可装入任意装配槽。`));
      if (relationParts.length) box.append(node('p', 'tip-status-text', relationParts.join('；')));
      box.append(node('p', 'tip-status-text', chainDepthProgress(skill).text));
    } else if (info.kind === 'generic-chain') {
      box.append(node('div', 'tip-status-tag', '通用进阶链'));
      box.append(node('p', 'tip-status-text', chainPath));
      if (relationParts.length) box.append(node('p', 'tip-status-text', relationParts.join('；')));
      box.append(node('p', 'tip-status-text', chainDepthProgress(skill).text));
    } else {
      box.append(node('div', 'tip-status-tag', '通用技能'));
      box.append(node('p', 'tip-status-text', '独立通用技能（无前后置进阶链），任意英雄均可装入 4 个装配槽。'));
    }
    return box;
  }

  private formationPanel(): HTMLElement {
    const panel = node('section', `tab-panel formation-tab formation-float-panel${this.formationCollapsed ? ' is-collapsed' : ''}`);
    const currentEnemy = this.displayedEnemy();

    const head = node('div', 'float-panel-head formation-float-head');
    const titleWrap = node('div', 'formation-title-wrap');
    titleWrap.append(
      node('h2', '', '布局'),
      node(
        'span',
        'tag',
        this.formationCollapsed
          ? (currentEnemy ? currentEnemy.name : '待选敌')
          : (this.run.mode === 'choose_enemy' ? '首战准备' : `第 ${this.run.round} 轮`),
      ),
    );
    const headActions = node('div', 'formation-head-actions');
    const collapseBtn = button(
      this.formationCollapsed ? '展开' : '收起',
      () => {
        this.formationCollapsed = !this.formationCollapsed;
        this.refreshPreparation({ preserveCamera: true });
      },
      false,
      'formation-collapse-btn',
    );
    collapseBtn.setAttribute('aria-expanded', String(!this.formationCollapsed));
    headActions.append(
      collapseBtn,
      helpDot('直接操作背景战场：拖动空白处可平移视角；拖动己方棋子可移动或与另一己子换位；轻点己子选中或取消，选中后点绿色空格移动；点敌方棋子看情报。', '布局操作'),
    );
    head.append(titleWrap, headActions);
    panel.append(head);

    if (!this.formationCollapsed) {
      const enemyBox = node('div', 'formation-enemy-box');
      const enemyRow = node('div', 'formation-enemy-row');
      enemyRow.append(node('span', 'formation-section-label', '选敌'));
      const choices = this.run.enemyChoices;
      if (choices.length >= 2) {
        const picker = node('div', 'encounter-picker formation-encounter-picker');
        picker.setAttribute('role', 'group');
        picker.setAttribute('aria-label', '选择本轮对手');
        for (const option of choices) {
          const active = currentEnemy?.id === option.id;
          const shortRisk = option.risk === 'high' ? `高危+${option.bonusGold}金` : option.risk === 'boss' ? 'Boss' : '常规';
          const btn = button(
            `${shortRisk}·${option.units.length}敌`,
            () => {
              if (active) this.openEnemyDetailModal('', option);
              else this.selectEnemyOption(option);
            },
            false,
            `encounter-choice-btn risk-${option.risk}${active ? ' active' : ''}`,
          );
          btn.dataset.enemyId = option.id;
          btn.setAttribute('aria-pressed', String(active));
          btn.title = `${option.name}：${option.summary}`;
          picker.append(btn);
        }
        enemyRow.append(picker);
      } else {
        const bossBtn = button(
          currentEnemy ? `${riskBadgeText(currentEnemy)}·${currentEnemy.units.length}敌` : '查看对手',
          () => this.openEnemyDetailModal('', currentEnemy ?? undefined),
          false,
          `encounter-boss-pill formation-boss-pill${currentEnemy?.boss ? ' is-boss' : ''}`,
        );
        if (currentEnemy) {
          bossBtn.dataset.enemyId = currentEnemy.id;
          bossBtn.title = currentEnemy.summary;
        }
        enemyRow.append(bossBtn);
      }
      const topIntelBtn = button(
        `敌情 ${currentEnemy?.units.length ?? 0}`,
        () => this.openEnemyDetailModal('', currentEnemy ?? undefined),
        false,
        'open-intel-btn formation-intel-btn',
      );
      enemyRow.append(topIntelBtn);
      enemyBox.append(enemyRow);
      if (currentEnemy) {
        const brief = node('div', 'formation-enemy-brief');
        brief.append(
          node('strong', 'formation-enemy-name', currentEnemy.name),
          node('span', 'tag', `${formationBadgeText(currentEnemy.formation)}${currentEnemy.bonusGold > 0 ? ` · 胜奖 +${currentEnemy.bonusGold}金` : ''}`),
        );
        enemyBox.append(brief);
      }
      panel.append(enemyBox);

      const settlement = this.run.lastSettlement;
      if (settlement) {
        const totalGold = settlement.baseGold + settlement.streakGold + settlement.interestGold + (settlement.bonusGold ?? 0);
        const settlementRow = node('div', 'formation-settlement-row');
        settlementRow.append(
          node('span', 'formation-settlement-text',
            `上轮${settlement.winner === 0 ? '胜利' : settlement.winner === 1 ? '失败' : '平局'} · 金币 +${totalGold}${settlement.lifeLost > 0 ? ` · 生命 -${settlement.lifeLost}` : ''}`),
          helpDot(`上轮结果：${settlement.winner === 0 ? '胜利' : settlement.winner === 1 ? '失败' : '平局'}（${endReasonLabel(settlement.reason)}）\n${settlementGoldText(settlement)}`, '上轮结算'),
        );
        if (this.lastBattleForReport) {
          settlementRow.append(button('战报', () => this.openBattleReportModal(), false, 'formation-report-btn'));
        }
        panel.append(settlementRow);
      }

      const sideBody = node('div', 'sidebar-panel-body');
      const teamResonances = evaluateFactionResonances(this.run.team.map((id) => MVP_HEROES[id]?.faction));
      if (teamResonances.length) {
        const resBar = node('div', 'formation-resonance-bar');
        resBar.append(node('span', 'resonance-label', '共鸣:'));
        for (const res of teamResonances) {
          const isActive = res.activeTier !== null;
          const pillText = isActive
            ? `${res.faction} ${res.count}/${res.activeTier!.threshold}`
            : `${res.faction} ${res.count}/2`;
          const pill = button(pillText, () => this.openResonanceModal(), false, `resonance-pill${isActive ? ' is-active' : ' is-pending'}`);
          pill.title = isActive
            ? `${res.title}：${res.activeTier!.summary}`
            : `再上阵 1 名同派系：${res.def.tiers[0].summary}`;
          resBar.append(pill);
        }
        resBar.append(helpDot(() => this.resonanceGuideContent(), '派系共鸣说明'));
        sideBody.append(resBar);
      }
      const selector = node('div', 'unit-selector-strip formation-roster-strip');
      selector.setAttribute('role', 'tablist');
      selector.setAttribute('aria-label', '切换己方英雄');
      for (const heroId of Object.keys(this.run.roster)) {
        const active = this.run.team.includes(heroId);
        const chip = node('div', `roster-chip${active ? ' active' : ''}${this.selectedHeroId === heroId ? ' selected' : ''}`);
        const nameBtn = button(heroName(heroId), () => {
          this.selectedHeroId = heroId;
          this.setNotice('');
          this.refreshPreparation({ preserveCamera: true });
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
        const card = node('article', 'unit-detail-card formation-selected-card');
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
        sideBody.append(card);
      }
      panel.append(sideBody);
    }

    const footer = node('div', 'formation-start-footer');
    footer.append(
      node('span', 'formation-start-note', `${this.run.team.length}/${MAX_TEAM} 出战${currentEnemy ? ' · 已选对手' : ' · 待选敌'}`),
    );
    this.prepStartBtn = button(
      '开战',
      () => this.startFromLayout(),
      !currentEnemy || this.run.team.length < 1,
      'prep-start-btn formation-start-btn',
    );
    footer.append(this.prepStartBtn);
    panel.append(footer);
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
        this.loadoutReorderMode = false;
        this.loadoutSwapSlot = null;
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
    const filledCount = heroState.slots.filter(Boolean).length;
    if (filledCount === 0) {
      this.loadoutReorderMode = false;
      this.loadoutSwapSlot = null;
    }
    const box = node('div', 'loadout-detail');
    const head = node('div', 'loadout-detail-head');
    head.append(node('strong', 'loadout-hero-name', heroName(heroId)));
    head.append(unitStatsBar({ hp: heroDef.hp, atk: heroDef.atk, rate: heroDef.rate, range: heroDef.range, line: heroDef.line }));
    const headActions = node('div', 'loadout-head-actions');
    const swapBtn = button(
      this.loadoutReorderMode ? '取消换槽' : '换槽',
      () => {
        this.loadoutReorderMode = !this.loadoutReorderMode;
        this.loadoutSwapSlot = null;
        this.refreshPreparation({ preserveCamera: true });
      },
      filledCount === 0,
      `loadout-swap-btn${this.loadoutReorderMode ? ' active' : ''}`,
    );
    swapBtn.setAttribute('aria-pressed', String(this.loadoutReorderMode));
    const refund = heroSellRefund(this.run, heroId);
    const cannotSell = Object.keys(this.run.roster).length <= 1
      || (this.run.team.includes(heroId) && this.run.team.length <= 1);
    const sellBtn = button(
      `遣散 · 返 ${refund}金`,
      () => {
        void confirmDialog({
          title: `遣散「${heroName(heroId)}」`,
          message: `确认遣散该英雄？将返还 ${refund} 金（含英雄身价与已装技能各 50%），并退回招募池。已计入招募阶梯的购买次数不会回退。`,
          confirmText: '确认遣散',
        }).then((confirmed) => {
          if (confirmed) this.apply(sellHero(this.run, heroId));
        });
      },
      cannotSell || this.run.mode !== 'preparation',
      'loadout-sell-btn',
    );
    headActions.append(
      swapBtn,
      ...(this.run.mode === 'preparation' ? [sellBtn] : []),
      helpDot('点技能卡看完整说明与该技能自身进阶链；同档位技能按槽位顺序（槽 1 优先于槽 4）出手，点「换槽」可自由调换 4 个装配槽的位置；点「遣散」可返还身价与已装技能各 50%。', '装配说明'),
    );
    head.append(headActions);
    box.append(head);

    const slotsGrid = node('div', `loadout-slot-grid${this.loadoutReorderMode ? ' is-reordering' : ''}`);
    const talent = heroDef.talent;
    const talentCard = node('article', 'loadout-slot-card game-skill-card slot-card-talent clickable-card');
    applySkillVisual(talentCard, talent);
    talentCard.setAttribute('role', 'button');
    talentCard.tabIndex = 0;
    talentCard.onclick = () => this.openSkillDetailModal(talent, heroId);
    talentCard.onkeydown = (event) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.openSkillDetailModal(talent, heroId); }
    };
    const talentTitleRow = node('div', 'skill-card-head slot-card-head');
    talentTitleRow.append(
      node('h3', 'slot-skill-name', skillName(talent.id)),
      node('span', 'slot-badge', '独立天赋'),
    );
    const talentTagRow = node('div', 'skill-card-tags slot-card-compact-body');
    talentTagRow.append(
      skillIdentityPills(talent, true),
      node('span', 'tag', bandLabel(talent)),
      skillMetaBar(talent),
    );
    const talentBadges = this.statusBadgesRow(talent, 2);
    if (talentBadges) talentTagRow.append(talentBadges);
    talentCard.append(talentTitleRow, talentTagRow);
    slotsGrid.append(talentCard);

    const shopAvailable = this.run.mode === 'preparation';
    heroState.slots.forEach((skillId, index) => {
      const isSource = this.loadoutReorderMode && this.loadoutSwapSlot === index;
      const isTarget = this.loadoutReorderMode && this.loadoutSwapSlot !== null && !isSource;
      const isPickable = this.loadoutReorderMode && this.loadoutSwapSlot === null && Boolean(skillId);
      const interactive = this.loadoutReorderMode
        ? (isSource || isTarget || isPickable)
        : Boolean(skillId || shopAvailable);
      const extraClasses = [
        skillId ? 'game-skill-card clickable-card' : `is-empty${!this.loadoutReorderMode && shopAvailable ? ' clickable-empty' : ''}`,
        isSource ? 'is-swap-source' : '',
        isTarget ? 'is-swap-target' : '',
        isPickable ? 'is-swap-pickable' : '',
      ].filter(Boolean).join(' ');
      const card = node('article', `loadout-slot-card slot-card-${index} ${extraClasses}`);
      if (interactive) {
        card.setAttribute('role', 'button');
        card.tabIndex = 0;
      }
      const titleRow = node('div', 'skill-card-head slot-card-head');
      if (!skillId) {
        titleRow.append(node('span', 'slot-badge', `槽 ${index + 1}`));
        const emptyHint = this.loadoutReorderMode
          ? (isTarget ? '点此移入' : '先点选已装技能')
          : (shopAvailable ? '去商店选购' : '首战后开放商店');
        card.append(titleRow, node('p', 'empty-slot-text', '空槽'), node('p', 'hint empty-slot-hint', emptyHint));
      } else {
        const skill = skillById(skillId);
        applySkillVisual(card, skill);
        const tagText = isSource ? '已选 · 点目标槽' : isTarget ? '点此互换' : bandLabel(skill);
        titleRow.append(node('h3', 'slot-skill-name', skillName(skillId)), node('span', 'slot-badge', `槽 ${index + 1}`));
        const tagRow = node('div', 'skill-card-tags');
        tagRow.append(skillIdentityPills(skill, true), node('span', 'tag', tagText));
        card.append(titleRow, tagRow, skillMetaBar(skill));
        const badges = this.statusBadgesRow(skill, 1);
        if (badges) card.append(badges);
        card.append(node('span', 'card-detail-hint slot-foot-hint', isSource ? '点取消' : isTarget ? '点互换' : isPickable ? '点选中' : '点看详情'));
      }
      if (interactive) {
        const onActivate = () => {
          if (this.loadoutReorderMode) {
            if (this.loadoutSwapSlot === null) {
              if (!skillId) return;
              this.loadoutSwapSlot = index;
              this.refreshPreparation({ preserveCamera: true });
            } else if (this.loadoutSwapSlot === index) {
              this.loadoutSwapSlot = null;
              this.refreshPreparation({ preserveCamera: true });
            } else {
              const result = swapHeroSlots(this.run, heroId, this.loadoutSwapSlot, index);
              this.loadoutSwapSlot = null;
              this.loadoutReorderMode = false;
              this.apply(result);
            }
          } else if (skillId) {
            this.openSkillDetailModal(skillById(skillId), heroId);
          } else if (shopAvailable) {
            this.switchPrepTab('skill-shop');
          }
        };
        card.onclick = onActivate;
        card.onkeydown = (event) => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onActivate(); }
        };
      }
      slotsGrid.append(card);
    });
    box.append(slotsGrid);
    panel.append(box);
    return panel;
  }

  private resonanceGuideContent(): HTMLElement {
    const activeMap = new Map(
      evaluateFactionResonances(this.run.team.map((id) => MVP_HEROES[id]?.faction))
        .map((r) => [r.faction, r]),
    );
    const box = node('div', 'modal-section resonance-modal-list');
    box.append(node('p', 'modal-meta-line', '同一派系上阵 2 名 / 3 名英雄时，整场生效的确定性被动与触发增益（零随机，敌我双方对称生效）。'));
    for (const def of FACTION_RESONANCES) {
      const state = activeMap.get(def.faction);
      const row = node('div', `resonance-modal-row${state?.activeTier ? ' is-active' : ''}`);
      row.append(node('strong', '', `${def.faction} · ${def.title}${state ? `（已上阵 ${state.count} 人）` : ''}`));
      for (const tier of def.tiers) {
        const isHit = state?.activeTier?.threshold === tier.threshold;
        const line = node('p', `resonance-modal-tier${isHit ? ' is-hit' : ''}`, `${tier.threshold} 人：${tier.summary}`);
        row.append(line);
      }
      box.append(row);
    }
    return box;
  }

  private openResonanceModal(): void {
    showContentModal({
      title: '派系共鸣',
      subtitle: '上阵 2 / 3 名同派系英雄激活整场被动增益',
      content: this.resonanceGuideContent(),
    });
  }

  private shopRulesTipContent(): HTMLElement {
    const box = node('div', 'modal-section');
    box.append(node('p', 'modal-meta-line', `${SHOP_SLOTS} 槽商店，每次刷新 ${REFRESH_COST} 金；免费「锁定」可保留当前货架至下轮整备（自动解锁），手动刷新也会解除锁定。`));
    box.append(node('p', 'modal-meta-line', `金币足够时有 ${HERO_OFFER_EARLY_CHANCE_PERCENT}%（未满 ${MAX_TEAM} 人）/ ${HERO_OFFER_CHANCE_PERCENT}%（满员后）概率出现 1 名未拥有英雄（至多 1 名），英雄价 ${HERO_PRICES.join('/')} 金（第 ${HERO_PRICES.length + 1} 笔起 ${HERO_PRICES[HERO_PRICES.length - 1]} 金），下次招募 ${heroPrice(this.run.purchasedHeroes)} 金。买到进名册不自动上阵；可在「装配」页遣散（返还英雄与已装技能各 50%）。`));
    box.append(node('p', 'modal-meta-line', `技能绑定刷给归属英雄，按（英雄，技能）对去重：出战英雄权重 ×${SHOP_ACTIVE_TEAM_MULTIPLIER}，主推聚焦英雄额外 ×${SHOP_FOCUS_MULTIPLIER}。覆盖已有槽位自动返还旧技能 50% 金币（向下取整）。`));
    box.append(node('p', 'modal-meta-line', '可见链层 = 该英雄已装节点「更低层 + 直接后继」并集（没装则刷入口层）。未定档链层价 L1/L2/L3/L4 = 2/3/5/8 金，基础权重 100/60/30/12（专属 ×2.5 / 派系 ×1.4，第 15/25 轮提升高层权重）。'));
    box.append(node('p', 'modal-meta-line', `专属保底进度 ${this.run.pityDry}/${PITY_K} · 配额 T3 ${this.run.quotaUsed.T3}/${QUOTAS.T3} · T4 ${this.run.quotaUsed.T4}/${QUOTAS.T4} · T5 ${this.run.quotaUsed.T5}/${QUOTAS.T5}`));
    return box;
  }

  private shopPanel(): HTMLElement {
    const panel = node('section', 'tab-panel shop-tab skill-shop-tab');
    const offers = this.run.shop;
    const shopAvailable = this.run.mode === 'preparation';
    const head = node('div', 'panel-head shop-head');
    head.append(node('h2', '', '商店'));
    head.append(node('span', 'tag skill-shop-count', shopAvailable ? `${offers.length}/${SHOP_SLOTS}` : '首战后开启'));
    head.append(helpDot(() => this.shopRulesTipContent(), '商店规则'));
    const lockBtn = button(
      this.run.shopLocked ? '已锁定' : '锁定',
      () => this.apply(toggleShopLock(this.run)),
      !shopAvailable,
      `lock-shop-btn${this.run.shopLocked ? ' active' : ''}`,
    );
    lockBtn.setAttribute('aria-pressed', String(Boolean(this.run.shopLocked)));
    head.append(lockBtn);
    head.append(button(
      `刷新 · ${REFRESH_COST} 金`,
      () => this.apply(refreshShop(this.run)),
      !shopAvailable || this.run.gold < REFRESH_COST,
      'refresh-shop-btn',
    ));
    panel.append(head);

    if (shopAvailable && Object.keys(this.run.roster).length >= 2) {
      const focusBar = node('div', 'shop-focus-bar');
      focusBar.setAttribute('role', 'group');
      focusBar.setAttribute('aria-label', '主推聚焦英雄');
      focusBar.append(node('span', 'shop-focus-label', '聚焦:'));
      const activeFocus = this.run.shopFocusHeroId ?? null;
      focusBar.append(button(
        '均衡',
        () => this.apply(setShopFocusHero(this.run, null)),
        false,
        `shop-focus-btn${activeFocus === null ? ' active' : ''}`,
      ));
      for (const hid of Object.keys(this.run.roster)) {
        const isBench = !this.run.team.includes(hid);
        const btn = button(
          `${heroName(hid)}${isBench ? '·替' : ''}`,
          () => this.apply(setShopFocusHero(this.run, activeFocus === hid ? null : hid)),
          false,
          `shop-focus-btn${activeFocus === hid ? ' active' : ''}`,
        );
        btn.title = `刷新技能时该英雄权重 ×${SHOP_FOCUS_MULTIPLIER}`;
        focusBar.append(btn);
      }
      panel.append(focusBar);
    }

    if (!shopAvailable) {
      const locked = node('div', 'shop-unavailable-box');
      locked.append(
        node('strong', '', '首战结算后开启商店'),
        node('p', 'hint', '在「布局」选好对手并点击「开战」，完成第 1 轮后即可购买英雄与技能。'),
      );
      panel.append(locked);
      return panel;
    }

    const grid = node('div', 'skill-offer-grid');
    for (const offer of offers) {
      if (offer.kind === 'hero') {
        const hero = MVP_HEROES[offer.heroId];
        const card = node('article', 'skill-offer hero-recruit-offer game-hero-card clickable-card');
        card.dataset.offerId = offer.id;
        card.dataset.kind = 'hero';
        applyFactionWatermark(card, hero?.faction);
        const topRow = node('div', 'offer-top-row');
        topRow.append(node('h3', '', heroName(offer.heroId)), iconStat('gold', offer.price, '价格', 'offer-price'));
        card.append(topRow);
        const heroTagRow = node('div', 'skill-card-tags');
        if (hero?.faction) heroTagRow.append(node('span', 'tag faction-pill', hero.faction));
        heroTagRow.append(node('span', 'unit-role-badge role-ally', '新英雄'));
        card.append(heroTagRow);
        if (hero) {
          card.append(unitStatsBar({ hp: hero.hp, atk: hero.atk, rate: hero.rate, range: hero.range, line: hero.line }));
          const talentChip = node('div', 'offer-talent-chip');
          talentChip.append(skillTierPill(hero.talent, true), node('span', 'unit-skill-name', skillName(hero.talent.id)));
          card.append(talentChip);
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
      const card = node('article', 'skill-offer game-skill-card clickable-card');
      applySkillVisual(card, skill);
      card.dataset.offerId = offer.id;
      card.dataset.kind = 'skill';
      card.dataset.heroId = heroId;
      const topRow = node('div', 'skill-card-head offer-top-row');
      topRow.append(node('h3', '', skillName(skill.id)), iconStat('gold', offer.price, '价格', 'offer-price'));
      card.append(topRow);
      const ownerLabel = `${heroName(heroId)}${heroState && !this.run.team.includes(heroId) ? '·替补' : ''}`;
      const tagRow = node('div', 'skill-card-tags offer-tag-row');
      tagRow.append(skillIdentityPills(skill, true), node('span', 'tag', offer.rarity ? `${offer.rarity} · ${bandLabel(skill)}` : bandLabel(skill)));
      card.append(tagRow);
      card.append(node('p', 'tag offer-owner-line', ownerLabel));
      card.append(skillMetaBar(skill));
      const badges = this.statusBadgesRow(skill, 1);
      if (badges) card.append(badges);
      card.append(node('span', 'card-detail-hint shop-detail-hint', '点看详情'));

      const anySlotOk = [0, 1, 2, 3].some((slot) => inspectSkillPurchase(this.run, offer.id, slot).ok);
      const fallbackReason = inspectSkillPurchase(this.run, offer.id, 0).reason;
      const actionLabel = anySlotOk ? `选槽购买 · ${offer.price}金` : '选槽 · 暂不可购';
      const buyBtn = button(actionLabel, () => {
        this.openShopBuyModal(offer);
      }, false, `buy-skill-btn${anySlotOk ? '' : ' is-unaffordable'}`);
      if (!anySlotOk && fallbackReason) buyBtn.title = fallbackReason;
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
    this.codexSkillScope = '';
    this.codexHeroGroupBy = 'faction';
    this.codexHeroFaction = '';
    this.codexHeroFamily = '';
    this.codexEnemyTier = '';
    this.codexStatusGroup = '';
    this.clearView();
    this.screen = 'codex';
    const screen = node('main', 'screen codex-screen');
    screen.append(this.subTopbar('图鉴', 'codex'));

    const toolbar = node('div', 'codex-toolbar');
    const tabs = node('div', 'codex-tabs');
    const tabDefs: Array<{ id: CodexTab; label: string }> = [
      { id: 'heroes', label: `英雄 ${Object.keys(MVP_HEROES).length}` },
      { id: 'enemies', label: `敌方 ${ENEMY_UNIT_LIST.length}` },
      { id: 'skills', label: `技能 ${PLAYABLE_CATALOG.length}` },
      { id: 'statuses', label: `状态 ${STATUS_CODEX_LIST.length}` },
      { id: 'zones', label: `格域 ${ZONE_CODEX_LIST.length}` },
    ];
    for (const def of tabDefs) {
      const tabBtn = button(def.label, () => {
        if (this.codexTab === def.id) return;
        this.codexTab = def.id;
        this.codexPage = 1;
        this.codexQuery = '';
        this.codexLevel = '';
        this.codexSkillScope = '';
        this.codexHeroFaction = '';
        this.codexHeroFamily = '';
        this.codexEnemyTier = '';
        this.codexStatusGroup = '';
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
    const heroGroup = node('div', 'codex-hero-group');
    const heroModeRow = node('div', 'codex-hero-mode-row');
    heroModeRow.setAttribute('role', 'group');
    heroModeRow.setAttribute('aria-label', '英雄分组方式');
    const heroModeOptions: Array<['faction' | 'family' | 'flat', string]> = [
      ['faction', '按派系'],
      ['family', '按家族'],
      ['flat', '平铺'],
    ];
    for (const [value, text] of heroModeOptions) {
      const btn = button(text, () => {
        this.codexHeroGroupBy = value;
        this.codexPage = 1;
        this.syncCodexToolbarState(screen);
        this.renderCodexResults();
      }, false, `codex-hero-mode-btn${this.codexHeroGroupBy === value ? ' active' : ''}`);
      btn.dataset.heroMode = value;
      heroModeRow.append(btn);
    }
    const allHeroes = sortHeroesByTaxonomy(Object.values(MVP_HEROES));
    const factionCount = new Map<string, number>();
    for (const h of allHeroes) {
      const tax = heroTaxonomy(h.id, h.faction);
      factionCount.set(tax.faction, (factionCount.get(tax.faction) ?? 0) + 1);
    }
    const factionRow = node('div', 'codex-faction-row');
    factionRow.setAttribute('role', 'group');
    factionRow.setAttribute('aria-label', '按派系筛选英雄');
    const allFactionBtn = button(`全部 ${allHeroes.length}`, () => {
      this.codexHeroFaction = '';
      this.codexHeroFamily = '';
      this.codexPage = 1;
      this.syncCodexToolbarState(screen);
      this.renderCodexResults();
    }, false, 'codex-faction-btn active');
    allFactionBtn.dataset.faction = '';
    factionRow.append(allFactionBtn);
    for (const f of HERO_FACTIONS) {
      const cnt = factionCount.get(f.id) ?? 0;
      const btn = button(`${f.id} ${cnt}`, () => {
        this.codexHeroFaction = f.id;
        if (this.codexHeroFamily && !familiesForFaction(f.id).some((fam) => fam.code === this.codexHeroFamily)) {
          this.codexHeroFamily = '';
        }
        this.codexPage = 1;
        this.syncCodexToolbarState(screen);
        this.renderCodexResults();
      }, false, 'codex-faction-btn');
      btn.dataset.faction = f.id;
      btn.title = `${f.id} · ${f.thesis}`;
      factionRow.append(btn);
    }
    const familyRow = node('div', 'codex-family-row');
    familyRow.setAttribute('role', 'group');
    familyRow.setAttribute('aria-label', '按家族筛选英雄');
    heroGroup.append(heroModeRow, factionRow, familyRow);

    const skillScopeGroup = node('div', 'codex-skill-scope-group');
    skillScopeGroup.setAttribute('role', 'group');
    skillScopeGroup.setAttribute('aria-label', '按技能归属筛选');
    const scopeOptions: Array<['' | 'exclusive' | 'faction' | 'generic', string]> = [
      ['', '全部'],
      ['exclusive', '专属'],
      ['faction', '派系'],
      ['generic', '通用'],
    ];
    for (const [value, text] of scopeOptions) {
      const btn = button(text, () => {
        this.codexSkillScope = value;
        this.codexPage = 1;
        this.syncCodexToolbarState(screen);
        this.renderCodexResults();
      }, false, `codex-skill-scope-btn${this.codexSkillScope === value ? ' active' : ''}`);
      btn.dataset.skillScope = value;
      skillScopeGroup.append(btn);
    }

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
    const statusGroup = node('div', 'codex-status-group');
    statusGroup.setAttribute('role', 'group');
    statusGroup.setAttribute('aria-label', '按状态分类筛选');
    const statusOptions: Array<['' | StatusCodexGroup, string]> = [
      ['', '全部'],
      ['autonomous', '自治'],
      ['buff', '增益'],
      ['control', '控制'],
      ['debuff', '减益'],
      ['special', '特殊'],
    ];
    for (const [value, text] of statusOptions) {
      const btn = button(text, () => {
        this.codexStatusGroup = value;
        this.codexPage = 1;
        this.syncCodexToolbarState(screen);
        this.renderCodexResults();
      }, false, `codex-status-btn${this.codexStatusGroup === value ? ' active' : ''}`);
      btn.dataset.statusGroup = value;
      statusGroup.append(btn);
    }
    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'codex-search';
    search.placeholder = '搜索名称 / 派系 / 家族 / 技能 / 状态 / 格域';
    search.setAttribute('aria-label', '搜索图鉴');
    search.oninput = () => {
      this.codexQuery = search.value;
      this.codexPage = 1;
      this.renderCodexResults();
    };
    filters.append(heroGroup, skillScopeGroup, levelGroup, tierGroup, statusGroup, search);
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
    const heroGroup = screen.querySelector<HTMLElement>('.codex-hero-group');
    if (heroGroup) heroGroup.hidden = this.codexTab !== 'heroes';
    const skillScopeGroup = screen.querySelector<HTMLElement>('.codex-skill-scope-group');
    if (skillScopeGroup) skillScopeGroup.hidden = this.codexTab !== 'skills';
    const levelGroup = screen.querySelector<HTMLElement>('.codex-level-group');
    if (levelGroup) levelGroup.hidden = this.codexTab !== 'skills';
    const tierGroup = screen.querySelector<HTMLElement>('.codex-tier-group');
    if (tierGroup) tierGroup.hidden = this.codexTab !== 'enemies';
    const statusGroup = screen.querySelector<HTMLElement>('.codex-status-group');
    if (statusGroup) statusGroup.hidden = this.codexTab !== 'statuses';
    screen.querySelectorAll<HTMLButtonElement>('.codex-hero-mode-btn').forEach((btn) => {
      btn.classList.toggle('active', (btn.dataset.heroMode ?? '') === this.codexHeroGroupBy);
    });
    screen.querySelectorAll<HTMLButtonElement>('.codex-faction-btn').forEach((btn) => {
      btn.classList.toggle('active', (btn.dataset.faction ?? '') === this.codexHeroFaction);
    });
    const familyRow = screen.querySelector<HTMLElement>('.codex-family-row');
    if (familyRow) {
      familyRow.replaceChildren();
      const familyCounts = new Map<string, number>();
      for (const h of Object.values(MVP_HEROES)) {
        const tax = heroTaxonomy(h.id, h.faction);
        if (this.codexHeroFaction && tax.faction !== this.codexHeroFaction) continue;
        familyCounts.set(tax.familyCode, (familyCounts.get(tax.familyCode) ?? 0) + 1);
      }
      const allFamBtn = button('全部家族', () => {
        this.codexHeroFamily = '';
        this.codexPage = 1;
        this.syncCodexToolbarState(screen);
        this.renderCodexResults();
      }, false, `codex-family-btn${this.codexHeroFamily === '' ? ' active' : ''}`);
      familyRow.append(allFamBtn);
      for (const fam of familiesForFaction(this.codexHeroFaction)) {
        const cnt = familyCounts.get(fam.code) ?? 0;
        const btn = button(`${fam.name} ${cnt}`, () => {
          this.codexHeroFamily = fam.code;
          this.codexPage = 1;
          this.syncCodexToolbarState(screen);
          this.renderCodexResults();
        }, false, `codex-family-btn${this.codexHeroFamily === fam.code ? ' active' : ''}`);
        btn.title = `${fam.label}（${fam.faction}）`;
        familyRow.append(btn);
      }
    }
    screen.querySelectorAll<HTMLButtonElement>('.codex-skill-scope-btn').forEach((btn) => {
      btn.classList.toggle('active', (btn.dataset.skillScope ?? '') === this.codexSkillScope);
    });
    screen.querySelectorAll<HTMLButtonElement>('.codex-level-btn').forEach((btn) => {
      btn.classList.toggle('active', (btn.dataset.level ?? '') === this.codexLevel);
    });
    screen.querySelectorAll<HTMLButtonElement>('.codex-tier-btn').forEach((btn) => {
      btn.classList.toggle('active', (btn.dataset.tier ?? '') === this.codexEnemyTier);
    });
    screen.querySelectorAll<HTMLButtonElement>('.codex-status-btn').forEach((btn) => {
      btn.classList.toggle('active', (btn.dataset.statusGroup ?? '') === this.codexStatusGroup);
    });
  }

  private renderCodexResults(): void {
    if (!this.codexResultsEl) return;
    const query = this.codexQuery.trim().toLowerCase();
    const matchText = (text: string): boolean => !query || text.toLowerCase().includes(query);
    const width = window.innerWidth || 1024;
    const height = window.innerHeight || 800;
    const pageSize = codexPageSize(this.codexTab, width, height);

    let items: Array<{ card: HTMLElement; groupKey?: string; groupTitle?: string; groupSub?: string }> = [];
    if (this.codexTab === 'heroes') {
      const heroes = sortHeroesByTaxonomy(Object.values(MVP_HEROES)).filter((hero) => {
        const tax = heroTaxonomy(hero.id, hero.faction);
        if (this.codexHeroFaction && tax.faction !== this.codexHeroFaction) return false;
        if (this.codexHeroFamily && tax.familyCode !== this.codexHeroFamily) return false;
        return matchText([
          hero.id, hero.name ?? '', tax.faction, tax.factionThesis, tax.familyId, tax.familyName,
          hero.talent.name ?? '', hero.talent.describe ?? '',
          ...(hero.chain ?? []).map((skill) => `${skill.name ?? skill.id} ${skill.describe ?? ''}`),
        ].join(' '));
      });
      items = heroes.map((hero) => {
        const tax = heroTaxonomy(hero.id, hero.faction);
        const card = this.buildCodexUnitCard({
          name: hero.name ?? '未命名英雄',
          badgeText: '英雄',
          badgeClass: 'role-ally',
          subtitle: `${tax.faction} · ${tax.familyName}`,
          faction: tax.faction,
          family: tax.familyName,
          stats: { hp: hero.hp, atk: hero.atk, rate: hero.rate, range: hero.range, line: hero.line },
          extraClass: 'codex-hero-card',
          skills: [
            { prefix: '天赋', skill: hero.talent, heroId: hero.id },
            ...(hero.chain ?? []).map((sk) => ({ prefix: levelLabel(sk), skill: sk, heroId: hero.id })),
          ],
        });
        if (this.codexHeroGroupBy === 'faction') {
          return {
            card,
            groupKey: tax.faction,
            groupTitle: tax.faction,
            groupSub: tax.factionThesis,
          };
        }
        if (this.codexHeroGroupBy === 'family') {
          return {
            card,
            groupKey: tax.familyCode,
            groupTitle: tax.familyLabel,
            groupSub: tax.faction,
          };
        }
        return { card };
      });
    } else if (this.codexTab === 'enemies') {
      const enemies = ENEMY_UNIT_LIST.filter((unit) => {
        if (this.codexEnemyTier && unit.tier !== this.codexEnemyTier) return false;
        const skillText = [unit.talent, ...(unit.extraSkills ?? [])].map((sk) => `${sk.name ?? ''} ${sk.describe ?? ''}`).join(' ');
        return matchText(`${unit.id} ${unit.name ?? ''} ${unit.role} ${unit.summary} ${unit.faction ?? ''} ${skillText}`);
      });
      items = enemies.map((unit) => {
        const badgeLabel = unit.id.startsWith('eb_final_') ? '终局 Boss'
          : unit.id.startsWith('eb_mid_') ? '中段 Boss'
            : tierBadgeText(unit.tier);
        return {
          card: this.buildCodexUnitCard({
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
          }),
        };
      });
    } else if (this.codexTab === 'skills') {
      const entries = PLAYABLE_CATALOG.filter((entry) => {
        if (this.codexLevel && entry.chainLevel !== this.codexLevel) return false;
        const skill = entry.skill;
        const visMeta = skillVisualMeta(skill);
        if (this.codexSkillScope && visMeta.scope !== this.codexSkillScope) return false;
        const ownerTax = visMeta.ownerHeroId ? heroTaxonomy(visMeta.ownerHeroId, visMeta.ownerFaction ?? undefined) : null;
        return matchText([
          skill.id, skill.name ?? '', skill.displayName ?? '', skillSummary(skill), entry.chainLevel,
          visMeta.ownerHeroName ?? '', visMeta.ownerFaction ?? '',
          ownerTax?.familyId ?? '', ownerTax?.familyName ?? '',
        ].join(' '));
      });
      items = entries.map((entry) => {
        const skill = entry.skill;
        const card = node('article', 'codex-card codex-skill-card game-skill-card clickable-card');
        const visMeta = applySkillVisual(card, skill);
        card.setAttribute('role', 'button');
        card.tabIndex = 0;
        const head = node('div', 'skill-card-head codex-card-head');
        head.append(node('h3', '', skillName(skill.id)), iconStat('gold', catalogPrice(entry), '价格', 'codex-price'));
        card.append(head);
        const tagRow = node('div', 'skill-card-tags offer-tag-row');
        tagRow.append(skillIdentityPills(skill, true), node('span', 'tag', bandLabel(skill)));
        card.append(tagRow);
        if (visMeta.scope === 'exclusive' && visMeta.ownerHeroName) {
          card.append(node('p', 'tag offer-owner-line', visMeta.ownerHeroName));
        }
        card.append(skillMetaBar(skill));
        const badges = this.statusBadgesRow(skill);
        if (badges) card.append(badges);
        const foot = node('p', 'codex-foot');
        foot.append(node('span', 'codex-id', entry.rarity ? entry.rarity : levelLabel(skill)));
        if (skill.prerequisite) foot.append(node('span', 'codex-pre', `前置：${skillName(skill.prerequisite)}`));
        foot.append(node('span', 'card-detail-hint', '点看详情'));
        card.append(foot);
        card.onclick = () => this.openSkillDetailModal(skill, visMeta.ownerHeroId ?? undefined);
        card.onkeydown = (event) => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.openSkillDetailModal(skill, visMeta.ownerHeroId ?? undefined); }
        };
        return { card };
      });
    } else if (this.codexTab === 'statuses') {
      const entries = STATUS_CODEX_LIST.filter((entry) => {
        if (this.codexStatusGroup && entry.group !== this.codexStatusGroup) return false;
        return matchText([
          entry.name, entry.groupLabel, categoryLabel(entry.category), entry.dispelText,
          entry.summary, entry.detail, entry.producedBy.join(' '), entry.readBy.join(' '),
        ].join(' '));
      });
      items = entries.map((entry) => ({ card: this.statusCodexCard(entry) }));
    } else {
      const entries = ZONE_CODEX_LIST.filter((entry) => matchText([
        entry.name, entry.statusLabel, entry.boardLabel, entry.signalMatchText,
        entry.summary, entry.detail, entry.producedBy.join(' '), entry.readBy.join(' '),
      ].join(' ')));
      items = entries.map((entry) => ({ card: this.zoneCodexCard(entry) }));
    }

    const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
    if (this.codexPage > totalPages) this.codexPage = totalPages;
    if (this.codexPage < 1) this.codexPage = 1;
    const start = (this.codexPage - 1) * pageSize;

    const wrap = node('div', `codex-grid codex-grid-${this.codexTab}`);
    const pageItems = items.slice(start, start + pageSize);
    if (!pageItems.length) wrap.append(node('p', 'hint codex-empty', '没有匹配的条目，换个关键词或分类试试。'));
    let lastGroupKey = '';
    for (const item of pageItems) {
      if (item.groupKey && item.groupKey !== lastGroupKey) {
        lastGroupKey = item.groupKey;
        const header = node('div', 'codex-group-header');
        header.append(node('strong', '', item.groupTitle ?? item.groupKey));
        if (item.groupSub) header.append(node('span', 'codex-group-sub', item.groupSub));
        wrap.append(header);
      }
      wrap.append(item.card);
    }

    const filterLabels: string[] = [];
    if (this.codexTab === 'heroes') {
      if (this.codexHeroFaction) filterLabels.push(this.codexHeroFaction);
      if (this.codexHeroFamily) {
        const fam = familiesForFaction(this.codexHeroFaction).find((f) => f.code === this.codexHeroFamily);
        if (fam) filterLabels.push(fam.label);
      }
    }
    if (this.codexQuery) filterLabels.push(`「${this.codexQuery}」`);
    const resultInner = node('div', 'codex-result-inner');
    const countBar = node('div', 'codex-count-bar', `共 ${items.length} 项${filterLabels.length ? ` · 筛选 ${filterLabels.join(' / ')}` : ''}`);
    resultInner.append(countBar, wrap, this.pagerBar(this.codexPage, totalPages, (page) => {
      this.codexPage = page;
      this.renderCodexResults();
    }));
    this.codexResultsEl.replaceChildren(resultInner);
  }

  private statusCodexCard(entry: CodexStatusEntry): HTMLElement {
    const card = node('article', `codex-card codex-status-card status-card-${entry.group} clickable-card`);
    card.setAttribute('role', 'button');
    card.tabIndex = 0;
    const head = node('div', 'codex-card-head');
    head.append(
      node('h3', '', entry.name),
      node('span', `status-category status-group-${entry.group}`, entry.groupLabel),
    );
    card.append(head);
    card.append(node('p', 'tag', `${entry.durationText} · ${entry.dispelText}`));
    card.append(node('p', 'codex-effects', entry.summary));
    const foot = node('p', 'codex-foot');
    const sourceText = entry.producedBy.length ? `来源 ${entry.producedBy.length} 技` : '当前暂无直接来源';
    foot.append(
      node('span', '', entry.readBy.length ? `${sourceText} · 联动 ${entry.readBy.length} 技` : sourceText),
      node('span', 'card-detail-hint', '点看详情'),
    );
    card.append(foot);

    const openDetail = () => {
      const autonomousDef = entry.isAutonomous ? STATUS_LIST.find((item) => item.id === entry.id) : undefined;
      const content = node('div', 'modal-section');
      content.append(node('p', 'modal-meta-line', `${entry.groupLabel} · ${entry.durationText} · ${entry.stackText}`));
      content.append(node('p', 'modal-meta-line', `驱散 / 净化：${entry.dispelText}`));
      content.append(node('p', 'modal-desc', autonomousDef ? statusFullText(autonomousDef) : entry.detail));
      content.append(node('p', 'modal-meta-line', `产出技能：${entry.producedBy.length ? entry.producedBy.join('、') : '当前技能池暂无直接产出'}`));
      if (entry.readBy.length) {
        content.append(node('p', 'modal-meta-line', `联动 / 读取：${entry.readBy.join('、')}`));
      }
      showContentModal({
        title: entry.name,
        subtitle: `状态说明 · ${entry.groupLabel}`,
        content,
      });
    };
    card.onclick = openDetail;
    card.onkeydown = (event) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openDetail(); }
    };
    return card;
  }

  private zoneCodexCard(entry: CodexZoneEntry): HTMLElement {
    const card = node('article', `codex-card codex-zone-card${entry.implemented ? '' : ' is-reserved'} clickable-card`);
    card.setAttribute('role', 'button');
    card.tabIndex = 0;
    const head = node('div', 'codex-card-head');
    head.append(
      node('h3', '', entry.name),
      node('span', `status-category ${entry.implemented ? 'zone-implemented' : 'zone-reserved'}`, entry.statusLabel),
    );
    card.append(head);
    card.append(node('p', 'tag', `棋盘标注「${entry.boardLabel}」 · ${entry.signalMatchText}`));
    card.append(node('p', 'codex-effects', entry.summary));
    const foot = node('p', 'codex-foot');
    const sourceText = entry.producedBy.length ? `铺设 ${entry.producedBy.length} 技` : '暂无投放技能';
    foot.append(
      node('span', '', entry.readBy.length ? `${sourceText} · 联动 ${entry.readBy.length} 技` : sourceText),
      node('span', 'card-detail-hint', '点看详情'),
    );
    card.append(foot);

    const openDetail = () => {
      const content = node('div', 'modal-section');
      content.append(node('p', 'modal-meta-line', `${entry.statusLabel} · 棋盘标注「${entry.boardLabel}」`));
      content.append(node('p', 'modal-meta-line', `判定口径：${entry.signalMatchText}（阵营隔离，敌我及异类格域同格共存互不覆盖）`));
      content.append(node('p', 'modal-desc', entry.detail));
      content.append(node('p', 'modal-meta-line', `铺设技能：${entry.producedBy.length ? entry.producedBy.join('、') : '当前技能池暂未投放'}`));
      if (entry.readBy.length) {
        content.append(node('p', 'modal-meta-line', `联动 / 读取：${entry.readBy.join('、')}`));
      }
      showContentModal({
        title: entry.name,
        subtitle: `格域说明 · ${entry.statusLabel}`,
        content,
      });
    };
    card.onclick = openDetail;
    card.onkeydown = (event) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openDetail(); }
    };
    return card;
  }

  private renderRunEnd(): void {
    this.ensureRunShell();
    this.screen = 'run-end';
    this.runEndPage = 1;
    this.syncFinishedRecord();
    this.persist();
    const content = node('div', 'run-end-window-content');
    const header = node('header', 'run-end-header');
    header.append(
      node('h1', '', this.run.ended?.outcome === 'victory' ? '通关第 50 轮' : '战役结束'),
      node('p', 'lede', `${this.run.ended?.reason ?? ''} · 到达轮次 ${this.run.round} · 剩余生命 ${this.run.life}`),
    );
    content.append(header);

    const stats = node('div', 'summary-cards run-end-stats');
    const wins = this.run.history.filter((entry) => entry.winner === 0).length;
    stats.append(
      this.statCard('到达轮次', `${this.run.round}`),
      this.statCard('胜负场次', `${wins} / ${Math.max(0, this.run.history.length - wins)}`),
      this.statCard('购买英雄', `${this.run.stats.heroPurchases}`),
      this.statCard('购买技能', `${this.run.stats.skillPurchases}`),
      this.statCard('商店刷新', `${this.run.stats.refreshes}`),
    );
    content.append(stats);

    const loadoutBox = node('section', 'panel run-end-loadout');
    loadoutBox.append(node('h2', '', '终局出战阵容'));
    const rosterList = node('div', 'run-end-roster-list');
    for (const heroId of this.run.team) {
      const heroState = this.run.roster[heroId];
      const filled = heroState.slots.filter(Boolean).length;
      const row = node('div', 'run-end-roster-row');
      row.append(
        node('strong', '', heroName(heroId)),
        node('span', 'tag', `装配 ${filled}/4 · (${heroState.col},${heroState.row})`),
        button('详情', () => this.openHeroDetailModal(heroId), false, 'sidebar-mini-btn'),
      );
      rosterList.append(row);
    }
    loadoutBox.append(rosterList);
    content.append(loadoutBox);

    const historyWrap = node('div', 'run-end-history');
    historyWrap.dataset.role = 'run-end-history';
    content.append(historyWrap);

    const actions = node('div', 'run-end-actions');
    if (this.lastBattleForReport) {
      actions.append(button('末场战报', () => this.openBattleReportModal(), false, 'run-end-report-btn'));
    }
    actions.append(
      button('返回首页', () => this.leaveEndedRunHome(), false, 'run-end-home-btn'),
      button('新种子再来一局', () => void this.startNewGame(), false, 'run-end-new-btn'),
    );
    content.append(actions);
    this.showTransientWindow('run-end', content, 'run-end-float-window');
    this.syncShellPresentation();
    this.renderRunEndHistory();
    this.battleView?.refreshViewport();
  }

  private renderRunEndHistory(): void {
    const wrap = this.root.querySelector<HTMLElement>('[data-role="run-end-history"]');
    if (!wrap || this.screen !== 'run-end') return;
    const height = window.innerHeight || 800;
    const pageSize = Math.max(1, Math.min(5, Math.floor((height - 470) / 34)));
    const totalPages = Math.max(1, Math.ceil(this.run.history.length / pageSize));
    if (this.runEndPage > totalPages) this.runEndPage = totalPages;
    if (this.runEndPage < 1) this.runEndPage = 1;
    const start = (this.runEndPage - 1) * pageSize;

    const box = node('div', 'run-end-history-inner');
    const list = node('div', 'history-list');
    const entries = this.run.history.slice(start, start + pageSize);
    if (!entries.length) list.append(node('div', 'hint', '本局暂无已完成轮次记录'));
    for (const entry of entries) {
      const row = node('div', 'history-entry', `轮 ${entry.round} · ${entry.winner === 0 ? '胜' : entry.winner === 2 ? '平' : '负'} · ${entry.tick} 拍 · 金币 ${entry.goldAfter} · 生命 ${entry.lifeAfter}`);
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
