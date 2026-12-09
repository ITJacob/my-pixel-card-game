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
export type WhenId = 'always' | 'night_shadow' | 'peril';
export type FxKind = 'slash' | 'bolt' | 'fire_wall' | 'lightning' | 'spikes' | 'guard';

export const INK = 0x2b2b2b;
export const PAPER = 0xf4efe2;
export const FRIEND = 0x3e5c76;
export const FOE = 0xc4553b;
export const MOSS = 0x6b8e5a;
export const GOLD = 0xe3b23c;
export const CHALK = 0xfffaf0;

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
}

export interface Policy {
  id: WhenId;
  band: Band;
  name: string;
  desc: string;
}

export const HEROES: HeroDef[] = [
  {
    id: 'h1', name: '英雄·壹', role: '前卫', range: 112, hp: 150, atk: 13, speed: 9, rate: 16,
    skillName: '横斩', skillDmg: 22, fx: 'slash', cooldown: 5, energyCost: 3,
    blurb: '近战贴身，挥砍动作触发；射程内驻留，不越过前排。',
  },
  {
    id: 'h2', name: '英雄·贰', role: '远击', range: 292, hp: 92, atk: 11, speed: 6, rate: 18,
    skillName: '贯矢', skillDmg: 19, fx: 'bolt', cooldown: 4, energyCost: 3,
    blurb: '射程最长，到射程边界即停，不参与贴身。',
  },
  {
    id: 'h3', name: '英雄·叁', role: '术士', range: 250, hp: 84, atk: 8, speed: 5, rate: 14,
    skillName: '落雷', skillDmg: 30, fx: 'lightning', cooldown: 7, energyCost: 4,
    blurb: '己方落雷 / 敌方火墙，同一蓝本两种表现。',
  },
  {
    id: 'h4', name: '英雄·肆', role: '守护', range: 124, hp: 170, atk: 9, speed: 5, rate: 13,
    skillName: '地刺', skillDmg: 18, fx: 'spikes', cooldown: 6, energyCost: 3,
    blurb: '地刺为范围效果，命中目标及其附近敌人。',
  },
];

export const POLICIES: Policy[] = [
  { id: 'always', band: 1, name: '常击', desc: '条件 恒真 · 档位 生产 · 稳定兑现，不抢插队' },
  { id: 'night_shadow', band: 2, name: '影辉兑现', desc: '条件 夜相位且影辉≥3 · 档位 兑现 · 等窗口' },
  { id: 'peril', band: 0, name: '危急反制', desc: '条件 自身半血或敌方蓄力 · 档位 反制 · 插队' },
];

export const BAND_LABEL: Record<Band, string> = {
  0: '反制', 1: '生产', 2: '兑现', 3: '基础',
};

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
  row: 0 | 1;      // 0 前排 / 1 后排
  policy: WhenId;
}

export const DEFAULT_PICKS: Pick[] = [
  { row: 0, policy: 'always' },
  { row: 1, policy: 'night_shadow' },
  { row: 1, policy: 'peril' },
  { row: 0, policy: 'always' },
];
