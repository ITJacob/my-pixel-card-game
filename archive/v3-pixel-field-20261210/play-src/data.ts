// 第一版垂直切片：类型、常量与定义态。
// 纪律：逻辑层只用整数；所有 Setup 期抽样在此登记，战斗内零随机。

export const TICK_MS = 120;
export const MAX_TICKS = 300;
export const GAUGE_THRESHOLD = 75;

// [PLACEHOLDER] 敌方让手档，整数百分比。20 组种子实测：默认编队下敌方总伤约为己方 1.64 倍，
// 胜率 2:18。取 70 让首版可玩；验证路径 = 30 组种子胜率落回 40%-60%，并定位根因后撤销本锚点。
// 这不是平衡结论，是显式登记的临时 tuning lever。
export const ENEMY_DAMAGE_BPS = 70;
export const VIEW_W = 960;
export const VIEW_H = 540;
export const WORLD_W = 1280;
export const WORLD_H = 640;

export type Team = 0 | 1;
export type Band = 0 | 1 | 2 | 3;
export type FxKind = 'slash' | 'bolt' | 'fire_wall' | 'lightning' | 'spikes' | 'guard';

export const INK = 0x2b2b2b;
export const PAPER = 0xf4efe2;
export const FRIEND = 0x3e5c76;
export const FOE = 0xc4553b;
export const MOSS = 0x6b8e5a;
export const GOLD = 0xe3b23c;
export const CHALK = 0xfffaf0;

export const BAND_LABEL: Record<Band, string> = {
  0: '反制', 1: '生产', 2: '兑现', 3: '基础',
};

// ── 封闭谓词域（定义态）──
// 每个谓词是一条带参数的规格；求值器在 sim.ts 注册，定义态不 import 运行时。
// 新增谓词 = 在这里加一个判别成员 + 在 sim.ts 注册求值，不写自由表达式。
export type Predicate =
  | { id: 'always' }
  | { id: 'phase_is'; phase: 'day' | 'night' }
  | { id: 'meter_compare'; meter: 'shadow'; cmp: '>=' | '<' | '>' | '<='; value: number }
  | { id: 'hp_percent'; cmp: '<' | '>='; value: number }
  | { id: 'enemy_charging' }
  | { id: 'in_range' }
  | { id: 'target_alive' }
  | { id: 'target_locked' }
  | { id: 'target_selectable' }
  | { id: 'distance_band'; band: 'near' | 'mid' | 'far' }
  | { id: 'surrounded'; count: number }
  | { id: 'facing_is'; dir: 1 | -1 }
  | { id: 'has_status'; status: string }
  | { id: 'has_category'; category: string }
  | { id: 'on_kill'; within: number }
  | { id: 'dead_count'; side: 'ally' | 'enemy'; cmp: '>=' | '<'; value: number }
  | { id: 'chance'; p: number };

export type PredicateId = Predicate['id'];

// 条件树：原子谓词 + 三个组合子。组合子本身不抽样、不写回。
export type Cond =
  | { kind: 'true' }
  | { kind: 'pred'; pred: Predicate }
  | { kind: 'all_of' | 'any_of'; items: Cond[] }
  | { kind: 'not'; item: Cond };

export const pred = (p: Predicate): Cond => ({ kind: 'pred', pred: p });
export const allOf = (...items: Cond[]): Cond => ({ kind: 'all_of', items });
export const anyOf = (...items: Cond[]): Cond => ({ kind: 'any_of', items });
export const TRUE: Cond = { kind: 'true' };

// ── 出手策略：技能自带的分支声明 ──
// sink 是「选择权」的占用标识：同 sink 的分支互斥，一次机会只结算一条。
// sinkScope=unit 只在单位内互斥；battle 则在同 tick 内跨单位竞争。
export interface Branch {
  id: string;
  verb: string;              // 动作词，行为名 = Def.skillName + '·' + verb
  when: Cond;
  band: Band;
  sink: string;
  sinkScope: 'unit' | 'battle';
  describe: string;          // 出手条件 + 职能；效果数值由 Def 派生
}

export type PolicyId = 'always' | 'night_shadow' | 'peril' | 'twin';

export interface Policy {
  id: PolicyId;
  name: string;
  branches: Branch[];
  fallback: 'basic' | 'idle';
  desc: string;
}

const NIGHT = pred({ id: 'phase_is', phase: 'night' });
const SHADOW_3 = pred({ id: 'meter_compare', meter: 'shadow', cmp: '>=', value: 3 });
const SHADOW_5 = pred({ id: 'meter_compare', meter: 'shadow', cmp: '>=', value: 5 });

export const POLICIES: Policy[] = [
  {
    id: 'always', name: '常击', fallback: 'basic', desc: '恒真生产档，稳定兑现，不抢插队',
    branches: [{
      id: 'strike', verb: '', when: TRUE, band: 1, sink: 'skill', sinkScope: 'unit',
      describe: '条件 恒真 · 稳定兑现，不抢插队',
    }],
  },
  {
    id: 'night_shadow', name: '影辉兑现', fallback: 'basic', desc: '等到夜相位且影辉达阈才出手',
    branches: [{
      id: 'cash', verb: '', when: allOf(NIGHT, SHADOW_3), band: 2, sink: 'skill', sinkScope: 'unit',
      describe: '条件 夜相位且影辉≥3 · 等窗口',
    }],
  },
  {
    id: 'peril', name: '危急反制', fallback: 'basic', desc: '自身半血或敌方蓄力时插队',
    branches: [{
      id: 'counter', verb: '',
      when: anyOf(pred({ id: 'hp_percent', cmp: '<', value: 50 }), pred({ id: 'enemy_charging' })),
      band: 0, sink: 'skill', sinkScope: 'unit',
      describe: '条件 自身半血或敌方蓄力 · 插队',
    }],
  },
  {
    // 互斥分支验证策略：两条分支共用 sink='shadow'，影辉≥5 时同时命中，
    // 只结算排序靠前的一条；两条都装在不同单位时还会跨单位争用同 tick 的 sink。
    id: 'twin', name: '双相裁决', fallback: 'basic',
    desc: '两条互斥分支争用同一影辉 sink：同时命中只结算排序靠前的一条',
    branches: [
      {
        id: 'seal', verb: '封招', when: allOf(NIGHT, SHADOW_3), band: 2,
        sink: 'shadow', sinkScope: 'battle', describe: '条件 夜相位且影辉≥3 · 先手封招',
      },
      {
        id: 'settle', verb: '清算', when: allOf(NIGHT, SHADOW_5), band: 2,
        sink: 'shadow', sinkScope: 'battle', describe: '条件 夜相位且影辉≥5 · 后手清算',
      },
    ],
  },
];

// 敌方 Setup 期抽样池不含 twin：让手档 ENEMY_DAMAGE_BPS 未撤销前，基线不许被新策略污染。
// 根因定位并撤档后再放开，届时重新量 30 组种子分布。
export const ENEMY_POLICY_POOL: PolicyId[] = ['always', 'night_shadow', 'peril'];

export interface HeroDef {
  id: string;
  name: string;
  role: string;
  range: number;
  hp: number;
  atk: number;
  speed: number;
  rate: number;
  skillName: string;
  skillDmg: number;
  fx: FxKind;
  cooldown: number;
  energyCost: number;
  blurb: string;
  defaultPolicy: PolicyId;   // Def 自带缺省策略：技能「获得时能用」
}

export const HEROES: HeroDef[] = [
  {
    id: 'h1', name: '英雄·壹', role: '前卫', range: 112, hp: 150, atk: 13, speed: 9, rate: 16,
    skillName: '横斩', skillDmg: 22, fx: 'slash', cooldown: 5, energyCost: 3,
    blurb: '近战贴身，挥砍动作触发；射程内驻留，不越过前排。', defaultPolicy: 'always',
  },
  {
    id: 'h2', name: '英雄·贰', role: '远击', range: 292, hp: 92, atk: 11, speed: 6, rate: 18,
    skillName: '贯矢', skillDmg: 19, fx: 'bolt', cooldown: 4, energyCost: 3,
    blurb: '射程最长，到射程边界即停，不参与贴身。', defaultPolicy: 'night_shadow',
  },
  {
    id: 'h3', name: '英雄·叁', role: '术士', range: 250, hp: 84, atk: 8, speed: 5, rate: 14,
    skillName: '落雷', skillDmg: 30, fx: 'lightning', cooldown: 7, energyCost: 4,
    blurb: '己方落雷 / 敌方火墙，同一蓝本两种表现。', defaultPolicy: 'peril',
  },
  {
    id: 'h4', name: '英雄·肆', role: '守护', range: 124, hp: 170, atk: 9, speed: 5, rate: 13,
    skillName: '地刺', skillDmg: 18, fx: 'spikes', cooldown: 6, energyCost: 3,
    blurb: '地刺为范围效果，命中目标及其附近敌人。', defaultPolicy: 'always',
  },
];

// Def 缺省 → 装配态实例覆盖；null 表示沿用缺省。两者一起进 Setup 冻结。
export function resolvePolicy(def: HeroDef, pick: Pick): Policy {
  const id = pick.policy ?? def.defaultPolicy;
  return POLICIES.find((p) => p.id === id) ?? POLICIES[0];
}

// describe 三要素：出手条件 + 档位 + 效果数值。数值来自 Def，不写死在策略上。
export function describeBranch(b: Branch, def: HeroDef): string {
  return `${b.describe} · 档位 ${BAND_LABEL[b.band]} · 伤害 ${def.skillDmg} · CD ${def.cooldown} · 能量 ${def.energyCost}`;
}

export function branchAction(b: Branch, def: HeroDef): string {
  return b.verb ? `${def.skillName}·${b.verb}` : def.skillName;
}

// 8 向定点角度槽：扇面铺开的离散落点，避免连续物理与浮点。
export const DIRS: ReadonlyArray<readonly [number, number]> = [
  [64, 0], [45, 45], [0, 64], [-45, 45],
  [-64, 0], [-45, -45], [0, -64], [45, -45],
];
// 己方从左进攻 → 落在目标左半扇；敌方从右进攻 → 落在目标右半扇。
// 方向必须朝进攻方，否则单位会越过目标而不是在射程边界呈扇面驻留。
export const SLOT_TEAM0 = [6, 5, 4, 3] as const;
export const SLOT_TEAM1 = [2, 7, 0, 1] as const;

export interface Pick {
  row: 0 | 1;                  // 0 前排 / 1 后排
  policy: PolicyId | null;     // 装配态实例值；null = 沿用 Def 缺省
}

export const DEFAULT_PICKS: Pick[] = [
  { row: 0, policy: 'always' },
  { row: 1, policy: 'night_shadow' },
  { row: 1, policy: 'peril' },
  { row: 0, policy: null },    // 走 Def 缺省，验证「获得时能用」链路
];
