import { Container, Graphics, Text } from 'pixi.js';
import type { Unit } from '../sim/types.js';
import { FACTION_COLORS, PALETTE } from './palette.js';
import { categoryLabel } from './labels.js';

export class UnitView {
  readonly container = new Container();
  private readonly ring = new Graphics();
  private readonly body = new Graphics();
  private readonly bars = new Graphics();
  private readonly label: Text;
  private readonly hpText: Text;
  private ringLife = 0;
  private currentX = 0;
  private currentY = 0;

  constructor(private unit: Unit) {
    const color = FACTION_COLORS[this.unit.idx % FACTION_COLORS.length];
    this.ring.visible = false;
    this.body.ellipse(0, 16, 22, 8).fill({ color: PALETTE.ink, alpha: 0.18 });
    this.body.circle(0, -2, 19).fill(color).stroke({ color: PALETTE.ink, width: 3 });
    if (this.unit.def.line === 0) {
      this.body.moveTo(-22, 12).lineTo(0, -30).lineTo(22, 12).stroke({ color: PALETTE.ink, width: 4 });
    } else {
      this.body.roundRect(-25, -13, 50, 25, 8).stroke({ color: PALETTE.ink, width: 3 });
    }
    this.body.circle(-6, -5, 2.5).fill(PALETTE.ink);
    this.body.circle(6, -5, 2.5).fill(PALETTE.ink);
    this.body.moveTo(-6, 6).lineTo(6, 6).stroke({ color: PALETTE.ink, width: 2 });
    this.label = new Text({
      text: this.unit.def.name ?? this.unit.def.id,
      style: { fill: PALETTE.ink, fontSize: 11, fontFamily: 'sans-serif', align: 'center' },
    });
    this.label.anchor.set(0.5);
    this.label.y = 27;
    this.hpText = new Text({ text: '', style: { fill: PALETTE.ink, fontSize: 10, fontFamily: 'monospace' } });
    this.hpText.anchor.set(0.5);
    this.hpText.y = -43;
    this.container.addChild(this.ring, this.body, this.bars, this.label, this.hpText);
  }

  update(unit: Unit, castRemain: number): void {
    this.unit = unit;
    this.container.visible = unit.alive;
    this.container.alpha = unit.alive ? 1 : 0;
    this.bars.clear();
    this.bars.roundRect(-25, -37, 50, 5, 2).fill(PALETTE.paperDark);
    this.bars.roundRect(-25, -37, 50 * Math.max(0, unit.hp / unit.maxHp), 5, 2).fill(unit.team === 0 ? PALETTE.ally : PALETTE.enemy);
    this.bars.roundRect(-25, 39, 50, 3, 1).fill(PALETTE.paperDark);
    this.bars.roundRect(-25, 39, 50 * Math.min(1, unit.gauge / 75), 3, 1).fill(PALETTE.gold);
    unit.statuses.slice(0, 5).forEach((status, index) => {
      this.bars.circle(-20 + index * 10, -51, 4).fill(status.category === 'breach' ? PALETTE.gold : PALETTE.night);
      this.bars.circle(-20 + index * 10, -51, 1.5).fill(PALETTE.white);
    });
    if (castRemain > 0) {
      this.bars.roundRect(-25, -62, 50 * Math.min(1, castRemain / 2), 4, 2).fill(PALETTE.night);
    }
    const totals = new Map<string, number>();
    for (const status of unit.statuses) {
      if (status.remain <= 0) continue;
      totals.set(status.category, (totals.get(status.category) ?? 0) + status.stacks);
    }
    const entries = [...totals.entries()];
    const statusText = entries.slice(0, 4).map(([category, stacks]) => `${categoryLabel(category)}×${stacks}`).join(' ');
    this.hpText.text = `${Math.ceil(unit.hp)}${statusText ? ` · ${statusText}${entries.length > 4 ? ' …' : ''}` : ''}`;
  }

  flashDisplace(dir: string): void {
    const color = dir === 'swap' ? PALETTE.night : dir === 'pull' ? PALETTE.ally : PALETTE.gold;
    this.ringLife = 1;
    this.ring.clear();
    this.ring.circle(0, 2, 31).stroke({ color, width: 3.5 });
    this.ring.alpha = 0.9;
    this.ring.visible = true;
  }

  tickFx(dtMs: number): void {
    if (this.ringLife <= 0) return;
    this.ringLife = Math.max(0, this.ringLife - Math.max(0, dtMs) / 650);
    this.ring.alpha = this.ringLife * 0.9;
    this.ring.visible = this.ringLife > 0;
  }

  clearFx(): void {
    this.ringLife = 0;
    this.ring.visible = false;
  }

  setVisual(x: number, y: number): void {
    this.currentX = x;
    this.currentY = y;
    this.container.position.set(x, y);
    const scale = 0.9 + Math.min(12, Math.max(0, y) / 600) * 0.16;
    this.container.scale.set(scale);
    this.container.zIndex = 10 + y;
  }

  get x(): number { return this.currentX; }
  get y(): number { return this.currentY; }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}
