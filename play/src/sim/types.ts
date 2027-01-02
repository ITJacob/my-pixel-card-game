import type { FactionResonanceTier } from './resonances.js';

export type Team = 0 | 1;
export type Winner = Team | 2;
export type Line = 0 | 1;
export type Shape = 'single' | 'ring' | 'line' | 'cone' | 'chain';
export type ZoneKind = 'hunt' | 'beacon' | 'hazard' | 'sanctuary' | 'wall' | 'totem';
export type CubeAxis = 'q' | 'r' | 's';
export type TargetSide = 'enemy' | 'ally' | 'self';
export type TargetPick = 'stable' | 'nearest' | 'farthest' | 'lowest_hp_percent' | 'highest_hp_percent' | 'debuffed_first';
export type StackPolicy = 'refresh' | 'independent';
export type StatusTrigger = 'on_applied' | 'on_opportunity' | 'on_damaged' | 'on_tick' | 'on_expire' | 'on_kill' | 'on_death' | 'on_skill_cast' | 'on_ally_attack' | 'on_ally_damaged' | 'on_sustain';
export type PassiveTrigger = 'on_battle_start' | 'on_basic_attack' | 'on_damaged' | 'on_skill_cast' | 'on_kill';

export interface PassiveStats {
  maxHpBonus?: number;
  startShield?: { amount: number; ticks: number };
  startEnergy?: number;
  startGauge?: number;
  rateBonus?: number;
}

export interface PassiveSpec {
  stats?: PassiveStats;
  trigger?: PassiveTrigger;
  when?: Predicate | string;
}
export type Rarity = 'T1' | 'T2' | 'T3' | 'T4' | 'T5';
export type Band = 0 | 1 | 2 | 3 | 4;
export type SinkScope = 'unit' | 'battle';
export type PolicyId = 'always' | 'night_shadow' | 'peril' | 'twin';
export type ThresholdTier = 'common' | 'normal' | 'rare';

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
  | 'gauge_shift' | 'heal' | 'reflect_dmg' | 'detonate_category' | 'shield'
  | 'spread_status' | 'amplify_stacks' | 'self_damage' | 'cadence_shift' | 'leap'
  | 'cleanse' | 'strip' | 'summon' | 'detonate_summon' | 'settle_bank' | 'switch_stance'
  | 'steal_buff' | 'transfer_debuff' | 'steal_gauge' | 'steal_atk' | 'advance_clock';

export interface ShieldOnBreak {
  dmg: number;
  radius?: number;
  limit?: number;
  gauge?: number;
  stunTicks?: number;
}

export type ShapeSpec = Omit<BatchSpec, 'target'>;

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
  energy?: number;
  cd?: number;
  slot?: number;
  amount?: number;
  baseDmg?: number;
  perStackDmg?: number;
  bonusIfCategory?: string;
  bonusDmg?: number;
  perSelfStack?: { category: string; bonus: number };
  onAttacker?: boolean;
  onLowestAlly?: boolean;
  onSelf?: boolean;
  perSelfShieldPct?: number;
  wallSlam?: { dmg: number; stunTicks?: number; markCategory?: string; markTicks?: number };
  categories?: string[];
  limit?: number;
  multiplier?: number;
  onLowestOtherAlly?: boolean;
  onSymmetricEnemy?: boolean;
  perMissingHpPct?: number;
  pierceShield?: boolean;
  bonusIfIsolated?: number;
  perSpentEnergyDmg?: number;
  count?: number;
  healPerCleanse?: number;
  stripShield?: boolean;
  perStripDmg?: number;
  selfShieldPerStrip?: number;
  shieldTicks?: number;
  perHopBonus?: number;
  zoneKind?: ZoneKind;
  placement?: 'ring' | 'behind_target' | 'near_target';
  interval?: number;
  pulseRadius?: number;
  tickDmg?: number;
  tickHeal?: number;
  skipSelfSlot?: boolean;
  summonId?: string;
  maxActive?: number;
  duration?: number;
  onOwnSummons?: boolean;
  perSelfSummonDmg?: number;
  markCategory?: string;
  markTicks?: number;
  onBreak?: ShieldOnBreak;
  bankPct?: number;
  bankMax?: number;
  stance?: 'fury' | 'calm';
  perAllyCategory?: { category: string; bonus: number };
  onlyIfSelfHpBelowPct?: number;
  pct?: number;
  minAmount?: number;
  maxAmount?: number;
  cap?: number;
  fallbackCategory?: string;
  fallbackTicks?: number;
  stealShield?: boolean;
}

export type SubPhase = 'dawn' | 'morning' | 'noon' | 'dusk' | 'evening' | 'midnight';

export type PredicateType =
  | 'always' | 'always_in_range' | 'all_of' | 'any_of' | 'not' | 'night_shadow' | 'peril'
  | 'phase_is' | 'meter_compare' | 'hp_percent' | 'enemy_charging'
  | 'in_range' | 'distance_band' | 'surrounded' | 'enemies_clustered' | 'facing_is' | 'in_zone' | 'not_in_zone' | 'has_zone'
  | 'target_displaced' | 'target_not_displaced' | 'target_selectable'
  | 'on_kill' | 'dead_count' | 'has_status' | 'has_mark' | 'has_category' | 'missing_category'
  | 'category_below' | 'category_eq' | 'self_has_category' | 'self_category_below' | 'self_category_eq'
  | 'self_hp_below' | 'ally_hp_below' | 'has_ally_category' | 'ally_missing_category' | 'enemy_has_category'
  | 'self_has_shield' | 'cadence_at' | 'cadence_below' | 'has_far_enemy'
  | 'self_energy_at' | 'self_energy_below' | 'ally_has_debuff' | 'target_has_buff' | 'adjacent_ally_count'
  | 'self_summon_below' | 'self_summon_at' | 'banked_at' | 'enemy_energy_at' | 'any_death_recent' | 'outnumbered' | 'ally_damaged_recent' | 'ally_category_count'
  | 'target_has_shield' | 'enemy_buff_count' | 'enemy_cast_recent' | 'enemies_in_range' | 'chance';

interface PredicateFields {
  window?: number;
  min?: number;
  max?: number;
  category?: string;
  minStacks?: number;
  maxStacks?: number;
  stacks?: number;
  pct?: number;
  phase?: 'day' | 'night' | string;
  tier?: ThresholdTier;
  value?: string | number;
  conditions?: Predicate[];
  condition?: Predicate;
  zoneKind?: ZoneKind | ZoneKind[];
  zoneSide?: 'ally' | 'enemy' | 'any';
  nearTarget?: boolean;
}

export type Predicate = { [K in PredicateType]: { type: K } & PredicateFields }[PredicateType];

export interface PolicyBranch {
  id: string;
  when: Predicate | string;
  band: Band;
  sink: string | null;
  sinkScope: SinkScope;
  order: number;
  label?: string;
  target?: TargetSpec;
  shape?: Shape;
  radius?: number;
  length?: number;
  effects?: Effect[];
  resetCadence?: boolean;
}

export interface Policy {
  branches: PolicyBranch[];
  fallback?: 'basic' | 'wait';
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
  band?: Band;
  defaultPolicy?: string;
  branches?: PolicyBranch[];
  sink?: string | null;
  sinkScope?: SinkScope;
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
  resetCadence?: boolean;
  onKillReset?: { resetCd?: boolean; refundEnergy?: number; refundGauge?: number; setCadence?: number };
  ignoreRange?: boolean;
  clearSelfCategory?: string;
  spendAllEnergy?: boolean;
  faction?: string;
  passive?: PassiveSpec;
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
  radius?: number;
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
  talent?: SkillDef;
  talentPolicy?: string | null;
  skills?: Array<SkillDef | null>;
  policies?: Array<string | null>;
}

export type TeamSetup = UnitSetup[];

export interface BattleSetup {
  teams: [TeamSetup, TeamSetup];
  flip?: boolean;
  killMode?: 'deferred' | 'immediate';
  immediateEffects?: boolean;
  noCdReset?: boolean;
  enemyWard?: { breachCategory: string } | null;
  resonances?: boolean;
}

export interface StatusInstance {
  id: string;
  category: string;
  stacks: number;
  remain: number;
  age: number;
  used: boolean;
  mountedTick: number;
  sourceId?: string;
  bankedDmg?: number;
  bankPct?: number;
  bankMax?: number;
}

export interface ZoneInstance {
  cells: Set<number>;
  remain: number;
  team: Team;
  kind: ZoneKind;
  tick: number;
  used: boolean;
  sourceId?: string;
  age?: number;
  interval?: number;
  pulseRadius?: number;
  tickDmg?: number;
  tickHeal?: number;
}

export interface Intent {
  action: 'basic' | 'skill' | 'wait';
  skillId: string | null;
  band: Band;
  reason: string;
  targetId: string | null;
  moveDest: Cell | null;
  slot?: number;
  castTime?: number;
}

export interface Choice {
  band: Band;
  slot: number;
  slotOrder?: number;
  order: number;
  kind: 'basic' | 'skill';
  skill: SkillDef | null;
  label: string;
  reason: string;
  policyId?: string | null;
  branchId?: string;
  sink?: string | null;
  sinkScope?: SinkScope;
  statusRefs?: StatusInstance[];
  zoneRefs?: ZoneInstance[];
}

export interface SummonDef {
  id: string;
  name: string;
  line: Line;
  hp: number;
  atk: number;
  rate: number;
  range: number;
  duration: number;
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
  shieldSnapshot: number;
  energySnapshot: number;
  resCastCount: number;
  resActionCount: number;
  gauge: number;
  energy: number;
  cadence: number;
  talent: SkillDef;
  talentCd: number;
  talentPolicy: string | null;
  cd: number[];
  skills: Array<SkillDef | null>;
  policies: Array<string | null>;
  targetId: string | null;
  alive: boolean;
  lastKillTick: number;
  displacedTick: number;
  lastDirectDmgTick: number;
  lastSkillCastTick: number;
  statuses: StatusInstance[];
  shields: Array<{ amount: number; remain: number; onBreak?: ShieldOnBreak }>;
  atkMods: Array<{ amount: number; remain: number }>;
  casting: number;
  intent: Intent;
  moveDest: Cell | null;
  isSummon?: boolean;
  summonerId?: string;
  summonRemain?: number;
}

export interface CastInstance {
  unitId: string;
  choice: Choice;
  targetId: string;
  remain: number;
  startedTick: number;
  spentEnergy?: number;
}

export interface PendingEffect {
  unitId: string;
  targetId: string;
  effect: Effect;
  actionEvent?: BattleEvent;
  batchMaxHits?: number;
  sourceSlot?: number;
}

export interface PendingTrigger {
  kind: StatusTrigger;
  holderId: string;
  attackerId: string | null;
  statusId: string;
  stacks: number;
}

export interface PendingKillReset {
  unitId: string;
  skillId: string;
  slot: number;
  reset: NonNullable<SkillDef['onKillReset']>;
}

export interface PendingClearStatus {
  unitId: string;
  category: string;
}

export interface PendingStripShield {
  unitId: string;
  amount: number;
  ticks: number;
}

export interface PendingConduit {
  attackerId: string;
  pivotId: string;
}

export interface PendingShieldBreak {
  holderId: string;
  attackerId: string;
  onBreak: ShieldOnBreak;
}

export interface PendingBankPayout {
  targetId: string;
  sourceId: string;
  amount: number;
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
  clockBonus: number;
  jitter: number;
  phase: 'day' | 'night';
  subPhase: SubPhase;
  hell: boolean;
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
  pendingKillResets: PendingKillReset[];
  pendingClearStatuses: PendingClearStatus[];
  pendingStripShields: PendingStripShield[];
  pendingConduits: PendingConduit[];
  pendingShieldBreaks: PendingShieldBreak[];
  pendingBankPayouts: PendingBankPayout[];
  conduitFiredThisTick: Set<string>;
  wokenThisTick: Set<string>;
  assistFiredThisTick: Set<string>;
  counterFiredThisTick: Set<string>;
  sealFiredThisTick: Set<string>;
  resReflectFiredThisTick: Set<string>;
  activeResonances: [Record<string, FactionResonanceTier>, Record<string, FactionResonanceTier>];
  casts: CastInstance[];
  consumedSinks: Set<string>;
  deathAttackers: Map<string, string>;
  lastDeathTick: number;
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
