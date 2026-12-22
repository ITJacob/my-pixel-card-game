import { Application, Container } from 'pixi.js';
import { TICK_MS } from '../sim/constants.js';
import type { Battle } from '../sim/types.js';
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
  private readonly board = new HexBoard();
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
        this.abandoned = true;
        this.playback.skip();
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
    this.world.addChild(this.board.container);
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
      const cast = this.battle.casts.find((item) => item.unitId === unit.id);
      view.update(unit, cast?.remain ?? 0);
    }
    this.board.update(this.battle);
    this.hud.update(this.battle, this.playback.speed, this.playback.paused);
  }

  private stepMotion(dtMs: number): void {
    for (const [id, motion] of this.motions) {
      const point = motion.advance(dtMs);
      this.views.get(id)?.setVisual(point.x, point.y);
    }
    for (const view of this.views.values()) view.tickFx(dtMs);
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    this.sync();
    for (const unit of this.battle.units) {
      const point = hexToPixel(unit);
      this.motions.get(unit.id)?.snapTo(point);
      this.views.get(unit.id)?.setVisual(point.x, point.y);
      this.views.get(unit.id)?.clearFx();
    }
    this.host.append(new ReportPanel(this.battle, this.abandoned).element);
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
    this.hud.element.remove();
    this.hud.cameraElement.remove();
    if (this.initialized) {
      this.app.destroy(true, { children: true });
      this.initialized = false;
    }
  }
}
