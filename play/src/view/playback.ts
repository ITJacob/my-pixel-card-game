import { runToEnd, step } from '../sim/battle.js';
import { TICK_MS } from '../sim/constants.js';
import type { Battle } from '../sim/types.js';

export class BattlePlayback {
  speed: 1 | 2 | 4 = 1;
  paused = false;
  private accumulator = 0;
  private previousTime = 0;
  private frame = 0;

  constructor(
    readonly battle: Battle,
    private readonly onStep: () => void,
    private readonly onFrame: (dtMs: number) => void,
    private readonly onEnd: () => void,
  ) {}

  start(): void {
    this.previousTime = performance.now();
    const tick = (time: number) => {
      const elapsed = Math.min(250, Math.max(0, time - this.previousTime));
      this.previousTime = time;
      if (!this.paused && !this.battle.ended) {
        this.accumulator += elapsed * this.speed;
        while (this.accumulator >= TICK_MS && !this.battle.ended) {
          this.accumulator -= TICK_MS;
          step(this.battle);
          this.onStep();
        }
      }
      if (!this.paused) this.onFrame(elapsed);
      if (this.battle.ended) {
        this.onEnd();
        return;
      }
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  setSpeed(speed: 1 | 2 | 4): void {
    this.speed = speed;
  }

  togglePause(): void {
    this.paused = !this.paused;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  skip(): void {
    cancelAnimationFrame(this.frame);
    runToEnd(this.battle);
    this.onStep();
    this.onFrame(0);
    this.onEnd();
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
  }
}
