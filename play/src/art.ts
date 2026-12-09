// 简笔画表现层：扁平色块 + 粗墨描边 + 几何化手绘轮廓。
// 所有绘制程序化，零图片资产；Pixi 只做渲染与插值，不写回逻辑状态。

import { Container, Graphics, Text } from 'pixi.js';
import {
  CHALK, FRIEND, FOE, GOLD, INK, MOSS,
  type Team,
} from './data';
import type { FxEvent } from './sim';

function shape(g: Graphics, pts: number[], color: number, width = 3): void {
  g.poly(pts).fill({ color });
  g.poly(pts).stroke({ width, color: INK });
}

export function drawGround(): Container {
  const c = new Container();
  const grid = new Graphics();
  for (let i = 0; i <= 14; i++) {
    const y = 44 + i * 38;
    grid.moveTo(0, y).lineTo(960, y);
  }
  for (let i = -6; i <= 20; i++) {
    grid.moveTo(i * 72, 0).lineTo(i * 72 - 190, 540);
  }
  grid.stroke({ width: 1, color: INK });
  grid.alpha = 0.075;
  c.addChild(grid);

  const mid = new Graphics();
  mid.moveTo(480, 34).lineTo(480, 516);
  mid.stroke({ width: 2, color: INK });
  mid.alpha = 0.22;
  c.addChild(mid);

  const horizon = new Graphics();
  horizon.moveTo(0, 44).lineTo(960, 44);
  horizon.stroke({ width: 2, color: INK });
  horizon.alpha = 0.3;
  c.addChild(horizon);
  return c;
}

// 单个英雄：可挥砍的嵌套容器 + 血条 + 名字。
export class HeroView {
  readonly root = new Container();
  private readonly body = new Container();
  private readonly arm = new Container();
  private readonly hpG = new Graphics();
  private readonly label: Text;
  private swingT = -1;
  private dead = false;
  private lastHp = -1;
  private lastMax = -1;

  constructor(
    public readonly id: string,
    name: string,
    range: number,
    private readonly team: Team,
  ) {
    const col = team === 0 ? FRIEND : FOE;

    const shadow = new Graphics();
    shadow.ellipse(0, 8, 21, 6).fill({ color: INK });
    shadow.alpha = 0.15;
    this.root.addChild(shadow);

    const legs = new Graphics();
    shape(legs, [-11, 4, -3, 4, -2, 20, -10, 20], col, 2.5);
    shape(legs, [3, 4, 11, 4, 10, 20, 2, 20], col, 2.5);
    this.body.addChild(legs);

    const torso = new Graphics();
    shape(torso, [-14, -20, 14, -20, 11, 7, -11, 7], col, 3);
    this.body.addChild(torso);
    const seam = new Graphics();
    seam.moveTo(-6, -14).lineTo(5, 1);
    seam.stroke({ width: 2, color: INK });
    seam.alpha = 0.45;
    this.body.addChild(seam);

    const head = new Graphics();
    head.circle(0, -34, 12).fill({ color: CHALK });
    head.circle(0, -34, 12).stroke({ width: 3, color: INK });
    head.circle(-4, -34, 1.8).fill({ color: INK });
    head.circle(4, -34, 1.8).fill({ color: INK });
    head.moveTo(-4, -27).lineTo(4, -27);
    head.stroke({ width: 1.5, color: INK });
    this.body.addChild(head);

    const weapon = new Graphics();
    if (range > 200) {
      weapon.moveTo(0, -14).lineTo(3, 18);
      weapon.stroke({ width: 3, color: INK });
      weapon.arc(3, 2, 13, -1.1, 1.1);
      weapon.stroke({ width: 2.5, color: GOLD });
      shape(weapon, [2, -14, 8, -18, 6, -8], CHALK, 2);
    } else {
      weapon.moveTo(0, 0).lineTo(5, 2);
      weapon.stroke({ width: 3, color: INK });
      shape(weapon, [4, -2, 26, -17, 31, -12, 8, 4], CHALK, 2.5);
      shape(weapon, [-3, -4, 4, -6, 5, 3, -2, 5], GOLD, 2);
    }
    this.arm.addChild(weapon);
    this.arm.position.set(10, -13);
    this.arm.rotation = -0.25;
    this.body.addChild(this.arm);

    this.root.addChild(this.body);
    this.root.addChild(this.hpG);

    this.label = new Text({
      text: name,
      style: { fontFamily: 'Kaiti SC, STKaiti, sans-serif', fontSize: 11, fill: INK },
    });
    this.label.anchor.set(0.5, 0);
    this.label.position.set(0, -58);
    this.root.addChild(this.label);
  }

  swing(): void {
    this.swingT = 0;
  }

  update(dtMs: number, vx: number, vy: number, hp: number, maxHp: number, facing: number, depth: number): void {
    this.root.position.set(vx, vy);
    this.root.scale.set(depth);
    this.root.zIndex = Math.round(vy);
    if (hp <= 0) this.dead = true;
    this.root.alpha = this.dead ? 0.24 : 1;

    let squash = 1;
    if (this.swingT >= 0) {
      this.swingT += dtMs;
      const p = Math.min(1, this.swingT / 200);
      const arc = Math.sin(p * Math.PI);
      this.arm.rotation = -1.05 + arc * 2.0;
      squash = 1 - arc * 0.07;
      if (p >= 1) {
        this.swingT = -1;
        this.arm.rotation = -0.25;
      }
    } else {
      this.arm.rotation = -0.25;
    }
    this.body.scale.set(facing, squash);

    if (hp !== this.lastHp || maxHp !== this.lastMax) {
      this.lastHp = hp;
      this.lastMax = maxHp;
      this.hpG.clear();
      this.hpG.rect(-21, -51, 42, 5).fill({ color: CHALK });
      this.hpG.rect(-21, -51, 42, 5).stroke({ width: 1.5, color: INK });
      const w = Math.max(0, Math.round((42 * hp) / maxHp));
      if (w > 0) this.hpG.rect(-21, -51, w, 5).fill({ color: this.team === 0 ? MOSS : FOE });
    }
  }
}

interface FxItem {
  c: Container;
  t: number;
  dur: number;
  tick: (p: number) => void;
}

type Mapper = (x: number, y: number) => [number, number];

// 火墙 / 闪电 / 地刺 / 刀光 / 箭矢 / 护环：全部程序化 Graphics + 补间。
export class FxLayer {
  readonly root = new Container();
  private items: FxItem[] = [];

  get busy(): boolean {
    return this.items.length > 0;
  }

  clear(): void {
    for (const it of this.items) it.c.destroy({ children: true });
    this.items = [];
  }

  spawn(ev: FxEvent, map: Mapper, onMelee: (id: string) => void): void {
    const [tx, ty] = map(ev.tx, ev.ty);
    const [fx, fy] = map(ev.x, ev.y);
    const c = new Container();
    c.position.set(tx, ty);
    let dur = 620;
    let tick: (p: number) => void = () => {};

    if (ev.kind === 'slash') {
      onMelee(ev.fromId);
      const g = new Graphics();
      const pts: number[] = [];
      for (let i = 0; i <= 9; i++) {
        const a = -1.0 + i * 0.22;
        pts.push(Math.cos(a) * 36, Math.sin(a) * 36);
      }
      for (let i = 9; i >= 0; i--) {
        const a = -1.0 + i * 0.22;
        pts.push(Math.cos(a) * 25, Math.sin(a) * 25);
      }
      g.poly(pts).fill({ color: GOLD });
      g.poly(pts).stroke({ width: 2, color: INK });
      c.addChild(g);
      c.rotation = -0.7;
      dur = 320;
      tick = (p) => {
        c.rotation = -0.7 + p * 1.3;
        c.alpha = 1 - p;
        c.scale.set(0.72 + p * 0.55);
      };
    } else if (ev.kind === 'bolt') {
      onMelee(ev.fromId);
      const g = new Graphics();
      g.moveTo(-15, 0).lineTo(9, 0);
      g.stroke({ width: 3, color: INK });
      g.poly([9, -4, 19, 0, 9, 4]).fill({ color: GOLD });
      g.poly([9, -4, 19, 0, 9, 4]).stroke({ width: 1.5, color: INK });
      c.addChild(g);
      c.rotation = Math.atan2(ty - fy, tx - fx);
      dur = 340;
      tick = (p) => {
        c.position.set(fx + (tx - fx) * p, fy + (ty - fy) * p - Math.sin(p * Math.PI) * 14);
      };
    } else if (ev.kind === 'lightning') {
      const outer = new Graphics();
      const inner = new Graphics();
      let s = (ev.id * 2654435761) >>> 0;
      const rnd = () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
      };
      const pts: number[] = [0, -170];
      for (let i = 1; i < 6; i++) pts.push((rnd() - 0.5) * 46, -170 + i * 34);
      pts.push(0, 0);
      for (const g of [outer, inner]) {
        g.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
      }
      outer.stroke({ width: 8, color: INK });
      inner.stroke({ width: 3, color: CHALK });
      c.addChild(outer, inner);
      dur = 620;
      tick = (p) => {
        c.alpha = (Math.floor(p * 7) % 2 === 0 ? 1 : 0.28) * (1 - p * 0.35);
      };
    } else if (ev.kind === 'fire_wall') {
      const burn = new Graphics();
      burn.ellipse(0, 2, 62, 10).fill({ color: INK });
      burn.alpha = 0.18;
      c.addChild(burn);
      const tongues: Graphics[] = [];
      for (let i = 0; i < 7; i++) {
        const t = new Graphics();
        const p2 = [-10, 0, 0, -30, 10, 0, 5, -9, 0, -3, -5, -9];
        t.poly(p2).fill({ color: i % 2 === 0 ? GOLD : FOE });
        t.poly(p2).stroke({ width: 2, color: INK });
        t.position.set(-54 + i * 18, 0);
        c.addChild(t);
        tongues.push(t);
      }
      dur = 1150;
      tick = (p) => {
        tongues.forEach((t, i) => {
          t.scale.y = 0.68 + Math.abs(Math.sin(p * 11 + i * 0.9)) * 0.7;
          t.scale.x = 1 - p * 0.18;
        });
        c.alpha = p < 0.12 ? p / 0.12 : (p > 0.76 ? (1 - p) / 0.24 : 1);
      };
    } else if (ev.kind === 'spikes') {
      const dust = new Graphics();
      dust.ellipse(0, 2, 40, 8).fill({ color: INK });
      dust.alpha = 0.15;
      c.addChild(dust);
      const spikes: Graphics[] = [];
      for (let i = 0; i < 3; i++) {
        const sp = new Graphics();
        const p2 = [-11, 0, 0, -36, 11, 0];
        sp.poly(p2).fill({ color: CHALK });
        sp.poly(p2).stroke({ width: 2.5, color: INK });
        sp.position.set(-27 + i * 27, 0);
        sp.scale.y = 0;
        c.addChild(sp);
        spikes.push(sp);
      }
      dur = 780;
      tick = (p) => {
        spikes.forEach((sp, i) => {
          sp.scale.y = Math.min(1, Math.max(0, (p - i * 0.09) * 4.2));
        });
        c.alpha = 1 - Math.max(0, (p - 0.72) / 0.28);
      };
    } else {
      const g = new Graphics();
      g.circle(0, -16, 26).stroke({ width: 3, color: GOLD });
      c.addChild(g);
      dur = 500;
      tick = (p) => {
        c.scale.set(0.6 + p * 0.6);
        c.alpha = 1 - p;
      };
    }

    const dmg = new Text({
      text: `-${ev.amount}`,
      style: {
        fontFamily: 'Kaiti SC, STKaiti, sans-serif',
        fontSize: 16,
        fontWeight: 'bold',
        fill: ev.team === 0 ? FRIEND : FOE,
      },
    });
    dmg.anchor.set(0.5, 1);
    dmg.position.set(0, -40);
    c.addChild(dmg);
    const baseTick = tick;
    tick = (p) => {
      baseTick(p);
      dmg.position.y = -40 - p * 26;
      dmg.alpha = 1 - p * 0.85;
    };

    this.root.addChild(c);
    this.items.push({ c, t: 0, dur, tick });
  }

  update(dtMs: number): void {
    const alive: FxItem[] = [];
    for (const it of this.items) {
      it.t += dtMs;
      const p = Math.min(1, it.t / it.dur);
      it.tick(p);
      if (p < 1) alive.push(it);
      else it.c.destroy({ children: true });
    }
    this.items = alive;
  }
}
