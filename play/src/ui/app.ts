import { createBattle, summarize } from '../sim/battle.js';
import { MVP_HEROES, STATUS_LIST, skillById } from '../sim/content/index.js';
import { BattleView } from '../view/battle-view.js';
import {
  bandLabel, categoryHint, categoryLabel, endReasonLabel, skillSummary,
  stackPolicyLabel, statusEffectSummary, statusName, triggerLabel,
} from '../view/labels.js';
import {
  CODEX_CATALOG, HERO_OFFER_CHANCE_PERCENT, HERO_PRICES, MAX_TEAM, MIN_ROUND, PITY_K, PLAYABLE_CATALOG, QUOTAS, REFRESH_COST,
  advanceAfterSettlement, buyHero, buySkill, catalogPrice, chainDepthProgress, chooseOpeningHero, createRun,
  heroPrice, inspectSkillPurchase, prepareBattle, refreshShop, setHeroActive, setHeroPosition, setPolicy,
  setTalentPolicy, settleBattle, swapHeroPositions,
} from '../run/index.js';
import { POLICY_OPTIONS, policyBranches } from '../sim/policy.js';
import { describeBranch } from '../sim/describe.js';
import type { CommandResult, RunState } from '../run/types.js';
import type { Battle, SkillDef, StatusDef } from '../sim/types.js';
import { installMode, onInstallAvailabilityChange, requestAppInstall, type AppInstallMode } from '../pwa.js';
import { renderHexMap } from './hex-map.js';
import { bossCountdownText, expectedInterest, runHistoryTitle, settlementGoldText } from './format.js';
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

type ScreenName = 'home' | 'opening' | 'battle' | 'preparation' | 'records' | 'codex' | 'run-end';
type PrepTab = 'formation' | 'loadout' | 'skill-shop';
type CodexTab = 'heroes' | 'skills' | 'statuses';

const PREP_TABS: Array<{ id: PrepTab; label: string; title: string }> = [
  { id: 'formation', label: '布阵', title: '名册上阵与站位调整' },
  { id: 'loadout', label: '装配', title: '查看英雄独立天赋、4 个装配槽与链族谱' },
  { id: 'skill-shop', label: '商店', title: '技能与新英雄共享 4 格商店与刷新' },
];

const heroName = (id: string): string => {
  const hero = MVP_HEROES[id];
  return hero ? hero.name ?? hero.displayName ?? '未命名英雄' : '未知英雄';
};

const skillName = (id: string | null | undefined): string => {
  if (!id) return '空槽';
  try {
    const skill = skillById(id);
    return skill.name ?? skill.displayName ?? '未命名技能';
  } catch {
    return '未知技能';
  }
};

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
  const unit = tab === 'heroes' ? 200 : tab === 'skills' ? 135 : 125;
  const cols = width >= 1000 ? 3 : width >= 640 ? 2 : 1;
  const rows = Math.max(1, Math.floor((height - 235) / unit));
  const max = tab === 'heroes' ? 6 : tab === 'skills' ? 15 : 21;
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
  private formationSwapMode = false;
  private intelFocusKey = '';
  private intelModalOpen = false;
  private readonly intelOpenKeys = new Set<string>();
  private offerSlots: Record<string, number> = {};
  private prepBodyEl: HTMLElement | null = null;
  private prepStatsEl: HTMLElement | null = null;
  private prepMetaEl: HTMLElement | null = null;
  private prepStartBtn: HTMLButtonElement | null = null;
  private codexTab: CodexTab = 'heroes';
  private codexPage = 1;
  private codexQuery = '';
  private codexLevel = '';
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
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.intelModalOpen && this.screen === 'preparation') {
        event.preventDefault();
        this.closeIntelModal();
      }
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
    this.battleToken++;
    this.intelModalOpen = false;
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

  private saveSummary(run: RunState): string {
    if (run.mode === 'opening') return `开局选英雄 · 种子 ${run.runSeed}`;
    if (run.mode === 'battle') return `第 ${run.round} 轮战斗（重播本轮）· 生命 ${run.life}`;
    if (run.mode === 'preparation') return `第 ${run.round} 轮整备 · 生命 ${run.life} · 金币 ${run.gold}`;
    if (run.mode === 'settlement') return `第 ${run.round} 轮已结算 · 生命 ${run.life}`;
    return run.ended?.outcome === 'victory' ? `已通关第 ${run.round} 轮` : `战役结束 · 第 ${run.round} 轮`;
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
    item.append(node('span', 'menu-label', label), node('span', 'menu-desc', desc));
    return item;
  }

  private renderHome(): void {
    this.clearView();
    this.screen = 'home';
    const screen = node('main', 'screen home-screen');

    const hero = node('div', 'home-hero');
    hero.append(node('p', 'home-kicker', '六边形格盘 · 构筑自走棋'));
    hero.append(node('h1', 'home-title', '简笔画自动战斗构筑'));
    hero.append(node('p', 'home-subtitle', '随机三选一开局，装配四槽技能链，纯观战冲击第 50 轮。'));
    screen.append(hero);

    const saved = loadSavedRun(this.storage);
    const records = loadRecords(this.storage);
    const summary = summarizeRecords(records);

    const menu = node('nav', 'home-menu');
    menu.setAttribute('aria-label', '主菜单');
    menu.append(
      this.homeMenuItem('新游戏', '随机主种子重新开局，免费三选一选英雄', () => this.startNewGame(), 'menu-new'),
      this.homeMenuItem(
        '继续游戏',
        saved ? this.saveSummary(saved.run) : '暂无本机存档',
        () => this.continueGame(),
        'menu-continue',
        !saved,
      ),
      this.homeMenuItem(
        '记录/排名',
        summary.total > 0
          ? `本机 ${summary.total} 场 · 通关 ${summary.victories} 次 · 最高第 ${summary.bestRound} 轮`
          : '本机战役记录与最佳排名',
        () => this.openRecords(),
        'menu-records',
      ),
      this.homeMenuItem(
        '图鉴',
        `英雄 ${Object.keys(MVP_HEROES).length} · 技能 ${CODEX_CATALOG.length} · 状态 ${STATUS_LIST.length}`,
        () => this.openCodex('heroes'),
        'menu-codex',
      ),
    );
    const wikiItem = this.wikiAnchor('', 'home-menu-item wiki-menu-item');
    wikiItem.append(node('span', 'menu-label', '跳转 Wiki'), node('span', 'menu-desc', '设计规格、机制与数值资料库 ↗'));
    menu.append(wikiItem);
    screen.append(menu);

    const footer = node('div', 'home-footer');
    footer.append(node('span', 'save-note', '进度与排名仅保存在本机浏览器'));
    const mode = installMode();
    if (mode) {
      footer.append(button(mode === 'prompt' ? '安装到手机桌面' : '安装为独立 App', () => {
        void this.handleInstall(mode);
      }, false, 'install-btn'));
    }
    if (this.installHint) footer.append(node('p', 'install-hint', this.installHint));
    screen.append(footer);

    this.root.append(screen);
  }

  private startNewGame(): void {
    const existing = loadSavedRun(this.storage);
    if (existing && existing.run.mode !== 'opening' && existing.run.mode !== 'ended') {
      if (!window.confirm(`已有未完成的战役（第 ${existing.run.round} 轮）。开始新游戏会覆盖该进度，确定继续吗？`)) return;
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
    this.intelModalOpen = false;
    this.intelOpenKeys.clear();
    this.offerSlots = {};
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
    nav.append(
      button('记录/排名', () => this.openRecords(), false, active === 'records' ? 'active' : ''),
      button('图鉴', () => this.openCodex(this.codexTab), false, active === 'codex' ? 'active' : ''),
      this.wikiAnchor('Wiki ↗', 'sub-nav-wiki'),
    );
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
    const label = node('label', 'seed-label', '主种子');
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
    intro.append(node('h2', '', '选择一名免费英雄开始'), node('span', 'hint', '后续在整备期扩充名册与装配槽技能'));
    screen.append(intro);

    const cards = node('div', 'hero-grid');
    for (const heroId of this.run.opening) {
      const hero = MVP_HEROES[heroId];
      const card = node('article', 'hero-card');
      card.dataset.heroId = heroId;
      const main = node('div', 'hero-card-main');
      main.append(node('h3', 'hero-name', hero.name ?? hero.displayName ?? hero.id));
      main.append(node('p', 'tag', `${hero.faction ?? ''} · ${hero.line === 0 ? '前排' : '后排'} · 射程 ${hero.range}`));
      main.append(node('p', 'hero-stats-line', `生命 ${hero.hp} · 攻击 ${hero.atk} · 速率 ${hero.rate}`));
      const talentBox = node('div', 'talent-box');
      talentBox.append(
        node('div', 'talent-name', `天赋 · ${skillName(hero.talent.id)}`),
        node('div', 'talent-meta', `${bandLabel(hero.talent) || '天赋'} · 冷却 ${hero.talent.cd} · 能耗 ${hero.talent.cost}`),
      );
      const desc = node('p', 'talent-desc', skillSummary(hero.talent));
      desc.title = skillSummary(hero.talent);
      talentBox.append(desc);
      main.append(talentBox);
      if (hero.chain?.length) {
        main.append(node('p', 'chain-preview', `连锁：${hero.chain.map((skill) => skillName(skill.id)).join(' → ')}`));
        const chainDetails = node('div', 'opening-chain-details');
        for (const chainSkill of hero.chain) {
          const item = node('div', 'opening-chain-item');
          item.append(
            node('div', 'opening-chain-title', `${levelLabel(chainSkill)} · ${skillName(chainSkill.id)} · 冷却 ${chainSkill.cd} / 耗 ${chainSkill.cost}`),
            node('p', 'opening-chain-desc', skillSummary(chainSkill)),
          );
          chainDetails.append(item);
        }
        main.append(chainDetails);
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
        void this.startBattle();
      }, false, 'choose-hero-btn'));
      cards.append(card);
    }
    screen.append(cards);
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
    titleBox.append(node('div', 'run-stats', `生命 ${this.run.life} · 金币 ${this.run.gold} · 出战 ${this.run.team.length}/${MAX_TEAM} · 种子 ${this.run.runSeed}`));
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
    actions.append(button(this.run.ended ? '查看战役结果' : '进入整备期', () => {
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
    this.formationSwapMode = false;
    this.setNotice('');
    this.intelFocusKey = '';
    this.intelModalOpen = false;
    this.intelOpenKeys.clear();
    this.runEndPage = 1;
    if (!this.run.team.includes(this.selectedHeroId)) this.selectedHeroId = this.run.team[0] ?? '';
  }

  private renderPreparation(): void {
    this.clearView();
    this.screen = 'preparation';
    const screen = node('main', 'screen preparation-screen');

    const header = node('header', 'app-header prep-header');
    const titleBox = node('div', 'prep-title-box');
    titleBox.append(node('h1', '', `第 ${this.run.round} 轮整备`));
    this.prepStatsEl = node('div', 'run-stats prep-stats');
    titleBox.append(this.prepStatsEl);
    header.append(titleBox);
    const headerActions = node('div', 'header-actions');
    const topIntelBtn = button(`敌方情报（${this.run.enemy?.units.length ?? 0}）`, () => this.openIntelModal(), false, 'open-intel-btn prep-intel-btn');
    topIntelBtn.title = '查看下一轮敌方阵容、格位、技能与策略情报';
    headerActions.append(topIntelBtn);
    headerActions.append(button('返回首页', () => {
      this.persist();
      this.openHome();
    }, false, 'prep-home-btn'));
    this.prepStartBtn = button(`开战 · 第 ${this.run.round} 轮`, () => void this.startBattle(), this.run.team.length < 1, 'prep-start-btn');
    this.prepStartBtn.title = '冻结战前配置并开战';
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
    screen.append(toolbar);
    this.prepMetaEl = node('div', 'prep-meta-line');
    screen.append(this.prepMetaEl);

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
    this.ensurePrepSelection();
    this.prepStatsEl.replaceChildren(
      node('span', '', `生命 ${this.run.life} · 金币 ${this.run.gold} · 出战 ${this.run.team.length}/${MAX_TEAM}`),
      node('span', '', ` · 预计利息 +${expectedInterest(this.run.gold)} · 连胜 ${this.run.streakWin} · 连败 ${this.run.streakLoss}`),
      node('span', 'prep-boss-countdown', ` · ${bossCountdownText(this.run.round)}`),
      node('span', 'run-seed', ` · 种子 ${this.run.runSeed}`),
    );
    if (this.prepStartBtn) {
      this.prepStartBtn.disabled = this.run.team.length < 1;
      this.prepStartBtn.textContent = `开战 · 第 ${this.run.round} 轮`;
    }
    this.prepBodyEl.parentElement?.querySelectorAll<HTMLButtonElement>('.prep-tab-btn').forEach((tabBtn) => {
      const active = tabBtn.dataset.tab === this.prepTab;
      tabBtn.classList.toggle('active', active);
      tabBtn.setAttribute('aria-selected', String(active));
    });

    const enemyName = this.run.enemy?.name ?? '未生成';
    const settlement = this.run.lastSettlement;
    const settlementText = settlement
      ? `上轮结算：${settlementGoldText(settlement)}`
      : `当前阶段：整备期`;
    this.prepMetaEl.textContent = `敌方：${enemyName} · ${settlementText}`;
    this.prepMetaEl.title = settlement
      ? `上轮结果：${settlement.winner === 0 ? '胜利' : settlement.winner === 1 ? '失败' : '平局'}（${endReasonLabel(settlement.reason)}）`
      : enemyName;

    const panel = this.buildPrepTabPanel();
    this.prepBodyEl.replaceChildren(panel);
    this.prepBodyEl.parentElement?.querySelector('.notice-toast')?.remove();
    if (this.notice) this.prepBodyEl.parentElement?.append(this.noticeToast(this.notice));
    this.syncIntelModal();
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
    this.formationSwapMode = false;
    this.intelModalOpen = false;
    this.setNotice('');
    this.refreshPreparation();
  }

  private openIntelModal(focusKey = ''): void {
    this.intelModalOpen = true;
    if (focusKey) {
      this.intelFocusKey = focusKey;
      this.intelOpenKeys.add(focusKey);
    }
    this.setNotice('');
    this.refreshPreparation();
  }

  private closeIntelModal(restoreFocus = true): void {
    this.intelModalOpen = false;
    this.syncIntelModal();
    if (restoreFocus) this.root.querySelector<HTMLElement>('.open-intel-btn')?.focus({ preventScroll: true });
  }

  private syncIntelModal(): void {
    const host = this.prepBodyEl?.parentElement;
    if (!host) return;
    const existing = host.querySelector<HTMLElement>('.intel-modal-backdrop');
    if (!this.intelModalOpen || this.screen !== 'preparation') {
      existing?.remove();
      return;
    }

    if (!existing) {
      const backdrop = node('div', 'intel-modal-backdrop');
      backdrop.addEventListener('click', (event) => {
        if (event.target === backdrop) this.closeIntelModal();
      });

      const dialog = node('div', 'panel intel-modal');
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('aria-label', '敌方情报');
      dialog.tabIndex = -1;

      const head = node('div', 'panel-head intel-modal-head');
      const titleBox = node('div', 'intel-modal-title');
      const enemy = this.run.enemy;
      titleBox.append(node('h2', '', '敌方情报'), node('span', 'tag', enemy?.name ?? ''));
      if (enemy?.boss) titleBox.append(node('span', 'boss-tag is-boss', 'Boss 轮'));
      head.append(titleBox, button('关闭', () => this.closeIntelModal(), false, 'close-intel-btn'));

      dialog.append(head, node('div', 'intel-modal-body'));
      backdrop.append(dialog);
      backdrop.addEventListener('keydown', (event) => {
        if (event.key !== 'Tab') return;
        const focusables = Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled), summary, [tabindex="0"]'))
          .filter((el) => el.getClientRects().length > 0);
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
          event.preventDefault();
          last.focus({ preventScroll: true });
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus({ preventScroll: true });
        }
      });
      host.append(backdrop);
      this.syncIntelModalBody();
      dialog.focus({ preventScroll: true });
      return;
    }

    this.syncIntelModalBody();
  }

  private syncIntelModalBody(): void {
    if (!this.intelModalOpen) return;
    const body = this.root.querySelector<HTMLElement>('.intel-modal-body');
    if (body) body.replaceChildren(this.intelModalContent());
  }

  private formationPanel(): HTMLElement {
    const panel = node('section', 'tab-panel formation-tab');
    const rosterBox = node('div', 'roster-box');
    const rosterStrip = node('div', 'roster-strip');
    for (const heroId of Object.keys(this.run.roster)) {
      const active = this.run.team.includes(heroId);
      const chip = node('div', `roster-chip${active ? ' active' : ''}${this.selectedHeroId === heroId ? ' selected' : ''}`);
      const nameBtn = button(heroName(heroId), () => {
        this.selectedHeroId = heroId;
        this.setNotice('');
        this.refreshPreparation();
      }, false, 'chip-name-btn');
      nameBtn.title = `${heroName(heroId)} · (${this.run.roster[heroId].col},${this.run.roster[heroId].row})`;
      const toggleBtn = button(active ? '下阵' : '上阵', () => {
        this.apply(setHeroActive(this.run, heroId, !active));
      }, false, 'chip-toggle-btn');
      chip.append(nameBtn, toggleBtn);
      rosterStrip.append(chip);
    }
    const rosterHint = node('p', 'hint roster-hint', this.formationSwapMode
      ? '换位模式已开启：点另一名已上阵己方棋子即可原子交换格位'
      : '点己方棋子切换选中 → 点空格移动；开启「换位模式」后点另一名己方棋子原子换位；点敌方棋子看情报');
    rosterHint.title = '三角轮廓=前排亲和、方框轮廓=后排亲和（随英雄固定）；默认点己方棋子切换选中，开启换位模式后点另一名己方棋子交换格位；顶栏与布阵页均可直达敌方情报。';
    rosterBox.append(rosterStrip, rosterHint);
    panel.append(rosterBox);

    const main = node('div', 'formation-main');
    const boardPanel = node('div', 'panel formation-board-panel');
    const boardHead = node('div', 'panel-head');
    const boardActions = node('div', 'board-head-actions');
    const enemyCount = this.run.enemy?.units.length ?? 0;
    const swapModeBtn = button(this.formationSwapMode ? '换位模式：开' : '换位模式：关', () => {
      this.formationSwapMode = !this.formationSwapMode;
      this.setNotice(this.formationSwapMode ? '请点击另一名已上阵己方棋子完成原子换位' : '');
      this.refreshPreparation();
    }, this.run.team.length < 2, `swap-mode-btn${this.formationSwapMode ? ' active' : ''}`);
    swapModeBtn.setAttribute('aria-pressed', String(this.formationSwapMode));
    swapModeBtn.title = '开启后点击另一名已上阵己方棋子即可与其交换格位';
    const intelBtn = button(`敌方情报（${enemyCount}）`, () => this.openIntelModal(), false, 'open-intel-board-btn');
    intelBtn.title = '弹出敌方情报与技能详情';
    boardActions.append(
      node('span', 'tag selected-hero-tag', `选中：${this.selectedHeroId ? heroName(this.selectedHeroId) : '无'}`),
      swapModeBtn,
      intelBtn,
    );
    boardHead.append(node('h2', '', '己方站位'), boardActions);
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
      enemyLabel: '敌方半场 · 站位预览',
      allyLabel: '己方半场 · 点空格布阵',
      extraCellClass: () => 'formation-cell',
      isCellInteractive: (_col, row, token) => (row >= 6 && row < 12) || token?.team === 1,
      isCellPlaceable: (_col, row, token) => row >= 6 && row < 12 && !token,
      cellTitle: (col, row, token) => {
        if (token?.team === 0) {
          const role = token.line === 0 ? '前排亲和' : '后排亲和';
          return this.formationSwapMode && token.key !== this.selectedHeroId
            ? `${token.name} · ${role} · 格位 (${col},${row}) · 点击与选中英雄交换格位`
            : `${token.name} · ${role} · 格位 (${col},${row}) · 点击选中`;
        }
        if (token?.team === 1) {
          const intel = this.run.enemy?.units.find((item) => item.col === col && item.row === row);
          const skills = intel ? `：${intel.skillIds.map(skillName).join(' / ')}` : '';
          return `敌方 ${token.name} (${col},${row})${skills} · 点击查看情报`;
        }
        return row >= 6 && row < 12 ? `空格 (${col},${row}) · 点击移动选中英雄到此` : `敌方半场 (${col},${row})`;
      },
      onCellClick: (col, row, token) => {
        if (token && token.team === 1) {
          this.openIntelModal(`${col},${row}`);
          return;
        }
        if (token && token.team === 0 && row >= 6 && row < 12) {
          if (this.formationSwapMode && this.selectedHeroId !== token.key && this.run.team.includes(this.selectedHeroId) && this.run.team.includes(token.key)) {
            this.formationSwapMode = false;
            this.apply(swapHeroPositions(this.run, this.selectedHeroId, token.key));
            return;
          }
          this.selectedHeroId = token.key;
          this.formationSwapMode = false;
          this.setNotice('');
          this.refreshPreparation();
          return;
        }
        if (row < 6 || row >= 12) return;
        if (!this.selectedHeroId || !this.run.team.includes(this.selectedHeroId)) {
          this.setNotice('选中英雄未上阵，请先点「上阵」');
          this.refreshPreparation();
          return;
        }
        this.apply(setHeroPosition(this.run, this.selectedHeroId, col, row));
      },
    }));
    main.append(boardPanel);

    const detail = node('aside', 'panel selected-hero-panel');
    if (this.selectedHeroId && this.run.roster[this.selectedHeroId]) {
      const heroId = this.selectedHeroId;
      const heroDef = MVP_HEROES[heroId];
      const heroState = this.run.roster[heroId];
      detail.append(
        node('h2', '', heroName(heroId)),
        node('p', 'tag', `${heroDef.faction ?? ''} · ${heroDef.line === 0 ? '前排' : '后排'} · 射程 ${heroDef.range} · (${heroState.col},${heroState.row})`),
        node('p', 'hero-stats-line', `生命 ${heroDef.hp} · 攻击 ${heroDef.atk} · 速率 ${heroDef.rate}${this.run.team.includes(heroId) ? '' : ' · 未上阵'}`),
      );
      const talentSlot = node('div', 'mini-slot slot-talent');
      talentSlot.append(
        node('span', 'slot-index', '天赋（独立槽）'),
        node('span', 'slot-skill', skillName(heroDef.talent.id)),
        node('span', 'mini-slot-meta', `冷却 ${heroDef.talent.cd} · 耗 ${heroDef.talent.cost}`),
      );
      detail.append(talentSlot);
      const slots = node('div', 'mini-slot-grid');
      heroState.slots.forEach((skillId, index) => {
        const slot = node('div', `mini-slot slot-${index}`);
        slot.append(node('span', 'slot-index', `槽${index + 1}`), node('span', 'slot-skill', skillName(skillId)));
        if (skillId) {
          const skill = skillById(skillId);
          slot.append(node('span', 'mini-slot-meta', `冷却 ${skill.cd} · 耗 ${skill.cost}`));
        }
        slots.append(slot);
      });
      detail.append(slots);
      detail.append(node('p', 'selected-talent-desc', `天赋说明：${skillSummary(heroDef.talent)}`));
      detail.append(node('p', 'hint line-role-hint', `阵线亲和：${heroDef.line === 0 ? '前排' : '后排'}（随英雄固定） · 当前站位位于己方${heroState.row <= 7 ? '靠前区' : '靠后区'}`));
      if (this.run.team.includes(heroId) && this.run.team.length >= 2) {
        const swapBox = node('div', 'inline-actions formation-swap-controls');
        const swapSelect = document.createElement('select');
        swapSelect.className = 'formation-swap-select';
        swapSelect.setAttribute('aria-label', '选择换位队友');
        for (const otherId of this.run.team.filter((id) => id !== heroId)) {
          const option = document.createElement('option');
          option.value = otherId;
          option.textContent = `${heroName(otherId)} (${this.run.roster[otherId].col},${this.run.roster[otherId].row})`;
          swapSelect.append(option);
        }
        swapBox.append(swapSelect, button('交换站位', () => {
          if (swapSelect.value) this.apply(swapHeroPositions(this.run, heroId, swapSelect.value));
        }, false, 'swap-position-btn'));
        detail.append(swapBox);
      }
      detail.append(button('查看装配与连锁 →', () => {
        this.loadoutHeroId = heroId;
        this.switchPrepTab('loadout');
      }, false, 'goto-loadout-btn'));
    }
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
    head.append(node('span', 'tag', `${heroDef.faction ?? ''} · ${heroDef.line === 0 ? '前排' : '后排'} · 射程 ${heroDef.range} · 位置 (${heroState.col},${heroState.row})`));
    const jumpGroup = node('div', 'inline-actions');
    jumpGroup.append(
      button('去布阵', () => {
        this.selectedHeroId = heroId;
        this.switchPrepTab('formation');
      }, false, 'loadout-to-formation'),
      button('去技能商店', () => this.switchPrepTab('skill-shop'), false, 'loadout-to-skill-shop'),
    );
    head.append(jumpGroup);
    box.append(head);

    const slotsGrid = node('div', 'loadout-slot-grid');
    const talent = heroDef.talent;
    const talentCard = node('article', 'loadout-slot-card slot-card-talent');
    const talentHead = node('div', 'slot-card-head');
    talentHead.append(
      node('span', 'slot-badge', '天赋 · 独立槽（不占装配槽、不可替换）'),
      node('span', 'tag', `${levelLabel(talent)}${bandLabel(talent) ? ` · ${bandLabel(talent)}` : ''}`),
    );
    talentCard.append(talentHead, node('h3', 'slot-skill-name', skillName(talent.id)));
    talentCard.append(node('p', 'slot-meta', `冷却 ${talent.cd} · 能耗 ${talent.cost}`));
    talentCard.append(this.skillDescription(talent));
    const talentProgress = chainDepthProgress(talent);
    talentCard.append(node('p', 'chain-depth-hint',
      `${talentProgress.text}${talentProgress.nextSkillId ? ` · 下一节点：${skillName(talentProgress.nextSkillId)}` : ''}`));
    const talentChainLine = node('p', 'chain-hint');
    const talentParts: string[] = [];
    const talentNext = PLAYABLE_CATALOG.filter((entry) => entry.skill.prerequisite === talent.id).map((entry) => skillName(entry.skill.id));
    if (talentNext.length) talentParts.push(`可进阶：${talentNext.join('、')}`);
    talentChainLine.textContent = talentParts.length
      ? `${talentParts.join(' · ')}（专属后继装进下方装配槽）`
      : '独立天赋槽（随英雄固定；专属后继装进下方装配槽）';
    talentCard.append(talentChainLine, this.policyControls(heroId, 'talent', talent));
    slotsGrid.append(talentCard);

    heroState.slots.forEach((skillId, index) => {
      const card = node('article', `loadout-slot-card slot-card-${index}`);
      const titleRow = node('div', 'slot-card-head');
      titleRow.append(node('span', 'slot-badge', `装配槽 ${index + 1}`));
      if (!skillId) {
        card.append(
          titleRow,
          node('p', 'empty-slot-text', '空槽'),
          node('p', 'hint empty-slot-hint', '空槽可放任意已购技能；已装技能也可被新购技能直接覆盖重练（独立天赋槽不受影响）。'),
          node('p', 'chain-depth-hint', chainDepthProgress(null).text),
          this.policyControls(heroId, index, null),
        );
        card.append(button('去技能商店购买 →', () => this.switchPrepTab('skill-shop'), false, 'empty-slot-go-btn'));
      } else {
        const skill = skillById(skillId);
        titleRow.append(node('span', 'tag', `${levelLabel(skill)}${bandLabel(skill) ? ` · ${bandLabel(skill)}` : ''}`));
        card.append(titleRow, node('h3', 'slot-skill-name', skillName(skillId)));
        card.append(node('p', 'slot-meta', `冷却 ${skill.cd} · 能耗 ${skill.cost}`));
        card.append(this.skillDescription(skill));
        const chainLine = node('p', 'chain-hint');
        const parts: string[] = [];
        if (skill.prerequisite) parts.push(`前置：${skillName(skill.prerequisite)}`);
        const nextSkills = PLAYABLE_CATALOG.filter((entry) => entry.skill.prerequisite === skillId).map((entry) => skillName(entry.skill.id));
        if (nextSkills.length) parts.push(`可进阶：${nextSkills.join('、')}`);
        chainLine.textContent = parts.length ? parts.join(' · ') : '装配槽（可自由覆盖换购）';
        const progress = chainDepthProgress(skill);
        card.append(node('p', 'chain-depth-hint',
          `${progress.text}${progress.nextSkillId ? ` · 下一节点：${skillName(progress.nextSkillId)}` : ''}`));
        card.append(chainLine);
        card.append(this.policyControls(heroId, index, skill));
      }
      slotsGrid.append(card);
    });
    box.append(slotsGrid);
    panel.append(box);
    return panel;
  }

  private policyControls(heroId: string, slot: number | 'talent', skill: SkillDef | null): HTMLElement {
    const isTalent = slot === 'talent';
    const titleText = isTalent ? '天赋' : `槽 ${(slot as number) + 1}`;
    const wrap = node('div', 'policy-controls');
    const label = document.createElement('label');
    label.className = 'policy-label';
    label.textContent = `${titleText} 出手策略覆盖`;
    const select = document.createElement('select');
    select.className = isTalent ? 'policy-select policy-talent' : `policy-select policy-slot-${slot}`;
    select.setAttribute('aria-label', `${titleText}出手策略`);
    const defaultOption = document.createElement('option');
    defaultOption.value = '';
    defaultOption.textContent = '沿用缺省（技能自带）';
    select.append(defaultOption);
    const bandHints: Record<string, string> = { always: '生产 2 档', night_shadow: '兑现 3 档', peril: '反制 0 档', twin: '兑现 3 档·战场互斥' };
    for (const item of POLICY_OPTIONS) {
      const option = document.createElement('option');
      option.value = item.id;
      option.textContent = `${item.label}（${bandHints[item.id] ?? ''}）`;
      select.append(option);
    }
    const current = isTalent
      ? (this.run.roster[heroId]?.talentPolicy ?? null)
      : (this.run.policies[heroId]?.[slot as number] ?? null);
    select.value = current ?? '';
    select.onchange = () => this.apply(isTalent
      ? setTalentPolicy(this.run, heroId, select.value || null)
      : setPolicy(this.run, heroId, slot as number, select.value || null));
    label.htmlFor = select.id = `policy-${heroId}-${slot}`;
    wrap.append(label, select);
    if (skill && current) {
      wrap.append(node('p', 'policy-preview', policyBranches(skill, current).map((branch) => describeBranch(branch, skill)).join(' / ')));
    } else if (skill && skill.branches?.length) {
      wrap.append(node('p', 'policy-preview', skill.branches.map((branch) => describeBranch(branch, skill)).join(' / ')));
    }
    return wrap;
  }

  private skillDescription(skill: SkillDef): HTMLElement {
    const text = skillSummary(skill);
    const desc = node('p', 'skill-desc', text);
    desc.title = `${text}（点击展开/收起）`;
    desc.onclick = () => desc.classList.toggle('expanded');
    return desc;
  }

  private rosterSummaryStrip(): HTMLElement {
    const rosterIds = Object.keys(this.run.roster);
    const summaryStrip = node('div', 'roster-summary-strip');
    const summaryHead = node('div', 'roster-summary-head');
    summaryHead.append(
      node('strong', '', `当前名册（${rosterIds.length}/${Object.keys(MVP_HEROES).length}）`),
      node('span', 'hint', `出战 ${this.run.team.length}/${MAX_TEAM} · 名册英雄共同进技能池 · 点标签去布阵`),
    );
    summaryStrip.append(summaryHead);
    const chips = node('div', 'roster-summary-chips');
    for (const id of rosterIds) {
      const inTeam = this.run.team.includes(id);
      const filled = this.run.roster[id].slots.filter(Boolean).length;
      chips.append(button(`${heroName(id)} · ${inTeam ? '出战' : '替补'} · ${filled}/4槽`, () => {
        this.selectedHeroId = id;
        this.switchPrepTab('formation');
      }, false, `roster-jump-chip${inTeam ? ' in-team' : ''}`));
    }
    summaryStrip.append(chips);
    return summaryStrip;
  }

  private shopPanel(): HTMLElement {
    const panel = node('section', 'tab-panel shop-tab skill-shop-tab');
    const offers = this.run.shop;
    const head = node('div', 'panel-head shop-head');
    head.append(node('h2', '', '整备商店 · 4 格共享'));
    head.append(node('span', 'tag skill-shop-count', `货架 ${offers.length}/4 件 · 下次英雄招募 ${heroPrice(this.run.purchasedHeroes)} 金`));
    head.append(button(`刷新商店 · ${REFRESH_COST} 金`, () => this.apply(refreshShop(this.run)), this.run.gold < REFRESH_COST, 'refresh-shop-btn'));
    panel.append(head);
    panel.append(node('p', 'shop-odds-line hint',
      `每次刷新 ${HERO_OFFER_CHANCE_PERCENT}% 概率出现 1 名新英雄（至多 1 名，价 ${HERO_PRICES.join('/')} 金，第 4 笔起 ${HERO_PRICES[HERO_PRICES.length - 1]} 金）· 其余坑刷已持有名册英雄当前可刷的技能`));
    const pityText = this.run.round >= MIN_ROUND.T4
      ? `${this.run.pityDry}/${PITY_K}`
      : `第 ${MIN_ROUND.T4} 轮起累计（当前 ${this.run.pityDry}）`;
    panel.append(node('p', 'shop-quota-line',
      `技能未定档按链层价 2/3/5/8 金、权重 100/60/30/12 · 保底 ${pityText} · 配额 T3 ${this.run.quotaUsed.T3}/${QUOTAS.T3} · T4 ${this.run.quotaUsed.T4}/${QUOTAS.T4} · T5 ${this.run.quotaUsed.T5}/${QUOTAS.T5}`));

    const grid = node('div', 'skill-offer-grid');
    for (const offer of offers) {
      if (offer.kind === 'hero') {
        const hero = MVP_HEROES[offer.heroId];
        const card = node('article', 'skill-offer hero-recruit-offer');
        card.dataset.offerId = offer.id;
        card.dataset.kind = 'hero';
        const topRow = node('div', 'offer-top-row');
        topRow.append(node('h3', '', heroName(offer.heroId)), node('span', 'offer-price', `${offer.price} 金`));
        card.append(topRow);
        card.append(node('p', 'tag offer-tag', `新英雄招募 · ${hero?.faction ?? ''} · ${hero?.line === 0 ? '前排' : '后排'} · 射程 ${hero?.range ?? '-'}`));
        card.append(node('p', 'offer-meta-line', `生命 ${hero?.hp ?? '-'} / 攻 ${hero?.atk ?? '-'} / 速 ${hero?.rate ?? '-'} · 天赋：${hero ? skillName(hero.talent.id) : ''}`));
        card.append(node('p', 'hint', '购买后进入名册（不自动上阵），也可先给替补装配再换上。'));
        card.append(button(`招募英雄 · ${offer.price} 金`, () => this.apply(buyHero(this.run, offer.id)), this.run.gold < offer.price, 'buy-hero-btn'));
        grid.append(card);
        continue;
      }

      const heroId = offer.heroId;
      const heroState = this.run.roster[heroId];
      const skill = skillById(offer.skillId);
      const card = node('article', 'skill-offer');
      card.dataset.offerId = offer.id;
      card.dataset.kind = 'skill';
      card.dataset.heroId = heroId;
      const topRow = node('div', 'offer-top-row');
      topRow.append(node('h3', '', skillName(skill.id)), node('span', 'offer-price', `${offer.price} 金`));
      card.append(topRow);
      const rarityText = offer.rarity ? `稀有度 ${offer.rarity}` : '稀有度未定档';
      card.append(node('p', 'tag offer-tag', `${rarityText} · ${levelLabel(skill)} · ${bandLabel(skill)}`));
      card.append(node('p', 'offer-meta-line', `冷却 ${skill.cd} · 能耗 ${skill.cost}${skill.castTime ? ` · 吟唱 ${skill.castTime} 拍` : ''}`));
      card.append(this.skillDescription(skill));

      const controls = node('div', 'buy-controls');
      controls.append(node('span', 'tag buy-target-tag', `给：${heroName(heroId)}${heroState && !this.run.team.includes(heroId) ? '（替补）' : ''}`));
      const slotSelect = document.createElement('select');
      slotSelect.className = 'buy-slot-select';
      slotSelect.setAttribute('aria-label', `给${heroName(heroId)}购买目标槽位`);
      for (let slot = 0; slot < 4; slot++) {
        const option = document.createElement('option');
        option.value = String(slot);
        slotSelect.append(option);
      }
      const savedSlot = this.offerSlots[offer.id];
      slotSelect.value = String(savedSlot !== undefined && savedSlot >= 0 && savedSlot <= 3 ? savedSlot : 0);

      const reasonEl = node('p', 'purchase-reason');
      const buyBtn = button(`购买 · ${offer.price}金`, () => {
        rememberSlot();
        this.apply(buySkill(this.run, offer.id, Number(slotSelect.value)));
      }, false, 'buy-skill-btn');

      const updatePurchaseState = (): void => {
        for (const option of Array.from(slotSelect.options)) {
          const slot = Number(option.value);
          const occupant = heroState?.slots[slot] ?? null;
          option.textContent = `槽 ${slot + 1}（${occupant ? `覆盖：${skillName(occupant)}` : '空槽'}）`;
        }
        const targetSlot = Number(slotSelect.value);
        const current = inspectSkillPurchase(this.run, offer.id, targetSlot);
        const occupant = heroState?.slots[targetSlot] ?? null;
        buyBtn.disabled = !current.ok;
        buyBtn.textContent = current.ok ? `购买 · ${offer.price}金` : '当前不可购买';
        reasonEl.textContent = current.ok
          ? `可购买：给「${heroName(heroId)}」装入槽 ${targetSlot + 1}${occupant ? `，并覆盖「${skillName(occupant)}」（旧卡不返金）` : '（空槽）'}。`
          : `不可购买原因：${current.reason}`;
      };

      const rememberSlot = (): void => {
        this.offerSlots[offer.id] = Number(slotSelect.value);
        updatePurchaseState();
      };
      slotSelect.onchange = rememberSlot;
      updatePurchaseState();

      controls.append(slotSelect, buyBtn);
      card.append(controls, reasonEl);
      grid.append(card);
    }
    if (!offers.length) grid.append(node('p', 'hint', '商店货架已空，可花 1 金刷新。'));
    panel.append(grid, node('p', 'hint shop-active-only-hint', '技能绑定刷出时归属的英雄（已装备不刷、按该英雄装配槽当前装备决定可见层）；同技能可被不同英雄各自刷出。替补英雄在名册内同样进技能池、可预购装配，换上阵后才进战斗。'), this.rosterSummaryStrip());
    return panel;
  }

  private intelModalContent(): HTMLElement {
    const enemy = this.run.enemy;
    const layout = node('div', 'intel-layout');
    const units = enemy?.units ?? [];

    const list = node('div', 'enemy-card-list');
    let focusedCard: HTMLElement | null = null;
    for (const unit of units) {
      const hero = MVP_HEROES[unit.heroId];
      const cellKey = `${unit.col},${unit.row}`;
      const isFocused = this.intelFocusKey === cellKey;
      const card = node('article', `enemy-unit-card${isFocused ? ' selected' : ''}`);
      card.dataset.cellKey = cellKey;
      card.append(node('h3', '', heroName(unit.heroId)));
      card.append(node('p', 'tag', `${hero?.faction ?? ''} · ${unit.line === 0 ? '前排' : '后排'} · 格位 (${unit.col},${unit.row})`));
      if (hero) card.append(node('p', 'enemy-hero-stats', `生命 ${hero.hp} · 攻击 ${hero.atk} · 速率 ${hero.rate} · 射程 ${hero.range} · 阵容类型：${enemy?.type ?? ''}`));
      const skillsBox = node('div', 'enemy-skill-list');
      unit.skillIds.forEach((skillId, index) => {
        const skill = skillById(skillId);
        const policyId = unit.policies?.[index] ?? null;
        const strategyLabel = policyId ? POLICY_OPTIONS.find((item) => item.id === policyId)?.label ?? '覆盖策略' : '沿用缺省';
        const line = node('div', 'enemy-skill-row');
        line.title = `${skillSummary(skill)} · 策略：${strategyLabel}`;
        line.append(
          node('span', 'enemy-skill-name', `${index === 0 ? '天赋' : levelLabel(skill)} · ${skillName(skillId)}`),
          node('span', 'enemy-skill-meta', `冷却 ${skill.cd} · 耗 ${skill.cost} · 策略 ${strategyLabel}`),
        );
        skillsBox.append(line);
      });
      card.append(skillsBox);
      const details = document.createElement('details');
      details.className = 'enemy-details';
      details.open = this.intelOpenKeys.has(cellKey);
      details.append(node('summary', '', '展开技能说明'));
      details.addEventListener('toggle', () => {
        if (details.open) this.intelOpenKeys.add(cellKey);
        else this.intelOpenKeys.delete(cellKey);
      });
      for (const skillId of unit.skillIds) {
        const skill = skillById(skillId);
        details.append(node('p', 'enemy-skill-desc', `${skillName(skillId)}：${skillSummary(skill)}`));
      }
      card.append(details);
      if (isFocused) focusedCard = card;
      list.append(card);
    }
    layout.append(list);

    if (focusedCard) {
      const target = focusedCard;
      requestAnimationFrame(() => {
        if (!target.isConnected) return;
        const cardTop = target.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
        const viewBottom = list.scrollTop + list.clientHeight;
        if (cardTop < list.scrollTop) list.scrollTop = Math.max(0, cardTop - 6);
        else if (cardTop + target.offsetHeight > viewBottom) list.scrollTop = cardTop + target.offsetHeight - list.clientHeight + 6;
      });
    }
    return layout;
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
        if (!window.confirm('确定清空本机全部战役记录与排名吗？此操作不可恢复。')) return;
        clearRecords(this.storage);
        this.recordsPage = 1;
        this.renderRecords();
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
        button('去开新一局', () => this.startNewGame(), false, 'empty-new-game-btn'),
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
    this.clearView();
    this.screen = 'codex';
    const screen = node('main', 'screen codex-screen');
    screen.append(this.subTopbar('图鉴', 'codex'));

    const toolbar = node('div', 'codex-toolbar');
    const tabs = node('div', 'codex-tabs');
    const tabDefs: Array<{ id: CodexTab; label: string }> = [
      { id: 'heroes', label: `英雄 ${Object.keys(MVP_HEROES).length}` },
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
        const input = screen.querySelector<HTMLInputElement>('.codex-search');
        if (input) input.value = '';
        const levelSelect = screen.querySelector<HTMLSelectElement>('.codex-level-select');
        if (levelSelect) levelSelect.value = '';
        this.syncCodexToolbarState(screen);
        this.renderCodexResults();
      }, false, `codex-tab codex-tab-${def.id}`);
      tabBtn.dataset.codexTab = def.id;
      tabs.append(tabBtn);
    }
    toolbar.append(tabs);

    const filters = node('div', 'codex-filters');
    const levelSelect = document.createElement('select');
    levelSelect.className = 'codex-level-select';
    levelSelect.setAttribute('aria-label', '按技能层级筛选');
    const levelOptions: Array<[string, string]> = [['', '全部层级'], ['L1', 'L1'], ['L2', 'L2'], ['L3', 'L3'], ['L4', 'L4']];
    for (const [value, text] of levelOptions) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = text;
      levelSelect.append(option);
    }
    levelSelect.onchange = () => {
      this.codexLevel = levelSelect.value;
      this.codexPage = 1;
      this.renderCodexResults();
    };
    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'codex-search';
    search.placeholder = '搜索名称 / 效果 / 类别';
    search.setAttribute('aria-label', '搜索图鉴');
    search.oninput = () => {
      this.codexQuery = search.value;
      this.codexPage = 1;
      this.renderCodexResults();
    };
    filters.append(levelSelect, search);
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
    const levelSelect = screen.querySelector<HTMLSelectElement>('.codex-level-select');
    if (levelSelect) levelSelect.hidden = this.codexTab !== 'skills';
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
      cards = heroes.map((hero) => {
        const card = node('article', 'codex-card codex-hero-card');
        card.append(node('h3', '', hero.name ?? '未命名英雄'));
        card.append(node('p', 'tag', `${hero.faction ?? ''} · ${hero.line === 0 ? '前排' : '后排'} · 射程 ${hero.range}`));
        card.append(node('p', 'codex-stats', `生命 ${hero.hp} · 攻击 ${hero.atk} · 速率 ${hero.rate}`));
        card.append(node('p', 'codex-line', `天赋：${skillName(hero.talent.id)}`));
        card.append(this.skillDescription(hero.talent));
        if (hero.chain?.length) {
          card.append(node('p', 'codex-chain', `连锁：${hero.chain.map((skill) => `${skillName(skill.id)}（${levelLabel(skill)}）`).join(' → ')}`));
        }
        return card;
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
        const card = node('article', 'codex-card codex-skill-card');
        const head = node('div', 'codex-card-head');
        head.append(node('h3', '', skillName(skill.id)), node('span', 'codex-price', inShopPool ? `${catalogPrice(entry)} 金` : '商店外'));
        card.append(head);
        card.append(node('p', 'tag', `${levelLabel(skill)} · ${bandLabel(skill)} · 冷却 ${skill.cd} · 能耗 ${skill.cost}`));
        card.append(this.skillDescription(skill));
        const foot = node('p', 'codex-foot');
        foot.append(node('span', 'codex-id', inShopPool ? (entry.rarity ? `稀有度 ${entry.rarity}` : '稀有度未定档') : '商店外 · 暂不进商店'));
        if (skill.prerequisite) foot.append(node('span', 'codex-pre', `链内上一级：${skillName(skill.prerequisite)}`));
        card.append(foot);
        return card;
      });
    } else {
      const statuses = STATUS_LIST.filter((status) => matchText([
        statusName(status.id), categoryLabel(status.category), triggerLabel(status.trigger, status.interval),
        categoryHint(status.category), status.id, status.category, status.trigger,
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
    card.title = `${statusName(status.id)} · ${categoryLabel(status.category)}`;
    const head = node('div', 'codex-card-head');
    head.append(node('h3', '', statusName(status.id)), node('span', 'status-category', categoryLabel(status.category)));
    card.append(head);
    card.append(node('p', 'tag', `持续 ${status.duration} 拍 · 上限 ${status.maxStacks} 层 · ${stackPolicyLabel(status.stackPolicy)}`));
    const hasAttackerEffect = status.effects.some((effect) => effect.onAttacker);
    const scopeNote = status.effects.length
      ? (hasAttackerEffect ? '含作用于攻击者的效果' : '作用于状态持有者')
      : '类别载体 · 无数值触发效果';
    card.append(node('p', 'codex-line', `触发：${triggerLabel(status.trigger, status.interval)} · ${scopeNote}`));
    const effectText = status.effects.length
      ? status.effects.map(statusEffectSummary).join('、')
      : categoryHint(status.category);
    card.append(node('p', 'codex-effects', `效果：${effectText}`));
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
    loadoutBox.append(node('h2', '', '终局出战英雄 · 独立天赋与 4 装配槽详情'));
    const loadoutGrid = node('div', 'run-end-loadout-grid');
    for (const heroId of this.run.team) {
      const heroState = this.run.roster[heroId];
      const heroDef = MVP_HEROES[heroId];
      const card = node('article', 'run-end-loadout-card');
      card.append(node('h3', '', `${heroName(heroId)} · (${heroState.col},${heroState.row})`));
      const talentPolicyId = heroState.talentPolicy ?? null;
      const talentPolicyLabel = talentPolicyId ? POLICY_OPTIONS.find((item) => item.id === talentPolicyId)?.label ?? '自定义策略' : '沿用缺省';
      card.append(node('p', 'run-end-slot-line', `天赋（独立槽）：${skillName(heroDef.talent.id)} · 策略：${talentPolicyLabel}`));
      heroState.slots.forEach((skillId, slot) => {
        const policyId = this.run.policies[heroId]?.[slot] ?? null;
        const policyLabel = policyId ? POLICY_OPTIONS.find((item) => item.id === policyId)?.label ?? '自定义策略' : '沿用缺省';
        card.append(node('p', 'run-end-slot-line', `装配槽 ${slot + 1}：${skillName(skillId)} · 策略：${policyLabel}`));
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
      button('使用新种子再来一局', () => this.startNewGame(), false, 'run-end-new-btn'),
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
