'use strict';
// 六边形格盘纸面原型：验证空间规则、4 槽裁决链与效果闭集写入时点。
// 运行：node play/proto/battle-probe.cjs
// 消融：VARIANT=order_flip|mirror|no_rotate|no_sym|odd_r|range_tight|kill_immediate|fixed_enemy_col|no_bound
//       |no_slots|immediate_effects|no_zone|no_mark|no_displace|no_shift|no_cd_reset
//       |band_equal|no_chain（装配槽归因，可叠加：VARIANT=band_equal|no_chain）
// 装置：SIGNATURE=1 三族签名分布；SCORE=1 技能资产实测（机器可读，供 skill-score.cjs 消费）。
// 纪律：事件流只记格坐标；本文件不 import 产品代码，只读同目录原型数据。
const { SKILL_ASSETS, runtimeSkill, runtimeTalent } = require('./skill-defs.cjs');

const COLS = 9;
const ROWS = 12;                  // 每方 6 行 × 9 列 = 54 格
const GAUGE = 75;
const MAX_TICKS = 300;
const TICK_MS = 200;              // 基准局长 139 tick × 200ms ≈ 27.8 秒
const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
const CUBE_DIRS = [[1, -1, 0], [1, 0, -1], [0, 1, -1], [-1, 1, 0], [-1, 0, 1], [0, -1, 1]];
const BASE_PATTERN = [0, 1, 1, 0, 0, 1, 1, 0];
const POLICY_POOL = ['always', 'night_shadow', 'peril'];
const EFFECT_TYPES = ['damage', 'displace', 'hex_zone', 'mark', 'gauge_shift'];
// 字段契约登记（04 §五/§六/§八）：结算批 / 覆盖 / 事件谓词 / 吟唱已承接，仅在新签名字面量上启用，base 逐位不变。
// target / shape 是结算批级字段，两类资产各持一份；effects[] 成员只能可选覆盖且只收窄不扩张。
// timing 不是效果字段：响应式触发时点归 StatusDef.trigger。
const BATCH_FIELDS = ['target', 'shape'];
const EFFECT_OVERRIDE_FIELDS = ['target', 'shape'];
const SKILL_DEF_FIELDS = ['id', 'displayName', 'dmg', 'cd', 'cost', 'castTime', 'target', 'shape', 'effects', 'defaultPolicy', 'describe'];
const STATUS_DEF_FIELDS = ['id', 'category', 'duration', 'maxStacks', 'stackPolicy', 'trigger', 'target', 'shape', 'effects'];
const TARGET_SIDES = ['enemy', 'ally', 'self'];
const TARGET_PICKS = ['stable', 'nearest', 'lowest_hp_percent', 'highest_hp_percent'];
const SHAPES = ['single', 'ring', 'line'];
const STATUS_TRIGGERS = ['on_applied', 'on_opportunity', 'on_damaged', 'on_tick', 'on_expire', 'on_kill'];

const VARIANT = process.env.VARIANT || '';
const mirrorSetup = VARIANT.includes('mirror');
const orderFlip = VARIANT.includes('order_flip');
const noRotate = VARIANT.includes('no_rotate');
const noSym = VARIANT.includes('no_sym');
const oddR = VARIANT.includes('odd_r');
const rangeTight = VARIANT.includes('range_tight');
const killImmediate = VARIANT.includes('kill_immediate');
// 阵线约束消融：撤掉后后排可自由越过中线，行站位退回「入场延迟」。
const noBound = VARIANT.includes('no_bound');
// 基准对局：敌方列固定居中（Setup 期布阵公开，玩家可据此做列决策）。
const fixedEnemyCol = VARIANT.includes('fixed_enemy_col');
// 4 槽消融：只留天赋槽 0，复现单技能基线。
const noSlots = VARIANT.includes('no_slots');
// 写入时点消融：非 damage 效果改为同 tick 写入，观察同 tick 内是否污染 when 的可见集。
const immediateEffects = VARIANT.includes('immediate_effects');
// 纸面基线兼容：普攻重置天赋槽 CD（单技能时代的 CD 语义），可撤除做消融。
const cdReset = !VARIANT.includes('no_cd_reset');
// 装配槽归因：band_equal 撤掉五档分级，全归同档交给 slotOrder 破平。
const bandEqual = VARIANT.includes('band_equal');
// 装配槽归因：no_chain 放行 night_shadow / in_zone / has_mark 三个条件谓词。
const noChain = VARIANT.includes('no_chain');
const effectOff = {
  hex_zone: VARIANT.includes('no_zone'),
  mark: VARIANT.includes('no_mark'),
  displace: VARIANT.includes('no_displace'),
  gauge_shift: VARIANT.includes('no_shift'),
};

// 基准数值：HP 按目标局长反推，先量分布后定值（见 docs/ddd/00 §五 rationale）。
// HeroDef 只带英雄侧数值；技能侧 dmg/cd/cost/effects 归 SkillDef（04 §五）。
const HEROES = [
  { id: 'h1', hp: 300, atk: 13, range: { normal: 1, tight: 1 }, rate: 16, talent: 't1' },
  { id: 'h2', hp: 184, atk: 11, range: { normal: 4, tight: 3 }, rate: 18, talent: 't2' },
  { id: 'h3', hp: 168, atk: 8, range: { normal: 3, tight: 2 }, rate: 14, talent: 't3' },
  { id: 'h4', hp: 340, atk: 9, range: { normal: 1, tight: 1 }, rate: 13, talent: 't4' },
].map((h) => ({ ...h, range: h.range[rangeTight ? 'tight' : 'normal'] }));

// 天赋槽 0 随英雄自带、不可替换；数值与单技能基线逐项一致。
// castTime 是 SkillDef 的释放代价轴（04 §六）：封闭档 {0,1,2} tick（0 瞬发 / 1 短吟 / 2 长吟），
// 起/成/废结算已承接（L691-718；SIGNATURE 探针 sig_vigil castTime=2 实测起 3.9/成 3.8/废 0.1 每局）。
// 本表天赋与商店基线取 0 逐位兼容；铺量资产表 skill-defs.cjs 已用 0×294/1×7/2×3，非 [待量]。
const TALENTS = {
  t1: { id: 't1', dmg: 22, cd: 5, cost: 3, castTime: 0, defaultPolicy: 'always', fx: 'slash', effects: [{ type: 'damage' }] },
  t2: { id: 't2', dmg: 19, cd: 4, cost: 3, castTime: 0, defaultPolicy: 'always', fx: 'bolt', effects: [{ type: 'damage' }] },
  t3: { id: 't3', dmg: 30, cd: 7, cost: 4, castTime: 0, defaultPolicy: 'always', fx: 'lightning', effects: [{ type: 'damage' }] },
  // aoe:true 是旧的布尔开关，等价于批级 target.side='enemy' + shape='ring',radius=1,limit=3；保持逐位兼容。
  t4: { id: 't4', dmg: 18, cd: 6, cost: 3, castTime: 0, defaultPolicy: 'always', fx: 'spikes', effects: [{ type: 'damage', aoe: true }] },
};

// 装配槽 1..3：每条 SkillDef 占一个机制动词，damage 只是兑现通道，不抬总量。
// 条件链：夜相位写格域 → 格域内 damage 兑现并留 mark → 带 mark 才轮到位移与量表改写。
// band 由 policy 给出（night_shadow / in_zone / has_mark = 兑现 3），同档时 slotOrder 让天赋先。
const SHOP_SKILLS = {
  zone: { id: 'zone', dmg: 8, cd: 6, cost: 3, castTime: 0, defaultPolicy: 'night_shadow', fx: 'flame',
    effects: [{ type: 'damage' }, { type: 'hex_zone', radius: 1, ticks: 10 }] },
  mark: { id: 'mark', dmg: 9, cd: 5, cost: 3, castTime: 0, defaultPolicy: 'in_zone', fx: 'bolt',
    effects: [{ type: 'damage' }, { type: 'mark', category: 'exposed', ticks: 8 }] },
  shift: { id: 'shift', dmg: 7, cd: 6, cost: 3, castTime: 0, defaultPolicy: 'has_mark', fx: 'lightning',
    effects: [{ type: 'damage' }, { type: 'displace', n: 1 }, { type: 'gauge_shift', gauge: -6 }] },
};
const LOADOUT = ['zone', 'mark', 'shift'];   // Setup 冻结的装配：槽 1..3

// resolvePolicy(skill, pick) 是纯函数：null 取缺省，零抽样、零写回。
function resolvePolicy(skill, pick) { return pick === null || pick === undefined ? skill.defaultPolicy : pick; }

const cellKey = (col, row) => row * COLS + col;

// ── 几何：axial / cube (q,r)，s = -q-r；六邻域全盘一致 ──
function toCube(col, row) {
  if (!oddR) return { q: col, r: row, s: -col - row };
  const parity = ((row % 2) + 2) % 2;
  const q = col - (row - parity) / 2;
  return { q, r: row, s: -q - row };
}
function hexDist(a, b) {
  const A = toCube(a.col, a.row);
  const B = toCube(b.col, b.row);
  return (Math.abs(A.q - B.q) + Math.abs(A.r - B.r) + Math.abs(A.s - B.s)) / 2;
}
function neighbors(col, row) {
  if (!oddR) {
    const out = [];
    for (const [dq, dr] of DIRS) {
      const q = col + dq, r = row + dr;
      if (q >= 0 && q < COLS && r >= 0 && r < ROWS) out.push({ col: q, row: r });
    }
    return out;
  }
  const c = toCube(col, row);
  const out = [];
  for (const [dq, dr] of CUBE_DIRS) {
    const q = c.q + dq, r = c.r + dr;
    const parity = ((r % 2) + 2) % 2;
    const cc = q + (r - parity) / 2;
    if (Number.isInteger(cc) && cc >= 0 && cc < COLS && r >= 0 && r < ROWS) out.push({ col: cc, row: r });
  }
  return out;
}

// ── 对称破平：破平项一律投影到阵营局部坐标 ──
// 镜像变换 (col,row) -> (COLS-1-col, ROWS-1-row) 是 axial 网格的等距旋转，
// 两方在镜像 Setup 下看到的局部序完全一致；noSym 时退回绝对坐标做消融。
const lcol = (team, col) => (noSym || team === 0 ? col : COLS - 1 - col);
const lrow = (team, row) => (noSym || team === 0 ? row : ROWS - 1 - row);
const rowFor = (team, rowIdx) => (team === 0 ? (rowIdx === 0 ? 6 : 10) : (rowIdx === 0 ? 5 : 1));
const colFor = (team, col) => (team === 0 ? col : COLS - 1 - col);
// 阵线约束用独立的局部行投影，不受 noSym 消融影响（INV-13）。
const localRow = (team, row) => (team === 0 ? row : ROWS - 1 - row);
const ownHalf = (team, row) => localRow(team, row) >= ROWS / 2;
const lineBound = !noBound;

// 每 tick 轮换起点；flip 只平移相位，用于验证「胜负不依赖先手序」。
function firstTeam(tick, flip) {
  const rot = noRotate ? 0 : tick % 2;
  return flip ? 1 - rot : rot;
}

function lcg(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// picks: [{ row: 0前/1后, col, policy }]；team1 的格位取镜像。
// opts: { symmetric, flip, immediate, enemyPicks, noSlots, enemyWard, playerTalents }
//   enemyPicks = 整备期公开的敌方情报（只给 Setup 装配轴，零抽样、不改 HeroDef 数值）。
//   enemyWard = 敌方机制位「绝对护壁」：{ breachCategory } 激活时敌方免疫 damage，tick 边界读到该类别 mark 全队破防；缺省 null 逐位不变。
//   playerTalents = 纸面层「换上场对策英雄」：按 idx 覆盖 team0 天赋 def；缺省走内核天赋逐位不变。
//   enemyTalents = 同上覆盖 team1 天赋 def；仅在 SCORE 整链装配装置传入，缺省逐位不变（base 不受影响）。
function createBattle(seed, picks, opts = {}) {
  const symmetric = opts.symmetric ?? mirrorSetup;
  const flip = opts.flip ?? orderFlip;
  const killMode = (opts.immediate ?? killImmediate) ? 'immediate' : 'deferred';
  const useSlots = !(noSlots || opts.noSlots);
  const rand = lcg(seed);
  const jitter = Math.floor(rand() * 7) - 3;
  let enemyPicks;
  if (symmetric) {
    enemyPicks = picks.map((p) => ({ row: p.row, col: p.col, policy: p.policy }));
  } else if (opts.enemyPicks) {
    enemyPicks = opts.enemyPicks.map((p) => ({ row: p.row, col: p.col, policy: p.policy }));
  } else {
    enemyPicks = HEROES.map((_, i) => {
      const sampledCol = 2 + Math.floor(rand() * 4);   // 保持 rand 序列不变
      return {
        row: Math.floor(rand() * 2),
        col: fixedEnemyCol ? 2 + i : sampledCol,
        policy: POLICY_POOL[Math.floor(rand() * POLICY_POOL.length)],
      };
    });
  }
  const units = [];
  for (const team of [0, 1]) {
    const slotsOn = team === 0 ? useSlots : !(noSlots || opts.noSlots || opts.enemyNoSlots);
    // 敌方装配强度轴：轮次递增的装配槽数（机制位，非数值倍率，撞不到 04 §四红线）。
    // 默认 enemyLoadout / enemyNoSlots 未给 → 与玩家装配完全一致，base 逐位不变。
    const teamLoadout = (team === 1 && opts.enemyLoadout) ? opts.enemyLoadout : (opts.loadout || LOADOUT);
    for (let i = 0; i < HEROES.length; i++) {
      const def = HEROES[i];
      const pick = team === 0 ? picks[i] : enemyPicks[i];
      // 4 槽 = 天赋 1 + 装配 3；Grant 与 Instance 一起进 Setup 冻结。
      // 槽 0 天赋 def：paper 层 playerTalents 覆盖 =「换上场对策英雄」；未给时走内核天赋，逐位不变。
      const talentDef = (team === 0 && opts.playerTalents && opts.playerTalents[i]) ? opts.playerTalents[i]
        : (team === 1 && opts.enemyTalents && opts.enemyTalents[i]) ? opts.enemyTalents[i]
          : TALENTS[def.talent];
      const slots = [{ skill: talentDef, policy: resolvePolicy(talentDef, pick.policy) }];
      if (slotsOn) {
        teamLoadout.forEach((entry, k) => {
          const sk = typeof entry === 'string' ? SHOP_SKILLS[entry] : entry;
          slots[k + 1] = { skill: sk, policy: resolvePolicy(sk, null) };
        });
      }
      units.push({
        id: `${team}-${def.id}`, team, idx: i, def,
        col: colFor(team, pick.col), row: rowFor(team, pick.row), dest: null,
        line: pick.row,                    // Setup 冻结的阵线角色：0 前排 / 1 后排
        hp: def.hp, maxHp: def.hp, hpSnapshot: def.hp,
        gauge: 0, energy: 5, cd: [0, 0, 0, 0], slots, casting: -1,
        targetId: null, alive: true, lastKillTick: 0,
        markRemain: 0, markCategory: null, markTick: -1, markUsed: false, displacedTick: -1,
      });
    }
  }
  return {
    seed, tick: 0, phase: 'day', shadow: [0, 0], units, log: [], ended: null,
    jitter, flip, killMode, pendingDeaths: [], pendingEffects: [], zones: [],
    occ: new Set(units.map((u) => cellKey(u.col, u.row))),
    switches: 0, firstHit: [null, null], opps: [0, 0], wasted: [0, 0], pushes: 0,
    fxCount: Object.fromEntries(EFFECT_TYPES.map((t) => [t, 0])),
    slotCasts: [0, 0, 0, 0], zoneHits: 0, sameTickReads: 0,
    statusTicks: 0, statusReads: 0, statusWaste: 0,
    // 敌方机制位「绝对护壁」：默认 null（逐位不变）；opts.enemyWard 给定时才激活。
    ward: opts.enemyWard ? { active: true, brokenTick: null, breachCategory: opts.enemyWard.breachCategory } : null,
    wardBlockedHits: 0, wardReads: 0,
    // 承接面：吟唱预告 / 成员覆盖事件 / 签名探针计数
    casts: [], castStarted: 0, castDone: 0, castVoid: 0,
    overrideCount: 0, overrideLog: [],
    probe: { checks: Object.fromEntries(PROBE_PREDS.map((p) => [p, 0])),
      hits: Object.fromEntries(PROBE_PREDS.map((p) => [p, 0])), covers: 0 },
  };
}

const byId = (b, id) => (id ? b.units.find((u) => u.id === id) ?? null : null);

// 索敌 = 格距最近；相等按 idx（镜像不变）破平。粘滞：只在目标失效时重选。
function nearestEnemy(b, u) {
  let best = null, bd = Infinity;
  for (const o of b.units) {
    if (!o.alive || o.team === u.team) continue;
    const d = hexDist(u, o);
    if (d < bd || (d === bd && best && o.idx < best.idx)) { bd = d; best = o; }
  }
  return best;
}

// 扇面 = 「目标射程环内、离自身最近、未被占用」的格；破平项全部走局部坐标。
// 阵线约束：后排（line=1）的落点只能在本方半区，使 Setup 冻结的行位不被移动抹平。
// 压线推进：射程环内若无合法落点，则压到本方半区离目标最近的格，避免双方隔盘僵持。
function pickDest(b, u, t) {
  let best = null, bs = Infinity;
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const k = cellKey(col, row);
      if (k !== cellKey(u.col, u.row) && b.occ.has(k)) continue;
      if (lineBound && u.line === 1 && !ownHalf(u.team, row)) continue;
      const cell = { col, row };
      if (hexDist(cell, t) > u.def.range) continue;
      const score = hexDist(cell, u) * 1000 + lrow(u.team, row) * 10 + lcol(u.team, col);
      if (score < bs) { bs = score; best = cell; }
    }
  }
  if (!best && lineBound && u.line === 1) {
    b.pushes++;
    let fs = Infinity;
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        if (!ownHalf(u.team, row)) continue;
        const k = cellKey(col, row);
        if (k !== cellKey(u.col, u.row) && b.occ.has(k)) continue;
        const cell = { col, row };
        const sc = hexDist(cell, t) * 1000 + lrow(u.team, row) * 10 + lcol(u.team, col);
        if (sc < fs) { fs = sc; best = cell; }
      }
    }
  }
  return best;
}

function moveAll(b, first) {
  // 按 idx 成对交错、每 tick 轮换谁先；不再让某一方固定先分配落点。
  const list = [];
  for (let i = 0; i < HEROES.length; i++) {
    for (const team of [first, 1 - first]) {
      const u = b.units.find((x) => x.team === team && x.idx === i);
      if (u) list.push(u);
    }
  }
  for (const u of list) {
    if (!u.alive) continue;
    let t = byId(b, u.targetId);
    if (!t || !t.alive) {
      const died = !!t && !t.alive;
      if (u.targetId !== null && !died) b.switches++;
      t = nearestEnemy(b, u);
      u.targetId = t ? t.id : null;
    }
    if (!t) continue;
    const dest = pickDest(b, u, t);
    if (!dest) continue;
    u.dest = dest;
    if (dest.col === u.col && dest.row === u.row) continue;
    const cur = hexDist(u, dest);
    const cand = neighbors(u.col, u.row)
      .filter((c) => !b.occ.has(cellKey(c.col, c.row))
        && !(lineBound && u.line === 1 && !ownHalf(u.team, c.row))
        && hexDist(c, dest) < cur)
      .sort((x, y) => hexDist(x, dest) - hexDist(y, dest)
        || lrow(u.team, x.row) - lrow(u.team, y.row)
        || lcol(u.team, x.col) - lcol(u.team, y.col));
    if (cand.length) {
      b.occ.delete(cellKey(u.col, u.row));
      u.col = cand[0].col;
      u.row = cand[0].row;
      b.occ.add(cellKey(u.col, u.row));
    }
  }
}

// ── 策略：封闭谓词 + 五档 band + slotOrder 裁决 ──
function enemyCharging(b, u) {
  return b.units.some((o) => o.alive && o.team !== u.team && o.slots[0].policy === 'peril'
    && o.cd[0] === 0 && o.energy >= o.slots[0].skill.cost);
}
// 事件谓词按注册式扩写（03 §六）：新增谓词 = 注册一条求值，不改 whenOk 的 if 链。
// 阈值是量分布用的探针值，[待量]，不进规格数值台账。
const EVENT_WINDOW = 3;
// 派系·贰空间谓词的探针阈值：格距带、合围邻域数、位移事件窗口，全部 [待量]。
const DISTANCE_BAND = [2, 4];
const SURROUND_MIN = 2;
const DISPLACE_WINDOW = 3;
// 阈值档位（P1-b，2026-12-18 主人拍板三档）：泛用/标准/稀有，对齐稀有度 T2/T3/T4 认知结构。
// 命中率由 BAND=1 装置实跑 30 种子 × 21,289 目标读数校准（ratio 为实测占比，非 [待量]）。
// meter_compare：gauge >= 档（GAUGE=75 满档）；hp_percent：可见集 hp% < 档（整数交叉乘零浮点）。
// 默认谓词读「标准档」= METER_BAND/HP_BAND 现值，故落档不改逐位基线；泛用/稀有档供后续家族挂接。
const METER_TIERS = {
  common: { value: 30, hit: 61.17 },    // 泛用：填槽 / 常备构筑，~60% 可读
  normal: { value: 40, hit: 47.09 },    // 标准：主链主力签名，~45% 可读（现值）
  rare: { value: 55, hit: 26.57 },      // 稀有：counter 位 / 高回报签名，~28% 可读
};
const HP_TIERS = {
  common: { value: 65, hit: 57.95 },    // 泛用（hp% < 65，命中率高 = 信号常见）
  normal: { value: 50, hit: 43.72 },    // 标准（现值）
  rare: { value: 35, hit: 29.70 },      // 稀有（hp% < 35，命中率低 = 信号稀有）
};
const METER_BAND = METER_TIERS.normal.value;  // 40，谓词默认口径
const HP_BAND = HP_TIERS.normal.value;        // 50，谓词默认口径
const PREDICATE_REGISTRY = {
  on_kill: (b, u) => u.lastKillTick > 0 && b.tick - u.lastKillTick <= EVENT_WINDOW,
  dead_count: (b, u) => b.units.some((o) => !o.alive && o.team === u.team),
  // 03 §六 空间谓词域：按格距 / 六邻域求值，这里补注册求值，不新增判别类别。
  distance_band: (b, u) => {
    const t = byId(b, u.targetId);
    if (!t || !t.alive) return false;
    const d = hexDist(u, t);
    return d >= DISTANCE_BAND[0] && d <= DISTANCE_BAND[1];
  },
  surrounded: (b, u) => {
    const t = byId(b, u.targetId);
    if (!t || !t.alive) return false;
    const cells = new Set(neighbors(t.col, t.row).map((c) => cellKey(c.col, c.row)));
    return b.units.filter((o) => o.alive && o.team === u.team
      && cells.has(cellKey(o.col, o.row))).length >= SURROUND_MIN;
  },
  // 03 §六 target_* 族：读 tick 边界写入的位移事实，消费 displaced_position 供给。
  target_displaced: (b, u) => {
    const t = byId(b, u.targetId);
    return !!t && t.alive && t.displacedTick >= 0 && b.tick - t.displacedTick <= DISPLACE_WINDOW;
  },
  // 03 §六 空间谓词：读 from → to 射线所取的 cube 主轴，与 shapeCells 的 line 主轴判据同构。
  facing_is: (b, u) => {
    const t = byId(b, u.targetId);
    if (!t || !t.alive) return false;
    const A = toCube(u.col, u.row), B = toCube(t.col, t.row);
    const d = { q: Math.abs(B.q - A.q), r: Math.abs(B.r - A.r), s: Math.abs(B.s - A.s) };
    return d.q === 0 || d.r === 0 || d.s === 0;
  },
  // 03 §六 局面谓词：读粘滞目标量表，承接 gauge_shift 改写的供给。
  meter_compare: (b, u) => {
    const t = byId(b, u.targetId);
    return !!t && t.alive && t.gauge >= METER_BAND;
  },
  // 03 §六 行为谓词：读敌方蓄力预告（o.intent 的探针实现 = peril 槽可出手）。
  enemy_charging: (b, u) => enemyCharging(b, u),
  // 03 §六 状态谓词：has_status 读「任意存活 mark」，不挑类别；格域由 in_zone 读，不在此判别成员内。
  has_status: (b, u) => {
    const t = byId(b, u.targetId);
    if (!t || !t.alive || t.markRemain <= 0) return false;
    b.statusReads++; t.markUsed = true;
    return true;
  },
  // 03 §六 状态谓词：has_category 读「带类别的 mark」——比 has_status 窄一档，供禁令/违例判定。
  // 其余类别（zone 等）不在此判别成员内，按 03 §六「注册为恒假并写明原因」处理。
  has_category: (b, u) => {
    const t = byId(b, u.targetId);
    if (!t || !t.alive || t.markRemain <= 0 || !t.markCategory) return false;
    b.statusReads++; t.markUsed = true;
    return true;
  },
  // 03 §六 单位谓词：hp_percent 读粘滞目标的可见集血量比（tick 边界快照 hpSnapshot），
  // 整数交叉乘、零浮点；与 meter_compare 同目标配对，供派系·陆「押极开门」与派系·柒「以血养命」。
  hp_percent: (b, u) => {
    const t = byId(b, u.targetId);
    return !!t && t.alive && t.hpSnapshot * 100 < HP_BAND * t.maxHp;
  },
  // 03 §六 局面谓词：phase_is 读当前相位是否为 day（正午公证处用）；
  // night_shadow 仍是 night + 影辉的合取谓词，不与此冲突。
  phase_is: (b, u) => b.phase === 'day',
};
const PROBE_PREDS = [...Object.keys(PREDICATE_REGISTRY), 'peril', 'night_shadow'];
function whenOk(b, u, id) {
  const ok = whenPred(b, u, id);
  if (b.probe && PROBE_PREDS.includes(id)) { b.probe.checks[id]++; if (ok) b.probe.hits[id]++; }
  return ok;
}
function whenPred(b, u, id) {
  if (PREDICATE_REGISTRY[id]) return PREDICATE_REGISTRY[id](b, u);
  if (id === 'always') return true;
  if (noChain && (id === 'night_shadow' || id === 'in_zone' || id === 'has_mark')) return true;
  if (id === 'night_shadow') return b.phase === 'night' && b.shadow[u.team] >= 3;
  if (id === 'peril') return u.hp * 100 < 50 * u.maxHp || enemyCharging(b, u);
  if (id === 'in_zone') {                  // 空间谓词：读 tick 边界写入的格域
    const t = byId(b, u.targetId);
    if (!t || !t.alive) return false;
    const z = b.zones.find((x) => x.remain > 0 && x.cells.has(cellKey(t.col, t.row)));
    if (z && z.tick === b.tick) b.sameTickReads++;   // 契约探针：同 tick 内读到边界写入
    if (z) { b.statusReads++; z.used = true; }      // 状态子评分实测：格域被消费
    return !!z;
  }
  if (id === 'has_mark') {                 // 状态谓词：读 tick 边界写入的 mark
    const t = byId(b, u.targetId);
    if (!t || !t.alive || t.markRemain <= 0) return false;
    if (t.markTick === b.tick) b.sameTickReads++;
    b.statusReads++; t.markUsed = true;             // 状态子评分实测：标记被消费
    return true;
  }
  return false;
}
function policyBand(id) {
  if (bandEqual) return 2;               // 消融：分级全部撤掉，全归生产档，只留 slotOrder 破平
  // 五档（INV-07）：反制0 / 布设1（暂无策略占用，铺量期后继填入）/ 生产2 / 兑现3 / 基础4。
  // 相对序与旧四档一致（peril<always<其他<普攻），仅整体平移，基线逐位不变。
  return id === 'peril' ? 0 : id === 'always' ? 2 : 3;
}

function choose(b, u) {
  const t = byId(b, u.targetId);
  if (!t || !t.alive || hexDist(u, t) > u.def.range) return null;
  // 候选：普攻（基础档 4，sink=null）+ 各槽技能；唯一稳定序 band → slotOrder → 分支定义序。
  const out = [{ band: 4, slot: -1, order: 0, kind: 'basic', dmg: u.def.atk, fx: 'basic', cd: 0, cost: 0, skill: null, label: '普攻' }];
  for (let s = 0; s < u.slots.length; s++) {
    const inst = u.slots[s];
    if (!inst || s === u.casting) continue;  // 吟唱中的槽不再进候选（03 §五）
    const sk = inst.skill;
    if (u.cd[s] > 0 || u.energy < sk.cost) continue;
    if (!whenOk(b, u, inst.policy)) continue;
    out.push({
      band: policyBand(inst.policy), slot: s, order: 0, kind: 'skill',
      dmg: sk.dmg, fx: sk.fx, cd: sk.cd, cost: sk.cost, skill: sk, label: '技能',
    });
  }
  out.sort((a, c) => a.band - c.band || a.slot - c.slot || a.order - c.order);
  return out[0];                          // sink='skill' 单位内互斥：取首个
}

// ── 结算批：批级 target × shape 取命中集，effects[] 成员可选覆盖且只收窄（04 §六） ──
// 旧 aoe:true 等价于 shape='ring',radius=1,limit=3；无新字段时走旧路径，保证 base 逐位不变。
const DEFAULT_TARGET = { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 };
function resolveBatch(skill) {
  if (!skill) return { target: DEFAULT_TARGET, shape: 'single', radius: 0, axis: null, length: 0 };
  const aoe = skill.effects.some((e) => e.type === 'damage' && e.aoe);
  return {
    target: skill.target || { ...DEFAULT_TARGET, area: { center: 'target', n: aoe ? 1 : 0 }, limit: aoe ? 3 : 1 },
    shape: skill.shape || (aoe ? 'ring' : 'single'),
    radius: skill.radius ?? (aoe ? 1 : 0),
    axis: skill.axis ?? null,
    length: skill.length ?? 0,
  };
}
// 形状格集合：ring 按六邻域扩张；line 取 from → to 射线变化最小的 cube 主轴保持恒定。
function shapeCells(b, u, t, batch) {
  if (batch.shape === 'single') return [cellKey(t.col, t.row)];
  if (batch.shape === 'ring') {
    const out = new Set([cellKey(t.col, t.row)]);
    let frontier = [{ col: t.col, row: t.row }];
    for (let i = 0; i < (batch.radius || 1); i++) {
      const next = [];
      for (const c of frontier) for (const n of neighbors(c.col, c.row)) {
        const k = cellKey(n.col, n.row);
        if (!out.has(k)) { out.add(k); next.push(n); }
      }
      frontier = next;
    }
    return [...out];
  }
  const A = toCube(u.col, u.row), B = toCube(t.col, t.row);
  const dev = { q: Math.abs(B.q - A.q), r: Math.abs(B.r - A.r), s: Math.abs(B.s - A.s) };
  const axis = batch.axis || ['q', 'r', 's'].sort((x, y) => dev[x] - dev[y])[0];
  const out = [];
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
    if (toCube(col, row)[axis] !== A[axis]) continue;
    if (batch.length && hexDist({ col, row }, t) > batch.length) continue;
    out.push(cellKey(col, row));
  }
  return out;
}
// pick 是排序键、不是 when 谓词；hp_percent 用整数交叉乘，破平一律投影到阵营局部坐标。
function selectVictims(b, u, t, batch) {
  const cells = new Set(shapeCells(b, u, t, batch));
  const center = batch.target.area?.center === 'self' ? u : t;
  const n = batch.target.area?.n ?? 0;
  const side = batch.target.side || 'enemy';
  const cands = b.units.filter((o) => o.alive
    && (side === 'self' ? o === u : side === 'ally' ? o.team === u.team : o.team !== u.team)
    && (n === 0 || hexDist(o, center) <= n)
    && cells.has(cellKey(o.col, o.row)));
  const pick = batch.target.pick || 'stable';
  cands.sort((x, y) => {
    let c = 0;
    if (pick === 'nearest') c = hexDist(x, u) - hexDist(y, u);
    // hp_percent 是可见集读取：用 tick 边界快照，不读结算期已改写的 HP（04 §六 结算契约）。
    else if (pick === 'lowest_hp_percent') c = x.hpSnapshot * y.maxHp - y.hpSnapshot * x.maxHp;
    else if (pick === 'highest_hp_percent') c = y.hpSnapshot * x.maxHp - x.hpSnapshot * y.maxHp;
    return c || lrow(u.team, x.row) - lrow(u.team, y.row)
      || lcol(u.team, x.col) - lcol(u.team, y.col) || x.idx - y.idx;
  });
  return cands.slice(0, Math.max(1, batch.target.limit || 1));
}
// 覆盖只收窄：limit 与形状命中格数不得超过批级，覆盖链数进苛刻度轴。
function narrowBatch(batch, e) {
  if (!e.target && !e.shape) return batch;
  const target = e.target
    ? { ...batch.target, ...e.target, limit: Math.min(e.target.limit ?? batch.target.limit, batch.target.limit) }
    : batch.target;
  const shape = e.shape || batch.shape;
  return { ...batch, target, shape, radius: shape === 'ring' ? batch.radius : 0 };
}
// 折价按批级 shape 的最大命中数封档：ring=3 / line=length / single=1，再与 target.limit 取 min。
// 追认口径（04 §六、02 §六）：期望总伤与单体持平——per = round(dmg / min(byShape, limit))，
// limit=1 时 per=dmg 全额，故 radius=3 的 ring 亦不超伤。系数非 [待量]。
function maxHits(batch) {
  const byShape = batch.shape === 'ring' ? 3 : batch.shape === 'line' ? (batch.length || 3) : 1;
  return Math.max(1, Math.min(byShape, batch.target.limit || 1));
}

// ── 效果闭集：非 damage 一律 tick 边界写入，下一 tick 起进可见集 ──
function applyEffect(b, u, t, e) {
  if (!t || !t.alive) return;
  if (e.type === 'hex_zone') {
    const cells = new Set([cellKey(t.col, t.row)]);
    if (e.radius >= 1) for (const c of neighbors(t.col, t.row)) cells.add(cellKey(c.col, c.row));
    b.zones.push({ cells, remain: e.ticks, team: u.team, tick: b.tick, used: false });
  } else if (e.type === 'mark') {
    t.markRemain = Math.max(t.markRemain, e.ticks);
    t.markCategory = e.category;
    t.markTick = b.tick;
    t.markUsed = false;
  } else if (e.type === 'displace') {
    const cand = neighbors(t.col, t.row)
      .filter((c) => !b.occ.has(cellKey(c.col, c.row))
        && hexDist(c, u) > hexDist(t, u)
        && !(lineBound && t.line === 1 && !ownHalf(t.team, c.row)))
      .sort((x, y) => hexDist(y, u) - hexDist(x, u)
        || lrow(t.team, x.row) - lrow(t.team, y.row)
        || lcol(t.team, x.col) - lcol(t.team, y.col));
    if (cand.length) {
      b.occ.delete(cellKey(t.col, t.row));
      t.col = cand[0].col;
      t.row = cand[0].row;
      b.occ.add(cellKey(t.col, t.row));
      t.displacedTick = b.tick;          // 边界写入的位移事实，下一 tick 进可见集
    }
  } else if (e.type === 'gauge_shift') {
    t.gauge = Math.max(0, Math.min(GAUGE, t.gauge + e.gauge));
  }
  b.fxCount[e.type]++;
}

function resolve(b, u, c, castTarget) {
  // 有机会未必出手：choose 返回 null = 尚未走到射程内，机会照样扣掉。
  if (!c) { b.wasted[u.team]++; return; }
  const t = castTarget || byId(b, u.targetId);   // 吟唱延迟结算用登记的目标，不重选目标
  if (!t || !t.alive) return;
  u.energy -= c.cost;
  if (c.slot >= 0) { u.cd[c.slot] = c.skill.cd; b.slotCasts[c.slot]++; }
  else if (cdReset) u.cd[0] = 0;          // 单技能时代的 CD 语义，no_cd_reset 可撤除
  const effects = c.skill ? c.skill.effects : [{ type: 'damage' }];
  let total = 0;
  // hex_zone 只写空间条件；格域命中由后续 damage 行为兑现，不改 victims 口径。
  const aoe = effects.some((e) => e.type === 'damage' && e.aoe);
  if (c.slot >= 0 && c.skill.id === 'mark') b.zoneHits++;
  const batch = resolveBatch(c.skill);
  const usesBatch = !!c.skill && !!(c.skill.target || c.skill.shape
    || c.skill.effects.some((e) => e.target || e.shape));
  const victims = usesBatch ? selectVictims(b, u, t, batch)
    : aoe ? b.units.filter((o) => o.alive && o.team !== u.team && hexDist(o, t) <= 1).slice(0, 3)
      : [t];
  const per = usesBatch ? Math.max(1, Math.round(c.dmg / maxHits(batch)))
    : aoe ? Math.max(1, Math.round(c.dmg / 3)) : c.dmg;
  for (const e of effects) {
    const override = usesBatch && !!(e.target || e.shape);
    const eVictims = override ? selectVictims(b, u, t, narrowBatch(batch, e)) : victims;
    if (override) {                       // 覆盖只改该成员写入对象，不改批级命中集与 log.hits
      b.overrideCount++;
      b.overrideLog.push({ tick: b.tick, unitId: u.id, skill: c.skill.id, effect: e.type,
        hits: eVictims.map((v) => [v.col, v.row]) });
      if (b.probe) b.probe.covers++;
    }
    if (e.type === 'damage') {
      for (const v of eVictims.slice(0, usesBatch ? Math.max(1, batch.target.limit || 1) : eVictims.length)) {
        // 敌方机制位：护壁激活时，打向敌方 team1 的 damage 全额免疫（非数值倍率、非属性放大）。
        if (b.ward && b.ward.active && v.team === 1) { b.wardBlockedHits++; continue; }
        v.hp -= per;
        total += per;
        if (v.hp <= 0) {
          if (b.killMode === 'immediate') { v.hp = 0; v.alive = false; }
          else b.pendingDeaths.push(v);
          u.lastKillTick = b.tick;
        }
      }
      b.fxCount.damage++;
    } else if (effectOff[e.type]) {
      // 逐类消融：该效果成员不执行，其余定义序不变。
    } else if (immediateEffects) {
      applyEffect(b, u, eVictims[0] || t, e);   // 消融：同 tick 写入（预期破对称）
    } else {
      b.pendingEffects.push({ u, t: eVictims[0] || t, e });  // 边界队列
    }
  }
  b.log.push({
    tick: b.tick, unitId: u.id, team: u.team, action: c.label, skill: c.skill ? c.skill.id : null,
    damage: total, from: [u.col, u.row], to: [t.col, t.row],
    hits: victims.map((v) => [v.col, v.row]),
  });
  if (b.firstHit[u.team] === null) b.firstHit[u.team] = b.tick;
}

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

function checkEnd(b) {
  const a = b.units.filter((u) => u.team === 0 && u.alive);
  const e = b.units.filter((u) => u.team === 1 && u.alive);
  if (a.length === 0 || e.length === 0) {
    b.ended = { winner: a.length === 0 && e.length === 0 ? 2 : (a.length > 0 ? 0 : 1), reason: 'clear' };
  } else if (b.tick >= MAX_TICKS) {
    const ha = a.reduce((s, u) => s + u.hp, 0);
    const he = e.reduce((s, u) => s + u.hp, 0);
    b.ended = { winner: ha === he ? 2 : (ha > he ? 0 : 1), reason: 'timeout' };
  }
}

function step(b) {
  if (b.ended) return;
  b.tick += 1;
  const first = firstTeam(b.tick, b.flip);
  b.phase = Math.floor((b.tick + b.jitter) / 60) % 2 === 0 ? 'day' : 'night';
  if (b.phase === 'night' && b.tick % 12 === 0) {
    b.shadow[0] = Math.min(9, b.shadow[0] + 1);
    b.shadow[1] = Math.min(9, b.shadow[1] + 1);
  }
  // 边界写入的格域与状态标记在此递减：写入当 tick 不可见，下一 tick 起进可见集。
  for (const z of b.zones) {
    z.remain -= 1;
    if (z.remain > 0) b.statusTicks++;
    else if (!z.used) b.statusWaste++;
  }
  b.zones = b.zones.filter((z) => z.remain > 0);
  for (const u of b.units) {
    if (!u.alive) continue;
    u.hpSnapshot = u.hp;                // tick 边界快照：排序键与 when 只读可见集
    if (u.markRemain > 0) {
      u.markRemain -= 1;
      if (u.markRemain > 0) b.statusTicks++;
      else { if (!u.markUsed) b.statusWaste++; u.markUsed = false; }
    }
    u.gauge += u.def.rate;
    u.energy = Math.min(10, u.energy + 1);
    for (let s = 0; s < u.cd.length; s++) if (u.cd[s] > 0) u.cd[s] -= 1;
  }
  // 敌方机制位破防：tick 边界读上一 tick 已写入的可见集（mark 递减在上方已完成），
  // 任一存活单位带 breach 类别 mark 且未失活 → 全队护壁失效。无战斗内抽样、无同 tick 写入。
  if (b.ward && b.ward.active) {
    b.wardReads++;
    const breached = b.units.some((u) => u.alive && u.markRemain > 0 && u.markCategory === b.ward.breachCategory);
    if (breached) { b.ward.active = false; b.ward.brokenTick = b.tick; }
  }
  moveAll(b, first);                       // 推进世界严格先于授予机会（INV-04）
  for (const u of ordered(b, first)) {
    if (!u.alive) continue;
    const c = choose(b, u);
    if (u.gauge >= GAUGE) {
      u.gauge -= GAUGE;
      b.opps[u.team]++;
      if (c && c.skill && c.skill.castTime > 0) {
        // 命中后只写吟唱预告；效果在归零的 tick 边界按 effects[] 定义序结算。
        const t = byId(b, u.targetId);
        b.casts.push({ u, c, t, remain: c.skill.castTime });
        u.casting = c.slot;
        b.castStarted++;
      } else resolve(b, u, c);
    }
  }
  if (b.killMode === 'deferred') {         // 击杀只在 tick 边界失活
    for (const v of b.pendingDeaths) {
      if (v.hp <= 0) { v.hp = 0; v.alive = false; }
    }
    b.pendingDeaths.length = 0;
  }
  if (!immediateEffects) {                 // 非 damage 效果只在 tick 边界统一写入
    for (const p of b.pendingEffects) applyEffect(b, p.u, p.t, p.e);
    b.pendingEffects.length = 0;
  }
  // 吟唱递减与归零结算同在 tick 边界；施法者失活或登记目标失效则作废、不重选目标。
  for (const x of b.casts) x.remain -= 1;
  const due = b.casts.filter((x) => x.remain <= 0);
  b.casts = b.casts.filter((x) => x.remain > 0);
  for (const x of due) {
    x.u.casting = -1;
    if (!x.u.alive || !x.t || !x.t.alive) { b.castVoid++; continue; }
    resolve(b, x.u, x.c, x.t);
    b.castDone++;
  }
  checkEnd(b);
}

function snapshot(b) {
  const alive = b.units.filter((u) => u.alive);
  const cells = new Set(alive.map((u) => cellKey(u.col, u.row)));
  let sum = 0, pairs = 0;
  for (let i = 0; i < alive.length; i++) {
    for (let j = i + 1; j < alive.length; j++) {
      if (alive[i].team !== alive[j].team) continue;
      sum += hexDist(alive[i], alive[j]);
      pairs++;
    }
  }
  return {
    distinctCells: cells.size,
    sameTeamAvgDist: pairs ? +(sum / pairs).toFixed(2) : 0,
    layout: alive.map((u) => `${u.id}@${u.col},${u.row}`).join('  '),
  };
}

function run(seed, picks, opts = {}) {
  const b = createBattle(seed, picks, opts);
  let snap = null;
  while (!b.ended && b.tick < MAX_TICKS) {
    step(b);
    if (b.tick === 20) snap = snapshot(b);
  }
  const dmg = [0, 0], casts = [0, 0];
  for (const l of b.log) { dmg[l.team] += l.damage; casts[l.team]++; }
  return {
    sig: b.log.map((l) => [l.tick, l.unitId, l.action, l.skill, l.damage, l.from.join(','), l.to.join(','), l.hits.map((h) => h.join('.')).join(';')].join('|')).join(';'),
    winner: b.ended ? b.ended.winner : 2, reason: b.ended ? b.ended.reason : 'none',
    tick: b.tick, dmg, casts, opps: b.opps, wasted: b.wasted, snap, pushes: b.pushes,
    switches: b.switches, firstHit: b.firstHit,
    fx: b.fxCount, slotCasts: b.slotCasts, zoneHits: b.zoneHits,
    sameTickReads: b.sameTickReads,
    statusTicks: b.statusTicks, statusReads: b.statusReads, statusWaste: b.statusWaste,
    probe: b.probe, overrideCount: b.overrideCount, overrideLog: b.overrideLog.length,
    castStarted: b.castStarted, castDone: b.castDone, castVoid: b.castVoid,
    ward: b.ward ? { active: b.ward.active, brokenTick: b.ward.brokenTick } : null,
    wardBlockedHits: b.wardBlockedHits, wardReads: b.wardReads,
  };
}

// ── 装置 ──
// 三套站位统一 P_MIX，只变 row：隔离策略变量，1a 量的是纯行效应。
const mk = (rows, cols, policies) => rows.map((row, i) => ({ row, col: cols[i], policy: policies[i] }));
const P_MIX = ['always', 'night_shadow', 'peril', 'always'];
const BUILDS = {
  '全前排 0000': mk([0, 0, 0, 0], [2, 3, 4, 5], P_MIX),
  '2前2后 0110': mk([0, 1, 1, 0], [2, 3, 4, 5], P_MIX),
  '全后排 1111': mk([1, 1, 1, 1], [2, 3, 4, 5], P_MIX),
};
const COLUMN_BUILDS = {
  '居中 2345': mk([0, 1, 1, 0], [2, 3, 4, 5], P_MIX),
  '左压 0123': mk([0, 1, 1, 0], [0, 1, 2, 3], P_MIX),
  '右压 5678': mk([0, 1, 1, 0], [5, 6, 7, 8], P_MIX),
  '分散 0246': mk([0, 1, 1, 0], [0, 2, 4, 6], P_MIX),
};
// 敌方类型：整备期公开的情报，只给 Setup 装配轴（行 / 局部列 / 天赋策略），不改 HeroDef 数值。
// 用于隔离「买技能 / 调站位是否有可 counter 的对象」；零抽样，可与 base 共用同一批种子。
const ENEMY_ARCHETYPES = {
  '密集前压': mk([0, 0, 0, 0], [3, 4, 5, 6], ['always', 'always', 'always', 'always']),
  '分散后排': mk([1, 1, 1, 1], [0, 2, 6, 8], ['peril', 'peril', 'peril', 'peril']),
  '反制蓄力': mk([0, 1, 1, 0], [2, 3, 4, 5], ['peril', 'peril', 'peril', 'peril']),
  '相位兑现': mk([0, 1, 1, 0], [2, 3, 4, 5], ['night_shadow', 'night_shadow', 'night_shadow', 'night_shadow']),
};
// 派系·壹三族签名探针：只用来量兑现率 / 命中率 / 覆盖链数 / 吟唱兑现。
// 数值是分布探针值 [待量]、不是标定值，不进 SkillDef 资产表、不写 rationale、不填 describe。
const SIGNATURE_PROBES = {
  '家族·壹 黄昏中转站': {
    id: 'sig_guard', dmg: 9, cd: 5, cost: 3, castTime: 0, defaultPolicy: 'peril', fx: 'guard',
    target: { side: 'ally', area: { center: 'self', n: 3 }, pick: 'lowest_hp_percent', limit: 1 },
    shape: 'ring', radius: 3,
    effects: [
      { type: 'damage', target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 }, shape: 'single' },
      { type: 'displace', n: 1 },
    ],
  },
  '家族·贰 死亡账房': {
    id: 'sig_ledger', dmg: 10, cd: 6, cost: 3, castTime: 0, defaultPolicy: 'on_kill', fx: 'spikes',
    target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'lowest_hp_percent', limit: 2 },
    shape: 'ring', radius: 1,
    effects: [{ type: 'damage' }, { type: 'mark', category: 'ledger', ticks: 8 }, { type: 'hex_zone', radius: 1, ticks: 10 }],
  },
  '家族·叁 长夜值守': {
    id: 'sig_vigil', dmg: 0, cd: 6, cost: 3, castTime: 2, defaultPolicy: 'night_shadow', fx: 'bolt',
    target: { side: 'ally', area: { center: 'self', n: 3 }, pick: 'lowest_hp_percent', limit: 1 },
    shape: 'ring', radius: 3,
    effects: [
      { type: 'mark', category: 'vigil', ticks: 8 },
      { type: 'gauge_shift', gauge: -6, target: { side: 'enemy', area: { center: 'target', n: 0 }, pick: 'stable', limit: 1 }, shape: 'single' },
    ],
  },
};
const SEEDS = Array.from({ length: 30 }, (_, i) => i * 7919 + 13);

function aggregate(picks, opts = {}) {
  const agg = {
    dmg: [0, 0], casts: [0, 0], opps: [0, 0], wasted: [0, 0],
    wins: [0, 0, 0], ticks: 0, spread: 0, distinct: 0, switches: 0,
    firstHit: [0, 0], timeouts: 0, snapCount: 0, pushes: 0,
    fx: Object.fromEntries(EFFECT_TYPES.map((t) => [t, 0])),
    slotCasts: [0, 0, 0, 0], zoneHits: 0, sameTickReads: 0,
    statusTicks: 0, statusReads: 0, statusWaste: 0,
    probeChecks: 0, probeHits: 0, probeCovers: 0, overrideCount: 0,
    castStarted: 0, castDone: 0, castVoid: 0,
  };
  for (const seed of SEEDS) {
    const r = run(seed, picks, opts);
    for (const k of ['dmg', 'casts', 'opps', 'wasted']) { agg[k][0] += r[k][0]; agg[k][1] += r[k][1]; }
    for (const p of PROBE_PREDS) { agg.probeChecks += r.probe.checks[p]; agg.probeHits += r.probe.hits[p]; }
    agg.probeCovers += r.probe.covers;
    agg.overrideCount += r.overrideCount;
    agg.castStarted += r.castStarted; agg.castDone += r.castDone; agg.castVoid += r.castVoid;
    agg.wins[r.winner]++; agg.ticks += r.tick; agg.pushes += r.pushes;
    for (const t of EFFECT_TYPES) agg.fx[t] += r.fx[t];
    for (let s = 0; s < 4; s++) agg.slotCasts[s] += r.slotCasts[s];
    agg.zoneHits += r.zoneHits;
    agg.sameTickReads += r.sameTickReads;
    agg.statusTicks += r.statusTicks; agg.statusReads += r.statusReads; agg.statusWaste += r.statusWaste;
    if (r.reason === 'timeout') agg.timeouts++;
    if (r.snap) { agg.spread += r.snap.sameTeamAvgDist; agg.distinct += r.snap.distinctCells; agg.snapCount++; }
    agg.switches += r.switches;
    for (const t of [0, 1]) if (r.firstHit[t] !== null) agg.firstHit[t] += r.firstHit[t];
  }
  const n = SEEDS.length;
  return {
    wins: agg.wins, tick: +(agg.ticks / n).toFixed(1), timeouts: agg.timeouts,
    dmgRatio: +(agg.dmg[1] / Math.max(1, agg.dmg[0])).toFixed(2),
    waste: [+(agg.wasted[0] / Math.max(1, agg.opps[0]) * 100).toFixed(0), +(agg.wasted[1] / Math.max(1, agg.opps[1]) * 100).toFixed(0)],
    casts: agg.casts, spread: +(agg.spread / Math.max(1, agg.snapCount)).toFixed(2),
    distinct: +(agg.distinct / Math.max(1, agg.snapCount)).toFixed(2),
    switches: agg.switches,
    firstHit: [Math.round(agg.firstHit[0] / n), Math.round(agg.firstHit[1] / n)],
    pushes: +(agg.pushes / n).toFixed(1),
    fx: Object.fromEntries(EFFECT_TYPES.map((t) => [t, +(agg.fx[t] / n).toFixed(1)])),
    slotCasts: agg.slotCasts.map((x) => +(x / n).toFixed(1)),
    zoneHits: +(agg.zoneHits / n).toFixed(1),
    sameTickReads: +(agg.sameTickReads / n).toFixed(1),
    statusTicks: +(agg.statusTicks / n).toFixed(1), statusReads: +(agg.statusReads / n).toFixed(1),
    statusWaste: +(agg.statusWaste / n).toFixed(1),
    probeChecks: +(agg.probeChecks / n).toFixed(1), probeHits: +(agg.probeHits / n).toFixed(1),
    hitRate: +(agg.probeHits / Math.max(1, agg.probeChecks) * 100).toFixed(1),
    probeCovers: +(agg.probeCovers / n).toFixed(1),
    overrideCount: +(agg.overrideCount / n).toFixed(1),
    castStarted: +(agg.castStarted / n).toFixed(1), castDone: +(agg.castDone / n).toFixed(1),
    castVoid: +(agg.castVoid / n).toFixed(1),
  };
}
function report(label, r) {
  console.log(`  ${label.padEnd(14)} 胜 ${r.wins.join(':')} | tick ${String(r.tick).padStart(5)} | 超时 ${r.timeouts}`
    + ` | 首击 ${r.firstHit.join(':')} | 浪费 ${r.waste.join('%:')}%`
    + ` | 总伤比 ${r.dmgRatio} | 出手 ${r.casts.join(':')}`
    + ` | 格距 ${r.spread} | 占用格 ${r.distinct}/8 | 换目标 ${r.switches} | 压线 ${r.pushes}`);
}

// 导出供战役层（run-probe.cjs）逐轮调用：require 时不跑装置段，只暴露纯函数。
// 装置段全部收进 mainOnly()；直接 node 执行照常跑，逐位输出不变。
function mainOnly() {
console.log('=== 格盘纸面原型 ===');
console.log(`配置 COLS=${COLS} ROWS=${ROWS} GAUGE=${GAUGE} MAX_TICKS=${MAX_TICKS} TICK_MS=${TICK_MS}`);
console.log(`     几何=${oddR ? 'odd-r' : 'axial'} 射程=${rangeTight ? 'tight' : 'normal'} 破平=${noSym ? '绝对坐标' : '局部镜像'}`
  + ` 轮换=${noRotate ? '关' : '开'} 击杀=${killImmediate ? '立即' : 'tick边界'} 阵线=${lineBound ? '开' : '关'}`
  + ` 槽位=${noSlots ? '仅天赋' : '4 槽'} 效果写入=${immediateEffects ? '同 tick' : 'tick边界'}`
  + ` 天赋CD重置=${cdReset ? '开' : '关'} 分级=${bandEqual ? '同档' : '五档'} 条件链=${noChain ? '放行' : '开'}`
  + ` 变体=${VARIANT || 'base'}`);
console.log('     基准对局 HP=300/184/168/340 | 目标局长 25-40 秒');
console.log(`     字段契约 结算批=${BATCH_FIELDS.length} 成员覆盖=${EFFECT_OVERRIDE_FIELDS.length}`
  + ` side=${TARGET_SIDES.length} pick=${TARGET_PICKS.length} shape=${SHAPES.length}`
  + ` SkillDef=${SKILL_DEF_FIELDS.length} StatusDef=${STATUS_DEF_FIELDS.length}`
  + ` trigger=${STATUS_TRIGGERS.join('/')}`);
console.log('     承接面 批级命中集 / 成员覆盖 / 事件谓词 / 吟唱；无新字段时走旧路径，base 逐位不变');

const s1 = run(20261208, BUILDS['2前2后 0110']).sig;
const s2 = run(20261208, BUILDS['2前2后 0110']).sig;
const det = s1 === s2;
console.log('DETERMINISTIC      ', det);
console.log('HEX_DIST_CHECK     ', 'adjacent=' + hexDist({ col: 2, row: 6 }, { col: 3, row: 6 }),
  '| 3 steps=' + hexDist({ col: 0, row: 0 }, { col: 3, row: 0 }));

console.log('\n[门槛 1] 三套站位（行，统一策略 P_MIX）');
const buildResults = {};
for (const [name, picks] of Object.entries(BUILDS)) {
  buildResults[name] = aggregate(picks);
  report(name, buildResults[name]);
}

console.log('\n[门槛 1b] 列变体（同一 0110 行配置，只换列）');
const colResults = {};
for (const [name, picks] of Object.entries(COLUMN_BUILDS)) {
  colResults[name] = aggregate(picks);
  report(name, colResults[name]);
}

console.log('\n[门槛 2] 对称 Setup 与执行序消融（敌方格位与策略镜像）');
const SYM = { symmetric: true };
const rMirror = aggregate(BUILDS['2前2后 0110'], SYM);
const rFlip = aggregate(BUILDS['2前2后 0110'], { ...SYM, flip: true });
const rImmediate = aggregate(BUILDS['2前2后 0110'], { ...SYM, immediate: true });
report('mirror', rMirror);
report('mirror+flip', rFlip);
report('mirror+立即击杀', rImmediate);

console.log('\n[门槛 3] 平均单局（基准对局：2前2后 0110 / 30 种子）');
report('base', buildResults['2前2后 0110']);

console.log('\n[闭集观测] 基准对局每局平均');
const base = buildResults['2前2后 0110'];
console.log(`  槽 0:1:2:3 出手   ${base.slotCasts.join(' : ')}`);
console.log(`  五类效果触发       ${EFFECT_TYPES.map((t) => `${t}=${base.fx[t]}`).join('  ')}`);
console.log(`  格域兑现次数       ${base.zoneHits}`);
console.log(`  同 tick 读到边界写入 ${base.sameTickReads}（默认应为 0；immediate_effects 消融下 > 0）`);

console.log('\n[敌方类型] 装配 vs 无装配（己方 2前2后 0110 / 30 种子 / 敌方情报给定）');
console.log('  类型             装 胜     无装 胜    胜差   装tick  无tick  装配出手  天赋减少  总伤比装/无  格域兑现');
for (const [name, ep] of Object.entries(ENEMY_ARCHETYPES)) {
  const on = aggregate(BUILDS['2前2后 0110'], { enemyPicks: ep });
  const off = aggregate(BUILDS['2前2后 0110'], { enemyPicks: ep, noSlots: true });
  const casts = +on.slotCasts.slice(1).reduce((s, x) => s + x, 0).toFixed(1);
  const replaced = +(off.slotCasts[0] - on.slotCasts[0]).toFixed(1);
  console.log(`  ${name.padEnd(16)} ${on.wins.join(':').padEnd(9)} ${off.wins.join(':').padEnd(10)}`
    + ` ${String(on.wins[0] - off.wins[0]).padStart(4)}   ${String(on.tick).padStart(5)}   ${String(off.tick).padStart(5)}`
    + `    ${String(casts).padStart(5)}    ${String(replaced).padStart(5)}`
    + `     ${on.dmgRatio}/${off.dmgRatio}       ${on.zoneHits}`);
}
if (process.env.COUNTER === '1') {
  console.log('\n[敌方情报 × 列阵型] 己方胜场（30 种子 / 4 列）');
  for (const [name, ep] of Object.entries(ENEMY_ARCHETYPES)) {
    const cells = Object.entries(COLUMN_BUILDS).map(([cn, picks]) =>
      `${cn.slice(0, 2)}=${aggregate(picks, { enemyPicks: ep }).wins[0]}`);
    console.log(`  ${name.padEnd(16)} ${cells.join('  ')}`);
  }
}
if (process.env.BAND === '1') {
  // 阈值档位取数（P1-b）：逐 tick 采样每个存活单位「粘滞目标」的 gauge 刻度与 hp 百分比，
  // 量出 meter_compare(gauge>=档) / hp_percent(hp%<档) 在各候选档的命中率梯度，供主人定档。
  // 只读采样、不改任何阈值常量、不改战斗逻辑，base 逐位不变。
  console.log('\n[阈值档位取数] 30 种子 / 基准对局 2前2后 / 逐 tick 采样粘滞目标（只读，探针值非标定值）');
  const METER_CANDS = [20, 30, 40, 50, 55, 60];   // gauge >= 档；GAUGE=75
  const HP_CANDS = [30, 35, 40, 50, 60, 65, 70];   // hp% < 档（含三档定值 35/50/65）
  const mHit = Object.fromEntries(METER_CANDS.map((x) => [x, 0]));
  const hHit = Object.fromEntries(HP_CANDS.map((x) => [x, 0]));
  let checks = 0;
  const hist = { meter: {}, hp: {} };              // 原始取值直方图，辅助看分布形态
  for (const seed of SEEDS) {
    const b = createBattle(seed, BUILDS['2前2后 0110']);
    while (!b.ended && b.tick < MAX_TICKS) {
      step(b);
      for (const u of b.units) {
        if (!u.alive || !u.targetId) continue;
        const t = u.targetId ? b.units.find((x) => x.id === u.targetId && x.alive) : null;
        if (!t) continue;
        checks++;
        const gb = Math.floor(t.gauge / 10) * 10;
        const hb = Math.floor(t.hpSnapshot * 100 / t.maxHp / 10) * 10;
        hist.meter[gb] = (hist.meter[gb] || 0) + 1;
        hist.hp[hb] = (hist.hp[hb] || 0) + 1;
        for (const m of METER_CANDS) if (t.gauge >= m) mHit[m]++;
        const hpPct = t.hpSnapshot * 100 / t.maxHp;
        for (const h of HP_CANDS) if (hpPct < h) hHit[h]++;
      }
    }
  }
  const pct = (n) => (checks ? (n / checks * 100).toFixed(2) : '0.00');
  console.log(`  采样目标读数 = ${checks} 次（30 种子 × 逐 tick × 存活单位粘滞目标）`);
  console.log('  meter_compare 命中率（目标 gauge >= 档；GAUGE=75 满档）');
  for (const m of METER_CANDS) {
    console.log(`    >= ${String(m).padStart(2)} (${String(Math.round(m / GAUGE * 100)).padStart(2)}% 满档)  命中 ${String(pct(mHit[m])).padStart(6)}%${m === METER_BAND ? '  ← 现值' : ''}`);
  }
  console.log('  hp_percent 命中率（目标可见集 hp% < 档）');
  for (const h of HP_CANDS) {
    console.log(`    < ${String(h).padStart(2)}%  命中 ${String(pct(hHit[h])).padStart(6)}%${h === HP_BAND ? '  ← 现值' : ''}`);
  }
  console.log('  gauge 取值直方图（每 10 刻度桶，占比%）');
  console.log('    ' + Object.keys(hist.meter).map(Number).sort((a, b) => a - b).map((k) => `${k}:${pct(hist.meter[k])}`).join('  '));
  console.log('  hp% 取值直方图（每 10% 桶，占比%）');
  console.log('    ' + Object.keys(hist.hp).map(Number).sort((a, b) => a - b).map((k) => `${k}:${pct(hist.hp[k])}`).join('  '));
  // 验收：三档定值命中率落在各自目标窗口（泛用 55–65% / 标准 40–50% / 稀有 25–32%）
  const mVal = (v) => +(pct(mHit[v]));
  const hVal = (v) => +(pct(hHit[v]));
  const inWindow = (v, lo, hi) => v >= lo && v <= hi;
  const checksBand = [
    ['meter 泛用档 30 命中率 55–65%（实测 ' + mVal(30) + '%）', inWindow(mVal(30), 55, 65)],
    ['meter 标准档 40 命中率 40–50%（实测 ' + mVal(40) + '%）', inWindow(mVal(40), 40, 50)],
    ['meter 稀有档 55 命中率 25–32%（实测 ' + mVal(55) + '%）', inWindow(mVal(55), 25, 32)],
    ['hp 泛用档 65 命中率 55–65%（实测 ' + hVal(65) + '%）', inWindow(hVal(65), 55, 65)],
    ['hp 标准档 50 命中率 40–50%（实测 ' + hVal(50) + '%）', inWindow(hVal(50), 40, 50)],
    ['hp 稀有档 35 命中率 25–32%（实测 ' + hVal(35) + '%）', inWindow(hVal(35), 25, 32)],
    ['谓词默认读标准档、基线常量未变（meter=40/hp=50）', METER_BAND === 40 && HP_BAND === 50],
    ['命中率随档位单调（meter 递减 / hp 递增）',
      mVal(30) > mVal(40) && mVal(40) > mVal(55) && hVal(35) < hVal(50) && hVal(50) < hVal(65)],
  ];
  console.log('\n验收:');
  for (const [name, ok] of checksBand) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (checksBand.some(([, ok]) => !ok)) process.exitCode = 1;
  if (process.env.SCORE === '1') {
    console.log(`BAND|checks=${checks}|meter_cands=${METER_CANDS.join(',')}|meter_hits=${METER_CANDS.map((m) => pct(mHit[m])).join(',')}`
      + `|meter_tiers=30/40/55|meter_now=${METER_BAND}|hp_cands=${HP_CANDS.join(',')}|hp_hits=${HP_CANDS.map((h) => pct(hHit[h])).join(',')}`
      + `|hp_tiers=65/50/35|hp_now=${HP_BAND}|pass=${checksBand.every(([, ok]) => ok)}`);
  }
}

if (process.env.SIGNATURE === '1') {
  console.log('\n[派系·壹签名探针] 30 种子 / 单槽装配 / 探针值 [待量]（不是标定值）');
  console.log('  签名                    胜        tick  签名出手  谓词检查/命中  命中率%  覆盖链  吟唱起/成/废  镜像');
  for (const [name, sk] of Object.entries(SIGNATURE_PROBES)) {
    const r = aggregate(BUILDS['2前2后 0110'], { loadout: [sk] });
    const sym = aggregate(BUILDS['2前2后 0110'], { loadout: [sk], symmetric: true });
    console.log(`  ${name.padEnd(22)} ${r.wins.join(':').padEnd(9)} ${String(r.tick).padStart(5)}`
      + `   ${String(r.slotCasts[1]).padStart(6)}    ${String(r.probeChecks).padStart(5)}/${String(r.probeHits).padEnd(5)}`
      + `   ${String(r.hitRate).padStart(5)}   ${String(r.probeCovers).padStart(5)}`
      + `    ${r.castStarted}/${r.castDone}/${r.castVoid}`
      + `      ${sym.wins.join(':')}`);
  }
}

if (process.env.SCORE === '1') {
  // 机器可读实测行：skill-score.cjs 只吃 ^SCORE| 行，其余输出不影响评分。
  // 方法学（09 §二·2026-12-16 改）：L1 基础卡 prerequisite=null → 单槽装配；
  // L2/L3/L4 后继 → 整链装配（天赋根占槽0 + L2/L3/L4 占槽1..3，双方同链）。
  // 理由：后继契约是「读前置 effects 写出的信号」，单槽装配使谓词恒假、casts=0，
  // 那是装配口径错误而非数值问题；整链才与 07 §三「4 槽恒定、链深靠同槽覆盖」一致。
  console.log('\n[技能资产实测] 30 种子 / L1 单槽 · L2+ 整链装配 / 供评分器消费');
  const assetById = new Map(SKILL_ASSETS.map((s) => [s.id, s]));
  // 向上定位天赋根，再向下枚举同根分叉，取包含本卡的完整 L2→L3→L4 链还原满 4 槽。
  // 只向上回溯不够：L2/L3 的上游不足 3 槽，必须补齐下游才叫整链装配。
  const children = new Map();
  for (const s of SKILL_ASSETS) if (s.prerequisite) {
    if (!children.has(s.prerequisite)) children.set(s.prerequisite, []);
    children.get(s.prerequisite).push(s);
  }
  const kids = (id) => children.get(id) || [];
  function chainRig(def) {
    if (!def.prerequisite) return null;
    const seen = new Set();
    let cur = def, rootId = null;
    while (cur && cur.prerequisite && !seen.has(cur.id)) {
      seen.add(cur.id);
      if (runtimeTalent(cur.prerequisite)) { rootId = cur.prerequisite; break; }
      cur = assetById.get(cur.prerequisite);
    }
    if (!rootId) return null;
    for (const l2 of kids(rootId)) for (const l3 of kids(l2.id)) for (const l4 of kids(l3.id)) {
      const chain = [l2, l3, l4];
      const slot = chain.findIndex((s) => s.id === def.id) + 1;
      if (!slot) continue;
      return { loadout: chain.map(runtimeSkill), talents: [runtimeTalent(rootId), null, null, null], slot };
    }
    return null;
  }
  const picks = BUILDS['2前2后 0110'];
  for (const def of SKILL_ASSETS) {
    const sk = runtimeSkill(def);
    const rig = chainRig(def);
    const shared = rig
      ? { loadout: rig.loadout, playerTalents: rig.talents, enemyTalents: rig.talents }
      : { loadout: [sk] };
    const r = aggregate(picks, shared);
    const sym = aggregate(picks, { ...shared, symmetric: true });
    const perType = Object.entries(ENEMY_ARCHETYPES)
      .map(([, ep]) => aggregate(picks, { ...shared, enemyPicks: ep }).wins[0]);
    // noSlots 基线也保留同一天赋根：对照的是「关掉 3 个装配槽」，不是「换英雄」。
    const baseline = rig ? { playerTalents: rig.talents, enemyTalents: rig.talents, noSlots: true } : { noSlots: true };
    const typeDelta = Object.entries(ENEMY_ARCHETYPES)
      .map(([, ep]) => aggregate(picks, { ...shared, enemyPicks: ep }).wins[0]
        - aggregate(picks, { ...baseline, enemyPicks: ep }).wins[0]);
    const intel = Math.max(...perType) - Math.min(...perType);
    console.log(`SCORE|${def.id}|rig=${rig ? 'chain' : 'single'}|wins=${r.wins.join(':')}|tick=${r.tick}`
      + `|casts=${r.slotCasts[rig ? rig.slot : 1]}`
      + `|hitRate=${r.hitRate}|covers=${r.overrideCount}|checks=${r.probeChecks}|hits=${r.probeHits}`
      + `|castStart=${r.castStarted}|castDone=${r.castDone}|castVoid=${r.castVoid}`
      + `|zoneHits=${r.zoneHits}|mirror=${sym.wins.join(':')}|intel=${intel}|typeWins=${perType.join(',')}`
      + `|typeDelta=${typeDelta.join(',')}`
      + `|statusTicks=${r.statusTicks}|statusReads=${r.statusReads}|statusWaste=${r.statusWaste}`);
  }
}

console.log('\n[验收汇总]');
const winRates = Object.values(buildResults).map((r) => r.wins[0]);
const colWins = Object.values(colResults).map((r) => r.wins[0]);
const spreadWins = Math.max(...winRates) - Math.min(...winRates);
const spreadCol = Math.max(...colWins) - Math.min(...colWins);
const mirrorGap = Math.abs(rMirror.wins[0] - rMirror.wins[1]);
const flipGap = Math.abs(rMirror.wins[0] - rFlip.wins[0]);
const baseTick = base.tick;
const baseSecs = +(baseTick * TICK_MS / 1000).toFixed(1);
const baseTimeouts = base.timeouts;
const baseDistinct = base.distinct;
const baseSwitches = base.switches;
console.log(`  1a 行站位差异     跨度 ${spreadWins} 胜  -> ${spreadWins >= 5 ? 'PASS' : 'FAIL'}`);
console.log(`  1b 列站位差异     跨度 ${spreadCol} 胜  -> ${spreadCol >= 5 ? 'PASS' : 'FAIL'}`);
console.log(`  2 对称 Setup       胜 ${rMirror.wins.join(':')} 差 ${mirrorGap} / 翻转先手差 ${flipGap}  -> ${mirrorGap <= 3 && flipGap <= 3 ? 'PASS' : 'FAIL'}`);
console.log(`  3 单局时长        ${baseTick} tick = ${baseSecs} 秒`
  + ` 超时 ${baseTimeouts}/30  -> ${baseSecs >= 25 && baseSecs <= 40 && baseTimeouts <= 3 ? 'PASS' : 'FAIL'}`);
console.log(`  4 内核            DETERMINISTIC ${det} / 占用格 ${baseDistinct}/8`
  + ` / 换目标 ${baseSwitches}  -> ${det && baseDistinct >= 6 && baseSwitches === 0 ? 'PASS' : 'FAIL'}`);

if (process.env.GEOMETRY === '1') {
  console.log('\n[六邻域结构 · col=3]');
  for (const row of [1, 3, 5, 6, 8, 10]) {
    console.log('  row', row, neighbors(3, row).map((c) => `${c.col - 3 >= 0 ? '+' : ''}${c.col - 3},${c.row - row >= 0 ? '+' : ''}${c.row - row}`).join('  '));
  }
  console.log('  中线两侧前排格距 row5@col3 ↔ row6@col3 =', hexDist({ col: 3, row: 5 }, { col: 3, row: 6 }));
}
}

// ── 战役层接口（07）：run-probe 逐轮调用，不触发装置段 ──
module.exports = {
  run, createBattle, aggregate,
  BUILDS, COLUMN_BUILDS, ENEMY_ARCHETYPES, SEEDS, HEROES, TALENTS, SHOP_SKILLS, LOADOUT,
  P_MIX, mk,
  hexDist, resolvePolicy,
  COLS, ROWS, GAUGE, MAX_TICKS, TICK_MS,
};
if (require.main === module) mainOnly();
