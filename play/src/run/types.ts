import type { BattleSetup, BattleSummary, Line, Rarity, SkillDef } from '../sim/types.js';

export type RunMode = 'opening' | 'choose_enemy' | 'battle' | 'settlement' | 'preparation' | 'ended';
export type EnemyFormationKind = 'swarm' | 'elite' | 'mixed' | 'boss';
export type EncounterRisk = 'normal' | 'high' | 'boss';

export interface HeroRunState {
  heroId: string;
  col: number;
  row: number;
  line: Line;
  slots: [string | null, string | null, string | null, string | null];
  talentPolicy?: string | null;
  purchasePrice?: number;
}

export interface CatalogEntry {
  skill: SkillDef;
  chainLevel: 'L1' | 'L2' | 'L3' | 'L4';
  rarity: Rarity | null;
  shopPool?: boolean;
  contentVersion?: string;
  chainRoot?: string | null;
}

export interface SkillShopOffer {
  id: string;
  kind: 'skill';
  heroId: string;
  skillId: string;
  rarity: Rarity | null;
  price: number;
}

export interface HeroShopOffer {
  id: string;
  kind: 'hero';
  heroId: string;
  price: number;
}

export type ShopOffer = SkillShopOffer | HeroShopOffer;

export interface EnemyUnitIntel {
  heroId: string;
  tier?: 'minion' | 'elite' | 'boss';
  col: number;
  row: number;
  line: Line;
  hp?: number;
  atk?: number;
  dmgScalePct?: number;
  skillIds: string[];
  policies?: Array<string | null>;
}

export interface EnemyIntel {
  id: string;
  type: string;
  name: string;
  formation: EnemyFormationKind;
  risk: EncounterRisk;
  boss: boolean;
  bossStage?: 'mid' | 'final';
  bonusGold: number;
  summary: string;
  units: EnemyUnitIntel[];
}

export interface Settlement {
  round: number;
  winner: number;
  reason: string;
  baseGold: number;
  streakGold: number;
  interestGold: number;
  bonusGold: number;
  lifeLost: number;
}

export interface RunStats {
  skillPurchases: number;
  heroPurchases: number;
  refreshes: number;
  pityTriggers: number;
  filledSlotsRound: number | null;
  firstL2Round: number | null;
  firstL4Round: number | null;
  allHeroesRound: number | null;
}

export interface RunHistoryEntry {
  round: number;
  enemyType: string;
  team: string[];
  winner: number;
  tick: number;
  goldAfter: number;
  lifeAfter: number;
  signature: string;
}

export interface RunState {
  runSeed: number;
  mode: RunMode;
  round: number;
  life: number;
  gold: number;
  opening: string[];
  roster: Record<string, HeroRunState>;
  team: string[];
  policies: Record<string, Array<string | null>>;
  heroShop: string[];
  shop: ShopOffer[];
  enemyChoices: EnemyIntel[];
  selectedEnemyId: string | null;
  enemy: EnemyIntel | null;
  quotaUsed: Record<Rarity, number>;
  purchasedHeroes: number;
  shopRefresh: number;
  shopLocked?: boolean;
  shopFocusHeroId?: string | null;
  pityDry: number;
  streakWin: number;
  streakLoss: number;
  history: RunHistoryEntry[];
  lastSettlement: Settlement | null;
  stats: RunStats;
  ended: { outcome: 'victory' | 'defeat'; reason: string } | null;
}

export interface CommandResult {
  ok: boolean;
  state: RunState;
  reason?: string;
}

export interface RoundBattle {
  state: RunState;
  setup: BattleSetup;
  seed: number;
}

export type { BattleSummary };
