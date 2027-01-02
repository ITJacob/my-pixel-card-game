import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, STATUS_LIST, statusById, createBattle, step,
  mountStatus, getStacks, describeSkill,
  evalWhen, choose, TALENT_SLOT, cellKey, SKILL_BY_ID,
} from '../../.test-dist/sim/index.js';
import { resolveAction, flushEffects, dealDamage } from '../../.test-dist/sim/effects.js';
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

test('h14A reworked literals: independent dawn, 2-cost L0/L2, weaken+energy L3, dual-phase L4 branches', () => {
  assert.deepEqual(hero.chain.map((skill) => skill.id), ['sk_l2_14A', 'sk_l3_14A', 'sk_l4_14A']);
  assert.equal(statusById('st_dawn')?.stackPolicy, 'independent', 'st_dawn must tick independently without resetting ally timer');
  assert.equal(talent.cost, 2);
  assert.equal(l2.cost, 2);
  assert.deepEqual(talent.effects, [
    { type: 'mount_status', statusId: 'st_dawn' },
    { type: 'gauge_shift', gauge: 8, energy: 1 },
  ]);
  assert.deepEqual(l2.when, { type: 'ally_hp_below', pct: 55 });
  assert.deepEqual(l2.effects, [
    { type: 'heal', amount: 18 },
    { type: 'shield', amount: 24, ticks: 8 },
  ]);
  assert.deepEqual(l3.effects, [
    { type: 'damage', dmg: 28 },
    { type: 'mark', category: 'weaken', ticks: 6 },
    { type: 'gauge_shift', gauge: 10, energy: 1, onSelf: true },
  ]);
  assert.equal(l4.prerequisite, 'sk_l3_14A');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 12);
  assert.equal(l4.branches?.length, 2);
  assert.equal(l4.branches[0].id, 'full_moon');
  assert.equal(l4.branches[1].id, 'day_brew');

  for (const skill of [talent, l2, l3, l4]) {
    assert.equal(skill.describe, describeSkill(skill));
    if (skill.when) assert.doesNotMatch(predicateSummary(skill.when), /[A-Za-z]/);
    for (const branch of skill.branches ?? []) assert.doesNotMatch(predicateSummary(branch.when), /[A-Za-z]/);
  }
  assert.match(l2.describe, /护盾/);
  assert.match(l4.describe, /黑夜/);
  assert.match(l4.describe, /白天/);
  assert.match(l4.describe, /护盾/);

  assert.equal(CODEX_CATALOG.length, 158);
  assert.equal(PLAYABLE_CATALOG.length, 127);
  assert.equal(STATUS_LIST.length, 12);
  for (const [skill, root, level, price] of [
    [l2, 't14A', 'L2', 3], [l3, 't14A', 'L3', 5], [l4, 't14A', 'L4', 8],
  ]) {
    const entry = PLAYABLE_CATALOG.find((item) => item.skill.id === skill.id);
    assert.ok(entry);
    assert.equal(entry.chainRoot, root);
    assert.equal(entry.chainLevel, level);
    assert.equal(catalogPrice(entry), price);
  }
  assert.equal(SKILL_BY_ID.get('sk_l3_14A')?.name, '月华药矢');
});

test('independent st_dawn doses expire separately so re-feeding never resets a nearly-ready heal', () => {
  const dummyT = passiveTalent('h14a_indep_t');
  const dummy = { ...hero, hp: 50000, atk: 0, rate: 0, talent: dummyT };
  const battle = createBattle(56, {
    teams: [
      [{ hero: { ...hero, rate: 0 }, col: 4, row: 9, line: 1, talent: dummyT, skills: [] }],
      [{ hero: dummy, col: 4, row: 3, line: 1, talent: dummyT, skills: [] }],
    ],
  });
  const me = battle.units[0];
  me.hp = 80; me.hpSnapshot = 80;
  mountStatus(battle, me, 'st_dawn');
  for (let i = 0; i < 4; i++) step(battle);
  assert.equal(me.statuses[0].remain, 4);
  mountStatus(battle, me, 'st_dawn');
  assert.equal(me.statuses.length, 2, 'two independent potions coexist');
  assert.equal(me.statuses[0].remain, 4, 'first potion timer is not reset by second dose');
  assert.equal(me.statuses[1].remain, 8, 'second potion starts fresh 8-tick timer');

  const expireTicks = [];
  for (let i = 0; i < 10; i++) {
    step(battle);
    if (battle.log.some((e) => e.type === 'StatusTriggered' && e.tick === battle.tick && e.data?.statusId === 'st_dawn')) {
      expireTicks.push(battle.tick);
    }
  }
  assert.deepEqual(expireTicks, [8, 12], 'first expires on tick 8 and second on tick 12');
  assert.equal(me.hp, 96, 'both doses heal 8 each (total +16)');
});

test('L2 grants heal 18 + shield 24 that absorbs incoming damage before HP and expires after 8 ticks', () => {
  const dummyT = passiveTalent('h14a_shield_t');
  const mateHero = MVP_HEROES.h04A;
  const b = createBattle(61, {
    teams: [
      [{ hero, col: 2, row: 9, line: 1, talent, skills: [l2] },
        { hero: mateHero, col: 3, row: 9, line: 0, talent: mateHero.talent, skills: [] }],
      [{ hero: { ...hero, hp: 50000, atk: 0, talent: dummyT }, col: 4, row: 3, line: 1, talent: dummyT, skills: [] }],
    ],
  });
  const [caster, mate, foe] = b.units;
  caster.targetId = foe.id;
  mate.hp = Math.floor(mate.maxHp * 0.45); mate.hpSnapshot = mate.hp;
  const hpBefore = mate.hp;
  castOn(b, caster, l2, mate, 0);
  assert.equal(mate.hp - hpBefore, 18, 'L2 heals 18');
  assert.equal(mate.shields.reduce((sum, s) => sum + s.amount, 0), 24, 'L2 applies 24 shield');

  const hpPostHeal = mate.hp;
  const dealt1 = dealDamage(b, foe, mate, 16);
  assert.equal(dealt1, 0, 'shield fully absorbs 16 damage');
  assert.equal(mate.hp, hpPostHeal);
  assert.equal(mate.shields.reduce((sum, s) => sum + s.amount, 0), 8);

  const dealt2 = dealDamage(b, foe, mate, 20);
  assert.equal(dealt2, 12, 'remaining 8 shield absorbs part of 20 damage');
  assert.equal(mate.hp, hpPostHeal - 12);
  assert.equal(mate.shields.length, 0);

  // Expiry check
  castOn(b, caster, l2, mate, 0);
  for (let i = 0; i < 8; i++) step(b);
  assert.equal(mate.shields.length, 0, 'shield expires after 8 ticks');
});

test('L4 switches cleanly between day_brew (day + ally dawn) and full_moon (night or hell) branches', () => {
  const dummyT = passiveTalent('h14a_dual_t');
  const mateHero = MVP_HEROES.h04A;
  const b = createBattle(81, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, talent, skills: [l4, l2, l3] },
        { hero: mateHero, col: 3, row: 9, line: 0, talent: mateHero.talent, skills: [] }],
      [{ hero: { ...hero, hp: 1000, atk: 0, talent: dummyT }, col: 4, row: 4, line: 1, talent: dummyT, skills: [] }],
    ],
  });
  const [caster, mate, foe] = b.units;
  caster.targetId = foe.id;
  caster.energy = 10;
  caster.talentCd = 99;
  caster.cd = [0, 99, 99, 0];

  // Day without dawn -> L4 silent
  b.phase = 'day';
  assert.notEqual(choose(b, caster)?.skill?.id, l4.id);

  // Day with dawn -> day_brew branch (dmg 26 + lowest ally gauge 20, energy 1)
  mountStatus(b, mate, 'st_dawn');
  mate.hp = Math.floor(mate.maxHp * 0.4); mate.hpSnapshot = mate.hp;
  mate.gauge = 0; mate.energy = 2;
  const dayChoice = choose(b, caster);
  assert.equal(dayChoice?.branchId, 'day_brew');
  const foeHp0 = foe.hp;
  resolveAction(b, caster, dayChoice, foe);
  flushEffects(b);
  assert.equal(foeHp0 - foe.hp, 26);
  assert.equal(mate.gauge, 20);
  assert.equal(mate.energy, 3);

  // Night -> full_moon branch (up to 3 allies shield 24 + gauge 24 + energy 1)
  b.phase = 'night';
  caster.energy = 10; caster.cd = [0, 99, 99, 0];
  caster.shields = []; mate.shields = [];
  mate.gauge = 0; caster.gauge = 0; mate.energy = 2; caster.energy = 10;
  const nightChoice = choose(b, caster);
  assert.equal(nightChoice?.branchId, 'full_moon');
  resolveAction(b, caster, nightChoice, caster);
  flushEffects(b);
  assert.equal(mate.shields.reduce((s, x) => s + x.amount, 0), 24);
  assert.equal(caster.shields.reduce((s, x) => s + x.amount, 0), 24);
  assert.equal(mate.gauge, 24);
  assert.equal(caster.gauge, 24);

  // Hell + day still runs day_brew (orthogonal day/night vs hell environment)
  b.phase = 'day';
  b.hell = true;
  mountStatus(b, mate, 'st_dawn');
  caster.energy = 10; caster.cd = [0, 99, 99, 0];
  assert.equal(choose(b, caster)?.branchId, 'day_brew');

  // Hell + night runs full_moon
  b.phase = 'night';
  b.hell = true;
  caster.energy = 10; caster.cd = [0, 99, 99, 0];
  assert.equal(choose(b, caster)?.branchId, 'full_moon');
});

test('talent grants +1 energy alongside dawn potion and gauge +8', () => {
  const dummyT = passiveTalent('h14a_en_t');
  const mateHero = MVP_HEROES.h04A;
  const b = createBattle(55, {
    teams: [
      [{ hero, col: 4, row: 9, line: 1, talent, skills: [] },
        { hero: mateHero, col: 3, row: 9, line: 0, talent: mateHero.talent, skills: [] }],
      [{ hero: { ...hero, hp: 50000, atk: 0, talent: dummyT }, col: 4, row: 3, line: 1, talent: dummyT, skills: [] }],
    ],
  });
  const [caster, mate, foe] = b.units;
  caster.targetId = foe.id;
  mate.hp = 100; mate.hpSnapshot = 100; mate.energy = 3; mate.gauge = 0;
  castOn(b, caster, talent, mate, TALENT_SLOT);
  assert.equal(getStacks(mate, 'dawn'), 1);
  assert.equal(mate.gauge, 8);
  assert.equal(mate.energy, 4);
});

function runWithOpening(heroId, startSeed = 99) {
  let seed = startSeed;
  while (!createRun(seed).opening.includes(heroId)) seed++;
  return chooseOpeningHero(createRun(seed), heroId).state;
}

test('real shop chain visibility walks L2 -> L3 -> L4 and real refresh+buy climbs the chain', () => {
  const state = runWithOpening('h14A', 99);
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

  let shopState = { ...runWithOpening('h14A', 777), mode: 'preparation', gold: 1000 };
  const want = [l2.id, l3.id, l4.id];
  const expectedPaid = [3, 5, 8];
  for (let k = 0; k < 3; k++) {
    let offer = null;
    for (let rolls = 0; rolls < 500; rolls++) {
      const r = refreshShop(shopState, PLAYABLE_CATALOG);
      assert.equal(r.ok, true);
      shopState = r.state;
      offer = shopState.shop.find((o) => o.kind === 'skill' && o.heroId === 'h14A' && o.skillId === want[k]) ?? null;
      if (offer) break;
    }
    assert.ok(offer);
    const before = shopState.gold;
    const bought = buySkill(shopState, offer.id, k);
    assert.equal(bought.ok, true);
    shopState = bought.state;
    assert.equal(before - shopState.gold, expectedPaid[k]);
  }
  const unitSetup = playerUnitSetups(shopState)[0];
  assert.equal(unitSetup.talent.id, 't14A');
  assert.deepEqual(unitSetup.skills.map((s) => s?.id ?? null), [l2.id, l3.id, l4.id, null]);
});
