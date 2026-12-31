import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MVP_HEROES, skillById } from '../../.test-dist/sim/content/index.js';
import { skillVisualMeta } from '../../.test-dist/ui/skill-visual.js';

test('skillVisualMeta distinguishes L0/L1/L2/L3/L4 tiers and exclusive vs generic scope with hero owner colors', () => {
  const h09 = MVP_HEROES.h09A;
  const talentMeta = skillVisualMeta(h09.talent);
  assert.equal(talentMeta.tier, 'l0');
  assert.equal(talentMeta.tierLabel, '天赋');
  assert.equal(talentMeta.scope, 'exclusive');
  assert.equal(talentMeta.scopeLabel, '专属');
  assert.equal(talentMeta.ownerHeroId, 'h09A');
  assert.equal(talentMeta.ownerColorHex, '#9c8432');

  const l2Meta = skillVisualMeta(h09.chain[0]);
  assert.equal(l2Meta.tier, 'l2');
  assert.equal(l2Meta.scope, 'exclusive');
  assert.equal(l2Meta.ownerColorHex, '#9c8432');

  const l3Meta = skillVisualMeta(h09.chain[1]);
  assert.equal(l3Meta.tier, 'l3');
  assert.equal(l3Meta.scope, 'exclusive');

  const l4Meta = skillVisualMeta(h09.chain[2]);
  assert.equal(l4Meta.tier, 'l4');
  assert.equal(l4Meta.scope, 'exclusive');
  assert.match(l4Meta.cardClass, /skill-tier-l4/);
  assert.match(l4Meta.cardClass, /skill-scope-exclusive/);

  const genericL1 = skillVisualMeta(skillById('sk_l1_probe'));
  assert.equal(genericL1.tier, 'l1');
  assert.equal(genericL1.scope, 'generic');
  assert.equal(genericL1.scopeLabel, '通用');
  assert.equal(genericL1.ownerHeroId, null);
  assert.equal(genericL1.ownerColorHex, null);

  const genericL2 = skillVisualMeta(skillById('sk_l1_charge'));
  assert.equal(genericL2.tier, 'l2');
  assert.equal(genericL2.scope, 'generic');

  const genericL3 = skillVisualMeta(skillById('sk_l1_nightfall'));
  assert.equal(genericL3.tier, 'l3');
  assert.equal(genericL3.scope, 'generic');
});

test('styles.css defines distinct visual rules for L0-L4 tiers and exclusive vs generic scope with reduced-motion fallback', () => {
  const css = fs.readFileSync('src/styles.css', 'utf8');
  for (const selector of [
    '.skill-id-pills',
    '.skill-tier-pill.tier-l0',
    '.skill-tier-pill.tier-l1',
    '.skill-tier-pill.tier-l2',
    '.skill-tier-pill.tier-l3',
    '.skill-tier-pill.tier-l4',
    '.skill-scope-pill.scope-exclusive',
    '.skill-scope-pill.scope-generic',
    '.skill-visual.skill-tier-l0',
    '.skill-visual.skill-tier-l4',
    '.skill-visual.skill-scope-exclusive',
    '.skill-visual.skill-scope-generic',
    '@keyframes skill-l4-sheen',
  ]) {
    assert.ok(css.includes(selector), `missing CSS rule: ${selector}`);
  }
  assert.match(css, /prefers-reduced-motion[\s\S]*\.skill-visual\.skill-tier-l4/);
});
