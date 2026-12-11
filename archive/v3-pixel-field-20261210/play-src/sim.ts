// 确定性战斗模拟：整数定点坐标 + 固定 tick。
// 推进（时钟/量表/冷却/移动）与授予（行动机会）严格分离；终局只在 tick 边界单点判定。

import {
  BAND_LABEL, DIRS, ENEMY_DAMAGE_BPS, ENEMY_POLICY_POOL, GAUGE_THRESHOLD, HEROES, MAX_TICKS,
  SLOT_TEAM0, SLOT_TEAM1, WORLD_H, WORLD_W, branchAction, resolvePolicy,
  type Band, type Cond, type FxKind, type HeroDef, type Pick, type Policy, type Predicate,
  type PredicateId, type Team,
} from './data';

export interface Unit {
  id: string;
  team: Team;
  idx: number;
  def: HeroDef;
  name: string;
  x: number; y: number;
  px: number; py: number;
  hp: number; maxHp: number;
  gauge: number; energy: number; cooldown: number;
  targetId: string | null;
  slotDir: readonly [number, number];
  radius: number;
  policy: Policy;
  skillFx: FxKind;
  skillName: string;
  alive: boolean;
  facing: 1 | -1;
  intent: string;
  intentReason: string;
  lastKillTick: number;
  kills: number;
}

export interface FxEvent {
  id: number;
  tick: number;
  kind: FxKind;
  team: Team;
  fromId: string;
  x: number; y: number;
  tx: number; ty: number;
  amount: number;
}

export interface LogEntry {
  tick: number;
  unitId: string;
  unitName: string;
  team: Team;
  action: string;
  reason: string;
  damage: number;
  target: string;
}

export interface BattleEnd {
  winner: 0 | 1 | 2;
  reason: string;
}

export interface Battle {
  seed: number;
  tick: number;
  phase: 'day' | 'night';
  shadow: [number, number];
  units: Unit[];
  fx: FxEvent[];
  log: LogEntry[];
  ended: BattleEnd | null;
  nextFxId: number;
  setupJitter: number;
  enemyPicks: Pick[];
}

function lcg(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const dist2 = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y);

export function createBattle(seed: number, picks: Pick[]): Battle {
  const rand = lcg(seed);
  // Setup 期一次性抽样并登记：起始相位抖动、敌方站位、敌方策略。战斗内不再抽样。
  const setupJitter = Math.floor(rand() * 7) - 3;
  const enemyPicks: Pick[] = HEROES.map(() => ({
    row: Math.floor(rand() * 2) as 0 | 1,
    policy: ENEMY_POLICY_POOL[Math.floor(rand() * ENEMY_POLICY_POOL.length)],
  }));

  const units: Unit[] = [];
  for (const team of [0, 1] as Team[]) {
    for (let i = 0; i < HEROES.length; i++) {
      const def = HEROES[i];
      const pick = team === 0 ? picks[i] : enemyPicks[i];
      const policy = resolvePolicy(def, pick);
      const slot = (team === 0 ? SLOT_TEAM0 : SLOT_TEAM1)[i];
      const baseX = pick.row === 0 ? 300 : 168;
      const x = team === 0 ? baseX : WORLD_W - baseX;
      const y = 132 + i * 118 + (team === 1 ? 18 : 0);
      const radius = Math.round(def.range * (def.range > 200 ? 0.7 : 0.55));
      const fireWall = team === 1 && def.id === 'h3';
      units.push({
        id: `${team}-${def.id}`,
        team, idx: i, def,
        name: def.name,
        x, y, px: x, py: y,
        hp: def.hp, maxHp: def.hp,
        gauge: 0, energy: 5, cooldown: 0,
        targetId: null,
        slotDir: DIRS[slot],
        radius,
        policy,
        skillFx: fireWall ? 'fire_wall' : def.fx,
        skillName: fireWall ? '火墙' : def.skillName,
        alive: true,
        facing: team === 0 ? 1 : -1,
        intent: '待机',
        intentReason: '',
        lastKillTick: 0,
        kills: 0,
      });
    }
  }

  return {
    seed, tick: 0, phase: 'day', shadow: [0, 0],
    units, fx: [], log: [], ended: null,
    nextFxId: 1, setupJitter, enemyPicks,
  };
}

function byId(b: Battle, id: string | null): Unit | null {
  if (!id) return null;
  return b.units.find((u) => u.id === id) ?? null;
}

function nearestEnemy(b: Battle, u: Unit): Unit | null {
  let best: Unit | null = null;
  let bd = Number.MAX_SAFE_INTEGER;
  for (const o of b.units) {
    if (!o.alive || o.team === u.team) continue;
    const d = dist2(u, o);
    if (d < bd || (d === bd && best !== null && o.id < best.id)) {
      bd = d;
      best = o;
    }
  }
  return best;
}

// 目标失效判据：只有「目标不再是合法对象」才重选；射程失效由 inRange 过滤，不在此列。
// 不可选取 / 被击飞当前无状态载荷，接入时只需在此补一条判据，不必改寻敌流程。
function targetLost(_b: Battle, _u: Unit, t: Unit | null): boolean {
  return !t || !t.alive;
}

// 粘滞锁定：只在目标失效时重选，避免贪心最近邻造成原地抖动。
function moveAll(b: Battle): void {
  for (const u of b.units) {
    if (!u.alive) continue;
    let t = byId(b, u.targetId);
    if (targetLost(b, u, t)) {
      t = nearestEnemy(b, u);
      u.targetId = t ? t.id : null;
    }
    if (!t) continue;

    u.facing = t.x >= u.x ? 1 : -1;
    const dx = Math.trunc((u.slotDir[0] * u.radius) / 64);
    const dy = Math.trunc((u.slotDir[1] * u.radius * 0.6) / 64);
    const gx = clamp(t.x + dx, 36, WORLD_W - 36);
    const gy = clamp(t.y + dy, 76, WORLD_H - 52);
    const vx = gx - u.x;
    const vy = gy - u.y;
    if (vx * vx + vy * vy <= 100) continue;

    // 曼哈顿归一化，全程整数，零浮点。
    const m = Math.max(1, Math.abs(vx) + Math.abs(vy));
    let sx = Math.trunc((vx * u.def.speed) / m);
    let sy = Math.trunc((vy * u.def.speed) / m);
    if (Math.abs(vx) <= u.def.speed) sx = vx;
    if (Math.abs(vy) <= u.def.speed) sy = vy;
    if (sx === 0 && sy === 0) sx = vx > 0 ? 1 : -1;
    u.x = clamp(u.x + sx, 20, WORLD_W - 20);
    u.y = clamp(u.y + sy, 60, WORLD_H - 40);
  }
}

// ── 封闭谓词域的求值注册表 ──
// 定义态在 data.ts；新增谓词 = 加判别成员 + 在这里注册，不改 evalCond。
type PredOf<K extends PredicateId> = Extract<Predicate, { id: K }>;
type PredResult = { ok: boolean; label: string };
type PredTable = { [K in PredicateId]: (b: Battle, u: Unit, p: PredOf<K>) => PredResult };

function enemyCharging(b: Battle, u: Unit): boolean {
  return b.units.some((o) => o.alive && o.team !== u.team
    && o.policy.branches.some((br) => br.band === 0)
    && o.cooldown === 0 && o.energy >= o.def.energyCost);
}

const PREDICATES: PredTable = {
  always: () => ({ ok: true, label: '恒真条件' }),
  phase_is: (b, _u, p) => ({ ok: b.phase === p.phase, label: p.phase === 'night' ? '夜相位' : '昼相位' }),
  meter_compare: (b, u, p) => {
    const n = b.shadow[u.team];
    const ok = p.cmp === '>=' ? n >= p.value : p.cmp === '<' ? n < p.value : p.cmp === '>' ? n > p.value : n <= p.value;
    const symbol = p.cmp === '>=' ? '≥' : p.cmp === '<=' ? '≤' : p.cmp;
    return { ok, label: `影辉 ${n}${symbol}${p.value}` };
  },
  hp_percent: (_b, u, p) => {
    const ok = p.cmp === '<' ? u.hp * 100 < p.value * u.maxHp : u.hp * 100 >= p.value * u.maxHp;
    return { ok, label: `自身 HP ${Math.trunc((u.hp * 100) / u.maxHp)}%` };
  },
  enemy_charging: (b, u) => ({ ok: enemyCharging(b, u), label: '敌方蓄力' }),
  in_range: (b, u) => ({ ok: inRange(b, u), label: '射程内有目标' }),
  target_alive: (b, u) => {
    const t = byId(b, u.targetId);
    return { ok: !!t && t.alive, label: '目标存活' };
  },
  target_locked: (_b, u) => ({ ok: u.targetId !== null, label: '目标已锁定' }),
  // 与寻敌重选共用同一失效判据：将来接入不可选取 / 击飞载荷时只改 targetLost 一处。
  target_selectable: (b, u) => {
    const t = byId(b, u.targetId);
    return { ok: !targetLost(b, u, t), label: '目标可选取' };
  },
  distance_band: (b, u, p) => {
    const t = byId(b, u.targetId);
    if (!t) return { ok: false, label: '' };
    const d = dist2(u, t);
    const r = u.def.range;
    const half = Math.trunc(r / 2);
    const band = d <= half * half ? 'near' : d <= r * r ? 'mid' : 'far';
    return { ok: band === p.band, label: `距离档 ${band}` };
  },
  surrounded: (b, u, p) => {
    const n = b.units.filter((o) => o.alive && o.team !== u.team && dist2(o, u) <= 120 * 120).length;
    return { ok: n >= p.count, label: `被围 ${n}≥${p.count}` };
  },
  facing_is: (_b, u, p) => ({ ok: u.facing === p.dir, label: `朝向${p.dir === 1 ? '右' : '左'}` }),
  has_status: () => ({ ok: false, label: '无状态载荷' }),
  has_category: () => ({ ok: false, label: '无类别载荷' }),
  on_kill: (b, u, p) => ({
    ok: u.lastKillTick > 0 && b.tick - u.lastKillTick <= p.within,
    label: `近期击杀(≤${p.within}tick)`,
  }),
  dead_count: (b, u, p) => {
    const n = b.units.filter((o) => !o.alive && (p.side === 'ally' ? o.team === u.team : o.team !== u.team)).length;
    const ok = p.cmp === '>=' ? n >= p.value : n < p.value;
    return { ok, label: `阵亡 ${n}${p.cmp}${p.value}` };
  },
  // R4：chance 禁用。注册成恒假而不是留空，让「禁用」可被机器查到。
  chance: () => ({ ok: false, label: 'chance 禁用（R4）' }),
};

function evalPred(b: Battle, u: Unit, p: Predicate): PredResult {
  const fn = PREDICATES[p.id] as (b: Battle, u: Unit, p: Predicate) => PredResult;
  return fn(b, u, p);
}

// 条件树求值：只读可见集、零写回、零抽样。命中的谓词拼出可读理由供预告与归因。
function evalCond(b: Battle, u: Unit, c: Cond): { ok: boolean; reason: string } {
  if (c.kind === 'true') return { ok: true, reason: '恒真条件' };
  if (c.kind === 'pred') {
    const r = evalPred(b, u, c.pred);
    return { ok: r.ok, reason: r.ok ? r.label : '' };
  }
  if (c.kind === 'not') {
    const r = evalCond(b, u, c.item);
    return { ok: !r.ok, reason: r.ok ? '' : '条件未成立' };
  }
  const rs = c.items.map((i) => evalCond(b, u, i));
  const ok = c.kind === 'all_of' ? rs.every((r) => r.ok) : rs.some((r) => r.ok);
  const labels = rs.filter((r) => r.ok && r.reason).map((r) => r.reason);
  return { ok, reason: labels.join(c.kind === 'all_of' ? ' ∧ ' : ' ∨ ') };
}

function inRange(b: Battle, u: Unit): boolean {
  const t = byId(b, u.targetId);
  return !!t && t.alive && dist2(u, t) <= u.def.range * u.def.range;
}

interface Choice {
  band: Band;
  action: string;
  reason: string;
  dmg: number;
  fx: FxKind;
  cd: number;
  cost: number;
  branchId: string;
  sink: string | null;
  sinkScope: 'unit' | 'battle';
  slotOrder: number;
  defOrder: number;
}

// 出手裁决：候选收集 → 唯一稳定序 → 同 sink 互斥仲裁 → 恰好一个行为。
// consumed 是本 tick 已被先手单位占用的 battle 级 sink，由授予阶段维护。
function choose(b: Battle, u: Unit, consumed: ReadonlySet<string>): Choice | null {
  const out: Choice[] = [];
  if (inRange(b, u)) {
    out.push({
      band: 3, action: '普攻', reason: '射程内有目标', dmg: u.def.atk,
      fx: u.def.range > 200 ? 'bolt' : 'slash', cd: 0, cost: 0,
      branchId: 'basic', sink: null, sinkScope: 'unit', slotOrder: u.idx, defOrder: 999,
    });
  }
  const ready = u.cooldown === 0 && u.energy >= u.def.energyCost && inRange(b, u);
  u.policy.branches.forEach((br, i) => {
    if (!ready || (br.sinkScope === 'battle' && consumed.has(br.sink))) return;
    const w = evalCond(b, u, br.when);
    if (!w.ok) return;
    out.push({
      band: br.band, action: branchAction(br, u.def),
      reason: `${w.reason}｜${BAND_LABEL[br.band]}｜${u.policy.name}`,
      dmg: u.def.skillDmg, fx: u.skillFx, cd: u.def.cooldown, cost: u.def.energyCost,
      branchId: br.id, sink: br.sink, sinkScope: br.sinkScope, slotOrder: u.idx, defOrder: i,
    });
  });
  if (out.length === 0) return null;

  // 唯一稳定序：band → slotOrder（装配 idx）→ 分支定义序。不引入第三套排序口径。
  out.sort((a, c) => a.band - c.band || a.slotOrder - c.slotOrder || a.defOrder - c.defOrder);
  // 互斥仲裁：同 sink 只保留排序最前的一条；基础档 sink=null 不参与竞争。
  const kept: Choice[] = [];
  const usedSinks = new Set<string>();
  for (const c of out) {
    if (c.sink && usedSinks.has(c.sink)) continue;
    if (c.sink) usedSinks.add(c.sink);
    kept.push(c);
  }
  return kept[0];
}

function kill(b: Battle, v: Unit, attacker: Unit): void {
  if (v.hp > 0) return;
  v.hp = 0;
  v.alive = false;
  attacker.kills += 1;
  attacker.lastKillTick = b.tick;
}

function resolve(b: Battle, u: Unit, c: Choice | null): void {
  if (!c) {
    u.intent = '待机';
    return;
  }
  const t = byId(b, u.targetId);
  if (!t || !t.alive) return;

  u.energy -= c.cost;
  u.cooldown = c.cd;

  let total = 0;
  const aoe = c.fx === 'fire_wall' || c.fx === 'spikes';
  const victims = aoe
    ? b.units.filter((o) => o.alive && o.team !== u.team && dist2(o, t) <= 150 * 150).slice(0, 3)
    : [t];
  // 范围技能按最大命中数（3）折价：使同蓝本 AoE 的期望总伤害与单体技能持平，
  // 否则「火墙 / 落雷」只因表现形态不同就产生 3 倍强度差。覆盖率不足是它的代价。
  const raw = aoe ? Math.max(1, Math.round(c.dmg / 3)) : c.dmg;
  const per = u.team === 1 ? Math.max(1, Math.trunc((raw * ENEMY_DAMAGE_BPS) / 100)) : raw;
  for (const v of victims) {
    v.hp -= per;
    total += per;
    kill(b, v, u);
  }

  b.fx.push({
    id: b.nextFxId++, tick: b.tick, kind: c.fx, team: u.team, fromId: u.id,
    x: u.x, y: u.y, tx: t.x, ty: t.y, amount: total,
  });
  b.log.push({
    tick: b.tick, unitId: u.id, unitName: u.name, team: u.team,
    action: c.action, reason: c.reason, damage: total, target: t.name,
  });
}

// 先手交替 [己,敌,敌,己] 循环，各方内部按 idx 稳定序。
function ordered(b: Battle): Unit[] {
  const a = b.units.filter((u) => u.team === 0).sort((x, y) => x.idx - y.idx);
  const e = b.units.filter((u) => u.team === 1).sort((x, y) => x.idx - y.idx);
  const out: Unit[] = [];
  for (const t of [0, 1, 1, 0, 0, 1, 1, 0]) {
    const arr = t === 0 ? a : e;
    if (arr.length) out.push(arr.shift() as Unit);
  }
  return out;
}

function checkEnd(b: Battle): void {
  const a = b.units.filter((u) => u.team === 0 && u.alive);
  const e = b.units.filter((u) => u.team === 1 && u.alive);
  if (a.length === 0 || e.length === 0) {
    b.ended = { winner: a.length === 0 && e.length === 0 ? 2 : (a.length > 0 ? 0 : 1), reason: '在场清空' };
    return;
  }
  if (b.tick >= MAX_TICKS) {
    const ha = a.reduce((s, u) => s + u.hp, 0);
    const he = e.reduce((s, u) => s + u.hp, 0);
    b.ended = { winner: ha === he ? 2 : (ha > he ? 0 : 1), reason: 'tick 上限·存活生命裁定' };
  }
}

export function step(b: Battle): void {
  if (b.ended) return;
  b.tick += 1;

  // ── 推进阶段：把世界推到稳定态 ──
  b.phase = Math.floor((b.tick + b.setupJitter) / 60) % 2 === 0 ? 'day' : 'night';
  if (b.phase === 'night' && b.tick % 12 === 0) {
    b.shadow[0] = Math.min(9, b.shadow[0] + 1);
    b.shadow[1] = Math.min(9, b.shadow[1] + 1);
  }
  for (const u of b.units) {
    u.px = u.x;
    u.py = u.y;
    if (!u.alive) continue;
    u.gauge += u.def.rate;
    u.energy = Math.min(10, u.energy + 1);
    if (u.cooldown > 0) u.cooldown -= 1;
  }
  moveAll(b);

  // ── 授予阶段：推进与授予严格分离 ──
  // 一次 choose 同时供意图预告与实算，杜绝「预告与实算走两条路径」；consumed 记录
  // 本 tick 已被先手单位占用的 battle 级 sink，使「两条都装时谁先」由稳定序裁决。
  const consumed = new Set<string>();
  for (const u of ordered(b)) {
    if (!u.alive) continue;
    const c = choose(b, u, consumed);
    u.intent = c?.action ?? '待机';
    u.intentReason = c?.reason ?? '';
    if (u.gauge >= GAUGE_THRESHOLD) {
      u.gauge -= GAUGE_THRESHOLD;
      const before = b.log.length;
      resolve(b, u, c);
      if (b.log.length > before && c && c.sinkScope === 'battle' && c.sink) consumed.add(c.sink);
    }
  }

  checkEnd(b);
}

export function summarize(b: Battle): { unitName: string; team: Team; damage: number; best: LogEntry | null }[] {
  const map = new Map<string, { unitName: string; team: Team; damage: number; best: LogEntry | null }>();
  for (const l of b.log) {
    const cur = map.get(l.unitId) ?? { unitName: l.unitName, team: l.team, damage: 0, best: null };
    cur.damage += l.damage;
    if (!cur.best || l.damage > cur.best.damage) cur.best = l;
    map.set(l.unitId, cur);
  }
  return [...map.values()].sort((a, c) => c.damage - a.damage);
}
