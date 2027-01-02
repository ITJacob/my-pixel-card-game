import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_SKILLS, BASE_HEROES, GAUGE, SKILL_BY_ID, STATUS_BY_ID, STATUS_LIST, describeSkill,
  createBattle, mvpSetup, step,
} from '../../.test-dist/sim/index.js';
import { dealDamage } from '../../.test-dist/sim/effects.js';
import { mountStatus } from '../../.test-dist/sim/statuses.js';
import { flushTriggers } from '../../.test-dist/sim/effects.js';

const EFFECT_TYPES = new Set([
  'damage', 'displace', 'hex_zone', 'mark', 'mount_status',
  'gauge_shift', 'heal', 'shield', 'reflect_dmg', 'detonate_category',
  'spread_status', 'amplify_stacks', 'self_damage', 'cadence_shift', 'leap',
  'cleanse', 'strip', 'summon', 'detonate_summon', 'settle_bank', 'switch_stance',
  'steal_buff', 'transfer_debuff', 'steal_gauge', 'steal_atk', 'advance_clock',
]);

test('catalog assets have unique ids, valid prerequisites, closed effect/band fields and complete describe', () => {
  assert.equal(new Set(ALL_SKILLS.map((skill) => skill.id)).size, ALL_SKILLS.length);
  assert.equal(STATUS_LIST.length, 12);
  assert.equal(new Set(STATUS_LIST.map((status) => status.id)).size, 12);
  for (const skill of ALL_SKILLS) {
    if (skill.prerequisite != null) assert.ok(SKILL_BY_ID.has(skill.prerequisite), `missing prereq ${skill.prerequisite} for ${skill.id}`);
    if (skill.band !== undefined) assert.ok(Number.isInteger(skill.band) && skill.band >= 0 && skill.band <= 4, skill.id);
    assert.ok(Number.isFinite(skill.cd) && skill.cd >= 0 && Number.isFinite(skill.cost) && skill.cost >= 0);
    for (const effect of skill.effects) {
      assert.ok(EFFECT_TYPES.has(effect.type), `${skill.id} unknown effect ${effect.type}`);
      if (effect.target) assert.ok(['enemy', 'ally', 'self'].includes(effect.target.side));
    }
    assert.equal(skill.describe, describeSkill(skill));
    assert.match(skill.describe, skill.passive ? /^被动 · / : /档/);
  }
});

test('createBattle deep-clones and freezes Setup and getSnapshot is detached from battle state', async () => {
  const { getSnapshot } = await import('../../.test-dist/sim/battle.js');
  const setup = mvpSetup([BASE_HEROES[0]], [BASE_HEROES[1]]);
  const originalCol = setup.teams[0][0].col;
  const battle = createBattle(55, setup);
  assert.ok(Object.isFrozen(battle.setup));
  assert.ok(Object.isFrozen(battle.setup.teams[0][0]));
  assert.ok(Object.isFrozen(battle.setup.teams[0][0].hero.talent));
  setup.teams[0][0].col = originalCol + 2;
  assert.equal(battle.units[0].col, originalCol);

  const snap = getSnapshot(battle);
  snap.units[0].hp = 1;
  assert.equal(battle.units[0].hp, battle.units[0].maxHp);
});

test('on_applied trigger honors StatusDef target pick and shape rather than only holder', () => {
  const statusId = 'test_applied_scope';
  const def = {
    id: statusId, category: 'test_apply', duration: 6, maxStacks: 1, stackPolicy: 'refresh',
    trigger: 'on_applied',
    target: { side: 'ally', area: { center: 'target', n: 4 }, pick: 'lowest_hp_percent', limit: 1 },
    shape: 'ring',
    effects: [{ type: 'heal', amount: 12 }],
  };
  STATUS_BY_ID.set(statusId, def);
  try {
    const setup = mvpSetup([BASE_HEROES[0], BASE_HEROES[0], BASE_HEROES[0]], [BASE_HEROES[1]], false);
    setup.teams[0][0] = { ...setup.teams[0][0], col: 4, row: 6 };
    setup.teams[0][1] = { ...setup.teams[0][1], col: 5, row: 6 };
    setup.teams[0][2] = { ...setup.teams[0][2], col: 2, row: 9 };
    const battle = createBattle(61, setup);
    const holder = battle.units.find((u) => u.team === 0 && u.idx === 0);
    const nearAlly = battle.units.find((u) => u.team === 0 && u.idx === 1);
    const farAlly = battle.units.find((u) => u.team === 0 && u.idx === 2);
    for (const unit of [holder, nearAlly, farAlly]) {
      unit.hp = unit.maxHp;
      unit.hpSnapshot = unit.maxHp;
    }
    holder.hp = holder.hpSnapshot = 100;
    nearAlly.hp = nearAlly.hpSnapshot = 100;
    farAlly.hp = farAlly.hpSnapshot = 20;
    mountStatus(battle, holder, statusId);
    assert.ok(battle.pendingTriggers.some((item) => item.kind === 'on_applied' && item.statusId === statusId));
    flushTriggers(battle);
    assert.equal(farAlly.hp, 32, '目标按 lowest_hp_percent 选中血量最低的友方');
    assert.equal(holder.hp, 100, '持有者不因是状态携带者就越过 StatusDef.target 结算');
    assert.equal(nearAlly.hp, 100);
    assert.ok(battle.log.some((event) => event.type === 'StatusTriggered' && event.data?.statusId === statusId));
  } finally {
    STATUS_BY_ID.delete(statusId);
  }
});

test('on_kill and on_opportunity triggers register and settle at tick boundary with StatusExpired event', () => {
  const killId = 'test_on_kill_heal';
  const oppId = 'test_on_opp_gauge';
  STATUS_BY_ID.set(killId, {
    id: killId, category: 'test_kill', duration: 20, maxStacks: 1, stackPolicy: 'refresh',
    trigger: 'on_kill', effects: [{ type: 'heal', amount: 10 }],
  });
  STATUS_BY_ID.set(oppId, {
    id: oppId, category: 'test_opp', duration: 1, maxStacks: 1, stackPolicy: 'refresh',
    trigger: 'on_opportunity', effects: [{ type: 'gauge_shift', gauge: 7 }],
  });
  try {
    const heroA = { ...BASE_HEROES[0], rate: 0 };
    const setup = {
      teams: [
        [{ hero: heroA, col: 4, row: 6, line: 0, skills: [heroA.talent], policies: [null] }],
        [{ hero: BASE_HEROES[1], col: 4, row: 5, line: 0, skills: [BASE_HEROES[1].talent], policies: [null] }],
      ],
    };
    const battle = createBattle(62, setup);
    const killer = battle.units[0];
    const victim = battle.units[1];
    killer.hp = 100;
    killer.hpSnapshot = 100;
    killer.gauge = -1000;
    victim.gauge = -1000;
    mountStatus(battle, killer, killId);
    dealDamage(battle, killer, victim, 9999);
    step(battle);
    assert.equal(victim.alive, false);
    assert.ok(battle.log.some((event) => event.type === 'StatusTriggered' && event.data?.statusId === killId && event.data?.trigger === 'on_kill'));
    assert.ok(killer.hp >= 110, `on_kill 治疗应落账，实际 HP=${killer.hp}`);

    const battle2 = createBattle(63, setup);
    const unit = battle2.units[0];
    battle2.units[1].gauge = -1000;
    unit.gauge = GAUGE;
    unit.hp = unit.maxHp;
    mountStatus(battle2, unit, oppId);
    assert.equal(battle2.pendingTriggers.length, 0, '挂载时不应误触发 on_opportunity');
    step(battle2);
    assert.equal(unit.gauge, 7, 'on_opportunity 触发在边界给持有者 +7 量表');
    assert.ok(battle2.log.some((event) => event.type === 'StatusTriggered' && event.data?.statusId === oppId && event.data?.trigger === 'on_opportunity'));
    assert.ok(battle2.log.some((event) => event.type === 'StatusExpired' && event.data?.statusId === oppId));
  } finally {
    STATUS_BY_ID.delete(killId);
    STATUS_BY_ID.delete(oppId);
  }
});
