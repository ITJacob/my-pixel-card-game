import { Application, Container, Graphics, Text } from 'pixi.js';
import { closeGameDialog, confirmDialog } from '../ui/dialog.js';
import { TICK_MS } from '../sim/constants.js';
import { skillById } from '../sim/content/index.js';
import type { Battle, BattleEvent, Cell, Unit } from '../sim/types.js';
import {
  clampCamera, fitCamera, fitScale, panCamera, zoomCamera,
  type CameraTransform, type Insets, type Point, type Size,
} from './camera.js';
import { HexBoard } from './board.js';
import { boardBounds, cellAtPoint, hexPoints, hexToPixel } from './coordinates.js';
import { BattleHud } from './hud.js';
import { PathMotion } from './motion.js';
import { PALETTE } from './palette.js';
import { BattlePlayback } from './playback.js';
import { ReportPanel } from './report-panel.js';
import { consumeTickEvents } from './trajectory.js';
import { UnitView } from './unit-view.js';

export interface BoardHighlight {
  cell: Cell;
  color: number;
  alpha?: number;
}

export interface BattleViewOptions {
  showReportPanel?: boolean;
  getExtraInsets?: () => Partial<Insets>;
  canDragUnits?: () => boolean;
  onBoardTap?: (cell: Cell, unit: Unit | null) => void;
  onBoardDragMove?: (from: Cell, to: Cell, unit: Unit) => void;
}

export class BattleView {
  private readonly app = new Application();
  private readonly world = new Container();
  private readonly unitLayer = new Container();
  private readonly fxLayer = new Container();
  private readonly dragHighlight = new Graphics();
  private readonly board = new HexBoard();
  private draggingUnit: {
    pointerId: number;
    unit: Unit;
    fromCell: Cell;
    hoverCell: Cell | null;
    started: boolean;
    origZ: number;
  } | null = null;
  private readonly floats: Array<{ text: Text; life: number; maxLife: number }> = [];
  private readonly skillEffects: Array<{ graphics: Graphics; life: number; maxLife: number }> = [];
  private reportPanel: ReportPanel | null = null;
  private readonly views = new Map<string, UnitView>();
  private readonly motions = new Map<string, PathMotion>();
  private readonly bounds = boardBounds();
  private playback: BattlePlayback | null = null;
  private readonly hud: BattleHud;
  private readonly pointers = new Map<number, Point>();
  private readonly pointerTravel = new Map<number, number>();
  private multiTouchGesture = false;
  private panning = false;
  private readonly listenerAbort = new AbortController();
  private resizeObserver: ResizeObserver | null = null;
  private view: Size = { width: 1, height: 1 };
  private insets: Insets = { top: 56, right: 10, bottom: 54, left: 10 };
  private camera: CameraTransform = { scale: 1, x: 0, y: 0 };
  private userMovedCamera = false;
  private initialized = false;
  private destroyed = false;
  private lastLogLength = 0;
  private lastVisualPhase = '';
  private finished = false;
  private abandoned = false;
  private suspended = false;
  private resumeAfterSuspend = false;
  private mode: 'idle' | 'preview' | 'battle' | 'finished' = 'idle';
  private battle: Battle | null = null;
  private displayedUnits: Unit[] = [];
  private onEnd: ((battle: Battle, abandoned: boolean) => void) | null = null;

  constructor(
    private readonly host: HTMLElement,
    private readonly options: BattleViewOptions = {},
  ) {
    this.hud = new BattleHud({
      speed: () => {
        if (!this.playback || !this.battle) return;
        const speed = this.playback.speed === 1 ? 2 : this.playback.speed === 2 ? 4 : 1;
        this.playback.setSpeed(speed);
        this.hud.update(this.battle, speed, this.playback.paused);
      },
      pause: () => {
        if (!this.playback || !this.battle) return;
        this.playback.togglePause();
        this.hud.update(this.battle, this.playback.speed, this.playback.paused);
      },
      skip: () => {
        if (this.mode === 'battle' && !this.finished) this.playback?.skip();
      },
      surrender: () => {
        if (this.mode !== 'battle' || this.abandoned || this.finished || !this.playback) return;
        void confirmDialog({
          title: '弃局投降？',
          message: '将放弃继续观战，按当前战局推进至真实结果结算。',
          confirmText: '确认弃局',
          cancelText: '继续战斗',
          danger: true,
        }).then((ok) => {
          if (!ok || this.abandoned || this.finished || this.mode !== 'battle') return;
          this.abandoned = true;
          this.playback?.skip();
        });
      },
      zoomIn: () => this.zoomBy(1.35),
      zoomOut: () => this.zoomBy(1 / 1.35),
      resetView: () => this.resetView(),
    });
    this.hud.setVisible(false);
  }

  async init(): Promise<void> {
    if (this.destroyed) return;
    this.host.classList.add('battle-view');
    await this.app.init({
      resizeTo: this.host,
      background: PALETTE.paper,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(2, window.devicePixelRatio || 1),
    });
    if (this.destroyed) {
      this.app.destroy(true, { children: true });
      return;
    }
    this.initialized = true;
    this.app.canvas.setAttribute('aria-label', '对战格盘：单指或鼠标拖拽平移，双指捏合或滚轮缩放，整备时可点格选子换位');
    this.host.append(this.app.canvas, this.hud.element, this.hud.cameraElement);
    this.world.sortableChildren = true;
    this.unitLayer.zIndex = 10;
    this.unitLayer.sortableChildren = true;
    this.fxLayer.zIndex = 100000;
    this.fxLayer.addChild(this.dragHighlight);
    this.board.container.zIndex = 0;
    this.world.addChild(this.board.container, this.unitLayer, this.fxLayer);
    this.app.stage.addChild(this.world);
    this.bindCameraInput();
    this.resizeObserver = new ResizeObserver(() => this.refreshViewport());
    this.resizeObserver.observe(this.host);
    this.resizeObserver.observe(this.hud.element);
    this.refreshViewport();
    if (this.battle) this.board.update(this.battle);
  }

  showPreview(units: Unit[], options: { highlights?: BoardHighlight[]; selectedUnitId?: string | null; preserveCamera?: boolean } = {}): void {
    if (this.destroyed) return;
    const wasPreview = this.mode === 'preview';
    this.cancelUnitDrag();
    this.stopPlayback();
    this.mode = 'preview';
    this.battle = null;
    this.onEnd = null;
    this.finished = false;
    this.abandoned = false;
    this.hud.setVisible(false);
    this.reportPanel?.destroy();
    this.reportPanel = null;
    this.clearUnitViews();
    this.clearTransientFx();
    this.board.clear();
    this.board.showStaticHighlights(options.highlights ?? []);
    if (this.initialized) this.app.renderer.background.color = PALETTE.paper;

    this.displayedUnits = units;
    for (const unit of units) {
      const view = new UnitView(unit);
      view.setPreviewMode(true);
      view.update(unit, 0, -1, '');
      view.setSelected(unit.team === 0 && unit.def.id === options.selectedUnitId);
      this.views.set(unit.id, view);
      this.unitLayer.addChild(view.container);
      const point = hexToPixel(unit);
      this.motions.set(unit.id, new PathMotion(point));
      view.setVisual(point.x, point.y);
    }
    if (!options.preserveCamera || !wasPreview) {
      this.userMovedCamera = false;
    }
    this.refreshViewport();
  }

  startBattle(battle: Battle, onEnd: (battle: Battle, abandoned: boolean) => void): void {
    if (this.destroyed || !this.initialized) throw new Error('战场尚未初始化');
    this.cancelUnitDrag();
    this.stopPlayback();
    this.mode = 'battle';
    this.battle = battle;
    this.onEnd = onEnd;
    this.finished = false;
    this.abandoned = false;
    this.suspended = false;
    this.reportPanel?.destroy();
    this.reportPanel = null;
    this.clearUnitViews();
    this.clearTransientFx();
    this.board.clear();
    this.hud.setVisible(true);
    this.displayedUnits = battle.units;
    this.lastLogLength = battle.log.length;
    this.lastVisualPhase = '';

    for (const unit of battle.units) {
      const view = new UnitView(unit);
      this.views.set(unit.id, view);
      this.unitLayer.addChild(view.container);
      const point = hexToPixel(unit);
      this.motions.set(unit.id, new PathMotion(point));
      view.setVisual(point.x, point.y);
    }
    this.userMovedCamera = false;
    this.refreshViewport();
    this.sync();
    this.playback = new BattlePlayback(battle, () => this.sync(), (dtMs) => this.stepMotion(dtMs), () => this.finish());
    this.playback.start();
  }

  setSuspended(suspended: boolean): void {
    if (!this.playback || this.mode !== 'battle') return;
    if (suspended) {
      if (this.suspended) return;
      this.suspended = true;
      this.resumeAfterSuspend = !this.playback.paused;
      this.playback.setPaused(true);
    } else {
      if (!this.suspended) return;
      this.suspended = false;
      if (this.resumeAfterSuspend) this.playback.setPaused(false);
    }
    if (this.battle) this.hud.update(this.battle, this.playback.speed, this.playback.paused);
  }

  private stopPlayback(): void {
    this.playback?.destroy();
    this.playback = null;
  }

  private clearUnitViews(): void {
    for (const view of this.views.values()) view.destroy();
    this.views.clear();
    this.motions.clear();
    this.unitLayer.removeChildren();
    this.displayedUnits = [];
  }

  private measureInsets(): Insets {
    const hostRect = this.host.getBoundingClientRect();
    const hudRect = this.hud.element.hidden ? null : this.hud.element.getBoundingClientRect();
    const extra = this.options.getExtraInsets?.() ?? {};
    const hudTop = hudRect && hudRect.height > 0 ? hudRect.bottom - hostRect.top + 8 : 12;
    return {
      top: Math.max(12, hudTop, extra.top ?? 0),
      right: Math.max(8, extra.right ?? 8),
      bottom: Math.max(18, extra.bottom ?? 18),
      left: Math.max(8, extra.left ?? 8),
    };
  }

  private availableCenter(): Point {
    return {
      x: this.insets.left + (this.view.width - this.insets.left - this.insets.right) / 2,
      y: this.insets.top + (this.view.height - this.insets.top - this.insets.bottom) / 2,
    };
  }

  refreshViewport(): void {
    if (!this.initialized || this.destroyed) return;
    const width = this.host.clientWidth;
    const height = this.host.clientHeight;
    if (width <= 0 || height <= 0) return;
    if (this.app.screen.width !== width || this.app.screen.height !== height) {
      this.app.renderer.resize(width, height);
    }
    const prevView = this.view;
    const previousFit = fitScale(this.view, this.bounds, this.insets);
    this.view = { width, height };
    this.insets = this.measureInsets();
    if (!this.userMovedCamera) {
      this.camera = fitCamera(this.view, this.bounds, this.insets);
    } else if (prevView.width > 1 && (prevView.width !== width || prevView.height !== height)) {
      const nextFit = fitScale(this.view, this.bounds, this.insets);
      const scale = this.camera.scale * (nextFit / previousFit);
      const prevCenter = { x: prevView.width / 2, y: prevView.height / 2 };
      const worldX = (prevCenter.x - this.camera.x) / this.camera.scale;
      const worldY = (prevCenter.y - this.camera.y) / this.camera.scale;
      const nextCenter = { x: width / 2, y: height / 2 };
      this.camera = clampCamera(
        { scale, x: nextCenter.x - worldX * scale, y: nextCenter.y - worldY * scale },
        this.view,
        this.bounds,
        this.insets,
      );
    } else {
      this.camera = clampCamera(this.camera, this.view, this.bounds, this.insets);
    }
    this.applyCamera();
  }

  private applyCamera(): void {
    this.world.position.set(this.camera.x, this.camera.y);
    this.world.scale.set(this.camera.scale);
  }

  private resetView(): void {
    this.userMovedCamera = false;
    this.refreshViewport();
  }

  private zoomBy(factor: number, anchor: Point = this.availableCenter()): void {
    this.insets = this.measureInsets();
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

  private worldPoint(point: Point): Point {
    return {
      x: (point.x - this.camera.x) / this.camera.scale,
      y: (point.y - this.camera.y) / this.camera.scale,
    };
  }

  private unitAtCell(cell: Cell): Unit | null {
    return this.displayedUnits.find((unit) => unit.alive && unit.col === cell.col && unit.row === cell.row) ?? null;
  }

  private pinchMidpoint(): Point {
    const points = [...this.pointers.values()];
    if (points.length < 2) return this.availableCenter();
    return { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 };
  }

  private pinchDistance(): number {
    const points = [...this.pointers.values()];
    if (points.length < 2) return 0;
    return Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
  }

  private cancelUnitDrag(): void {
    if (!this.draggingUnit) return;
    const { unit, fromCell, origZ } = this.draggingUnit;
    const view = this.views.get(unit.id);
    if (view) {
      const pt = hexToPixel(fromCell);
      view.setVisual(pt.x, pt.y);
      view.container.zIndex = origZ;
    }
    this.dragHighlight.clear();
    this.draggingUnit = null;
  }

  private drawDragHighlight(cell: Cell | null): void {
    this.dragHighlight.clear();
    if (!cell) return;
    const center = hexToPixel(cell);
    const valid = cell.row >= 6 && cell.row < 12;
    const color = valid ? PALETTE.ally : PALETTE.enemy;
    this.dragHighlight
      .poly(hexPoints(center.x, center.y))
      .fill({ color, alpha: valid ? 0.24 : 0.2 })
      .stroke({ color, width: 3 });
  }

  private bindCameraInput(): void {
    const canvas = this.app.canvas;
    const signal = this.listenerAbort.signal;
    canvas.addEventListener('pointerdown', (event) => {
      if (this.pointers.size === 0) {
        this.pointerTravel.clear();
        this.multiTouchGesture = false;
        this.panning = false;
        if (this.mode === 'preview' && this.options.onBoardDragMove && (this.options.canDragUnits?.() ?? true)) {
          const local = this.localPoint(event);
          const cell = cellAtPoint(this.worldPoint(local));
          const unit = cell ? this.unitAtCell(cell) : null;
          if (unit && unit.team === 0 && cell) {
            this.draggingUnit = {
              pointerId: event.pointerId,
              unit,
              fromCell: cell,
              hoverCell: cell,
              started: false,
              origZ: this.views.get(unit.id)?.container.zIndex ?? 0,
            };
          }
        }
      } else {
        this.multiTouchGesture = true;
        this.cancelUnitDrag();
      }
      try { canvas.setPointerCapture(event.pointerId); } catch {}
      this.pointers.set(event.pointerId, this.localPoint(event));
      this.pointerTravel.set(event.pointerId, 0);
    }, { signal });
    canvas.addEventListener('pointermove', (event) => {
      const previous = this.pointers.get(event.pointerId);
      if (!previous) return;
      const prevMid = this.pinchMidpoint();
      const prevDist = this.pinchDistance();
      const next = this.localPoint(event);
      this.pointers.set(event.pointerId, next);
      this.pointerTravel.set(event.pointerId, (this.pointerTravel.get(event.pointerId) ?? 0) + Math.hypot(next.x - previous.x, next.y - previous.y));
      if (this.draggingUnit && this.draggingUnit.pointerId === event.pointerId && this.pointers.size === 1) {
        if (!this.draggingUnit.started && (this.pointerTravel.get(event.pointerId) ?? 0) > 10) {
          this.draggingUnit.started = true;
          const view = this.views.get(this.draggingUnit.unit.id);
          if (view) view.container.zIndex = 9999;
        }
        if (this.draggingUnit.started) {
          const wp = this.worldPoint(next);
          this.views.get(this.draggingUnit.unit.id)?.setVisual(wp.x, wp.y);
          const hoverCell = cellAtPoint(wp);
          this.draggingUnit.hoverCell = hoverCell;
          this.drawDragHighlight(hoverCell);
        }
        return;
      }
      this.insets = this.measureInsets();
      if (this.pointers.size === 1) {
        if (!this.panning && (this.pointerTravel.get(event.pointerId) ?? 0) <= 6) return;
        this.panning = true;
        const dx = next.x - previous.x;
        const dy = next.y - previous.y;
        if (dx === 0 && dy === 0) return;
        this.camera = panCamera(this.camera, dx, dy, this.view, this.bounds, this.insets);
      } else {
        this.panning = true;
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
    const release = (event: PointerEvent, allowTap: boolean) => {
      if (this.draggingUnit && this.draggingUnit.pointerId === event.pointerId) {
        const drag = this.draggingUnit;
        this.draggingUnit = null;
        this.dragHighlight.clear();
        if (drag.started) {
          const view = this.views.get(drag.unit.id);
          if (view) {
            const pt = hexToPixel(drag.fromCell);
            view.setVisual(pt.x, pt.y);
            view.container.zIndex = drag.origZ;
          }
          this.pointers.delete(event.pointerId);
          this.pointerTravel.delete(event.pointerId);
          try { canvas.releasePointerCapture(event.pointerId); } catch {}
          if (allowTap && drag.hoverCell && (drag.hoverCell.col !== drag.fromCell.col || drag.hoverCell.row !== drag.fromCell.row)) {
            this.options.onBoardDragMove?.(drag.fromCell, drag.hoverCell, drag.unit);
          }
          return;
        }
      }
      const wasSingle = this.pointers.size === 1 && !this.multiTouchGesture;
      const wasPanning = this.panning;
      const travel = this.pointerTravel.get(event.pointerId) ?? Number.POSITIVE_INFINITY;
      this.pointers.delete(event.pointerId);
      this.pointerTravel.delete(event.pointerId);
      if (this.pointers.size === 0) this.panning = false;
      try { canvas.releasePointerCapture(event.pointerId); } catch {}
      if (!allowTap || !wasSingle || wasPanning || travel > 10 || this.mode !== 'preview' || !this.options.onBoardTap) return;
      const cell = cellAtPoint(this.worldPoint(this.localPoint(event)));
      if (cell) this.options.onBoardTap(cell, this.unitAtCell(cell));
    };
    canvas.addEventListener('pointerup', (event) => release(event, true), { signal });
    canvas.addEventListener('pointercancel', (event) => release(event, false), { signal });
    canvas.addEventListener('lostpointercapture', (event) => release(event, false), { signal });
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      const factor = Math.min(2, Math.max(0.5, Math.exp(-event.deltaY * 0.0015)));
      this.zoomBy(factor, this.localPoint(event));
    }, { passive: false, signal });
  }

  private sync(): void {
    if (!this.battle) return;
    const events = this.battle.log.slice(this.lastLogLength);
    this.lastLogLength = this.battle.log.length;
    const { paths, displaced } = consumeTickEvents(events);
    const budget = TICK_MS / (this.playback?.speed ?? 1);
    for (const unit of this.battle.units) {
      let view = this.views.get(unit.id);
      if (!view) {
        if (!unit.alive) continue;
        view = new UnitView(unit);
        this.views.set(unit.id, view);
        this.unitLayer.addChild(view.container);
        const point = hexToPixel(unit);
        this.motions.set(unit.id, new PathMotion(point));
        view.setVisual(point.x, point.y);
        view.flashDisplace('pull');
      }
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
    const visualPhaseKey = `${this.battle.phase}:${this.battle.hell ? 1 : 0}:${this.battle.subPhase}`;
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
    this.hud.update(this.battle, this.playback?.speed ?? 1, this.playback?.paused ?? false);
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
    } else if (event.type === 'ShieldBroken' && event.unitId) {
      const view = this.views.get(event.unitId);
      if (view) this.spawnFloat(view.x, view.y - 48, '破盾反炸!', PALETTE.gold);
    } else if (event.type === 'DebtSettled' && event.targetId) {
      const view = this.views.get(event.targetId);
      if (view) this.spawnFloat(view.x, view.y - 50, '期票清算!', PALETTE.gold);
    } else if (event.type === 'StanceSwitched' && event.unitId) {
      const view = this.views.get(event.unitId);
      const isFury = event.data?.stance === 'fury';
      if (view) this.spawnFloat(view.x, view.y - 52, isFury ? '切·狂怒!' : '切·静谧!', isFury ? 0xb53838 : 0x356d63);
    } else if (event.type === 'DeathLegacy' && event.unitId) {
      const view = this.views.get(event.unitId);
      if (view) this.spawnFloat(view.x, view.y - 50, '遗嘱兑现!', PALETTE.gold);
    } else if (event.type === 'DeathBillDetonated' && event.from) {
      const pt = hexToPixel(event.from);
      this.spawnFloat(pt.x, pt.y - 46, '死账爆裂!', PALETTE.enemy);
    } else if (event.type === 'StatusTriggered' && event.data?.statusId === 'st_cast_tax' && event.unitId) {
      const view = this.views.get(event.unitId);
      if (view) this.spawnFloat(view.x, view.y - 48, '罚单反噬!', PALETTE.enemy);
    } else if (event.type === 'DamageShared' && event.unitId) {
      const view = this.views.get(event.unitId);
      if (view) this.spawnFloat(view.x, view.y - 46, '涓流平摊', 0x4a7c59);
    } else if (event.type === 'StatusTriggered' && event.data?.statusId === 'st_assist_oath' && event.unitId) {
      const view = this.views.get(event.unitId);
      if (view) this.spawnFloat(view.x, view.y - 48, '协战!', PALETTE.gold);
    } else if (event.type === 'StatusTriggered' && event.data?.statusId === 'st_guard_counter' && event.unitId) {
      const view = this.views.get(event.unitId);
      if (view) this.spawnFloat(view.x, view.y - 48, '守护反击!', PALETTE.enemy);
    } else if (event.type === 'StatusTriggered' && event.data?.statusId === 'st_seal_order' && event.unitId) {
      const view = this.views.get(event.unitId);
      if (view) this.spawnFloat(view.x, view.y - 48, '查封反噬!', PALETTE.enemy);
    } else if (event.type === 'TotemPulse' && event.from) {
      const pt = hexToPixel(event.from);
      const radius = Number(event.data?.radius ?? 2);
      const pulled = Number(event.data?.pulled ?? 0);
      this.spawnPulseRing(pt, radius * 44, PALETTE.totem, 520);
      this.spawnFloat(pt.x, pt.y - 44, pulled > 0 ? `磁塔拉扯×${pulled}` : '磁塔脉冲!', PALETTE.totem);
    } else if (event.type === 'ClockAdvanced' && event.unitId) {
      const view = this.views.get(event.unitId);
      if (view) {
        this.spawnPulseRing({ x: view.x, y: view.y }, 46, PALETTE.night, 520);
        this.spawnFloat(view.x, view.y - 54, `催钟 +${event.value ?? 0}拍`, PALETTE.gold);
      }
    } else if (event.type === 'PhaseChanged' && event.data?.phase === 'night') {
      const center = hexToPixel({ col: 4, row: 5 });
      this.spawnFloat(center.x, center.y - 24, '☾ 进入黑夜', PALETTE.night);
    } else if (event.type === 'HellEntered') {
      const center = hexToPixel({ col: 4, row: 5 });
      this.spawnFloat(center.x, center.y - 24, '🔥 进入炼狱', PALETTE.enemy);
    } else if (event.type === 'FatalLinkTriggered' && event.unitId) {
      const victimView = this.views.get(event.unitId);
      if (victimView) {
        const targets = Array.isArray(event.data?.targets) ? event.data.targets : [];
        for (const tid of targets) {
          if (typeof tid !== 'string') continue;
          const targetView = this.views.get(tid);
          if (targetView) this.spawnBeam({ x: victimView.x, y: victimView.y }, { x: targetView.x, y: targetView.y }, 0xa83b84, 3, 460);
        }
        this.spawnFloat(victimView.x, victimView.y - 48, `连坐传导! -${event.value ?? 0}`, 0xa83b84);
      }
    } else if (event.type === 'CharmAttack' && event.unitId) {
      const view = this.views.get(event.unitId);
      const targetView = event.targetId ? this.views.get(event.targetId) : undefined;
      if (view && targetView && targetView !== view) {
        this.spawnBeam({ x: view.x, y: view.y }, { x: targetView.x, y: targetView.y }, 0xd94f8c, 3, 420);
      }
      if (view) this.spawnFloat(view.x, view.y - 48, event.data?.selfBacklash ? '魅惑反噬!' : '魅惑攻友!', 0xd94f8c);
    } else if (event.type === 'ConduitArc' && event.targetId) {
      const pivotId = typeof event.data?.pivotId === 'string' ? event.data.pivotId : event.unitId;
      const pivotView = pivotId ? this.views.get(pivotId) : undefined;
      const targetView = this.views.get(event.targetId);
      if (pivotView && targetView) {
        this.spawnSkillFx('lightning', { x: pivotView.x, y: pivotView.y }, { x: targetView.x, y: targetView.y });
      }
      if (targetView) this.spawnFloat(targetView.x, targetView.y - 46, `导电! -${event.value ?? 0}`, PALETTE.gold);
    } else if (event.type === 'DamageRedirected' && event.unitId && event.targetId) {
      const victimView = this.views.get(event.unitId);
      const guardView = this.views.get(event.targetId);
      if (victimView && guardView) {
        this.spawnBeam({ x: victimView.x, y: victimView.y }, { x: guardView.x, y: guardView.y }, 0x5da9c8, 2.8, 420);
      }
      if (guardView) this.spawnFloat(guardView.x, guardView.y - 48, '援护代承', 0x5da9c8);
    } else if (event.type === 'StatusMounted' && event.data?.category === 'exile' && event.unitId) {
      const view = this.views.get(event.unitId);
      if (view) {
        this.spawnPulseRing({ x: view.x, y: view.y }, 34, 0x7b63c9, 480);
        this.spawnFloat(view.x, view.y - 52, '放逐离场!', 0x7b63c9);
      }
    } else if (event.type === 'ImmuneBlocked' && event.unitId) {
      const view = this.views.get(event.unitId);
      if (view) this.spawnFloat(view.x, view.y - 46, '免控抵挡', 0x5da9c8);
    } else if (event.type === 'BuffStolen' && event.unitId) {
      const view = this.views.get(event.unitId);
      if (view) this.spawnFloat(view.x, view.y - 46, '窃取增益!', PALETTE.gold);
    } else if (event.type === 'DebuffTransferred' && event.unitId) {
      const view = this.views.get(event.unitId);
      if (view) this.spawnFloat(view.x, view.y - 46, '转嫁负面!', 0xa83b84);
    } else if (event.type === 'AtkStolen' && event.unitId) {
      const view = this.views.get(event.unitId);
      if (view) this.spawnFloat(view.x, view.y - 46, `窃攻+${event.value ?? 0}`, PALETTE.gold);
    } else if (event.type === 'WallSlam' && (event.value ?? 0) > 0) {
      const view = event.targetId ? this.views.get(event.targetId) : undefined;
      if (view) {
        this.spawnFloat(view.x, view.y - 48, `壁咚! -${event.value}`, PALETTE.gold);
        view.flashHit();
      }
    } else if (event.type === 'HealApplied' && (event.value ?? 0) > 0) {
      const view = event.targetId ? this.views.get(event.targetId) : undefined;
      if (view) this.spawnFloat(view.x, view.y - 30, `+${event.value}`, PALETTE.heal);
    } else if (event.type === 'UnitSummoned' && event.to) {
      const pt = hexToPixel(event.to);
      this.spawnFloat(pt.x, pt.y - 36, '装配!', PALETTE.gold);
    } else if (event.type === 'SummonDetonated' && event.from) {
      const pt = hexToPixel(event.from);
      this.spawnFloat(pt.x, pt.y - 44, '过载爆破!', PALETTE.enemy);
    } else if (event.type === 'SleepWoken' && event.unitId) {
      const view = this.views.get(event.unitId);
      if (view) this.spawnFloat(view.x, view.y - 44, '惊醒!', PALETTE.gold);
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

  private spawnPulseRing(center: Point, radiusPx: number, color: number, maxLife = 480): void {
    const graphics = new Graphics();
    graphics.circle(center.x, center.y, radiusPx).stroke({ color, width: 3, alpha: 0.85 });
    graphics.circle(center.x, center.y, Math.max(8, radiusPx * 0.55)).stroke({ color, width: 1.8, alpha: 0.48 });
    this.fxLayer.addChild(graphics);
    this.skillEffects.push({ graphics, life: 1, maxLife });
  }

  private spawnBeam(from: Point, to: Point, color: number, width = 3, maxLife = 420): void {
    const graphics = new Graphics();
    graphics.moveTo(from.x, from.y).lineTo(to.x, to.y).stroke({ color, width, alpha: 0.88 });
    graphics.circle(from.x, from.y, 4).fill({ color, alpha: 0.9 });
    graphics.circle(to.x, to.y, 5).fill({ color, alpha: 0.9 });
    this.fxLayer.addChild(graphics);
    this.skillEffects.push({ graphics, life: 1, maxLife });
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
    this.dragHighlight.clear();
    for (const item of this.floats) item.text.destroy();
    this.floats.length = 0;
    for (const item of this.skillEffects) item.graphics.destroy();
    this.skillEffects.length = 0;
  }

  private finish(): void {
    if (this.finished || this.mode !== 'battle' || !this.battle) return;
    this.finished = true;
    this.mode = 'finished';
    closeGameDialog(false);
    this.stopPlayback();
    this.sync();
    for (const unit of this.battle.units) {
      const point = hexToPixel(unit);
      this.motions.get(unit.id)?.snapTo(point);
      const view = this.views.get(unit.id);
      view?.setVisual(point.x, point.y);
      view?.clearFx(true);
    }
    this.clearTransientFx();
    this.hud.setVisible(false);
    if (this.options.showReportPanel !== false) {
      this.reportPanel = new ReportPanel(this.battle, this.abandoned);
      this.host.append(this.reportPanel.element);
    }
    const onEnd = this.onEnd;
    this.onEnd = null;
    onEnd?.(this.battle, this.abandoned);
    if (this.mode === 'finished') {
      this.userMovedCamera = false;
      this.refreshViewport();
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.cancelUnitDrag();
    this.stopPlayback();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.listenerAbort.abort();
    this.pointers.clear();
    this.pointerTravel.clear();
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
