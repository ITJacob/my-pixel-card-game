import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MVP_HEROES } from '../../.test-dist/sim/content/index.js';
import { CODEX_CATALOG, PLAYABLE_CATALOG } from '../../.test-dist/run/catalog.js';
import { STATUS_CODEX_LIST, ZONE_CODEX_LIST } from '../../.test-dist/view/codex-meta.js';
import {
  HERO_FACTIONS, HERO_FAMILIES, familiesForFaction, heroTaxonomy, sortHeroesByTaxonomy,
} from '../../.test-dist/view/hero-taxonomy.js';

test('hero taxonomy covers all 9 factions, 22 families, and 34 MVP heroes accurately', () => {
  assert.equal(HERO_FACTIONS.length, 9);
  assert.equal(HERO_FAMILIES.length, 22);

  const heroes = Object.values(MVP_HEROES);
  assert.equal(heroes.length, 34);
  const validCodes = new Set(HERO_FAMILIES.map((f) => f.code));
  for (const h of heroes) {
    const tax = heroTaxonomy(h.id, h.faction);
    assert.equal(tax.faction, h.faction, `${h.id} faction mismatch`);
    assert.ok(validCodes.has(tax.familyCode), `${h.id} invalid familyCode ${tax.familyCode}`);
    assert.ok(tax.factionIndex >= 1 && tax.factionIndex <= 9);
    assert.ok(tax.familyName && tax.familyId && tax.factionThesis);
  }

  assert.equal(familiesForFaction().length, 22);
  assert.equal(familiesForFaction('派系·壹').length, 3);
  assert.equal(familiesForFaction('派系·陆').length, 1);
  assert.equal(familiesForFaction('派系·捌').length, 5);

  const sorted = sortHeroesByTaxonomy(heroes);
  assert.equal(sorted.length, 34);
  for (let i = 1; i < sorted.length; i++) {
    const prev = heroTaxonomy(sorted[i - 1].id, sorted[i - 1].faction);
    const cur = heroTaxonomy(sorted[i].id, sorted[i].faction);
    const ok = prev.factionIndex < cur.factionIndex
      || (prev.factionIndex === cur.factionIndex && prev.familyCode < cur.familyCode)
      || (prev.factionIndex === cur.factionIndex && prev.familyCode === cur.familyCode && sorted[i - 1].id < sorted[i].id);
    assert.ok(ok, `sortHeroesByTaxonomy out of order at ${sorted[i - 1].id} -> ${sorted[i].id}`);
  }
});

test('game client and Wiki codex hide archived/non-shop skills and wire faction/family hero grouping', () => {
  const appSrc = fs.readFileSync('src/ui/app.ts', 'utf8');
  assert.ok(!appSrc.includes('CODEX_CATALOG'), 'game client app.ts should not import/render CODEX_CATALOG');
  assert.ok(!appSrc.includes('商店外'), 'game client codex must not render 商店外 labels');
  assert.match(appSrc, /PLAYABLE_CATALOG\.filter/);
  assert.match(appSrc, /codex-hero-group/);
  assert.match(appSrc, /codex-faction-row/);
  assert.match(appSrc, /codex-family-row/);
  assert.match(appSrc, /codex-skill-scope-group/);
  assert.match(appSrc, /codex-group-header/);

  const wikiCodex = fs.readFileSync('../wiki/codex.js', 'utf8');
  assert.ok(!wikiCodex.includes('商店外'), 'wiki codex.js must not show 商店外');
  assert.ok(!wikiCodex.includes("'isolated'"), 'wiki codex.js must not expose isolated scope filter');
  assert.match(wikiCodex, /按派系分组/);
  assert.match(wikiCodex, /按家族分组/);
  assert.match(wikiCodex, /英雄专属/);
});

test('status and zone codex usage lists exclude archived/non-shop skill names', () => {
  const playableIds = new Set(PLAYABLE_CATALOG.map((e) => e.skill.id));
  const activeNames = new Set([
    ...Object.values(MVP_HEROES).flatMap((h) => [h.talent.name, ...(h.chain ?? []).map((s) => s.name)]),
    ...PLAYABLE_CATALOG.map((e) => e.skill.name ?? e.skill.displayName ?? e.skill.id),
  ]);
  const archivedOnlyNames = new Set(
    CODEX_CATALOG
      .filter((e) => !playableIds.has(e.skill.id))
      .map((e) => e.skill.name ?? e.skill.displayName)
      .filter((name) => name && !activeNames.has(name)),
  );
  assert.ok(archivedOnlyNames.size > 0, 'expected some archived-only skill names to check against');

  for (const entry of [...STATUS_CODEX_LIST, ...ZONE_CODEX_LIST]) {
    for (const ref of [...entry.producedBy, ...entry.readBy]) {
      assert.equal(archivedOnlyNames.has(ref), false, `codex entry ${entry.id} references archived skill "${ref}"`);
    }
  }
});
