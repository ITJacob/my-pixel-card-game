import {
  ENEMY_SKILL_LIST, MVP_HEROES, STATUS_LIST,
} from '../sim/content/index.js';
import { PLAYABLE_CATALOG } from '../run/catalog.js';
import { BUFF_SET, DEBUFF_SET } from '../sim/targeting.js';
import type {
  Effect, Predicate, SkillDef, StatusDef, ZoneKind,
} from '../sim/types.js';
import {
  categoryLabel, stackPolicyLabel, statusFullText, statusName,
} from './labels.js';

export type StatusCodexGroup = 'autonomous' | 'buff' | 'control' | 'debuff' | 'special';

export const STATUS_CODEX_GROUP_LABELS: Record<StatusCodexGroup, string> = {
  autonomous: '自治状态',
  buff: '正面增益',
  control: '控制',
  debuff: '减益',
  special: '特殊标记',
};

export interface CodexStatusEntry {
  id: string;
  category: string;
  name: string;
  group: StatusCodexGroup;
  groupLabel: string;
  isAutonomous: boolean;
  stackText: string;
  durationText: string;
  dispelText: string;
  summary: string;
  detail: string;
  producedBy: string[];
  readBy: string[];
}

export interface CodexZoneEntry {
  kind: ZoneKind;
  name: string;
  implemented: boolean;
  statusLabel: string;
  boardLabel: string;
  signalMatchText: string;
  summary: string;
  detail: string;
  producedBy: string[];
  readBy: string[];
}

interface RuleStatusTemplate {
  id: string;
  category: string;
  name: string;
  group: Exclude<StatusCodexGroup, 'autonomous'>;
  stackText: string;
  durationText: string;
  dispelText: string;
  summary: string;
  detail: string;
}

const RULE_STATUS_TEMPLATES: readonly RuleStatusTemplate[] = [
  // 正面增益（8 项）
  {
    id: 'rule_shield',
    category: 'shield',
    name: '护盾',
    group: 'buff',
    stackText: '可多段叠加',
    durationText: '依技能设定（常为 6–8 拍）',
    dispelText: '可被驱散',
    summary: '受到非穿盾伤害时优先消耗护盾值，到期后未耗尽部分消散。',
    detail: '临时生命缓冲层：受到伤害时先扣护盾再扣生命，无视护盾的攻击可直接穿透；多份护盾各自计时并按顺序吸收，可被驱散类技能剥离。带破盾反炸词条的爆裂护盾仅在被伤害击破（盾值归零）时反震周围敌人（自然到期、驱散剥盾或无视护盾跳过均不触发）。',
  },
  {
    id: 'rule_immune',
    category: 'immune',
    name: '免控护膜',
    group: 'buff',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '可被驱散',
    summary: '抵挡并消耗下 1 次来自敌方的控制或减益，同时可防打断吟唱。',
    detail: '一次性防护增益：持有期间遭遇敌方施加的控制或减益时自动抵消并消耗本护膜，能保护正在吟唱的技能免遭控制打断；可被驱散类技能提前剥离。',
  },
  {
    id: 'rule_empower',
    category: 'empower',
    name: '强击',
    group: 'buff',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '可被驱散',
    summary: '持有期间造成的非反伤直接伤害提高 25%。',
    detail: '通用输出增益：强化自身普攻与主动技能造成的非反伤直接伤害（+25%），对反伤与持续毒伤不生效；可被驱散类技能剥离。',
  },
  {
    id: 'rule_guard',
    category: 'guard',
    name: '坚壁',
    group: 'buff',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '可被驱散',
    summary: '持有期间受到的非反伤直接伤害降低 25%（连无视护盾伤害也照常减免）。',
    detail: '通用百分比减伤增益：削弱自身承受的普攻、技能与无视护盾直接伤害（-25%，四舍五入保底 1 点），与护盾和固定格挡互补；不减持续毒伤与反伤，可被驱散。',
  },
  {
    id: 'rule_haste',
    category: 'haste',
    name: '迅捷',
    group: 'buff',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '可被驱散',
    summary: '每拍行动条增速提高 50%（向上取整），与迟缓互相抵消。',
    detail: '节奏加速增益：每拍行动量表增长按 1.5 倍向上取整计算；若同时处于迟缓状态则两者效果互抵，可被驱散类技能剥离。',
  },
  {
    id: 'rule_conduit',
    category: 'conduit',
    name: '导雷',
    group: 'buff',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '可被驱散',
    summary: '直接伤害命中时向周围 2 格内另 1 名敌人弹射 10 点导电伤害。',
    detail: '附魔弹射增益：持有者每次造成直接伤害命中敌人时，向目标周围 2 格内的另 1 名敌人弹射 10 点导电伤害；若附近无其他敌人，则对主目标追加 6 点伤害。',
  },
  {
    id: 'rule_cover',
    category: 'cover',
    name: '援护',
    group: 'buff',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '可被驱散',
    summary: '受到直接伤害的 50% 转由存活的援护者代为承受。',
    detail: '分担承伤增益：持有者受到直接伤害时，其中一半伤害转移给存活的施加者，并可正常触发援护者自身的反震状态；援护者阵亡后分担失效。',
  },
  {
    id: 'rule_undying',
    category: 'undying',
    name: '锁血不死',
    group: 'buff',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '可被驱散',
    summary: '持有期间生命值最低锁在 1 点，不会在持续期内阵亡。',
    detail: '保命极限增益：持续期间任何伤害都不会令持有者生命降到 1 点以下，但仍可被驱散类技能剥离，到期后需及时回复或套盾防止收割。',
  },
  {
    id: 'rule_untargetable',
    category: 'untargetable',
    name: '潜行',
    group: 'buff',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '可被驱散',
    summary: '敌方单体索敌跳过自身并转火队友，同时作废锁定自身的吟唱。',
    detail: '规避索敌增益：只要己方仍有其他可被选中的队友，敌方单体索敌将跳过潜行者并令锁定自身的敌方吟唱失效；范围伤害仍会命中潜行者，可被驱散。',
  },

  // 控制（7 项）
  {
    id: 'rule_stun',
    category: 'stun',
    name: '眩晕',
    group: 'control',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '可被净化 · 免控护膜可挡',
    summary: '打断吟唱，持有期间不能自主移动、普攻或施放技能。',
    detail: '强力硬控：施加瞬间打断目标正在进行的吟唱，持续期间完全封锁自主移动与一切出手（仍会被外力推拉位移）；可被净化清除或被免控护膜抵挡。',
  },
  {
    id: 'rule_sleep',
    category: 'sleep',
    name: '沉睡',
    group: 'control',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '可被净化 · 免控护膜可挡',
    summary: '打断吟唱，禁移禁攻；受非反伤非持续直接伤害立即惊醒并额外 +12 伤害。',
    detail: '特殊软硬控：施加瞬间打断吟唱，持续期内禁止自主移动、普攻与施法（仍可被外力推拉）；一旦受到非反伤非持续直接伤害便立刻惊醒并附加 12 点额外伤害，持续毒伤与反伤不会打醒；可被净化或被免控护膜抵挡。',
  },
  {
    id: 'rule_taunt',
    category: 'taunt',
    name: '嘲讽',
    group: 'control',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '可被净化 · 免控护膜可挡',
    summary: '打断吟唱，强制锁定嘲讽者为目标且持续期间只会使用普攻。',
    detail: '仇恨控制：施加瞬间打断目标吟唱，迫使其在持续期内锁定存活的嘲讽者并封锁主动技能与天赋、仅能普攻；嘲讽者阵亡后提前失效，可被净化。',
  },
  {
    id: 'rule_charm',
    category: 'charm',
    name: '魅惑',
    group: 'control',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '可被净化 · 免控护膜可挡',
    summary: '打断吟唱，强制普攻最近存活友方（孤立时反噬自身 50% 攻击力）。',
    detail: '倒戈控制：施加瞬间打断目标吟唱，持续期间禁用技能并强制以普攻打击最近存活队友（不改变阵营归属；衍生伤不触发反伤/连线递归，也不回能、不重置天赋冷却）。无其他存活队友时改为反噬自身 50% 攻击力（向下取整保底 1 点）。缴械期间无法出手，可被净化或免控护膜抵挡。',
  },
  {
    id: 'rule_exile',
    category: 'exile',
    name: '放逐',
    group: 'control',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '不可净化 · 不可驱散',
    summary: '打断吟唱，脱离战场相位：禁移禁攻停表、不可被选中且免疫一切伤害。',
    detail: '相位隔离控制：施加瞬间打断目标吟唱，持续期间脱离战场相位——不能自主移动或出手、行动条停止增长、敌我双方单体与范围技能均自动跳过该单位，同时免疫一切伤害。放逐期间仍计为存活（不会提前结束战斗），到期原地回归战场。',
  },
  {
    id: 'rule_silence',
    category: 'silence',
    name: '沉默',
    group: 'control',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '可被净化 · 免控护膜可挡',
    summary: '打断吟唱，不能施放主动技能与天赋，仍可移动与普攻。',
    detail: '法术封锁控制：施加瞬间打断目标吟唱，持有期间禁止施放主动技能与独立天赋，但不影响走位与普攻；可被净化清除或被免控护膜抵挡。',
  },
  {
    id: 'rule_disarm',
    category: 'disarm',
    name: '缴械',
    group: 'control',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '可被净化 · 免控护膜可挡',
    summary: '禁止普攻（也无法靠普攻重置天赋冷却），仍可移动与施法。',
    detail: '武器封锁控制：持有期间无法发动普通攻击，从而阻断依赖普攻触发的节奏与天赋冷却回复；移动与主动技能仍可正常使用，可被净化。',
  },
  {
    id: 'rule_snare',
    category: 'snare',
    name: '围困',
    group: 'control',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '可被净化 · 免控护膜可挡',
    summary: '持有期间不能自主移动，仍可原地出手，外力推拉依然生效。',
    detail: '定身控制：锁住目标自主走位能力，常与猎场格域、壁咚或追伤效果联动；不影响原地普攻与施法，也不会阻止击退或拉拽等强制位移。',
  },
  {
    id: 'rule_freeze_gauge',
    category: 'freeze_gauge',
    name: '凝滞',
    group: 'control',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '可被净化 · 免控护膜可挡',
    summary: '持有期间每拍行动条停止增长，不封锁能量、冷却与移动。',
    detail: '时序冻结控制：令目标行动量表在持续期内完全停表，推迟其下一次出手机会；能量自然恢复、技能冷却递减与走位不受影响，可被净化。',
  },
  {
    id: 'rule_slow',
    category: 'slow',
    name: '迟缓',
    group: 'control',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '可被净化 · 免控护膜可挡',
    summary: '每拍行动条增速减半（向下取整），仍可正常移动与出手。',
    detail: '节奏减速控制：每拍行动量表增长速度减半（向下取整），不封锁任何动作类型；若目标同时持有迅捷则两者效果互抵，可被净化清除。',
  },

  // 减益（4 项）
  {
    id: 'rule_vulnerable',
    category: 'vulnerable',
    name: '易伤',
    group: 'debuff',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '可被净化 · 免控护膜可挡',
    summary: '持有期间受到的非反伤伤害提高 25%。',
    detail: '百分比增伤减益：放大目标承受的直接与技能伤害（反伤除外，提高 25%），适合配合多段或范围爆发收割；可被净化清除或被免控护膜抵挡。',
  },
  {
    id: 'rule_brittle',
    category: 'brittle',
    name: '碎甲',
    group: 'debuff',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '可被净化 · 免控护膜可挡',
    summary: '每次受到非反伤直接伤害额外增加 4 点固定伤害。',
    detail: '固定值破甲减益：每次承受非反伤直接伤害时固定额外 +4 点，对高频普攻与多单位围攻收益极高；可与巨兽变身的固定减 3 相互抵算，可被净化。',
  },
  {
    id: 'rule_weaken',
    category: 'weaken',
    name: '虚弱',
    group: 'debuff',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '可被净化 · 免控护膜可挡',
    summary: '持有期间造成的非反伤伤害降低 25%。',
    detail: '输出压制减益：削弱目标普攻与主动技能造成的非反伤伤害（降低 25%），常用于限制高威胁输出位或配合前排减伤换血；可被净化。',
  },
  {
    id: 'rule_wound',
    category: 'wound',
    name: '重伤',
    group: 'debuff',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '可被净化 · 免控护膜可挡',
    summary: '持有期间受到的所有回血效果治疗量减半。',
    detail: '禁疗压制减益：将目标承受的所有生命回复量减半，净化技能会优先清除重伤再结算自带回血，以最大化挽救残血队友；免控护膜可挡。',
  },
  {
    id: 'rule_debt_bank',
    category: 'debt_bank',
    name: '期票记账',
    group: 'debuff',
    stackText: '上限 1 层（保留既有账额）',
    durationText: '通常 8 拍',
    dispelText: '可被净化撕票 · 免控护膜可挡',
    summary: '记录期间承受的敌方直接伤害，到期按比例无视护盾清算，被净化则直接作废。',
    detail: '延时蓄伤减益：全队造成的非反伤、非持续、非衍生直接伤害（含被护盾吸收部分）共同记入账单（默认封顶 160 点）；到期按比例打一次无视护盾真清算（不反伤、不惊醒沉睡，但会被锁血不死挡在 1 点），也可被提前贴现清仓；提前净化会直接撕票作废。',
  },
  {
    id: 'rule_fatal_link',
    category: 'fatal_link',
    name: '连坐',
    group: 'debuff',
    stackText: '上限 1 层（刷新持续）',
    durationText: '依技能设定',
    dispelText: '可被净化 · 免控护膜可挡',
    summary: '受直接伤害时，其余每名存活且带「连坐」的同队单位额外受 35% 衍生传导伤。',
    detail: '传导增伤减益：持有者受到敌方非反伤、非持续、非衍生直接伤害时，主目标仍承受全额伤害，同队其余每名存活且带「连坐」的单位额外受到该次伤害 35%（四舍五入保底 1 点）的衍生传导伤害。护盾可吸收传导伤，绝不二次触发连坐、涓流、援护、导雷或反伤，也不惊醒沉睡；与友方「涓流连线」的总伤守恒均摊形成镜像对立。',
  },

  // 特殊标记（2 项）
  {
    id: 'rule_waybill',
    category: 'waybill',
    name: '空间锚',
    group: 'special',
    stackText: '上限 1 层（刷新持续）',
    durationText: '通常 10 拍',
    dispelText: '可被净化 · 免控护膜可挡',
    summary: '家族·玖共享引爆标记，贴上并扩散后可被「星门坍缩」等结算技引爆造成高额伤害。',
    detail: '联动引爆标记：由锚定、壁咚碰撞、单贴或邻格扩散类技能施加到敌人身上；本身不扣血，但持有时可触发相关终结技的引爆伤害，可被净化清除。',
  },
  {
    id: 'rule_morph_rest',
    category: 'morph_rest',
    name: '归契',
    group: 'special',
    stackText: '上限 1 层（不可叠层）',
    durationText: '固定 10 拍',
    dispelText: '不可净化 / 不可驱散',
    summary: '巨兽变身到期后的休整限制，持续期间无法再次变身。',
    detail: '形态冷却限制标记：当「巨兽变身」持续 18 拍到期退回常态时自动挂载 10 拍，并同步回复能量；期间无法再次触发变身，且不可被净化或驱散。',
  },
  {
    id: 'rule_stance_fury',
    category: 'stance_fury',
    name: '狂怒姿态',
    group: 'special',
    stackText: '上限 1 层（与静谧互斥）',
    durationText: '持续至切换姿态',
    dispelText: '不可净化 / 不可驱散',
    summary: '进攻契约姿态：非反伤直接伤害造伤与承伤均提高 35%。',
    detail: '双契姿态（攻势）：持有期间造成的非反伤直接伤害提高 35%，同时受到的非反伤直接伤害也提高 35%；与「静谧姿态」互斥，切换时自动顶替旧姿态，且不可被净化或驱散。',
  },
  {
    id: 'rule_stance_calm',
    category: 'stance_calm',
    name: '静谧姿态',
    group: 'special',
    stackText: '上限 1 层（与狂怒互斥）',
    durationText: '持续至切换姿态',
    dispelText: '不可净化 / 不可驱散',
    summary: '防守契约姿态：受非反伤直接伤害降低 25%；切入狂怒时能量 +2、量表 +20。',
    detail: '双契姿态（守势）：持有期间受到的非反伤直接伤害降低 25%；由「静谧姿态」切换至「狂怒姿态」时，立即获得能量 +2 与量表 +20；与「狂怒姿态」互斥，且不可被净化或驱散。',
  },
  {
    id: 'rule_soul_link',
    category: 'soul_link',
    name: '涓流连线',
    group: 'buff',
    stackText: '上限 1 层（刷新持续）',
    durationText: '通常 12 拍',
    dispelText: '可被驱散',
    summary: '全队伤害平摊：队内至少 2 名存活单位持有时，所受直接伤害按人数均分守恒。',
    detail: '团队连线正面增益：队内至少 2 名存活单位带此连线时，任一连线单位受到敌方非反伤、非持续、非衍生直接伤害，均按存活连线人数均分（余数归主受击者，总伤害严格守恒；分摊份额标衍生不触发二次分摊或守护反击），可被驱散。',
  },
];

interface ZoneTemplate {
  kind: ZoneKind;
  name: string;
  implemented: boolean;
  boardLabel: string;
  signalMatchText: string;
  summary: string;
  detail: string;
}

const ZONE_TEMPLATES: readonly ZoneTemplate[] = [
  {
    kind: 'hunt',
    name: '猎场格域',
    implemented: true,
    boardLabel: '猎场',
    signalMatchText: '计入缺省己方格域判定',
    summary: '标记己方狩猎区域，本身不扣血，供「目标在己方格域内」类技能联动触发。',
    detail: '由「圈定猎场」及部分敌方陷阱/猎手技能铺设，落账后下一拍起生效并在棋盘显示「猎场 剩余拍数」。敌我阵营彼此隔离：己方条件仅识别己方格域，与敌方及其他类型格域同格共存、互不覆盖。',
  },
  {
    kind: 'beacon',
    name: '日耀格域',
    implemented: true,
    boardLabel: '日耀',
    signalMatchText: '计入缺省己方格域判定',
    summary: '标记己方日耀信号区域，本身不扣血，可与己方格域条件跨英雄协同触发。',
    detail: '由派系·壹布设技能「晨昏灯标」等铺设，落账后下一拍起生效并在棋盘显示「日耀 剩余拍数」。与猎场格域一样属于己方信号格域：条件不指定特定类型时同时识别猎场与日耀，且与敌方及其他类型格域同格共存、互不覆盖。',
  },
  {
    kind: 'hazard',
    name: '灼蚀格域',
    implemented: true,
    boardLabel: '灼蚀',
    signalMatchText: '不计入缺省信号（需指定类型）',
    summary: '持续生效的敌方灼蚀险地，按周期对圈内敌人造成持续伤害（不反伤、不惊醒沉睡）。',
    detail: '由「点炉开场」在目标周围 1 格铺设，持续 12 拍并在棋盘以炙橙炭火圈与「灼蚀 剩余拍数」标注。每 4 拍对圈内敌方单位造成 10 点持续伤害：不触发反伤、不打醒沉睡，照常受护盾吸收与炼狱增伤影响；阵营隔离且不覆盖猎场、日耀或阻挡地形，需条件显式指定类型才会识别。',
  },
  {
    kind: 'sanctuary',
    name: '庇护格域',
    implemented: true,
    boardLabel: '庇护',
    signalMatchText: '不计入缺省信号（需指定类型）',
    summary: '持续生效的友方庇护阵地，按周期为圈内友方回复生命（受重伤减半影响）。',
    detail: '由「幕间庇护」在最危队友周围 1 格铺设，持续 12 拍并在棋盘以鼠尾草绿光环与「庇护 剩余拍数」标注。每 4 拍为圈内全部存活友方回复 12 点生命（带重伤减半为 6 点）；阵营隔离且不覆盖猎场、日耀、灼蚀或阻挡地形，需条件显式指定类型才会识别。',
  },
  {
    kind: 'wall',
    name: '阻挡地形',
    implemented: true,
    boardLabel: '阻挡',
    signalMatchText: '实体地形（阻挡双方走位与位移，撞墙触发壁咚）',
    summary: '在目标身后空位筑起的实体石墙，阻挡敌我移动与推拉位移，撞墙触发壁咚。',
    detail: '由「立壁封线」在目标身后最多 3 个空位筑起，写入当拍落账、下一拍起生效并在棋盘显示厚重石墙与「阻挡 剩余拍数」。石墙敌我不分地阻挡自主移动与推拉位移；任何击退技能将敌人撞上石墙均会触发壁咚撞伤与眩晕（跃迁技能可越墙但不能落在墙格内），不覆写既有信号格域。',
  },
  {
    kind: 'totem',
    name: '磁塔图腾',
    implemented: true,
    boardLabel: '磁塔',
    signalMatchText: '实体图腾（阻挡通行与位移，周期拉拽脉冲伤）',
    summary: '架设在目标身旁空位的单格阻挡图腾，周期将附近敌人拉近并造成持续伤害。',
    detail: '由「架设磁塔」架设在目标身旁空位（无空位时退回自身身旁），不占英雄席位。落账后下一拍起与石墙一样阻挡移动与推拉位移（撞塔可触发壁咚）；每 4 拍发射一次磁脉冲，将周围 2 格内未贴塔的敌方单位拉近 1 格并造成 12 点持续伤害（不触发反伤、不惊醒沉睡）。',
  },
];

function uniqueName(skill: SkillDef): string {
  return skill.name ?? skill.displayName ?? '未命名技能';
}

function pushUnique(map: Map<string, string[]>, key: string, value: string): void {
  if (!key || !value) return;
  let list = map.get(key);
  if (!list) {
    list = [];
    map.set(key, list);
  }
  if (!list.includes(value)) list.push(value);
}

function collectPredicateUsage(
  when: Predicate | string | undefined,
  skillLabel: string,
  catReads: Map<string, string[]>,
  zoneReads: Map<ZoneKind, string[]>,
): void {
  if (!when) return;
  if (typeof when === 'string') {
    if (when === 'in_zone' || when === 'not_in_zone') {
      pushUnique(zoneReads, 'hunt', skillLabel);
      pushUnique(zoneReads, 'beacon', skillLabel);
    }
    return;
  }
  if (when.category) {
    pushUnique(catReads, when.category, skillLabel);
  }
  if (when.type === 'self_has_shield') {
    pushUnique(catReads, 'shield', skillLabel);
  }
  if (when.type === 'in_zone' || when.type === 'not_in_zone' || when.type === 'has_zone') {
    const raw = when.zoneKind;
    if (Array.isArray(raw)) {
      for (const kind of raw) pushUnique(zoneReads, kind as ZoneKind, skillLabel);
    } else if (typeof raw === 'string' && raw) {
      pushUnique(zoneReads, raw as ZoneKind, skillLabel);
    } else {
      pushUnique(zoneReads, 'hunt', skillLabel);
      pushUnique(zoneReads, 'beacon', skillLabel);
    }
  }
  if (when.conditions) {
    for (const sub of when.conditions) collectPredicateUsage(sub, skillLabel, catReads, zoneReads);
  }
  if (when.condition) collectPredicateUsage(when.condition, skillLabel, catReads, zoneReads);
}

function collectEffectUsage(
  effect: Effect,
  skillLabel: string,
  statusByIdMap: Map<string, StatusDef>,
  statusWrites: Map<string, string[]>,
  catWrites: Map<string, string[]>,
  catReads: Map<string, string[]>,
  zoneWrites: Map<ZoneKind, string[]>,
): void {
  switch (effect.type) {
    case 'mount_status': {
      if (!effect.statusId) break;
      pushUnique(statusWrites, effect.statusId, skillLabel);
      const def = statusByIdMap.get(effect.statusId);
      if (def) {
        pushUnique(catWrites, def.category, skillLabel);
        for (const inner of def.effects ?? []) {
          if (inner.type === 'mark' && inner.category) pushUnique(catWrites, inner.category, skillLabel);
        }
      }
      break;
    }
    case 'mark':
      if (effect.category) pushUnique(catWrites, effect.category, skillLabel);
      break;
    case 'shield':
      pushUnique(catWrites, 'shield', skillLabel);
      if (effect.onBreak?.stunTicks) pushUnique(catWrites, 'stun', skillLabel);
      break;
    case 'displace':
      if (effect.wallSlam?.stunTicks) pushUnique(catWrites, 'stun', skillLabel);
      if (effect.wallSlam?.markCategory) pushUnique(catWrites, effect.wallSlam.markCategory, skillLabel);
      break;
    case 'detonate_summon':
      if (effect.markCategory) pushUnique(catWrites, effect.markCategory, skillLabel);
      break;
    case 'spread_status': {
      const cats = effect.categories?.length ? effect.categories : (effect.category ? [effect.category] : []);
      for (const cat of cats) {
        pushUnique(catWrites, cat, skillLabel);
        pushUnique(catReads, cat, skillLabel);
      }
      break;
    }
    case 'amplify_stacks':
      if (effect.category) {
        pushUnique(catWrites, effect.category, skillLabel);
        pushUnique(catReads, effect.category, skillLabel);
      }
      break;
    case 'detonate_category':
      if (effect.category) pushUnique(catReads, effect.category, skillLabel);
      break;
    case 'settle_bank':
      pushUnique(catReads, 'debt_bank', skillLabel);
      break;
    case 'switch_stance':
      pushUnique(catWrites, effect.stance === 'fury' ? 'stance_fury' : 'stance_calm', skillLabel);
      break;
    case 'hex_zone':
      pushUnique(zoneWrites, effect.zoneKind ?? 'hunt', skillLabel);
      break;
    case 'strip':
      if (effect.stripShield) pushUnique(catReads, 'shield', skillLabel);
      break;
    default:
      break;
  }
  if (effect.bonusIfCategory) pushUnique(catReads, effect.bonusIfCategory, skillLabel);
  if (effect.perSelfStack?.category) pushUnique(catReads, effect.perSelfStack.category, skillLabel);
  if (effect.perSelfShieldPct) pushUnique(catReads, 'shield', skillLabel);
  if (effect.perAllyCategory?.category) pushUnique(catReads, effect.perAllyCategory.category, skillLabel);
}

function buildUsageIndex(): {
  statusWrites: Map<string, string[]>;
  catWrites: Map<string, string[]>;
  catReads: Map<string, string[]>;
  zoneWrites: Map<ZoneKind, string[]>;
  zoneReads: Map<ZoneKind, string[]>;
} {
  const statusByIdMap = new Map(STATUS_LIST.map((def) => [def.id, def]));
  const statusWrites = new Map<string, string[]>();
  const catWrites = new Map<string, string[]>();
  const catReads = new Map<string, string[]>();
  const zoneWrites = new Map<ZoneKind, string[]>();
  const zoneReads = new Map<ZoneKind, string[]>();

  const seenSkillIds = new Set<string>();
  const allScanSkills: SkillDef[] = [];
  for (const hero of Object.values(MVP_HEROES)) {
    for (const sk of [hero.talent, ...(hero.chain ?? [])]) {
      if (!seenSkillIds.has(sk.id)) {
        seenSkillIds.add(sk.id);
        allScanSkills.push(sk);
      }
    }
  }
  for (const entry of PLAYABLE_CATALOG) {
    const sk = entry.skill;
    if (!seenSkillIds.has(sk.id)) {
      seenSkillIds.add(sk.id);
      allScanSkills.push(sk);
    }
  }
  for (const sk of ENEMY_SKILL_LIST) {
    if (!seenSkillIds.has(sk.id)) {
      seenSkillIds.add(sk.id);
      allScanSkills.push(sk);
    }
  }

  for (const skill of allScanSkills) {
    const label = uniqueName(skill);
    collectPredicateUsage(skill.when, label, catReads, zoneReads);
    for (const eff of skill.effects ?? []) {
      collectEffectUsage(eff, label, statusByIdMap, statusWrites, catWrites, catReads, zoneWrites);
    }
    for (const branch of skill.branches ?? []) {
      collectPredicateUsage(branch.when, label, catReads, zoneReads);
      for (const eff of branch.effects ?? []) {
        collectEffectUsage(eff, label, statusByIdMap, statusWrites, catWrites, catReads, zoneWrites);
      }
    }
  }

  return { statusWrites, catWrites, catReads, zoneWrites, zoneReads };
}

function dispelTextForCategory(category: string): string {
  if (category === 'morph') return '不可净化 / 不可驱散';
  if (BUFF_SET.has(category)) return '可被驱散';
  if (DEBUFF_SET.has(category)) return '可被净化 · 免控护膜可挡';
  return '不可净化 / 不可驱散';
}

function conciseAutonomousSummary(def: StatusDef): string {
  switch (def.id) {
    case 'st_dawn': return '每层独立倒计时，到期给持有者回复生命并推进量表。';
    case 'st_root': return '每 4 拍按层为持有者回复生命。';
    case 'st_sewage': return '每 4 拍按层腐蚀扣血，可传染、催化翻倍或引爆清仓。';
    case 'st_affliction': return '受击时对攻击者反照伤害并压低量表。';
    case 'st_morph': return '不可驱散：切为 1 格近战、攻击 +7、受直伤减 3，到期归契回能。';
    case 'st_will_pact': return '不可净化：非召唤物队友阵亡时，全队获 24 盾、量表 +15 与能量 +2。';
    case 'st_cast_tax': return '可净化陷阱：每次施放技能或天赋受 20 点无视护盾反噬与量表 -15。';
    case 'st_seal_order': return '可净化查封：每次获得有效治疗或护盾受 18 点无视护盾反噬与能量 -1（每拍限 1 次）。';
    case 'st_death_bill': return '可净化尸爆：阵亡炸伤周围 1 格敌方各 28 点，并使挂出方队友获 16 盾与回能。';
    case 'st_assist_oath': return '可驱散协战：其他队友攻击时追击 14 点衍生伤（每拍限 1 次，缴械/晕/眠停发）。';
    case 'st_guard_counter': return '可驱散反击：其他队友受敌方直伤时反击 15 点并退条 -10（每拍限 1 次，晕/眠停发）。';
    case 'st_breach': return '破壁类别状态，用于击破绝对护壁类防护。';
    default: return statusFullText(def);
  }
}

const USAGE = buildUsageIndex();

export const AUTONOMOUS_STATUS_CODEX_LIST: readonly CodexStatusEntry[] = STATUS_LIST.map((def) => ({
  id: def.id,
  category: def.category,
  name: statusName(def.id),
  group: 'autonomous',
  groupLabel: STATUS_CODEX_GROUP_LABELS.autonomous,
  isAutonomous: true,
  stackText: `最多 ${def.maxStacks} 层（${stackPolicyLabel(def.stackPolicy)}）`,
  durationText: `持续 ${def.duration} 拍`,
  dispelText: dispelTextForCategory(def.category),
  summary: conciseAutonomousSummary(def),
  detail: statusFullText(def),
  producedBy: [...(USAGE.statusWrites.get(def.id) ?? USAGE.catWrites.get(def.category) ?? [])],
  readBy: [...(USAGE.catReads.get(def.category) ?? [])],
}));

export const RULE_STATUS_CODEX_LIST: readonly CodexStatusEntry[] = RULE_STATUS_TEMPLATES.map((tpl) => ({
  id: tpl.id,
  category: tpl.category,
  name: tpl.name,
  group: tpl.group,
  groupLabel: STATUS_CODEX_GROUP_LABELS[tpl.group],
  isAutonomous: false,
  stackText: tpl.stackText,
  durationText: tpl.durationText,
  dispelText: tpl.dispelText,
  summary: tpl.summary,
  detail: tpl.detail,
  producedBy: [...(USAGE.catWrites.get(tpl.category) ?? [])],
  readBy: [...(USAGE.catReads.get(tpl.category) ?? [])],
}));

export const STATUS_CODEX_LIST: readonly CodexStatusEntry[] = [
  ...AUTONOMOUS_STATUS_CODEX_LIST,
  ...RULE_STATUS_CODEX_LIST,
];

export const ZONE_CODEX_LIST: readonly CodexZoneEntry[] = ZONE_TEMPLATES.map((tpl) => ({
  kind: tpl.kind,
  name: tpl.name,
  implemented: tpl.implemented,
  statusLabel: tpl.implemented ? '已实装' : '引擎预留',
  boardLabel: tpl.boardLabel,
  signalMatchText: tpl.signalMatchText,
  summary: tpl.summary,
  detail: tpl.detail,
  producedBy: [...(USAGE.zoneWrites.get(tpl.kind) ?? [])],
  readBy: [...(USAGE.zoneReads.get(tpl.kind) ?? [])],
}));

export function codexStatusCategoryLabel(entry: CodexStatusEntry): string {
  return entry.isAutonomous ? categoryLabel(entry.category) : entry.groupLabel;
}
