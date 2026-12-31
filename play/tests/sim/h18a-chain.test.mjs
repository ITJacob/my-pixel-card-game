import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST, choose, coneCells, createBattle, describeSkill,
  getStacks, hexDist, mountLegacyMark, relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';
import { unitVisualProfile } from '../../.test-dist/view/appearance.js';

function dummy(id, col, row, hp = 500, atk = 0, line = 0, range = 1, rate = 0, talent = null) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: talent ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

function mirrorCell(cell) {
  return { col: 8 - cell.col, row: 11 - cell.row };
}

test('h18A full chain literals, describe text, slow badge, visual profile, shop progression, and catalog counts (67/36/27/31/26)', () => {
  const hero = MVP_HEROES.h18A;
  assert.equal(hero.id, 'h18A');
  assert.equal(hero.name, '情报交易所·超载');
  assert.equal(hero.faction, '派系·捌');
  assert.equal(hero.line, 1);
  assert.equal(hero.hp, 235);
  assert.equal(hero.atk, 11);
  assert.equal(hero.rate, 15);
  assert.equal(hero.range, 3);

  assert.equal(hero.talent.id, 't18A');
  assert.equal(hero.talent.name, '充能中继');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 8);
  assert.equal(hero.talent.cost, 0);
  assert.deepEqual(hero.talent.when, { type: 'self_energy_below', max: 8 });

  assert.equal(hero.chain.length, 3);
  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_18A');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 11);
  assert.equal(l2.cost, 2);

  assert.equal(l3.id, 'sk_l3_18A');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 10);
  assert.equal(l3.cost, 2);

  assert.equal(l4.id, 'sk_l4_18A');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 16);
  assert.equal(l4.cost, 4);
  assert.equal(l4.shape, 'cone');
  assert.equal(l4.length, 2);
  assert.equal(l4.spendAllEnergy, true);

  assert.match(describeSkill(hero.talent), /能量低于 8 点/);
  assert.match(describeSkill(hero.talent), /能量 \+3/);
  assert.match(describeSkill(hero.talent), /量表 \+12，能量 \+2/);
  assert.doesNotMatch(describeSkill(hero.talent), /量表 \+0/);
  assert.match(describeSkill(hero.talent), /耗 0 能量/);

  assert.match(describeSkill(l2), /15 点伤害/);
  assert.match(describeSkill(l2), /迟缓.*8 拍/);
  assert.match(describeSkill(l2), /能量 \+3/);
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '迟缓' && item.role === 'apply'));

  assert.match(describeSkill(l3), /24 点伤害/);
  assert.match(describeSkill(l3), /迟缓」再 \+10/);
  assert.match(describeSkill(l3), /能量 -3/);
  assert.match(describeSkill(l3), /能量 \+3/);
  assert.match(describeSkill(l3), /能量 \+1/);
  assert.doesNotMatch(describeSkill(l3), /量表 \+0/);

  assert.match(describeSkill(l4), /能量达到 8 点/);
  assert.match(describeSkill(l4), /目标及身后 2 格扇面内/);
  assert.match(describeSkill(l4), /10 点伤害/);
  assert.match(describeSkill(l4), /每消耗 1 点能量再 \+3/);
  assert.match(describeSkill(l4), /耗尽自身全部能量/);

  assert.deepEqual(unitVisualProfile('h18A', 0, 0), { color: 0x2d8282, shape: 'cross' });

  assert.equal(CODEX_CATALOG.length, 106);
  assert.equal(PLAYABLE_CATALOG.length, 75);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 66);
  assert.equal(STATUS_LIST.length, 11);

  const run = createRun(909);
  run.roster.h18A = createHeroState('h18A', 0);
  const s0 = chainEligibleIds(run, 'h18A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_18A') && !s0.has('sk_l3_18A') && !s0.has('sk_l4_18A'));
  run.roster.h18A.slots = ['sk_l2_18A', null, null, null];
  const s1 = chainEligibleIds(run, 'h18A', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_18A') && s1.has('sk_l3_18A') && !s1.has('sk_l4_18A'));
  run.roster.h18A.slots = ['sk_l2_18A', 'sk_l3_18A', null, null];
  const s2 = chainEligibleIds(run, 'h18A', PLAYABLE_CATALOG);
  assert.ok(s2.has('sk_l4_18A'));
});

test('coneCells covers target plus directional fan behind target, excludes cells toward caster, and is 100% mirror symmetric', () => {
  // Vertical shot (4,6) -> (4,4)
  const vCells = coneCells({ col: 4, row: 6 }, { col: 4, row: 4 }, 2);
  assert.ok(vCells.some((c) => c.col === 4 && c.row === 4), 'includes target vertex');
  assert.ok(vCells.every((c) => c.row <= 4), 'never hits toward caster (row > 4)');
  assert.ok(vCells.every((c) => hexDist(c, { col: 4, row: 4 }) <= 2));
  assert.equal(vCells.length, 8, `vertical 2-depth fan has 8 cells, got ${vCells.length}`);

  // Diagonal on-axis shot (2,6) -> (3,4) (along cube axis: q= -1->1)
  const dFrom = { col: 4, row: 6 };
  const dTo = { col: 3, row: 4 };
  const dCells = coneCells(dFrom, dTo, 2);
  assert.equal(dCells.length, 9, `on-axis 2-depth fan has 9 cells, got ${dCells.length}`);

  // Mirror invariance (8-col, 11-row)
  for (const [from, to] of [
    [{ col: 4, row: 6 }, { col: 4, row: 4 }],
    [{ col: 4, row: 6 }, { col: 3, row: 4 }],
    [{ col: 2, row: 7 }, { col: 5, row: 5 }],
  ]) {
    const a = coneCells(from, to, 2).map((c) => `${c.col},${c.row}`).sort();
    const b = coneCells(mirrorCell(from), mirrorCell(to), 2)
      .map(mirrorCell)
      .map((c) => `${c.col},${c.row}`)
      .sort();
    assert.deepEqual(a, b, 'coneCells must be strictly mirror invariant');
  }
});

test('slow halves per-tick gauge increment (floor), keeps movement and actions alive, and L2 nets +1 energy across 2 targets', () => {
  const hero = MVP_HEROES.h18A;
  const [l2] = hero.chain;
  for (const rate of [18, 16, 15, 13]) {
    const battle = createBattle(101 + rate, {
      teams: [
        [dummy('tester', 4, 6, 500, 0, 0, 1, rate)],
        [dummy('foe', 4, 5, 500, 0, 0, 1, 0)],
      ],
    });
    const tester = battle.units[0];
    mountLegacyMark(battle, tester, 'slow', 8);
    step(battle);
    assert.equal(tester.gauge, Math.floor(rate / 2), `rate ${rate} slowed to ${Math.floor(rate / 2)}`);
  }

  // L2 hits up to 2 enemies, applies 8-tick slow, costs 2 and restores 3 energy (net +1)
  const b2 = createBattle(120, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, skills: [l2, null, null, null], policies: [null, null, null, null] }],
      [
        dummy('e1', 4, 4, 300, 0, 0, 1, 0),
        dummy('e2', 5, 4, 300, 0, 0, 1, 0),
        dummy('e3', 3, 4, 300, 0, 0, 1, 0),
      ],
    ],
  });
  const caster = b2.units[0];
  caster.targetId = b2.units[1].id;
  caster.energy = 6;
  resolveAction(b2, caster, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2, label: l2.name, reason: 'test' }, b2.units[1], false);
  flushEffects(b2);
  assert.equal(caster.energy, 7, '6 - 2 + 3 = 7 (net +1)');
  const slowed = [b2.units[1], b2.units[2], b2.units[3]].filter((u) => getStacks(u, 'slow') === 1);
  assert.equal(slowed.length, 2, 'L2 slows at most 2 enemies');
  assert.equal(slowed.every((u) => 300 - u.hp === 15), true, '30 / 2 = 15 per hit');
});

test('L3 deals 24 base / 34 on slowed target, drains 3 enemy energy, feeds self +3 and ally +1, and works on skip-L2 via meter>=30', () => {
  const hero = MVP_HEROES.h18A;
  const [, l3] = hero.chain;
  const battle = createBattle(201, {
    teams: [
      [
        { hero, col: 4, row: 7, line: 1, skills: [l3, null, null, null], policies: [null, null, null, null] },
        dummy('ally', 3, 8, 200, 0, 1, 1, 0),
      ],
      [dummy('foe', 4, 4, 300, 0, 0, 1, 0)],
    ],
  });
  const caster = battle.units[0];
  const ally = battle.units[1];
  const foe = battle.units[2];
  caster.targetId = foe.id;
  caster.energy = 8;
  caster.talentCd = 8;
  ally.energy = 4;
  foe.energy = 5;
  foe.gauge = 35;

  // Skip-L2 via meter_compare(30)
  const pick = choose(battle, caster);
  assert.ok(pick && pick.skill?.id === 'sk_l3_18A', 'L3 triggers off meter>=30 without L2');
  resolveAction(battle, caster, pick, foe, false);
  flushEffects(battle);
  assert.equal(300 - foe.hp, 24, 'base L3 dmg 24 without slow');
  assert.equal(foe.energy, 2, 'enemy energy 5 - 3 = 2');
  assert.equal(caster.energy, 9, 'self energy 8 - 2 + 3 = 9');
  assert.equal(ally.energy, 5, 'lowest other ally energy 4 + 1 = 5');

  // With slow -> 34 dmg
  mountLegacyMark(battle, foe, 'slow', 8);
  const hpBefore = foe.hp;
  resolveAction(battle, caster, pick, foe, true);
  flushEffects(battle);
  assert.equal(hpBefore - foe.hp, 34, 'L3 deals 24 + 10 = 34 on slowed target');
});

test('L4 spendAllEnergy gates at energy>=8, fires directional cone (34 at 8E, 40 at 10E), ignores flanking/front, and drains energy to 0', () => {
  const hero = MVP_HEROES.h18A;
  const [, , l4] = hero.chain;
  const battle = createBattle(301, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, skills: [l4, null, null, null], policies: [null, null, null, null] }],
      [
        dummy('front', 4, 4, 300, 0, 0, 1, 0),
        dummy('behind1', 4, 2, 300, 0, 1, 1, 0),
        dummy('behind2', 5, 3, 300, 0, 1, 1, 0),
        dummy('flank_out', 4, 5, 300, 0, 0, 1, 0),
      ],
    ],
  });
  const caster = battle.units[0];
  const [front, behind1, behind2, flankOut] = [battle.units[1], battle.units[2], battle.units[3], battle.units[4]];
  caster.targetId = front.id;

  // At energy 7 -> does NOT fire L4
  caster.energy = 7;
  assert.notEqual(choose(battle, caster)?.skill?.id, 'sk_l4_18A');

  // At energy 8 -> fires cone dealing 10 + 8*3 = 34, drains to 0
  caster.energy = 8;
  const pick8 = choose(battle, caster);
  assert.equal(pick8?.skill?.id, 'sk_l4_18A');
  resolveAction(battle, caster, pick8, front, false);
  assert.equal(caster.energy, 0, 'energy drained to 0');
  assert.equal(300 - front.hp, 34);
  assert.equal(300 - behind1.hp, 34);
  assert.equal(300 - behind2.hp, 34);
  assert.equal(flankOut.hp, 300, 'enemy standing toward caster outside cone is untouched');

  // At energy 10 -> deals 10 + 10*3 = 40 per target, drains to 0
  caster.energy = 10;
  caster.cd[0] = 0;
  const frontBefore = front.hp;
  resolveAction(battle, caster, pick8, front, false);
  assert.equal(caster.energy, 0);
  assert.equal(frontBefore - front.hp, 40);
});

test('full h18A 20-tick rotation fires all 4 cards cleanly regardless of equip slot order', () => {
  const hero = MVP_HEROES.h18A;
  const [l2, l3, l4] = hero.chain;
  for (const skills of [
    [l2, l3, l4, null],
    [l4, l3, l2, null],
  ]) {
    const battle = createBattle(401, {
      teams: [
        [{ hero, col: 4, row: 7, line: 1, skills, policies: [null, null, null, null] }],
        [dummy('punchbag', 4, 4, 900, 0, 0, 1, 0)],
      ],
    });
    const caster = battle.units[0];
    for (let i = 0; i < 25; i++) step(battle);
    const seq = battle.log
      .filter((e) => e.type === 'ActionResolved' && e.unitId === caster.id)
      .map((e) => ({ tick: e.tick, skillId: e.skillId }));
    assert.deepEqual(seq, [
      { tick: 5, skillId: 'sk_l4_18A' },
      { tick: 10, skillId: 't18A' },
      { tick: 15, skillId: 'sk_l2_18A' },
      { tick: 20, skillId: 'sk_l3_18A' },
      { tick: 25, skillId: 'sk_l4_18A' },
    ]);
  }
});

test('h18A mirror symmetry across 30 seeds (1v1 and 2v2 with frontline tank) is 0:0:30', () => {
  const hero = MVP_HEROES.h18A;
  const tank = MVP_HEROES.h15A;
  const fullSkills = [...hero.chain, null];
  const tankSkills = [...tank.chain, null];

  for (const mode of ['1v1', '2v2']) {
    const makeMirror = (flip) => mode === '1v1'
      ? {
          flip,
          teams: [
            [{ hero, col: 4, row: 9, line: 1, skills: fullSkills, policies: [null, null, null, null] }],
            [{ hero, col: 4, row: 2, line: 1, skills: fullSkills, policies: [null, null, null, null] }],
          ],
        }
      : {
          flip,
          teams: [
            [
              { hero, col: 4, row: 8, line: 1, skills: fullSkills, policies: [null, null, null, null] },
              { hero: tank, col: 4, row: 6, line: 0, skills: tankSkills, policies: [null, null, null, null] },
            ],
            [
              { hero, col: 4, row: 3, line: 1, skills: fullSkills, policies: [null, null, null, null] },
              { hero: tank, col: 4, row: 5, line: 0, skills: tankSkills, policies: [null, null, null, null] },
            ],
          ],
        };

    let w0 = 0;
    let w1 = 0;
    let draws = 0;
    for (const seed of SEEDS) {
      const a = runBattle(seed, makeMirror(false));
      const b = runBattle(seed, makeMirror(true));
      if (a.winner === 0 && b.winner === 1) draws++;
      else if (a.winner === 1 && b.winner === 0) draws++;
      else if (a.winner === 2 && b.winner === 2) draws++;
      else if (a.winner === 0) w0++;
      else w1++;
    }
    assert.deepEqual([w0, w1, draws], [0, 0, 30], `${mode} mirror expected 0:0:30, got ${w0}:${w1}:${draws}`);
  }
});
