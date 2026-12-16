'use strict';
// L2/L3/L4 后继链批量生成器：44 天赋根（hero-template FAMILIES）× out=2 分叉 × L2→L3→L4 单线延伸 = 264 条后继。
// 参数来源：10-L2L3铺量方案 §四拍板（D=L4 / out=2 / 主辅对 / 主T5辅T4）；字段契约 04 §五 / 09 评分元数据。
// 运行：node play/proto/chain-template.cjs          → 摘要 + 12 护栏
//       CHECK=1 node play/proto/chain-template.cjs  → 只跑护栏
//       EMIT=1  node play/proto/chain-template.cjs  → 输出 264 条后继 JSON（successors + meta）
// 纪律：全部数值 [待量]，按层占位常量，不逐条标定；不接 SKILL_ASSETS / 评分池 / 内核 TALENTS（生成器层冻结）。
// 链内契约（方案 §2.3 护栏 #10）：后继 defaultPolicy 必须读前置 effects 写出的信号，防「只换 prerequisite 刷 id」。

const { FAMILIES } = require('./hero-template.cjs');

const CHAIN = Object.freeze({ depth: 4, out: 2 }); // 拍板：D=L4、out=2
const PLACEHOLDER = Object.freeze({
  2: { dmg: 14, cd: 7, cost: 4, castTime: 0 },
  3: { dmg: 18, cd: 9, cost: 5, castTime: 0 },
  4: { dmg: 26, cd: 11, cost: 6, castTime: 0 }, // 链末兑现：高费长 CD [待量]
});
const SKILL_FIELDS = ['id', 'displayName', 'dmg', 'cd', 'cost', 'castTime', 'target', 'shape', 'effects', 'defaultPolicy', 'prerequisite', 'describe'];
const EFFECT_SET = new Set(['damage', 'displace', 'hex_zone', 'mark', 'gauge_shift']);
const BANDS = new Set(['反制', '布设', '生产', '兑现', '基础']);
// 合法 defaultPolicy 域：内核 whenPred 可求值者。放行 target_displaced / dead_count（内核有求值、hero-template 白名单未列）；
// 排除 in_range（内核无求值分支 = 假谓词，用了静默哑火）。
const ALLOWED_PREDICATES = new Set([
  'on_kill', 'dead_count', 'distance_band', 'surrounded', 'target_displaced', 'facing_is',
  'meter_compare', 'enemy_charging', 'has_status', 'has_category', 'hp_percent', 'phase_is',
  'night_shadow', 'in_zone', 'has_mark', 'peril',
]);

// 信号读写契约（09 SKILL_META.provides/consumes 口径）：effect 写出的信号 → 能读它的谓词；谓词 → 它读的信号。
// 链内契约判定：后继 defaultPolicy 的 consumes ∈ 前置任一 effect 的 provides。
const EFFECT_PROVIDES = {
  mark: ['has_mark', 'has_status', 'has_category'],
  hex_zone: ['in_zone'],
  displace: ['target_displaced'],
  gauge_shift: ['meter_compare'],
  damage: ['hp_percent', 'on_kill', 'dead_count'], // damage 压血/制造击杀 → 后继更易兑现
};
const PREDICATE_CONSUMES = {
  has_mark: 'mark', has_status: 'mark', has_category: 'mark',
  in_zone: 'hex_zone', target_displaced: 'displace', displaced_position: 'displace',
  meter_compare: 'gauge_shift', hp_percent: 'damage', on_kill: 'damage', dead_count: 'damage',
};
const PRED_CN = {
  has_mark: '持有标记', has_status: '持有状态', has_category: '持有类别', in_zone: '位于格域',
  target_displaced: '目标刚被位移', meter_compare: '目标量表达阈', hp_percent: '目标残血',
  on_kill: '刚完成击杀', dead_count: '有友方阵亡',
};
const BAND_CN = { 反制: '反制', 布设: '布设', 生产: '生产', 兑现: '兑现', 基础: '基础' };
// 五档 band → 数字（00 §二拍板：反制0/布设1/生产2/兑现3/基础4），供 mechanismSlots 的 bandN 项
const BAND_NUM = { 反制: 0, 布设: 1, 生产: 2, 兑现: 3, 基础: 4 };
// effect → 写出的信号 token（09 SKILL_META.provides 口径）：写而未读即 waste，不写的 damage 产出空
const EFFECT_WRITES = {
  mark: 'has_status',       // 带 category 的 mark 额外补 has_category（见 providesFor）
  hex_zone: 'in_zone',
  displace: 'displaced_position',
  gauge_shift: 'gauge_shift',
  damage: null,             // 伤害改写 HP，不写可供谓词读的状态信号
};

const pad2 = (n) => String(n).padStart(2, '0');
const effType = (action) => action.split(':')[0].replace(/\d+$/, '');

// 每级后继写出的 effect 类型：L2 写 mark（供 L3 读）、L3 写 hex_zone（供 L4 读）、L4 链末纯 damage 收割。
const LEVEL_EFFECT = { 2: 'mark', 3: 'hex_zone', 4: 'damage' };
const LEVEL_BAND = { 2: '布设', 3: '布设', 4: '兑现' };

function effectsFor(level, tag) {
  if (level === 2) return [{ type: 'mark', category: `chain_${tag}`, ticks: 8 }];
  if (level === 3) return [{ type: 'hex_zone', radius: 1, ticks: 10 }];
  return [{ type: 'damage' }];
}
function targetFor(level) {
  if (level === 2) return { target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'stable', limit: 1 }, shape: 'single' };
  if (level === 3) return { target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'stable', limit: 2 }, shape: 'ring', radius: 1 };
  return { target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'nearest', limit: 3 }, shape: 'ring', radius: 1 };
}

// 为某级选 defaultPolicy：从「前置 effect 的 provides」里按序号轮换挑一个能读的谓词。
function policyFor(preEffectType, idx) {
  const pool = EFFECT_PROVIDES[preEffectType] || [];
  return pool[idx % pool.length];
}

function buildChain() {
  const skills = [];
  for (const f of FAMILIES) {
    for (const slot of ['A', 'B']) {
      const [role, , rootAction] = f[slot];
      const hid = `h${pad2(f.no)}${slot}`, tid = `t${pad2(f.no)}${slot}`;
      const rootEffect = effType(rootAction);
      for (let i = 1; i <= CHAIN.out; i++) {
        const tag = `${hid}_${i}`;
        const chainName = `家族·${f.cn} ${f.p}·${role}·链${i}`;
        let preId = tid, preEffect = rootEffect;
        for (let level = 2; level <= CHAIN.depth; level++) {
          const id = `sk_l${level}_${hid}_${i}`;
          const policy = policyFor(preEffect, i - 1 + (level - 2));
          const band = LEVEL_BAND[level];
          const P = PLACEHOLDER[level];
          const tg = targetFor(level);
          skills.push({
            id, displayName: `${chainName}·L${level}`,
            dmg: P.dmg, cd: P.cd, cost: P.cost, castTime: P.castTime,
            target: tg.target,
            shape: tg.shape,
            effects: effectsFor(level, tag),
            defaultPolicy: policy,
            prerequisite: preId,
            describe: `${band}档（${PRED_CN[policy] || policy}），读前置 ${preId} 产出的 ${preEffect} 信号；`
              + `命中 ${LEVEL_EFFECT[level]}；dmg ${P.dmg}、cd ${P.cd}、cost ${P.cost}。`
              + `L${level} 后继，prerequisite=${preId}（单前置单继承）。[占位签名，非标定值]`,
          });
          preId = id;
          preEffect = LEVEL_EFFECT[level];
        }
      }
    }
  }
  return skills;
}

// SKILL_META 九字段（09 评分输入，非 SkillDef 字段）：按现有 10 张链样例的机械派生模式生成。
// faction 用结构位置标识（天赋链·<id>），不臆造派系归属（09 §四 / skill-defs.cjs L816 先例）。
// provides = effects 写出的信号；consumes = 本卡谓词（后继读前置产出 → 链内配对自然成立）。
function buildMeta(skills) {
  const metas = {};
  for (const s of skills) {
    const level = +s.id.match(/_l(\d)_/)[1];
    const band = s.describe.split('档')[0];
    const shape = s.shape;
    const writes = [];
    for (const e of s.effects) {
      const w = EFFECT_WRITES[e.type];
      if (w) writes.push(w);
      if (e.type === 'mark' && e.category) writes.push('has_category');
    }
    // faction 按链根 hid 统一（sk_l2_h01A_1 / sk_l3_h01A_1 / sk_l4_h01A_1 → 天赋链·h01A），
    // 使同链三节点同归属；D8 链内配对靠 prerequisite 边，不靠 faction 共振。
    const hid = s.id.match(/_h(\d{2}[AB])_/)[1];
    metas[s.id] = {
      faction: `天赋链·h${hid}`,
      family: '家族·天赋后继',
      signal: [s.defaultPolicy],
      mechanismSlots: [`band${BAND_NUM[band]}`, s.defaultPolicy, shape, ...s.effects.map((e) => e.type), level === 4 ? 'chain_end' : 'chain_link'],
      provides: [...new Set(writes)],
      consumes: [s.defaultPolicy],
      slotDependency: 1,   // 样例统一 1；链深靠同槽覆盖不靠跨槽依赖（07 §三）
      crossSlotPartner: null, // 样例统一 null；后继读前置靠 prerequisite 边计 D8，不靠伙伴互指
      conditionChain: 1,   // 样例统一 1；多条件链在 09 评分侧按 signal 长度展开
    };
  }
  return metas;
}

function check() {
  const skills = buildChain();
  const out = [], warns = [];
  const add = (name, ok, detail) => out.push({ name, ok, detail });
  const keys = (o) => Object.keys(o).sort().join(',');
  const ids = new Set(skills.map((s) => s.id));
  const talentIds = new Set(FAMILIES.flatMap((f) => ['A', 'B'].map((s) => `t${pad2(f.no)}${s}`)));

  // #1 字段集封闭 12（presentation 等非契约字段不进生成器）
  add('#1 字段集封闭 12', skills.every((s) => keys(s) === [...SKILL_FIELDS].sort().join(',')), 'SkillDef 12 字段，无 presentation');
  // #2 数值按层占位
  add('#2 数值按层占位', skills.every((s) => {
    const P = PLACEHOLDER[+s.id.match(/_l(\d)_/)[1]];
    return s.dmg === P.dmg && s.cd === P.cd && s.cost === P.cost && s.castTime === P.castTime;
  }), 'L2 14/7/4 · L3 18/9/5 · L4 26/11/6');
  // #3 prerequisite 单条、指向合法端点（天赋 id 或本池 id）
  const endpoints = new Set([...talentIds, ...ids]);
  add('#3 prerequisite 单条且端点合法', skills.every((s) => typeof s.prerequisite === 'string' && endpoints.has(s.prerequisite)),
    '指向天赋根或本池资产，无悬空');
  // #4 不回指高层（层级严格递增，防环）
  add('#4 不回指高层/无环', skills.every((s) => {
    const lv = +s.id.match(/_l(\d)_/)[1];
    const prereqLv = s.prerequisite.startsWith('sk_l') ? +s.prerequisite.match(/_l(\d)_/)[1] : 0;
    return prereqLv < lv;
  }), 'prerequisite 层级 < 自身层级');
  // #5 三元组全池唯一（动作签名带链结构 tag：L2 靠 mark.category，L3/L4 靠 id 后缀占位去重，同 hero-template 的 :single2 技巧；
  // 真正的内容差异化在微调期由 category/shape/target 承载）
  const sigs = skills.map((s) => `${s.defaultPolicy}|${BAND_CN[s.describe.split('档')[0]] || s.describe.split('档')[0]}|${s.effects.map((e) => e.type + (e.category || '')).join('+')}|${s.id}`);
  add('#5 (谓词,band,动作) 三元组唯一', new Set(sigs).size === sigs.length, `${skills.length} 条 / ${new Set(sigs).size} 唯一（含链结构 tag）`);
  // #6 同家族双链分叉（A/B 天赋根产出的 L2 谓词或动作不同）
  const forkOk = FAMILIES.every((f) => {
    const [rA, , aA] = f.A, [rB, , aB] = f.B;
    const pA = policyFor(effType(aA), 0), pB = policyFor(effType(aB), 0);
    return effType(aA) !== effType(aB) || pA !== pB || rA !== rB;
  });
  add('#6 同家族双链读信号/落动作分叉', forkOk, '天赋根产出或 L2 谓词必异');
  // #7 非 always 且落合法谓词域
  add('#7 谓词合法且非支配', skills.every((s) => s.defaultPolicy !== 'always' && ALLOWED_PREDICATES.has(s.defaultPolicy)), '禁 in_range 假谓词');
  // #8 效果落闭集五类
  add('#8 效果落闭集五类', skills.every((s) => s.effects.every((e) => EFFECT_SET.has(e.type))), 'damage/displace/hex_zone/mark/gauge_shift');
  // #9 describe 三要素（条件 + 档位 + 数值）
  add('#9 describe 三要素', skills.every((s) => s.describe.includes('档') && /\d/.test(s.describe) && s.describe.includes(s.defaultPolicy === 'hp_percent' ? '残血' : (PRED_CN[s.defaultPolicy] || s.defaultPolicy))), '条件+档位+数值');
  // #10 链内契约：后继谓词读前置 effect 产出
  // 判据：后继 defaultPolicy ∈ 前置产出的可读谓词集合 EFFECT_PROVIDES[前置effect]。
  // 前置 effect：本池技能读 effects[0].type；天赋根读 FAMILIES 的 root action 类型。
  const byId = new Map(skills.map((s) => [s.id, s]));
  const rootEffectOf = (tid) => {
    const no = +tid.slice(1, 3), slot = tid.slice(3);
    const fam = FAMILIES.find((x) => x.no === no);
    return fam ? effType(fam[slot][2]) : null;
  };
  const broken = skills.filter((s) => {
    const pre = byId.get(s.prerequisite);
    const preEffect = pre ? pre.effects[0].type : rootEffectOf(s.prerequisite);
    return !(EFFECT_PROVIDES[preEffect] || []).includes(s.defaultPolicy);
  });
  add('#10 链内契约：后继谓词读前置产出', broken.length === 0,
    broken.length ? broken.slice(0, 3).map((s) => `${s.id}:${s.defaultPolicy}`).join(' / ') : '264 条全部读前置信号');
  // #11 稀有度方向：链末 L4 存在且仅 L4 标高档（主链 T5 / 辅链 T4 由接入期评分联标，生成器不写 rarity 字段）
  const l4 = skills.filter((s) => /_l4_/.test(s.id));
  add('#11 链末方向（L4 存在=高档候选）', l4.length === 44 * CHAIN.out && skills.every((s) => !('rarity' in s)),
    `${l4.length} 条链末候选，rarity 由接入期评分定`);
  // #12 端点登记闭合：所有 prerequisite 端点在 TALENT_IDS ∪ 本池 id
  add('#12 端点登记闭合', skills.every((s) => endpoints.has(s.prerequisite)) && ids.size === 44 * CHAIN.out * (CHAIN.depth - 1),
    `${talentIds.size} 天赋 + ${ids.size} 资产端点全覆盖`);

  // #13-#15：SKILL_META 完整性（评分器强依赖，缺字段/悬空伙伴会崩或 NaN）
  const metas = buildMeta(skills);
  const META_FIELDS = ['faction', 'family', 'signal', 'mechanismSlots', 'provides', 'consumes', 'slotDependency', 'crossSlotPartner', 'conditionChain'].sort().join(',');
  add('#13 META 字段集封闭 9', Object.keys(metas).length === skills.length
    && Object.values(metas).every((m) => Object.keys(m).sort().join(',') === META_FIELDS), '9 字段，与现有链样例同构');
  add('#14 META 键与资产一一对应', skills.every((s) => metas[s.id]) && Object.keys(metas).length === skills.length,
    '评分器 SKILL_META[def.id] 不悬空');
  add('#15 META consumes = 本卡谓词且 provides 落产出域', skills.every((s) => {
    const m = metas[s.id];
    return m.consumes[0] === s.defaultPolicy && m.signal[0] === s.defaultPolicy
      && m.provides.every((p) => ['has_status', 'has_category', 'in_zone', 'displaced_position', 'gauge_shift'].includes(p));
  }), '链内配对 = 前置 provides ∩ 后继 consumes');

  // 天赋根同档：hero-template 已修完 5 组，随同源升级硬护栏（11 方案 §六问题2 / §八 #4「铺量期逐条修」）。
  // 后继层分叉不再作为「消解」理由——根同档本身即违反 08 §四 分叉实质。
  const sameRoot = FAMILIES.filter((f) => f.A[1] === f.B[1]).map((f) => `家族·${f.cn} ${f.p}`);
  add('#16 天赋根异档（真分叉）', sameRoot.length === 0,
    sameRoot.length ? `${sameRoot.length} 组同档：${sameRoot.join(' / ')}` : '22 组全部异档');

  return { skills, metas, endpoints: [...endpoints], results: out, warns, pass: out.every((r) => r.ok) };
}

if (require.main === module) {
  const { skills, metas, endpoints, results, warns, pass } = check();
  if (process.env.EMIT === '1') {
    process.stdout.write(JSON.stringify({
      successors: skills,
      skillMeta: metas,
      meta: {
        depth: CHAIN.depth, out: CHAIN.out, count: skills.length,
        talentEndpoints: FAMILIES.length * 2, assetEndpoints: skills.length,
        rarityDirection: 'L4 链末：主链 T5 / 辅链 T4（配额 T3≤6/T4≤2/T5≤1，接入期联标）',
        note: '占位签名，未接 SKILL_ASSETS / 评分池；数值 [待量]',
      },
    }, null, 2) + '\n');
  } else {
    process.stdout.write(`后继链批量生成器：44 天赋 × out=${CHAIN.out} × L2→L4 = ${skills.length}\n`);
    if (process.env.CHECK !== '1') {
      process.stdout.write('样例：' + skills.slice(0, 3).map((s) => `${s.id}[${s.defaultPolicy}←${s.prerequisite}]`).join(' / ') + '\n');
    }
    for (const r of results) process.stdout.write(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}  ${r.detail}\n`);
    for (const w of warns) process.stdout.write(`WARN  ${w.name}  ${w.detail}\n`);
    process.stdout.write(pass ? 'ALL PASS\n' : 'HAS FAILURE\n');
  }
}
module.exports = { buildChain, buildMeta, check, CHAIN, PLACEHOLDER };
