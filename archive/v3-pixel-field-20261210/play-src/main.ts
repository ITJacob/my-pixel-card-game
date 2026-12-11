import './style.css';
import { Application, Container } from 'pixi.js';
import {
  DEFAULT_PICKS, HEROES, MAX_TICKS, PAPER, POLICIES, TICK_MS, VIEW_H, VIEW_W, WORLD_H, WORLD_W,
  describeBranch, resolvePolicy,
  type Pick, type PolicyId,
} from './data';
import { createBattle, step, summarize, type Battle } from './sim';
import { FxLayer, HeroView, drawGround } from './art';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

const setupEl = $('setup');
const hudEl = $('hud');
const reportEl = $('report');
const slotsEl = $('slots');
const seedEl = $<HTMLInputElement>('seed');
const hudTick = $('hud-tick');
const hudPhase = $('hud-phase');
const hudShadow = $('hud-shadow');
const hudAlive = $('hud-alive');
const hudIntent = $('hud-intent');
const ctlSpeed = $('ctl-speed');
const ctlPause = $('ctl-pause');
const ctlSkip = $('ctl-skip');
const ctlSurrender = $('ctl-surrender');

type Mode = 'setup' | 'battle' | 'report';
let mode: Mode = 'setup';
let battle: Battle | null = null;
let acc = 0;
let endWait = 0;
const picks: Pick[] = DEFAULT_PICKS.map((p) => ({ ...p }));

// 观战控件：只作用于渲染节奏 / 观战生命周期，不进模拟层、不改 Setup、不改种子。
const SPEEDS = [1, 2, 4] as const;
let speedIdx = 0;
let paused = false;

function resetControls(): void {
  speedIdx = 0;
  paused = false;
  ctlSpeed.textContent = `速度 ${SPEEDS[0]}×`;
  ctlPause.textContent = '暂停';
  ctlPause.classList.remove('on');
}

ctlSpeed.addEventListener('click', () => {
  speedIdx = (speedIdx + 1) % SPEEDS.length;
  ctlSpeed.textContent = `速度 ${SPEEDS[speedIdx]}×`;
});

ctlPause.addEventListener('click', () => {
  paused = !paused;
  ctlPause.textContent = paused ? '继续' : '暂停';
  ctlPause.classList.toggle('on', paused);
});

// 跳过 = 在同一个 Battle 上逐 tick 推进到终局，再出战报；不重建、不改种子。
ctlSkip.addEventListener('click', () => {
  const b = battle;
  if (mode !== 'battle' || !b || b.ended) return;
  let guard = 0;
  while (!b.ended && guard++ < MAX_TICKS + 10) step(b);
  b.fx.length = 0;
  fx.clear();
  render(b, 1, 0);
  showReport(b);
});

// 投降 = 放弃本局观战。已产生的事件流原样保留，胜负判定不被改写。
ctlSurrender.addEventListener('click', () => {
  const b = battle;
  if (mode !== 'battle' || !b) return;
  fx.clear();
  showReport(b, true);
});

const app = new Application();
await app.init({
  width: VIEW_W,
  height: VIEW_H,
  background: PAPER,
  antialias: true,
  resolution: Math.min(2, window.devicePixelRatio || 1),
  autoDensity: true,
});
$('stage').appendChild(app.canvas);

app.stage.sortableChildren = true;
const world = new Container();
world.sortableChildren = true;
const fx = new FxLayer();
app.stage.addChild(drawGround(), world, fx.root);

const views = new Map<string, HeroView>();
const map = (x: number, y: number): [number, number] => [
  Math.round((x * VIEW_W) / WORLD_W),
  Math.round((y * VIEW_H) / WORLD_H),
];

function buildViews(b: Battle): void {
  for (const v of views.values()) v.root.destroy({ children: true });
  views.clear();
  for (const u of b.units) {
    const v = new HeroView(u.id, u.name, u.def.range, u.team);
    views.set(u.id, v);
    world.addChild(v.root);
  }
}

function render(b: Battle, alpha: number, dt: number): void {
  for (const u of b.units) {
    const v = views.get(u.id);
    if (!v) continue;
    const vx = u.px + (u.x - u.px) * alpha;
    const vy = u.py + (u.y - u.py) * alpha;
    const [sx, sy] = map(vx, vy);
    const depth = 0.8 + (vy / WORLD_H) * 0.38;
    v.update(dt, sx, sy, u.hp, u.maxHp, u.facing, depth);
  }
}

function drainFx(b: Battle): void {
  if (b.fx.length === 0) return;
  for (const ev of b.fx) fx.spawn(ev, map, (id) => views.get(id)?.swing());
  b.fx.length = 0;
}

function updateHud(b: Battle): void {
  hudTick.textContent = `tick ${b.tick}`;
  hudPhase.textContent = b.phase === 'night' ? '夜相位' : '昼相位';
  hudShadow.textContent = `影辉 ${b.shadow[0]} : ${b.shadow[1]}`;
  const a = b.units.filter((u) => u.team === 0 && u.alive).length;
  const e = b.units.filter((u) => u.team === 1 && u.alive).length;
  hudAlive.textContent = `存活 ${a} : ${e}`;
  const intents = b.units
    .filter((u) => u.alive && u.intent !== '待机')
    .slice(0, 4)
    .map((u) => {
      const why = u.intentReason.split('｜')[0];
      return `${u.name}→${u.intent}${why ? `（${why}）` : ''}`;
    });
  hudIntent.textContent = `意图预告 ${intents.join(' · ') || '暂无'}`;
}

function renderSetup(): void {
  slotsEl.innerHTML = HEROES.map((h, i) => {
    const cur = picks[i];
    const pol = resolvePolicy(h, cur);
    const inherited = cur.policy === null;
    return `
      <div class="slot-card" data-i="${i}">
        <div class="slot-name">${h.name}<small>${h.role} · ${h.range > 200 ? '远程' : '近战'} · ${h.skillName}</small></div>
        <div class="slot-blurb">${h.blurb}</div>
        <div class="slot-line"><span>站位</span>
          <button class="chip ${cur.row === 0 ? 'on' : ''}" data-kind="row" data-val="0">前排</button>
          <button class="chip ${cur.row === 1 ? 'on' : ''}" data-kind="row" data-val="1">后排</button>
        </div>
        <div class="slot-line"><span>策略</span>
          <button class="chip ${inherited ? 'on' : ''}" data-kind="policy" data-val="">沿用缺省</button>
          ${POLICIES.map((p) => `<button class="chip ${cur.policy === p.id ? 'on' : ''}" data-kind="policy" data-val="${p.id}">${p.name}</button>`).join('')}
        </div>
        <div class="slot-desc">${pol.branches.map((b) => describeBranch(b, h)).join('<br>')}${inherited ? ' · 由技能 Def 提供' : ''}</div>
      </div>`;
  }).join('');
}

slotsEl.addEventListener('click', (ev) => {
  const btn = (ev.target as HTMLElement).closest('button.chip') as HTMLButtonElement | null;
  if (!btn) return;
  const card = btn.closest('.slot-card') as HTMLElement | null;
  if (!card) return;
  const i = Number(card.dataset.i);
  if (btn.dataset.kind === 'row') picks[i].row = Number(btn.dataset.val) as 0 | 1;
  else picks[i].policy = btn.dataset.val === '' ? null : (btn.dataset.val as PolicyId);
  renderSetup();
});

$('start').addEventListener('click', () => {
  const seed = Number(seedEl.value) || 20261208;
  battle = createBattle(seed, picks.map((p) => ({ ...p })));
  buildViews(battle);
  fx.clear();
  acc = 0;
  endWait = 0;
  resetControls();
  mode = 'battle';
  setupEl.classList.add('hidden');
  reportEl.classList.add('hidden');
  hudEl.classList.remove('hidden');
  updateHud(battle);
  render(battle, 1, 0);
});

$('again').addEventListener('click', () => {
  mode = 'setup';
  reportEl.classList.add('hidden');
  hudEl.classList.add('hidden');
  setupEl.classList.remove('hidden');
  renderSetup();
});

function showReport(b: Battle, surrendered = false): void {
  mode = 'report';
  hudEl.classList.add('hidden');
  reportEl.classList.remove('hidden');
  const w = b.ended?.winner;
  $('report-title').textContent = surrendered
    ? '弃局'
    : w === 0 ? '己方胜' : w === 1 ? '敌方胜' : '平局';
  $('report-sub').textContent = surrendered
    ? `种子 ${b.seed} · 第 ${b.tick} tick 放弃观战 · 已产生的事件流原样保留，胜负判定未改写`
    : `种子 ${b.seed} · ${b.tick} tick 结束 · ${b.ended?.reason ?? ''} · 同种子同编队可逐位复现`;
  const rows = summarize(b).slice(0, 3);
  const total = b.log.reduce((s, l) => s + l.damage, 0);
  $('report-body').innerHTML = `
    <div class="report-note">胜负手归因：按累计伤害排前三，附该单位最具代表性的一次出手条件。看不出「哪张卡决定了胜负」即判定归因失败。</div>
    ${rows.map((r, i) => `
      <div class="report-row ${r.team === 1 ? 'foe' : ''}">
        <b>${i + 1}. ${r.unitName}</b> 累计 <b>${r.damage}</b> 伤害
        <div class="why">${r.best
          ? (() => {
              const parts = r.best.reason.split('｜');
              return `第 ${r.best.tick} tick，${parts[0] || '条件未记录'} → ${parts[1] || '基础档'}「${r.best.action}」命中 ${r.best.target}，造成 ${r.best.damage} 点伤害`;
            })()
          : '无有效出手'}</div>
      </div>`).join('')}
    <div class="report-row">全场 ${b.log.length} 次出手 / ${total} 点伤害；夜相位影辉终值 ${b.shadow[0]} : ${b.shadow[1]}。</div>
  `;
}

// 准备阶段背景：静态编队剪影。
const preview = createBattle(Number(seedEl.value) || 20261208, picks);
buildViews(preview);
render(preview, 1, 0);
renderSetup();
resetControls();

// 固定步长循环：逻辑 tick 与渲染帧解耦，表现层只读插值。
app.ticker.add((t) => {
  const dt = Math.min(100, t.deltaMS);
  const frozen = mode === 'battle' && !!battle && paused;
  if (!frozen) fx.update(dt);
  if (mode !== 'battle' || !battle) return;
  if (paused) {
    render(battle, 1, 0);
    return;
  }

  if (!battle.ended) {
    acc += dt * SPEEDS[speedIdx];
    let guard = 0;
    while (acc >= TICK_MS && !battle.ended && guard++ < 32) {
      step(battle);
      acc -= TICK_MS;
    }
    drainFx(battle);
    render(battle, Math.min(1, acc / TICK_MS), dt);
    updateHud(battle);
    if (battle.ended) endWait = 900;
  } else {
    drainFx(battle);
    render(battle, 1, dt);
    endWait -= dt;
    if (endWait <= 0 && !fx.busy) showReport(battle);
  }
});
