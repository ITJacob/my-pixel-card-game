import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildWiki, verifyWikiPackage } = require('../proto/build-wiki.cjs');
const { buildEntitiesPayload, renderEntitiesJs } = require('../proto/build-wiki-entities.cjs');

test('committed Wiki snapshot matches source-backed entities and full package self-check', () => {
  const publicWiki = path.resolve('public/wiki');
  const summary = verifyWikiPackage(publicWiki);
  assert.equal(summary.pages, 9);
  assert.ok(summary.staticIndexCount >= 100);

  const entitiesText = fs.readFileSync(path.join(publicWiki, 'entities.js'), 'utf8');
  const freshEntities = renderEntitiesJs(buildEntitiesPayload());
  assert.equal(entitiesText, freshEntities, 'committed entities.js must be regenerated from play/src/sim/content, not hand-edited');

  const sandbox = { window: {} };
  new Function('window', entitiesText)(sandbox.window);
  const data = sandbox.window.WIKI_ENTITIES;
  assert.equal(data.skills.length, 130);
  assert.equal(data.meta.shopSkillCount, 130);
  assert.equal(data.meta.isolatedSkillCount, 0);
  assert.ok(data.skills.every((s) => s.inShop), 'all wiki skills must be active shop skills');
  assert.equal(data.skills.filter((s) => s.isMvpChain && s.inShop).length, 102);
  assert.equal(data.statuses.length, 12);
  assert.equal(data.ruleStatuses.length, 30);
  assert.equal(data.zones.length, 6);
  assert.equal(data.zones.filter((z) => z.implemented).length, 6);
  assert.equal(data.meta.zoneCount, 6);
  assert.equal(data.meta.totalStatusCodexCount, 42);
  assert.equal(data.enemies.length, 31);
  assert.ok(data.statuses.some((s) => s.id === 'st_breach'));
  const byId = new Map(data.skills.map((s) => [s.id, s]));
  for (const archivedId of ['sk_f08_pasture', 'sk_f01_ledger', 'sk_l2_t1_vanguard']) {
    assert.equal(byId.has(archivedId), false, `archived/non-shop skill ${archivedId} must be hidden from Wiki`);
  }
  assert.match(byId.get('sk_l1_charge').bandTag, /反制/);
  assert.match(byId.get('sk_l1_siege').bandTag, /兑现/);
  assert.match(byId.get('sk_l1_siege').chainTag, /L2/);
  assert.equal(data.mvpHeroes.length, 34);
  assert.equal(data.heroFactions.length, 9);
  assert.equal(data.heroFamilies.length, 22);
  for (let i = 0; i < data.mvpHeroes.length; i++) {
    const h = data.mvpHeroes[i];
    assert.ok(h.faction && Number.isInteger(h.factionIndex) && h.familyCode && h.familyId && h.familyName, `hero ${h.id} missing taxonomy`);
    if (i > 0) {
      const prev = data.mvpHeroes[i - 1];
      const orderOk = prev.factionIndex < h.factionIndex
        || (prev.factionIndex === h.factionIndex && prev.familyCode < h.familyCode)
        || (prev.factionIndex === h.factionIndex && prev.familyCode === h.familyCode && prev.id < h.id);
      assert.ok(orderOk, `heroes not sorted by taxonomy: ${prev.id} before ${h.id}`);
    }
  }
});

test('buildWiki replaces the whole target directory and produces byte-identical package', () => {
  const publicWiki = path.resolve('public/wiki');
  const committedBefore = fs.readFileSync(path.join(publicWiki, 'entities.js'), 'utf8');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mpcg-wiki-test-'));
  try {
    const outDir = path.join(root, 'wiki-out');
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'obsolete-stale-file.txt'), 'must be removed by full directory swap');

    const result = buildWiki({ outDir });
    assert.equal(result.outDir, path.resolve(outDir));
    assert.equal(fs.existsSync(path.join(outDir, 'obsolete-stale-file.txt')), false);
    verifyWikiPackage(outDir);

    for (const rel of ['entities.js', 'index.html', 'mechanics.html', 'enemies.html', 'app.js', 'codex.js', 'style.css', 'assets/hex-field.svg']) {
      assert.ok(
        fs.readFileSync(path.join(outDir, rel)).equals(fs.readFileSync(path.join(publicWiki, rel))),
        `${rel} generated package differs from committed public/wiki`,
      );
    }
    assert.equal(fs.readFileSync(path.join(publicWiki, 'entities.js'), 'utf8'), committedBefore, 'custom --out must not touch public/wiki');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
