import { DISPLACE_WINDOW, HP_TIERS, METER_TIERS, SURROUND_MIN } from './constants.js';
import { effectiveSkillForBranch, maxHits, narrowBatch, resolveBatch } from './targeting.js';
import { LEGACY_SKILLS, LEGACY_STATUSES } from './content/legacy.js';
import { MVP_HERO_DATA, MVP_STATUS_DATA } from './content/mvp.js';
import type { Band, Effect, PolicyBranch, Predicate, SkillDef, StatusDef, TargetSpec } from './types.js';

export const BAND_NAMES = ['反制', '布设', '生产', '兑现', '基础'] as const;

export const POLICY_NAMES: Record<string, string> = {
  always: '常击',
  night_shadow: '深夜兑现',
  peril: '危急反制',
  twin: '双相裁决',
};

export const CATEGORY_NAMES: Record<string, string> = {
  mark: '标记', zone: '格域', prey: '猎物', dawn: '预服药', root: '根须', sewage: '污水',
  affliction: '苦难', breach: '破壁', ledger: '挂账', vigil: '值守', quarry: '围猎',
  lease: '借约', debt: '债约', ban: '禁令', hack: '扭曲', appraise: '估价', oath: '誓约',
  shepherd: '追偿', appetite: '欲望仓位', exposed: '破绽', parts: '零件', waybill: '空间锚',
  snare: '围困', vulnerable: '易伤', weaken: '虚弱', stun: '眩晕', taunt: '嘲讽', charm: '魅惑', exile: '放逐', wound: '重伤',
  cover: '援护', undying: '锁血不死', silence: '沉默', untargetable: '潜行', disarm: '缴械', slow: '迟缓', conduit: '导雷',
  immune: '免控护膜', empower: '强击', freeze_gauge: '凝滞', morph: '巨兽变身', morph_rest: '归契', haste: '迅捷', brittle: '碎甲', guard: '坚壁', sleep: '沉睡', debt_bank: '期票记账', fatal_link: '连坐', stance_fury: '狂怒姿态', stance_calm: '静谧姿态', will_pact: '遗嘱契约', cast_tax: '违约罚单', seal_order: '查封令', death_bill: '催命账单', soul_link: '涓流连线', assist_oath: '圣歌协战', guard_counter: '牧羊反击',
};

export const ZONE_KIND_NAMES: Record<string, string> = {
  hunt: '猎场格域',
  beacon: '日耀格域',
  hazard: '灼蚀格域',
  sanctuary: '庇护格域',
  wall: '阻挡地形',
  totem: '磁塔图腾',
};

const STATUS_NAMES: Record<string, string> = {
  st_dawn: '预服药', st_root: '根须', st_sewage: '污水',
  st_affliction: '苦难反照', st_breach: '破壁', st_morph: '巨兽变身',
  st_will_pact: '遗嘱契约', st_cast_tax: '违约罚单', st_seal_order: '查封令', st_death_bill: '催命账单',
  st_assist_oath: '圣歌协战', st_guard_counter: '牧羊反击',
};

const STRING_TEXT: Record<string, string> = {
  always: '随时可放',
  always_in_range: '敌人在射程内',
  night_shadow: '夜晚或深夜',
  peril: '自身危急或敌方正在蓄力',
  on_kill: '近 3 拍内击杀过敌人',
  dead_count: '己方有队友阵亡',
  distance_band: '与目标格距在 2–4 格',
  surrounded: `目标周围己方不少于 ${SURROUND_MIN} 名`,
  enemies_clustered: '目标周围 1 格内至少有 2 名敌人',
  target_displaced: '目标刚被位移过',
  facing_is: '与目标共线',
  meter_compare: `目标量表 ≥ ${METER_TIERS.normal}`,
  enemy_charging: '敌方正在蓄力',
  has_status: '目标带有存活状态',
  has_mark: '目标带有标记',
  has_category: '目标带有标记',
  hp_percent: `目标血量低于 ${HP_TIERS.normal}%`,
  phase_is: '当前是白昼',
  in_zone: '目标在己方格域内',
  not_in_zone: '目标不在己方格域内',
  has_zone: '场上存在格域',
  enemy_has_category: '敌方场上有单位带标记',
  cadence_at: '自身节拍达到阈值',
  cadence_below: '自身节拍低于阈值',
  has_far_enemy: '存在远处敌人',
  self_energy_at: '自身能量达到阈值',
  self_energy_below: '自身能量低于阈值',
  ally_has_debuff: '有队友带负面状态',
  target_has_buff: '目标带护盾或正面增益',
  adjacent_ally_count: '自身周围 1 格内有队友',
  self_summon_below: '自身存活召唤物不足上限',
  self_summon_at: '自身存活召唤物达标',
  banked_at: '目标期票已蓄伤达标',
};

const ALL_STATUS_DEFS: StatusDef[] = [
  ...LEGACY_STATUSES,
  ...Object.values(MVP_STATUS_DATA),
] as unknown as StatusDef[];

const ALL_POOL_SKILLS = [
  ...LEGACY_SKILLS,
  ...Object.values(MVP_HERO_DATA).flatMap((hero) => [hero.talent, ...(hero.chain ?? [])]),
] as unknown as SkillDef[];

const RAW_STATUS_BY_ID = new Map(ALL_STATUS_DEFS.map((def) => [def.id, def]));

function templateForMarkCategory(category: string): StatusDef | undefined {
  const categoryMatch = category !== 'mark' && category !== 'zone'
    ? ALL_STATUS_DEFS.find((status) => status.category === category)
    : undefined;
  const idMatch = ALL_STATUS_DEFS.find((status) => status.id === `st_${category}_mark`)
    ?? ALL_STATUS_DEFS.find((status) => status.id === `st_${category}_zone`);
  return categoryMatch ?? idMatch;
}

interface CategoryUsage {
  conditionReaders: number;
  detonators: string[];
  bonusReaders: string[];
  stackReaders: string[];
}

let usageCache: Map<string, CategoryUsage> | null = null;

function categoryUsage(category: string): CategoryUsage {
  if (!usageCache) {
    usageCache = new Map();
    const ensure = (cat: string): CategoryUsage => {
      let entry = usageCache!.get(cat);
      if (!entry) {
        entry = { conditionReaders: 0, detonators: [], bonusReaders: [], stackReaders: [] };
        usageCache!.set(cat, entry);
      }
      return entry;
    };
    const scanWhen = (when: Predicate | string | undefined, readCats: Set<string>): void => {
      if (!when || typeof when === 'string') return;
      if (when.category && ['has_category', 'missing_category', 'category_below', 'category_eq', 'self_has_category', 'self_category_below', 'self_category_eq', 'has_ally_category', 'ally_missing_category', 'enemy_has_category'].includes(when.type)) {
        readCats.add(when.category);
      }
      for (const sub of when.conditions ?? []) scanWhen(sub, readCats);
      if (when.condition) scanWhen(when.condition, readCats);
    };
    for (const skill of ALL_POOL_SKILLS) {
      const name = skill.name ?? skill.displayName ?? skill.id;
      const readCats = new Set<string>();
      scanWhen(skill.when, readCats);
      for (const branch of skill.branches ?? []) scanWhen(branch.when, readCats);
      for (const cat of readCats) ensure(cat).conditionReaders += 1;
      for (const effect of skill.effects ?? []) {
        if (effect.type === 'detonate_category' && effect.category) ensure(effect.category).detonators.push(name);
        if (effect.bonusIfCategory) ensure(effect.bonusIfCategory).bonusReaders.push(name);
        if (effect.perSelfStack?.category) ensure(effect.perSelfStack.category).stackReaders.push(name);
      }
    }
  }
  return usageCache.get(category) ?? { conditionReaders: 0, detonators: [], bonusReaders: [], stackReaders: [] };
}

export function policyBandValue(policy?: string | null): Band {
  return policy === 'peril' ? 0 : policy === 'always' ? 2 : 3;
}

export function assertBand(value: number): Band {
  if (!Number.isInteger(value) || value < 0 || value > 4) throw new Error(`档位必须是 0 至 4 的整数：${value}`);
  return value as Band;
}

export const catName = (category?: string): string => {
  if (!category) return '标记';
  return CATEGORY_NAMES[category] ?? category;
};

const statusShortName = (def: StatusDef): string => {
  if (STATUS_NAMES[def.id]) return STATUS_NAMES[def.id];
  if (def.category && def.category !== 'mark' && def.category !== 'zone') return catName(def.category);
  return `${catName(def.category)}状态`;
};

function tierValue(when: Predicate | undefined, table: Record<'common' | 'normal' | 'rare', number>): number {
  const tier = when?.tier ?? (typeof when?.value === 'string' && when.value in table ? when.value as 'common' | 'normal' | 'rare' : undefined);
  if (tier && tier in table) return table[tier];
  if (typeof when?.value === 'number') return when.value;
  return table.normal;
}

export function predicateText(when: Predicate | string | undefined): string {
  if (!when) return '随时可放';
  if (typeof when === 'string') {
    if (when === 'always') return '随时可放';
    return STRING_TEXT[when] ?? '满足条件';
  }
  const cat = catName(when.category);
  switch (when.type) {
    case 'always': return '随时可放';
    case 'all_of': return (when.conditions ?? []).map(predicateText).join('，且') || '随时可放';
    case 'any_of': return (when.conditions ?? []).map(predicateText).join('，或') || '不满足';
    case 'not': {
      if (when.condition?.type === 'has_zone') {
        const inner = when.condition;
        const sideText = inner.zoneSide === 'enemy' ? '敌方' : inner.zoneSide === 'any' ? '' : '己方';
        const kindText = typeof inner.zoneKind === 'string' ? (ZONE_KIND_NAMES[inner.zoneKind] ?? '格域') : '格域';
        return inner.nearTarget ? `目标周围 1 格内没有${sideText}${kindText}` : `场上不存在${sideText}${kindText}`;
      }
      if (when.condition?.type === 'enemy_has_category') {
        return `敌方场上没有单位带有「${catName(when.condition.category)}」`;
      }
      if (when.condition?.type === 'self_has_shield') {
        return (when.condition.min ?? 1) > 1 ? `自身护盾不足 ${when.condition.min} 点` : '自身没有护盾';
      }
      return `并非「${predicateText(when.condition ?? { type: 'always' })}」`;
    }
    case 'phase_is': {
      const raw = when.phase ?? when.value;
      if (raw === 'dawn') return '当前是黎明';
      if (raw === 'morning') return '当前是晨午';
      if (raw === 'noon') return '当前是正午';
      if (raw === 'dusk') return '当前是傍晚';
      if (raw === 'evening') return '当前是夜晚';
      if (raw === 'midnight') return '当前是深夜';
      if (raw === 'night') return '当前是黑夜';
      if (raw === 'hell') return '当前处于炼狱';
      if (raw === 'hell_day') return '当前是炼狱白天';
      if (raw === 'hell_night') return '当前是炼狱黑夜';
      return '当前是白天';
    }
    case 'meter_compare': return `目标量表达到 ${tierValue(when, METER_TIERS)} 点`;
    case 'hp_percent': return `目标血量低于 ${when.pct ?? tierValue(when, HP_TIERS)}%`;
    case 'self_hp_below': return `自身血量低于 ${when.pct ?? 50}%`;
    case 'ally_hp_below': return `有队友血量低于 ${when.pct ?? 50}%`;
    case 'distance_band': return `与目标相隔 ${when.min ?? 2}–${when.max ?? 4} 格`;
    case 'in_range': return '目标在射程内';
    case 'target_displaced': return `目标近 ${when.window ?? DISPLACE_WINDOW} 拍被位移`;
    case 'target_not_displaced': return `目标站稳了 ${when.window ?? DISPLACE_WINDOW} 拍`;
    case 'target_selectable': return '目标可被选中';
    case 'on_kill': return `近 ${when.window ?? 3} 拍内击杀过敌人`;
    case 'enemies_clustered': return `目标周围 1 格内至少有 ${when.min ?? 2} 名敌人`;
    case 'has_category': return (when.minStacks ?? 1) > 1 ? `目标带至少 ${when.minStacks} 层「${cat}」` : `目标带「${cat}」`;
    case 'missing_category': return `目标没有「${cat}」`;
    case 'category_below': return `目标「${cat}」少于 ${when.maxStacks ?? 1} 层`;
    case 'category_eq': return `目标「${cat}」正好 ${when.stacks ?? 0} 层`;
    case 'self_has_category': return (when.minStacks ?? 1) > 1 ? `自身带至少 ${when.minStacks} 层「${cat}」` : `自身带「${cat}」`;
    case 'self_category_below': return `自身「${cat}」少于 ${when.maxStacks ?? 1} 层`;
    case 'self_category_eq': return `自身「${cat}」正好 ${when.stacks ?? 0} 层`;
    case 'has_ally_category': return `有队友带「${cat}」`;
    case 'ally_missing_category': return `有队友缺「${cat}」`;
    case 'enemy_has_category': return `敌方场上有单位带「${cat}」`;
    case 'self_has_shield': return (when.min ?? 1) > 1 ? `自身护盾至少达到 ${when.min} 点` : '自身拥有护盾';
    case 'cadence_at': return `自身节拍达到 ${when.min ?? 3} 层`;
    case 'cadence_below': return `自身节拍低于 ${when.max ?? 2} 层`;
    case 'has_far_enemy': return `存在相隔至少 ${when.min ?? 2} 格的敌人`;
    case 'self_energy_at': return `自身能量达到 ${when.min ?? 8} 点`;
    case 'self_energy_below': return `自身能量低于 ${when.max ?? 8} 点`;
    case 'ally_has_debuff': return '有队友带负面状态';
    case 'target_has_buff': return '目标带护盾或正面增益';
    case 'adjacent_ally_count': return `自身周围 1 格内至少有 ${when.min ?? 1} 名队友`;
    case 'self_summon_below': return `自身存活召唤物少于 ${when.max ?? 2} 台`;
    case 'self_summon_at': return `自身存活召唤物不少于 ${when.min ?? 1} 台`;
    case 'banked_at': return `目标「期票记账」已蓄伤达到 ${when.min ?? 20} 点`;
    case 'enemy_energy_at': return `目标能量达到 ${when.min ?? 6} 点`;
    case 'any_death_recent': return `近 ${when.window ?? 10} 拍内场上有英雄阵亡`;
    case 'outnumbered': return '己方存活人数少于敌方';
    case 'ally_damaged_recent': return `近 ${when.window ?? 4} 拍内有其他队友受过直接伤害`;
    case 'ally_category_count': return `己方至少有 ${when.min ?? 2} 名存活英雄带「${cat}」`;
    case 'target_has_shield': return (when.min ?? 1) > 1 ? `目标护盾至少达到 ${when.min} 点` : '目标拥有护盾';
    case 'enemy_buff_count': return `目标至少带有 ${when.min ?? 2} 项护盾或正面增益`;
    case 'enemy_cast_recent': return `目标近 ${when.window ?? 6} 拍内施放过技能或天赋`;
    case 'enemies_in_range': return `射程内至少有 ${when.min ?? 2} 名敌人`;
    case 'in_zone': {
      const sideText = when.zoneSide === 'enemy' ? '敌方' : when.zoneSide === 'any' ? '' : '己方';
      const kindText = typeof when.zoneKind === 'string' ? (ZONE_KIND_NAMES[when.zoneKind] ?? '格域') : '格域';
      return `目标在${sideText}${kindText}内`;
    }
    case 'not_in_zone': {
      const sideText = when.zoneSide === 'enemy' ? '敌方' : when.zoneSide === 'any' ? '' : '己方';
      const kindText = typeof when.zoneKind === 'string' ? (ZONE_KIND_NAMES[when.zoneKind] ?? '格域') : '格域';
      return `目标不在${sideText}${kindText}内`;
    }
    case 'has_zone': {
      const sideText = when.zoneSide === 'enemy' ? '敌方' : when.zoneSide === 'any' ? '' : '己方';
      const kindText = typeof when.zoneKind === 'string' ? (ZONE_KIND_NAMES[when.zoneKind] ?? '格域') : '格域';
      return when.nearTarget ? `目标周围 1 格内存在${sideText}${kindText}` : `场上存在${sideText}${kindText}`;
    }
    case 'chance': return '已停用';
    default: return STRING_TEXT[when.type] ?? '满足条件';
  }
}

function isTrivialWhen(when: Predicate | string | undefined): boolean {
  return !when || when === 'always' || (typeof when === 'object' && when.type === 'always');
}

const sideShort = (side?: string): string => side === 'ally' ? '队友' : side === 'self' ? '自身' : '敌人';

function scopeText(target?: TargetSpec, shape?: string, limitFallback = 1, length?: number, radius?: number): string {
  if (!target && !shape) return '目标';
  if (target?.side === 'self') return '自身';
  const limit = Math.max(1, target?.limit ?? limitFallback);
  const lineLen = length || 3;
  const fullLine = shape === 'line' && limit >= lineLen;
  const count = fullLine ? '所有' : (limit > 1 ? `至多 ${limit} 名` : '');
  const pick = fullLine ? '' : (target?.pick === 'nearest' ? '最近的' : target?.pick === 'farthest' ? '最远的' : target?.pick === 'lowest_hp_percent' ? '血量比例最低的' : target?.pick === 'highest_hp_percent' ? '血量比例最高的' : target?.pick === 'debuffed_first' ? '优先带负面的低血量' : '');
  const area = target?.area && target.area.n > 0 && target.area.n < 99
    ? `${target.area.center === 'self' ? '自身' : '目标'}周围 ${target.area.n} 格内` : '';
  const shapeText = shape === 'ring' ? '环形范围内'
    : shape === 'line' ? `沿目标方向 ${lineLen} 格直线上`
      : shape === 'cone' ? `目标及身后 ${length || 2} 格扇面内`
        : shape === 'chain' ? `从目标起 ${radius || 2} 格链式弹射`
          : '';
  if (!area && !shapeText && !pick && limit === 1) return target?.side === 'enemy' ? '目标敌人' : target?.side === 'ally' ? '队友' : '自身';
  return `${area}${shapeText}${pick}${count}${sideShort(target?.side)}`;
}

function stackRuleNote(def: StatusDef, forMark = false): string {
  const cap = def.maxStacks ?? 1;
  const policy = def.stackPolicy === 'independent'
    ? (cap > 1 ? '每层各自独立计时' : '单实例计时')
    : (cap > 1 ? '重挂刷新时间并叠层' : '重挂刷新剩余时间');
  return `上限 ${cap} 层，${policy}`;
}

function statusEffectClause(effect: Effect): string {
  const who = effect.onAttacker ? '攻击者' : '';
  switch (effect.type) {
    case 'heal': return `${who}回 ${effect.amount ?? effect.dmg ?? 0} 血`;
    case 'gauge_shift': {
      const parts: string[] = [];
      if ((effect.gauge ?? 0) !== 0 || (!effect.energy && !effect.cd)) parts.push(`量表 ${(effect.gauge ?? 0) >= 0 ? '+' : ''}${effect.gauge ?? 0}`);
      if (effect.energy) parts.push(`能量 ${effect.energy > 0 ? '+' : ''}${effect.energy}`);
      if (effect.cd) parts.push(`冷却 ${effect.cd > 0 ? '+' : ''}${effect.cd}`);
      return `${who}${parts.join('，')}`;
    }
    case 'mark': return `${who}挂「${catName(effect.category)}」${effect.ticks ?? 1} 拍`;
    case 'reflect_dmg': return `${who ? '攻击者受' : '受'} ${effect.amount ?? effect.dmg ?? 0} 点反伤`;
    case 'damage': return `${who || ''}受 ${effect.dmg ?? effect.amount ?? 0} 点${effect.pierceShield ? '无视护盾' : ''}伤害`;
    default: return '触发附加效果';
  }
}

function triggerPhrase(def: StatusDef, ticksOverride?: number): string {
  const dur = ticksOverride ?? def.duration;
  switch (def.trigger) {
    case 'on_expire': return `${dur} 拍后到期时`;
    case 'on_tick': return `每 ${def.interval ?? 1} 拍`;
    case 'on_damaged': return '持有者受伤时';
    case 'on_applied': return '刚挂上时';
    case 'on_opportunity': return '每次获得出手机会时';
    case 'on_kill': return '击杀敌人后';
    case 'on_death': return '持有者阵亡时';
    case 'on_skill_cast': return '持有者每次施放技能或天赋时';
    case 'on_sustain': return '持有者每次获得有效治疗或护盾时';
    case 'on_ally_attack': return '其他队友攻击时';
    case 'on_ally_damaged': return '其他队友受敌方直伤时';
    default: return `持续 ${dur} 拍`;
  }
}

function hasRealTriggerEffects(def: StatusDef): boolean {
  return def.effects.length > 0 && def.trigger !== 'on_opportunity';
}

function pureMarkUseNote(category: string, def: StatusDef | undefined): { short: string; detail: string } {
  if (category === 'breach' || def?.id === 'st_breach') {
    return { short: '击破敌方护壁用', detail: '用于击破敌方绝对护壁（敌方有存活单位带破壁时，护壁立即失效）' };
  }
  const usage = categoryUsage(category);
  const bits: string[] = [];
  if (usage.detonators.length) bits.push(`可被「${usage.detonators.slice(0, 3).join('」「')}」引爆按层数结算伤害`);
  if (usage.bonusReaders.length || usage.stackReaders.length) {
    const names = [...new Set([...usage.bonusReaders, ...usage.stackReaders])].slice(0, 3).join('」「');
    bits.push(`供「${names}」按层数加成`);
  }
  if (usage.conditionReaders > 0) bits.push(`供 ${usage.conditionReaders} 张技能的触发条件读取`);
  if (bits.length) {
    const firstShort = usage.detonators.length
      ? `可被引爆，最多 ${def?.maxStacks ?? 1} 层`
      : usage.bonusReaders.length || usage.stackReaders.length
        ? '按层数给技能加成'
        : '供技能条件读取';
    return { short: firstShort, detail: bits.join('；') };
  }
  return { short: '纯记号，不掉血不回血', detail: '本身不造成伤害或治疗，当前卡池也暂无技能读取或引爆它' };
}

function inlineStatusText(def: StatusDef, ticksOverride?: number): string {
  if (def.id === 'st_morph') {
    return `持续 ${ticksOverride ?? def.duration} 拍，射程切为 1 格、攻击 +7、受直接伤害固定减 3；到期退回常态并归契休整 10 拍、能量 +2`;
  }
  if (def.id === 'st_will_pact') {
    return `阵亡时全队获 24 盾、条 +15、能 +2，${ticksOverride ?? def.duration} 拍`;
  }
  if (def.id === 'st_cast_tax') {
    return `施法受 20 穿盾伤、条 -15，${ticksOverride ?? def.duration} 拍`;
  }
  if (def.id === 'st_seal_order') {
    return `回血或套盾受 18 穿盾伤、能 -1（每拍限 1 次），${ticksOverride ?? def.duration} 拍`;
  }
  if (def.id === 'st_death_bill') {
    return `阵亡炸周围 1 格至多 3 敌各 28，挂出方全队 16 盾、能 +2，${ticksOverride ?? def.duration} 拍`;
  }
  if (def.id === 'st_assist_oath') {
    return `其他队友攻击时追击 14 点衍生伤，每拍限 1 次，缴械/晕/眠停发，${ticksOverride ?? def.duration} 拍`;
  }
  if (def.id === 'st_guard_counter') {
    return `其他队友受敌方直伤时反击攻击者 18 点衍生伤并量表 -10，每拍限 1 次，晕/眠停发，${ticksOverride ?? def.duration} 拍`;
  }
  if (hasRealTriggerEffects(def)) {
    const clauses = def.effects.map(statusEffectClause).join('、');
    const scaleNote = (def.maxStacks ?? 1) > 1
      ? (def.stackPolicy === 'independent' ? `，每层独立计时，最多 ${def.maxStacks} 层` : `，按层数翻倍，最多 ${def.maxStacks} 层`)
      : '';
    return `${triggerPhrase(def, ticksOverride)}：${clauses}${scaleNote}`;
  }
  const use = pureMarkUseNote(def.category, def);
  return `持续 ${ticksOverride ?? def.duration} 拍，${use.short}`;
}

export interface RelatedStatusInfo {
  key: string;
  name: string;
  kind: 'status' | 'mark' | 'zone';
  role: 'apply' | 'read' | 'zone';
  inline: string;
  full: string;
}

export function statusExplainFull(def: StatusDef, displayName?: string): string {
  const name = displayName ?? statusShortName(def);
  if (def.id === 'st_morph') {
    return `「${name}」持续 ${def.duration} 拍（不可驱散）：期间射程切为 1 格近战、基础攻击 +7、受到非反伤直接伤害固定减免 3 点（保底 1 点）；${def.duration} 拍到期退回常态并挂上 10 拍「归契」休整（不可再次变身）、同时回复能量 +2。${stackRuleNote(def)}。`;
  }
  if (def.id === 'st_will_pact') {
    return `「${name}」持续 ${def.duration} 拍（不可净化 / 不可驱散）：带此契约的己方非召唤物英雄阵亡时，为同队全部存活非召唤物队友提供 24 点护盾（持续 8 拍）、量表 +15 与能量 +2（召唤物不触发）。${stackRuleNote(def)}。`;
  }
  if (def.id === 'st_cast_tax') {
    return `「${name}」持续 ${def.duration} 拍（可被净化、免控护膜可挡）：持有者每次施放主动技能或天赋时（普攻不触发），受到 20 点无视护盾衍生伤害并使量表 -15（不触发反甲递归、不惊醒沉睡）。${stackRuleNote(def)}。`;
  }
  if (def.id === 'st_seal_order') {
    return `「${name}」持续 ${def.duration} 拍（可被净化、免控护膜可挡）：持有者每次获得有效治疗或护盾时（每拍每单位限 1 次），受到 18 点无视护盾衍生伤害并使能量 -1（不触发反甲递归、不惊醒沉睡）。${stackRuleNote(def)}。`;
  }
  if (def.id === 'st_death_bill') {
    return `「${name}」持续 ${def.duration} 拍（可被净化、免控护膜可挡）：持有者阵亡时，炸伤其周围 1 格内至多 3 名同阵营单位各 28 点衍生伤害，并使挂出方全部存活非召唤物队友获得 16 点护盾（持续 6 拍）与能量 +2。${stackRuleNote(def)}。`;
  }
  if (def.id === 'st_assist_oath') {
    return `「${name}」持续 ${def.duration} 拍（可被驱散）：其他非召唤物队友攻击敌人时，持有者对同一目标追加 14 点衍生协战伤害（每拍每单位限 1 次；持有者被缴械、眩晕或沉睡时停发，不触发二次协战或涓流）。${stackRuleNote(def)}。`;
  }
  if (def.id === 'st_guard_counter') {
    return `「${name}」持续 ${def.duration} 拍（可被驱散）：其他非召唤物队友受到敌方直接伤害时，持有者反击攻击者造成 18 点衍生反击伤害并使其量表 -10（每拍每单位限 1 次；持有者被眩晕或沉睡时停发，不受缴械阻断）。${stackRuleNote(def)}。`;
  }
  if (hasRealTriggerEffects(def)) {
    const clauses = def.effects.map(statusEffectClause).join('、');
    return `「${name}」持续 ${def.duration} 拍，${triggerPhrase(def)}：${clauses}。${stackRuleNote(def)}。`;
  }
  const use = pureMarkUseNote(def.category, def);
  const cap = def.maxStacks ?? 1;
  return `「${name}」是持续 ${def.duration} 拍、最多 ${cap} 层的记号。${use.detail}。`;
}

function collectWhenCategories(when: Predicate | string | undefined, out: string[]): void {
  if (!when || typeof when === 'string') return;
  if (when.category) out.push(when.category);
  for (const sub of when.conditions ?? []) collectWhenCategories(sub, out);
  if (when.condition) collectWhenCategories(when.condition, out);
}

function categoryRelatedItem(category: string, role: 'apply' | 'read', ticks?: number): RelatedStatusInfo {
  const def = templateForMarkCategory(category);
  if (role === 'apply') {
    const t = ticks ?? def?.duration ?? 8;
    if (category === 'snare') {
      return {
        key: `cat:${category}`, name: '围困', kind: 'mark', role: 'apply',
        inline: `定身：不能自主移动，可原地出手`,
        full: `「围困」持续 ${t} 拍、最多 1 层：持有期间不能自主移动（仍可原地出技能，量表能量照涨），外力推/拉/换位照常生效，到期恢复。`,
      };
    }
    if (category === 'stun') {
      return {
        key: `cat:${category}`, name: '眩晕', kind: 'mark', role: 'apply',
        inline: '打断吟唱，不能移动也不能出手',
        full: `「眩晕」持续 ${t} 拍、最多 1 层：挂上时打断目标正在进行的吟唱，持有期间不能自主移动，也不能普攻或施放技能（外力推/拉/换位照常生效），到期恢复。`,
      };
    }
    if (category === 'silence') {
      return {
        key: `cat:${category}`, name: '沉默', kind: 'mark', role: 'apply',
        inline: '打断吟唱，不能施放技能与天赋，仍可移动与普攻',
        full: `「沉默」持续 ${t} 拍、最多 1 层：挂上时打断目标正在进行的吟唱，持有期间不能施放主动技能与天赋，仍可正常移动与普攻，到期恢复。`,
      };
    }
    if (category === 'untargetable') {
      return {
        key: `cat:${category}`, name: '潜行', kind: 'mark', role: 'apply',
        inline: '敌方单体索敌跳过自身并转火其他队友（仍受范围伤）',
        full: `「潜行」持续 ${t} 拍、最多 1 层：持有期间敌方单体锁定会跳过自身并改选其他可见队友，锁定自身的吟唱也会因目标丢失而作废（全队均潜行时兜底可选，仍受范围伤害），到期或触发破隐技时解除。`,
      };
    }
    if (category === 'disarm') {
      return {
        key: `cat:${category}`, name: '缴械', kind: 'mark', role: 'apply',
        inline: '禁止普攻（仍可移动与施放技能）',
        full: `「缴械」持续 ${t} 拍、最多 1 层：持有期间无法使用普攻（也无法靠普攻重置天赋冷却），仍可正常移动与施放满足条件的技能与天赋，到期恢复。`,
      };
    }
    if (category === 'slow') {
      return {
        key: `cat:${category}`, name: '迟缓', kind: 'mark', role: 'apply',
        inline: '每拍行动条增速减半（不封移动与出手）',
        full: `「迟缓」持续 ${t} 拍、最多 1 层：持有期间每拍行动条增速减半（向下取整），仍可正常移动、普攻与施放技能，到期恢复。`,
      };
    }
    if (category === 'conduit') {
      return {
        key: `cat:${category}`, name: '导雷', kind: 'mark', role: 'apply',
        inline: '直接伤害命中时向 2 格内另 1 敌弹射 10 点导电伤害，无其他敌时对主目标追加 6 点',
        full: `「导雷」持续 ${t} 拍、最多 1 层：持有者直接伤害命中敌人时（每拍每单位至多触发 1 次），自动向受击目标 2 格内另 1 名最近敌人弹射 10 点导电伤害（无其他敌时对主目标追加 6 点），属正面增益可被驱散。`,
      };
    }
    if (category === 'vulnerable') {
      return {
        key: `cat:${category}`, name: '易伤', kind: 'mark', role: 'apply',
        inline: `受到的非反伤伤害提高 25%`,
        full: `「易伤」持续 ${t} 拍、最多 1 层：持有期间受到的非反伤伤害提高 25%（四舍五入取整），供全队集火放大伤害。`,
      };
    }
    if (category === 'haste') {
      return {
        key: `cat:${category}`, name: '迅捷', kind: 'mark', role: 'apply',
        inline: '每拍行动条增速 +50%',
        full: `「迅捷」持续 ${t} 拍、最多 1 层：持有期间每拍行动条增速 +50%（向上取整；与迟缓共存时互抵），属正面增益可被驱散。`,
      };
    }
    if (category === 'guard') {
      return {
        key: `cat:${category}`, name: '坚壁', kind: 'mark', role: 'apply',
        inline: '受到的非反伤直接伤害降低 25%',
        full: `「坚壁」持续 ${t} 拍、最多 1 层：持有期间受到的非反伤直接伤害降低 25%（含无视护盾直伤，四舍五入保底 1 点），属正面增益可被驱散。`,
      };
    }
    if (category === 'sleep') {
      return {
        key: `cat:${category}`, name: '沉睡', kind: 'mark', role: 'apply',
        inline: '打断吟唱，禁移禁攻，受直接伤害惊醒并额外 +12 伤害',
        full: `「沉睡」持续 ${t} 拍、最多 1 层：挂上时打断吟唱，持续期间不能自主移动、普攻或施法；受到任何非反伤非持续直接伤害立即惊醒并令该次伤害额外 +12 点（毒伤与反伤不惊醒），可被净化与免控护膜抵挡。`,
      };
    }
    if (category === 'debt_bank') {
      return {
        key: `cat:${category}`, name: '期票记账', kind: 'mark', role: 'apply',
        inline: '记录期间承受的直接伤害，到期无视护盾清算，被净化作废',
        full: `「期票记账」持续 ${t} 拍、最多 1 层：记录期间承受的敌方非反伤、非持续、非衍生直接伤害总值（默认上限 160 点）；到期按比例无视护盾清算（受锁血不死限制、不惊醒沉睡），提前被净化则直接作废。`,
      };
    }
    if (category === 'stance_fury') {
      return {
        key: `cat:${category}`, name: '狂怒姿态', kind: 'mark', role: 'apply',
        inline: '不可驱散：非反伤直接伤害造伤与承伤均提高 35%',
        full: '「狂怒姿态」（不可驱散、与静谧姿态互斥）：持有期间造成的非反伤直接伤害提高 35%，同时受到的非反伤直接伤害也提高 35%；持续至切换回静谧姿态。',
      };
    }
    if (category === 'stance_calm') {
      return {
        key: `cat:${category}`, name: '静谧姿态', kind: 'mark', role: 'apply',
        inline: '不可驱散：受直接伤害降低 25%；切入狂怒时能量 +2、量表 +20',
        full: '「静谧姿态」（不可驱散、与狂怒姿态互斥）：持有期间受到的非反伤直接伤害降低 25%；由「静谧姿态」切换至「狂怒姿态」时，立即获得能量 +2、量表 +20。',
      };
    }
    if (category === 'soul_link') {
      return {
        key: `cat:${category}`, name: '涓流连线', kind: 'mark', role: 'apply',
        inline: '所受直接伤害按存活连线人数均分，可驱散',
        full: `「涓流连线」持续 ${t} 拍（可被驱散）：队内至少 2 名存活单位持有时，任何一名受非反伤非持续直接伤害，伤害按存活连线人数均分（余数归主受击者、总伤害守恒；分摊份额标衍生不触发二次分摊或守护反击）。`,
      };
    }
    if (category === 'fatal_link') {
      return {
        key: `cat:${category}`, name: '连坐', kind: 'mark', role: 'apply',
        inline: '受直接伤害时向其他连坐队友各传导 35% 衍生伤害',
        full: `「连坐」持续 ${t} 拍（可被净化、免控护膜可挡）：持有者受到敌方非反伤、非持续、非衍生直接伤害时，主目标仍承受全额伤害，同队其余每名存活且带「连坐」的单位额外受到该次伤害 35%（四舍五入保底 1 点）的衍生传导伤害（护盾可吸收，不二次触发传导、反伤或惊醒沉睡）。`,
      };
    }
    if (category === 'brittle') {
      return {
        key: `cat:${category}`, name: '碎甲', kind: 'mark', role: 'apply',
        inline: '每次受到非反伤直接伤害额外 +4 点',
        full: `「碎甲」持续 ${t} 拍、最多 1 层：持有期间每次受到非反伤直接伤害额外 +4 点（专配多段与多召唤物高频围殴），可被净化或免控护膜抵挡。`,
      };
    }
    if (category === 'weaken') {
      return {
        key: `cat:${category}`, name: '虚弱', kind: 'mark', role: 'apply',
        inline: '造成的非反伤伤害降低 25%',
        full: `「虚弱」持续 ${t} 拍、最多 1 层：持有期间造成的非反伤伤害降低 25%（四舍五入取整，保底 1 点），到期恢复。`,
      };
    }
    if (category === 'taunt') {
      return {
        key: `cat:${category}`, name: '嘲讽', kind: 'mark', role: 'apply',
        inline: '打断吟唱，强制锁目标且只用普攻',
        full: `「嘲讽」持续 ${t} 拍、最多 1 层：挂上时打断目标正在进行的吟唱，持续期间强制锁定嘲讽者为目标且只会使用普攻（嘲讽者阵亡或到期立即解除）。`,
      };
    }
    if (category === 'charm') {
      return {
        key: `cat:${category}`, name: '魅惑', kind: 'mark', role: 'apply',
        inline: '打断吟唱，强制普攻最近友方（无队友时反噬 50% 攻击）',
        full: `「魅惑」持续 ${t} 拍、最多 1 层：挂上时打断吟唱，持续期间只能普攻并改打最近存活队友（衍生伤不触发反伤与递归、不回能不重置天赋冷却）；无其他队友时改为自受 50% 攻击力反噬。可被净化与免控护膜抵挡。`,
      };
    }
    if (category === 'exile') {
      return {
        key: `cat:${category}`, name: '放逐', kind: 'mark', role: 'apply',
        inline: '脱离战场：禁移禁攻停表、不可选中且免疫伤害（不可净化/驱散）',
        full: `「放逐」持续 ${t} 拍、最多 1 层（不可净化、不可驱散）：挂上时打断吟唱；持续期内脱离战场相位，不能移动或出手、行动条停表、无法被敌我技能或普攻选为目标（含范围技跳过），同时免疫一切伤害；仍计存活，到期原地回归。`,
      };
    }
    if (category === 'wound') {
      return {
        key: `cat:${category}`, name: '重伤', kind: 'mark', role: 'apply',
        inline: '治疗量减半',
        full: `「重伤」持续 ${t} 拍、最多 1 层：持有期间受到的所有回血效果治疗量减半（向下取整），不削减护盾，到期恢复。`,
      };
    }
    if (category === 'cover') {
      return {
        key: `cat:${category}`, name: '援护', kind: 'mark', role: 'apply',
        inline: '所受直接伤害的 50% 转由守护者代为承受',
        full: `「援护」持续 ${t} 拍、最多 1 层：持有期间受到直接伤害时，50%（向下取整）转由存活的守护者代为承受，并照常触发守护者的受击效果（守护者阵亡或到期解除）。`,
      };
    }
    if (category === 'undying') {
      return {
        key: `cat:${category}`, name: '锁血不死', kind: 'mark', role: 'apply',
        inline: '生命最低锁在 1 点、不会阵亡',
        full: `「锁血不死」持续 ${t} 拍、最多 1 层：持有期间受到任何伤害扣血后生命最低锁在 1 点、不会阵亡，到期恢复正常结算。`,
      };
    }
    if (category === 'immune') {
      return {
        key: `cat:${category}`, name: '免控护膜', kind: 'mark', role: 'apply',
        inline: '抵挡下 1 次敌方控制或减益',
        full: `「免控护膜」持续 ${t} 拍、最多 1 层：抵挡并消耗下 1 次来自敌方的负面控制或减益（同时防止其打断吟唱）；可被驱散，不抵挡纯伤害。`,
      };
    }
    if (category === 'empower') {
      return {
        key: `cat:${category}`, name: '强击', kind: 'mark', role: 'apply',
        inline: '非反伤造伤 +25%',
        full: `「强击」持续 ${t} 拍、最多 1 层：持有期间造成的非反伤直接伤害提高 25%（四舍五入），可被驱散。`,
      };
    }
    if (category === 'freeze_gauge') {
      return {
        key: `cat:${category}`, name: '凝滞', kind: 'mark', role: 'apply',
        inline: '行动条停表',
        full: `「凝滞」持续 ${t} 拍、最多 1 层：持有期间每拍行动条停止增长（能量、冷却与移动不受影响），可被净化或免控护膜抵挡。`,
      };
    }
    if (def && def.effects.length > 0 && def.trigger !== 'on_opportunity') {
      return {
        key: `cat:${category}`, name: catName(category), kind: 'mark', role: 'apply',
        inline: inlineStatusText(def, t),
        full: `「${catName(category)}」本次持续 ${t} 拍，${triggerPhrase(def, t)}：${def.effects.map(statusEffectClause).join('、')}。${stackRuleNote(def)}。`,
      };
    }
    const use = pureMarkUseNote(category, def);
    const cap = def?.maxStacks ?? 1;
    return {
      key: `cat:${category}`, name: catName(category), kind: 'mark', role: 'apply',
      inline: use.short,
      full: `「${catName(category)}」持续 ${t} 拍、最多 ${cap} 层。${use.detail}。`,
    };
  }
  const name = catName(category);
  const body = category === 'snare'
    ? `「围困」的效果：持有期间不能自主移动，仍可原地出手。`
    : category === 'stun'
      ? `「眩晕」的效果：打断吟唱，持有期间不能自主移动，也不能普攻或施放技能。`
      : category === 'silence'
        ? `「沉默」的效果：打断吟唱，持有期间不能施放主动技能与天赋，仍可正常移动与普攻。`
        : category === 'untargetable'
          ? `「潜行」的效果：敌方单体索敌跳过自身并转火其他队友（锁定自身的吟唱会作废，仍受范围伤害）。`
          : category === 'disarm'
            ? `「缴械」的效果：持有期间无法使用普攻，仍可正常移动与施放满足条件的技能与天赋。`
            : category === 'slow'
              ? `「迟缓」的效果：持有期间每拍行动条增速减半（向下取整），仍可正常移动与出手。`
              : category === 'conduit'
                ? `「导雷」的效果：直接伤害命中时向 2 格内另 1 敌弹射 10 点导电伤害（无其他敌时对主目标追加 6 点）。`
              : category === 'vulnerable'
        ? `「易伤」的效果：持有期间受到的非反伤伤害提高 25%。`
        : category === 'weaken'
          ? `「虚弱」的效果：持有期间造成的非反伤伤害降低 25%。`
        : category === 'taunt'
          ? `「嘲讽」的效果：打断吟唱，持续期间强制锁定嘲讽者为目标且只会使用普攻。`
          : category === 'charm'
            ? `「魅惑」的效果：打断吟唱，强制普攻最近友方（衍生伤不回能、不重置天赋冷却；孤立时自受 50% 攻击力反噬）。`
            : category === 'exile'
              ? `「放逐」的效果（不可净化/驱散）：脱离战场相位，禁移禁攻停表、不可被选中（含范围技跳过）且免疫一切伤害。`
          : category === 'wound'
            ? `「重伤」的效果：持有期间受到的所有回血效果治疗量减半。`
            : category === 'cover'
              ? `「援护」的效果：所受直接伤害的 50% 转由守护者代为承受。`
              : category === 'undying'
                ? `「锁血不死」的效果：持有期间生命最低锁在 1 点、不会阵亡。`
                : category === 'immune'
                  ? `「免控护膜」的效果：抵挡并消耗下 1 次来自敌方的负面控制或减益（同时防止其打断吟唱）。`
                  : category === 'empower'
                    ? `「强击」的效果：持有期间造成的非反伤直接伤害提高 25%。`
                    : category === 'freeze_gauge'
                      ? `「凝滞」的效果：持有期间每拍行动条停止增长（能量、冷却与移动不受影响）。`
                      : category === 'morph_rest'
                        ? `「归契」为不可驱散的变身休整标记，持有期间无法再次变身，到期自动解除。`
                        : category === 'haste'
                          ? `「迅捷」的效果：持有期间每拍行动条增速 +50%（向上取整；与迟缓共存时互抵）。`
                          : category === 'brittle'
                            ? `「碎甲」的效果：持有期间每次受到非反伤直接伤害额外 +4 点。`
                            : category === 'guard'
                              ? `「坚壁」的效果：持有期间受到的非反伤直接伤害降低 25%（含无视护盾直伤，可被驱散）。`
                              : category === 'sleep'
                                ? `「沉睡」的效果：打断吟唱，禁移禁攻，受到非反伤非持续直接伤害立即惊醒并额外 +12 点伤害（毒伤与反伤不惊醒）。`
                                : category === 'debt_bank'
                                  ? `「期票记账」的效果：记录期间承受的直接伤害（封顶 160 点），到期按比例无视护盾清算，提前被净化则作废。`
                                  : category === 'stance_fury'
                                    ? `「狂怒姿态」（不可驱散、与静谧姿态互斥）：非反伤直接伤害造伤与承伤均提高 35%。`
                                    : category === 'stance_calm'
                                      ? `「静谧姿态」（不可驱散、与狂怒姿态互斥）：受到的非反伤直接伤害降低 25%；由静谧切入狂怒时能量 +2、量表 +20。`
                                      : category === 'soul_link'
                                        ? `「涓流连线」（可被驱散）：所受非反伤直接伤害按存活连线人数均分，总伤害守恒。`
                                        : category === 'fatal_link'
                                          ? `「连坐」（可被净化、免控护膜可挡）：受直接伤害时，其余每名存活且带「连坐」的队友额外受到该次伤害 35% 的衍生传导伤害。`
                : def && hasRealTriggerEffects(def)
          ? `「${name}」本身效果：${statusExplainFull(def)}`
          : `「${name}」本身说明：${pureMarkUseNote(category, def).detail}。`;
  return {
    key: `cat:${category}`, name, kind: def && hasRealTriggerEffects(def) ? 'status' : 'mark', role: 'read',
    inline: `条件读取「${name}」`,
    full: `本技能只在触发条件里检查它，自己不会挂上它。${body}`,
  };
}

export function relatedInfoForSkill(skill: SkillDef): RelatedStatusInfo[] {
  const out: RelatedStatusInfo[] = [];
  const byKey = new Map<string, RelatedStatusInfo>();
  const pushApply = (key: string, item: RelatedStatusInfo) => {
    if (byKey.has(key)) return;
    byKey.set(key, item);
    out.push(item);
  };
  const allEffects = [
    ...skill.effects,
    ...(skill.branches ?? []).flatMap((branch) => branch.effects ?? []),
  ];
  for (const effect of allEffects) {
    if (effect.type === 'mount_status' && effect.statusId) {
      const def = RAW_STATUS_BY_ID.get(effect.statusId);
      if (!def) continue;
      const key = def.category !== 'mark' && def.category !== 'zone' ? `cat:${def.category}` : `status:${def.id}`;
      const name = statusShortName(def);
      pushApply(key, {
        key, name, kind: 'status', role: 'apply',
        inline: inlineStatusText(def),
        full: statusExplainFull(def, name),
      });
    } else if (effect.type === 'mark' && effect.category) {
      const item = categoryRelatedItem(effect.category, 'apply', effect.ticks);
      pushApply(item.key, item);
    } else if (effect.type === 'shield') {
      pushApply('effect:shield', {
        key: 'effect:shield', name: '护盾', kind: 'status', role: 'apply',
        inline: effect.onBreak ? `抵挡伤害，持续 ${effect.ticks ?? 8} 拍（击破时反炸）` : `抵挡伤害，持续 ${effect.ticks ?? 8} 拍`,
        full: effect.onBreak
          ? `「护盾」：提供持续 ${effect.ticks ?? 8} 拍的爆裂护盾，受到伤害时先扣护盾再扣生命；仅在被伤害击破时反炸周围 ${effect.onBreak.radius ?? 1} 格敌人（到期消散、驱散剥盾或穿盾跳过均不触发）。`
          : `「护盾」：提供持续 ${effect.ticks ?? 8} 拍的临时护盾，受到伤害时先扣护盾再扣生命，到期消散。`,
      });
      if (effect.onBreak?.stunTicks) {
        const stunItem = categoryRelatedItem('stun', 'apply', effect.onBreak.stunTicks);
        pushApply(stunItem.key, stunItem);
      }
    } else if (effect.type === 'displace' && effect.wallSlam) {
      if (effect.wallSlam.stunTicks) {
        const stunItem = categoryRelatedItem('stun', 'apply', effect.wallSlam.stunTicks);
        pushApply(stunItem.key, stunItem);
      }
      if (effect.wallSlam.markCategory) {
        const markItem = categoryRelatedItem(effect.wallSlam.markCategory, 'apply', effect.wallSlam.markTicks);
        pushApply(markItem.key, markItem);
      }
    } else if (effect.type === 'detonate_summon' && effect.markCategory) {
      const markItem = categoryRelatedItem(effect.markCategory, 'apply', effect.markTicks);
      pushApply(markItem.key, markItem);
    } else if (effect.type === 'settle_bank') {
      const bankItem = categoryRelatedItem('debt_bank', 'read');
      pushApply(bankItem.key, bankItem);
    } else if (effect.type === 'switch_stance') {
      const stanceItem = categoryRelatedItem(effect.stance === 'fury' ? 'stance_fury' : 'stance_calm', 'apply');
      pushApply(stanceItem.key, stanceItem);
    } else if (effect.type === 'transfer_debuff' && effect.fallbackCategory) {
      const fbItem = categoryRelatedItem(effect.fallbackCategory, 'apply', effect.fallbackTicks);
      pushApply(fbItem.key, fbItem);
    } else if (effect.type === 'spread_status') {
      const cats = effect.categories?.length ? effect.categories : (effect.category ? [effect.category] : []);
      for (const cat of cats) {
        const item = categoryRelatedItem(cat, 'apply', effect.ticks);
        pushApply(item.key, item);
      }
    } else if (effect.type === 'amplify_stacks' && effect.category) {
      const item = categoryRelatedItem(effect.category, 'apply');
      pushApply(item.key, item);
    } else if (effect.type === 'hex_zone') {
      const zKind = effect.zoneKind ?? 'hunt';
      const zName = ZONE_KIND_NAMES[zKind] ?? '猎场格域';
      const every = effect.interval ?? 4;
      const inline = zKind === 'wall'
        ? `持续 ${effect.ticks ?? 1} 拍的${zName}（阻挡移动与位移）`
        : zKind === 'hazard' && effect.tickDmg
          ? `持续 ${effect.ticks ?? 1} 拍的${zName}（每 ${every} 拍造成 ${effect.tickDmg} 点持续伤害）`
          : zKind === 'sanctuary' && effect.tickHeal
            ? `持续 ${effect.ticks ?? 1} 拍的${zName}（每 ${every} 拍回复 ${effect.tickHeal} 点生命）`
            : `持续 ${effect.ticks ?? 1} 拍的己方${zName}`;
      const full = zKind === 'wall'
        ? `「${zName}」：在目标身后空位筑起持续 ${effect.ticks ?? 1} 拍的实体石墙，阻挡敌我双方自主移动与位移，被击退撞上墙体时触发壁咚撞伤与眩晕（跃迁可越墙但不能落墙）。`
        : zKind === 'hazard' && effect.tickDmg
          ? `「${zName}」：在目标周围 ${effect.radius ?? 1} 格铺出持续 ${effect.ticks ?? 1} 拍的灼蚀险地，每 ${every} 拍对圈内敌人造成 ${effect.tickDmg} 点持续伤害（不触发反伤、不惊醒沉睡，照常受护盾与炼狱影响）；不计入缺省猎场/日耀格域判定。`
          : zKind === 'sanctuary' && effect.tickHeal
            ? `「${zName}」：在目标周围 ${effect.radius ?? 1} 格铺出持续 ${effect.ticks ?? 1} 拍的庇护阵地，每 ${every} 拍为圈内友方回复 ${effect.tickHeal} 点生命（受重伤减半影响）；不计入缺省猎场/日耀格域判定。`
            : `「${zName}」：在目标周围地面铺出持续 ${effect.ticks ?? 1} 拍的己方区域，本身不自动掉血；站在区域内的单位会被己方「格域内」类条件识别（与敌方及其他类型格域叠格互不覆盖）。`;
      pushApply(`zone:${zKind}`, {
        key: `zone:${zKind}`, name: zName, kind: 'zone', role: 'zone',
        inline,
        full,
      });
    }
  }
  const readCats: string[] = [];
  collectWhenCategories(skill.when, readCats);
  for (const branch of skill.branches ?? []) collectWhenCategories(branch.when, readCats);
  for (const effect of allEffects) {
    if (effect.bonusIfCategory) readCats.push(effect.bonusIfCategory);
    if (effect.perAllyCategory?.category) readCats.push(effect.perAllyCategory.category);
  }
  for (const category of new Set(readCats)) {
    const key = `cat:${category}`;
    if (byKey.has(key)) continue;
    const item = categoryRelatedItem(category, 'read');
    byKey.set(key, item);
    out.push(item);
  }
  return out;
}

export function effectNumberText(effect: Effect, skill: SkillDef, batch = resolveBatch(skill)): string {
  const narrowed = narrowBatch(batch, effect);
  const narrowedScope = scopeText(narrowed.target, narrowed.shape, narrowed.target.limit, narrowed.length, narrowed.radius);
  const prefix = effect.onSelf ? '作用于自身，' : effect.onAttacker ? '作用于攻击者，'
    : effect.onLowestAlly ? '作用于生命比例最低的队友，'
      : effect.onLowestOtherAlly ? '作用于血量比例最低的其他队友，'
        : effect.onSymmetricEnemy ? '对棋盘对称位最近的敌方英雄'
        : `对${effect.target || effect.shape ? narrowedScope : scopeText(batch.target, batch.shape, batch.target.limit, batch.length, batch.radius)}`;
  const join = (text: string) => `${prefix}${text}`;
  switch (effect.type) {
    case 'damage': {
      const raw = effect.dmg ?? skill.dmg ?? 0;
      const per = raw <= 0 ? 0 : Math.max(1, Math.round(raw / maxHits(batch)));
      const extras = [
        effect.bonusIfIsolated ? `目标周围 1 格内无其他友军再 +${effect.bonusIfIsolated}` : '',
        effect.bonusIfCategory ? `目标带「${catName(effect.bonusIfCategory)}」再 +${effect.bonusDmg ?? 0}` : '',
        effect.perHopBonus ? `每多弹跳 1 次再 +${effect.perHopBonus}` : '',
        effect.perSelfStack ? `自身每层「${catName(effect.perSelfStack.category)}」+${effect.perSelfStack.bonus}` : '',
        effect.perSelfShieldPct ? `外加自身当前护盾 ${effect.perSelfShieldPct}% 的伤害` : '',
        effect.perMissingHpPct ? `外加自身已损失生命 ${effect.perMissingHpPct}% 的伤害` : '',
        effect.perSpentEnergyDmg ? `每消耗 1 点能量再 +${effect.perSpentEnergyDmg}` : '',
        effect.perSelfSummonDmg ? `自身每有 1 台存活召唤物额外 +${effect.perSelfSummonDmg} 点` : '',
        effect.perAllyCategory ? `己方每有 1 名带「${catName(effect.perAllyCategory.category)}」存活英雄再 +${effect.perAllyCategory.bonus}` : '',
      ].filter(Boolean);
      const dmgNoun = effect.pierceShield ? '无视护盾伤害' : '伤害';
      return join(`造成 ${per} 点${dmgNoun}${extras.length ? `（${extras.join('，')}）` : ''}`);
    }
    case 'displace': {
      if (effect.dir === 'swap') return join('交换位置');
      const slam = effect.wallSlam
        ? `（受阻壁咚：追加 ${effect.wallSlam.dmg} 点撞伤${effect.wallSlam.stunTicks ? `与 ${effect.wallSlam.stunTicks} 拍眩晕` : ''}${effect.wallSlam.markCategory ? `，并贴上「${catName(effect.wallSlam.markCategory)}」` : ''}）`
        : '';
      return join(`${effect.dir === 'pull' ? '拉拽' : '击退'} ${effect.n ?? 1} 格${slam}`);
    }
    case 'leap': return join('跃迁至其身旁并切换锁定目标');
    case 'mount_status': {
      const def = RAW_STATUS_BY_ID.get(effect.statusId ?? '');
      if (def) return join(`挂上「${statusShortName(def)}」（${inlineStatusText(def)}）`);
      return join(`附加「${STATUS_NAMES[effect.statusId ?? ''] ?? catName(effect.category)}」`);
    }
    case 'mark': {
      const related = relatedInfoForSkill({ ...skill, effects: [effect] })[0];
      if (effect.category === 'debt_bank') {
        const pct = effect.bankPct ?? 40;
        const cap = effect.bankMax ?? 160;
        return join(`施加「期票记账」${effect.ticks ?? 8} 拍（记录期间承受的直接伤害，最高 ${cap} 点，到期按 ${pct}% 无视护盾清算，被净化则作废）`);
      }
      if (related) {
        if (related.name === '围困' || related.name === '眩晕' || related.name === '沉默' || related.name === '潜行' || related.name === '缴械' || related.name === '迟缓' || related.name === '导雷' || related.name === '虚弱' || related.name === '嘲讽' || related.name === '魅惑' || related.name === '放逐' || related.name === '重伤' || related.name === '援护' || related.name === '锁血不死' || related.name === '免控护膜' || related.name === '强击' || related.name === '凝滞' || related.name === '迅捷' || related.name === '碎甲' || related.name === '涓流连线' || related.name === '连坐') {
          return join(`施加「${related.name}」${effect.ticks ?? 1} 拍（${related.inline}）`);
        }
        if (effect.category && templateForMarkCategory(effect.category)?.effects.length) {
          return join(`挂上「${related.name}」（${related.inline}）`);
        }
        return join(`施加「${related.name}」标记 ${effect.ticks ?? 1} 拍（${related.inline}）`);
      }
      return join(`施加${catName(effect.category)}标记 ${effect.ticks ?? 1} 拍`);
    }
    case 'hex_zone': {
      const zKind = effect.zoneKind ?? 'hunt';
      const zName = ZONE_KIND_NAMES[zKind] ?? '猎场格域';
      if (effect.placement === 'behind_target') {
        return `在目标身后空位筑起持续 ${effect.ticks ?? 1} 拍的${zName}（阻挡移动与位移，撞墙可触发壁咚）`;
      }
      if (effect.placement === 'near_target' || zKind === 'totem') {
        return `在目标身旁空位架设持续 ${effect.ticks ?? 1} 拍的${zName}（阻挡移动与位移，每 ${effect.interval ?? 4} 拍将周围 ${effect.pulseRadius ?? 2} 格内敌人拉近 1 格并造成 ${effect.tickDmg ?? 0} 点持续伤害）`;
      }
      if (zKind === 'hazard' && effect.tickDmg) {
        return join(`铺出周围 ${effect.radius ?? 1} 格、持续 ${effect.ticks ?? 1} 拍的${zName}（每 ${effect.interval ?? 4} 拍对圈内敌人造成 ${effect.tickDmg} 点持续伤害，不反伤、不惊醒沉睡）`);
      }
      if (zKind === 'sanctuary' && effect.tickHeal) {
        return join(`铺出周围 ${effect.radius ?? 1} 格、持续 ${effect.ticks ?? 1} 拍的${zName}（每 ${effect.interval ?? 4} 拍为圈内友方回复 ${effect.tickHeal} 点生命）`);
      }
      return join(`铺出持续 ${effect.ticks ?? 1} 拍的${zName}`);
    }
    case 'gauge_shift': {
      const parts: string[] = [];
      if ((effect.gauge ?? 0) !== 0 || (!effect.energy && !effect.cd)) parts.push(`量表 ${(effect.gauge ?? 0) >= 0 ? '+' : ''}${effect.gauge ?? 0}`);
      if (effect.energy) parts.push(`能量 ${effect.energy > 0 ? '+' : ''}${effect.energy}`);
      if (effect.cd) parts.push(`冷却 ${effect.cd > 0 ? '+' : ''}${effect.cd}`);
      return join(parts.join('，'));
    }
    case 'cadence_shift': {
      const amt = effect.amount ?? 0;
      return join(`节拍 ${amt >= 0 ? '+' : ''}${amt}`);
    }
    case 'heal': return join(`回复 ${effect.amount ?? 0} 点生命`);
    case 'self_damage': return `自身扣除 ${effect.amount ?? 0} 点生命（保底留 1 点）`;
    case 'shield': {
      const ob = effect.onBreak;
      if (!ob) return join(`提供 ${effect.amount ?? 0} 点护盾（持续 ${effect.ticks ?? 8} 拍）`);
      const parts = [
        ob.dmg > 0 ? `反震 ${ob.dmg} 点伤害` : '',
        ob.stunTicks ? `施加 ${ob.stunTicks} 拍眩晕` : '',
        ob.gauge ? `使量表 ${ob.gauge > 0 ? '+' : ''}${ob.gauge}` : '',
      ].filter(Boolean);
      return join(`提供 ${effect.amount ?? 0} 点护盾（持续 ${effect.ticks ?? 8} 拍；被伤害击破时，对周围 ${ob.radius ?? 1} 格内最多 ${ob.limit ?? 3} 名敌人${parts.join('、')}）`);
    }
    case 'reflect_dmg': return join(`反震 ${effect.amount ?? effect.dmg ?? 0} 点伤害`);
    case 'settle_bank': return join(`提前清算「期票记账」，造成 ${effect.baseDmg ?? 0} 点无视护盾伤害（若带期票再追加已蓄伤害 ${effect.bankPct ?? 60}% 的无视护盾伤害并清空期票）`);
    case 'switch_stance': return join(`切换至「${effect.stance === 'fury' ? '狂怒姿态' : '静谧姿态'}」`);
    case 'detonate_category': return join(`引爆${catName(effect.category)}标记（基础 ${effect.baseDmg ?? 0} + 每层 ${effect.perStackDmg ?? 0} 点伤害）`);
    case 'summon': return `召唤 1 具「提线秘偶」（至多同时 ${effect.maxActive ?? 2} 具，持续 ${effect.duration ?? 26} 拍）`;
    case 'detonate_summon': return `引爆最早的 1 台己方召唤物，对其周围 ${effect.radius ?? 1} 格内至多 ${effect.limit ?? 3} 名敌人造成 ${effect.dmg ?? 0} 点伤害${effect.markCategory ? `并施加「${catName(effect.markCategory)}」${effect.markTicks ?? 6} 拍` : ''}`;
    case 'advance_clock': return `将昼夜时钟单向快进 ${effect.amount ?? 50} 拍`;
    case 'cleanse': return join(`净化至多 ${effect.count ?? 1} 个负面状态${effect.healPerCleanse ? `（每净化 1 个额外回复 ${effect.healPerCleanse} 点生命）` : ''}`);
    case 'strip': {
      const raw = effect.baseDmg ?? 0;
      const per = raw <= 0 ? 0 : Math.max(1, Math.round(raw / maxHits(batch)));
      const extras = [
        effect.bonusIfCategory ? `目标带「${catName(effect.bonusIfCategory)}」再 +${effect.bonusDmg ?? 0}` : '',
        effect.perStripDmg
          ? `每剥离 1 项再 +${effect.perStripDmg}${effect.selfShieldPerStrip ? `并使自身获得 ${effect.selfShieldPerStrip} 点护盾（持续 ${effect.shieldTicks ?? 8} 拍）` : ''}`
          : (effect.selfShieldPerStrip ? `每剥离 1 项使自身获得 ${effect.selfShieldPerStrip} 点护盾（持续 ${effect.shieldTicks ?? 8} 拍）` : ''),
      ].filter(Boolean);
      return join(`剥离${effect.stripShield ? '护盾与' : ''}正面增益共至多 ${effect.count ?? 1} 项${per > 0 ? `并造成 ${per} 点伤害` : ''}${extras.length ? `（${extras.join('，')}）` : ''}`);
    }
    case 'steal_buff':
      return join(`窃取${effect.stealShield ? '护盾或' : ''}正面增益至多 ${effect.count ?? 1} 项`);
    case 'transfer_debuff': {
      const fb = effect.fallbackCategory
        ? `（无负面时改挂「${catName(effect.fallbackCategory)}」${effect.fallbackTicks ?? 6} 拍）`
        : '';
      return join(`转嫁自身至多 ${effect.count ?? 1} 个负面状态${fb}`);
    }
    case 'steal_gauge': {
      const valText = effect.pct !== undefined
        ? `${effect.pct}% 量表（${effect.minAmount ?? 0}–${effect.maxAmount ?? 75} 点）`
        : `${effect.amount ?? 0} 点量表`;
      return join(`窃取 ${valText}`);
    }
    case 'steal_atk': {
      const capText = effect.cap !== undefined ? `，上限 +${effect.cap}` : '';
      return join(`窃取 ${effect.amount ?? 0} 点攻击（${effect.ticks ?? 14} 拍${capText}）`);
    }
    case 'spread_status': {
      const cats = (effect.categories?.length ? effect.categories : (effect.category ? [effect.category] : []))
        .map((c) => `「${catName(c)}」`).join('');
      return `将目标身上的${cats}传染给周围 ${effect.radius ?? 1} 格内至多 ${effect.limit ?? 2} 名其他敌人（各叠加 1 层）`;
    }
    case 'amplify_stacks': {
      const cat = catName(effect.category);
      const mult = effect.multiplier ?? 2;
      const multText = mult === 2 ? '翻倍' : `乘以 ${mult}`;
      const def = effect.category ? templateForMarkCategory(effect.category) : undefined;
      const cap = def?.maxStacks ?? 5;
      return join(`令其「${cat}」层数${multText}（最高 ${cap} 层）并刷新持续时间`);
    }
    default: return join('结算效果');
  }
}

function effectSubjAndVerb(effect: Effect, skill: SkillDef, batch: ReturnType<typeof resolveBatch>): { subj: string; verb: string } {
  const narrowed = narrowBatch(batch, effect);
  const scope = scopeText(narrowed.target, narrowed.shape, narrowed.target.limit, narrowed.length, narrowed.radius);
  const side = narrowed.target?.side ?? batch.target?.side;
  const healish = effect.type === 'heal' || effect.type === 'shield' || effect.type === 'cleanse' || (effect.type === 'gauge_shift' && (effect.gauge ?? 0) >= 0) || effect.type === 'mount_status';
  const giveWord = side === 'enemy' && !effect.onLowestAlly ? '对' : healish ? '给' : '对';
  if (effect.type === 'self_damage') {
    return { subj: '', verb: `自身扣除 ${effect.amount ?? 0} 点生命（保底留 1 点）` };
  }
  if (effect.onSelf) {
    if (effect.type === 'gauge_shift') {
      const parts: string[] = [];
      if ((effect.gauge ?? 0) !== 0 || (!effect.energy && !effect.cd)) parts.push(`量表 ${(effect.gauge ?? 0) >= 0 ? '+' : ''}${effect.gauge ?? 0}`);
      if (effect.energy) parts.push(`能量 ${effect.energy > 0 ? '+' : ''}${effect.energy}`);
      if (effect.cd) parts.push(`冷却 ${effect.cd > 0 ? '+' : ''}${effect.cd}`);
      return { subj: '自身', verb: parts.join('，') };
    }
    if (effect.type === 'cadence_shift') {
      const amt = effect.amount ?? 0;
      return { subj: '自身', verb: `节拍 ${amt >= 0 ? '+' : ''}${amt}` };
    }
    if (effect.type === 'heal') return { subj: '', verb: `自身回复 ${effect.amount ?? 0} 点生命` };
    if (effect.type === 'shield') {
      const ob = effect.onBreak;
      if (!ob) return { subj: '', verb: `自身获得 ${effect.amount ?? 0} 点护盾（持续 ${effect.ticks ?? 8} 拍）` };
      const parts = [
        ob.dmg > 0 ? `反震 ${ob.dmg} 点伤害` : '',
        ob.stunTicks ? `施加 ${ob.stunTicks} 拍眩晕` : '',
        ob.gauge ? `使量表 ${ob.gauge > 0 ? '+' : ''}${ob.gauge}` : '',
      ].filter(Boolean);
      return { subj: '', verb: `自身获得 ${effect.amount ?? 0} 点护盾（持续 ${effect.ticks ?? 8} 拍；被伤害击破时，对周围 ${ob.radius ?? 1} 格内最多 ${ob.limit ?? 3} 名敌人${parts.join('、')}）` };
    }
    if (effect.type === 'switch_stance') return { subj: '', verb: `自身切换至「${effect.stance === 'fury' ? '狂怒姿态' : '静谧姿态'}」` };
    if (effect.type === 'mount_status' || effect.type === 'mark') return { subj: '给自身', verb: bareEffectVerb(effect, skill, batch) };
    return { subj: '', verb: effectNumberText(effect, skill, batch) };
  }
  if (effect.onOwnSummons) {
    return { subj: '给自身全部存活召唤物', verb: bareEffectVerb(effect, skill, batch) };
  }
  if (effect.type === 'summon' || effect.type === 'detonate_summon' || effect.type === 'advance_clock') {
    return { subj: '', verb: effectNumberText(effect, skill, batch) };
  }
  if (effect.onLowestOtherAlly) {
    return { subj: '给血量比例最低的其他队友', verb: bareEffectVerb(effect, skill, batch) };
  }
  if (effect.onSymmetricEnemy) {
    return { subj: '对棋盘对称位最近的敌方英雄', verb: bareEffectVerb(effect, skill, batch) };
  }
  if (effect.type === 'spread_status') {
    return { subj: '', verb: effectNumberText(effect, skill, batch) };
  }
  if (effect.onLowestAlly) {
    const lowestScope = '血量比例最低的队友';
    if (effect.type === 'gauge_shift') {
      const parts: string[] = [];
      if ((effect.gauge ?? 0) !== 0 || (!effect.energy && !effect.cd)) parts.push(`量表 ${(effect.gauge ?? 0) >= 0 ? '+' : ''}${effect.gauge ?? 0}`);
      if (effect.energy) parts.push(`能量 ${effect.energy > 0 ? '+' : ''}${effect.energy}`);
      if (effect.cd) parts.push(`冷却 ${effect.cd > 0 ? '+' : ''}${effect.cd}`);
      return { subj: `给${lowestScope}`, verb: parts.join('，') };
    }
    if (effect.type === 'heal') return { subj: `为${lowestScope}`, verb: `回复 ${effect.amount ?? 0} 点生命` };
    if (effect.type === 'shield') {
      const ob = effect.onBreak;
      if (!ob) return { subj: `给${lowestScope}`, verb: `提供 ${effect.amount ?? 0} 点护盾（持续 ${effect.ticks ?? 8} 拍）` };
      const parts = [
        ob.dmg > 0 ? `反震 ${ob.dmg} 点伤害` : '',
        ob.stunTicks ? `施加 ${ob.stunTicks} 拍眩晕` : '',
        ob.gauge ? `使量表 ${ob.gauge > 0 ? '+' : ''}${ob.gauge}` : '',
      ].filter(Boolean);
      return { subj: `给${lowestScope}`, verb: `提供 ${effect.amount ?? 0} 点护盾（持续 ${effect.ticks ?? 8} 拍；被伤害击破时，对周围 ${ob.radius ?? 1} 格内最多 ${ob.limit ?? 3} 名敌人${parts.join('、')}）` };
    }
    if (effect.type === 'mount_status' || effect.type === 'mark') return { subj: `给${lowestScope}`, verb: bareEffectVerb(effect, skill, batch) };
    return { subj: `给${lowestScope}`, verb: effectNumberText(effect, skill, batch).replace(/^作用于生命比例最低的队友，/, '') };
  }
  if (effect.type === 'gauge_shift' && !effect.target && !effect.shape) {
    const parts: string[] = [];
    if ((effect.gauge ?? 0) !== 0 || (!effect.energy && !effect.cd)) parts.push(`量表 ${(effect.gauge ?? 0) >= 0 ? '+' : ''}${effect.gauge ?? 0}`);
    if (effect.energy) parts.push(`能量 ${effect.energy > 0 ? '+' : ''}${effect.energy}`);
    if (effect.cd) parts.push(`冷却 ${effect.cd > 0 ? '+' : ''}${effect.cd}`);
    return { subj: giveWord === '给' ? `给${scope}` : `对${scope}`, verb: parts.join('，') };
  }
  const targetPrefix = giveWord === '给' ? `${giveWord}${scope}` : `对${scope}`;
  if (effect.type === 'heal' && side === 'enemy') {
    return { subj: `为${scope}`, verb: `回复 ${effect.amount ?? 0} 点生命` };
  }
  return { subj: targetPrefix, verb: bareEffectVerb(effect, skill, batch) };
}

function bareEffectVerb(effect: Effect, skill: SkillDef, batch: ReturnType<typeof resolveBatch>): string {
  const full = effectNumberText(effect, skill, batch);
  const prefixes = [
    '作用于自身，', '作用于攻击者，', '作用于生命比例最低的队友，', '作用于血量比例最低的其他队友，', '对棋盘对称位最近的敌方英雄',
  ];
  for (const p of prefixes) if (full.startsWith(p)) return full.slice(p.length);
  const idx = full.indexOf('造成 ');
  if (idx >= 0 && effect.type === 'damage') return full.slice(idx);
  const m = full.match(/^(?:对|给)[^，；]*?(造成|回复|提供|挂上|施加|铺出|引爆|令其|交换位置|击退|拉拽|跃迁|量表|能量|冷却|节拍|反震|净化|剥离|窃取|转嫁|偷取)/);
  if (m && m.index === 0) return full.slice(m[0].length - m[1].length);
  return full;
}

export function describeBranch(branch: Pick<PolicyBranch, 'when' | 'band' | 'target' | 'shape' | 'radius' | 'length' | 'effects'>, skill: SkillDef): string {
  const effSkill = effectiveSkillForBranch(skill, branch);
  const batch = resolveBatch(effSkill);
  const segments: Array<{ subj: string; text: string; count?: number }> = [];
  for (const effect of effSkill.effects) {
    const { subj, verb } = effectSubjAndVerb(effect, effSkill, batch);
    const sentence = subj ? `${subj}${verb}` : verb;
    const prev = segments[segments.length - 1];
    if (prev && prev.subj === subj && subj) {
      prev.count = (prev.count ?? 1) + 1;
      if (prev.count === 2) prev.text += verb.startsWith('量表') ? `，并使其${verb}` : `，并${verb}`;
      else prev.text += `，同时${verb}`;
    } else {
      segments.push({ subj, text: sentence, count: 1 });
    }
  }
  let body = segments.map((item) => item.text).join('；') || '无附加效果';
  if (effSkill.spendAllEnergy) body += '；施放时耗尽自身全部能量';
  if (effSkill.clearSelfCategory) body += `；释放后解除自身「${catName(effSkill.clearSelfCategory)}」`;
  if (effSkill.resetCadence) body += '（释放后清空节拍）';
  if (effSkill.onKillReset) {
    const resetParts: string[] = [];
    if (effSkill.onKillReset.resetCd) resetParts.push('重置本技能冷却');
    if (effSkill.onKillReset.refundEnergy) resetParts.push(`返还 ${effSkill.onKillReset.refundEnergy} 点能量`);
    if (effSkill.onKillReset.refundGauge) resetParts.push(`自身量表 +${effSkill.onKillReset.refundGauge}`);
    if (effSkill.onKillReset.setCadence !== undefined) resetParts.push(`将节拍回填至 ${effSkill.onKillReset.setCadence} 层`);
    if (resetParts.length) {
      const joined = resetParts.length === 1
        ? resetParts[0]
        : `${resetParts.slice(0, -1).join('、')}并${resetParts[resetParts.length - 1]}`;
      body += `；若本次击杀敌人，立即${joined}`;
    }
  }
  const cast = (effSkill.castTime ?? 0) > 0 ? `，吟唱 ${effSkill.castTime} 拍` : '';
  const bandText = `${BAND_NAMES[assertBand(branch.band)]}档`;
  const condText = predicateText(branch.when).replace(/%$/, '% ').replace(/≥ (\d+)$/, '≥ $1 ');
  const head = isTrivialWhen(branch.when) ? bandText : `${bandText} · 当${condText}时`;
  const rangeNote = effSkill.ignoreRange ? '无视射程，' : '';
  return `${head}：${body}${cast}（${rangeNote}耗 ${effSkill.cost} 能量，冷却 ${effSkill.cd} 拍）。`;
}

const PASSIVE_TRIGGER_TEXT: Record<string, string> = {
  on_battle_start: '开局时',
  on_basic_attack: '普攻命中时',
  on_damaged: '受到敌方直接伤害时',
  on_skill_cast: '施放技能或天赋后',
  on_kill: '击杀敌人时',
};

function describePassiveSkill(skill: SkillDef): string {
  const passive = skill.passive!;
  const clauses: string[] = [];
  const stats = passive.stats;
  if (stats) {
    const parts: string[] = [];
    if (stats.maxHpBonus) parts.push(`最大生命 +${stats.maxHpBonus}`);
    if (stats.startShield && stats.startShield.amount > 0) parts.push(`开局获得 ${stats.startShield.amount} 点护盾（持续 ${stats.startShield.ticks} 拍）`);
    if (stats.startEnergy) parts.push(`开局能量 +${stats.startEnergy}`);
    if (stats.startGauge) parts.push(`开局量表 +${stats.startGauge}`);
    if (stats.rateBonus) parts.push(`每拍行动条增速 +${stats.rateBonus}`);
    if (parts.length) clauses.push(parts.join('，'));
  }
  if (passive.trigger) {
    const batch = resolveBatch(skill);
    const trigLabel = PASSIVE_TRIGGER_TEXT[passive.trigger] ?? '满足条件时';
    const cond = passive.when && !isTrivialWhen(passive.when) ? `且${predicateText(passive.when)}` : '';
    const effectParts = skill.effects.map((effect) => {
      const { subj, verb } = effectSubjAndVerb(effect, skill, batch);
      const raw = subj ? `${subj}${verb}` : verb;
      return effect.onlyIfSelfHpBelowPct !== undefined
        ? `若自身血量低于 ${effect.onlyIfSelfHpBelowPct}%，则${raw}`
        : raw;
    });
    const effText = effectParts.join('；') || '无附加效果';
    clauses.push(`${trigLabel}${cond}：${effText}`);
  }
  const tail = skill.cd > 0 ? `（冷却 ${skill.cd} 拍）` : '（全场生效）';
  return `被动 · ${clauses.join('；') || '全场生效'}${tail}。`;
}

export function describeSkill(skill: SkillDef): string {
  if (skill.passive) return describePassiveSkill(skill);
  if (skill.branches?.length) return skill.branches.map((branch) => describeBranch(branch, skill)).join(' / ');
  const band = skill.band !== undefined
    ? assertBand(skill.band)
    : policyBandValue(skill.defaultPolicy);
  return describeBranch({ when: skill.when ?? skill.defaultPolicy ?? 'always', band }, skill);
}

export function skillCardText(skill: SkillDef): string {
  if (skill.passive) return describePassiveSkill(skill).replace(/（(?:冷却 \d+ 拍|全场生效)）。$/, '。');
  const branches = policyBranchesForCard(skill);
  return branches.map((branch) => {
    const full = describeBranch(branch, skill);
    return full.replace(/（耗 \d+ 能量，冷却 \d+ 拍）。$/, '。');
  }).join(' / ');
}

function policyBranchesForCard(skill: SkillDef): Array<Pick<PolicyBranch, 'when' | 'band' | 'target' | 'shape' | 'radius' | 'length' | 'effects'>> {
  if (skill.branches?.length) return skill.branches;
  const band = skill.band !== undefined ? assertBand(skill.band) : policyBandValue(skill.defaultPolicy);
  return [{ when: skill.when ?? skill.defaultPolicy ?? 'always', band }];
}
