import test from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, step } from '../../.test-dist/sim/battle.js';
import { MVP_HEROES } from '../../.test-dist/sim/content/index.js';
import { mvpSetup, F2, F7, MIX_A, MIX_B } from '../../.test-dist/sim/content/fixtures.js';
import { consumeTickEvents } from '../../.test-dist/view/trajectory.js';
import { PathMotion } from '../../.test-dist/view/motion.js';

function assertExactReplay(setup, seed) {
  const battle = createBattle(seed, setup);
  const positions = new Map(battle.units.map((u) => [u.id, { col: u.col, row: u.row }]));
  let prevLogLength = battle.log.length;
  let multiHopTicks = 0;
  let sawDisplacement = false;

  while (!battle.ended) {
    step(battle);
    const events = battle.log.slice(prevLogLength);
    prevLogLength = battle.log.length;
    const { paths, displaced } = consumeTickEvents(events);

    for (const unit of battle.units) {
      const path = paths.get(unit.id);
      const prev = positions.get(unit.id);
      if (path) {
        assert.deepEqual(path[0], prev, `path start mismatch for ${unit.id} at tick ${battle.tick}`);
        assert.deepEqual(path[path.length - 1], { col: unit.col, row: unit.row }, `path end mismatch for ${unit.id} at tick ${battle.tick}`);
        if (path.length > 2) multiHopTicks++;
      }
      positions.set(unit.id, { col: unit.col, row: unit.row });
    }

    for (const event of events) {
      if (event.type !== 'UnitDisplaced') continue;
      sawDisplacement = true;
      assert.ok(displaced.has(event.targetId), `missing displaced target at tick ${battle.tick}`);
      if (event.data?.dir === 'swap') assert.ok(displaced.has(event.unitId), 'swap must mark caster too');
    }
  }
  assert.ok(sawDisplacement, 'fixture should produce displacements');
  return multiHopTicks;
}

test('tick event replay reconstructs exact per-unit positions on battles with push/pull/swap', () => {
  for (const setup of [mvpSetup(MIX_A, F2), mvpSetup(F2, F7), mvpSetup(MIX_A, MIX_B)]) {
    assertExactReplay(setup, 12345);
  }
  const baseHero = MVP_HEROES.h04A;
  const passiveTalent = { ...baseHero.talent, id: 'traj_passive_talent', cost: 99, when: { type: 'chance' } };
  const pushTwo = {
    id: 'test_traj_push_two', name: '测试双格推击', band: 2, cd: 2, cost: 0, castTime: 0, shape: 'single',
    target: { side: 'enemy', pick: 'stable', limit: 1 }, when: { type: 'always_in_range' },
    effects: [{ type: 'displace', dir: 'push', n: 2 }],
  };
  const multiSetup = {
    teams: [
      [{ hero: { ...baseHero, range: 12, talent: passiveTalent }, col: 4, row: 9, line: 0, talent: passiveTalent, skills: [pushTwo] }],
      [{ hero: { ...baseHero, hp: 50000, atk: 0, talent: passiveTalent }, col: 4, row: 4, line: 0, talent: passiveTalent, skills: [] }],
    ],
  };
  assert.ok(assertExactReplay(multiSetup, 12345) > 0, 'fixture should produce multi-hop ticks');
});

test('consumeTickEvents emits both participants of a swap in their own directions', () => {
  const events = [
    { type: 'UnitDisplaced', tick: 1, unitId: 'A', targetId: 'B', from: { col: 2, row: 6 }, to: { col: 4, row: 4 }, data: { dir: 'swap' } },
  ];
  const { paths, displaced } = consumeTickEvents(events);
  assert.deepEqual(paths.get('A'), [{ col: 2, row: 6 }, { col: 4, row: 4 }]);
  assert.deepEqual(paths.get('B'), [{ col: 4, row: 4 }, { col: 2, row: 6 }]);
  assert.equal(displaced.get('A'), 'swap');
  assert.equal(displaced.get('B'), 'swap');
});

test('PathMotion follows polyline waypoints at uniform speed and lands exactly on budget', () => {
  const motion = new PathMotion({ x: 0, y: 0 });
  motion.enqueue([{ x: 100, y: 0 }, { x: 100, y: 100 }, { x: 200, y: 100 }], 200);

  const p1 = motion.advance(50);
  assert.ok(Math.abs(p1.x - 75) < 1e-6 && Math.abs(p1.y) < 1e-6, `p1=${JSON.stringify(p1)}`);

  const p2 = motion.advance(50);
  assert.ok(Math.abs(p2.x - 100) < 1e-6 && Math.abs(p2.y - 50) < 1e-6, `p2=${JSON.stringify(p2)}`);

  for (const dt of [13, 37, 50]) motion.advance(dt);
  assert.equal(motion.x, 200);
  assert.equal(motion.y, 100);

  const still = motion.advance(16);
  assert.deepEqual(still, { x: 200, y: 100 });

  motion.enqueue([{ x: 999, y: 999 }], 200);
  motion.snapTo({ x: 5, y: 6 });
  assert.deepEqual(motion.advance(50), { x: 5, y: 6 });
});

test('PathMotion appends consecutive tick batches without teleporting', () => {
  const motion = new PathMotion({ x: 0, y: 0 });
  motion.enqueue([{ x: 100, y: 0 }], 200);
  motion.advance(50);
  assert.ok(Math.abs(motion.x - 25) < 1e-6);
  motion.enqueue([{ x: 100, y: 100 }], 200);
  motion.advance(350);
  assert.equal(motion.x, 100);
  assert.equal(motion.y, 100);
});
