'use strict';
// 技能资产字面量（派系·壹 / 贰 / 伍）：内容期只读的 SkillDef + 评分元数据。
// 运行：node play/proto/skill-score.cjs
// 字段纪律（04 §五/§八）：SkillDef 封闭 12 字段（含 prerequisite）；radius / axis / length 是 shape 字段组的参数，不另占字段位；
// fx 由表现层消费，放在 presentation 里、探针注入运行时对象，不进 SkillDef 字段集。
// 数值标定来源：SIGNATURE=1 / SCORE=1 的 30 组种子分布，rationale 见 docs/ddd/09。
// 链资产样例（04 §五 池分层）：首批 L1 1 张 + L2 1 张验装置，第二批 L1 3 张 + L2 4 张验风味 / 谓词不重复与天赋多出边。
// 全部样例数值 [待量]：dmg/cd/cost 沿用同档假设，未单独标定；prerequisite 边与链层均不抬稀有度档（09 §四/§五）。
// 第二批谓词：L1 = facing_is / on_kill / hp_percent，L2 = surrounded / meter_compare / enemy_charging / target_displaced，
// 与首批 2 张（distance_band / peril）共 9 张各异、全在 PREDICATE_REGISTRY ∪ {peril} 注册域内；t1 挂 2 条后继验天赋多出边。

const SHAPE_PARAMS = { radius: 'ring 半径（格）', axis: 'line 的 cube 主轴', length: 'line 长度（格）' };

// L0 天赋端点登记（04 §五）：随英雄发放、不进刷新池、不进评分资产池；
// 仅作为 prerequisite 边的合法端点，使评分器能把「天赋→专属后继」计入 D8 的显式配对。
// 与 battle-probe HEROES.talent / TALENTS 的键一致；新增英雄须同步此表。
const TALENT_IDS = ['t1', 't2', 't3', 't4'];

// 对策天赋槽 0 资产样例（04 §七「缺省策略」机制位）：一张验收、不铺量。
// 唯一差异是 defaultPolicy 指向 night_shadow 分支组（battle-probe TALENTS.t1..t4 缺省全为 always）；
// dmg/cd/cost/castTime/effects 与 t1 逐项相同，证差异来自机制位而非改数值（04 §七 判据 #1）。
// 不进 SKILL_ASSETS 池 / TALENT_IDS 端点表 / 评分资产池——槽 0 随英雄发放、不进刷新池、不评分；
// 亦不进 battle-probe TALENTS 与既有 BUILDS/LOADOUT，故战斗内核与四条门槛基线不动。
const COUNTER_TALENT = {
  id: 'tc1_nightwatch', displayName: '夜巡锋卫',
  dmg: 22, cd: 5, cost: 3, castTime: 0,
  target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 },
  shape: 'single',
  effects: [{ type: 'damage' }],
  defaultPolicy: 'night_shadow',
  describe: '夜相兑现档（夜相位且我方影辉 ≥3 才出手）；批级取粘滞敌方单体 → 22 点折价伤害；'
    + '耗能量 3、间隔 5 tick。天赋槽 0 随英雄发放、不可替换；与基准天赋 t1 数值逐项相同，'
    + '差异只在缺省策略指向 night_shadow 分支组。',
  prerequisite: null,
  presentation: { fx: 'slash' },
};

// 敌方机制位「绝对护壁」的对策天赋槽 0 资产样例（04 §七，一张验收、不铺量）。
// 占「效果组合」机制位：damage + mark(category=breach,10tick)——内核 t1..t4 / COUNTER_TALENT 的 effects 均无 breach 成员。
// dmg/cd/cost/castTime 与 t1 逐项相同（伤害不抬）；差异只在 effects[] 多一个 breach 标记成员（非数值造差异）。
// defaultPolicy=always 保证稳定出手挂标记；不进 SKILL_ASSETS / 评分池 / 内核 TALENTS / 4 槽缺省 LOADOUT。
// 破防语义：对策单位出手挂 breach → tick 边界读可见集 → 敌方全队护壁失效 → 全队 damage 才能打穿。
const COUNTER_WARD_TALENT = {
  id: 'tc2_breach', displayName: '破壁斥候',
  dmg: 22, cd: 5, cost: 3, castTime: 0,
  target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 },
  shape: 'single',
  effects: [{ type: 'damage' }, { type: 'mark', category: 'breach', ticks: 10 }],
  defaultPolicy: 'always',
  describe: '常驻兑现档（always）；批级取粘滞敌方单体 → 22 点折价伤害并挂 10 tick breach 破壁标记；'
    + '耗能量 3、间隔 5 tick。天赋槽 0 随英雄发放、不可替换；dmg/cd/cost/castTime 与基准天赋 t1 逐项相同，'
    + '差异只在 effects[] 多一个 breach 标记成员——读它的不是本技能，是敌方护壁在 tick 边界的可见集。',
  prerequisite: null,
  presentation: { fx: 'bolt' },
};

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
  // ── 派系·贰「冲突升温」：共同信号 in_range / distance_band / surrounded / facing_is，
  //    共享代价 = 阵线 line 与压线推进（不贴近就无信号）。签名见 08 §三 家族·肆 / 家族·伍。
  {
    id: 'sk_f02_courier', displayName: '灾祸快递',
    dmg: 7, cd: 7, cost: 4, castTime: 0,
    target: { side: 'enemy', area: { center: 'target', n: 2 }, pick: 'nearest', limit: 1 },
    shape: 'single',
    effects: [
      { type: 'displace', n: 1 },
      { type: 'damage', target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 }, shape: 'single' },
    ],
    defaultPolicy: 'distance_band',
    describe: '兑现档（粘滞目标格距落在 2–4 带内），批级取目标 2 格内最近的 1 名敌方 → 按定义序沿六邻域推 1 格（边界写入）；'
      + '伤害成员覆盖为粘滞敌方单体 7 点；耗能量 4、间隔 7 tick。',
    presentation: { fx: 'flame' },
  },
  {
    id: 'sk_f02_hunt', displayName: '围猎指挥部',
    dmg: 11, cd: 8, cost: 5, castTime: 1,
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'lowest_hp_percent', limit: 3 },
    shape: 'ring', radius: 1,
    effects: [
      { type: 'damage' },
      { type: 'mark', category: 'quarry', ticks: 8 },
    ],
    defaultPolicy: 'surrounded',
    describe: '兑现档（粘滞目标六邻域内 ≥ 2 名己方存活，即合围），吟唱 1 tick，归零的 tick 边界结算；'
      + '批级取目标 1 环内血量最低的最多 3 名敌方 → 11 点按 3 命中折价、每格 4 点伤害，挂 8 tick quarry 标记；耗能量 5、间隔 8 tick。',
    presentation: { fx: 'spikes' },
  },
  {
    id: 'sk_f02_pincer', displayName: '收网追猎',
    dmg: 9, cd: 6, cost: 3, castTime: 0,
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'stable', limit: 1 },
    shape: 'single',
    effects: [
      { type: 'damage' },
      { type: 'gauge_shift', gauge: -6, target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 }, shape: 'single' },
      { type: 'hex_zone', radius: 1, ticks: 8 },
    ],
    defaultPolicy: 'target_displaced',
    describe: '兑现档（粘滞目标近 3 tick 内被位移过），批级取目标 1 格内 1 名敌方 → 造成 9 点伤害；'
      + '量表成员覆盖为粘滞敌方单体 −6 量表；写 8 tick 的 1 环格域；耗能量 3、间隔 6 tick。',
    presentation: { fx: 'lightning' },
  },
  // ── 派系·伍「知识税」：共同信号 in_zone / all_of 条件链，
  //    共享代价 = 条件链长度 + effects[] 覆盖链数 + 格域剩余 tick。签名见 08 §三 家族·拾壹 / 拾贰。
  //    三卡数值 [待量]：dmg/cost/cd 等沿用派系·壹/贰同档作首轮假设，未单独标定；
  //    唯一硬锚是 meter_compare 阈值 40（battle-probe METER_BAND），与 GAUGE 75 的一半同量级。
  //    先量 SCORE=1 兑现分布 + SENSITIVITY 层级裕度，rationale 见 09 §六；不把假设写成标定值。
  // ── 派系·肆「借期」：共同信号 has_status / trigger 时点，
  //    共享代价 = duration + on_expire 归还 + 槽位占用。签名见 08 §三 家族·捌 / 玖 / 拾。
  //    三卡数值 [待量]。家族玖读 enemy_charging 自举写 lease 供源；捌/拾读 has_status 消费，
  //    on_expire 落在 StatusDef.trigger（登记不承接，04 §六），到期归还 = mark 自然失活。
  {
    id: 'sk_f04_courier', displayName: '时空行商',
    dmg: 10, cd: 10, cost: 6, castTime: 2,
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'stable', limit: 1 },
    shape: 'single',
    effects: [
      { type: 'damage' },
      { type: 'mark', category: 'lease', ticks: 10 },
    ],
    defaultPolicy: 'enemy_charging',
    describe: '兑现档（读到敌方蓄力预告，即借款可期），吟唱 2 tick，归零的 tick 边界按定义序结算；'
      + '批级取粘滞敌方单体 → 造成 10 点伤害并挂 10 tick lease 借约；'
      + '耗能量 6、间隔 10 tick。',
    presentation: { fx: 'bolt' },
  },
  {
    id: 'sk_f04_broker', displayName: '命运掮客',
    dmg: 11, cd: 7, cost: 4, castTime: 0,
    target: { side: 'ally', area: { center: 'self', n: 3 }, pick: 'highest_hp_percent', limit: 1 },
    shape: 'ring', radius: 3,
    effects: [
      { type: 'gauge_shift', gauge: 5 },
      { type: 'damage', target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 }, shape: 'single' },
    ],
    defaultPolicy: 'has_status',
    describe: '兑现档（粘滞目标身上有存活状态，即有借约可换），批级取自身 3 格内血量最高的 1 名友方 '
      + '→ +5 量表；伤害成员覆盖为粘滞敌方单体 11 点（批级命中集不变，只改写入对象）；'
      + '耗能量 4、间隔 7 tick。',
    presentation: { fx: 'spikes' },
  },
  {
    id: 'sk_f04_pawn', displayName: '当铺大盗',
    dmg: 9, cd: 8, cost: 5, castTime: 0,
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'stable', limit: 1 },
    shape: 'single',
    effects: [
      { type: 'damage' },
      { type: 'mark', category: 'debt', ticks: 8 },
      { type: 'gauge_shift', gauge: -6, target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 }, shape: 'single' },
    ],
    defaultPolicy: 'has_status',
    describe: '兑现档（粘滞目标身上有存活状态，即有期持有），批级取粘滞敌方单体 → 造成 9 点伤害、'
      + '挂 8 tick debt 借约并登记 −6 量表归还；量表成员覆盖为粘滞敌方单体（只收窄）；'
      + '借约到期由 StatusDef.trigger=on_expire 归还（登记，边界落账）；耗能量 5、间隔 8 tick。',
    presentation: { fx: 'flame' },
  },
  {
    id: 'sk_f05_broker', displayName: '知识掮客',
    dmg: 8, cd: 7, cost: 4, castTime: 0,
    target: { side: 'ally', area: { center: 'self', n: 3 }, pick: 'highest_hp_percent', limit: 1 },
    shape: 'ring', radius: 3,
    effects: [
      { type: 'gauge_shift', gauge: 6 },
      { type: 'damage', target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 }, shape: 'single' },
    ],
    defaultPolicy: 'in_zone',
    describe: '兑现档（粘滞目标处于格域内），批级取自身格 3 格内血量最高的 1 名友方 → +6 量表；'
      + '伤害成员覆盖为粘滞敌方单体 8 点；耗能量 4、间隔 7 tick。',
    presentation: { fx: 'bolt' },
  },
  {
    id: 'sk_f05_factory', displayName: '完美工厂',
    dmg: 14, cd: 8, cost: 5, castTime: 1,
    target: { side: 'enemy', area: { center: 'self', n: 4 }, pick: 'nearest', limit: 3 },
    shape: 'line', axis: 'r', length: 4,
    effects: [
      { type: 'damage' },
      { type: 'hex_zone', radius: 1, ticks: 8 },
    ],
    defaultPolicy: 'facing_is',
    describe: '兑现档（施法者 → 粘滞目标的 cube 主轴恒定，即共线），吟唱 1 tick，归零的 tick 边界结算；'
      + '批级取自身 4 格内、r 主轴线长 4 格上最近的至多 3 名敌方 → 14 点按 3 命中折价、每格 5 点伤害；'
      + '写 8 tick 的 1 环格域；耗能量 5、间隔 8 tick。',
    presentation: { fx: 'spikes' },
  },
  // ── 派系·叁「法条补丁」：共同信号 enemy_charging / has_category，
  //    共享代价 = 长 cd + 高 cost + 状态 duration（禁令有窗口）。签名见 08 §三 家族·陆 / 柒。
  //    两卡数值 [待量]，沿用同档作首轮假设；唯一硬锚是 duration 窗口，对齐 08 的「禁令有窗口」。
  //    家族柒的 on_expire 落在 StatusDef.trigger（登记不承接，04 §六），不写成技能 when，避免 describe 失配。
  {
    id: 'sk_f03_court', displayName: '秩序法庭',
    dmg: 11, cd: 9, cost: 5, castTime: 0,
    target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 },
    shape: 'single',
    effects: [
      { type: 'damage' },
      { type: 'mark', category: 'ban', ticks: 10 },
    ],
    defaultPolicy: 'enemy_charging',
    describe: '兑现档（读到敌方蓄力，即按情报立禁），批级取粘滞敌方单体 → 造成 11 点伤害并挂 10 tick ban 禁令；'
      + '耗能量 5、间隔 9 tick。',
    presentation: { fx: 'bolt' },
  },
  {
    id: 'sk_f03_hack', displayName: '秩序黑客',
    dmg: 9, cd: 8, cost: 4, castTime: 0,
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'nearest', limit: 2 },
    shape: 'ring', radius: 1,
    effects: [
      { type: 'damage' },
      { type: 'gauge_shift', gauge: -6, target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 }, shape: 'single' },
      { type: 'mark', category: 'hack', ticks: 6 },
    ],
    defaultPolicy: 'has_category',
    describe: '兑现档（粘滞目标带类别禁令，即有对象可扭曲），批级取目标 1 环内最近的最多 2 名敌方 '
      + '→ 9 点按 2 命中折价、每格 5 点伤害并挂 6 tick hack 标记；'
      + '量表成员覆盖为粘滞敌方单体 −6 量表（只收窄不扩张）；耗能量 4、间隔 8 tick。',
    presentation: { fx: 'spikes' },
  },
  {
    id: 'sk_f05_appraise', displayName: '估价师',
    dmg: 10, cd: 6, cost: 4, castTime: 0,
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'lowest_hp_percent', limit: 2 },
    shape: 'ring', radius: 1,
    effects: [
      { type: 'damage' },
      { type: 'gauge_shift', gauge: -8, target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 }, shape: 'single' },
      { type: 'mark', category: 'appraise', ticks: 6 },
    ],
    defaultPolicy: 'meter_compare',
    describe: '兑现档（粘滞目标量表 ≥ 40），批级取目标 1 环内血量最低的最多 2 名敌方 → 10 点按 2 命中折价、每格 5 点伤害；'
      + '量表成员覆盖为粘滞敌方单体 −8 量表；挂 6 tick appraise 标记；耗能量 4、间隔 6 tick。',
    presentation: { fx: 'flame' },
  },
  // ── 派系·陆「命运开门」：共同信号 hp_percent / meter_compare，
  //    共享代价 = 单槽长 cd + 高 cost + target.limit=1。签名见 08 §三 家族·拾叁。
  //    hp_percent 读粘滞目标可见集血量比 < 50%（battle-probe HP_BAND），[待量]，与 meter_compare 同对象配对押极。
  //    「开门」= damage + displace 单点推 1 格制造缺口；战场自带目标血量，单卡自举。
  {
    id: 'sk_f06_starbet', displayName: '星轨庄家',
    dmg: 14, cd: 9, cost: 5, castTime: 0,
    target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 },
    shape: 'single',
    effects: [
      { type: 'damage' },
      { type: 'displace', n: 1 },
    ],
    defaultPolicy: 'hp_percent',
    describe: '兑现档（粘滞目标血量比 < 50%，押极开门），批级取粘滞敌方单体 → 造成 14 点伤害并沿六邻域推 1 格开门；'
      + '耗能量 5、间隔 9 tick。',
    presentation: { fx: 'bolt' },
  },
  // ── 派系·柒「以血养命」：共同信号 hp_percent / target.side=ally，
  //    共享代价 = castTime 成熟延迟 + target.limit。签名见 08 §三 家族·拾肆 / 拾伍。
  //    两卡读粘滞目标血量比 < 50%（战场自带血量，自举），命中集落在己方 ally。
  //    heal ✱ 不在效果闭集，以 gauge_shift 正向量表替代；on_applied / on_tick 归 StatusDef.trigger 登记不承接。
  {
    id: 'sk_f07_pharmacy', displayName: '月圆药房',
    dmg: 0, cd: 8, cost: 4, castTime: 1,
    target: { side: 'ally', area: { center: 'self', n: 3 }, pick: 'lowest_hp_percent', limit: 1 },
    shape: 'ring', radius: 3,
    effects: [
      { type: 'gauge_shift', gauge: 6 },
      { type: 'mark', category: 'dawn', ticks: 10 },
    ],
    defaultPolicy: 'hp_percent',
    describe: '兑现档（粘滞目标血量比 < 50%，有血可养），吟唱 1 tick 成熟；'
      + '批级取自身 3 格内 3 环中血量最低的 1 名友方 → +6 量表并挂 10 tick dawn 预服标记；'
      + '标记到期按 StatusDef.trigger=on_expire 落全效（登记，边界落账）；耗能量 4、间隔 8 tick。',
    presentation: { fx: 'bolt' },
  },
  {
    id: 'sk_f07_growth', displayName: '大地农会',
    dmg: 0, cd: 7, cost: 3, castTime: 0,
    target: { side: 'ally', area: { center: 'self', n: 3 }, pick: 'lowest_hp_percent', limit: 1 },
    shape: 'ring', radius: 3,
    effects: [
      { type: 'mark', category: 'root', ticks: 8 },
      { type: 'hex_zone', radius: 1, ticks: 8 },
    ],
    defaultPolicy: 'hp_percent',
    describe: '兑现档（粘滞目标血量比 < 50%，逐 tick 成长），批级取自身 3 格内血量最低的 1 名友方 '
      + '→ 挂 8 tick root 成长标记（逐 tick 累积、maxStacks 3）并写 8 tick 的 1 环格域；'
      + '层满按 StatusDef.trigger=on_tick 落账（登记）；耗能量 3、间隔 7 tick。',
    presentation: { fx: 'spikes' },
  },
  // ── 派系·捌「按序创世」：共同信号 facing_is / axis / slotOrder，
  //    共享代价 = 4 槽顺序 + effects[] 定义序 + 阵线。签名见 08 §三 家族·拾陆…贰拾、§四空间维。
  //    五卡数值 [待量]，沿用同档作首轮假设；axis/slotOrder 是结算批与破平字段、不另占 when。
  //    on_damaged 归 StatusDef.trigger 登记不承接（04 §六），技能 when 用 peril 读自身受击作可见代理。
  {
    id: 'sk_f08_pipeline', displayName: '天灾流水线',
    dmg: 13, cd: 9, cost: 5, castTime: 1,
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'nearest', limit: 3 },
    shape: 'ring', radius: 1,
    effects: [
      { type: 'damage' },
      { type: 'hex_zone', radius: 1, ticks: 6 },
      { type: 'displace', n: 1 },
    ],
    defaultPolicy: 'facing_is',
    describe: '兑现档（施法者 → 粘滞目标共线，即主轴恒定），吟唱 1 tick；批级取目标 1 环内最近的最多 3 名敌方 '
      + '→ 按 effects[] 定义序跨槽 slotOrder 结算：13 点折价伤害 → 写 6 tick 的 1 环格域 → 沿六邻域推 1 格；'
      + '断链则后续成员不落账；耗能量 5、间隔 9 tick。',
    presentation: { fx: 'spikes' },
  },
  {
    id: 'sk_f08_notary', displayName: '正午公证处',
    dmg: 10, cd: 8, cost: 4, castTime: 2,
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'stable', limit: 2 },
    shape: 'ring', radius: 1,
    effects: [
      { type: 'damage' },
      { type: 'mark', category: 'oath', ticks: 8 },
    ],
    defaultPolicy: 'phase_is',
    describe: '兑现档（相位为正午 day），吟唱 2 tick 誓约窗、归零的 tick 边界结算；'
      + '批级取粘滞目标 1 环内最多 2 名敌方 → 10 点折价伤害并挂 8 tick oath 誓约标记（违例边界落账）；'
      + '耗能量 4、间隔 8 tick。',
    presentation: { fx: 'bolt' },
  },
  {
    id: 'sk_f08_bourse', displayName: '情报交易所',
    dmg: 9, cd: 7, cost: 4, castTime: 0,
    target: { side: 'ally', area: { center: 'self', n: 3 }, pick: 'highest_hp_percent', limit: 1 },
    shape: 'ring', radius: 3,
    effects: [
      { type: 'gauge_shift', gauge: 6 },
      { type: 'damage', target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 }, shape: 'single' },
    ],
    defaultPolicy: 'enemy_charging',
    describe: '兑现档（读到敌方蓄力预告，即情报定档），批级取自身 3 格内血量最高的 1 名友方 → +6 量表；'
      + '伤害成员覆盖为粘滞敌方单体 9 点（按预告定档、批级命中集不变）；耗能量 4、间隔 7 tick。',
    presentation: { fx: 'bolt' },
  },
  {
    id: 'sk_f08_audience', displayName: '观众席',
    dmg: 0, cd: 6, cost: 3, castTime: 1,
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'stable', limit: 1 },
    shape: 'ring', radius: 1,
    effects: [
      { type: 'hex_zone', radius: 1, ticks: 4 },
    ],
    defaultPolicy: 'facing_is',
    describe: '兑现档（施法者 → 粘滞目标共线，即定义目标格），吟唱 1 tick；'
      + '批级取粘滞目标 1 环内 1 名敌方 → 写 4 tick 的 1 环格域（短寿有期定义）；耗能量 3、间隔 6 tick。',
    presentation: { fx: 'spikes' },
  },
  {
    id: 'sk_f08_pasture', displayName: '灵魂牧场',
    dmg: 0, cd: 7, cost: 4, castTime: 0,
    target: { side: 'ally', area: { center: 'self', n: 3 }, pick: 'lowest_hp_percent', limit: 1 },
    shape: 'ring', radius: 3,
    effects: [
      { type: 'gauge_shift', gauge: 6 },
      { type: 'mark', category: 'shepherd', ticks: 8 },
    ],
    defaultPolicy: 'peril',
    describe: '兑现档（自身受击血量比 < 50%，即受击追偿），批级取自身 3 格内血量最低的 1 名友方 '
      + '→ +6 量表并挂 8 tick shepherd 追偿标记（受击登记由 StatusDef.trigger=on_damaged 承担，边界落账）；'
      + '耗能量 4、间隔 7 tick。',
    presentation: { fx: 'flame' },
  },
  // ── 派系·玖「债务反照」：共同信号 has_category / on_damaged · on_tick，
  //    共享代价 = maxStacks · stackPolicy + 边界写入 ≥1 tick 延迟。签名见 08 §三 家族·贰拾壹 / 贰拾贰。
  //    两卡数值 [待量]。守「自举供源纪律」（09 §六）：污水厂读 enemy_charging 自举写 appetite 带类别仓位，
  //    银行读 has_category 消费仓位做单调推栈反照；单向供给链、不互锁死锁。
  //    on_damaged / on_tick 归 StatusDef.trigger 登记不承接（04 §六），不写成技能 when。
  {
    id: 'sk_f09_refinery', displayName: '欲望污水厂',
    dmg: 12, cd: 8, cost: 5, castTime: 0,
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'stable', limit: 1 },
    shape: 'single',
    effects: [
      { type: 'damage' },
      { type: 'mark', category: 'appetite', ticks: 10 },
    ],
    defaultPolicy: 'enemy_charging',
    describe: '兑现档（读到敌方蓄力/出手预告，即敌方行为可计价），批级取粘滞敌方单体 '
      + '→ 造成 12 点伤害并挂 10 tick appetite 欲望仓位（带类别、供违例计价读）；'
      + '仓位阈值达档由 effects[] 定义序阈值 damage 引爆；耗能量 5、间隔 8 tick。',
    presentation: { fx: 'flame' },
  },
  {
    id: 'sk_f09_bank', displayName: '苦难银行',
    dmg: 10, cd: 9, cost: 5, castTime: 1,
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'stable', limit: 1 },
    shape: 'ring', radius: 1,
    effects: [
      { type: 'damage' },
      { type: 'mark', category: 'affliction', ticks: 8 },
      { type: 'gauge_shift', gauge: -6, target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 }, shape: 'single' },
    ],
    defaultPolicy: 'has_category',
    describe: '兑现档（粘滞目标带类别仓位，即有账可反照），吟唱 1 tick；'
      + '批级取粘滞目标 1 环内 1 名敌方 → 10 点折价伤害并挂 8 tick affliction 苦难标记；'
      + '标记按 stackPolicy 单调推栈（maxStacks 3、不可逆谱系），受击反照由 StatusDef.trigger=on_damaged 登记（边界落账）；'
      + '量表成员覆盖为粘滞敌方单体 −6 量表（只收窄）；耗能量 5、间隔 9 tick。',
    presentation: { fx: 'spikes' },
  },
  // ── 首批链资产样例（04 §五）：L1 通用基础 + L2 天赋专属后继，各一张，不铺量 ──
  // L1 prerequisite=null 常驻池：可填空槽、也可被后继升级覆盖；策略 distance_band 是注册谓词（战场自举）。
  {
    id: 'sk_l1_probe', displayName: '斥候探针',
    dmg: 9, cd: 6, cost: 3, castTime: 0,
    prerequisite: null,
    target: { side: 'enemy', area: { center: 'target', n: 2 }, pick: 'nearest', limit: 1 },
    shape: 'single',
    effects: [
      { type: 'damage' },
      { type: 'displace', n: 1 },
    ],
    defaultPolicy: 'distance_band',
    describe: '兑现档（粘滞目标格距落在 2–4 带内），批级取目标 2 格内最近的 1 名敌方 '
      + '→ 造成 9 点伤害并沿六邻域推 1 格；耗能量 3、间隔 6 tick。L1 通用基础，prerequisite=null 常驻刷新池。',
    presentation: { fx: 'bolt' },
  },
  // L2 天赋专属后继：prerequisite='t1'（battle-probe HEROES.h1 的天赋 id，链根）。
  // 按 A 升级替换，后继填入指定空装配槽 1..3；天赋槽 0 不被消耗。策略 peril 战场自举，不依赖单槽供源。
  {
    id: 'sk_l2_t1_vanguard', displayName: '先遣锋卫',
    dmg: 12, cd: 8, cost: 4, castTime: 0,
    prerequisite: 't1',
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'stable', limit: 1 },
    shape: 'ring', radius: 1,
    effects: [
      { type: 'damage' },
      { type: 'gauge_shift', gauge: -6, target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 }, shape: 'single' },
    ],
    defaultPolicy: 'peril',
    describe: '兑现档（自身 HP < 50% 或读到敌方蓄力），批级取粘滞目标 1 环内 1 名敌方 → 造成 12 点伤害；'
      + '量表成员覆盖为粘滞敌方单体 −6 量表（只收窄）；耗能量 4、间隔 8 tick。'
      + 'L2 天赋专属后继，仅当前 Setup 装配 t1 时进刷新池，买进空装配槽 1..3。',
    presentation: { fx: 'spikes' },
  },
  // ── 第二批样例（少量验风味 / 谓词不重复，不铺量）：L1 ×3 + L2 ×4 ──
  // L1 三张 prerequisite=null 常驻池：共线推进 / 击杀储能 / 残血补刀，shape 与 effects 组合各异。
  {
    id: 'sk_l1_line', displayName: '列阵穿刺',
    dmg: 9, cd: 6, cost: 4, castTime: 0,
    prerequisite: null,
    target: { side: 'enemy', area: { center: 'target', n: 3 }, pick: 'nearest', limit: 2 },
    shape: 'line', axis: 'r', length: 3,
    effects: [
      { type: 'damage' },
      { type: 'displace', n: 1 },
    ],
    defaultPolicy: 'facing_is',
    describe: '兑现档（施法者 → 粘滞目标 cube 主轴恒定，即共线），批级取自身 3 格内 r 主轴线长 3 格上最近的至多 2 名敌方 '
      + '→ 按定义序 9 点折价伤害 → 沿六邻域推 1 格；耗能量 4、间隔 6 tick。L1 通用基础，常驻刷新池。',
    presentation: { fx: 'bolt' },
  },
  {
    id: 'sk_l1_reap', displayName: '收割储能',
    dmg: 8, cd: 7, cost: 3, castTime: 0,
    prerequisite: null,
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'stable', limit: 2 },
    shape: 'ring', radius: 1,
    effects: [
      { type: 'damage' },
      { type: 'gauge_shift', gauge: 4, target: { side: 'ally', area: { center: 'self', n: 2 }, pick: 'lowest_hp_percent', limit: 1 }, shape: 'single' },
    ],
    defaultPolicy: 'on_kill',
    describe: '兑现档（近 3 tick 内本方由该单位完成击杀），批级取粘滞目标 1 环内至多 2 名敌方 → 8 点折价伤害；'
      + '量表成员覆盖为自身 2 格内血量最低的 1 名友方 +4 量表；耗能量 3、间隔 7 tick。L1 通用基础，常驻刷新池。',
    presentation: { fx: 'flame' },
  },
  {
    id: 'sk_l1_execute', displayName: '残局处决',
    dmg: 15, cd: 8, cost: 4, castTime: 0,
    prerequisite: null,
    target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 },
    shape: 'single',
    effects: [
      { type: 'damage' },
    ],
    defaultPolicy: 'hp_percent',
    describe: '兑现档（粘滞目标血量比 < 50%），批级取粘滞敌方单体 → 造成 15 点伤害；'
      + '耗能量 4、间隔 8 tick。L1 通用基础，常驻刷新池。',
    presentation: { fx: 'spikes' },
  },
  // ── 通用 L1 铺量第一批（2026-12-16 主人拍板补到 6 张）：自举谓词，按需填空槽、可被后继覆盖 ──
  // enemy_charging 读敌方蓄力预告（战场自举、情报轴），single + damage/gauge_shift(self) 组合全池唯一。
  {
    id: 'sk_l1_charge', displayName: '乘预告发',
    dmg: 9, cd: 6, cost: 3, castTime: 0,
    prerequisite: null,
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'stable', limit: 1 },
    shape: 'single',
    effects: [
      { type: 'damage' },
      { type: 'gauge_shift', gauge: 4, target: { side: 'ally', area: { center: 'self', n: 0 }, pick: 'stable', limit: 1 }, shape: 'single' },
    ],
    defaultPolicy: 'enemy_charging',
    describe: '兑现档（读到敌方蓄力预告，即可乘势出手），批级取粘滞敌方单体 → 造成 9 点伤害；'
      + '量表成员覆盖为自身 +4 量表；耗能量 3、间隔 6 tick。L1 通用基础，常驻刷新池。',
    presentation: { fx: 'lightning' },
  },
  // phase_is 读当前相位（day），稳定周期自举；ring + damage/hex_zone 组合不与前五张重复。
  {
    id: 'sk_l1_phase', displayName: '正午烙印',
    dmg: 8, cd: 7, cost: 4, castTime: 0,
    prerequisite: null,
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'nearest', limit: 2 },
    shape: 'ring', radius: 1,
    effects: [
      { type: 'damage' },
      { type: 'hex_zone', radius: 1, ticks: 8 },
    ],
    defaultPolicy: 'phase_is',
    describe: '兑现档（相位为正午 day），批级取粘滞目标 1 环内最近的至多 2 名敌方 → 8 点折价伤害，'
      + '并在该处写 8 tick 格域；耗能量 4、间隔 7 tick。L1 通用基础，常驻刷新池。',
    presentation: { fx: 'flame' },
  },
  // ── 通用 L1 铺量第二批（2026-12-16 主人拍板扩到上限 9 张）：补齐候选表剩余自举谓词 ──
  // surrounded 读合围（目标六邻域 ≥2 己方），ring + damage/gauge_shift(enemy) 组合全池唯一。
  {
    id: 'sk_l1_siege', displayName: '合围压制',
    dmg: 9, cd: 7, cost: 4, castTime: 0,
    prerequisite: null,
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'stable', limit: 2 },
    shape: 'ring', radius: 1,
    effects: [
      { type: 'damage' },
      { type: 'gauge_shift', gauge: -6, target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 }, shape: 'single' },
    ],
    defaultPolicy: 'surrounded',
    describe: '兑现档（目标六邻域内 ≥2 名己方存活，即合围），批级取目标 1 环内至多 2 名敌方 → 9 点伤害；'
      + '量表成员覆盖为粘滞敌方单体 −6 量表（只收窄）；耗能量 4、间隔 7 tick。L1 通用基础，常驻刷新池。',
    presentation: { fx: 'spikes' },
  },
  // meter_compare 读目标量表 ≥40（战场自举），line + damage/gauge_shift(self) 组合全池唯一。
  {
    id: 'sk_l1_surge', displayName: '蓄势贯穿',
    dmg: 9, cd: 6, cost: 3, castTime: 0,
    prerequisite: null,
    target: { side: 'enemy', area: { center: 'target', n: 3 }, pick: 'nearest', limit: 2 },
    shape: 'line', axis: 'r', length: 3,
    effects: [
      { type: 'damage' },
      { type: 'gauge_shift', gauge: 4, target: { side: 'ally', area: { center: 'self', n: 0 }, pick: 'stable', limit: 1 }, shape: 'single' },
    ],
    defaultPolicy: 'meter_compare',
    describe: '兑现档（粘滞目标量表 ≥40），批级取目标 3 格内 r 主轴线长 3 格上最近的至多 2 名敌方 → 9 点伤害；'
      + '量表成员覆盖为自身 +4 量表；耗能量 3、间隔 6 tick。L1 通用基础，常驻刷新池。',
    presentation: { fx: 'bolt' },
  },
  // night_shadow 读 night + 影辉 ≥3（相位合取、战场自举），single + damage/hex_zone 组合全池唯一。
  {
    id: 'sk_l1_nightfall', displayName: '夜幕落印',
    dmg: 8, cd: 7, cost: 3, castTime: 0,
    prerequisite: null,
    target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 },
    shape: 'single',
    effects: [
      { type: 'damage' },
      { type: 'hex_zone', radius: 1, ticks: 8 },
    ],
    defaultPolicy: 'night_shadow',
    describe: '兑现档（相位为夜且本方影辉 ≥3），批级取粘滞敌方单体 → 8 点伤害并在该处写 8 tick 格域；'
      + '耗能量 3、间隔 7 tick。L1 通用基础，常驻刷新池。',
    presentation: { fx: 'flame' },
  },
  // L2 四张天赋专属后继：t1 第二条验天赋多出边；t2 / t3 / t4 各一条验四链根可达。
  // 按 A 升级替换填入装配槽 1..3，天赋槽 0 不被消耗。predicate 全取注册域、战场自举，不依赖单槽状态供给。
  {
    id: 'sk_l2_t1_breaker', displayName: '锋卫破阵',
    dmg: 11, cd: 8, cost: 4, castTime: 0,
    prerequisite: 't1',
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'nearest', limit: 3 },
    shape: 'ring', radius: 1,
    effects: [
      { type: 'damage' },
      { type: 'displace', n: 1 },
    ],
    defaultPolicy: 'surrounded',
    describe: '兑现档（粘滞目标六邻域内 ≥ 2 名己方存活，即合围），批级取目标 1 环内最近的最多 3 名敌方 '
      + '→ 按定义序 11 点折价伤害 → 沿六邻域推 1 格；耗能量 4、间隔 8 tick。'
      + 'L2 天赋专属后继，t1 的第二条后继（验天赋多出边），仅 t1 在位进池。',
    presentation: { fx: 'spikes' },
  },
  {
    id: 'sk_l2_t2_bolt', displayName: '星轨贯矢',
    dmg: 10, cd: 7, cost: 4, castTime: 0,
    prerequisite: 't2',
    target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 },
    shape: 'single',
    effects: [
      { type: 'damage' },
      { type: 'gauge_shift', gauge: -6, target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 }, shape: 'single' },
    ],
    defaultPolicy: 'meter_compare',
    describe: '兑现档（粘滞目标量表 ≥ 40），批级取粘滞敌方单体 → 造成 10 点伤害；'
      + '量表成员覆盖为粘滞敌方单体 −6 量表（只收窄）；耗能量 4、间隔 7 tick。L2 天赋专属后继，仅 t2 在位进池。',
    presentation: { fx: 'bolt' },
  },
  {
    id: 'sk_l2_t3_arc', displayName: '雷弧连锁',
    dmg: 12, cd: 9, cost: 5, castTime: 0,
    prerequisite: 't3',
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'stable', limit: 3 },
    shape: 'ring', radius: 1,
    effects: [
      { type: 'damage' },
    ],
    defaultPolicy: 'enemy_charging',
    describe: '兑现档（读到敌方蓄力预告），批级取目标 1 环内至多 3 名敌方 → 12 点按 3 命中折价、每格 4 点伤害；'
      + '耗能量 5、间隔 9 tick。L2 天赋专属后继，仅 t3 在位进池。',
    presentation: { fx: 'lightning' },
  },
  {
    id: 'sk_l2_t4_ward', displayName: '磐石回响',
    dmg: 9, cd: 7, cost: 4, castTime: 0,
    prerequisite: 't4',
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'nearest', limit: 2 },
    shape: 'ring', radius: 1,
    effects: [
      { type: 'damage' },
      { type: 'gauge_shift', gauge: 5, target: { side: 'ally', area: { center: 'self', n: 3 }, pick: 'lowest_hp_percent', limit: 1 }, shape: 'single' },
    ],
    defaultPolicy: 'phase_is',
    describe: '兑现档（相位为正午 day），批级取目标 1 环内最近的至多 2 名敌方 → 9 点折价伤害；'
      + '量表成员覆盖为自身 3 格内血量最低的 1 名友方 +5 量表；耗能量 4、间隔 7 tick。L2 天赋专属后继，仅 t4 在位进池。',
    presentation: { fx: 'bolt' },
  },
  // L3 通用后继样例（04 §五 / 07 §三）：prerequisite 指向上层 L2 节点，按 A 覆盖前置所在装配槽。
  // 只铺 1 张验「L2 → L3 同槽反复覆盖」，不拍链深目标数值；谓词 night_shadow 在注册域、与前 9 样例不撞。
  {
    id: 'sk_l3_t1_finale', displayName: '锋卫终式',
    dmg: 18, cd: 10, cost: 6, castTime: 0,
    prerequisite: 'sk_l2_t1_vanguard',
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'nearest', limit: 3 },
    shape: 'ring', radius: 1,
    effects: [
      { type: 'damage' },
      { type: 'displace', n: 1 },
      { type: 'gauge_shift', gauge: -8, target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 }, shape: 'single' },
    ],
    defaultPolicy: 'night_shadow',
    describe: '兑现档（夜相位且本方影辉 ≥ 3），批级取目标 1 环内最近的最多 3 名敌方 '
      + '→ 按定义序 18 点折价伤害 → 沿六邻域推 1 格；量表成员覆盖为粘滞敌方单体 −8 量表（只收窄）；'
      + '耗能量 6、间隔 10 tick。L3 通用后继，仅先遣锋卫在位进池，买进其所在装配槽并覆盖之。',
    presentation: { fx: 'lightning' },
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
  sk_f02_courier: {
    faction: '派系·贰', family: '家族·肆', signal: ['in_range', 'distance_band', 'surrounded', 'facing_is'],
    mechanismSlots: ['band2', 'distance_band', 'facing_is', 'displace', 'member_cover', 'line_bound'],
    provides: ['displaced_position'],
    consumes: ['distance_band', 'in_range'],
    slotDependency: 1, crossSlotPartner: 'sk_f02_pincer', conditionChain: 2,
  },
  sk_f02_hunt: {
    faction: '派系·贰', family: '家族·伍', signal: ['in_range', 'distance_band', 'surrounded', 'facing_is'],
    mechanismSlots: ['band2', 'surrounded', 'ring', 'target_limit', 'castTime', 'mark', 'damage'],
    provides: ['has_mark'],
    consumes: ['surrounded', 'in_zone', 'ally_guard'],
    slotDependency: 2, crossSlotPartner: 'sk_f02_courier', conditionChain: 3,
  },
  sk_f02_pincer: {
    faction: '派系·贰', family: '家族·伍', signal: ['in_range', 'distance_band', 'surrounded', 'facing_is'],
    mechanismSlots: ['band2', 'target_displaced', 'member_cover', 'gauge_shift', 'hex_zone', 'ring'],
    provides: ['in_zone', 'gauge_shift'],
    consumes: ['target_displaced', 'displaced_position', 'ally_guard'],
    slotDependency: 1, crossSlotPartner: 'sk_f02_courier', conditionChain: 2,
  },
  sk_f03_court: {
    faction: '派系·叁', family: '家族·陆', signal: ['enemy_charging', 'has_category'],
    mechanismSlots: ['band2', 'enemy_charging', 'mark', 'duration', 'single', 'long_cd'],
    provides: ['has_category'],
    consumes: ['enemy_charging'],
    slotDependency: 1, crossSlotPartner: 'sk_f03_hack', conditionChain: 1,
  },
  sk_f03_hack: {
    faction: '派系·叁', family: '家族·柒', signal: ['enemy_charging', 'has_category'],
    mechanismSlots: ['band2', 'has_category', 'ring', 'member_cover', 'gauge_shift', 'mark', 'on_expire'],
    provides: ['has_status'],
    consumes: ['has_category', 'has_status'],
    slotDependency: 2, crossSlotPartner: 'sk_f03_court', conditionChain: 3,
  },
  sk_f04_courier: {
    faction: '派系·肆', family: '家族·玖', signal: ['has_status', 'trigger'],
    mechanismSlots: ['band2', 'enemy_charging', 'castTime', 'mark', 'duration', 'single'],
    provides: ['has_status'],
    consumes: ['enemy_charging'],
    slotDependency: 1, crossSlotPartner: 'sk_f04_broker', conditionChain: 1,
  },
  sk_f04_broker: {
    faction: '派系·肆', family: '家族·捌', signal: ['has_status', 'trigger'],
    mechanismSlots: ['band2', 'has_status', 'ally_cover', 'member_cover', 'gauge_shift', 'ring'],
    provides: [],
    consumes: ['has_status'],
    slotDependency: 1, crossSlotPartner: 'sk_f04_courier', conditionChain: 2,
  },
  sk_f04_pawn: {
    faction: '派系·肆', family: '家族·拾', signal: ['has_status', 'trigger'],
    mechanismSlots: ['band2', 'has_status', 'mark', 'duration', 'gauge_shift', 'on_expire', 'member_cover'],
    provides: ['has_status'],
    consumes: ['has_status'],
    slotDependency: 2, crossSlotPartner: 'sk_f04_courier', conditionChain: 2,
  },
  sk_f05_broker: {
    faction: '派系·伍', family: '家族·拾壹', signal: ['in_zone', 'all_of'],
    mechanismSlots: ['band2', 'in_zone', 'pick_highest_hp', 'ring', 'gauge_shift', 'member_cover'],
    provides: ['gauge_shift'],
    consumes: ['in_zone', 'meter_compare'],
    slotDependency: 1, crossSlotPartner: 'sk_f05_factory', conditionChain: 3,
  },
  sk_f05_factory: {
    faction: '派系·伍', family: '家族·拾贰', signal: ['in_zone', 'all_of'],
    mechanismSlots: ['band2', 'facing_is', 'line', 'axis', 'castTime', 'hex_zone', 'damage'],
    provides: ['in_zone'],
    consumes: ['facing_is', 'in_zone'],
    slotDependency: 1, crossSlotPartner: 'sk_f05_broker', conditionChain: 2,
  },
  sk_f05_appraise: {
    faction: '派系·伍', family: '家族·拾壹', signal: ['in_zone', 'all_of'],
    mechanismSlots: ['band2', 'meter_compare', 'ring', 'target_limit', 'mark', 'gauge_shift', 'member_cover'],
    provides: ['has_mark'],
    consumes: ['meter_compare', 'in_zone', 'has_mark'],
    slotDependency: 2, crossSlotPartner: 'sk_f05_factory', conditionChain: 3,
  },
  sk_f06_starbet: {
    faction: '派系·陆', family: '家族·拾叁', signal: ['hp_percent', 'meter_compare'],
    mechanismSlots: ['band2', 'hp_percent', 'meter_compare', 'target_limit', 'single', 'damage', 'displace'],
    provides: ['displaced_position'],
    consumes: ['hp_percent', 'meter_compare'],
    slotDependency: 1, crossSlotPartner: null, conditionChain: 2,
  },
  sk_f07_pharmacy: {
    faction: '派系·柒', family: '家族·拾肆', signal: ['hp_percent', 'ally'],
    mechanismSlots: ['band2', 'hp_percent', 'ally_cover', 'castTime', 'mark', 'gauge_shift', 'on_expire'],
    provides: ['has_status'],
    consumes: ['hp_percent'],
    slotDependency: 1, crossSlotPartner: null, conditionChain: 2,
  },
  sk_f07_growth: {
    faction: '派系·柒', family: '家族·拾伍', signal: ['hp_percent', 'ally'],
    mechanismSlots: ['band2', 'hp_percent', 'ally_cover', 'mark', 'maxStacks', 'on_tick', 'hex_zone'],
    provides: ['has_status', 'in_zone'],
    consumes: ['hp_percent'],
    slotDependency: 1, crossSlotPartner: null, conditionChain: 2,
  },
  sk_f08_pipeline: {
    faction: '派系·捌', family: '家族·拾陆', signal: ['facing_is', 'axis', 'slotOrder'],
    mechanismSlots: ['band2', 'facing_is', 'axis', 'ring', 'slotOrder', 'damage', 'hex_zone', 'displace'],
    provides: ['in_zone', 'displaced_position'],
    consumes: ['facing_is', 'in_zone'],
    slotDependency: 2, crossSlotPartner: 'sk_f08_audience', conditionChain: 4,
  },
  sk_f08_notary: {
    faction: '派系·捌', family: '家族·拾柒', signal: ['facing_is', 'axis', 'slotOrder'],
    mechanismSlots: ['band2', 'phase_is', 'castTime', 'ring', 'mark', 'damage', 'oath_window'],
    provides: ['has_status'],
    consumes: ['phase_is'],
    slotDependency: 1, crossSlotPartner: null, conditionChain: 2,
  },
  sk_f08_bourse: {
    faction: '派系·捌', family: '家族·拾捌', signal: ['facing_is', 'axis', 'slotOrder'],
    mechanismSlots: ['band2', 'enemy_charging', 'target_pick', 'ally_cover', 'gauge_shift', 'member_cover', 'ring'],
    provides: ['gauge_shift'],
    consumes: ['enemy_charging'],
    slotDependency: 1, crossSlotPartner: null, conditionChain: 2,
  },
  sk_f08_audience: {
    faction: '派系·捌', family: '家族·拾玖', signal: ['facing_is', 'axis', 'slotOrder'],
    mechanismSlots: ['band2', 'facing_is', 'target_limit', 'duration', 'hex_zone', 'short_zone'],
    provides: ['in_zone'],
    consumes: ['facing_is'],
    slotDependency: 2, crossSlotPartner: 'sk_f08_pipeline', conditionChain: 2,
  },
  sk_f08_pasture: {
    faction: '派系·捌', family: '家族·贰拾', signal: ['facing_is', 'axis', 'slotOrder'],
    mechanismSlots: ['band2', 'peril', 'on_damaged', 'ally_cover', 'mark', 'gauge_shift', 'ring'],
    provides: ['has_status'],
    consumes: ['peril'],
    slotDependency: 1, crossSlotPartner: null, conditionChain: 2,
  },
  sk_f09_refinery: {
    faction: '派系·玖', family: '家族·贰拾壹', signal: ['has_category', 'on_damaged'],
    mechanismSlots: ['band2', 'enemy_charging', 'mark', 'category', 'threshold', 'single', 'damage'],
    provides: ['has_category'],
    consumes: ['enemy_charging'],
    slotDependency: 1, crossSlotPartner: 'sk_f09_bank', conditionChain: 1,
  },
  sk_f09_bank: {
    faction: '派系·玖', family: '家族·贰拾贰', signal: ['has_category', 'on_damaged'],
    mechanismSlots: ['band2', 'has_category', 'stackPolicy', 'maxStacks', 'mark', 'on_damaged', 'gauge_shift', 'ring'],
    provides: ['has_status'],
    consumes: ['has_category', 'has_status'],
    slotDependency: 2, crossSlotPartner: 'sk_f09_refinery', conditionChain: 3,
  },
  // 首批链资产样例：faction 用结构位置标识，不臆造派系归属；链层不进评分、不抬稀有度档（09 §四/§五）。
  sk_l1_probe: {
    faction: '通用基础', family: '家族·基础', signal: ['distance_band'],
    mechanismSlots: ['band1', 'distance_band', 'damage', 'displace', 'single'],
    provides: ['displaced_position'],
    consumes: ['distance_band'],
    slotDependency: 1, crossSlotPartner: null, conditionChain: 1,
  },
  sk_l2_t1_vanguard: {
    faction: '天赋链·t1', family: '家族·天赋后继', signal: ['peril'],
    mechanismSlots: ['band0', 'peril', 'ring', 'damage', 'gauge_shift', 'member_cover'],
    provides: ['gauge_shift'],
    consumes: ['peril'],
    slotDependency: 1, crossSlotPartner: null, conditionChain: 1,
  },
  // 第二批样例元数据：faction 用结构位置标识（通用基础 / 天赋链·tX），不臆造派系归属；
  // 链层不进评分、不抬稀有度档。signal 取本卡谓词，同层互不与首批重复。
  sk_l1_line: {
    faction: '通用基础', family: '家族·基础', signal: ['facing_is'],
    mechanismSlots: ['band1', 'facing_is', 'line', 'axis', 'damage', 'displace', 'single'],
    provides: ['displaced_position'],
    consumes: ['facing_is'],
    slotDependency: 1, crossSlotPartner: null, conditionChain: 1,
  },
  sk_l1_reap: {
    faction: '通用基础', family: '家族·基础', signal: ['on_kill'],
    mechanismSlots: ['band1', 'on_kill', 'ring', 'damage', 'gauge_shift', 'ally_cover'],
    provides: ['gauge_shift'],
    consumes: ['on_kill'],
    slotDependency: 1, crossSlotPartner: null, conditionChain: 1,
  },
  sk_l1_execute: {
    faction: '通用基础', family: '家族·基础', signal: ['hp_percent'],
    mechanismSlots: ['band1', 'hp_percent', 'single', 'damage', 'target_limit'],
    provides: [],
    consumes: ['hp_percent'],
    slotDependency: 1, crossSlotPartner: null, conditionChain: 1,
  },
  sk_l1_charge: {
    faction: '通用基础', family: '家族·基础', signal: ['enemy_charging'],
    mechanismSlots: ['band1', 'enemy_charging', 'single', 'damage', 'gauge_shift', 'self_cover'],
    provides: ['gauge_shift'],
    consumes: ['enemy_charging'],
    slotDependency: 1, crossSlotPartner: null, conditionChain: 1,
  },
  sk_l1_phase: {
    faction: '通用基础', family: '家族·基础', signal: ['phase_is'],
    mechanismSlots: ['band1', 'phase_is', 'ring', 'hex_zone', 'damage', 'zone_write'],
    provides: ['in_zone'],
    consumes: ['phase_is'],
    slotDependency: 1, crossSlotPartner: null, conditionChain: 1,
  },
  sk_l1_siege: {
    faction: '通用基础', family: '家族·基础', signal: ['surrounded'],
    mechanismSlots: ['band1', 'surrounded', 'ring', 'damage', 'gauge_shift', 'member_cover'],
    provides: ['gauge_shift'],
    consumes: ['surrounded'],
    slotDependency: 1, crossSlotPartner: null, conditionChain: 1,
  },
  sk_l1_surge: {
    faction: '通用基础', family: '家族·基础', signal: ['meter_compare'],
    mechanismSlots: ['band1', 'meter_compare', 'line', 'axis', 'damage', 'gauge_shift', 'self_cover'],
    provides: ['gauge_shift'],
    consumes: ['meter_compare'],
    slotDependency: 1, crossSlotPartner: null, conditionChain: 1,
  },
  sk_l1_nightfall: {
    faction: '通用基础', family: '家族·基础', signal: ['night_shadow'],
    mechanismSlots: ['band1', 'night_shadow', 'single', 'damage', 'hex_zone', 'zone_write'],
    provides: ['in_zone'],
    consumes: ['night_shadow'],
    slotDependency: 1, crossSlotPartner: null, conditionChain: 1,
  },
  sk_l2_t1_breaker: {
    faction: '天赋链·t1', family: '家族·天赋后继', signal: ['surrounded'],
    mechanismSlots: ['band2', 'surrounded', 'ring', 'damage', 'displace', 'member_cover'],
    provides: ['displaced_position'],
    consumes: ['surrounded'],
    slotDependency: 1, crossSlotPartner: null, conditionChain: 1,
  },
  sk_l2_t2_bolt: {
    faction: '天赋链·t2', family: '家族·天赋后继', signal: ['meter_compare'],
    mechanismSlots: ['band1', 'meter_compare', 'single', 'damage', 'gauge_shift', 'member_cover'],
    provides: ['gauge_shift'],
    consumes: ['meter_compare'],
    slotDependency: 1, crossSlotPartner: null, conditionChain: 1,
  },
  sk_l2_t3_arc: {
    faction: '天赋链·t3', family: '家族·天赋后继', signal: ['enemy_charging'],
    mechanismSlots: ['band2', 'enemy_charging', 'ring', 'damage', 'target_limit'],
    provides: [],
    consumes: ['enemy_charging'],
    slotDependency: 1, crossSlotPartner: null, conditionChain: 1,
  },
  sk_l2_t4_ward: {
    faction: '天赋链·t4', family: '家族·天赋后继', signal: ['phase_is'],
    mechanismSlots: ['band1', 'phase_is', 'ring', 'damage', 'gauge_shift', 'ally_cover'],
    provides: ['gauge_shift'],
    consumes: ['phase_is'],
    slotDependency: 1, crossSlotPartner: null, conditionChain: 1,
  },
  // L3 样例：链层不进评分、不抬稀有度档（09 §五）；前置边计入 D8 配对（09 §四）。
  sk_l3_t1_finale: {
    faction: '通用后继链', family: '家族·通用后继', signal: ['night_shadow'],
    mechanismSlots: ['band2', 'night_shadow', 'ring', 'damage', 'displace', 'gauge_shift', 'member_cover'],
    provides: ['displaced_position', 'gauge_shift'],
    consumes: ['night_shadow'],
    slotDependency: 1, crossSlotPartner: null, conditionChain: 1,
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
  {
    id: 'st_quarry_mark', category: 'mark', duration: 8, maxStacks: 1, stackPolicy: 'refresh',
    trigger: 'on_opportunity',
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'lowest_hp_percent', limit: 3 },
    shape: 'ring', radius: 1, effects: [],
  },
  {
    id: 'st_pincer_zone', category: 'zone', duration: 8, maxStacks: 1, stackPolicy: 'independent',
    trigger: 'on_opportunity',
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'stable', limit: 1 },
    shape: 'ring', radius: 1, effects: [],
  },
  // 派系·伍：估价师的 6tick appraise 标记（批级 lowest_hp_percent / limit2 / ring r1）；
  // 完美工厂的 8tick 格域（category=zone、duration=ticks、effects=[]，承接 hex_zone radius=1）。
  // 派系·肆：行商 10tick lease 借约（自举供源）、大盗 8tick debt 借约（有期持有 + on_expire 归还）。
  {
    id: 'st_lease_mark', category: 'mark', duration: 10, maxStacks: 1, stackPolicy: 'refresh',
    trigger: 'on_opportunity',
    target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 },
    shape: 'single', effects: [],
  },
  {
    id: 'st_debt_mark', category: 'mark', duration: 8, maxStacks: 1, stackPolicy: 'refresh',
    trigger: 'on_expire',
    target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 },
    shape: 'single', effects: [],
  },
  // 派系·叁：法庭 10tick ban 禁令（带类别，供 has_category 判违例）；黑客 6tick hack 标记（供 has_status 读）。
  {
    id: 'st_ban_mark', category: 'mark', duration: 10, maxStacks: 1, stackPolicy: 'refresh',
    trigger: 'on_opportunity',
    target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 },
    shape: 'single', effects: [],
  },
  {
    id: 'st_hack_mark', category: 'mark', duration: 6, maxStacks: 1, stackPolicy: 'refresh',
    trigger: 'on_expire',
    target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 },
    shape: 'single', effects: [],
  },
  {
    id: 'st_appraise_mark', category: 'mark', duration: 6, maxStacks: 1, stackPolicy: 'refresh',
    trigger: 'on_opportunity',
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'lowest_hp_percent', limit: 2 },
    shape: 'ring', radius: 1, effects: [],
  },
  {
    id: 'st_factory_zone', category: 'zone', duration: 8, maxStacks: 1, stackPolicy: 'independent',
    trigger: 'on_opportunity',
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'stable', limit: 1 },
    shape: 'ring', radius: 1, effects: [],
  },
  // 派系·柒：药房 10tick dawn 预服（on_expire 落全效）；农会 8tick root 成长（maxStacks 3 / on_tick 累积）+ 8tick 格域。
  {
    id: 'st_dawn_mark', category: 'mark', duration: 10, maxStacks: 1, stackPolicy: 'refresh',
    trigger: 'on_expire',
    target: { side: 'ally', area: { center: 'self', n: 3 }, pick: 'lowest_hp_percent', limit: 1 },
    shape: 'ring', radius: 3, effects: [],
  },
  {
    id: 'st_root_mark', category: 'mark', duration: 8, maxStacks: 3, stackPolicy: 'independent',
    trigger: 'on_tick',
    target: { side: 'ally', area: { center: 'self', n: 3 }, pick: 'lowest_hp_percent', limit: 1 },
    shape: 'ring', radius: 3, effects: [],
  },
  {
    id: 'st_growth_zone', category: 'zone', duration: 8, maxStacks: 1, stackPolicy: 'independent',
    trigger: 'on_opportunity',
    target: { side: 'ally', area: { center: 'self', n: 3 }, pick: 'lowest_hp_percent', limit: 1 },
    shape: 'ring', radius: 1, effects: [],
  },
  // 派系·捌：流水线 6tick 格域（形状链中段）、公证处 8tick oath 誓约、观众席 4tick 短寿格域、牧场 8tick shepherd 追偿。
  {
    id: 'st_pipeline_zone', category: 'zone', duration: 6, maxStacks: 1, stackPolicy: 'independent',
    trigger: 'on_opportunity',
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'nearest', limit: 3 },
    shape: 'ring', radius: 1, effects: [],
  },
  {
    id: 'st_oath_mark', category: 'mark', duration: 8, maxStacks: 1, stackPolicy: 'refresh',
    trigger: 'on_opportunity',
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'stable', limit: 2 },
    shape: 'ring', radius: 1, effects: [],
  },
  {
    id: 'st_audience_zone', category: 'zone', duration: 4, maxStacks: 1, stackPolicy: 'independent',
    trigger: 'on_opportunity',
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'stable', limit: 1 },
    shape: 'ring', radius: 1, effects: [],
  },
  {
    id: 'st_shepherd_mark', category: 'mark', duration: 8, maxStacks: 1, stackPolicy: 'refresh',
    trigger: 'on_damaged',
    target: { side: 'ally', area: { center: 'self', n: 3 }, pick: 'lowest_hp_percent', limit: 1 },
    shape: 'ring', radius: 3, effects: [],
  },
  // 派系·玖：污水厂 10tick appetite 欲望仓位（带类别，自举供源）；银行 8tick affliction 苦难谱系（maxStacks 3 / stackPolicy 单调 / on_damaged 反照）。
  {
    id: 'st_appetite_mark', category: 'mark', duration: 10, maxStacks: 1, stackPolicy: 'refresh',
    trigger: 'on_opportunity',
    target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 },
    shape: 'single', effects: [],
  },
  {
    id: 'st_affliction_mark', category: 'mark', duration: 8, maxStacks: 3, stackPolicy: 'independent',
    trigger: 'on_damaged',
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'stable', limit: 1 },
    shape: 'ring', radius: 1, effects: [],
  },
];

// 状态评分元数据：不是 StatusDef 字段，是 09 §三 的可量口径输入。
// producedBy 反向索引，不改 SkillDef / effects[] 成员结构；provides 是状态供出的 when 信号名，
// 与 SKILL_META.provides / consumes 同域，便于供给可消费性配对。
const STATUS_META = {
  st_ledger_mark: { producedBy: 'sk_f01_ledger', provides: ['has_mark'], yieldChain: 2, readWindow: 8 },
  st_ledger_zone: { producedBy: 'sk_f01_ledger', provides: ['in_zone'], yieldChain: 1, readWindow: 10 },
  st_vigil_mark: { producedBy: 'sk_f01_vigil', provides: ['has_mark'], yieldChain: 2, readWindow: 8 },
  st_quarry_mark: { producedBy: 'sk_f02_hunt', provides: ['has_mark'], yieldChain: 2, readWindow: 8 },
  st_pincer_zone: { producedBy: 'sk_f02_pincer', provides: ['in_zone'], yieldChain: 2, readWindow: 8 },
  st_appraise_mark: { producedBy: 'sk_f05_appraise', provides: ['has_mark'], yieldChain: 2, readWindow: 6 },
  st_factory_zone: { producedBy: 'sk_f05_factory', provides: ['in_zone'], yieldChain: 1, readWindow: 8 },
  st_lease_mark: { producedBy: 'sk_f04_courier', provides: ['has_status'], yieldChain: 1, readWindow: 10 },
  st_debt_mark: { producedBy: 'sk_f04_pawn', provides: ['has_status'], yieldChain: 2, readWindow: 8 },
  st_ban_mark: { producedBy: 'sk_f03_court', provides: ['has_category'], yieldChain: 1, readWindow: 10 },
  st_hack_mark: { producedBy: 'sk_f03_hack', provides: ['has_status'], yieldChain: 2, readWindow: 6 },
  st_dawn_mark: { producedBy: 'sk_f07_pharmacy', provides: ['has_status'], yieldChain: 1, readWindow: 10 },
  st_root_mark: { producedBy: 'sk_f07_growth', provides: ['has_status'], yieldChain: 2, readWindow: 8 },
  st_growth_zone: { producedBy: 'sk_f07_growth', provides: ['in_zone'], yieldChain: 1, readWindow: 8 },
  st_pipeline_zone: { producedBy: 'sk_f08_pipeline', provides: ['in_zone'], yieldChain: 2, readWindow: 6 },
  st_oath_mark: { producedBy: 'sk_f08_notary', provides: ['has_status'], yieldChain: 1, readWindow: 8 },
  st_audience_zone: { producedBy: 'sk_f08_audience', provides: ['in_zone'], yieldChain: 1, readWindow: 4 },
  st_shepherd_mark: { producedBy: 'sk_f08_pasture', provides: ['has_status'], yieldChain: 1, readWindow: 8 },
  st_appetite_mark: { producedBy: 'sk_f09_refinery', provides: ['has_category'], yieldChain: 1, readWindow: 10 },
  st_affliction_mark: { producedBy: 'sk_f09_bank', provides: ['has_status'], yieldChain: 2, readWindow: 8 },
};

// 旧 25 卡字面量写于 prerequisite 字段定型之前，导出时补 null 使封闭 12 字段齐备；
// null = L1 基础常驻池，与 04 §五 / 07 §三 的缺省语义一致，不改任何既有评分输入。
for (const def of SKILL_ASSETS) if (!Object.prototype.hasOwnProperty.call(def, 'prerequisite')) def.prerequisite = null;

// ── 构筑链接入（2026-12-15 主人拍板：44 天赋全并 / 接受实测开销 / 接受旧卡稀释）──
// 单一数据源：44 天赋根（hero-template）+ 264 后继（chain-template）由生成器产出，不在此写死字面量，
// 避免两份数据漂移。天赋根只进 TALENT_IDS 端点表（随英雄发放、不进刷新池、不评分）；
// 后继进 SKILL_ASSETS + SKILL_META。battle-probe 的 base 对局用独立 SHOP_SKILLS/LOADOUT，
// SKILL_ASSETS 仅 SCORE 模式遍历（battle-probe L971），故接入不改四门槛 / 镜像基线。
const GEN_FAMILIES = require('./hero-template.cjs').FAMILIES;
const genChain = require('./chain-template.cjs');
for (const f of GEN_FAMILIES) {
  for (const slot of ['A', 'B']) {
    const tid = 't' + String(f.no).padStart(2, '0') + slot;
    if (!TALENT_IDS.includes(tid)) TALENT_IDS.push(tid);
  }
}
// presentation.fx 是表现层占位注入（runtimeSkill 必读），按 effect 主类型派生；不进 SkillDef 字段集、不影响战斗逻辑。
const GEN_FX = { damage: 'slash', displace: 'bolt', hex_zone: 'spikes', mark: 'guard', gauge_shift: 'lightning' };
// 天赋根同样按此派生 fx，供 SCORE 整链装配还原槽 0；单一数据源跟随 hero-template，不在探针重复抄一份。
const GEN_TALENT_BY_ID = new Map(require('./hero-template.cjs').buildCatalog().talents.map((t) => [t.id, t]));
function runtimeTalent(id) {
  const t = GEN_TALENT_BY_ID.get(id);
  return t ? { ...t, fx: GEN_FX[t.effects[0] && t.effects[0].type] || 'bolt' } : null;
}
const genSkills = genChain.buildChain();
const genMetas = genChain.buildMeta(genSkills);
for (const s of genSkills) {
  const fx = GEN_FX[s.effects[0] && s.effects[0].type] || 'bolt';
  SKILL_ASSETS.push(Object.assign({}, s, { presentation: { fx } }));
  SKILL_META[s.id] = genMetas[s.id];
}

// 运行时对象：把表现层 fx 注入给探针，SkillDef 字面量本身不被改写（内容期只读）。
function runtimeSkill(def) { return { ...def, fx: def.presentation.fx }; }

module.exports = { SKILL_ASSETS, SKILL_META, STATUS_ASSETS, STATUS_META, SHAPE_PARAMS, TALENT_IDS, COUNTER_TALENT, COUNTER_WARD_TALENT, runtimeSkill, runtimeTalent };
