import { Application, Container, Graphics, Text } from 'pixi.js';
import { closeGameDialog, confirmDialog } from '../ui/dialog.js';
import { TICK_MS } from '../sim/constants.js';
import { skillById } from '../sim/content/index.js';
import type { Battle, BattleEvent } from '../sim/types.js';
import {
  clampCamera, fitCamera, fitScale, panCamera, zoomCamera,
  type CameraTransform, type Insets, type Point, type Size,
} from './camera.js';
import { HexBoard } from './board.js';
import { boardBounds, hexToPixel } from './coordinates.js';
import { BattleHud } from './hud.js';
import { PathMotion } from './motion.js';
import { PALETTE } from './palette.js';
import { BattlePlayback } from './playback.js';
import { ReportPanel } from './report-panel.js';
import { consumeTickEvents } from './trajectory.js';
import { UnitView } from './unit-view.js';

export class BattleView {
  private readonly app = new Application();
  private readonly world = new Container();
  private readonly fxLayer = new Container();
  private readonly board = new HexBoard();
  private readonly floats: Array<{ text: Text; life: number; maxLife: number }> = [];
  private readonly skillEffects: Array<{ graphics: Graphics; life: number; maxLife: number }> = [];
  private reportPanel: ReportPanel | null = null;
  private readonly views = new Map<string, UnitView>();
  private readonly motions = new Map<string, PathMotion>();
  private readonly bounds = boardBounds();
  private readonly playback: BattlePlayback;
  private readonly hud: BattleHud;
  private readonly pointers = new Map<number, Point>();
  private readonly listenerAbort = new AbortController();
  private resizeObserver: ResizeObserver | null = null;
  private view: Size = { width: 1, height: 1 };
  private insets: Insets = { top: 12, right: 10, bottom: 54, left: 10 };
  private camera: CameraTransform = { scale: 1, x: 0, y: 0 };
  private userMovedCamera = false;
  private initialized = false;
  private lastLogLength = 0;
  private lastVisualPhase = '';
  private finished = false;
  private abandoned = false;

  constructor(
    private readonly host: HTMLElement,
    readonly battle: Battle,
    private readonly onEnd: (battle: Battle) => void,
  ) {
    this.hud = new BattleHud({
      speed: () => {
        const speed = this.playback.speed === 1 ? 2 : this.playback.speed === 2 ? 4 : 1;
        this.playback.setSpeed(speed);
        this.hud.update(this.battle, speed, this.playback.paused);
      },
      pause: () => {
        this.playback.togglePause();
        this.hud.update(this.battle, this.playback.speed, this.playback.paused);
      },
      skip: () => this.playback.skip(),
      surrender: () => {
        if (this.abandoned || this.finished) return;
        void confirmDialog({
          title: '弃局投降？',
          message: '将放弃继续观战，按当前战局推进至真实结果结算。',
          confirmText: '确认弃局',
          cancelText: '继续战斗',
          danger: true,
        }).then((ok) => {
          if (!ok || this.abandoned || this.finished) return;
          this.abandoned = true;
          this.playback.skip();
        });
      },
      zoomIn: () => this.zoomBy(1.35),
      zoomOut: () => this.zoomBy(1 / 1.35),
      resetView: () => this.resetView(),
    });
    this.playback = new BattlePlayback(battle, () => this.sync(), (dtMs) => this.stepMotion(dtMs), () => this.finish());
  }

  async init(): Promise<void> {
    this.host.classList.add('battle-view');
    await this.app.init({
      resizeTo: this.host,
      background: PALETTE.paper,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(2, window.devicePixelRatio || 1),
    });
    this.initialized = true;
    this.app.canvas.setAttribute('aria-label', '对战格盘：单指或鼠标拖拽平移，双指捏合或滚轮缩放');
    this.host.append(this.app.canvas, this.hud.element, this.hud.cameraElement);
    this.world.sortableChildren = true;
    this.fxLayer.zIndex = 100000;
    this.world.addChild(this.board.container, this.fxLayer);
    this.app.stage.addChild(this.world);
    for (const unit of this.battle.units) {
      const view = new UnitView(unit);
      this.views.set(unit.id, view);
      this.world.addChild(view.container);
      const point = hexToPixel(unit);
      this.motions.set(unit.id, new PathMotion(point));
      view.setVisual(point.x, point.y);
    }
    this.lastLogLength = this.battle.log.length;
    this.bindCameraInput();
    this.resizeObserver = new ResizeObserver(() => this.refreshViewport());
    this.resizeObserver.observe(this.host);
    this.resizeObserver.observe(this.hud.element);
    this.refreshViewport();
    this.sync();
    this.playback.start();
  }

  private measureInsets(): Insets {
    const hostRect = this.host.getBoundingClientRect();
    const hudRect = this.hud.element.getBoundingClientRect();
    let bottom = 54;
    const settlement = this.host.querySelector('.settlement-bar');
    if (settlement) {
      const rect = settlement.getBoundingClientRect();
      bottom = Math.max(bottom, hostRect.bottom - rect.top + 6);
    }
    return {
      top: hudRect.height > 0 ? Math.max(10, hudRect.bottom - hostRect.top + 6) : 10,
      right: 10,
      bottom,
      left: 10,
    };
  }

  private availableCenter(): Point {
    return {
      x: this.insets.left + (this.view.width - this.insets.left - this.insets.right) / 2,
      y: this.insets.top + (this.view.height - this.insets.top - this.insets.bottom) / 2,
    };
  }

  private refreshViewport(): void {
    if (!this.initialized) return;
    const width = this.host.clientWidth;
    const height = this.host.clientHeight;
    if (width <= 0 || height <= 0) return;
    if (this.app.screen.width !== width || this.app.screen.height !== height) {
      this.app.renderer.resize(width, height);
    }
    const previousFit = fitScale(this.view, this.bounds, this.insets);
    this.view = { width, height };
    this.insets = this.measureInsets();
    if (!this.userMovedCamera) {
      this.camera = fitCamera(this.view, this.bounds, this.insets);
    } else {
      const nextFit = fitScale(this.view, this.bounds, this.insets);
      const scale = this.camera.scale * (nextFit / previousFit);
      this.camera = clampCamera({ ...this.camera, scale }, this.view, this.bounds, this.insets);
    }
    this.applyCamera();
  }

  private applyCamera(): void {
    this.world.position.set(this.camera.x, this.camera.y);
    this.world.scale.set(this.camera.scale);
  }

  private resetView(): void {
    this.userMovedCamera = false;
    this.insets = this.measureInsets();
    this.camera = fitCamera(this.view, this.bounds, this.insets);
    this.applyCamera();
  }

  private zoomBy(factor: number, anchor: Point = this.availableCenter()): void {
    this.camera = zoomCamera(this.camera, factor, anchor, this.view, this.bounds, this.insets);
    this.userMovedCamera = true;
    this.applyCamera();
  }

  private localPoint(event: MouseEvent): Point {
    const rect = this.app.canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? this.view.width / rect.width : 1;
    const scaleY = rect.height > 0 ? this.view.height / rect.height : 1;
    return { x: (event.clientX - rect.left) * scaleX, y: (event.clientY - rect.top) * scaleY };
  }

  private pinchMidpoint(): Point {
    const points = [...this.pointers.values()];
    if (points.length < 2) return this.availableCenter();
    return { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 };
  }

  private pinchDistance(): number {
    const points = [...this.pointers.values()];
    if (points.length < 2) return 0;
    return Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y);
  }

  private bindCameraInput(): void {
    const canvas = this.app.canvas;
    const signal = this.listenerAbort.signal;
    canvas.addEventListener('pointerdown', (event) => {
      try { canvas.setPointerCapture(event.pointerId); } catch {}
      this.pointers.set(event.pointerId, this.localPoint(event));
    }, { signal });
    canvas.addEventListener('pointermove', (event) => {
      const previous = this.pointers.get(event.pointerId);
      if (!previous) return;
      const prevMid = this.pinchMidpoint();
      const prevDist = this.pinchDistance();
      const next = this.localPoint(event);
      this.pointers.set(event.pointerId, next);
      if (this.pointers.size === 1) {
        const dx = next.x - previous.x;
        const dy = next.y - previous.y;
        if (dx === 0 && dy === 0) return;
        this.camera = panCamera(this.camera, dx, dy, this.view, this.bounds, this.insets);
      } else {
        const nextMid = this.pinchMidpoint();
        const nextDist = this.pinchDistance();
        let camera = panCamera(this.camera, nextMid.x - prevMid.x, nextMid.y - prevMid.y, this.view, this.bounds, this.insets);
        if (prevDist > 0 && nextDist > 0) {
          camera = zoomCamera(camera, nextDist / prevDist, nextMid, this.view, this.bounds, this.insets);
        }
        this.camera = camera;
      }
      this.userMovedCamera = true;
      this.applyCamera();
    }, { signal });
    const release = (event: PointerEvent) => {
      this.pointers.delete(event.pointerId);
      try { canvas.releasePointerCapture(event.pointerId); } catch {}
    };
    canvas.addEventListener('pointerup', release, { signal });
    canvas.addEventListener('pointercancel', release, { signal });
    canvas.addEventListener('lostpointercapture', release, { signal });
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      const factor = Math.min(2, Math.max(0.5, Math.exp(-event.deltaY * 0.0015)));
      this.zoomBy(factor, this.localPoint(event));
    }, { passive: false, signal });
  }

  private sync(): void {
    const events = this.battle.log.slice(this.lastLogLength);
    this.lastLogLength = this.battle.log.length;
    const { paths, displaced } = consumeTickEvents(events);
    const budget = TICK_MS / this.playback.speed;
    for (const unit of this.battle.units) {
      const view = this.views.get(unit.id);
      if (!view) continue;
      const path = paths.get(unit.id);
      if (path && path.length > 1) {
        this.motions.get(unit.id)?.enqueue(path.slice(1).map(hexToPixel), budget);
      }
      const dir = displaced.get(unit.id);
      if (dir) view.flashDisplace(dir);
      const casts = this.battle.casts.filter((item) => item.unitId === unit.id).sort((a, b) => a.remain - b.remain);
      const castSkill = casts[0]?.choice.skill;
      view.update(unit, casts[0]?.remain ?? 0, casts[0]?.choice.slot ?? -1, castSkill ? (castSkill.name ?? castSkill.displayName ?? '') : '');
    }
    for (const event of events) this.consumeVisualEvent(event);
    const visualPhaseKey = `${this.battle.phase}:${this.battle.hell ? 1 : 0}`;
    if (visualPhaseKey !== this.lastVisualPhase) {
      this.lastVisualPhase = visualPhaseKey;
      const skyBySubPhase = {
        dawn: 0xf5e3d0,
        morning: 0xf3ead5,
        noon: 0xf7f0db,
        dusk: 0x5c4756,
        evening: 0x2d3a54,
        midnight: 0x1e2638,
      } as const;
      this.app.renderer.background.color = this.battle.hell
        ? (this.battle.phase === 'night' ? 0x3d1c22 : 0x7d4328)
        : (skyBySubPhase[this.battle.subPhase] ?? PALETTE.paper);
    }
    this.board.update(this.battle);
    this.hud.update(this.battle, this.playback.speed, this.playback.paused);
  }

  private consumeVisualEvent(event: BattleEvent): void {
    const absorbed = Number((event.data as { absorbed?: number } | undefined)?.absorbed ?? 0);
    if (event.type === 'DamageApplied' && ((event.value ?? 0) > 0 || absorbed > 0)) {
      const view = event.targetId ? this.views.get(event.targetId) : undefined;
      if (view) {
        if ((event.value ?? 0) > 0) {
          this.spawnFloat(view.x, view.y - 30, `-${event.value}`, PALETTE.enemy);
        } else {
          this.spawnFloat(view.x, view.y - 30, `盾-${absorbed}`, 0x5da9c8);
        }
        view.flashHit();
      }
    } else if (event.type === 'ShieldApplied' && (event.value ?? 0) > 0) {
      const view = event.targetId ? this.views.get(event.targetId) : undefined;
      if (view) this.spawnFloat(view.x, view.y - 42, `护盾+${event.value}`, 0x5da9c8);
    } else if (event.type === 'WallSlam' && (event.value ?? 0) > 0) {
      const view = event.targetId ? this.views.get(event.targetId) : undefined;
      if (view) {
        this.spawnFloat(view.x, view.y - 48, `壁咚! -${event.value}`, PALETTE.gold);
        view.flashHit();
      }
    } else if (event.type === 'HealApplied' && (event.value ?? 0) > 0) {
      const view = event.targetId ? this.views.get(event.targetId) : undefined;
      if (view) this.spawnFloat(view.x, view.y - 30, `+${event.value}`, PALETTE.heal);
    } else if (event.type === 'CastCompleted' || event.type === 'CastVoided') {
      const view = event.unitId ? this.views.get(event.unitId) : undefined;
      if (view) {
        const done = event.type === 'CastCompleted';
        view.flashCast(done ? 'done' : 'void');
        this.spawnFloat(view.x, view.y - 62, done ? '吟唱完成' : '吟唱作废', done ? PALETTE.ally : PALETTE.enemy);
      }
    } else if (event.type === 'ActionResolved' && event.from && event.to) {
      let fx = 'slash';
      if (event.skillId) {
        try {
          const skill = skillById(event.skillId);
          fx = skill.fx ?? skill.presentation?.fx ?? 'bolt';
        } catch {}
      }
      this.spawnSkillFx(fx, hexToPixel(event.from), hexToPixel(event.to));
    }
  }

  private spawnFloat(x: number, y: number, text: string, color: number): void {
    const label = new Text({
      text,
      style: { fill: color, fontSize: 15, fontFamily: 'sans-serif', fontWeight: 'bold', stroke: { color: PALETTE.paper, width: 3 } },
    });
    label.anchor.set(0.5);
    label.position.set(x, y);
    label.zIndex = 100001;
    this.fxLayer.addChild(label);
    this.floats.push({ text: label, life: 1, maxLife: 760 });
  }

  private spawnSkillFx(kind: string, from: Point, to: Point): void {
    const graphics = new Graphics();
    const color = kind === 'flame' ? PALETTE.enemy : kind === 'guard' ? PALETTE.ally : kind === 'bolt' || kind === 'lightning' ? PALETTE.gold : PALETTE.ink;
    if (kind === 'lightning') {
      graphics.moveTo(from.x, from.y);
      for (let i = 1; i < 5; i++) {
        const t = i / 5;
        const offset = i % 2 ? 12 : -12;
        graphics.lineTo(from.x + (to.x - from.x) * t + offset, from.y + (to.y - from.y) * t - offset);
      }
      graphics.lineTo(to.x, to.y).stroke({ color, width: 3 });
    } else if (kind === 'slash') {
      graphics.moveTo(to.x - 20, to.y + 16).lineTo(to.x + 20, to.y - 16).stroke({ color, width: 4 });
    } else if (kind === 'flame' || kind === 'spikes') {
      for (let i = 0; i < 5; i++) {
        const angle = (Math.PI * 2 * i) / 5;
        const x = to.x + Math.cos(angle) * 16;
        const y = to.y + Math.sin(angle) * 12;
        graphics.circle(x, y, kind === 'flame' ? 6 : 4).fill({ color, alpha: 0.75 }).stroke({ color: PALETTE.ink, width: 1.5 });
      }
    } else {
      graphics.moveTo(from.x, from.y).lineTo(to.x, to.y).stroke({ color, alpha: 0.65, width: 2 });
      graphics.circle(to.x, to.y, 18).stroke({ color, width: 3 });
    }
    graphics.circle(from.x, from.y, 7).stroke({ color, width: 2 });
    this.fxLayer.addChild(graphics);
    this.skillEffects.push({ graphics, life: 1, maxLife: 420 });
  }

  private stepMotion(dtMs: number): void {
    for (const [id, motion] of this.motions) {
      const point = motion.advance(dtMs);
      this.views.get(id)?.setVisual(point.x, point.y);
    }
    for (const view of this.views.values()) view.tickFx(dtMs);
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const item = this.floats[i];
      item.life -= Math.max(0, dtMs) / item.maxLife;
      item.text.y -= Math.max(0, dtMs) * 0.035;
      item.text.alpha = Math.max(0, item.life);
      if (item.life <= 0) {
        item.text.destroy();
        this.floats.splice(i, 1);
      }
    }
    for (let i = this.skillEffects.length - 1; i >= 0; i--) {
      const item = this.skillEffects[i];
      item.life -= Math.max(0, dtMs) / item.maxLife;
      item.graphics.alpha = Math.max(0, item.life);
      if (item.life <= 0) {
        item.graphics.destroy();
        this.skillEffects.splice(i, 1);
      }
    }
  }

  private clearTransientFx(): void {
    for (const item of this.floats) item.text.destroy();
    this.floats.length = 0;
    for (const item of this.skillEffects) item.graphics.destroy();
    this.skillEffects.length = 0;
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    closeGameDialog(false);
    this.playback.destroy();
    this.sync();
    for (const unit of this.battle.units) {
      const point = hexToPixel(unit);
      this.motions.get(unit.id)?.snapTo(point);
      const view = this.views.get(unit.id);
      view?.setVisual(point.x, point.y);
      view?.clearFx(true);
    }
    this.clearTransientFx();
    this.reportPanel?.destroy();
    this.reportPanel = new ReportPanel(this.battle, this.abandoned);
    this.host.append(this.reportPanel.element);
    this.onEnd(this.battle);
    this.insets = this.measureInsets();
    this.camera = clampCamera(this.camera, this.view, this.bounds, this.insets);
    this.applyCamera();
  }

  destroy(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.listenerAbort.abort();
    this.pointers.clear();
    this.playback.destroy();
    this.reportPanel?.destroy();
    this.reportPanel = null;
    this.clearTransientFx();
    this.hud.element.remove();
    this.hud.cameraElement.remove();
    if (this.initialized) {
      this.app.destroy(true, { children: true });
      this.initialized = false;
    }
  }
}
