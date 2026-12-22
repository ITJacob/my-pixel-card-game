export type Team = 0 | 1;
export type Winner = Team | 2;
export type Line = 0 | 1;
export type Shape = 'single' | 'ring' | 'line';
export type CubeAxis = 'q' | 'r' | 's';
export type TargetSide = 'enemy' | 'ally' | 'self';
export type TargetPick = 'stable' | 'nearest' | 'lowest_hp_percent' | 'highest_hp_percent';
export type StackPolicy = 'refresh' | 'independent';
export type StatusTrigger = 'on_applied' | 'on_opportunity' | 'on_damaged' | 'on_tick' | 'on_expire' | 'on_kill';
export type Rarity = 'T1' | 'T2' | 'T3' | 'T4' | 'T5';

export interface Cell {
  col: number;
  row: number;
}

export interface TargetSpec {
  side: TargetSide;
  area?: { center: 'self' | 'target'; n: number };
  pick?: TargetPick;
  limit: number;
}

export interface BatchSpec {
  target: TargetSpec;
  shape: Shape;
  radius?: number;
  axis?: CubeAxis | null;
  length?: number;
}

export type EffectType = 'damage' | 'displace' | 'hex_zone' | 'mark' | 'mount_status'
  | 'gauge_shift' | 'heal' | 'reflect_dmg' | 'detonate_category';

export interface Effect {
  type: EffectType;
  target?: TargetSpec;
  shape?: Shape;
  dmg?: number;
  aoe?: boolean;
  n?: number;
  dir?: 'push' | 'pull' | 'swap';
  radius?: number;
  ticks?: number;
  category?: string;
  statusId?: string;
  gauge?: number;
  amount?: number;
  baseDmg?: number;
  perStackDmg?: number;
  bonusIfCategory?: string;
  bonusDmg?: number;
  perSelfStack?: { category: string; bonus: number };
  onAttacker?: boolean;
  onLowestAlly?: boolean;
  onSelf?: boolean;
}

export interface Predicate {
  type: string;
  window?: number;
  min?: number;
  max?: number;
  category?: string;
  minStacks?: number;
  maxStacks?: number;
  stacks?: number;
  pct?: number;
  phase?: string;
  value?: string | number;
  conditions?: Predicate[];
  condition?: Predicate;
}

export interface SkillDef {
  id: string;
  displayName?: string;
  name?: string;
  describe?: string;
  dmg?: number;
  cd: number;
  cost: number;
  castTime?: number;
  band?: number;
  defaultPolicy?: string;
  when?: Predicate | string;
  target?: TargetSpec;
  shape?: Shape;
  radius?: number;
  axis?: CubeAxis | null;
  length?: number;
  effects: Effect[];
  prerequisite?: string | null;
  chainLevel?: 'L0' | 'L1' | 'L2' | 'L3' | 'L4';
  fx?: string;
  presentation?: { fx?: string };
}

export interface StatusDef {
  id: string;
  category: string;
  duration: number;
  maxStacks: number;
  stackPolicy: StackPolicy;
  trigger: StatusTrigger;
  interval?: number;
  target?: TargetSpec;
  shape?: Shape;
  effects: Effect[];
}

export interface HeroDef {
  id: string;
  name?: string;
  displayName?: string;
  faction?: string;
  hp: number;
  atk: number;
  rate: number;
  range: number;
  line?: Line;
  talent: SkillDef;
  chain?: SkillDef[];
}

export interface UnitSetup {
  hero: HeroDef;
  col: number;
  row: number;
  line: Line;
  skills?: Array<SkillDef | null>;
  policies?: Array<string | null>;
}

export interface BattleSetup {
  teams: [UnitSetup[], UnitSetup[]];
  flip?: boolean;
  killMode?: 'deferred' | 'immediate';
  immediateEffects?: boolean;
  noCdReset?: boolean;
  enemyWard?: { breachCategory: string } | null;
}

export interface StatusInstance {
  id: string;
  category: string;
  stacks: number;
  remain: number;
  age: number;
  used: boolean;
  mountedTick: number;
}

export interface ZoneInstance {
  cells: Set<number>;
  remain: number;
  team: Team;
  tick: number;
  used: boolean;
}

export interface Intent {
  action: 'basic' | 'skill' | 'wait';
  skillId: string | null;
  band: number;
  reason: string;
  targetId: string | null;
  moveDest: Cell | null;
}

export interface Choice {
  band: number;
  slot: number;
  order: number;
  kind: 'basic' | 'skill';
  skill: SkillDef | null;
  label: string;
  reason: string;
}

export interface Unit {
  id: string;
  team: Team;
  idx: number;
  def: HeroDef;
  col: number;
  row: number;
  line: Line;
  hp: number;
  maxHp: number;
  hpSnapshot: number;
  gauge: number;
  energy: number;
  cd: number[];
  skills: SkillDef[];
  policies: Array<string | null>;
  targetId: string | null;
  alive: boolean;
  lastKillTick: number;
  displacedTick: number;
  statuses: StatusInstance[];
  casting: number;
  intent: Intent;
  moveDest: Cell | null;
}

export interface CastInstance {
  unitId: string;
  choice: Choice;
  targetId: string;
  remain: number;
}

export interface PendingEffect {
  unitId: string;
  targetId: string;
  effect: Effect;
}

export interface PendingTrigger {
  kind: StatusTrigger;
  holderId: string;
  attackerId: string | null;
  statusId: string;
  stacks: number;
}

export interface WardState {
  active: boolean;
  breachCategory: string;
  brokenTick: number | null;
  blockedHits: number;
}

export interface BattleEvent {
  tick: number;
  type: string;
  team?: Team;
  unitId?: string;
  targetId?: string;
  skillId?: string;
  cells?: Cell[];
  from?: Cell;
  to?: Cell;
  value?: number;
  reason?: string;
  data?: Record<string, unknown>;
}

export interface BattleEnded {
  winner: Winner;
  reason: 'clear' | 'timeout';
}

export interface TeamMetrics {
  damage: number;
  healing: number;
  push: number;
  pull: number;
  swap: number;
  expireTrig: number;
  tickTrig: number;
  damagedTrig: number;
  reflectDmg: number;
  detonate: number;
  detonateDmg: number;
  preyBonusHits: number;
  castsBySkill: Record<string, number>;
}

export interface Battle {
  seed: number;
  setup: BattleSetup;
  tick: number;
  jitter: number;
  phase: 'day' | 'night';
  shadow: [number, number];
  units: Unit[];
  occ: Set<number>;
  zones: ZoneInstance[];
  log: BattleEvent[];
  ended: BattleEnded | null;
  flip: boolean;
  killMode: 'deferred' | 'immediate';
  immediateEffects: boolean;
  pendingDeaths: string[];
  pendingEffects: PendingEffect[];
  pendingTriggers: PendingTrigger[];
  casts: CastInstance[];
  ward: WardState | null;
  opps: [number, number];
  wasted: [number, number];
  firstHit: [number | null, number | null];
  pushes: number;
  switches: number;
  slotCasts: [number, number, number, number];
  sameTickReads: number;
  statusTicks: number;
  statusReads: number;
  statusWaste: number;
  castStarted: number;
  castDone: number;
  castVoid: number;
  overrideCount: number;
  maxDistinctCategoriesOnUnit: number;
  coexistTicks: number;
  metrics: [TeamMetrics, TeamMetrics];
}

export interface BattleSummary {
  seed: number;
  winner: Winner;
  reason: string;
  tick: number;
  seconds: number;
  signature: string;
  damage: [number, number];
  opps: [number, number];
  wasted: [number, number];
  firstHit: [number | null, number | null];
  switches: number;
  pushes: number;
  slotCasts: [number, number, number, number];
  sameTickReads: number;
  castStarted: number;
  castDone: number;
  castVoid: number;
  ward: WardState | null;
  maxDistinctCategoriesOnUnit: number;
  coexistTicks: number;
  metrics: [TeamMetrics, TeamMetrics];
}
