'use strict';
// 技能资产样例（派系·壹三族）：内容期只读的 SkillDef 字面量 + 评分元数据。
// 运行：node play/proto/skill-score.cjs
// 字段纪律（04 §五/§八）：SkillDef 封闭 11 字段；radius / axis / length 是 shape 字段组的参数，不另占字段位；
// fx 由表现层消费，放在 presentation 里、探针注入运行时对象，不进 SkillDef 字段集。
// 数值标定来源：SIGNATURE=1 / SCORE=1 的 30 组种子分布，rationale 见 docs/ddd/09。

const SHAPE_PARAMS = { radius: 'ring 半径（格）', axis: 'line 的 cube 主轴', length: 'line 长度（格）' };

const SKILL_ASSETS = [
  {
    id: 'sk_f01_guard', displayName: '中转护送',
    dmg: 9, cd: 6, cost: 4, castTime: 1,
    target: { side: 'ally', area: { center: 'self', n: 2 }, pick: 'lowest_hp_percent', limit: 1 },
    shape: 'ring', radius: 1,
    effects: [
      { type: 'damage', target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 }, shape: 'single' },
      { type: 'displace', n: 1, target: { side: 'ally', area: { center: 'self', n: 2 }, pick: 'lowest_hp_percent', limit: 1 }, shape: 'single' },
    ],
    defaultPolicy: 'peril',
    describe: '反制档（自身 HP < 50% 或读到敌方蓄力），吟唱 1 tick；批级以自身格 2 格内 1 环中血量最低的 1 名友方为目标 → '
      + '伤害成员覆盖为粘滞敌方单体 9 点；位移成员覆盖为同 1 名友方沿六邻域推 1 格；耗能量 4、间隔 6 tick。',
    presentation: { fx: 'guard' },
  },
  {
    id: 'sk_f01_ledger', displayName: '账页清算',
    dmg: 10, cd: 6, cost: 3, castTime: 0,
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'lowest_hp_percent', limit: 2 },
    shape: 'ring', radius: 1,
    effects: [
      { type: 'damage' },
      { type: 'mark', category: 'ledger', ticks: 8 },
      { type: 'hex_zone', radius: 1, ticks: 10 },
    ],
    defaultPolicy: 'on_kill',
    describe: '兑现档事件谓词（近 3 tick 内本方由该单位完成击杀），批级取粘滞目标 1 环内血量最低的最多 2 名敌方 '
      + '→ 按定义序对命中集各造成 10 点折价伤害、挂 8 tick ledger 标记、写 10 tick 的 1 环格域；耗能量 3、间隔 6 tick。',
    presentation: { fx: 'spikes' },
  },
  {
    id: 'sk_f01_vigil', displayName: '值夜封缄',
    dmg: 0, cd: 6, cost: 3, castTime: 2,
    target: { side: 'ally', area: { center: 'self', n: 3 }, pick: 'lowest_hp_percent', limit: 1 },
    shape: 'ring', radius: 3,
    effects: [
      { type: 'mark', category: 'vigil', ticks: 8 },
      { type: 'gauge_shift', gauge: -6, target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 }, shape: 'single' },
    ],
    defaultPolicy: 'night_shadow',
    describe: '兑现档（夜相位且影辉 ≥ 3），吟唱 2 tick，归零的 tick 边界结算；批级取自身格 3 格内 3 环中血量最低的 1 名友方 '
      + '→ 挂 8 tick vigil 标记；量表成员覆盖为粘滞敌方单体 −6 量表；耗能量 3、间隔 6 tick。',
    presentation: { fx: 'bolt' },
  },
  {
    id: 'sk_f01_reclaim', displayName: '账页回收',
    dmg: 8, cd: 5, cost: 3, castTime: 0,
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'stable', limit: 1 },
    shape: 'ring', radius: 1,
    effects: [
      { type: 'damage' },
      { type: 'gauge_shift', gauge: 4, target: { side: 'ally', area: { center: 'self', n: 2 }, pick: 'lowest_hp_percent', limit: 1 }, shape: 'single' },
    ],
    defaultPolicy: 'in_zone',
    describe: '兑现档（粘滞目标处于格域内），批级取粘滞目标 1 环内 1 名敌方 → 造成 8 点折价伤害；'
      + '量表成员覆盖为自身格 2 格内血量最低的 1 名友方 +4 量表；耗能量 3、间隔 5 tick。',
    presentation: { fx: 'flame' },
  },
];
// 评分元数据：不是 SkillDef 字段，是 09 的可量口径输入。
// provides = 本卡写给别的卡读的信号；consumes = 本卡 when 要读的信号（含战场自供）。
// 单卡自循环的供给不计组合分；组合必须由两张以上不同 SkillDef 形成。
const SKILL_META = {
  sk_f01_guard: {
    faction: '派系·壹', family: '家族·壹', signal: ['phase_is', 'meter_compare', 'on_kill', 'dead_count'],
    mechanismSlots: ['band0', 'hp_percent_or_charging', 'ally_cover', 'displace', 'castTime'],
    provides: ['displaced_position', 'ally_guard'],
    consumes: ['hp_percent', 'enemy_charging'],
    slotDependency: 1, crossSlotPartner: 'sk_f01_vigil', conditionChain: 2,
  },
  sk_f01_ledger: {
    faction: '派系·壹', family: '家族·贰', signal: ['phase_is', 'meter_compare', 'on_kill', 'dead_count'],
    mechanismSlots: ['band0', 'on_kill', 'in_zone', 'mark', 'hex_zone', 'ring'],
    provides: ['in_zone', 'has_mark', 'on_kill'],
    consumes: ['on_kill', 'dead_count', 'in_zone'],
    slotDependency: 2, crossSlotPartner: 'sk_f01_reclaim', conditionChain: 2,
  },
  sk_f01_vigil: {
    faction: '派系·壹', family: '家族·叁', signal: ['phase_is', 'meter_compare', 'on_kill', 'dead_count'],
    mechanismSlots: ['band2', 'phase_and_meter', 'castTime', 'mark', 'gauge_shift', 'ally_cover'],
    provides: ['has_mark', 'gauge_shift'],
    consumes: ['phase_is', 'meter_compare'],
    slotDependency: 1, crossSlotPartner: 'sk_f01_guard', conditionChain: 2,
  },
  sk_f01_reclaim: {
    faction: '派系·壹', family: '家族·贰', signal: ['phase_is', 'meter_compare', 'on_kill', 'dead_count'],
    mechanismSlots: ['band2', 'in_zone', 'has_mark', 'ring', 'ally_cover', 'gauge_shift'],
    provides: ['gauge_shift'],
    consumes: ['in_zone', 'has_mark'],
    slotDependency: 2, crossSlotPartner: 'sk_f01_ledger', conditionChain: 2,
  },
};

// 状态产出字面量（StatusDef 封闭 9 字段，04 §八）：技能 effects[] 里 mark / hex_zone 写出的持久信号。
// 格域条目按同一字段组映射：duration=ticks、category=zone、trigger=on_opportunity、effects=[]；
// 两者都是 tick 边界写入、下一 tick 进可见集、被 when 消费的供给型状态，无自治落账。
const STATUS_ASSETS = [
  {
    id: 'st_ledger_mark', category: 'mark', duration: 8, maxStacks: 1, stackPolicy: 'refresh',
    trigger: 'on_opportunity',
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'lowest_hp_percent', limit: 2 },
    shape: 'ring', radius: 1, effects: [],
  },
  {
    id: 'st_ledger_zone', category: 'zone', duration: 10, maxStacks: 1, stackPolicy: 'independent',
    trigger: 'on_opportunity',
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'stable', limit: 1 },
    shape: 'ring', radius: 1, effects: [],
  },
  {
    id: 'st_vigil_mark', category: 'mark', duration: 8, maxStacks: 1, stackPolicy: 'refresh',
    trigger: 'on_opportunity',
    target: { side: 'ally', area: { center: 'self', n: 3 }, pick: 'lowest_hp_percent', limit: 1 },
    shape: 'ring', radius: 3, effects: [],
  },
];

// 状态评分元数据：不是 StatusDef 字段，是 09 §三 的可量口径输入。
// producedBy 反向索引，不改 SkillDef / effects[] 成员结构；provides 是状态供出的 when 信号名，
// 与 SKILL_META.provides / consumes 同域，便于供给可消费性配对。
const STATUS_META = {
  st_ledger_mark: { producedBy: 'sk_f01_ledger', provides: ['has_mark'], yieldChain: 2, readWindow: 8 },
  st_ledger_zone: { producedBy: 'sk_f01_ledger', provides: ['in_zone'], yieldChain: 1, readWindow: 10 },
  st_vigil_mark: { producedBy: 'sk_f01_vigil', provides: ['has_mark'], yieldChain: 2, readWindow: 8 },
};

// 运行时对象：把表现层 fx 注入给探针，SkillDef 字面量本身不被改写（内容期只读）。
function runtimeSkill(def) { return { ...def, fx: def.presentation.fx }; }

module.exports = { SKILL_ASSETS, SKILL_META, STATUS_ASSETS, STATUS_META, SHAPE_PARAMS, runtimeSkill };
