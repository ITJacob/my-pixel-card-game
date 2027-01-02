import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SKILL_BY_ID, SEEDS, choose, createBattle, describeSkill, getStacks, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { resolveAction, flushEffects, dealDamage } from '../../.test-dist/sim/effects.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun, inspectSkillPurchase,
} from '../../.test-dist/run/index.js';

const dummyTalent = {
  id: 'pf_dummy_t', name: '空', cd: 99, cost: 99, band: 1, when: { type: 'chance' }, effects: [],
};

function dummy(id, col, row, hp = 500, atk = 0, rate = 0, skills = [null, null, null, null]) {
  return {
    hero: { id, name: id, hp, atk, rate, range: 1, line: 0, talent: dummyTalent },
    col, row, line: 0, talent: dummyTalent, skills, policies: [null, null, null, null],
  };
}

test('catalog holds 10 generic (6 active + 4 passive) and 18 faction skills (9 factions x 2: L2 + L3) with clean Chinese copy', () => {
  assert.equal(CODEX_CATALOG.length, 155);
  assert.equal(PLAYABLE_CATALOG.length, 124);
  const nonMvp = PLAYABLE_CATALOG.filter((e) => (e.skill.prerequisite ?? null) === null);
  const generic = nonMvp.filter((e) => !e.skill.faction);
  const faction = nonMvp.filter((e) => Boolean(e.skill.faction));
  assert.equal(generic.length, 10);
  assert.equal(generic.filter((e) => e.skill.passive).length, 4);
  assert.equal(generic.filter((e) => !e.skill.passive).length, 6);
  assert.equal(faction.length, 18);
  assert.equal(faction.filter((e) => e.skill.passive).length, 3);

  for (const num of ['壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖']) {
    const fName = `派系·${num}`;
    const list = faction.filter((e) => e.skill.faction === fName);
    assert.equal(list.length, 2, `${fName} must have 2 faction skills`);
    assert.deepEqual(list.map((e) => e.chainLevel).sort(), ['L2', 'L3']);
  }

  for (const entry of nonMvp) {
    const text = describeSkill(entry.skill);
    assert.ok(text.length > 0 && text.length <= 280, `${entry.skill.id} desc length ${text.length}`);
    assert.doesNotMatch(text, /影辉|间隔|六邻域|1 环|self_energy_below|onlyIfSelfHpBelowPct/);
  }
});

test('faction skills are strictly isolated in shop visibility and purchase inspection', () => {
  const run = createRun(2027);
  const sampleHeroByFaction = new Map();
  for (const hero of Object.values(MVP_HEROES)) {
    if (!sampleHeroByFaction.has(hero.faction)) sampleHeroByFaction.set(hero.faction, hero.id);
    run.roster[hero.id] = createHeroState(hero.id, 0);
  }
  const factionEntries = PLAYABLE_CATALOG.filter((e) => Boolean(e.skill.faction));
  for (const entry of factionEntries) {
    for (const hero of Object.values(MVP_HEROES)) {
      const eligible = chainEligibleIds(run, hero.id, PLAYABLE_CATALOG);
      assert.equal(
        eligible.has(entry.skill.id),
        hero.faction === entry.skill.faction,
        `${entry.skill.id} (${entry.skill.faction}) vs ${hero.id} (${hero.faction})`,
      );
    }
  }
  // Cross-faction forged offer must be rejected
  run.mode = 'preparation';
  run.gold = 100;
  run.shop = [{ id: 'forged-f3', kind: 'skill', heroId: 'h01A', skillId: 'sk_f3_gag', rarity: null, price: 5 }];
  assert.equal(inspectSkillPurchase(run, 'forged-f3', 0).ok, false);
});

test('passive stats, on_basic_attack, on_damaged, and on_skill_cast trigger cleanly without stealing choose()', () => {
  const pArmor = SKILL_BY_ID.get('sk_p_armor');
  const pBattery = SKILL_BY_ID.get('sk_p_battery');
  const pTempo = SKILL_BY_ID.get('sk_p_tempo');
  const pResolve = SKILL_BY_ID.get('sk_p_resolve');
  const f4Hedge = SKILL_BY_ID.get('sk_f4_hedge');
  const f8Banner = SKILL_BY_ID.get('sk_f8_banner');
  const f9Interest = SKILL_BY_ID.get('sk_f9_interest');

  const b = createBattle(7001, {
    teams: [
      [
        dummy('a', 4, 6, 300, 10, 15, [pArmor, pBattery, pTempo, pResolve]),
        dummy('ally', 3, 6, 300, 10, 10, [f4Hedge, f8Banner, f9Interest, null]),
      ],
      [dummy('e', 4, 5, 500, 20, 0)],
    ],
  });
  const [a, ally, e] = b.units;
  // Stats applied at unit creation
  assert.equal(a.maxHp, 345);
  assert.equal(a.hp, 345);
  assert.equal(a.shields.reduce((s, sh) => s + sh.amount, 0), 20);
  assert.equal(a.energy, 5); // 3 + 2
  assert.equal(a.gauge, 15);

  // Passive skills never occupy choose()
  a.targetId = e.id;
  assert.equal(choose(b, a)?.kind, 'basic');

  // Tick 1 applies rateBonus (+2)
  step(b);
  assert.equal(a.gauge, 15 + 15 + 2);

  // on_basic_attack (sk_p_battery) grants +1 energy extra and enters cd:4
  a.energy = 2;
  resolveAction(b, a, { band: 4, slot: -1, order: 0, kind: 'basic', skill: null, label: '普攻', reason: 'test' }, e);
  flushEffects(b);
  assert.equal(a.energy, 4); // 2 + 1 basic + 1 battery
  assert.equal(a.cd[1], 4);

  // on_damaged (sk_p_resolve) fires once HP drops below 65%
  a.shields = [];
  a.hp = 250;
  dealDamage(b, e, a, 50); // -> 200 / 345 < 65%
  flushEffects(b);
  assert.equal(a.shields.reduce((s, sh) => s + sh.amount, 0), 22);
  assert.equal(a.cd[3], 8);

  // on_skill_cast (sk_f4_hedge + sk_f8_banner)
  ally.energy = 4;
  const activeCast = {
    id: 'test_cost2', name: '耗能技', cd: 4, cost: 2, band: 2, shape: 'single',
    target: { side: 'enemy', limit: 1 }, when: { type: 'always' }, effects: [{ type: 'damage', dmg: 10 }],
  };
  ally.targetId = e.id;
  a.hp = a.hpSnapshot = 100; // lowest HP% ally
  const gaugeBefore = a.gauge;
  resolveAction(b, ally, { band: 2, slot: 3, order: 0, kind: 'skill', skill: activeCast, label: '耗能技', reason: 'test' }, e);
  flushEffects(b);
  assert.equal(ally.shields.reduce((s, sh) => s + sh.amount, 0), 18, 'sk_f4_hedge triggers at energy 2 < 3');
  assert.ok(getStacks(a, 'empower') > 0, 'sk_f8_banner grants empower to lowest HP% ally');
  assert.equal(a.gauge, gaugeBefore + 12);

  // on_damaged (sk_f9_interest): reflects 12, +1 energy, shield 14 only below 60%
  ally.shields = [];
  ally.hp = 160; // < 60% of 300
  const eHpBefore = e.hp;
  const allyEnergyBefore = ally.energy;
  dealDamage(b, e, ally, 10);
  flushEffects(b);
  assert.equal(eHpBefore - e.hp, 12);
  assert.equal(ally.energy, allyEnergyBefore + 1);
  assert.equal(ally.shields.reduce((s, sh) => s + sh.amount, 0), 14);
});

test('sk_f6_wager kill refunds +3 energy and +25 gauge', () => {
  const wager = SKILL_BY_ID.get('sk_f6_wager');
  const b = createBattle(7002, {
    teams: [
      [dummy('a', 4, 6, 300, 10, 15, [wager, null, null, null])],
      [dummy('e', 4, 5, 30, 0, 0)],
    ],
  });
  const [a, e] = b.units;
  a.energy = 3;
  a.gauge = 0;
  resolveAction(b, a, { band: 3, slot: 0, order: 0, kind: 'skill', skill: wager, label: wager.displayName, reason: 'test' }, e);
  flushEffects(b);
  assert.equal(e.hp <= 0, true);
  assert.equal(a.energy, 3); // 3 - 3 + 3
  assert.equal(a.gauge, 25);
});

test('passive + faction 1v1 and 2v2 30-seed mirrors hold strict 0:0:30', () => {
  const h01 = MVP_HEROES.h01A;
  const h09 = MVP_HEROES.h09A;
  const pArmor = SKILL_BY_ID.get('sk_p_armor');
  const pResolve = SKILL_BY_ID.get('sk_p_resolve');
  const f1Phase = SKILL_BY_ID.get('sk_l1_phase');
  const f4Hedge = SKILL_BY_ID.get('sk_f4_hedge');
  const wins1 = [0, 0, 0];
  const wins2 = [0, 0, 0];
  for (const seed of SEEDS) {
    const b1 = runBattle(seed, {
      flip: seed % 2 === 0,
      teams: [
        [{ hero: h01, col: 4, row: 6, line: 0, skills: [pArmor, pResolve, f1Phase, null], policies: [null, null, null, null] }],
        [{ hero: h01, col: 4, row: 5, line: 0, skills: [pArmor, pResolve, f1Phase, null], policies: [null, null, null, null] }],
      ],
    });
    wins1[b1.winner]++;
    const b2 = runBattle(seed, {
      flip: seed % 2 === 0,
      teams: [
        [
          { hero: h01, col: 3, row: 6, line: 0, skills: [pArmor, pResolve, f1Phase, null], policies: [null, null, null, null] },
          { hero: h09, col: 5, row: 8, line: 1, skills: [f4Hedge, SKILL_BY_ID.get('sk_p_battery'), null, null], policies: [null, null, null, null] },
        ],
        [
          { hero: h01, col: 5, row: 5, line: 0, skills: [pArmor, pResolve, f1Phase, null], policies: [null, null, null, null] },
          { hero: h09, col: 3, row: 3, line: 1, skills: [f4Hedge, SKILL_BY_ID.get('sk_p_battery'), null, null], policies: [null, null, null, null] },
        ],
      ],
    });
    wins2[b2.winner]++;
  }
  assert.deepEqual(wins1, [0, 0, 30], `1v1 passive/faction mirror broken: ${wins1}`);
  assert.deepEqual(wins2, [0, 0, 30], `2v2 passive/faction mirror broken: ${wins2}`);
});
