'use strict';
// 首版「真去壳」MVP 垂直切片纸面原型：3 派系 × 2 家族 = 6 个真机制英雄（独立无依赖，不改 battle-probe 基线）
// 运行：node play/proto/mvp-slice.cjs
//       CHAIN=1 node play/proto/mvp-slice.cjs   # 对比 L0 裸天赋 vs L2→L4 派系基因链差异
//       WARD=1  node play/proto/mvp-slice.cjs   # 绝对护壁 Boss + 单对策破壁单位 4 组对照
//       MIX=1   node play/proto/mvp-slice.cjs   # 跨派系混编多状态共存与镜像对称校验
//
// 验证目标（补齐 gameplay-flavor-audit 暴露的 5 个真实缺口）：
//   1. 多状态实例容器（u.statuses[]：支持 id/category/stacks/maxStacks/stackPolicy/remain）
//   2. has_category(cat) 精确匹配类别（ban / prey / root / dawn / sewage / affliction 不再等价）
//   3. StatusDef.trigger 真实执行（on_expire / on_tick / on_damaged，严格结算期登记 + tick 边界落账）
//   4. displace 真实方向（push / pull / swap，守 occ 占位与 INV-14 line=1 本方半区约束）
//   5. 6 档差异化英雄白板轮廓 + 3 套完全不同的派系后继链基因（彻底告别统一 mark→hex_zone→damage）

const COLS = 9, ROWS = 12, GAUGE = 75, MAX_TICKS = 300, TICK_MS = 200;
const BASE_PATTERN = [0, 1, 1, 0, 1, 0, 0, 1];
const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];

// ── axial / cube 几何（同 02 §二，破平一律投影到阵营局部坐标，守 INV-13） ──
const key = (c, r) => `${c},${r}`;
const inBounds = (c, r) => c >= 0 && c < COLS && r >= 0 && r < ROWS;
const ownHalf = (team, r) => (team === 0 ? r >= 6 : r <= 5);
const lrow = (team, r) => (team === 0 ? r : ROWS - 1 - r);
const lcol = (team, c) => (team === 0 ? c : COLS - 1 - c);
function hexDist(a, b) {
  const dq = a.col - b.col, dr = a.row - b.row;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(-dq - dr)) / 2;
}
function neighbors(c, r) {
  const out = [];
  for (const [dq, dr] of DIRS) {
    const nc = c + dq, nr = r + dr;
    if (inBounds(nc, nr)) out.push({ col: nc, row: nr });
  }
  return out;
}
function hash32(seed) {
  let h = seed >>> 0;
  return () => {
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
    return (h ^ (h >>> 16)) >>> 0;
  };
}

// ── 状态定义（StatusDef 9 字段，非空 effects[] + 真实自治 trigger） ──
const STATUS_DEFS = {
  st_prey: {
    id: 'st_prey', category: 'prey', duration: 9, maxStacks: 1, stackPolicy: 'refresh',
    trigger: 'on_opportunity', effects: [], // 供精确 has_category('prey') 消费
  },
  st_dawn: {
    id: 'st_dawn', category: 'dawn', duration: 8, maxStacks: 2, stackPolicy: 'refresh',
    trigger: 'on_expire',
    // 到期成熟：在 tick 边界真正给持有者回条 + 治疗（零随机）
    effects: [{ type: 'gauge_shift', gauge: 14 }, { type: 'heal', amount: 8 }],
  },
  st_root: {
    id: 'st_root', category: 'root', duration: 12, maxStacks: 3, stackPolicy: 'independent',
    trigger: 'on_tick', interval: 4,
    // 每 4 tick 边界生长回血（每层独立生效，体现 stackPolicy='independent'）
    effects: [{ type: 'heal', amount: 2 }],
  },
  st_sewage: {
    id: 'st_sewage', category: 'sewage', duration: 14, maxStacks: 3, stackPolicy: 'independent',
    trigger: 'on_opportunity', effects: [], // 叠层仓位，供派系·玖引爆精确读取层数
  },
  st_affliction: {
    id: 'st_affliction', category: 'affliction', duration: 12, maxStacks: 3, stackPolicy: 'refresh',
    trigger: 'on_damaged',
    // 受击反照：每受击 1 次登记边界扣攻击者量表 + 反照边界伤害（按层数倍增）
    effects: [{ type: 'gauge_shift', gauge: -7, onAttacker: true }, { type: 'reflect_dmg', amount: 5, onAttacker: true }],
  },
  st_breach: {
    id: 'st_breach', category: 'breach', duration: 10, maxStacks: 1, stackPolicy: 'refresh',
    trigger: 'on_opportunity', effects: [], // 供敌方绝对护壁 Boss 在 tick 边界判破防
  },
};

// ── 3 派系 × 2 家族 = 6 真机制英雄（白板轮廓真实分化，非 240/12/15/3） ──
const MVP_HEROES = {
  // 派系·贰「冲突升温」：空间推拉 + 合围收网
  h04A: {
    id: 'h04A', faction: '派系·贰', name: '灾祸快递·投递', line: 0,
    hp: 280, atk: 13, rate: 15, range: 1,
    talent: {
      id: 't04A', name: '重撞投递', band: 2, cd: 7, cost: 3, shape: 'single',
      target: { side: 'enemy', pick: 'stable', limit: 1 },
      when: { type: 'target_not_displaced', window: 12 },
      effects: [{ type: 'damage', dmg: 18 }, { type: 'displace', n: 1, dir: 'push' }],
    },
    chain: [
      { // L2：利用位移后刚拉开的距离，近战突置换位撕裂阵型（真实 swap！）
        id: 'sk_l2_04A', name: '折返换位', band: 1, cd: 6, cost: 3, shape: 'single',
        target: { side: 'enemy', pick: 'stable', limit: 1 },
        when: { type: 'target_displaced', window: 12 },
        effects: [{ type: 'damage', dmg: 16 }, { type: 'displace', n: 1, dir: 'swap' }],
      },
      { // L4：空间震荡收割（ring + push，非 hex_zone！）
        id: 'sk_l4_04A', name: '界线崩塌', band: 3, cd: 8, cost: 4, shape: 'ring',
        target: { side: 'enemy', pick: 'nearest', limit: 3 },
        when: { type: 'distance_band', min: 1, max: 2 },
        effects: [{ type: 'damage', dmg: 30 }, { type: 'displace', n: 1, dir: 'push' }],
      },
    ],
  },
  h05B: {
    id: 'h05B', faction: '派系·贰', name: '围猎指挥部·收网', line: 1,
    hp: 205, atk: 11, rate: 16, range: 3,
    talent: {
      id: 't05B', name: '猎物标定', band: 1, cd: 7, cost: 3, shape: 'single',
      target: { side: 'enemy', pick: 'lowest_hp_percent', limit: 1 },
      when: { type: 'missing_category', category: 'prey' },
      effects: [{ type: 'damage', dmg: 12 }, { type: 'mount_status', statusId: 'st_prey' }],
    },
    chain: [
      { // L2：精确读 prey 类别，把猎物拉近到前排圈内并减敌条（真实 pull！）
        id: 'sk_l2_05B', name: '合围绞索', band: 2, cd: 12, cost: 3, shape: 'ring',
        target: { side: 'enemy', pick: 'lowest_hp_percent', limit: 2 },
        when: { type: 'has_category', category: 'prey' },
        effects: [{ type: 'damage', dmg: 18 }, { type: 'displace', n: 1, dir: 'pull' }, { type: 'gauge_shift', gauge: -10 }],
      },
      { // L4：合围收网（ring 3 目标重创，prey 额外 +50% 兑现）
        id: 'sk_l4_05B', name: '终幕围杀', band: 3, cd: 8, cost: 4, shape: 'ring',
        target: { side: 'enemy', pick: 'lowest_hp_percent', limit: 3 },
        when: { type: 'has_category', category: 'prey' },
        effects: [{ type: 'damage', dmg: 34, bonusIfCategory: 'prey', bonusDmg: 16 }],
      },
    ],
  },

  // 派系·柒「以血养命」：on_expire 成熟 + on_tick 叠层生长（互补判据防布设饿死 L4 兑现）
  h14A: {
    id: 'h14A', faction: '派系·柒', name: '月圆药房·预服', line: 1,
    hp: 145, atk: 12, rate: 15, range: 4,
    talent: {
      id: 't14A', name: '预服药剂', band: 1, cd: 7, cost: 3, shape: 'single',
      target: { side: 'ally', pick: 'lowest_hp_percent', limit: 1 },
      when: { type: 'ally_missing_category', category: 'dawn' },
      effects: [{ type: 'mount_status', statusId: 'st_dawn' }, { type: 'gauge_shift', gauge: 6 }],
    },
    chain: [
      { // L2：给残血友方加速催化
        id: 'sk_l2_14A', name: '催熟温剂', band: 0, cd: 12, cost: 3, shape: 'single',
        target: { side: 'ally', pick: 'lowest_hp_percent', limit: 1 },
        when: { type: 'ally_hp_below', pct: 45 },
        effects: [{ type: 'heal', amount: 10 }, { type: 'gauge_shift', gauge: 10 }],
      },
      { // L4：满月反哺（把药剂成熟转化为终结压力，避免 1v1 无限奶僵局）
        id: 'sk_l4_14A', name: '满月反哺', band: 3, cd: 5, cost: 3, shape: 'single',
        target: { side: 'enemy', pick: 'stable', limit: 1 },
        when: { type: 'has_ally_category', category: 'dawn' },
        effects: [{ type: 'damage', dmg: 42 }],
      },
    ],
  },
  h15A: {
    id: 'h15A', faction: '派系·柒', name: '大地农会·留根', line: 0,
    hp: 340, atk: 9, rate: 13, range: 1,
    talent: {
      id: 't15A', name: '盘根固土', band: 1, cd: 6, cost: 3, shape: 'single',
      target: { side: 'self', pick: 'stable', limit: 1 },
      when: { type: 'self_category_below', category: 'root', maxStacks: 2 },
      effects: [{ type: 'mount_status', statusId: 'st_root' }],
    },
    chain: [
      { // L2：1 层根须时辐射敌方伤害并自然把层数推到 2 层
        id: 'sk_l2_15A', name: '根须抽枝', band: 2, cd: 7, cost: 3, shape: 'single',
        target: { side: 'enemy', pick: 'stable', limit: 1 },
        when: { type: 'self_category_eq', category: 'root', stacks: 1 },
        effects: [
          { type: 'damage', dmg: 18, perSelfStack: { category: 'root', bonus: 6 } },
          { type: 'mount_status', statusId: 'st_root', onSelf: true },
        ],
      },
      { // L4：丰收绽放（≥2 层时高额兑现伤害）
        id: 'sk_l4_15A', name: '丰收绽放', band: 3, cd: 6, cost: 4, shape: 'single',
        target: { side: 'enemy', pick: 'stable', limit: 1 },
        when: { type: 'self_has_category', category: 'root', minStacks: 2 },
        effects: [{ type: 'damage', dmg: 30, perSelfStack: { category: 'root', bonus: 12 } }],
      },
    ],
  },

  // 派系·玖「债务反照」：精确类别叠层引爆 + on_damaged 挨打反照
  h21A: {
    id: 'h21A', faction: '派系·玖', name: '欲望污水厂·养仓', line: 1,
    hp: 255, atk: 10, rate: 15, range: 3,
    talent: {
      id: 't21A', name: '注入仓债', band: 1, cd: 5, cost: 3, shape: 'single',
      target: { side: 'enemy', pick: 'stable', limit: 1 },
      when: { type: 'category_below', category: 'sewage', maxStacks: 1 },
      effects: [{ type: 'damage', dmg: 10 }, { type: 'mount_status', statusId: 'st_sewage' }],
    },
    chain: [
      { // L2：叠加独立 sewage 仓位并压制量表
        id: 'sk_l2_21A', name: '加压扩容', band: 1, cd: 5, cost: 3, shape: 'single',
        target: { side: 'enemy', pick: 'stable', limit: 1 },
        when: { type: 'category_eq', category: 'sewage', stacks: 1 },
        effects: [{ type: 'mount_status', statusId: 'st_sewage' }, { type: 'gauge_shift', gauge: -8 }],
      },
      { // L4：精确消费 sewage 层数并引爆清算（越叠越痛！）
        id: 'sk_l4_21A', name: '仓爆清算', band: 3, cd: 7, cost: 4, shape: 'single',
        target: { side: 'enemy', pick: 'stable', limit: 1 },
        when: { type: 'has_category', category: 'sewage', minStacks: 2 },
        effects: [{ type: 'detonate_category', category: 'sewage', baseDmg: 18, perStackDmg: 16 }],
      },
    ],
  },
  h22B: {
    id: 'h22B', faction: '派系·玖', name: '苦难银行·反照', line: 0,
    hp: 325, atk: 10, rate: 14, range: 1,
    talent: {
      id: 't22B', name: '挂牌承苦', band: 1, cd: 6, cost: 3, shape: 'single',
      target: { side: 'self', pick: 'stable', limit: 1 },
      when: { type: 'self_category_below', category: 'affliction', maxStacks: 2 },
      effects: [{ type: 'mount_status', statusId: 'st_affliction' }],
    },
    chain: [
      { // L2：受击挂债的同时叠层加厚反照
        id: 'sk_l2_22B', name: '复利挂账', band: 0, cd: 6, cost: 3, shape: 'single',
        target: { side: 'self', pick: 'stable', limit: 1 },
        when: { type: 'self_hp_below', pct: 80 },
        effects: [{ type: 'mount_status', statusId: 'st_affliction' }, { type: 'heal', amount: 14 }],
      },
      { // L4：向最近敌人追讨苦难本金
        id: 'sk_l4_22B', name: '本息反照', band: 3, cd: 8, cost: 4, shape: 'single',
        target: { side: 'enemy', pick: 'stable', limit: 1 },
        when: { type: 'self_has_category', category: 'affliction', minStacks: 1 },
        effects: [{ type: 'damage', dmg: 20, perSelfStack: { category: 'affliction', bonus: 9 } }, { type: 'gauge_shift', gauge: -12 }],
      },
    ],
  },
};

// ── 对策天赋样例（不进 MVP_HEROES 主 6 人表；数值与 h04A 逐项相同，差异仅在多一个 breach 标记） ──
const COUNTER_BREACH_HERO = {
  id: 'h_breach', faction: '对策样例', name: '破壁斥候', line: 0,
  hp: 280, atk: 13, rate: 15, range: 1,
  talent: {
    id: 't_breach', name: '破壁撞击', band: 1, cd: 7, cost: 3, shape: 'single',
    target: { side: 'enemy', pick: 'stable', limit: 1 },
    when: { type: 'missing_category', category: 'breach' },
    effects: [{ type: 'damage', dmg: 18 }, { type: 'displace', n: 1, dir: 'push' }, { type: 'mount_status', statusId: 'st_breach' }],
  },
  chain: MVP_HEROES.h04A.chain,
};
// 无 breach 标记的同数值对照（证明翻盘来自 breach 机制位而非改数值）
const NO_BREACH_CTRL_HERO = {
  ...COUNTER_BREACH_HERO,
  id: 'h_nobreach_ctrl', name: '无破壁对照',
  talent: {
    ...COUNTER_BREACH_HERO.talent,
    id: 't_nobreach_ctrl',
    when: { type: 'target_not_displaced', window: 12 },
    effects: [{ type: 'damage', dmg: 18 }, { type: 'displace', n: 1, dir: 'push' }],
  },
};

// ── 状态容器操作（多实例、精确 category、stackPolicy） ──
function getStacks(u, cat) {
  let n = 0;
  for (const s of u.statuses) if (s.remain > 0 && s.category === cat) n += s.stacks;
  return n;
}
function mountStatus(b, target, statusId) {
  const def = STATUS_DEFS[statusId];
  if (!def || !target || !target.alive) return;
  const ex = target.statuses.find((s) => s.id === def.id && s.remain > 0);
  if (ex) {
    if (def.stackPolicy === 'refresh') {
      ex.remain = def.duration;
      ex.stacks = Math.min(def.maxStacks, ex.stacks + 1);
    } else {
      // independent：最多 maxStacks 条独立实例（分别倒计时与 tick）
      const active = target.statuses.filter((s) => s.id === def.id && s.remain > 0);
      if (active.length < def.maxStacks) {
        target.statuses.push({ id: def.id, category: def.category, stacks: 1, remain: def.duration, age: 0 });
      } else {
        active.sort((x, y) => x.remain - y.remain)[0].remain = def.duration;
      }
    }
  } else {
    target.statuses.push({ id: def.id, category: def.category, stacks: 1, remain: def.duration, age: 0 });
  }
  b.metrics[target.team === 0 ? 0 : 1].statusMounted[def.category] =
    (b.metrics[target.team === 0 ? 0 : 1].statusMounted[def.category] || 0) + 1;
}

// ── 真实 displace（push / pull / swap，守 occ & INV-14） ──
function planDisplace(b, caster, target, e, occSnap, posSnap) {
  if (!target || !target.alive || !caster) return null;
  if (e.dir === 'swap') return { swap: true };
  const cPos = posSnap.get(caster.id);
  const tPos = posSnap.get(target.id);
  if (!cPos || !tPos) return null;
  const curD = hexDist(tPos, cPos);
  const cand = neighbors(tPos.col, tPos.row)
    .filter((c) => !occSnap.has(key(c.col, c.row))
      && (e.dir === 'pull' ? hexDist(c, cPos) < curD : hexDist(c, cPos) > curD)
      && !(target.line === 1 && !ownHalf(target.team, c.row)))
    .sort((x, y) => (e.dir === 'pull' ? hexDist(x, cPos) - hexDist(y, cPos) : hexDist(y, cPos) - hexDist(x, cPos))
      || lrow(target.team, x.row) - lrow(target.team, y.row)
      || lcol(target.team, x.col) - lcol(target.team, y.col));
  return cand.length ? { col: cand[0].col, row: cand[0].row } : null;
}

function applyDisplace(b, caster, target, e) {
  if (!target || !target.alive) return;
  const m = b.metrics[caster.team];
  if (e.dir === 'swap') {
    if (caster.id === target.id) return;
    if ((caster.line === 1 && !ownHalf(caster.team, target.row)) || (target.line === 1 && !ownHalf(target.team, caster.row))) return;
    const tc = target.col, tr = target.row;
    target.col = caster.col; target.row = caster.row;
    caster.col = tc; caster.row = tr;
    target.displacedTick = b.tick;
    m.swap++;
    return;
  }
  const curD = hexDist(target, caster);
  const cand = neighbors(target.col, target.row)
    .filter((c) => !b.occ.has(key(c.col, c.row))
      && (e.dir === 'pull' ? hexDist(c, caster) < curD : hexDist(c, caster) > curD)
      && !(target.line === 1 && !ownHalf(target.team, c.row)))
    .sort((x, y) => (e.dir === 'pull' ? hexDist(x, caster) - hexDist(y, caster) : hexDist(y, caster) - hexDist(x, caster))
      || lrow(target.team, x.row) - lrow(target.team, y.row)
      || lcol(target.team, x.col) - lcol(target.team, y.col));
  if (cand.length) {
    b.occ.delete(key(target.col, target.row));
    target.col = cand[0].col; target.row = cand[0].row;
    b.occ.add(key(target.col, target.row));
    target.displacedTick = b.tick;
    m[e.dir]++;
  }
}

// ── 谓词求值（精确 category 校验，读 tick 边界快照） ──
function evalWhen(b, u, t, w) {
  if (!w || w.type === 'always_in_range') return true;
  if (w.type === 'target_displaced') return !!t && t.displacedTick >= 0 && b.tick - t.displacedTick <= w.window;
  if (w.type === 'target_not_displaced') return !!t && (t.displacedTick < 0 || b.tick - t.displacedTick > w.window);
  if (w.type === 'distance_band') { const d = hexDist(u, t); return d >= w.min && d <= w.max; }
  if (w.type === 'has_category') return !!t && getStacks(t, w.category) >= (w.minStacks || 1);
  if (w.type === 'missing_category') return !!t && getStacks(t, w.category) === 0;
  if (w.type === 'category_below') return !!t && getStacks(t, w.category) < w.maxStacks;
  if (w.type === 'category_eq') return !!t && getStacks(t, w.category) === w.stacks;
  if (w.type === 'self_has_category') return getStacks(u, w.category) >= (w.minStacks || 1);
  if (w.type === 'self_category_below') return getStacks(u, w.category) < w.maxStacks;
  if (w.type === 'self_category_eq') return getStacks(u, w.category) === w.stacks;
  if (w.type === 'self_hp_below') return u.hpSnapshot * 100 < w.pct * u.maxHp;
  if (w.type === 'ally_hp_below') {
    return b.units.some((a) => a.alive && a.team === u.team && a.hpSnapshot * 100 < w.pct * a.maxHp);
  }
  if (w.type === 'has_ally_category') {
    return b.units.some((a) => a.alive && a.team === u.team && getStacks(a, w.category) >= 1);
  }
  if (w.type === 'ally_missing_category') {
    return b.units.some((a) => a.alive && a.team === u.team && getStacks(a, w.category) === 0);
  }
  return false;
}

function pickTargets(b, u, sticky, sk) {
  const tg = sk.target;
  if (tg.side === 'self') return [u];
  let pool = b.units.filter((o) => o.alive && (tg.side === 'ally' ? o.team === u.team : o.team !== u.team));
  if (tg.side === 'enemy' && sk.shape === 'single') return sticky && sticky.alive ? [sticky] : [];
  if (tg.side === 'enemy' && sk.shape === 'ring') {
    pool = pool.filter((o) => hexDist(o, sticky) <= 1);
  }
  pool.sort((x, y) => {
    if (tg.pick === 'lowest_hp_percent') {
      const d = x.hpSnapshot * y.maxHp - y.hpSnapshot * x.maxHp;
      if (d !== 0) return d;
    } else if (tg.pick === 'nearest') {
      const d = hexDist(x, u) - hexDist(y, u);
      if (d !== 0) return d;
    }
    return lrow(u.team, x.row) - lrow(u.team, y.row)
      || lcol(u.team, x.col) - lcol(u.team, y.col)
      || x.idx - y.idx;
  });
  return pool.slice(0, tg.limit);
}

function makeMetrics() {
  return {
    push: 0, pull: 0, swap: 0, heal: 0,
    expireTrig: 0, tickTrig: 0, damagedTrig: 0, reflectDmg: 0,
    detonate: 0, detonateDmg: 0, preyBonusHits: 0,
    statusMounted: {}, castsBySkill: {},
  };
}

function createBattle(team0Defs, team1Defs, seed, useChain = true, opts = {}) {
  const rng = hash32(seed);
  const cols0 = [2, 3, 5, 6];
  const makeUnit = (def, team, idx, c) => {
    const row = def.line === 0 ? (team === 0 ? 6 : 5) : (team === 0 ? 9 : 2);
    const col = team === 0 ? c : COLS - 1 - c;
    const skills = useChain ? [def.talent, ...def.chain] : [def.talent];
    return {
      id: `${team}_${def.id}_${idx}`, def, team, idx, col, row, line: def.line,
      hp: def.hp, maxHp: def.hp, hpSnapshot: def.hp, alive: true,
      gauge: 0, energy: 5, cd: skills.map(() => 0), skills,
      targetId: null, displacedTick: -1, statuses: [],
    };
  };
  const units = [
    ...team0Defs.map((d, i) => makeUnit(d, 0, i, cols0[i])),
    ...team1Defs.map((d, i) => makeUnit(d, 1, i, cols0[i])),
  ];
  const occ = new Set(units.map((u) => key(u.col, u.row)));
  const ward = opts.enemyWard ? { active: true, breachCategory: 'breach', brokenTick: -1, blockedHits: 0 } : null;
  return {
    tick: 0, jitter: (rng() % 7) - 3, units, occ, ward,
    pendingDeaths: [], pendingEffects: [], pendingTriggers: [],
    metrics: [makeMetrics(), makeMetrics()],
    maxDistinctCategoriesOnUnit: 0, coexistTicks: 0,
    log: [], ended: null,
  };
}

const byId = (b, id) => b.units.find((u) => u.id === id);

function ordered(b, first) {
  const a = b.units.filter((u) => u.team === 0).sort((x, y) => x.idx - y.idx);
  const e = b.units.filter((u) => u.team === 1).sort((x, y) => x.idx - y.idx);
  const out = [];
  for (const t of BASE_PATTERN) {
    const arr = (t ^ first) === 0 ? a : e;
    if (arr.length) out.push(arr.shift());
  }
  return out;
}

function nearestEnemy(b, u) {
  let best = null, bd = Infinity;
  for (const o of b.units) {
    if (!o.alive || o.team === u.team) continue;
    const d = hexDist(u, o);
    if (d < bd || (d === bd && best && o.idx < best.idx)) { bd = d; best = o; }
  }
  return best;
}

// 与 battle-probe.cjs 同源：射程环内找合法最近格，后排无射程内格时压线到本方半区边界（INV-14）；破平全走局部坐标（INV-13）。
function pickDest(b, u, t, occ) {
  let best = null, bs = Infinity;
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const k = key(col, row);
      if (k !== key(u.col, u.row) && occ.has(k)) continue;
      if (u.line === 1 && !ownHalf(u.team, row)) continue;
      const cell = { col, row };
      if (hexDist(cell, t) > u.def.range) continue;
      const sc = hexDist(cell, u) * 1000 + lrow(u.team, row) * 10 + lcol(u.team, col);
      if (sc < bs) { bs = sc; best = cell; }
    }
  }
  if (!best && u.line === 1) {
    let fs = Infinity;
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        if (!ownHalf(u.team, row)) continue;
        const k = key(col, row);
        if (k !== key(u.col, u.row) && occ.has(k)) continue;
        const cell = { col, row };
        const sc = hexDist(cell, t) * 1000 + lrow(u.team, row) * 10 + lcol(u.team, col);
        if (sc < fs) { fs = sc; best = cell; }
      }
    }
  }
  return best;
}

function moveAll(b, first) {
  // 三段式预移动快照，彻底消除「半移动世界」偏斜（守 INV-13）：
  // 1) 统一按移动前当前坐标重选全部失效目标
  for (const u of b.units) {
    if (!u.alive) continue;
    const t = byId(b, u.targetId);
    if (!t || !t.alive) {
      const nt = nearestEnemy(b, u);
      u.targetId = nt ? nt.id : null;
    }
  }
  // 2) 基于只读 occSnap 计算全部 1 步意向格（此段不改任何坐标与 b.occ）
  const occSnap = new Set(b.occ);
  const moveById = new Map();
  for (const u of b.units) {
    if (!u.alive) continue;
    const t = byId(b, u.targetId);
    if (!t) continue;
    const dest = pickDest(b, u, t, occSnap);
    if (!dest || (dest.col === u.col && dest.row === u.row)) continue;
    const cur = hexDist(u, dest);
    const cand = neighbors(u.col, u.row)
      .filter((c) => !occSnap.has(key(c.col, c.row))
        && !(u.line === 1 && !ownHalf(u.team, c.row))
        && hexDist(c, dest) < cur)
      .sort((x, y) => hexDist(x, dest) - hexDist(y, dest)
        || lrow(u.team, x.row) - lrow(u.team, y.row)
        || lcol(u.team, x.col) - lcol(u.team, y.col));
    if (cand.length) moveById.set(u.id, { u, next: cand[0] });
  }
  // 3) 按 idx 成对交错序提交移动（目标格仍为空才落格）
  for (let i = 0; i < 4; i++) {
    for (const team of [first, 1 - first]) {
      const u = b.units.find((x) => x.team === team && x.idx === i);
      if (!u || !u.alive) continue;
      const mv = moveById.get(u.id);
      if (!mv) continue;
      const nk = key(mv.next.col, mv.next.row);
      if (b.occ.has(nk)) continue;
      b.occ.delete(key(u.col, u.row));
      u.col = mv.next.col; u.row = mv.next.row;
      b.occ.add(nk);
    }
  }
}

function dealDamage(b, attacker, victim, dmg, isReflect = false) {
  if (!victim || !victim.alive) return;
  // 敌方绝对护壁机制位：护壁激活时，打向敌方 team1 的 damage 全额免疫（非数值倍率）
  if (b.ward && b.ward.active && victim.team === 1) {
    b.ward.blockedHits++;
    return;
  }
  victim.hp -= dmg;
  if (isReflect) b.metrics[attacker.team].reflectDmg += dmg;
  if (victim.hp <= 0) b.pendingDeaths.push(victim);
  // 结算期登记 on_damaged 自治触发（不立刻执行，tick 边界统一落账！）
  if (!isReflect && attacker && attacker.alive) {
    for (const s of victim.statuses) {
      const def = STATUS_DEFS[s.id];
      if (s.remain > 0 && def.trigger === 'on_damaged') {
        b.pendingTriggers.push({ kind: 'on_damaged', holder: victim, attacker, def, stacks: s.stacks });
      }
    }
  }
}

function step(b) {
  if (b.ended) return;
  b.tick += 1;
  const first = b.tick % 2;

  // 1) 状态生命周期与 on_tick / on_expire 边界触发登记（按交错序遍历，消除固定先跑 team 0 偏向）
  const turnOrder = ordered(b, first);
  let anyCoexist = false;
  for (const u of turnOrder) {
    if (!u.alive) continue;
    u.hpSnapshot = u.hp;
    const next = [];
    for (const s of u.statuses) {
      const def = STATUS_DEFS[s.id];
      s.remain -= 1;
      s.age += 1;
      if (def.trigger === 'on_tick' && s.age % def.interval === 0 && s.remain >= 0) {
        b.pendingTriggers.push({ kind: 'on_tick', holder: u, attacker: null, def, stacks: s.stacks });
      }
      if (s.remain <= 0) {
        if (def.trigger === 'on_expire') {
          b.pendingTriggers.push({ kind: 'on_expire', holder: u, attacker: null, def, stacks: s.stacks });
        }
      } else {
        next.push(s);
      }
    }
    u.statuses = next;
    // 纯统计：单单位同时持有的不同状态 category 数（不进逻辑分支）
    if (u.statuses.length) {
      const distinct = new Set(u.statuses.map((s) => s.category)).size;
      if (distinct > b.maxDistinctCategoriesOnUnit) b.maxDistinctCategoriesOnUnit = distinct;
      if (distinct >= 2) anyCoexist = true;
    }
    u.gauge += u.def.rate;
    u.energy = Math.min(10, u.energy + 1);
    for (let i = 0; i < u.cd.length; i++) if (u.cd[i] > 0) u.cd[i] -= 1;
  }
  if (anyCoexist) b.coexistTicks++;

  // 敌方护壁破防判定：tick 边界读上一 tick 已写入的可见集，任一存活敌方带 breach 标记即全队破防
  if (b.ward && b.ward.active) {
    const breached = b.units.some((u) => u.alive && u.team === 1 && getStacks(u, b.ward.breachCategory) > 0);
    if (breached) { b.ward.active = false; b.ward.brokenTick = b.tick; }
  }

  // 2) 推进移动先于授予机会（INV-04）
  moveAll(b, first);

  // 3) 授予机会与出牌
  for (const u of turnOrder) {
    if (!u.alive || u.gauge < GAUGE) continue;
    u.gauge -= GAUGE;
    const sticky = byId(b, u.targetId);
    if (!sticky || !sticky.alive || hexDist(u, sticky) > u.def.range) continue;

    // 按 band → slotOrder 选择最优技能，否则基础普攻（并重置天赋槽 CD）
    let picked = null;
    for (let s = 0; s < u.skills.length; s++) {
      const sk = u.skills[s];
      if (u.cd[s] > 0 || u.energy < sk.cost) continue;
      if (!evalWhen(b, u, sticky, sk.when)) continue;
      if (!picked || sk.band < picked.sk.band || (sk.band === picked.sk.band && s < picked.slot)) {
        picked = { slot: s, sk };
      }
    }

    if (!picked) {
      u.cd[0] = 0;
      dealDamage(b, u, sticky, u.def.atk, false);
      b.log.push([b.tick, u.team, u.def.id, 'basic', sticky.col, sticky.row]);
      continue;
    }

    const { slot, sk } = picked;
    u.energy -= sk.cost;
    u.cd[slot] = sk.cd;
    b.metrics[u.team].castsBySkill[sk.id] = (b.metrics[u.team].castsBySkill[sk.id] || 0) + 1;
    const targets = pickTargets(b, u, sticky, sk);
    const hits = Math.max(1, targets.length);
    for (const ef of sk.effects) {
      if (ef.type === 'damage') {
        const per = Math.max(1, Math.round(ef.dmg / (sk.shape === 'ring' ? hits : 1)));
        const stackBonus = ef.perSelfStack ? getStacks(u, ef.perSelfStack.category) * ef.perSelfStack.bonus : 0;
        for (const tv of targets) {
          const preyBonus = ef.bonusIfCategory && getStacks(tv, ef.bonusIfCategory) > 0 ? ef.bonusDmg : 0;
          if (preyBonus > 0) b.metrics[u.team].preyBonusHits++;
          dealDamage(b, u, tv, per + stackBonus + preyBonus, false);
        }
      } else if (ef.type === 'detonate_category') {
        for (const tv of targets) {
          const st = getStacks(tv, ef.category);
          if (st > 0) {
            const total = ef.baseDmg + st * ef.perStackDmg;
            b.metrics[u.team].detonate++;
            b.metrics[u.team].detonateDmg += total;
            tv.statuses = tv.statuses.filter((x) => x.category !== ef.category);
            dealDamage(b, u, tv, total, false);
          }
        }
      } else if (ef.onLowestAlly) {
        // 成员级友方最低血量快照覆盖（破平投影到阵营局部坐标，守 INV-13）
        const ally = pickTargets(b, u, sticky, { shape: 'single', target: { side: 'ally', pick: 'lowest_hp_percent', limit: 1 } })[0];
        if (ally) b.pendingEffects.push({ u, t: ally, ef });
      } else {
        // 非 damage 效果全部进 tick 边界队列
        for (const tv of targets) b.pendingEffects.push({ u, t: ef.onSelf ? u : tv, ef });
      }
    }
    b.log.push([b.tick, u.team, u.def.id, sk.id, targets[0] ? targets[0].col : -1, targets[0] ? targets[0].row : -1]);
  }

  // 4) tick 边界统一执行自治触发（on_expire / on_tick / on_damaged）
  for (const tr of b.pendingTriggers) {
    if (!tr.holder.alive) continue;
    const m = b.metrics[tr.holder.team];
    if (tr.kind === 'on_expire') m.expireTrig++;
    if (tr.kind === 'on_tick') m.tickTrig++;
    if (tr.kind === 'on_damaged') m.damagedTrig++;
    for (const ef of tr.def.effects) {
      const target = ef.onAttacker ? tr.attacker : tr.holder;
      if (!target || !target.alive) continue;
      if (ef.type === 'heal') {
        const gain = Math.min(target.maxHp - target.hp, ef.amount * tr.stacks);
        target.hp += gain; m.heal += gain;
      } else if (ef.type === 'gauge_shift') {
        target.gauge = Math.max(0, Math.min(GAUGE, target.gauge + ef.gauge * tr.stacks));
      } else if (ef.type === 'reflect_dmg') {
        dealDamage(b, tr.holder, target, ef.amount * tr.stacks, true);
      }
    }
  }
  b.pendingTriggers.length = 0;

  // 5) tick 边界统一写入非 damage 效果（displace 先基于只读快照预计算，消除先后手半位移偏斜）
  const occSnap = new Set(b.occ);
  const posSnap = new Map(b.units.map((u) => [u.id, { col: u.col, row: u.row }]));
  const plannedDisplace = b.pendingEffects.map((p) => (
    p.ef.type === 'displace' ? planDisplace(b, p.u, p.t, p.ef, occSnap, posSnap) : null
  ));
  for (let i = 0; i < b.pendingEffects.length; i++) {
    const p = b.pendingEffects[i];
    if (!p.t || !p.t.alive) continue;
    if (p.ef.type === 'displace') {
      const plan = plannedDisplace[i];
      if (!plan) continue;
      if (plan.swap) {
        applyDisplace(b, p.u, p.t, p.ef);
      } else {
        const nk = key(plan.col, plan.row);
        if (!b.occ.has(nk)) {
          b.occ.delete(key(p.t.col, p.t.row));
          p.t.col = plan.col; p.t.row = plan.row;
          b.occ.add(nk);
          p.t.displacedTick = b.tick;
          b.metrics[p.u.team][p.ef.dir]++;
        }
      }
    }
    else if (p.ef.type === 'mount_status') mountStatus(b, p.t, p.ef.statusId);
    else if (p.ef.type === 'gauge_shift') p.t.gauge = Math.max(0, Math.min(GAUGE, p.t.gauge + p.ef.gauge));
    else if (p.ef.type === 'heal' && p.t.hp > 0) {
      const gain = Math.min(p.t.maxHp - p.t.hp, p.ef.amount);
      p.t.hp += gain; b.metrics[p.u.team].heal += gain;
    }
  }
  b.pendingEffects.length = 0;

  // 6) 击杀在 tick 边界统一失活
  for (const v of b.pendingDeaths) {
    if (v.hp <= 0 && v.alive) { v.hp = 0; v.alive = false; b.occ.delete(key(v.col, v.row)); }
  }
  b.pendingDeaths.length = 0;

  // 7) 终局判定
  const aAlive = b.units.filter((u) => u.team === 0 && u.alive);
  const eAlive = b.units.filter((u) => u.team === 1 && u.alive);
  if (!aAlive.length || !eAlive.length) {
    b.ended = { winner: !aAlive.length && !eAlive.length ? 2 : (aAlive.length ? 0 : 1), reason: 'clear' };
  } else if (b.tick >= MAX_TICKS) {
    const ha = aAlive.reduce((s, u) => s + u.hp, 0);
    const he = eAlive.reduce((s, u) => s + u.hp, 0);
    b.ended = { winner: ha === he ? 2 : (ha > he ? 0 : 1), reason: 'timeout' };
  }
}

function runBattle(t0, t1, seed, useChain = true, opts = {}) {
  const b = createBattle(t0, t1, seed, useChain, opts);
  while (!b.ended) step(b);
  return b;
}

const F2 = [MVP_HEROES.h04A, MVP_HEROES.h05B, MVP_HEROES.h04A, MVP_HEROES.h05B]; // 冲突升温
const F7 = [MVP_HEROES.h14A, MVP_HEROES.h15A, MVP_HEROES.h14A, MVP_HEROES.h15A]; // 以血养命
const F9 = [MVP_HEROES.h21A, MVP_HEROES.h22B, MVP_HEROES.h21A, MVP_HEROES.h22B]; // 债务反照
const MIX_A = [MVP_HEROES.h04A, MVP_HEROES.h05B, MVP_HEROES.h14A, MVP_HEROES.h21A]; // 贰+贰+柒+玖
const MIX_B = [MVP_HEROES.h15A, MVP_HEROES.h22B, MVP_HEROES.h05B, MVP_HEROES.h14A]; // 柒+玖+贰+柒
const SQUADS = { '派系·贰(位移围猎)': F2, '派系·柒(养命成长)': F7, '派系·玖(债务反照)': F9 };

function summarizePair(name, t0, t1, seeds = 30, useChain = true, opts = {}) {
  let w0 = 0, w1 = 0, dr = 0, ticks = 0;
  let brokenCount = 0, blockedSum = 0, maxCat = 0, coexistSum = 0, timeoutCount = 0;
  const brokenTicks = [];
  const m0 = makeMetrics();
  for (let s = 1; s <= seeds; s++) {
    const b = runBattle(t0, t1, 1000 + s * 37, useChain, opts);
    if (b.ended.winner === 0) w0++; else if (b.ended.winner === 1) w1++; else dr++;
    if (b.ended.reason === 'timeout') timeoutCount++;
    ticks += b.tick;
    if (b.ward) {
      blockedSum += b.ward.blockedHits;
      if (!b.ward.active) { brokenCount++; brokenTicks.push(b.ward.brokenTick); }
    }
    if (b.maxDistinctCategoriesOnUnit > maxCat) maxCat = b.maxDistinctCategoriesOnUnit;
    coexistSum += b.coexistTicks;
    const x = b.metrics[0];
    for (const k of ['push', 'pull', 'swap', 'heal', 'expireTrig', 'tickTrig', 'damagedTrig', 'reflectDmg', 'detonate', 'detonateDmg', 'preyBonusHits']) {
      m0[k] += x[k];
    }
    for (const [sid, cnt] of Object.entries(x.castsBySkill)) m0.castsBySkill[sid] = (m0.castsBySkill[sid] || 0) + cnt;
  }
  brokenTicks.sort((a, b) => a - b);
  const brokenMed = brokenTicks.length ? brokenTicks[Math.floor(brokenTicks.length / 2)] : -1;
  const avg = (v) => (v / seeds).toFixed(1);
  return {
    name, score: `${w0}:${w1}:${dr}`, avgSec: (ticks / seeds * TICK_MS / 1000).toFixed(1),
    timeoutCount, brokenCount, brokenMed, blockedAvg: avg(blockedSum), maxCat, coexistAvg: avg(coexistSum),
    m0, avg,
  };
}

if (require.main === module) {
  console.log('=== 首版「真去壳」MVP 切片验证（3 派系 × 2 家族 = 6 真机制英雄）===');
  // 确定性复现检查
  const rA = JSON.stringify(runBattle(F2, F9, 4242, true).log);
  const rB = JSON.stringify(runBattle(F2, F9, 4242, true).log);
  console.log(`DETERMINISTIC       ${rA === rB}`);

  // 镜像对称检查
  console.log('\n[镜像对称检查] 30 种子，三派系同阵容对称交战');
  for (const [label, sq] of Object.entries(SQUADS)) {
    const r = summarizePair(label, sq, sq, 30, true);
    console.log(`  ${label}  胜 ${r.score} | 均长 ${r.avgSec}s | 超时 ${r.timeoutCount}/30`);
  }

  // 三派系行为指纹（盲测可辨识度！）
  console.log('\n[派系行为指纹] 30 种子局均触发（遮掉名字也能认出谁在打）');
  const pairs = [
    ['贰 vs 柒', F2, F7],
    ['柒 vs 玖', F7, F9],
    ['玖 vs 贰', F9, F2],
  ];
  for (const [label, a, b] of pairs) {
    const r = summarizePair(label, a, b, 30, true);
    const x = r.m0;
    console.log(`  ${label}  胜 ${r.score} (${r.avgSec}s)`
      + ` | 推=${r.avg(x.push)} 拉=${r.avg(x.pull)} 换位=${r.avg(x.swap)} 猎伤=${r.avg(x.preyBonusHits)}`
      + ` | 治疗=${r.avg(x.heal)} 到期=${r.avg(x.expireTrig)} 逐tick=${r.avg(x.tickTrig)}`
      + ` | 受击反照=${r.avg(x.damagedTrig)} 反伤=${r.avg(x.reflectDmg)} 引爆=${r.avg(x.detonate)}(${r.avg(x.detonateDmg)}伤)`);
    console.log('    技能出手(局均): ' + Object.entries(x.castsBySkill).sort().map(([k, v]) => `${k}=${r.avg(v)}`).join(' '));
  }

  if (process.env.CHAIN === '1') {
    console.log('\n[L0 裸天赋 vs L2→L4 派系基因链] 30 种子，证明后继链不是换皮');
    for (const [label, a, b] of pairs) {
      const off = summarizePair(label, a, b, 30, false);
      const on = summarizePair(label, a, b, 30, true);
      console.log(`  ${label}  裸=${off.score}(${off.avgSec}s) → 链=${on.score}(${on.avgSec}s)`
        + ` | 拉=${off.avg(off.m0.pull)}→${on.avg(on.m0.pull)} 引爆=${off.avg(off.m0.detonate)}→${on.avg(on.m0.detonate)} 治疗=${off.avg(off.m0.heal)}→${on.avg(on.m0.heal)}`);
    }
  }

  if (process.env.WARD === '1') {
    console.log('\n[WARD 绝对护壁 Boss 对策验证] 30 种子（同数值差异仅 breach 标记）');
    const boss = F7; // F2 无护壁稳赢的 Boss 底板，使对照干净可判
    const squadBreach = [COUNTER_BREACH_HERO, MVP_HEROES.h05B, MVP_HEROES.h04A, MVP_HEROES.h05B];
    const squadNoBreach = [NO_BREACH_CTRL_HERO, MVP_HEROES.h05B, MVP_HEROES.h04A, MVP_HEROES.h05B];
    const wOff = summarizePair('无护壁·基准队', F2, boss, 30, true, { enemyWard: false });
    const wOn = summarizePair('开护壁·基准队', F2, boss, 30, true, { enemyWard: true });
    const wFix = summarizePair('开护壁·单破壁斥候', squadBreach, boss, 30, true, { enemyWard: true });
    const wCtrl = summarizePair('开护壁·同值无破壁', squadNoBreach, boss, 30, true, { enemyWard: true });
    for (const r of [wOff, wOn, wFix, wCtrl]) {
      console.log(`  ${r.name.padEnd(12)} 胜 ${r.score} (${r.avgSec}s) | 破防 ${r.brokenCount}/30 中位tick=${r.brokenMed} | 免疫hit均=${r.blockedAvg}`);
    }
    const wDetA = JSON.stringify(runBattle(squadBreach, boss, 4242, true, { enemyWard: true }).log);
    const wDetB = JSON.stringify(runBattle(squadBreach, boss, 4242, true, { enemyWard: true }).log);
    console.log(`  WARD_DETERMINISTIC ${wDetA === wDetB}`);
  }

  if (process.env.MIX === '1') {
    console.log('\n[MIX 跨派系混编多状态共存与对称验证] 30 种子');
    const mA = summarizePair('MIX_A 镜像', MIX_A, MIX_A, 30, true);
    const mB = summarizePair('MIX_B 镜像', MIX_B, MIX_B, 30, true);
    const mAB = summarizePair('MIX_A vs MIX_B', MIX_A, MIX_B, 30, true);
    console.log(`  MIX_A 镜像   胜 ${mA.score} | 均长 ${mA.avgSec}s | 超时 ${mA.timeoutCount}/30 | 单体最大异类状态=${mA.maxCat} | 共存tick均=${mA.coexistAvg}`);
    console.log(`  MIX_B 镜像   胜 ${mB.score} | 均长 ${mB.avgSec}s | 超时 ${mB.timeoutCount}/30 | 单体最大异类状态=${mB.maxCat} | 共存tick均=${mB.coexistAvg}`);
    const x = mAB.m0;
    console.log(`  MIX_A vs B   胜 ${mAB.score} | 均长 ${mAB.avgSec}s | 超时 ${mAB.timeoutCount}/30 | 单体最大异类状态=${mAB.maxCat} | 共存tick均=${mAB.coexistAvg}`);
    console.log(`    混编指纹(MIX_A局均): 推=${mAB.avg(x.push)} 拉=${mAB.avg(x.pull)} 换位=${mAB.avg(x.swap)} 猎伤=${mAB.avg(x.preyBonusHits)}`
      + ` | 治疗=${mAB.avg(x.heal)} 到期=${mAB.avg(x.expireTrig)} 逐tick=${mAB.avg(x.tickTrig)}`
      + ` | 受击反照=${mAB.avg(x.damagedTrig)} 引爆=${mAB.avg(x.detonate)}(${mAB.avg(x.detonateDmg)}伤)`);
    const mDetA = JSON.stringify(runBattle(MIX_A, MIX_B, 4242, true).log);
    const mDetB = JSON.stringify(runBattle(MIX_A, MIX_B, 4242, true).log);
    console.log(`  MIX_DETERMINISTIC  ${mDetA === mDetB}`);
  }
}

module.exports = { MVP_HEROES, COUNTER_BREACH_HERO, NO_BREACH_CTRL_HERO, STATUS_DEFS, MIX_A, MIX_B, createBattle, step, runBattle };
