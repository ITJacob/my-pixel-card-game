'use strict';
// 六边形格盘纸面原型：验证空间规则与数值分布。
// 运行：node play/proto/battle-probe.cjs
// 消融：VARIANT=order_flip|mirror|no_rotate|no_sym|odd_r|range_tight|kill_immediate|fixed_enemy_col|no_bound
// 纪律：事件流只记格坐标；本文件是独立脚本，不 import 任何产品代码。

const COLS = 9;
const ROWS = 12;                  // 每方 6 行 × 9 列 = 54 格
const GAUGE = 75;
const MAX_TICKS = 300;
const TICK_MS = 200;              // 基准局长 139 tick × 200ms ≈ 27.8 秒
const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
const CUBE_DIRS = [[1, -1, 0], [1, 0, -1], [0, 1, -1], [-1, 1, 0], [-1, 0, 1], [0, -1, 1]];
const BASE_PATTERN = [0, 1, 1, 0, 0, 1, 1, 0];
const POLICY_POOL = ['always', 'night_shadow', 'peril'];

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

// 基准数值：HP 按目标局长反推，先量分布后定值（见 docs/ddd/00 §五 rationale）。
const HEROES = [
  { id: 'h1', hp: 300, atk: 13, range: { normal: 1, tight: 1 }, dmg: 22, cd: 5, cost: 3, rate: 16, fx: 'slash' },
  { id: 'h2', hp: 184, atk: 11, range: { normal: 4, tight: 3 }, dmg: 19, cd: 4, cost: 3, rate: 18, fx: 'bolt' },
  { id: 'h3', hp: 168, atk: 8, range: { normal: 3, tight: 2 }, dmg: 30, cd: 7, cost: 4, rate: 14, fx: 'lightning' },
  { id: 'h4', hp: 340, atk: 9, range: { normal: 1, tight: 1 }, dmg: 18, cd: 6, cost: 3, rate: 13, fx: 'spikes' },
].map((h) => ({ ...h, range: h.range[rangeTight ? 'tight' : 'normal'] }));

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
// opts: { symmetric, flip, immediate } —— 可在同一次运行里做对称 / 先手 / 击杀消融。
function createBattle(seed, picks, opts = {}) {
  const symmetric = opts.symmetric ?? mirrorSetup;
  const flip = opts.flip ?? orderFlip;
  const killMode = (opts.immediate ?? killImmediate) ? 'immediate' : 'deferred';
  const rand = lcg(seed);
  const jitter = Math.floor(rand() * 7) - 3;
  let enemyPicks;
  if (symmetric) {
    enemyPicks = picks.map((p) => ({ row: p.row, col: p.col, policy: p.policy }));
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
    for (let i = 0; i < HEROES.length; i++) {
      const def = HEROES[i];
      const pick = team === 0 ? picks[i] : enemyPicks[i];
      units.push({
        id: `${team}-${def.id}`, team, idx: i, def,
        col: colFor(team, pick.col), row: rowFor(team, pick.row), dest: null,
        line: pick.row,                    // Setup 冻结的阵线角色：0 前排 / 1 后排
        hp: def.hp, maxHp: def.hp,
        gauge: 0, energy: 5, cooldown: 0,
        targetId: null, policy: pick.policy, alive: true, lastKillTick: 0,
      });
    }
  }
  return {
    seed, tick: 0, phase: 'day', shadow: [0, 0], units, log: [], ended: null,
    jitter, flip, killMode, pendingDeaths: [],
    occ: new Set(units.map((u) => cellKey(u.col, u.row))),
    switches: 0, firstHit: [null, null], opps: [0, 0], wasted: [0, 0], pushes: 0,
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

function enemyCharging(b, u) {
  return b.units.some((o) => o.alive && o.team !== u.team && o.policy === 'peril'
    && o.cooldown === 0 && o.energy >= o.def.cost);
}
function whenOk(b, u, id) {
  if (id === 'always') return true;
  if (id === 'night_shadow') return b.phase === 'night' && b.shadow[u.team] >= 3;
  if (id === 'peril') return u.hp * 100 < 50 * u.maxHp || enemyCharging(b, u);
  return false;
}
function choose(b, u) {
  const t = byId(b, u.targetId);
  if (!t || !t.alive || hexDist(u, t) > u.def.range) return null;
  const out = [{ band: 3, dmg: u.def.atk, fx: 'basic', cd: 0, cost: 0, label: '普攻' }];
  if (u.cooldown === 0 && u.energy >= u.def.cost && whenOk(b, u, u.policy)) {
    out.push({
      band: u.policy === 'peril' ? 0 : u.policy === 'always' ? 1 : 2,
      dmg: u.def.dmg, fx: u.def.fx, cd: u.def.cd, cost: u.def.cost, label: '技能',
    });
  }
  out.sort((a, c) => a.band - c.band);
  return out[0];
}

function resolve(b, u, c) {
  // 有机会未必出手：choose 返回 null = 尚未走到射程内，机会照样扣掉。
  if (!c) { b.wasted[u.team]++; return; }
  const t = byId(b, u.targetId);
  if (!t || !t.alive) return;
  u.energy -= c.cost;
  u.cooldown = c.cd;
  const aoe = c.fx === 'spikes';
  const victims = aoe
    ? b.units.filter((o) => o.alive && o.team !== u.team && hexDist(o, t) <= 1).slice(0, 3)
    : [t];
  const per = aoe ? Math.max(1, Math.round(c.dmg / 3)) : c.dmg;
  let total = 0;
  for (const v of victims) {
    v.hp -= per;
    total += per;
    if (v.hp <= 0) {
      if (b.killMode === 'immediate') { v.hp = 0; v.alive = false; }
      else b.pendingDeaths.push(v);
      u.lastKillTick = b.tick;
    }
  }
  b.log.push({
    tick: b.tick, unitId: u.id, team: u.team, action: c.label, damage: total,
    from: [u.col, u.row], to: [t.col, t.row],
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
  for (const u of b.units) {
    if (!u.alive) continue;
    u.gauge += u.def.rate;
    u.energy = Math.min(10, u.energy + 1);
    if (u.cooldown > 0) u.cooldown -= 1;
  }
  moveAll(b, first);                       // 推进世界严格先于授予机会（INV-04）
  for (const u of ordered(b, first)) {
    if (!u.alive) continue;
    const c = choose(b, u);
    if (u.gauge >= GAUGE) {
      u.gauge -= GAUGE;
      b.opps[u.team]++;
      resolve(b, u, c);
    }
  }
  if (b.killMode === 'deferred') {         // 击杀只在 tick 边界失活
    for (const v of b.pendingDeaths) {
      if (v.hp <= 0) { v.hp = 0; v.alive = false; }
    }
    b.pendingDeaths.length = 0;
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
    sig: b.log.map((l) => [l.tick, l.unitId, l.action, l.damage, l.from.join(','), l.to.join(','), l.hits.map((h) => h.join('.')).join(';')].join('|')).join(';'),
    winner: b.ended ? b.ended.winner : 2, reason: b.ended ? b.ended.reason : 'none',
    tick: b.tick, dmg, casts, opps: b.opps, wasted: b.wasted, snap, pushes: b.pushes,
    switches: b.switches, firstHit: b.firstHit,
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
const SEEDS = Array.from({ length: 30 }, (_, i) => i * 7919 + 13);

function aggregate(picks, opts = {}) {
  const agg = {
    dmg: [0, 0], casts: [0, 0], opps: [0, 0], wasted: [0, 0],
    wins: [0, 0, 0], ticks: 0, spread: 0, distinct: 0, switches: 0,
    firstHit: [0, 0], timeouts: 0, snapCount: 0, pushes: 0,
  };
  for (const seed of SEEDS) {
    const r = run(seed, picks, opts);
    for (const k of ['dmg', 'casts', 'opps', 'wasted']) { agg[k][0] += r[k][0]; agg[k][1] += r[k][1]; }
    agg.wins[r.winner]++; agg.ticks += r.tick; agg.pushes += r.pushes;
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
  };
}
function report(label, r) {
  console.log(`  ${label.padEnd(14)} 胜 ${r.wins.join(':')} | tick ${String(r.tick).padStart(5)} | 超时 ${r.timeouts}`
    + ` | 首击 ${r.firstHit.join(':')} | 浪费 ${r.waste.join('%:')}%`
    + ` | 总伤比 ${r.dmgRatio} | 出手 ${r.casts.join(':')}`
    + ` | 格距 ${r.spread} | 占用格 ${r.distinct}/8 | 换目标 ${r.switches} | 压线 ${r.pushes}`);
}

console.log('=== 格盘纸面原型 ===');
console.log(`配置 COLS=${COLS} ROWS=${ROWS} GAUGE=${GAUGE} MAX_TICKS=${MAX_TICKS} TICK_MS=${TICK_MS}`);
console.log(`     几何=${oddR ? 'odd-r' : 'axial'} 射程=${rangeTight ? 'tight' : 'normal'} 破平=${noSym ? '绝对坐标' : '局部镜像'}`
  + ` 轮换=${noRotate ? '关' : '开'} 击杀=${killImmediate ? '立即' : 'tick边界'} 阵线=${lineBound ? '开' : '关'}`
  + ` 变体=${VARIANT || 'base'}`);
console.log('     基准对局 HP=300/184/168/340 | 目标局长 25-40 秒');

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

console.log('\n[验收汇总]');
const winRates = Object.values(buildResults).map((r) => r.wins[0]);
const colWins = Object.values(colResults).map((r) => r.wins[0]);
const spreadWins = Math.max(...winRates) - Math.min(...winRates);
const spreadCol = Math.max(...colWins) - Math.min(...colWins);
const mirrorGap = Math.abs(rMirror.wins[0] - rMirror.wins[1]);
const flipGap = Math.abs(rMirror.wins[0] - rFlip.wins[0]);
const baseTick = buildResults['2前2后 0110'].tick;
const baseSecs = +(baseTick * TICK_MS / 1000).toFixed(1);
const baseTimeouts = buildResults['2前2后 0110'].timeouts;
const baseDistinct = buildResults['2前2后 0110'].distinct;
const baseSwitches = buildResults['2前2后 0110'].switches;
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
