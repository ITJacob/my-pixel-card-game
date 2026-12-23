import type { BattleEvent, Cell } from '../sim/types.js';

export interface TickMotionSummary {
  paths: Map<string, Cell[]>;
  displaced: Map<string, string>;
}

const sameCell = (a: Cell | undefined, b: Cell): boolean => !!a && a.col === b.col && a.row === b.row;

export function consumeTickEvents(events: BattleEvent[]): TickMotionSummary {
  const paths = new Map<string, Cell[]>();
  const displaced = new Map<string, string>();

  const pushHop = (unitId: string | undefined, from: Cell | undefined, to: Cell | undefined) => {
    if (!unitId || !from || !to) return;
    const list = paths.get(unitId);
    if (!list) {
      paths.set(unitId, [{ ...from }, { ...to }]);
      return;
    }
    const last = list[list.length - 1];
    if (!sameCell(last, from)) list.push({ ...from });
    if (!sameCell(list[list.length - 1], to)) list.push({ ...to });
  };

  for (const event of events) {
    if (event.type === 'UnitMoved') {
      pushHop(event.unitId, event.from, event.to);
    } else if (event.type === 'UnitDisplaced') {
      const dir = typeof event.data?.dir === 'string' ? event.data.dir : 'push';
      if (dir === 'swap') {
        if (event.unitId && event.targetId && event.unitId !== event.targetId) {
          pushHop(event.unitId, event.from, event.to);
          pushHop(event.targetId, event.to, event.from);
          displaced.set(event.unitId, 'swap');
          displaced.set(event.targetId, 'swap');
        }
      } else if (event.cells?.length) {
        let prev = event.from;
        for (const cell of event.cells) {
          pushHop(event.targetId, prev, cell);
          prev = cell;
        }
        if (event.targetId) displaced.set(event.targetId, dir);
      } else {
        pushHop(event.targetId, event.from, event.to);
        if (event.targetId) displaced.set(event.targetId, dir);
      }
    }
  }

  return { paths, displaced };
}
