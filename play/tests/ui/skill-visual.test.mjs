import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MVP_HEROES, skillById } from '../../.test-dist/sim/content/index.js';
import { FACTION_EMBLEM_KEYS, factionEmblemSvg, skillVisualMeta } from '../../.test-dist/ui/skill-visual.js';

test('skillVisualMeta reports tier, scope, ownerHeroName, and ownerFaction without hero color tinting', () => {
  const h09 = MVP_HEROES.h09A;
  const talentMeta = skillVisualMeta(h09.talent);
  assert.equal(talentMeta.tier, 'l0');
  assert.equal(talentMeta.tierLabel, '天赋');
  assert.equal(talentMeta.scope, 'exclusive');
  assert.equal(talentMeta.scopeLabel, '专属');
  assert.equal(talentMeta.ownerHeroId, 'h09A');
  assert.equal(talentMeta.ownerHeroName, '时空行商·期票');
  assert.equal(talentMeta.ownerFaction, '派系·肆');

  const h17 = MVP_HEROES.h17A;
  const l4Meta = skillVisualMeta(h17.chain[2]);
  assert.equal(l4Meta.tier, 'l4');
  assert.equal(l4Meta.scope, 'exclusive');
  assert.equal(l4Meta.ownerFaction, '派系·捌');
  assert.match(l4Meta.cardClass, /skill-tier-l4/);
  assert.match(l4Meta.cardClass, /skill-scope-exclusive/);

  const genericL1 = skillVisualMeta(skillById('sk_l1_probe'));
  assert.equal(genericL1.tier, 'l1');
  assert.equal(genericL1.scope, 'generic');
  assert.equal(genericL1.scopeLabel, '通用');
  assert.equal(genericL1.ownerHeroId, null);
  assert.equal(genericL1.ownerHeroName, null);
  assert.equal(genericL1.ownerFaction, null);

  const genericL2 = skillVisualMeta(skillById('sk_l1_charge'));
  assert.equal(genericL2.tier, 'l2');
  assert.equal(genericL2.scope, 'generic');

  const factionL3 = skillVisualMeta(skillById('sk_l1_nightfall'));
  assert.equal(factionL3.tier, 'l3');
  assert.equal(factionL3.scope, 'faction');
  assert.equal(factionL3.scopeLabel, '派系·壹');
  assert.equal(factionL3.ownerFaction, '派系·壹');
  assert.equal(factionL3.isPassive, false);

  const passiveMeta = skillVisualMeta(skillById('sk_p_armor'));
  assert.equal(passiveMeta.tier, 'l1');
  assert.equal(passiveMeta.scope, 'generic');
  assert.equal(passiveMeta.isPassive, true);
  assert.match(passiveMeta.cardClass, /skill-is-passive/);

  const factionPassive = skillVisualMeta(skillById('sk_f9_interest'));
  assert.equal(factionPassive.tier, 'l3');
  assert.equal(factionPassive.scope, 'faction');
  assert.equal(factionPassive.scopeLabel, '派系·玖');
  assert.equal(factionPassive.isPassive, true);
});

test('factionEmblemSvg covers all 9 factions with valid inline SVG markup', () => {
  assert.equal(FACTION_EMBLEM_KEYS.length, 9);
  for (const faction of ['派系·壹', '派系·贰', '派系·叁', '派系·肆', '派系·伍', '派系·陆', '派系·柒', '派系·捌', '派系·玖']) {
    const svg = factionEmblemSvg(faction);
    assert.ok(svg && svg.startsWith('<svg ') && svg.endsWith('</svg>'), `missing SVG emblem for ${faction}`);
  }
  assert.equal(factionEmblemSvg('不存在的派系'), null);
});

test('styles.css and app.ts unify hero/skill cards with faction watermarks and remove owner color tint bars', () => {
  const css = fs.readFileSync('src/styles.css', 'utf8');
  for (const selector of [
    '.skill-id-pills',
    '.skill-tier-pill.tier-l0',
    '.skill-tier-pill.tier-l1',
    '.skill-tier-pill.tier-l2',
    '.skill-tier-pill.tier-l3',
    '.skill-tier-pill.tier-l4',
    '.skill-scope-pill.scope-exclusive',
    '.skill-scope-pill.scope-faction',
    '.skill-scope-pill.scope-generic',
    '.skill-passive-pill',
    '.game-hero-card',
    '.game-skill-card',
    '.card-faction-watermark',
    '.faction-pill',
    '.skill-card-head',
    '.skill-card-tags',
    '.offer-talent-chip',
    '@keyframes skill-l4-sheen',
  ]) {
    assert.ok(css.includes(selector), `missing CSS rule: ${selector}`);
  }
  assert.ok(!css.includes('--skill-owner-color'), 'hero owner color tinting variable must be removed');
  assert.match(css, /prefers-reduced-motion[\s\S]*\.skill-visual\.skill-tier-l4/);

  const appSrc = fs.readFileSync('src/ui/app.ts', 'utf8');
  assert.match(appSrc, /applyFactionWatermark\(card, hero\.faction\)/);
  assert.match(appSrc, /applyFactionWatermark\(card, options\.faction\)/);
  assert.match(appSrc, /applyFactionWatermark\(card, hero\?\.faction\)/);
  assert.match(appSrc, /applyFactionWatermark\(card, heroDef\.faction\)/);
  assert.match(appSrc, /unitSkillButton\('天赋', skillName\(hero\.talent\.id\), .* 'is-talent', hero\.talent\)/);
  assert.match(appSrc, /unitSkillButton\(levelLabel\(chainSkill\), skillName\(chainSkill\.id\), .* '', chainSkill\)/);
  assert.match(appSrc, /unitStatsBar\(\{ hp: hero\.hp, atk: hero\.atk, rate: hero\.rate, range: hero\.range, line: hero\.line \}\)/);
});
