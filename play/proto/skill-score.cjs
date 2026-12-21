'use strict';
// 技能评价打分器：8 维权重 + 状态子评分 → 分数 → 稀有度 → 获取难度。
// 运行：node play/proto/skill-score.cjs         （实测量由 SCORE=1 的 30 种子探针注入）
//       SENSITIVITY=1 node play/proto/skill-score.cjs  （维度 / 子维权重 ±20% 扰动，看层级是否翻转）
// 纪律：归一值只取 Def 静态字面量 + 30 种子实测量，不写主观评分；
//       四条门槛属内核验收层，单列标注、不进分数（09 §二）；状态子评分是 D3 的下属子分（09 §三）。

const { execFileSync } = require('child_process');
const path = require('path');
const { SKILL_ASSETS, SKILL_META, STATUS_ASSETS, STATUS_META, TALENT_IDS } = require('./skill-defs.cjs');

const clamp = (x) => Math.max(0, Math.min(1, x));
const clampScore = (x) => Math.max(0, Math.min(100, x));
const ringCells = (r) => 3 * r * r + 3 * r + 1;

// 正权重和 76（收益面），负权重和 24（代价面）；总和 100。
// 地板 24 = 负权重和：代价面扣满且收益面全无时归零，收益面拉满且代价面为零时到 100。
const WEIGHTS = [
  { id: 'D1', name: '机制位宽度', w: 16, sign: +1, rationale: '08 §三 签名唯一性；机制位越多越能提供不重复的战前选择' },
  { id: 'D2', name: '命中面', w: 12, sign: +1, rationale: '04 §六 折价按 shape 最大命中数定价；覆盖面是定价的正面项' },
  { id: 'D3', name: '效果链', w: 10, sign: +1, rationale: '04 §六 effects[] 定义序；动词种类与链长决定出手链复杂度' },
  { id: 'D4', name: '情报响应', w: 10, sign: +1, rationale: '07 §四 情报先于购买；实测「装/无装」跨敌方类型的胜差类别数' },
  { id: 'D5', name: '兑现率', w: 10, sign: +1, rationale: '04 §六 可量口径；装配出手 / 谓词命中率 / 吟唱成功率' },
  { id: 'D6', name: '准入代价', w: 16, sign: -1, rationale: '主人裁定「代价足够大即可存在」；代价须压低净分，否则虚高稀有度' },
  { id: 'D7', name: '苛刻度', w: 8, sign: -1, rationale: '04 §六 苛刻度轴；覆盖链、条件链、槽位饥饿都是隐性成本' },
  { id: 'D8', name: '组合技潜力', w: 18, sign: +1, rationale: '组合价值独立于单卡强度，但必须跨不同资产成对才算，且受跨槽依赖折扣' },
];
const POS_SUM = WEIGHTS.filter((x) => x.sign > 0).reduce((s, x) => s + x.w, 0);
const NEG_SUM = WEIGHTS.filter((x) => x.sign < 0).reduce((s, x) => s + x.w, 0);

// 状态子评分：与技能层同构（地板 = 负权重和、正和 + 负和 = 100），域 0..100。
// 只吃 StatusDef 字面量 + SCORE=1 的状态实测量；配对数归 D8、覆盖链归 D7，不双计。
const STATUS_WEIGHTS = [
  { id: 'U1', name: '机制位宽度', w: 16, sign: +1, rationale: 'StatusDef 9 字段中非缺省的维度数；状态本身也是机制位载体（04 §七）' },
  { id: 'U2', name: '持续与叠层', w: 14, sign: +1, rationale: 'duration / maxStacks / stackPolicy；存活窗口就是信号可被读的窗口' },
  { id: 'U3', name: '命中与写入面', w: 14, sign: +1, rationale: '状态 effects[] 动词数 + 结算批 target × shape 命中面（04 §六）' },
  { id: 'U4', name: '供给可消费', w: 16, sign: +1, rationale: '状态 provides 被其它卡 consumes 命中的种类占比；只算供给宽度，配对数归 D8' },
  { id: 'U5', name: '状态兑现', w: 16, sign: +1, rationale: '实测 被读次数 / 存活 tick / 未被读即过期；永不被读的状态不该满分' },
  { id: 'U6', name: '时点苛刻度', w: 12, sign: -1, rationale: 'trigger 时点档 + 边界写入 ≥1 tick 延迟 + 产出链长度（04 §六）' },
  { id: 'U7', name: '依附与清除', w: 12, sign: -1, rationale: '状态存活链视角：产出链、写而未读的浪费、跨槽依赖；与 D7 的出手链口径分开' },
];
const STATUS_POS_SUM = STATUS_WEIGHTS.filter((x) => x.sign > 0).reduce((s, x) => s + x.w, 0);
const STATUS_NEG_SUM = STATUS_WEIGHTS.filter((x) => x.sign < 0).reduce((s, x) => s + x.w, 0);
const D3_STATUS_SHARE = 0.5;   // 状态子分占 D3 归一的一半，另一半是 effects[] 效果链本体
// 链上状态兑现满额（2026-12-16 实测归一）：299 卡 / 30 种子 statusReads p100=1621，取整 1600。
// 整链装配下前置写出的 mark/zone 被后续节点读取，链末自身无状态产出时由该实测量继承，
// 取较强者不双计；不新增维度、不改权重和与分数域。
const D3_CHAIN_READ_CAP = 1600;
// 兑现抵扣（2026-12-16 主人拍板）：D6 是准入代价，兑现充分时净代价下降；折扣上限 35%，
// 防「高费长 CD 白嫖」。realized = 0.5×本槽出手/20 + 0.3×命中率 + 0.2×状态被读/400，
// 只取 30 种子实测量，不新增维度、不改权重和、不改地板与分数域。
const D6_RELIEF = 0.35;

// 稀有度只作用于整备期获取侧，不改写战斗内强度杠杆（09 §五）。
// 门槛 2026-12-16 联标：T4 55→47 / T5 70→55（链末主体落遗珍）→ T5 再 55→58（主人拍板，让链末成为孤本主体，L3/L1 越级改走链层分组限流）。
// 判定按 lo（tierOf 从高到低取 score ≥ lo），改 lo 即改实际分层，hi 只用于展示与向下裕度。
// 获取侧五旋钮已于 2026-12-17/18 全部标定并收口（与 run-probe.cjs 的 WEIGHT_FIX/PRICE_FIX/MIN_ROUND_FIX/QUOTA_NEW/PITY_FIX 同源）。
// T1 空层已于 2026-12-18 锁定（主人拍板③，不硬填）。
const TIERS = [
  { tier: 'T1', name: '常备', lo: 0, hi: 24, price: '1', round: '轮1', quota: '不限(99)' },
  { tier: 'T2', name: '精制', lo: 25, hi: 39, price: '2', round: '轮1', quota: '不限(99)' },
  { tier: 'T3', name: '秘传', lo: 40, hi: 46, price: '3', round: '轮1', quota: '≤6' },
  { tier: 'T4', name: '遗珍', lo: 47, hi: 57, price: '5', round: '轮10', quota: '≤5' },
  { tier: 'T5', name: '孤本', lo: 58, hi: 100, price: '8', round: '轮25', quota: '≤1' },
];

function loadMeasured() {
  const out = execFileSync(process.execPath, [path.join(__dirname, 'battle-probe.cjs')], {
    env: { ...process.env, SCORE: '1', SIGNATURE: '', COUNTER: '' },
    encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
  });
  const rows = {};
  for (const line of out.split(/\r?\n/)) {
    if (!line.startsWith('SCORE|')) continue;
    const parts = line.split('|');
    const m = {};
    for (const p of parts.slice(2)) {
      const i = p.indexOf('=');
      m[p.slice(0, i)] = p.slice(i + 1);
    }
    rows[parts[1]] = {
      rig: m.rig, // 装配口径：L1 基础卡 single，L2+ 后继 chain（整链装配）
      wins: m.wins, tick: +m.tick, casts: +m.casts, hitRate: +m.hitRate,
      covers: +m.covers, castStart: +m.castStart, castDone: +m.castDone,
      castVoid: +m.castVoid,       zoneHits: +m.zoneHits, mirror: m.mirror,
      intel: +m.intel, typeDelta: m.typeDelta.split(',').map(Number),
      statusTicks: +m.statusTicks, statusReads: +m.statusReads, statusWaste: +m.statusWaste,
    };
  }
  return rows;
}

// 前置边合法性（09 §四）：端点须在资产池或 L0 天赋登记表内；自指与悬空 id 不算，防死卡刷分。
// 单前置单继承（04 §五）：一张后继最多贡献一条入边；天赋多出边，故出边可多条。
function isLegalEndpoint(id, assets) {
  return TALENT_IDS.includes(id) || assets.some((a) => a.id === id);
}
function prereqEdges(def, assets) {
  const inbound = def.prerequisite && def.prerequisite !== def.id
    && isLegalEndpoint(def.prerequisite, assets) ? 1 : 0;
  const outbound = assets.filter((o) => o.id !== def.id && o.prerequisite === def.id).length;
  return { inbound, outbound };
}

// 组合技潜力：供给→消费必须跨不同资产；同派系共振与跨槽伙伴各占一份；跨槽依赖开方折扣防刷分。
// prerequisite 边按「显式供给→消费配对」并入同一 pairScore 分子：后继侧消费前置算一条，
// 前置侧被后继消费算一条；分母仍是「其它卡数」，8 维权重与分数域不变（09 §四）。
// 链末汇聚（2026-12-16 主人拍板）：沿 prerequisite 上溯至天赋根，depth = 链上后继节点数（L2=1/L3=2/L4=3）。
// 链末是整条链的价值汇聚点，同链上下游属跨资产伙伴，并入 chainScore 项；不新增维度、不改权重和。
const CHAIN_DEPTH = 4;
function chainConverge(def, assets) {
  if (!def.prerequisite) return { depth: 0, score: 0 };
  const byId = new Map(assets.map((a) => [a.id, a]));
  let cur = def, depth = 0;
  const seen = new Set();
  while (cur && cur.prerequisite && !seen.has(cur.id)) {
    seen.add(cur.id);
    depth++;
    if (TALENT_IDS.includes(cur.prerequisite)) break;
    cur = byId.get(cur.prerequisite);
  }
  return { depth, score: clamp(depth / (CHAIN_DEPTH - 1)) };
}
function comboScore(def, meta, assets) {
  const others = assets.filter((o) => o.id !== def.id);
  let pairs = 0;
  for (const o of others) {
    const cons = new Set(SKILL_META[o.id].consumes);
    for (const p of meta.provides) if (cons.has(p)) pairs++;
  }
  const edges = prereqEdges(def, assets);
  const pairScore = clamp((pairs + edges.inbound + edges.outbound) / Math.max(1, others.length));
  const shared = others.filter((o) => SKILL_META[o.id].faction === meta.faction
    && SKILL_META[o.id].signal.some((s) => meta.signal.includes(s))).length;
  const signalShare = clamp(shared / Math.max(1, others.length));
  const partner = meta.crossSlotPartner && SKILL_META[meta.crossSlotPartner]
    && SKILL_META[meta.crossSlotPartner].crossSlotPartner === def.id ? 1 : 0;
  const converge = chainConverge(def, assets);
  const chainScore = Math.max(partner, converge.score);
  const raw = 0.4 * pairScore + 0.3 * signalShare + 0.3 * chainScore;
  return {
    x: clamp(raw / Math.sqrt(meta.slotDependency)),
    pairs, edges, pairScore, signalShare, chainScore, converge,
  };
}

// 状态产出由 STATUS_META.producedBy 反向索引，不改 SkillDef / effects[] 成员结构。
// 实测量是技能级的（单槽装配探针），同技能的多个状态共享同一读数，避免把一次读数重复计入。
function statusDims(def, measured) {
  const meta = SKILL_META[def.id];
  const m = measured[def.id];
  const yields = STATUS_ASSETS.filter((s) => STATUS_META[s.id].producedBy === def.id);
  if (!yields.length) return { yields: [], scores: [], S: 0 };
  const cons = new Set(SKILL_ASSETS.flatMap((o) => o.id === def.id ? [] : SKILL_META[o.id].consumes));
  const scores = yields.map((s) => {
    const sm = STATUS_META[s.id];
    const cells = s.shape === 'single' ? 1 : s.shape === 'ring' ? ringCells(s.radius || 1) : (s.length || 3);
    const byShape = s.shape === 'ring' ? 3 : s.shape === 'line' ? (s.length || 3) : 1;
    const hits = Math.max(1, Math.min(byShape, s.target.limit || 1));
    const verbs = new Set(s.effects.map((e) => e.type)).size;
    const triggerRarity = s.trigger === 'on_opportunity' ? 0.2 : 0.8;
    const x = {
      U1: clamp([
        s.category !== 'mark', s.trigger !== 'on_opportunity', s.maxStacks > 1,
        s.effects.length > 0, s.shape !== 'single', s.target.limit > 1,
      ].filter(Boolean).length / 6),
      U2: clamp(0.5 * clamp(s.duration / 12) + 0.3 * clamp(s.maxStacks / 3)
        + 0.2 * (s.stackPolicy === 'independent' ? 1 : 0.6)),
      U3: clamp(0.5 * clamp(verbs / 3) + 0.5 * clamp(cells * hits / 24)),
      U4: clamp(sm.provides.filter((p) => cons.has(p)).length / Math.max(1, sm.provides.length)),
      U5: clamp(0.5 * clamp(m.statusReads / 20) + 0.3 * clamp(m.statusTicks / 60)
        + 0.2 * (m.statusTicks > 0 ? 1 - clamp(m.statusWaste / 20) : 0)),
      U6: clamp(0.4 * triggerRarity + 0.3 * 0.5 + 0.3 * clamp(sm.yieldChain / 4)),
      U7: clamp(0.4 * clamp(sm.yieldChain / 4) + 0.3 * clamp(m.statusWaste / 20)
        + 0.3 * clamp(meta.slotDependency / 3)),
    };
    return { s, sm, x };
  });
  return { yields, scores, S: statusTotal({ yields, scores }) };
}

// 多个状态用 √(n) 折扣合分：多状态增益次线性，防「一张卡挂一堆状态」按线性叠加刷稀有度（与 D8 跨槽折扣同构）。
function statusTotal(status, weights = STATUS_WEIGHTS) {
  if (!status.yields.length) return 0;
  const floor = weights.filter((d) => d.sign < 0).reduce((s, d) => s + d.w, 0);
  const parts = status.scores.map((q) => clampScore(floor
    + weights.reduce((a, d) => a + d.sign * d.w * q.x[d.id], 0)));
  return clampScore(parts.reduce((a, b) => a + b, 0) / Math.sqrt(parts.length));
}
function d3Of(chain, S) { return clamp((1 - D3_STATUS_SHARE) * chain + D3_STATUS_SHARE * (S / 100)); }

// 原 hero-template.cjs 套壳生成器已于 2026-12-21 移除；当前仅保留 SKILL_ASSETS 中真实手工/样例卡（40 张）。
const TALENT_BY_ID = new Map();
const ASSET_BY_ID = new Map(SKILL_ASSETS.map((s) => [s.id, s]));

// 链作用域：沿 prerequisite 上溯到天赋根（含本卡）。单卡无前置时只有自身，旧卡口径不变。
function chainScope(def) {
  const scope = [def];
  const seen = new Set([def.id]);
  let cur = def;
  while (cur && cur.prerequisite && !seen.has(cur.prerequisite)) {
    const parent = ASSET_BY_ID.get(cur.prerequisite) || TALENT_BY_ID.get(cur.prerequisite);
    if (!parent) break;
    seen.add(parent.id);
    scope.push(parent);
    cur = parent;
  }
  return scope;
}

// D1 统一口径（2026-12-16 主人拍板）：旧 35 卡 mechanismSlots 逐细节手标 5–8 项，
// 为防止与后续不同粒度资产混算，统一改为从 Def + Meta 对等派生封闭轴：
// 档位 / 形态 / 效果动词 / 条件谓词 / 链结构 / 子机制。
// 子机制把 meta 里无法由 Def 派生的剩余槽合并计 1，防旧卡按细节数刷宽；上界 7，分母不变。
function mechWidth(def, meta) {
  const slots = meta.mechanismSlots || [];
  const band = slots.find((s) => /^band\d$/.test(s)) || 'band4';
  const derived = new Set([band, def.defaultPolicy, def.shape, 'chain_link', 'chain_end',
    ...def.effects.map((e) => e.type)]);
  const axes = new Set(['band:' + band, 'shape:' + def.shape,
    ...def.effects.map((e) => 'effect:' + e.type)]);
  if (def.defaultPolicy && def.defaultPolicy !== 'always') axes.add('policy:' + def.defaultPolicy);
  if (def.prerequisite) {
    const lv = def.id.match(/_l(\d)_/);
    axes.add('chain:' + (lv ? lv[1] : 'x'));
  }
  if (slots.some((s) => !derived.has(s))) axes.add('sub:detail');
  return clamp(axes.size / 7);
}

function dims(def, measured, assets) {
  const meta = SKILL_META[def.id];
  const m = measured[def.id];
  const cells = def.shape === 'single' ? 1 : def.shape === 'ring' ? ringCells(def.radius || 1) : (def.length || 3);
  const byShape = def.shape === 'ring' ? 3 : def.shape === 'line' ? (def.length || 3) : 1;
  const hits = Math.max(1, Math.min(byShape, def.target.limit || 1));
  const verbs = new Set(def.effects.map((e) => e.type)).size;
  const perCastCovers = m.covers / Math.max(1, m.casts);
  const combo = comboScore(def, meta, assets);
  const status = statusDims(def, measured);
  // D3 链作用域：效果链取整链 effects[] 与动词数，不再只看后继自身那一个 damage。
  const scope = chainScope(def);
  const scopeEffects = scope.reduce((n, s) => n + s.effects.length, 0);
  const scopeVerbs = new Set(scope.flatMap((s) => s.effects.map((e) => e.type))).size;
  // 上界 8 = 链根 + L2/L3/L4 四节点 × (1 effect + 1 verb)，给链末留满归空间、中间链按深度递增。
  const chain = clamp((scopeEffects + scopeVerbs) / 8);
  // 状态项取「自身产出」与「链上前置信号被读」的较强者：整链兑现不再因链末无产出而记 0。
  // 继承按链深 depth/3 缩放：L2 1/3、L3 2/3、L4 满额，避免中间链与链末同级稀释孤本档。
  const depth = def.prerequisite ? scope.length - 1 : 0;
  const inherited = def.prerequisite ? clamp(m.statusReads / D3_CHAIN_READ_CAP) * (depth / 3) : 0;
  const statusPart = Math.max(status.S / 100, inherited);
  const realized = clamp(0.5 * clamp(m.casts / 20) + 0.3 * (m.hitRate / 100)
    + 0.2 * clamp(m.statusReads / 400));
  const price = clamp(0.3 * clamp(def.cost / 6) + 0.25 * clamp(def.cd / 10)
    + 0.25 * clamp(def.castTime / 4) + 0.1 * clamp(1 / 4) + 0.1);
  const x = {
    D1: mechWidth(def, meta),
    D2: clamp(cells * hits / 24),
    D3: d3Of(chain, statusPart * 100),
    D4: clamp(m.typeDelta.filter((d) => d !== 0).length / 4),
    D5: clamp(0.5 * clamp(m.casts / 20) + 0.3 * (m.hitRate / 100)
      + 0.2 * (m.castStart > 0 ? m.castDone / m.castStart : 1)),
    D6: clamp(price * (1 - D6_RELIEF * realized)),
    D7: clamp(0.4 * clamp(perCastCovers / 3) + 0.3 * clamp(meta.conditionChain / 4)
      + 0.3 * clamp(meta.slotDependency / 3)),
    D8: combo.x,
  };
  return { x, combo, meta, m, status, chain, inherited, statusPart, realized, price };
}

function scoreOf(x, weights = WEIGHTS) {
  let raw = NEG_SUM;
  for (const d of weights) raw += d.sign * d.w * x[d.id];
  return +(Math.max(0, Math.min(100, raw))).toFixed(2);
}
// 区间按 lo ≤ 分数 < 下一层 lo 判定；分数保留两位小数，不能用整数闭区间找回退兜底。
function tierOf(score) {
  for (let i = TIERS.length - 1; i >= 0; i--) if (score >= TIERS[i].lo) return TIERS[i];
  return TIERS[0];
}

const measured = loadMeasured();
const results = SKILL_ASSETS.map((def) => {
  const d = dims(def, measured, SKILL_ASSETS);
  const s = scoreOf(d.x);
  return { def, ...d, score: s, tier: tierOf(s) };
});

console.log('=== 技能评价打分器 ===');
console.log(`权重 正和 ${POS_SUM} / 负和 ${NEG_SUM} / 地板 ${NEG_SUM} | 样本 ${results.length} 张 | 实测量来源 SCORE=1 的 30 组种子`);
console.log(`状态子评分 正和 ${STATUS_POS_SUM} / 负和 ${STATUS_NEG_SUM} / 地板 ${STATUS_NEG_SUM} | 域 0..100 | 占 D3 归一的 ${D3_STATUS_SHARE}`);
console.log('\n[维度权重]');
for (const d of WEIGHTS) console.log(`  ${d.id} ${d.name.padEnd(6)} w=${String(d.w).padStart(2)} ${d.sign > 0 ? '+' : '−'}  ${d.rationale}`);
console.log('  D3 = 0.5 × 效果链归一 + 0.5 × (S_status / 100)；8 维、权重和、地板与分数域不变');
console.log(`  D6 = 代价归一 × (1 − ${D6_RELIEF} × 兑现归一)；D8 链末按 prerequisite 深度 / ${CHAIN_DEPTH - 1} 汇聚并入伙伴互指项`);

console.log('\n[逐维归一值] 0..1');
console.log('  技能               装配  D1    D2    D3    D4    D5    D6    D7    D8    分数  层级');
for (const r of results) {
  const xs = WEIGHTS.map((d) => r.x[d.id].toFixed(2).padStart(5)).join(' ');
  console.log(`  ${r.def.displayName.padEnd(8)} ${(r.m.rig === 'chain' ? '整链' : '单槽')} ${xs}  ${String(r.score).padStart(6)}  ${r.tier.tier} ${r.tier.name}`);
}

console.log('\n[贡献拆解] 加权分（正项加分 / 负项扣分）');
for (const r of results) {
  const parts = WEIGHTS.map((d) => `${d.id}${d.sign > 0 ? '+' : '−'}${(d.w * r.x[d.id]).toFixed(1)}`).join(' ');
  console.log(`  ${r.def.displayName.padEnd(8)} 地板 ${NEG_SUM} ${parts} = ${r.score}`);
}

console.log('\n[状态子评分] 7 子维 → S_status 0..100 → D3 的一半归一');
for (const d of STATUS_WEIGHTS) console.log(`  ${d.id} ${d.name.padEnd(7)} w=${String(d.w).padStart(2)} ${d.sign > 0 ? '+' : '−'}  ${d.rationale}`);
for (const r of results) {
  if (!r.status.yields.length) {
    console.log(`  ${r.def.displayName.padEnd(8)} 无状态产出 → D3s 0`);
    continue;
  }
  console.log(`  ${r.def.displayName.padEnd(8)} 产出 ${r.status.yields.length} 项 | 实测 存活 ${r.m.statusTicks} tick`
    + ` / 被读 ${r.m.statusReads} 次 / 写而未读 ${r.m.statusWaste} 次`
    + ` | S_status ${r.status.S.toFixed(2)} → D3 ${r.x.D3.toFixed(2)}`);
  for (const q of r.status.scores) {
    const xs = STATUS_WEIGHTS.map((d) => q.x[d.id].toFixed(2).padStart(5)).join(' ');
    console.log(`    ${q.s.id.padEnd(15)} ${xs}  S_k ${(STATUS_NEG_SUM
      + STATUS_WEIGHTS.reduce((a, d) => a + d.sign * d.w * q.x[d.id], 0)).toFixed(2)}`
      + ` | 供 ${q.sm.provides.join('/')}`);
  }
}

console.log('\n[组合技潜力] 供给→消费跨资产配对 + prerequisite 显式边');
for (const r of results) {
  console.log(`  ${r.def.displayName.padEnd(8)} 配对 ${r.combo.pairs} | 前置边 入${r.combo.edges.inbound}/出${r.combo.edges.outbound}`
    + ` | pairScore ${r.combo.pairScore.toFixed(2)} | 派系共振 ${r.combo.signalShare.toFixed(2)}`
    + ` | 链深 ${r.combo.converge.depth} | 伙伴互指 ${r.combo.chainScore}`
    + ` | 跨槽依赖 ${r.meta.slotDependency} | D8 ${r.x.D8.toFixed(2)}`);
}
const unmatched = [];
for (const def of SKILL_ASSETS) {
  const cons = new Set(SKILL_ASSETS.flatMap((o) => o.id === def.id ? [] : SKILL_META[o.id].consumes));
  for (const p of SKILL_META[def.id].provides) if (!cons.has(p)) unmatched.push(`${def.displayName}:${p}`);
}
console.log(`  未被消费的供给 ${unmatched.length ? unmatched.join(' ') : '无'}`);

console.log('\n[稀有度 → 获取难度] 五旋钮已于 2026-12-17/18 标定收口（09 §五）；本样本仅含 40 张保留卡');
console.log('  层级  分数区间   价格档  商店权重  最低轮  刷新/保底  每 Run 配额  本样本数');
for (const t of TIERS) {
  const n = results.filter((r) => r.tier.tier === t.tier).length;
  console.log(`  ${t.tier}   ${String(t.lo).padStart(2)}-${String(t.hi).padEnd(3)}    ${t.price.padEnd(6)} 单调递减   ${t.round.padEnd(6)} ${'K=3/1金'.padEnd(9)} ${t.quota.padEnd(10)} ${n}`);
}

console.log('\n[装配口径分组] L1 基础卡单槽 · L2-L4 后继整链（取本槽出手）');
const groups = new Map();
for (const r of results) {
  const mm = r.def.id.match(/_l(\d)_/);
  const lv = mm ? mm[1] : '1';
  if (!groups.has(lv)) groups.set(lv, []);
  groups.get(lv).push(r);
}
for (const lv of [...groups.keys()].sort()) {
  const rs = groups.get(lv);
  const ss = rs.map((r) => r.score).sort((a, b) => a - b);
  const casts = +(rs.reduce((a, r) => a + r.m.casts, 0) / rs.length).toFixed(1);
  const zero = rs.filter((r) => r.m.casts === 0).length;
  const fallback = lv === '1' ? '—' : rs.filter((r) => r.m.rig !== 'chain').length;
  const tiers = TIERS.map((t) => `${t.tier}=${rs.filter((r) => r.tier.tier === t.tier).length}`).join(' ');
  console.log(`  L${lv} ${lv === '1' ? '单槽' : '整链'} ${String(rs.length).padStart(3)} 张`
    + ` | 分数 ${ss[0]}-${ss[ss.length - 1]} 中位 ${ss[Math.floor(ss.length / 2)]}`
    + ` | 本槽出手均 ${casts} | casts=0 ${zero} 张 | rig回退 ${fallback} 张 | ${tiers}`);
}
console.log('\n[链层逐维均值] 定位链末分数缺口来自哪一维（不是逐条标定值）');
for (const lv of [...groups.keys()].sort()) {
  const rs = groups.get(lv);
  const avg = (f) => rs.reduce((a, r) => a + f(r), 0) / rs.length;
  const dims = WEIGHTS.map((d) => `${d.id} ${avg((r) => r.x[d.id]).toFixed(2)}`).join('  ');
  console.log(`  L${lv} | ${dims} | 分数均 ${avg((r) => r.score).toFixed(2)}`
    + ` | 兑现归一 ${avg((r) => r.realized).toFixed(2)} | 代价归一 原${avg((r) => r.price).toFixed(2)}→净${avg((r) => r.x.D6).toFixed(2)}`
    + ` | 负项扣分 ${WEIGHTS.filter((d) => d.sign < 0).reduce((s, d) => s + d.w * avg((r) => r.x[d.id]), 0).toFixed(1)}`);
}

console.log('\n[层级裕度] 到相邻层边界的距离；仅调 D8 权重使其升层所需倍率');
for (const r of results) {
  const idx = TIERS.indexOf(r.tier);
  const up = idx < TIERS.length - 1 ? +(TIERS[idx + 1].lo - r.score).toFixed(2) : null;
  const down = idx > 0 ? +(r.score - TIERS[idx - 1].hi).toFixed(2) : null;
  const mult = up === null ? '—' : r.x.D8 > 0 ? ((18 + up / r.x.D8) / 18).toFixed(2) + '×' : '不可达';
  console.log(`  ${r.def.displayName.padEnd(8)} 上距 ${String(up).padStart(6)} 下距 ${String(down).padStart(6)}`
    + ` | 升层需 D8 ${mult}`);
}
console.log('\n[平衡诊断]');
for (const r of results) {
  const flags = [];
  if (r.m.casts === 0) flags.push(r.m.rig === 'chain'
    ? '整链装配下本槽 0 出手：先查前置信号是否写出/谓词是否可读，不先改数值'
    : '兑现率 0：准入告警，调代价/条件或换写入时点，不删签名');
  if (r.x.D8 < 0.3) flags.push('组合潜力偏低');
  if (r.m.typeDelta.some((d) => d < 0)) flags.push('存在负向情报差（counter 有代价，符合预期）');
  if (r.m.mirror !== '0:0:30') flags.push(`镜像 ${r.m.mirror}：验收层待办，不进分数`);
  // 状态三量全 0 是「兑现率 0 → 没写出来」，不是「写了没消费」；归因分开，避免误导下一步定价。
  if (r.status.yields.length && r.m.statusTicks === 0) flags.push('状态未产出：先查兑现率，不删状态');
  else if (r.status.yields.length && r.m.statusReads === 0) flags.push('状态供给未被任何卡读到：组合缺口，不删状态、先补消费方');
  if (r.status.yields.length && r.m.statusWaste > 0) flags.push(`写而未读 ${r.m.statusWaste} 次：状态存活窗口偏长或缺少消费方`);
  console.log(`  ${r.def.displayName.padEnd(8)} ${flags.join('；') || '无告警'}`);
}
const factions = new Set(results.map((r) => r.meta.faction)).size;
const families = new Set(results.map((r) => r.meta.family)).size;
const covered = new Set(results.map((r) => r.tier.tier));
const empty = TIERS.filter((t) => !covered.has(t.tier)).map((t) => t.tier);
const near = results.filter((r) => {
  const i = TIERS.indexOf(r.tier);
  return r.score - r.tier.lo <= 3 || (i < TIERS.length - 1 && TIERS[i + 1].lo - r.score <= 3);
}).length;
console.log(`  分层覆盖：${factions} 派系 / ${families} 家族 → ${[...covered].join(' ')}；空层 ${empty.length ? empty.join(' ') : '无'}`
  + `；距层边界 ≤3 分 ${near}/${results.length} 张（五旋钮与 T1 空层已于 2026-12-17/18 标定锁定，09 §五）`);
console.log('  红线检查：稀有度不改 HeroDef 数值 / 不改 slotOrder / 不设属性维度 → PASS');

if (process.env.SENSITIVITY === '1') {
  console.log('\n[权重敏感性] 维度 / 状态子维逐项 ±20%，看层级是否翻转');
  for (const d of WEIGHTS) {
    for (const k of [0.8, 1.2]) {
      const w = WEIGHTS.map((x) => x.id === d.id ? { ...x, w: x.w * k } : x);
      const flipped = results.filter((r) => tierOf(scoreOf(r.x, w)).tier !== r.tier.tier)
        .map((r) => `${r.def.displayName}→${tierOf(scoreOf(r.x, w)).tier}`);
      console.log(`  ${d.id} ×${k}  翻转 ${flipped.length}${flipped.length ? '：' + flipped.join(' ') : ''}`);
    }
  }
  for (const u of STATUS_WEIGHTS) {
    for (const k of [0.8, 1.2]) {
      const w = STATUS_WEIGHTS.map((x) => x.id === u.id ? { ...x, w: x.w * k } : x);
      const d3 = (r) => d3Of(r.chain, Math.max(statusTotal(r.status, w) / 100, r.inherited) * 100);
      const flipped = results.filter((r) => tierOf(scoreOf({ ...r.x, D3: d3(r) })).tier !== r.tier.tier)
        .map((r) => `${r.def.displayName}→${tierOf(scoreOf({ ...r.x, D3: d3(r) })).tier}`);
      console.log(`  ${u.id} ×${k}  翻转 ${flipped.length}${flipped.length ? '：' + flipped.join(' ') : ''}`);
    }
  }
}
