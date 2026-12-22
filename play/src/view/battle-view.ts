import { Application, Container } from 'pixi.js';
import type { Battle } from '../sim/types.js';
import { HexBoard } from './board.js';
import { hexToPixel } from './coordinates.js';
import { BattleHud } from './hud.js';
import { PALETTE } from './palette.js';
import { BattlePlayback } from './playback.js';
import { ReportPanel } from './report-panel.js';
import { UnitView } from './unit-view.js';

interface Point { x: number; y: number }

export class BattleView {
  private readonly app = new Application();
  private readonly world = new Container();
  private readonly board = new HexBoard();
  private readonly views = new Map<string, UnitView>();
  private readonly playback: BattlePlayback;
  private readonly hud: BattleHud;
  private from = new Map<string, Point>();
  private to = new Map<string, Point>();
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
    });
    this.playback = new BattlePlayback(battle, () => this.sync(), (alpha) => this.interpolate(alpha), () => this.finish());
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
    this.host.append(this.app.canvas, this.hud.element);
    this.world.sortableChildren = true;
    this.world.addChild(this.board.container);
    this.app.stage.addChild(this.world);
    for (const unit of this.battle.units) {
      const view = new UnitView(unit);
      this.views.set(unit.id, view);
      this.world.addChild(view.container);
      const point = hexToPixel(unit);
      this.from.set(unit.id, point);
      this.to.set(unit.id, point);
    }
    this.sync();
    this.interpolate(1);
    this.playback.start();
  }

  private sync(): void {
    this.from = new Map(this.to);
    this.to = new Map(this.battle.units.map((unit) => [unit.id, hexToPixel(unit)]));
    for (const unit of this.battle.units) {
      const cast = this.battle.casts.find((item) => item.unitId === unit.id);
      this.views.get(unit.id)?.update(unit, cast?.remain ?? 0);
    }
    this.board.update(this.battle);
    this.hud.update(this.battle, this.playback.speed, this.playback.paused);
  }

  private interpolate(alpha: number): void {
    for (const [id, view] of this.views) {
      const from = this.from.get(id) ?? this.to.get(id);
      const to = this.to.get(id);
      if (!from || !to) continue;
      view.setVisual(from.x + (to.x - from.x) * alpha, from.y + (to.y - from.y) * alpha);
    }
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    this.sync();
    this.interpolate(1);
    this.host.append(new ReportPanel(this.battle, this.abandoned).element);
    this.onEnd(this.battle);
  }

  destroy(): void {
    this.playback.destroy();
    this.hud.element.remove();
    this.app.destroy(true, { children: true });
  }
}
