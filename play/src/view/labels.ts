import { DISPLACE_WINDOW } from '../sim/constants.js';
import { anySkillById, statusById } from '../sim/content/index.js';
import {
  BAND_NAMES as SIM_BAND_NAMES, describeBranch, policyBandValue,
  relatedInfoForSkill, skillCardText, statusExplainFull, type RelatedStatusInfo,
} from '../sim/describe.js';
import { policyBranches } from '../sim/policy.js';
import { maxHits, resolveBatch } from '../sim/targeting.js';
import type { Effect, SkillDef, StatusDef, TargetSpec } from '../sim/types.js';

export const BAND_NAMES = ['反制', '布设', '生产', '兑现', '基础'];

const EFFECT_NAMES: Record<string, string> = {
  damage: '伤害', displace: '位移', hex_zone: '格域', mark: '标记', mount_status: '状态',
  gauge_shift: '量表', heal: '治疗', shield: '护盾', reflect_dmg: '反震', detonate_category: '引爆',
  spread_status: '传染', amplify_stacks: '催化', self_damage: '自损', cadence_shift: '节拍', leap: '跃迁',
  cleanse: '净化', strip: '驱散', summon: '召唤', detonate_summon: '引爆召唤物', settle_bank: '贴现清算', switch_stance: '切换姿态',
  steal_buff: '窃取增益', transfer_debuff: '转嫁负面', steal_gauge: '窃取量表', steal_atk: '窃取攻击', advance_clock: '催钟',
};

export const CATEGORY_LABELS: Record<string, string> = {
  mark: '标记',
  zone: '格域',
  prey: '猎物',
  snare: '围困',
  vulnerable: '易伤',
  weaken: '虚弱',
  stun: '眩晕',
  silence: '沉默',
  untargetable: '潜行',
  disarm: '缴械',
  slow: '迟缓',
  conduit: '导雷',
  immune: '免控护膜',
  empower: '强击',
  guard: '坚壁',
  sleep: '沉睡',
  freeze_gauge: '凝滞',
  morph: '巨兽变身',
  morph_rest: '归契',
  haste: '迅捷',
  brittle: '碎甲',
  taunt: '嘲讽',
  charm: '魅惑',
  exile: '放逐',
  wound: '重伤',
  debt_bank: '期票记账',
  fatal_link: '连坐',
  stance_fury: '狂怒姿态',
  stance_calm: '静谧姿态',
  will_pact: '遗嘱契约',
  cast_tax: '违约罚单',
  seal_order: '查封令',
  death_bill: '催命账单',
  soul_link: '涓流连线',
  assist_oath: '圣歌协战',
  guard_counter: '牧羊反击',
  cover: '援护',
  undying: '锁血不死',
  dawn: '预服药',
  root: '根须',
  sewage: '污水',
  affliction: '苦难',
  breach: '破壁',
  ledger: '挂账',
  vigil: '值守',
  quarry: '围猎',
  lease: '借约',
  debt: '债约',
  ban: '禁令',
  hack: '扭曲',
  appraise: '估价',
  oath: '誓约',
  shepherd: '追偿',
  appetite: '仓位',
  parts: '零件',
  waybill: '空间锚',
};

export const STATUS_NAMES: Record<string, string> = {
  st_dawn: '预服药',
  st_root: '根须',
  st_sewage: '污水',
  st_affliction: '苦难反照',
  st_breach: '破壁',
  st_morph: '巨兽变身',
  st_will_pact: '遗嘱契约',
  st_cast_tax: '违约罚单',
  st_seal_order: '查封令',
  st_death_bill: '催命账单',
  st_assist_oath: '圣歌协战',
  st_guard_counter: '牧羊反击',
};

const CATEGORY_HINTS: Record<string, string> = {
  mark: '供标记类条件读取的类别载体',
  zone: '供格域类条件读取的类别载体',
  prey: '猎物标记类别载体（当前技能池暂无直接产出）',
  dawn: '预服药剂叠层，到期结算回复与量表',
  root: '根须叠层，按周期触发回复生命',
  sewage: '污水腐毒：每 4 拍按层持续扣血，可传染、催化翻倍或被「仓爆清算」引爆',
  affliction: '苦难叠层，受击时对攻击者反照',
  breach: '破壁类别，用于破除绝对护壁',
  snare: '围困定身：持有期间不能自主移动（外力推拉仍生效）',
  stun: '眩晕：持有期间不能自主移动，也不能普攻或施放技能',
  silence: '沉默：打断吟唱，不能施放主动技能与天赋，仍可移动与普攻',
  untargetable: '潜行：敌方单体索敌跳过自身并转火其他队友（仍受范围伤害）',
  disarm: '缴械：禁止普攻（也无法靠普攻重置天赋冷却），仍可移动与施放技能',
  slow: '迟缓：每拍行动条增速减半（向下取整），仍可移动与出手',
  conduit: '导雷：直接伤害命中时向 2 格内另 1 敌弹射 10 点导电伤害（无其他敌时对主目标追加 6 点）',
  immune: '免控护膜：抵挡并消耗下 1 次来自敌方的负面控制或减益（可防打断吟唱，可被驱散）',
  empower: '强击：持有期间造成的非反伤直接伤害提高 25%（可被驱散）',
  freeze_gauge: '凝滞：持有期间每拍行动条停止增长（能量、冷却与移动不受影响）',
  morph: '巨兽变身（不可驱散）：射程切为 1 格近战、攻击 +7、受直接伤害固定减 3；18 拍到期退回常态并归契 10 拍、回能 +2',
  morph_rest: '归契休整（不可驱散）：变身结束后持续 10 拍，期间无法再次变身',
  haste: '迅捷：每拍行动条增速 +50%（向上取整，与迟缓互抵，可被驱散）',
  brittle: '碎甲：每次受到非反伤直接伤害额外 +4 点（可被净化与免控护膜抵挡）',
  guard: '坚壁：受到的非反伤直接伤害降低 25%（含无视护盾直伤，可被驱散）',
  sleep: '沉睡：打断吟唱，禁移禁攻，受非反伤非持续直接伤害立即惊醒并额外 +12 点伤害（毒伤与反伤不惊醒）',
  taunt: '嘲讽：打断吟唱，持续期间强制锁定嘲讽者为目标且只会使用普攻',
  charm: '魅惑：打断吟唱，强制普攻最近友方（孤立时反噬 50% 攻击，不回能不重置天赋冷却）',
  exile: '放逐（不可净化/驱散）：打断吟唱，脱离战场禁移禁攻停表、不可选中且免疫伤害',
  wound: '重伤：持有期间受到的所有回血效果治疗量减半',
  debt_bank: '期票记账：记录期间承受的敌方直接伤害（默认封顶 160 点），到期按比例无视护盾清算，被净化则直接作废',
  fatal_link: '连坐：受直接伤害时，其余每名存活且带「连坐」的队友额外受到 35% 衍生传导伤害（可被净化、免控护膜可挡）',
  stance_fury: '狂怒姿态（不可驱散、与静谧互斥）：非反伤直接伤害造伤与承伤均提高 35%',
  stance_calm: '静谧姿态（不可驱散、与狂怒互斥）：受非反伤直接伤害降低 25%；由静谧切入狂怒时能量 +2、量表 +20',
  will_pact: '遗嘱契约（不可净化 / 不可驱散）：己方非召唤物英雄阵亡时，为同队存活非召唤物队友提供 24 点护盾、量表 +15 与能量 +2',
  cast_tax: '违约罚单（可被净化、免控护膜可挡）：持有者每次施放主动技能或天赋时，受 20 点无视护盾衍生伤害并量表 -15',
  seal_order: '查封令（可被净化、免控护膜可挡）：持有者每次获得有效治疗或护盾时（每拍限 1 次），受 18 点无视护盾衍生伤害并能量 -1',
  death_bill: '催命账单（可被净化、免控护膜可挡）：持有者阵亡时，炸伤周围 1 格内至多 3 名同阵营单位各 28 点，并使挂出方存活队友获 16 盾与能量 +2',
  soul_link: '涓流连线（可被驱散）：队内至少 2 名存活单位持有时，所受非反伤直接伤害按存活连线人数均分，总伤害守恒',
  assist_oath: '圣歌协战（可被驱散）：其他队友攻击敌人时追加 14 点衍生协战伤（每拍限 1 次，缴械/晕/眠停发）',
  guard_counter: '牧羊反击（可被驱散）：其他队友受敌方直伤时反击攻击者 18 点衍生伤并量表 -10（每拍限 1 次，晕/眠停发）',
  cover: '援护：所受直接伤害的 50% 转由存活的守护者代为承受',
  undying: '锁血不死：持有期间生命最低锁在 1 点、不会阵亡',
  vulnerable: '易伤：持有期间受到的非反伤伤害提高 25%',
  weaken: '虚弱：持有期间造成的非反伤伤害降低 25%',
};

const TRIGGER_LABELS: Record<string, string> = {
  on_applied: '挂载时',
  on_opportunity: '出手机会',
  on_damaged: '受伤时',
  on_tick: '周期计时',
  on_expire: '到期时',
  on_kill: '击杀时',
  on_death: '阵亡时',
  on_skill_cast: '施法时',
  on_sustain: '回血/套盾时',
  on_ally_attack: '队友攻击时',
  on_ally_damaged: '队友受击时',
};

const SHAPE_LABELS: Record<string, string> = {
  single: '单体',
  ring: '环形范围',
  line: '直线范围',
  cone: '扇面范围',
  chain: '链式弹射',
};

const STRING_WHEN_LABELS: Record<string, string> = {
  always: '恒真',
  always_in_range: '恒真（射程内）',
  peril: '自身危急或敌方蓄力',
  night_shadow: '夜晚或深夜',
  on_kill: '近期击杀窗口内',
  dead_count: '己方存在阵亡',
  distance_band: '距离落在默认档位',
  surrounded: '目标六邻域内己方达到合围数',
  enemies_clustered: '目标周围 1 格内至少有 2 名敌人',
  target_displaced: '目标近期被位移',
  facing_is: '与目标共线',
  meter_compare: '目标量表达到阈值',
  enemy_charging: '敌方正在蓄力',
  has_status: '目标带有存活状态',
  has_mark: '目标带有标记',
  has_category: '目标带有类别标记',
  hp_percent: '目标血量低于阈值档',
  phase_is: '白昼相位',
  in_zone: '目标处于己方格域内',
  not_in_zone: '目标不在己方格域内',
  has_zone: '场上存在格域',
  enemy_has_category: '敌方场上有单位带标记',
  target_selectable: '目标可被选取',
  self_has_shield: '自身拥有足够护盾',
  cadence_at: '自身节拍达到阈值',
  cadence_below: '自身节拍低于阈值',
  has_far_enemy: '存在远处敌人',
  self_energy_at: '自身能量达到阈值',
  self_energy_below: '自身能量低于阈值',
  ally_has_debuff: '有友方带负面状态',
  target_has_buff: '目标带护盾或正面增益',
  adjacent_ally_count: '自身周围 1 格内有队友',
  self_summon_below: '自身存活召唤物不足上限',
  self_summon_at: '自身存活召唤物达标',
  banked_at: '目标期票已蓄伤达标',
  enemy_energy_at: '目标能量达标',
  any_death_recent: '近期场上有英雄阵亡',
  outnumbered: '己方存活人数少于敌方',
  ally_damaged_recent: '近期有其他队友受过直接伤害',
  ally_category_count: '己方存活连线人数达标',
  chance: '概率条件恒不触发',
};

const REASON_LABELS: Record<string, string> = {
  always: '恒真条件',
  always_in_range: '恒真条件',
  all_of: '复合条件全满足',
  any_of: '复合条件满足其一',
  not: '否定条件成立',
  target_displaced: '目标近期被位移',
  target_not_displaced: '目标未被位移',
  distance_band: '距离落在档位',
  has_category: '目标带类别标记',
  missing_category: '目标缺类别标记',
  category_below: '类别层数未达上限',
  category_eq: '类别层数吻合',
  self_has_category: '自身带类别标记',
  self_category_below: '自身类别层数不足',
  self_category_eq: '自身类别层数吻合',
  self_hp_below: '自身血量偏低',
  ally_hp_below: '友方血量偏低',
  has_ally_category: '友方带类别标记',
  ally_missing_category: '友方缺类别标记',
  peril: '危急或敌方蓄力',
  night_shadow: '夜晚/深夜',
  on_kill: '近期击杀',
  dead_count: '己方有减员',
  surrounded: '目标被合围',
  enemies_clustered: '敌方邻格扎堆',
  facing_is: '与目标共线',
  meter_compare: '目标量表达标',
  enemy_charging: '敌方正在蓄力',
  has_status: '目标带状态',
  has_mark: '目标带标记',
  hp_percent: '目标血量偏低',
  phase_is: '白昼相位',
  in_zone: '目标处于己方格域',
  not_in_zone: '目标不在己方格域内',
  has_zone: '场上存在格域',
  enemy_has_category: '敌方场上有单位带标记',
  self_has_shield: '自身护盾达标',
  cadence_at: '自身节拍达标',
  cadence_below: '自身节拍未满',
  has_far_enemy: '存在远处敌人',
  self_energy_at: '自身能量达标',
  self_energy_below: '自身能量低于阈值',
  ally_has_debuff: '有友方带负面状态',
  target_has_buff: '目标带护盾或正面增益',
  adjacent_ally_count: '自身周围 1 格内有队友',
  self_summon_below: '自身存活召唤物不足上限',
  self_summon_at: '自身存活召唤物达标',
  banked_at: '目标期票已蓄伤达标',
  enemy_energy_at: '目标能量达标',
  any_death_recent: '近期场上有英雄阵亡',
  outnumbered: '己方存活人数少于敌方',
  ally_damaged_recent: '近期有其他队友受过直接伤害',
  ally_category_count: '己方存活连线人数达标',
};

export function bandLabel(skill: SkillDef): string {
  if (skill.passive) return '被动';
  const band = skill.band ?? policyBandValue(skill.defaultPolicy);
  return `${SIM_BAND_NAMES[band]}档`;
}

const hasCjk = (text: string): boolean => /[\u3400-\u9fff]/.test(text);

export function categoryLabel(category: string | undefined): string {
  if (!category) return '标记';
  return CATEGORY_LABELS[category] ?? (hasCjk(category) ? category : '标记');
}

export function categoryHint(category: string | undefined): string {
  if (!category) return '供条件读取的类别标记';
  return CATEGORY_HINTS[category] ?? `供「${categoryLabel(category)}」相关条件读取的类别标记`;
}

export function statusName(statusId: string | undefined): string {
  if (!statusId) return '状态';
  if (STATUS_NAMES[statusId]) return STATUS_NAMES[statusId];
  const def = statusById(statusId);
  return def ? `${categoryLabel(def.category)}标记` : '特殊状态';
}

export function skillDisplayName(skillId: string | null | undefined): string {
  if (!skillId) return '普攻';
  try {
    const skill = anySkillById(skillId);
    return skill.name ?? skill.displayName ?? '技能';
  } catch {
    return '技能';
  }
}

export function triggerLabel(trigger: string, interval?: number): string {
  const base = TRIGGER_LABELS[trigger] ?? '特定时机';
  if (trigger === 'on_tick') return `每 ${interval ?? 1} 拍触发一次`;
  return base;
}

export function stackPolicyLabel(policy: string): string {
  if (policy === 'refresh') return '刷新持续并叠层';
  if (policy === 'independent') return '独立叠层、满额续期';
  return '常规叠层';
}

export function shapeLabel(shape: string | undefined): string {
  return SHAPE_LABELS[shape ?? 'single'] ?? '目标范围';
}

export function sideLabel(side: string | undefined): string {
  if (side === 'ally') return '友方';
  if (side === 'self') return '自身';
  return '敌方';
}

export function pickLabel(pick: string | undefined): string {
  if (pick === 'nearest') return '最近的 ';
  if (pick === 'farthest') return '最远的 ';
  if (pick === 'lowest_hp_percent') return '血量比例最低的 ';
  if (pick === 'highest_hp_percent') return '血量比例最高的 ';
  if (pick === 'debuffed_first') return '优先带负面的低血量 ';
  return '';
}

export function targetText(target?: TargetSpec | null, shape?: string, radius?: number): string {
  if (!target) return '目标单位';
  if (target.side === 'self') return '自身';
  const limit = Math.max(1, target.limit || 1);
  const countText = limit > 1 ? `至多 ${limit} 名` : '1 名';
  const areaN = target.area?.n ?? 0;
  let scope = '';
  if (areaN > 0 && areaN < 99) scope = `${target.area?.center === 'self' ? '自身' : '目标'}周围 ${areaN} 格内的`;
  else if (shape === 'ring') scope = `目标周围 ${radius && radius > 0 ? radius : 1} 环内的`;
  else if (shape === 'line') scope = '共线方向上的';
  else if (shape === 'cone') scope = `目标及身后 ${radius && radius > 0 ? radius : 2} 格扇面内的`;
  else if (shape === 'chain') scope = `从目标起 ${radius && radius > 0 ? radius : 2} 格链式弹射的`;
  return `${scope}${pickLabel(target.pick)}${sideLabel(target.side)} ${countText}`;
}

export function predicateSummary(when: SkillDef['when']): string {
  if (!when) return '';
  if (typeof when === 'string') return STRING_WHEN_LABELS[when] ?? (hasCjk(when) ? when : '满足条件');
  const cat = categoryLabel(when.category);
  switch (when.type) {
    case 'always':
    case 'always_in_range': return '恒真';
    case 'all_of': return (when.conditions ?? []).map(predicateSummary).filter(Boolean).join(' 且 ');
    case 'any_of': return (when.conditions ?? []).map(predicateSummary).filter(Boolean).join(' 或 ');
    case 'not': {
      if (when.condition?.type === 'has_zone') {
        const inner = when.condition;
        const sideText = inner.zoneSide === 'enemy' ? '敌方' : inner.zoneSide === 'any' ? '' : '己方';
        const kindText = inner.zoneKind === 'beacon' ? '日耀格域' : inner.zoneKind === 'hazard' ? '灼蚀格域' : inner.zoneKind === 'sanctuary' ? '庇护格域' : inner.zoneKind === 'wall' ? '阻挡地形' : inner.zoneKind === 'totem' ? '磁塔图腾' : inner.zoneKind === 'hunt' ? '猎场格域' : '格域';
        return inner.nearTarget ? `目标周围 1 格内没有${sideText}${kindText}` : `场上不存在${sideText}${kindText}`;
      }
      if (when.condition?.type === 'enemy_has_category') {
        return `敌方场上没有单位带有「${categoryLabel(when.condition.category)}」`;
      }
      return `非（${predicateSummary(when.condition ?? { type: 'always' })}）`;
    }
    case 'has_zone': {
      const sideText = when.zoneSide === 'enemy' ? '敌方' : when.zoneSide === 'any' ? '' : '己方';
      const kindText = when.zoneKind === 'beacon' ? '日耀格域' : when.zoneKind === 'hazard' ? '灼蚀格域' : when.zoneKind === 'sanctuary' ? '庇护格域' : when.zoneKind === 'wall' ? '阻挡地形' : when.zoneKind === 'totem' ? '磁塔图腾' : when.zoneKind === 'hunt' ? '猎场格域' : '格域';
      return when.nearTarget ? `目标周围 1 格内存在${sideText}${kindText}` : `场上存在${sideText}${kindText}`;
    }
    case 'enemy_has_category': return `敌方场上有单位带有「${categoryLabel(when.category)}」`;
    case 'target_displaced': return `目标近 ${when.window ?? DISPLACE_WINDOW} 拍被位移`;
    case 'target_not_displaced': return `目标近 ${when.window ?? DISPLACE_WINDOW} 拍未被位移`;
    case 'distance_band': return `与目标格距 ${when.min ?? 0}–${when.max ?? '∞'}`;
    case 'self_hp_below': return `自身血量低于 ${when.pct ?? ''}%`;
    case 'ally_hp_below': return `有友方血量低于 ${when.pct ?? ''}%`;
    case 'has_category': return (when.minStacks ?? 1) > 1 ? `目标「${cat}」至少 ${when.minStacks} 层` : `目标带有「${cat}」`;
    case 'missing_category': return `目标缺少「${cat}」`;
    case 'category_below': return `目标「${cat}」少于 ${when.maxStacks ?? 1} 层`;
    case 'category_eq': return `目标「${cat}」恰好 ${when.stacks ?? 0} 层`;
    case 'self_has_category': return `自身「${cat}」至少 ${when.minStacks ?? 1} 层`;
    case 'self_category_below': return `自身「${cat}」少于 ${when.maxStacks ?? 1} 层`;
    case 'self_category_eq': return `自身「${cat}」恰好 ${when.stacks ?? 0} 层`;
    case 'has_ally_category': return `有友方带有「${cat}」`;
    case 'ally_missing_category': return `有友方缺少「${cat}」`;
    case 'self_has_shield': return (when.min ?? 1) > 1 ? `自身护盾至少 ${when.min} 点` : '自身拥有护盾';
    case 'cadence_at': return `自身节拍达到 ${when.min ?? 3} 层`;
    case 'cadence_below': return `自身节拍低于 ${when.max ?? 2} 层`;
    case 'has_far_enemy': return `存在相隔至少 ${when.min ?? 2} 格的敌人`;
    case 'self_energy_at': return `自身能量达到 ${when.min ?? 8} 点`;
    case 'self_energy_below': return `自身能量低于 ${when.max ?? 8} 点`;
    case 'ally_has_debuff': return '有友方带负面状态';
    case 'target_has_buff': return '目标带护盾或正面增益';
    case 'adjacent_ally_count': return `自身周围 1 格内至少有 ${when.min ?? 1} 名队友`;
    case 'self_summon_below': return `自身存活召唤物少于 ${when.max ?? 2} 台`;
    case 'self_summon_at': return `自身存活召唤物不少于 ${when.min ?? 1} 台`;
    case 'banked_at': return `目标「期票记账」已蓄伤达到 ${when.min ?? 20} 点`;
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
    case 'meter_compare': return `目标量表达到 ${when.value ?? (when.tier === 'common' ? 30 : when.tier === 'rare' ? 55 : 40)} 点阈值`;
    case 'hp_percent': return `目标生命比例低于 ${when.pct ?? (when.tier === 'common' ? 65 : when.tier === 'rare' ? 35 : 50)}%`;
    case 'target_selectable': return '目标可被选取';
    case 'on_kill': return `近 ${when.window ?? 3} 拍内击杀过敌人`;
    case 'enemies_clustered': return `目标周围 1 格内至少有 ${when.min ?? 2} 名敌人`;
    case 'in_range': return '目标在攻击距离内';
    case 'chance': return '概率条件不启用';
    default: return STRING_WHEN_LABELS[when.type] ?? '满足条件';
  }
}

export function reasonLabel(reason?: string | null): string {
  if (!reason) return '';
  if (hasCjk(reason)) return reason;
  if (REASON_LABELS[reason]) return REASON_LABELS[reason];
  if (STRING_WHEN_LABELS[reason]) return STRING_WHEN_LABELS[reason];
  return '条件触发';
}

export function endReasonLabel(reason?: string | null): string {
  if (!reason || reason === 'none') return '战斗结束';
  if (reason === 'clear') return '一方全灭';
  if (reason === 'timeout') return '超时按总生命判定';
  if (hasCjk(reason)) return reason;
  return '战斗结束';
}

function effectScopeSuffix(effect: Effect): string {
  if (effect.onSelf) return '（作用于自身）';
  if (effect.onAttacker) return '（作用于攻击者）';
  if (effect.onLowestAlly) return '（作用于己方血量最低者）';
  if (effect.onOwnSummons) return '（作用于自身全部存活召唤物）';
  if (effect.onLowestOtherAlly) return '（作用于血量比例最低的其他队友）';
  if (effect.onSymmetricEnemy) return '（作用于棋盘对称位最近的敌方英雄）';
  if (effect.target || effect.shape) return `（命中改为${targetText(effect.target, effect.shape)}）`;
  return '';
}

export function skillEffectSummary(effect: Effect, skill?: SkillDef | null): string {
  let text: string;
  switch (effect.type) {
    case 'damage': {
      const raw = effect.dmg ?? skill?.dmg;
      const per = skill && raw !== undefined ? (raw <= 0 ? 0 : Math.max(1, Math.round(raw / maxHits(resolveBatch(skill))))) : raw;
      text = per === undefined ? `基础${effect.pierceShield ? '无视护盾' : '攻击'}伤害` : `每名命中目标受到 ${per} 点${effect.pierceShield ? '无视护盾' : ''}伤害`;
      const extras: string[] = [];
      if (effect.bonusIfIsolated) extras.push(`目标周围 1 格内无其他友军时额外 +${effect.bonusIfIsolated}`);
      if (effect.bonusIfCategory) extras.push(`目标带「${categoryLabel(effect.bonusIfCategory)}」时额外 +${effect.bonusDmg ?? 0}`);
      if (effect.perSelfStack) extras.push(`自身每层「${categoryLabel(effect.perSelfStack.category)}」额外 +${effect.perSelfStack.bonus}`);
      if (effect.perSelfShieldPct) extras.push(`外加自身当前护盾 ${effect.perSelfShieldPct}% 的伤害`);
      if (effect.perMissingHpPct) extras.push(`外加自身已损失生命 ${effect.perMissingHpPct}% 的伤害`);
      if (effect.perSpentEnergyDmg) extras.push(`每消耗 1 点能量额外 +${effect.perSpentEnergyDmg}`);
      if (effect.perSelfSummonDmg) extras.push(`自身每有 1 台存活召唤物额外 +${effect.perSelfSummonDmg}`);
      if (extras.length) text += `（${extras.join('；')}）`;
      break;
    }
    case 'displace': {
      const dir = effect.dir === 'pull' ? '拉拽' : effect.dir === 'swap' ? '交换位置' : '击退';
      const slam = effect.wallSlam
        ? `（受阻壁咚：追加 ${effect.wallSlam.dmg} 伤害${effect.wallSlam.stunTicks ? `与 ${effect.wallSlam.stunTicks} 拍眩晕` : ''}${effect.wallSlam.markCategory ? `并附加「${categoryLabel(effect.wallSlam.markCategory)}」` : ''}）`
        : '';
      text = dir === '交换位置' ? '与目标交换位置' : `${dir} ${effect.n ?? 1} 格${slam}`;
      break;
    }
    case 'mount_status':
      text = `附加「${statusName(effect.statusId)}」`;
      break;
    case 'mark': {
      const note = effect.category === 'snare'
        ? '（持有期间不能自主移动）'
        : effect.category === 'stun'
          ? '（不能移动也不能出手）'
          : effect.category === 'silence'
            ? '（打断吟唱，不能施放技能与天赋，仍可移动与普攻）'
            : effect.category === 'untargetable'
              ? '（敌方单体索敌跳过自身并转火其他队友，仍受范围伤害）'
              : effect.category === 'disarm'
                ? '（禁止普攻，仍可移动与施放技能）'
                : effect.category === 'slow'
                  ? '（每拍行动条增速减半，不封移动与出手）'
                  : effect.category === 'conduit'
                    ? '（直接伤害命中时向 2 格内另 1 敌弹射 10 点导电伤害，无其他敌时追击 6 点）'
                    : effect.category === 'weaken'
                    ? '（造成的非反伤伤害降低 25%）'
                    : effect.category === 'taunt'
            ? '（打断吟唱，强制锁目标且只用普攻）'
            : effect.category === 'charm'
              ? '（打断吟唱，强制普攻最近友方；孤立时反噬 50% 攻击）'
            : effect.category === 'exile'
              ? '（不可净化/驱散，脱离战场禁移禁攻停表、不可选中且免疫伤害）'
            : effect.category === 'wound'
              ? '（治疗量减半）'
              : effect.category === 'cover'
                ? '（所受直接伤害的 50% 转由守护者代为承受）'
                : effect.category === 'undying'
                  ? '（生命最低锁在 1 点、不会阵亡）'
                  : effect.category === 'haste'
                    ? '（每拍行动条增速 +50%）'
                    : effect.category === 'brittle'
                      ? '（每次受到非反伤直接伤害额外 +4 点）'
                      : effect.category === 'guard'
                        ? '（受到的非反伤直接伤害降低 25%）'
                        : effect.category === 'sleep'
                          ? '（打断吟唱，禁移禁攻，受直接伤害惊醒并额外 +12 伤害）'
                          : effect.category === 'fatal_link'
                            ? '（受直接伤害时向其他连坐队友各传导 35% 衍生伤害）'
                            : '';
      text = `施加「${categoryLabel(effect.category ?? 'mark')}」标记（持续 ${effect.ticks ?? 1} 拍）${note}`;
      break;
    }
    case 'hex_zone': {
      const zName = effect.zoneKind === 'beacon' ? '日耀格域' : effect.zoneKind === 'hazard' ? '灼蚀格域' : effect.zoneKind === 'sanctuary' ? '庇护格域' : effect.zoneKind === 'wall' ? '阻挡地形' : effect.zoneKind === 'totem' ? '磁塔图腾' : '猎场格域';
      if (effect.placement === 'behind_target') {
        text = `在目标身后空位筑起${zName}（持续 ${effect.ticks ?? 1} 拍，阻挡移动与位移）`;
      } else if (effect.placement === 'near_target') {
        text = `在目标身旁空位架设${zName}（持续 ${effect.ticks ?? 1} 拍，阻挡移动并每 ${effect.interval ?? 4} 拍拉拽脉冲）`;
      } else {
        text = `在${(effect.radius ?? 0) >= 1 ? '目标周围 1 环' : '目标格'}铺出${zName}（持续 ${effect.ticks ?? 1} 拍）`;
      }
      break;
    }
    case 'gauge_shift': {
      const parts: string[] = [];
      if ((effect.gauge ?? 0) !== 0 || (!effect.energy && !effect.cd)) parts.push(`量表 ${(effect.gauge ?? 0) >= 0 ? '+' : ''}${effect.gauge ?? 0}`);
      if (effect.energy) parts.push(`能量 ${effect.energy > 0 ? '+' : ''}${effect.energy}`);
      if (effect.cd) parts.push(`冷却 ${effect.cd > 0 ? '+' : ''}${effect.cd}`);
      text = parts.join('，');
      break;
    }
    case 'cadence_shift': {
      const amt = effect.amount ?? 0;
      text = `节拍 ${amt >= 0 ? '+' : ''}${amt}`;
      break;
    }
    case 'leap':
      text = '跃迁至目标身旁并切换锁定';
      break;
    case 'heal':
      text = `治疗 ${effect.amount ?? effect.dmg ?? 0}`;
      break;
    case 'self_damage':
      text = `自身扣除 ${effect.amount ?? 0} 点生命（保底留 1 点）`;
      break;
    case 'shield':
      text = `护盾 ${effect.amount ?? 0}（持续 ${effect.ticks ?? 8} 拍）`;
      break;
    case 'reflect_dmg':
      text = `反震 ${effect.amount ?? effect.dmg ?? 0} 伤害`;
      break;
    case 'detonate_category':
      text = `引爆「${categoryLabel(effect.category)}」（基础 ${effect.baseDmg ?? 0} + 每层 ${effect.perStackDmg ?? 0} 伤害）`;
      break;
    case 'summon':
      text = `召唤 1 具「提线秘偶」（至多同时 ${effect.maxActive ?? 2} 具，持续 ${effect.duration ?? 26} 拍）`;
      break;
    case 'detonate_summon':
      text = `引爆最早的 1 台己方召唤物，对其周围 ${effect.radius ?? 1} 格内至多 ${effect.limit ?? 3} 名敌人造成 ${effect.dmg ?? 0} 点伤害${effect.markCategory ? `并施加「${categoryLabel(effect.markCategory)}」${effect.markTicks ?? 6} 拍` : ''}`;
      break;
    case 'spread_status': {
      const cats = (effect.categories?.length ? effect.categories : (effect.category ? [effect.category] : []))
        .map((c) => `「${categoryLabel(c)}」`).join('');
      text = `将目标身上的${cats}传染给周围 ${effect.radius ?? 1} 格内至多 ${effect.limit ?? 2} 名其他敌人（各叠加 1 层）`;
      break;
    }
    case 'amplify_stacks': {
      const mult = effect.multiplier ?? 2;
      text = `令「${categoryLabel(effect.category)}」层数${mult === 2 ? '翻倍' : `乘以 ${mult}`}并刷新持续时间`;
      break;
    }
    case 'cleanse':
      text = `净化至多 ${effect.count ?? 1} 个负面状态${effect.healPerCleanse ? `（每净化 1 个回 ${effect.healPerCleanse} 血）` : ''}`;
      break;
    case 'strip':
      text = `剥离${effect.stripShield ? '护盾与' : ''}正面增益至多 ${effect.count ?? 1} 项${effect.baseDmg ? `并造成 ${effect.baseDmg} 伤` : ''}`;
      break;
    case 'steal_buff':
      text = `窃取${effect.stealShield ? '护盾或' : ''}正面增益至多 ${effect.count ?? 1} 项`;
      break;
    case 'transfer_debuff':
      text = `转嫁自身至多 ${effect.count ?? 1} 个负面状态${effect.fallbackCategory ? `（无负面时改挂「${categoryLabel(effect.fallbackCategory)}」${effect.fallbackTicks ?? 6} 拍）` : ''}`;
      break;
    case 'steal_gauge':
      text = effect.pct !== undefined
        ? `窃取 ${effect.pct}% 量表（${effect.minAmount ?? 0}–${effect.maxAmount ?? 75} 点）`
        : `窃取 ${effect.amount ?? 0} 点量表`;
      break;
    case 'steal_atk':
      text = `窃取 ${effect.amount ?? 0} 点攻击（${effect.ticks ?? 14} 拍${effect.cap !== undefined ? `，上限 +${effect.cap}` : ''}）`;
      break;
    case 'switch_stance':
      text = `切换至「${effect.stance === 'fury' ? '狂怒姿态' : '静谧姿态'}」`;
      break;
    case 'advance_clock':
      text = `将昼夜时钟单向快进 ${effect.amount ?? 50} 拍`;
      break;
    default:
      text = EFFECT_NAMES[effect.type] ?? '技能效果';
  }
  return `${text}${effectScopeSuffix(effect)}`;
}

export function statusEffectSummary(effect: Effect): string {
  const stacksText = '×层数';
  const onAttacker = Boolean(effect.onAttacker);
  if (effect.type === 'heal') {
    return `${onAttacker ? '攻击者' : '持有者'}回复生命 ${effect.amount ?? 0}${stacksText}`;
  }
  if (effect.type === 'gauge_shift') {
    const value = effect.gauge ?? 0;
    return `${onAttacker ? '攻击者' : '持有者'}量表 ${value >= 0 ? '+' : ''}${value}${stacksText}`;
  }
  if (effect.type === 'reflect_dmg') {
    return `${onAttacker ? '攻击者' : '持有者'}受到反伤 ${effect.amount ?? 0}${stacksText}`;
  }
  return skillEffectSummary(effect);
}

const DESCRIBE_PHRASES: Array<[string, string]> = [
  ['StatusDef.trigger=on_expire', '到期触发'],
  ['StatusDef.trigger=on_damaged', '受击触发'],
  ['StatusDef.trigger=on_tick', '周期触发'],
  ['StatusDef', '状态定义'],
  ['ledger 标记', '挂账标记'],
  ['vigil 标记', '值守标记'],
  ['quarry 标记', '围猎标记'],
  ['lease 借约', '借约'],
  ['debt 借约', '债务借约'],
  ['ban 禁令', '禁令'],
  ['hack 标记', '扭曲标记'],
  ['appraise 标记', '估价标记'],
  ['oath 誓约标记', '誓约标记'],
  ['shepherd 追偿标记', '追偿标记'],
  ['appetite 欲望仓位', '欲望仓位'],
  ['affliction 苦难标记', '苦难标记'],
  ['dawn 预服标记', '预服标记'],
  ['root 成长标记', '根须成长标记'],
  ['正午 day', '正午（白昼）'],
  ['prerequisite=null', '无前置'],
  ['Setup', '战前配置'],
  ['maxStacks', '层数上限'],
  ['stackPolicy', '叠层方式'],
  ['effects[]', '效果项'],
  ['slotOrder', '槽位顺序'],
];

function replaceWordAll(text: string, word: string, replacement: string): string {
  return text.replace(new RegExp(`\\b${word}\\b`, 'g'), replacement);
}

export function localizeDescribe(text: string): string {
  let out = text;
  for (const [from, to] of DESCRIBE_PHRASES) out = out.split(from).join(to);
  out = replaceWordAll(out, 'effects', '效果');
  out = replaceWordAll(out, 'damage', '伤害');
  out = replaceWordAll(out, 'cube', '立方坐标');
  out = replaceWordAll(out, 'day', '白昼');
  out = replaceWordAll(out, 'HP', '生命');
  for (const tier of ['t1', 't2', 't3', 't4']) {
    out = replaceWordAll(out, tier, `天赋${tier.slice(1)}`);
  }
  for (const [key, label] of Object.entries(CATEGORY_LABELS)) {
    out = replaceWordAll(out, key, label);
  }
  return out;
}

export function skillSummary(skill: SkillDef): string {
  return skillCardText(skill);
}

export function relatedStatuses(skill: SkillDef): RelatedStatusInfo[] {
  return relatedInfoForSkill(skill);
}

export function statusFullText(status: StatusDef): string {
  return statusExplainFull(status, statusName(status.id));
}
