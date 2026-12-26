import { DISPLACE_WINDOW, HP_TIERS, METER_TIERS, SURROUND_MIN } from './constants.js';
import { maxHits, narrowBatch, resolveBatch } from './targeting.js';
import type { Band, Effect, PolicyBranch, Predicate, SkillDef, TargetSpec } from './types.js';

export const BAND_NAMES = ['反制', '布设', '生产', '兑现', '基础'] as const;

export const POLICY_NAMES: Record<string, string> = {
  always: '常击',
  night_shadow: '影辉兑现',
  peril: '危急反制',
  twin: '双相裁决',
};

const CATEGORY_NAMES: Record<string, string> = {
  mark: '标记', zone: '格域', prey: '猎物', dawn: '预服', root: '根须', sewage: '污水',
  affliction: '苦难', breach: '破壁', ledger: '挂账', vigil: '值守', quarry: '围猎',
  lease: '借约', debt: '债约', ban: '禁令', hack: '扭曲', appraise: '估价', oath: '誓约',
  shepherd: '追偿', appetite: '欲望', exposed: '破绽', parts: '零件', waybill: '面单',
  snare: '围困',
};

const STATUS_NAMES: Record<string, string> = {
  st_prey: '猎物标记', st_dawn: '预服增益', st_root: '根须再生', st_sewage: '污水层积',
  st_affliction: '苦难反照', st_breach: '破壁标记',
};

const STRING_TEXT: Record<string, string> = {
  always: '恒真',
  always_in_range: '射程内有目标',
  night_shadow: '夜晚且影辉 ≥ 3',
  peril: '自身生命低于 50% 或敌方正在蓄力',
  on_kill: '近 3 拍内完成击杀',
  dead_count: '己方存在阵亡单位',
  distance_band: '目标格距处于 2–4 档',
  surrounded: `目标邻域己方不少于 ${SURROUND_MIN} 名`,
  target_displaced: '目标近期被位移',
  facing_is: '与目标共线',
  meter_compare: `目标量表 ≥ ${METER_TIERS.normal}`,
  enemy_charging: '敌方正在蓄力',
  has_status: '目标带有存活状态',
  has_mark: '目标带有标记',
  has_category: '目标带有状态类别',
  hp_percent: `目标生命比例低于 ${HP_TIERS.normal}%`,
  phase_is: '当前为白昼相位',
  in_zone: '目标处于生效格域内',
  not_in_zone: '目标不在生效格域内',
};

export function policyBandValue(policy?: string | null): Band {
  return policy === 'peril' ? 0 : policy === 'always' ? 2 : 3;
}

export function assertBand(value: number): Band {
  if (!Number.isInteger(value) || value < 0 || value > 4) throw new Error(`档位必须是 0 至 4 的整数：${value}`);
  return value as Band;
}

const catName = (category?: string): string => {
  if (!category) return '标记';
  return CATEGORY_NAMES[category] ?? category;
};

function tierValue(when: Predicate | undefined, table: Record<'common' | 'normal' | 'rare', number>): number {
  const tier = when?.tier ?? (typeof when?.value === 'string' && when.value in table ? when.value as 'common' | 'normal' | 'rare' : undefined);
  if (tier && tier in table) return table[tier];
  if (typeof when?.value === 'number') return when.value;
  return table.normal;
}

export function predicateText(when: Predicate | string | undefined): string {
  if (!when) return '恒真';
  if (typeof when === 'string') return STRING_TEXT[when] ?? '满足条件';
  const cat = catName(when.category);
  switch (when.type) {
    case 'all_of': return (when.conditions ?? []).map(predicateText).join(' 且 ') || '恒真';
    case 'any_of': return (when.conditions ?? []).map(predicateText).join(' 或 ') || '恒假';
    case 'not': return `非（${predicateText(when.condition ?? { type: 'always' })}）`;
    case 'phase_is': {
      const phase = when.phase ?? (when.value === 'night' ? 'night' : when.value === 'day' ? 'day' : 'day');
      return phase === 'night' ? '当前为夜晚相位' : '当前为白昼相位';
    }
    case 'meter_compare': return `目标量表 ≥ ${tierValue(when, METER_TIERS)}`;
    case 'shadow_compare': return `影辉 ≥ ${when.min ?? (typeof when.value === 'number' ? when.value : 3)}`;
    case 'hp_percent': return `目标生命比例低于 ${when.pct ?? tierValue(when, HP_TIERS)}%`;
    case 'self_hp_below': return `自身生命比例低于 ${when.pct ?? 50}%`;
    case 'ally_hp_below': return `有友方生命比例低于 ${when.pct ?? 50}%`;
    case 'distance_band': return `与目标格距 ${when.min ?? 2}–${when.max ?? 4}`;
    case 'in_range': return '目标在攻击距离内';
    case 'target_displaced': return `目标近 ${when.window ?? DISPLACE_WINDOW} 拍内被位移`;
    case 'target_not_displaced': return `目标近 ${when.window ?? DISPLACE_WINDOW} 拍内未被位移`;
    case 'target_selectable': return '目标可被选取';
    case 'has_category': return (when.minStacks ?? 1) > 1 ? `目标带至少 ${when.minStacks} 层${cat}标记` : `目标带${cat}标记`;
    case 'missing_category': return `目标缺少${cat}标记`;
    case 'category_below': return `目标${cat}层数少于 ${when.maxStacks ?? 1}`;
    case 'category_eq': return `目标${cat}层数等于 ${when.stacks ?? 0}`;
    case 'self_has_category': return `自身带至少 ${when.minStacks ?? 1} 层${cat}标记`;
    case 'self_category_below': return `自身${cat}层数少于 ${when.maxStacks ?? 1}`;
    case 'self_category_eq': return `自身${cat}层数等于 ${when.stacks ?? 0}`;
    case 'has_ally_category': return `有友方带${cat}标记`;
    case 'ally_missing_category': return `有友方缺少${cat}标记`;
    case 'chance': return '概率条件恒不触发';
    default: return STRING_TEXT[when.type] ?? '满足封闭条件';
  }
}

const sideName = (side?: string): string => side === 'ally' ? '友方' : side === 'self' ? '自身' : '敌方';

function scopeText(target?: TargetSpec, shape?: string, limitFallback = 1): string {
  if (!target && !shape) return '';
  if (target?.side === 'self') return '自身';
  const limit = Math.max(1, target?.limit ?? limitFallback);
  const pick = target?.pick === 'nearest' ? '最近的' : target?.pick === 'lowest_hp_percent' ? '生命比例最低的' : target?.pick === 'highest_hp_percent' ? '生命比例最高的' : '';
  const area = target?.area && target.area.n > 0 && target.area.n < 99
    ? `${target.area.center === 'self' ? '自身' : '目标'}周围 ${target.area.n} 格内` : '';
  const shapeText = shape === 'ring' ? '环形范围内' : shape === 'line' ? '直线方向上' : '';
  return `${area}${shapeText}${pick}${sideName(target?.side)}至多 ${limit} 名`;
}

export function effectNumberText(effect: Effect, skill: SkillDef, batch = resolveBatch(skill)): string {
  const narrowed = narrowBatch(batch, effect);
  const narrowedScope = scopeText(narrowed.target, narrowed.shape, narrowed.target.limit);
  const prefix = effect.onSelf ? '作用于自身，' : effect.onAttacker ? '作用于攻击者，'
    : effect.onLowestAlly ? '作用于生命最低的友方，'
      : `对${effect.target || effect.shape ? narrowedScope : scopeText(batch.target, batch.shape, batch.target.limit)}`;
  const join = (text: string) => `${prefix}${text}`;
  switch (effect.type) {
    case 'damage': {
      const raw = effect.dmg ?? skill.dmg ?? 0;
      const per = raw <= 0 ? 0 : Math.max(1, Math.round(raw / maxHits(batch)));
      const extras = [
        effect.bonusIfCategory ? `目标带${catName(effect.bonusIfCategory)}标记再 +${effect.bonusDmg ?? 0}` : '',
        effect.perSelfStack ? `自身每层${catName(effect.perSelfStack.category)}标记 +${effect.perSelfStack.bonus}` : '',
      ].filter(Boolean);
      return join(`造成 ${per} 点伤害${extras.length ? `（${extras.join('，')}）` : ''}`);
    }
    case 'displace': {
      if (effect.dir === 'swap') return join('交换位置');
      return join(`${effect.dir === 'pull' ? '拉拽' : '击退'} ${effect.n ?? 1} 格`);
    }
    case 'mount_status': return join(`附加「${STATUS_NAMES[effect.statusId ?? ''] ?? catName(effect.category)}状态」`);
    case 'mark': return join(`施加${catName(effect.category)}标记 ${effect.ticks ?? 1} 拍`);
    case 'hex_zone': return join(`写入持续 ${effect.ticks ?? 1} 拍的格域`);
    case 'gauge_shift': {
      const parts = [`量表 ${(effect.gauge ?? 0) >= 0 ? '+' : ''}${effect.gauge ?? 0}`];
      if (effect.energy) parts.push(`能量 ${effect.energy > 0 ? '+' : ''}${effect.energy}`);
      if (effect.cd) parts.push(`冷却 ${effect.cd > 0 ? '+' : ''}${effect.cd}`);
      return join(parts.join('，'));
    }
    case 'heal': return join(`回复生命 ${effect.amount ?? 0}`);
    case 'reflect_dmg': return join(`反震 ${effect.amount ?? effect.dmg ?? 0} 点伤害`);
    case 'detonate_category': return join(`引爆${catName(effect.category)}标记（基础 ${effect.baseDmg ?? 0} + 每层 ${effect.perStackDmg ?? 0} 点伤害）`);
    default: return join('结算效果');
  }
}

export function describeBranch(branch: Pick<PolicyBranch, 'when' | 'band'>, skill: SkillDef): string {
  const batch = resolveBatch(skill);
  const effects = skill.effects.map((effect) => effectNumberText(effect, skill, batch)).join('；') || '不写入效果';
  const cast = (skill.castTime ?? 0) > 0 ? `，吟唱 ${skill.castTime} 拍` : '';
  const head = `${BAND_NAMES[assertBand(branch.band)]}档（${predicateText(branch.when)}${cast}）`;
  return `${head}：${effects}；耗能量 ${skill.cost}、冷却 ${skill.cd}。`;
}

export function describeSkill(skill: SkillDef): string {
  if (skill.branches?.length) return skill.branches.map((branch) => describeBranch(branch, skill)).join(' / ');
  const band = skill.band !== undefined
    ? assertBand(skill.band)
    : policyBandValue(skill.defaultPolicy);
  return describeBranch({ when: skill.when ?? skill.defaultPolicy ?? 'always', band }, skill);
}
