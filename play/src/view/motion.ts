export interface MotionPoint { x: number; y: number }

interface Segment {
  from: MotionPoint;
  to: MotionPoint;
  totalMs: number;
  remainMs: number;
}

export class PathMotion {
  x: number;
  y: number;
  private segments: Segment[] = [];

  constructor(initial: MotionPoint) {
    this.x = initial.x;
    this.y = initial.y;
  }

  enqueue(points: MotionPoint[], budgetMs: number): void {
    let prev: MotionPoint = this.segments.length
      ? this.segments[this.segments.length - 1].to
      : { x: this.x, y: this.y };
    const created: Segment[] = [];
    for (const point of points) {
      const length = Math.hypot(point.x - prev.x, point.y - prev.y);
      if (length < 1e-6) continue;
      created.push({ from: { ...prev }, to: { ...point }, totalMs: length, remainMs: 0 });
      prev = point;
    }
    if (!created.length) return;
    const totalLength = created.reduce((sum, seg) => sum + seg.totalMs, 0);
    const budget = Math.max(1, budgetMs);
    let assigned = 0;
    for (let i = 0; i < created.length; i++) {
      const duration = i === created.length - 1
        ? Math.max(1, budget - assigned)
        : Math.max(1, budget * (created[i].totalMs / totalLength));
      created[i].totalMs = duration;
      created[i].remainMs = duration;
      assigned += duration;
    }
    this.segments.push(...created);
  }

  advance(dtMs: number): MotionPoint {
    let remaining = Math.max(0, dtMs);
    while (remaining > 0 && this.segments.length) {
      const head = this.segments[0];
      const take = Math.min(head.remainMs, remaining);
      head.remainMs -= take;
      remaining -= take;
      const t = head.totalMs > 0 ? 1 - head.remainMs / head.totalMs : 1;
      this.x = head.from.x + (head.to.x - head.from.x) * t;
      this.y = head.from.y + (head.to.y - head.from.y) * t;
      if (head.remainMs <= 1e-6) {
        this.x = head.to.x;
        this.y = head.to.y;
        this.segments.shift();
      }
    }
    return { x: this.x, y: this.y };
  }

  snapTo(point: MotionPoint): void {
    this.segments = [];
    this.x = point.x;
    this.y = point.y;
  }
}
