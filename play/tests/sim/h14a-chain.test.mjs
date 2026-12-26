import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, STATUS_LIST, statusById, createBattle, step,
  mountStatus, getStacks, describeSkill,
  evalWhen, choose, TALENT_SLOT, cellKey, SKILL_BY_ID,
} from '../../.test-dist/sim/index.js';
import { resolveAction, flushEffects } from '../../.test-dist/sim/effects.js';
import { predicateSummary } from '../../.test-dist/view/labels.js';
import {
  PLAYABLE_CATALOG, CODEX_CATALOG, chainEligibleIds, visibleCatalogForHero, catalogPrice,
  createRun, chooseOpeningHero, refreshShop, buySkill, playerUnitSetups,
} from '../../.test-dist/run/index.js';

const hero = MVP_HEROES.h14A;
const talent = hero.talent;
const l2 = hero.chain.find((skill) => skill.id === 'sk_l2_14A');
const l3 = hero.chain.find((skill) => skill.id === 'sk_l3_14A');
const l4 = hero.chain.find((skill) => skill.id === 'sk_l4_14A');

function passiveTalent(id = 'h14a_passive_talent') {
  return { ...talent, id, cost: 99, when: { type: 'chance' }, effects: [] };
}

function castOn(battle, caster, skill, target, slot = 0) {
  caster.targetId = target.id;
  resolveAction(battle, caster, {
    band: skill.band ?? 2, slot, order: 0, kind: 'skill', skill, label: skill.name ?? skill.id, reason: '测试',
  }, target);
  flushEffects(battle);
}

test('h14A literals, chain order, prerequisites, exact describes and pool counts match approved H03/S07/S08/S09', () => {
  assert.deepEqual(hero.chain.map((skill) => skill.id), ['sk_l2_14A', 'sk_l3_14A', 'sk_l4_14A']);
  assert.equal(hero.talent.id, 't14A');
  assert.equal(talent.name, '预服药剂');
  assert.deepEqual(
    {
      chainLevel: talent.chainLevel, prerequisite: talent.prerequisite, band: talent.band, cd: talent.cd, cost: talent.cost,
      shape: talent.shape, target: talent.target, when: talent.when, effects: talent.effects,
    },
    {
      chainLevel: 'L0', prerequisite: null, band: 1, cd: 7, cost: 3, shape: 'single',
      target: { side: 'ally', pick: 'lowest_hp_percent', limit: 1 }, when: { type: 'ally_missing_category', category: 'dawn' },
      effects: [{ type: 'mount_status', statusId: 'st_dawn' }, { type: 'gauge_shift', gauge: 6 }],
    },
  );
  assert.deepEqual(
    {
      chainLevel: l2.chainLevel, prerequisite: l2.prerequisite, band: l2.band, cd: l2.cd, cost: l2.cost,
      shape: l2.shape, target: l2.target, when: l2.when, effects: l2.effects, rarity: l2.rarity ?? null,
    },
    {
      chainLevel: 'L2', prerequisite: 't14A', band: 2, cd: 12, cost: 3, shape: 'single',
      target: { side: 'ally', pick: 'lowest_hp_percent', limit: 1 }, when: { type: 'ally_hp_below', pct: 50 },
      effects: [{ type: 'heal', amount: 22 }], rarity: null,
    },
  );
  assert.deepEqual(
    {
      chainLevel: l3.chainLevel, prerequisite: l3.prerequisite, band: l3.band, cd: l3.cd, cost: l3.cost,
      shape: l3.shape, target: l3.target, when: l3.when, effects: l3.effects,
    },
    {
      chainLevel: 'L3', prerequisite: 'sk_l2_14A', band: 3, cd: 8, cost: 3, shape: 'single',
      target: { side: 'enemy', pick: 'stable', limit: 1 }, when: { type: 'has_ally_category', category: 'dawn' },
      effects: [{ type: 'damage', dmg: 36 }, { type: 'gauge_shift', gauge: 12, onSelf: true }],
    },
  );
  assert.deepEqual(
    {
      chainLevel: l4.chainLevel, prerequisite: l4.prerequisite, band: l4.band, cd: l4.cd, cost: l4.cost,
      shape: l4.shape, target: l4.target, when: l4.when, effects: l4.effects,
    },
    {
      chainLevel: 'L4', prerequisite: 'sk_l3_14A', band: 0, cd: 10, cost: 4, shape: 'single',
      target: { side: 'enemy', pick: 'stable', limit: 1 }, when: { type: 'hp_percent', pct: 50 },
      effects: [{ type: 'damage', dmg: 42 }, { type: 'gauge_shift', gauge: 24, onLowestAlly: true }],
    },
  );

  assert.equal(talent.describe, '布设档 · 当有队友缺「预服药」时：给血量比例最低的队友挂上「预服药」（8 拍后到期时：量表 +14、回 8 血，按层数翻倍，最多 2 层），并使其量表 +6（耗 3 能量，冷却 7 拍）。');
  assert.equal(l2.describe, '生产档 · 当有队友血量低于 50% 时：给血量比例最低的队友回复 22 点生命（耗 3 能量，冷却 12 拍）。');
  assert.equal(l3.describe, '兑现档 · 当有队友带「预服药」时：对目标敌人造成 36 点伤害；自身量表 +12（耗 3 能量，冷却 8 拍）。');
  assert.equal(l4.describe, '反制档 · 当目标血量低于 50% 时：对目标敌人造成 42 点伤害；给血量比例最低的队友量表 +24（耗 4 能量，冷却 10 拍）。');
  for (const skill of [talent, l2, l3, l4]) {
    assert.equal(skill.describe, describeSkill(skill));
    assert.doesNotMatch(predicateSummary(skill.when), /[A-Za-z]/);
  }

  assert.equal(CODEX_CATALOG.length, 55);
  assert.equal(PLAYABLE_CATALOG.length, 47);
  assert.equal(STATUS_LIST.length, 26);
  assert.ok(statusById('st_dawn'));
  assert.equal(PLAYABLE_CATALOG.filter((entry) => (entry.skill.prerequisite ?? null) === null).length, 32);
  for (const [skill, root, level, price] of [
    [l2, 't14A', 'L2', 3], [l3, 't14A', 'L3', 5], [l4, 't14A', 'L4', 8],
  ]) {
    const entry = PLAYABLE_CATALOG.find((item) => item.skill.id === skill.id);
    assert.ok(entry, `${skill.id} in shop pool`);
    assert.equal(entry.chainRoot, root);
    assert.equal(entry.chainLevel, level);
    assert.equal(catalogPrice(entry), price);
  }
  assert.ok(!CODEX_CATALOG.some((entry) => entry.skill.name === '催熟温剂'));
  assert.equal(SKILL_BY_ID.get('sk_l3_14A')?.name, '月华药矢');
});

test('talent stays in dedicated slot, mounts st_dawn on ally and matures for heal 8 / gauge 14 (double stacks heal 16 / gauge 28)', () => {
  const mateHero = MVP_HEROES.h04A;
  const dummyT = passiveTalent('h14a_exp_t');
  const dummy = { ...hero, hp: 50000, atk: 0, rate: 0, talent: dummyT };
  const battle = createBattle(55, {
    teams: [
      [{ hero: { ...hero, rate: 0 }, col: 4, row: 9, line: 1, talent, skills: [], policies: [null, null, null, null] },
        { hero: mateHero, col: 3, row: 9, line: 0, talent: mateHero.talent, skills: [] }],
      [{ hero: dummy, col: 4, row: 3, line: 1, talent: dummyT, skills: [] }],
    ],
  });
  const [caster, mate, foe] = battle.units;
  assert.equal(caster.talent.id, 't14A');
  assert.deepEqual(caster.skills, [null, null, null, null], 'talent is not inside 4 equip slots');

  caster.targetId = foe.id;
  mate.hp = 100;
  const mateHpBefore = mate.hp;
  castOn(battle, caster, talent, mate, TALENT_SLOT);
  assert.equal(caster.talentCd, 7);
  assert.equal(getStacks(mate, 'dawn'), 1, 'ally receives st_dawn potion');
  assert.equal(mate.hp, mateHpBefore, 'mounting potion heals nothing immediately');

  const clean = createBattle(56, {
    teams: [
      [{ hero: { ...hero, rate: 0 }, col: 4, row: 9, line: 1, talent: { ...talent, cost: 99, when: { type: 'chance' } }, skills: [] }],
      [{ hero: dummy, col: 4, row: 3, line: 1, talent: dummyT, skills: [] }],
    ],
  });
  const me = clean.units[0];
  me.hp = 100; me.hpSnapshot = 100;
  mountStatus(clean, me, 'st_dawn');
  let healAt1 = null, gaugeAt1 = null;
  let prevHp = me.hp;
  for (let i = 0; i < 10; i++) {
    step(clean);
    if (clean.log.some((e) => e.type === 'StatusTriggered' && e.tick === clean.tick && e.data?.statusId === 'st_dawn')) {
      healAt1 = me.hp - prevHp;
      gaugeAt1 = me.gauge;
    }
    prevHp = me.hp;
  }
  assert.equal(healAt1, 8, '1 stack potion heals 8 on holder at expiry');
  assert.equal(gaugeAt1, 14, '1 stack potion shifts gauge +14 at expiry');

  me.hp = 100; me.gauge = 0;
  mountStatus(clean, me, 'st_dawn');
  mountStatus(clean, me, 'st_dawn');
  assert.equal(getStacks(me, 'dawn'), 2, 'refresh potion caps at 2 stacks');
  let healAt2 = null, gaugeAt2 = null;
  prevHp = me.hp;
  for (let i = 0; i < 10; i++) {
    step(clean);
    if (clean.log.some((e) => e.type === 'StatusTriggered' && e.tick === clean.tick && e.data?.statusId === 'st_dawn')) {
      healAt2 = me.hp - prevHp;
      gaugeAt2 = me.gauge;
    }
    prevHp = me.hp;
  }
  assert.equal(healAt2, 16, '2 stacks potion heals 16 at expiry');
  assert.equal(gaugeAt2, 28, '2 stacks potion shifts gauge +28 at expiry');
});

test('L2 heals 22 only below 50% HP without touching potion timer or gauge, and never chains-heals under sustained injury', () => {
  const dummyT = passiveTalent('h14a_l2_t');
  const mateHero = MVP_HEROES.h04A;
  const b = createBattle(61, {
    teams: [
      [{ hero, col: 2, row: 9, line: 1, talent, skills: [l2], policies: [null, null, null, null] },
        { hero: mateHero, col: 3, row: 9, line: 0, talent: mateHero.talent, skills: [] }],
      [{ hero: { ...hero, hp: 50000, atk: 0, talent: dummyT }, col: 4, row: 3, line: 1, talent: dummyT, skills: [] }],
    ],
  });
  const caster = b.units[0], mate = b.units[1];
  caster.targetId = b.units[2].id;

  mate.hp = Math.ceil(mate.maxHp * 0.51); mate.hpSnapshot = mate.hp;
  assert.equal(evalWhen(b, caster, l2.when), false, 'L2 quiet when all allies >=50% HP');
  mate.hp = Math.floor(mate.maxHp * 0.49); mate.hpSnapshot = mate.hp;
  assert.equal(evalWhen(b, caster, l2.when), true, 'L2 ready when an ally <50% HP');

  mountStatus(b, mate, 'st_dawn');
  const potion = mate.statuses.find((s) => s.id === 'st_dawn');
  potion.remain = 5;
  const hpBefore = mate.hp, gaugeBefore = mate.gauge;
  castOn(b, caster, l2, mate, 0);
  assert.equal(mate.hp - hpBefore, 22, 'L2 heals 22');
  assert.equal(mate.gauge - gaugeBefore, 0, 'L2 has zero gauge self-feed');
  assert.equal(potion.remain, 5, 'L2 does not refresh potion timer');
  assert.equal(getStacks(mate, 'dawn'), 1, 'L2 does not add potion stacks');
  assert.equal(caster.cd[0], 12, 'L2 sets cd 12');

  // Sustained locked injury (two-ally team): T+L2+L3 100-tick sequence must breathe cleanly
  const passive = passiveTalent('h14a_sustain_t');
  const b3 = createBattle(4242, {
    teams: [
      [{ hero, col: 2, row: 9, line: 1, talent, skills: [l2, l3, null, null], policies: [null, null, null, null] },
        { hero: mateHero, col: 3, row: 9, line: 0, talent: mateHero.talent, skills: [] }],
      [{ hero: { ...hero, hp: 500000, atk: 0, talent: passive }, col: 2, row: 4, line: 1, talent: passive, skills: [] }],
    ],
  });
  const seq = [];
  let logIdx = 0;
  for (let t = 0; t < 100 && !b3.ended; t++) {
    for (const u of b3.units) if (u.team === 0 && u.alive) { u.hp = Math.max(1, Math.floor(u.maxHp * 0.3)); u.hpSnapshot = u.hp; }
    step(b3);
    for (; logIdx < b3.log.length; logIdx++) {
      const e = b3.log[logIdx];
      if (e.type === 'ActionResolved' && e.unitId === b3.units[0].id) seq.push(e.skillId ?? 'basic');
    }
  }
  const counts = (id) => seq.filter((s) => s === id).length;
  assert.equal(counts('t14A'), 12);
  assert.equal(counts(l2.id), 6);
  assert.equal(counts(l3.id), 5, 'L3 still fires 5 times under constant heavy injury');
  assert.ok(!seq.includes('basic'), 'no basic attacks inside locked injury loop');
  for (let i = 1; i < seq.length; i++) {
    if (seq[i] === l2.id) assert.notEqual(seq[i - 1], l2.id, 'L2 never casts twice back-to-back');
  }
});

test('L3 reads any ally dawn potion (not self-only), deals full 36, pushes self gauge +12 and consumes no potion', () => {
  const dummyT = passiveTalent('h14a_l3_t');
  const mateHero = MVP_HEROES.h04A;
  const b = createBattle(71, {
    teams: [
      [{ hero, col: 4, row: 9, line: 1, talent, skills: [l3], policies: [null, null, null, null] },
        { hero: mateHero, col: 3, row: 9, line: 0, talent: mateHero.talent, skills: [] }],
      [{ hero: { ...hero, hp: 5000, atk: 0, talent: dummyT }, col: 4, row: 4, line: 1, talent: dummyT, skills: [] }],
    ],
  });
  const [caster, mate, foe] = b.units;
  caster.targetId = foe.id;

  assert.equal(evalWhen(b, caster, l3.when), false, 'L3 silent when nobody carries potion');
  mountStatus(b, mate, 'st_dawn');
  const potion = mate.statuses.find((s) => s.id === 'st_dawn');
  potion.remain = 6;
  assert.equal(getStacks(caster, 'dawn'), 0, 'caster itself has no potion');
  assert.equal(evalWhen(b, caster, l3.when), true, 'L3 triggers from teammate potion even if caster has none');

  caster.gauge = 0;
  const hpBefore = foe.hp;
  castOn(b, caster, l3, foe, 0);
  assert.equal(hpBefore - foe.hp, 36, 'L3 deals full 36 single-target damage');
  assert.equal(caster.gauge, 12, 'L3 shifts own gauge +12 via onSelf');
  assert.equal(potion.remain, 6, 'L3 does not consume or refresh ally potion');
  assert.equal(getStacks(mate, 'dawn'), 1, 'potion stacks unchanged');
  assert.equal(getStacks(foe, 'dawn'), 0, 'no potion leaked onto enemy');
});

test('L4 prerequisite re-hung on L3, strict <50% enemy window, full 42 hit and true potion-neutral gauge feed', () => {
  const dummyT = passiveTalent('h14a_l4_t');
  const mateHero = MVP_HEROES.h04A;
  const b = createBattle(81, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, talent, skills: [l4, l2, l3], policies: [null, null, null, null] },
        { hero: mateHero, col: 3, row: 9, line: 0, talent: mateHero.talent, skills: [] }],
      [{ hero: { ...hero, hp: 1000, atk: 0, talent: dummyT }, col: 4, row: 4, line: 1, talent: dummyT, skills: [] }],
    ],
  });
  const [caster, mate, foe] = b.units;
  caster.targetId = foe.id;
  assert.equal(l4.prerequisite, l3.id);
  assert.equal(l4.band, 0);

  foe.hp = foe.maxHp * 0.5; foe.hpSnapshot = foe.hp;
  assert.equal(evalWhen(b, caster, l4.when), false, 'exactly 50% is not below 50%');
  foe.hp = foe.maxHp * 0.5 + 1; foe.hpSnapshot = foe.hp;
  assert.equal(evalWhen(b, caster, l4.when), false);
  foe.hp = Math.floor(foe.maxHp * 0.49); foe.hpSnapshot = foe.hp;
  assert.equal(evalWhen(b, caster, l4.when), true);

  mountStatus(b, caster, 'st_dawn');
  const potion = caster.statuses.find((s) => s.id === 'st_dawn');
  potion.remain = 5;
  mate.hp = Math.floor(mate.maxHp * 0.4); mate.hpSnapshot = mate.hp;
  const mateHpBefore = mate.hp, mateGaugeBefore = mate.gauge, casterGaugeBefore = caster.gauge;
  const foeHpBefore = foe.hp;
  castOn(b, caster, l4, foe, 0);
  assert.equal(foeHpBefore - foe.hp, 42, 'L4 deals full 42 undiscounted (moderate healer-sized finisher)');
  assert.equal(mate.hp, mateHpBefore, 'L4 gauge feed heals nobody');
  assert.equal(mate.gauge - mateGaugeBefore, 24, 'lowest HP% ally receives +24 gauge');
  assert.equal(caster.gauge - casterGaugeBefore, 0, 'caster not lowest-HP% gets 0 gauge');
  assert.equal(potion.remain, 5, 'L4 never refreshes potion timer');
  assert.equal(caster.cd[0], 10, 'L4 cd 10 applied to its own slot');

  // Band 0 priority: L4 wins opportunity over ready talent(1), L2(2), L3(3) inside enemy window
  caster.targetId = foe.id;
  caster.talentCd = 0; caster.energy = 10; caster.cd = [0, 0, 0, 0];
  foe.hp = Math.floor(foe.maxHp * 0.3); foe.hpSnapshot = foe.hp;
  const choice = choose(b, caster);
  assert.equal(choice?.skill?.id, l4.id, 'band 0 L4 jumps ahead of talent/L2/L3 inside finisher window');
  foe.hp = foe.maxHp; foe.hpSnapshot = foe.hp;
  const choiceFullHp = choose(b, caster);
  assert.notEqual(choiceFullHp?.skill?.id, l4.id, 'outside enemy window L4 never competes');
});

test('fixed dummy finisher timeline, 6 slot orders identical, skip-level L3 works and L4-only respects window', () => {
  const runDummy = (skills, enemyHp = 600) => {
    const passive = passiveTalent('h14a_dummy_t');
    const enemyHero = { ...hero, hp: enemyHp, atk: 0, line: 1, range: 1, talent: passive };
    const bb = createBattle(13, {
      teams: [
        [{ hero, col: 4, row: 8, line: 1, talent, skills: [...skills, null, null, null].slice(0, 4), policies: [null, null, null, null] }],
        [{ hero: enemyHero, col: 4, row: 4, line: 1, talent: passive, skills: [] }],
      ],
    });
    const [u, e] = bb.units;
    const seq = [];
    let idx = 0;
    while (bb.tick < 200 && !bb.ended) {
      u.col = 4; u.row = 8; e.col = 4; e.row = 4;
      bb.occ = new Set(bb.units.filter((x) => x.alive).map((x) => cellKey(x.col, x.row)));
      step(bb);
      for (; idx < bb.log.length; idx++) {
        const ev = bb.log[idx];
        if (ev.type === 'ActionResolved' && ev.unitId === u.id) seq.push(ev.skillId ?? 'basic');
      }
    }
    const c = bb.metrics[0].castsBySkill;
    return {
      endTick: bb.tick, dead: !e.alive,
      casts: [c.t14A ?? 0, c.sk_l2_14A ?? 0, c.sk_l3_14A ?? 0, c.sk_l4_14A ?? 0],
      seqKey: seq.join(','),
    };
  };

  const full = runDummy([l2, l3, l4]);
  assert.deepEqual(full, { endTick: 121, dead: true, casts: [11, 0, 11, 4], seqKey: full.seqKey });
  assert.ok(full.casts[3] > 0, 'L4 fires in finisher window and finishes the dummy');
  const perms = [
    [l2, l3, l4], [l2, l4, l3], [l3, l2, l4],
    [l3, l4, l2], [l4, l2, l3], [l4, l3, l2],
  ];
  for (const perm of perms) assert.deepEqual(runDummy(perm), full, `slot permutation ${perm.map((s) => s.id).join(',')} identical`);

  const skipL2 = runDummy([l3, l4]);
  assert.deepEqual(skipL2, full, 'skipping L2 still runs full output rotation via talent potion');
  const l3Only = runDummy([l3]);
  assert.equal(l3Only.dead, true);
  assert.ok(l3Only.casts[2] > 0, 'L3 alone triggers from talent potion without L2');
  const l4Only = runDummy([l4], 400);
  assert.equal(l4Only.dead, true);
  assert.ok(l4Only.casts[3] > 0, 'L4 alone finishes once enemy drops below 50%');
  assert.equal(l4Only.casts[1], 0);
});

test('real shop chain visibility walks L2 -> L3 -> L4, supports retrain, stays exclusive, and real refresh+buy climbs the chain', () => {
  const state = chooseOpeningHero(createRun(99), 'h14A').state;
  const exclusiveIds = new Set(['sk_l2_14A', 'sk_l3_14A', 'sk_l4_14A']);
  const vis = (slots) => {
    const copy = structuredClone(state);
    copy.roster.h14A.slots = slots;
    return [...chainEligibleIds(copy, 'h14A', PLAYABLE_CATALOG)].filter((id) => exclusiveIds.has(id)).sort();
  };
  assert.deepEqual(vis([null, null, null, null]), ['sk_l2_14A']);
  assert.deepEqual(vis([l2.id, null, null, null]), ['sk_l3_14A']);
  assert.deepEqual(vis([l2.id, l3.id, null, null]), ['sk_l4_14A']);
  assert.deepEqual(vis([l2.id, l3.id, l4.id, null]), []);
  assert.deepEqual(vis([l3.id, null, null, null]), ['sk_l2_14A', 'sk_l4_14A']);
  assert.deepEqual(vis([l4.id, null, null, null]), ['sk_l2_14A', 'sk_l3_14A']);
  assert.deepEqual(vis([l2.id, l4.id, null, null]), ['sk_l3_14A']);

  for (const otherId of ['h04A', 'h05B', 'h15A', 'h21A', 'h22B']) {
    const otherState = structuredClone(state);
    otherState.roster[otherId] = { ...structuredClone(otherState.roster.h14A), heroId: otherId, slots: [null, null, null, null] };
    for (const id of exclusiveIds) {
      assert.ok(!visibleCatalogForHero(otherState, otherId, PLAYABLE_CATALOG).some((entry) => entry.skill.id === id), `${id} must not leak to ${otherId}`);
    }
    const foreignIds = new Set(MVP_HEROES[otherId].chain.map((s) => s.id));
    const ownVis = visibleCatalogForHero(otherState, 'h14A', PLAYABLE_CATALOG);
    for (const id of foreignIds) {
      assert.ok(!ownVis.some((entry) => entry.skill.id === id), `foreign chain card ${id} must not leak to h14A`);
    }
  }

  // Deterministic real shop climbing with real PLAYABLE_CATALOG (seed 777)
  let shopState = { ...chooseOpeningHero(createRun(777), 'h14A').state, mode: 'preparation', gold: 1000 };
  const want = [l2.id, l3.id, l4.id];
  const expectedPaid = [3, 5, 8];
  for (let k = 0; k < 3; k++) {
    let offer = null, rolls = 0;
    for (; rolls < 500; rolls++) {
      const r = refreshShop(shopState, PLAYABLE_CATALOG);
      assert.equal(r.ok, true, r.reason);
      shopState = r.state;
      offer = shopState.shop.find((o) => o.kind === 'skill' && o.heroId === 'h14A' && o.skillId === want[k]) ?? null;
      if (offer) { rolls++; break; }
    }
    assert.ok(offer, `real shared shop eventually rolls ${want[k]} bound to h14A (rolls=${rolls})`);
    assert.ok(offer.price === undefined || offer.price === expectedPaid[k], 'offer follows L2/L3/L4 price table');
    const before = shopState.gold;
    const bought = buySkill(shopState, offer.id, k);
    assert.equal(bought.ok, true, bought.reason);
    shopState = bought.state;
    assert.equal(before - shopState.gold, expectedPaid[k], `paid ${expectedPaid[k]} gold for ${want[k]}`);
  }
  assert.deepEqual(shopState.roster.h14A.slots, [l2.id, l3.id, l4.id, null], '3 exclusive chain cards sit in equip slots 1-3, 4th slot stays free');
  const unitSetup = playerUnitSetups(shopState)[0];
  assert.equal(unitSetup.talent.id, 't14A');
  assert.deepEqual(unitSetup.skills.map((s) => s?.id ?? null), [l2.id, l3.id, l4.id, null]);
});
