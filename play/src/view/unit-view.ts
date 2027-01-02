import { Container, Graphics, Text } from 'pixi.js';
import { TALENT_SLOT } from '../sim/constants.js';
import type { Unit } from '../sim/types.js';
import { MORPH_COLOR, PALETTE } from './palette.js';
import { categoryLabel } from './labels.js';
import { unitVisualProfile, type UnitShapeKind as ShapeKind } from './appearance.js';

function polygonPoints(sides: number, radius: number, rotation = -Math.PI / 2): number[] {
  const points: number[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = rotation + (Math.PI * 2 * i) / sides;
    points.push(Math.cos(angle) * radius, Math.sin(angle) * radius - 2);
  }
  return points;
}

function starPoints(spikes = 5, outerR = 23, innerR = 11, rotation = -Math.PI / 2): number[] {
  const points: number[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = rotation + (Math.PI * i) / spikes;
    points.push(Math.cos(angle) * r, Math.sin(angle) * r - 2);
  }
  return points;
}

function chevronPoints(): number[] {
  return [0, -23, 21, 9, 8, 5, 0, 17, -8, 5, -21, 9];
}

function crossPoints(): number[] {
  return [-7, -21, 7, -21, 7, -9, 19, -9, 19, 5, 7, 5, 7, 17, -7, 17, -7, 5, -19, 5, -19, -9, -7, -9];
}

function kitePoints(): number[] {
  return [0, -23, 17, -4, 0, 21, -17, -4];
}

function hourglassPoints(): number[] {
  return [-16, -18, 16, -18, 6, -2, 16, 16, -16, 16, -6, -2];
}

function crescentPoints(): number[] {
  return [4, -22, 16, -14, 18, -2, 14, 12, 2, 19, -8, 14, 4, 8, 6, -2, 2, -12, -8, -16];
}

function beastPoints(): number[] {
  return starPoints(8, 25, 16, -Math.PI / 8);
}

function gearPoints(): number[] {
  const points: number[] = [];
  const teeth = 8;
  for (let i = 0; i < teeth * 2; i++) {
    const r = i % 2 === 0 ? 22 : 15;
    const angle = -Math.PI / 2 + (Math.PI * i) / teeth;
    points.push(Math.cos(angle) * r, Math.sin(angle) * r - 2);
  }
  return points;
}

function bastionPoints(): number[] {
  return [
    -19, -20, -11, -20, -11, -13, -5, -13, -5, -20, 5, -20, 5, -13, 11, -13, 11, -20, 19, -20,
    21, 14, -21, 14,
  ];
}

function scalesPoints(): number[] {
  return [
    0, -21, 19, -11, 12, 4, 5, -7, 4, 10, 13, 16, -13, 16, -4, 10, -5, -7, -12, 4, -19, -11,
  ];
}

function stagePoints(): number[] {
  return [
    -21, -8, -12, -19, 0, -22, 12, -19, 21, -8, 17, 13, 8, 17, -8, 17, -17, 13,
  ];
}

function lanternPoints(): number[] {
  return [
    -7, -21, 7, -21, 10, -14, 17, -3, 12, 11, 8, 17, -8, 17, -12, 11, -17, -3, -10, -14,
  ];
}

function ledgerPoints(): number[] {
  return [
    -17, -19, 13, -19, 19, -12, 19, 17, -17, 17,
  ];
}

function pillarPoints(): number[] {
  return [
    -14, -18, 0, -23, 14, -18, 11, -13, 11, 10, 17, 15, 17, 19, -17, 19, -17, 15, -11, 10, -11, -13,
  ];
}

function sealPoints(): number[] {
  const pts: number[] = [];
  const teeth = 10;
  for (let i = 0; i < teeth * 2; i++) {
    const r = i % 2 === 0 ? 21 : 17;
    const angle = -Math.PI / 2 + (Math.PI * i) / teeth;
    pts.push(Math.cos(angle) * r, Math.sin(angle) * r - 2);
  }
  return pts;
}

function bellPoints(): number[] {
  return [
    -5, -21, 5, -21, 10, -14, 13, 2, 20, 13, 7, 13, 4, 19, -4, 19, -7, 13, -20, 13, -13, 2, -10, -14,
  ];
}

function arrowPoints(): number[] {
  return [
    0, -23, 18, -3, 7, -3, 7, 19, 0, 13, -7, 19, -7, -3, -18, -3,
  ];
}

function fangPoints(): number[] {
  return [
    -19, -20, -8, -10, 0, -19, 8, -10, 19, -20, 17, 4, 9, 19, 0, 8, -9, 19, -17, 4,
  ];
}

function portalPoints(): number[] {
  return [
    0, -23, 7, -9, 22, -2, 7, 5, 0, 19, -7, 5, -22, -2, -7, -9,
  ];
}

function bladePoints(): number[] {
  return [
    0, -24, 6, -12, 6, 4, 15, 4, 15, 10, 5, 10, 5, 19, -5, 19, -5, 10, -15, 10, -15, 4, -6, 4, -6, -12,
  ];
}

function gavelPoints(): number[] {
  return [
    -18, -20, 18, -20, 18, -5, 5, -5, 5, 18, -5, 18, -5, -5, -18, -5,
  ];
}

function maskPoints(): number[] {
  return [
    0, -14, 12, -20, 22, -6, 17, 10, 0, 20, -17, 10, -22, -6, -12, -20,
  ];
}

function vialPoints(): number[] {
  return [
    -7, -21, 7, -21, 7, -11, 17, 1, 15, 16, 8, 20, -8, 20, -15, 16, -17, 1, -7, -11,
  ];
}

function linkPoints(): number[] {
  return [
    0, -21, 16, -14, 16, -4, 7, 0, 16, 4, 16, 14, 0, 21, -16, 14, -16, 4, -7, 0, -16, -4, -16, -14,
  ];
}

function prismPoints(): number[] {
  return [
    0, -23, 15, -7, 11, 15, 0, 22, -11, 15, -15, -7,
  ];
}

function coilPoints(): number[] {
  return [
    -6, -22, 6, -22, 16, -12, 10, -4, 18, 4, 12, 12, 18, 20, -18, 20, -12, 12, -18, 4, -10, -4, -16, -12,
  ];
}

function chimePoints(): number[] {
  return [
    0, -23, 7, -18, 12, -5, 19, 12, 6, 15, 0, 23, -6, 15, -19, 12, -12, -5, -7, -18,
  ];
}

function dicePoints(): number[] {
  return [
    -11, -21, -4, -17, 4, -17, 11, -21, 20, -12, 16, -5, 16, 3, 20, 10,
    11, 19, 4, 15, -4, 15, -11, 19, -20, 10, -16, 3, -16, -5, -20, -12,
  ];
}

export class UnitView {
  readonly container = new Container();
  private readonly ring = new Graphics();
  private readonly selectionRing = new Graphics();
  private readonly body = new Graphics();
  private readonly bars = new Graphics();
  private readonly label: Text;
  private readonly hpText: Text;
  private readonly resourceText: Text;
  private readonly statusText: Text;
  private readonly castText: Text;
  private readonly baseColor: number;
  private readonly baseShape: ShapeKind;
  private morphed = false;
  private ringLife = 0;
  private deathLife = 0;
  private deathStarted = false;
  private currentX = 0;
  private currentY = 0;
  private baseScale = 1;
  private previewMode = false;

  constructor(private unit: Unit) {
    const { color, shape } = unitVisualProfile(unit.def.id, unit.team, unit.idx);
    this.baseColor = color;
    this.baseShape = shape;
    this.ring.visible = false;
    this.selectionRing.circle(0, 1, 29).fill({ color: PALETTE.gold, alpha: 0.16 }).stroke({ color: PALETTE.gold, width: 3 });
    this.selectionRing.visible = false;
    this.drawBody(false);

    this.label = new Text({
      text: this.unit.def.name ?? '单位',
      style: { fill: PALETTE.ink, fontSize: 11, fontFamily: 'sans-serif', align: 'center' },
    });
    this.label.anchor.set(0.5);
    this.label.y = 25;
    this.hpText = new Text({ text: '', style: { fill: PALETTE.ink, fontSize: 10, fontFamily: 'monospace' } });
    this.hpText.anchor.set(0.5);
    this.hpText.y = -46;
    this.castText = new Text({ text: '', style: { fill: PALETTE.night, fontSize: 9, fontFamily: 'sans-serif' } });
    this.castText.anchor.set(0.5);
    this.castText.y = -59;
    this.resourceText = new Text({ text: '', style: { fill: PALETTE.ink, fontSize: 9, fontFamily: 'sans-serif' } });
    this.resourceText.anchor.set(0.5);
    this.resourceText.y = 38;
    this.statusText = new Text({ text: '', style: { fill: PALETTE.night, fontSize: 8, fontFamily: 'sans-serif' } });
    this.statusText.anchor.set(0.5);
    this.statusText.y = 49;
    this.container.addChild(this.ring, this.selectionRing, this.body, this.bars, this.label, this.hpText, this.castText, this.resourceText, this.statusText);
  }

  private drawBody(morphed: boolean): void {
    this.body.clear();
    const color = morphed ? MORPH_COLOR : this.baseColor;
    const shape = this.baseShape;
    this.body.ellipse(0, 16, morphed ? 26 : 22, morphed ? 9 : 8).fill({ color: PALETTE.ink, alpha: 0.18 });
    if (morphed) {
      this.body.circle(0, -2, 27).stroke({ color: PALETTE.gold, width: 3, alpha: 0.72 });
      const pts = beastPoints();
      this.body.poly(pts).fill(color);
      this.body.poly(pts, true).stroke({ color: PALETTE.ink, width: 3 });
      this.body.scale.set(1.2);
    } else {
      if (shape === 'circle') this.body.circle(0, -2, 19).fill(color);
      else if (shape === 'square') this.body.roundRect(-17, -19, 34, 34, 4).fill(color);
      else if (shape === 'diamond') this.body.poly(polygonPoints(4, 23, -Math.PI / 2)).fill(color);
      else if (shape === 'hex') this.body.poly(polygonPoints(6, 20)).fill(color);
      else if (shape === 'pentagon') this.body.poly(polygonPoints(5, 21)).fill(color);
      else if (shape === 'downTriangle') this.body.poly(polygonPoints(3, 23, Math.PI / 2)).fill(color);
      else if (shape === 'star') this.body.poly(starPoints(5, 23, 11)).fill(color);
      else if (shape === 'chevron') this.body.poly(chevronPoints()).fill(color);
      else if (shape === 'cross') this.body.poly(crossPoints()).fill(color);
      else if (shape === 'octa') this.body.poly(polygonPoints(8, 20, Math.PI / 8)).fill(color);
      else if (shape === 'kite') this.body.poly(kitePoints()).fill(color);
      else if (shape === 'hourglass') this.body.poly(hourglassPoints()).fill(color);
      else if (shape === 'crescent') this.body.poly(crescentPoints()).fill(color);
      else if (shape === 'gear') this.body.poly(gearPoints()).fill(color);
      else if (shape === 'bastion') this.body.poly(bastionPoints()).fill(color);
      else if (shape === 'scales') this.body.poly(scalesPoints()).fill(color);
      else if (shape === 'stage') this.body.poly(stagePoints()).fill(color);
      else if (shape === 'lantern') this.body.poly(lanternPoints()).fill(color);
      else if (shape === 'ledger') this.body.poly(ledgerPoints()).fill(color);
      else if (shape === 'pillar') this.body.poly(pillarPoints()).fill(color);
      else if (shape === 'seal') this.body.poly(sealPoints()).fill(color);
      else if (shape === 'bell') this.body.poly(bellPoints()).fill(color);
      else if (shape === 'arrow') this.body.poly(arrowPoints()).fill(color);
      else if (shape === 'fang') this.body.poly(fangPoints()).fill(color);
      else if (shape === 'portal') this.body.poly(portalPoints()).fill(color);
      else if (shape === 'blade') this.body.poly(bladePoints()).fill(color);
      else if (shape === 'gavel') this.body.poly(gavelPoints()).fill(color);
      else if (shape === 'mask') this.body.poly(maskPoints()).fill(color);
      else if (shape === 'vial') this.body.poly(vialPoints()).fill(color);
      else if (shape === 'link') this.body.poly(linkPoints()).fill(color);
      else if (shape === 'prism') this.body.poly(prismPoints()).fill(color);
      else if (shape === 'coil') this.body.poly(coilPoints()).fill(color);
      else if (shape === 'chime') this.body.poly(chimePoints()).fill(color);
      else if (shape === 'dice') this.body.poly(dicePoints()).fill(color);
      else this.body.poly([-17, -18, 17, -18, 19, 2, 0, 20, -19, 2]).fill(color);
      this.body.poly(this.shapeOutline(shape), true).stroke({ color: PALETTE.ink, width: 3 });
      this.body.scale.set(this.unit.isSummon ? 0.78 : 1);
    }

    if (this.unit.def.line === 0) {
      this.body.moveTo(-21, 12).lineTo(0, -27).lineTo(21, 12).stroke({ color: PALETTE.ink, width: 2.5, alpha: 0.55 });
    } else {
      this.body.roundRect(-24, -13, 48, 24, 7).stroke({ color: PALETTE.ink, width: 2, alpha: 0.5 });
    }
    this.body.circle(-6, -5, 2.5).fill(PALETTE.ink);
    this.body.circle(6, -5, 2.5).fill(PALETTE.ink);
    this.body.moveTo(-6, 6).lineTo(6, 6).stroke({ color: PALETTE.ink, width: 2 });
  }

  private shapeOutline(shape: ShapeKind): number[] {
    if (shape === 'circle') return polygonPoints(24, 19);
    if (shape === 'square') return [-17, -19, 17, -19, 17, 15, -17, 15];
    if (shape === 'diamond') return polygonPoints(4, 23, -Math.PI / 2);
    if (shape === 'hex') return polygonPoints(6, 20);
    if (shape === 'pentagon') return polygonPoints(5, 21);
    if (shape === 'downTriangle') return polygonPoints(3, 23, Math.PI / 2);
    if (shape === 'star') return starPoints(5, 23, 11);
    if (shape === 'chevron') return chevronPoints();
    if (shape === 'cross') return crossPoints();
    if (shape === 'octa') return polygonPoints(8, 20, Math.PI / 8);
    if (shape === 'kite') return kitePoints();
    if (shape === 'hourglass') return hourglassPoints();
    if (shape === 'crescent') return crescentPoints();
    if (shape === 'gear') return gearPoints();
    if (shape === 'bastion') return bastionPoints();
    if (shape === 'scales') return scalesPoints();
    if (shape === 'stage') return stagePoints();
    if (shape === 'lantern') return lanternPoints();
    if (shape === 'ledger') return ledgerPoints();
    if (shape === 'pillar') return pillarPoints();
    if (shape === 'seal') return sealPoints();
    if (shape === 'bell') return bellPoints();
    if (shape === 'arrow') return arrowPoints();
    if (shape === 'fang') return fangPoints();
    if (shape === 'portal') return portalPoints();
    if (shape === 'blade') return bladePoints();
    if (shape === 'gavel') return gavelPoints();
    if (shape === 'mask') return maskPoints();
    if (shape === 'vial') return vialPoints();
    if (shape === 'link') return linkPoints();
    if (shape === 'prism') return prismPoints();
    if (shape === 'coil') return coilPoints();
    if (shape === 'chime') return chimePoints();
    if (shape === 'dice') return dicePoints();
    return [-17, -18, 17, -18, 19, 2, 0, 20, -19, 2];
  }

  update(unit: Unit, castRemain: number, castSlot = -1, castSkillName = ''): void {
    this.unit = unit;
    const nextMorphed = !this.previewMode && unit.alive && unit.statuses.some((s) => s.remain > 0 && s.category === 'morph');
    if (nextMorphed !== this.morphed) {
      this.morphed = nextMorphed;
      this.drawBody(nextMorphed);
      if (nextMorphed) this.spawnRing(PALETTE.gold);
    }
    const exiled = !this.previewMode && unit.alive && unit.statuses.some((s) => s.remain > 0 && s.category === 'exile');
    const charmed = !this.previewMode && unit.alive && unit.statuses.some((s) => s.remain > 0 && s.category === 'charm');
    const fatalLinked = !this.previewMode && unit.alive && unit.statuses.some((s) => s.remain > 0 && s.category === 'fatal_link');
    const undying = !this.previewMode && unit.alive && unit.statuses.some((s) => s.remain > 0 && s.category === 'undying');
    if (unit.alive) {
      this.container.visible = true;
      this.container.alpha = exiled ? 0.38 : 1;
      this.deathLife = 0;
      this.deathStarted = false;
    } else if (!this.deathStarted) {
      this.deathStarted = true;
      this.deathLife = 1;
      this.container.visible = true;
      this.spawnRing(PALETTE.ink);
    }
    this.bars.clear();
    if (this.previewMode) {
      this.castText.text = '';
      this.resourceText.text = '';
      this.statusText.text = '';
      this.bars.roundRect(-25, -37, 50, 5, 2).fill(PALETTE.paperDark);
      this.bars.roundRect(-25, -37, 50 * Math.max(0, unit.hp / unit.maxHp), 5, 2).fill(unit.team === 0 ? PALETTE.ally : PALETTE.enemy);
      this.hpText.text = `${Math.ceil(unit.hp)}`;
      return;
    }
    if (!unit.alive) {
      this.castText.text = '';
      this.hpText.text = '';
      this.resourceText.text = '';
      this.statusText.text = '';
      return;
    }
    const shieldTotal = unit.shields.reduce((sum, sh) => sum + (sh.remain > 0 ? sh.amount : 0), 0);
    this.bars.roundRect(-25, -37, 50, 5, 2).fill(PALETTE.paperDark);
    this.bars.roundRect(-25, -37, 50 * Math.max(0, unit.hp / unit.maxHp), 5, 2).fill(unit.team === 0 ? PALETTE.ally : PALETTE.enemy);
    if (shieldTotal > 0) {
      this.bars.roundRect(-25, -42, 50 * Math.min(1, shieldTotal / unit.maxHp), 3.5, 1.5).fill(0x5da9c8);
    }
    if (undying) {
      this.bars.roundRect(-26, -38, 52, 7, 2.5).stroke({ color: 0xfff2a6, width: 1.8 });
    }
    if (fatalLinked) {
      this.bars.circle(0, -2, 23).stroke({ color: 0xa83b84, width: 2, alpha: 0.78 });
    }
    if (charmed) {
      this.bars.circle(0, -2, 26).stroke({ color: 0xd94f8c, width: 2.6, alpha: 0.88 });
    }
    if (exiled) {
      this.bars.poly([0, -30, 28, -2, 0, 26, -28, -2], true).stroke({ color: 0x7b63c9, width: 2.5, alpha: 0.9 });
    }
    this.bars.roundRect(-25, 33, 50, 3, 1).fill(PALETTE.paperDark);
    this.bars.roundRect(-25, 33, 50 * Math.min(1, unit.gauge / 75), 3, 1).fill(PALETTE.gold);

    if (castRemain > 0) {
      this.bars.roundRect(-25, -64, 50 * Math.min(1, castRemain / 2), 3, 1).fill(PALETTE.night);
      const slotText = castSlot === TALENT_SLOT ? '天赋' : `槽${castSlot + 1}`;
      this.castText.text = `吟唱${castSkillName ? `「${castSkillName}」` : ''} ${slotText} · 剩${castRemain}拍`;
    } else if (exiled) {
      this.castText.text = '放逐离场';
    } else {
      this.castText.text = '';
    }

    const totals = new Map<string, { stacks: number; remain: number }>();
    for (const status of unit.statuses) {
      if (status.remain <= 0) continue;
      const current = totals.get(status.category);
      totals.set(status.category, current
        ? { stacks: current.stacks + status.stacks, remain: Math.max(current.remain, status.remain) }
        : { stacks: status.stacks, remain: status.remain });
    }
    const entries = [...totals.entries()];
    this.statusText.text = entries.slice(0, 3).map(([category, info]) => `${categoryLabel(category)}×${info.stacks}·${info.remain}拍`).join(' ') + (entries.length > 3 ? '…' : '');
    this.hpText.text = shieldTotal > 0 ? `${Math.ceil(unit.hp)}+${Math.ceil(shieldTotal)}` : `${Math.ceil(unit.hp)}`;
    const cds = [unit.talentCd, ...unit.cd].filter((value) => value > 0).slice(0, 2);
    const cadenceNote = unit.talent.id === 't13A' || unit.cadence > 0 ? ` · 拍${unit.cadence}` : '';
    this.resourceText.text = `能 ${unit.energy} · 冷 ${cds.length ? cds.join('/') : '就绪'}${cadenceNote}`;
  }

  private spawnRing(color: number): void {
    this.ringLife = 1;
    this.ring.clear();
    this.ring.circle(0, 2, 31).stroke({ color, width: 3.5 });
    this.ring.alpha = 0.9;
    this.ring.visible = true;
  }

  flashDisplace(dir: string): void {
    const color = dir === 'swap' ? PALETTE.night : dir === 'pull' ? PALETTE.ally : PALETTE.gold;
    this.spawnRing(color);
  }

  flashCast(kind: 'done' | 'void'): void {
    this.spawnRing(kind === 'done' ? PALETTE.ally : PALETTE.enemy);
  }

  flashHit(): void {
    this.spawnRing(PALETTE.enemy);
  }

  tickFx(dtMs: number): void {
    if (this.deathLife > 0) {
      this.deathLife = Math.max(0, this.deathLife - Math.max(0, dtMs) / 480);
      this.container.alpha = this.deathLife;
      if (this.deathLife <= 0) this.container.visible = false;
    }
    if (this.ringLife > 0) {
      this.ringLife = Math.max(0, this.ringLife - Math.max(0, dtMs) / 520);
      this.ring.alpha = this.ringLife * 0.9;
      this.ring.visible = this.ringLife > 0;
    }
  }

  clearFx(final = false): void {
    this.ringLife = 0;
    this.ring.visible = false;
    this.deathLife = 0;
    if (final && !this.unit.alive) {
      this.deathStarted = true;
      this.container.visible = false;
      this.container.alpha = 0;
    } else if (this.unit.alive) {
      this.container.alpha = 1;
      this.container.visible = true;
    }
  }

  setPreviewMode(preview: boolean): void {
    this.previewMode = preview;
  }

  setSelected(selected: boolean): void {
    this.selectionRing.visible = selected;
  }

  setVisual(x: number, y: number): void {
    this.currentX = x;
    this.currentY = y;
    this.container.position.set(x, y);
    this.baseScale = 0.9 + Math.min(12, Math.max(0, y) / 600) * 0.16;
    this.container.scale.set(this.baseScale);
    this.container.zIndex = 10 + y;
  }

  get x(): number { return this.currentX; }
  get y(): number { return this.currentY; }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}
