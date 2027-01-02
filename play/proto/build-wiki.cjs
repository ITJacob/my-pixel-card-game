'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { buildEntitiesPayload, renderEntitiesJs } = require('./build-wiki-entities.cjs');

const ROOT = path.resolve(__dirname, '../..');
const SOURCE_DIR = path.join(ROOT, 'wiki');
const DEFAULT_OUT_DIR = path.join(ROOT, 'play/public/wiki');
const HEX_SVG_SOURCE = path.join(ROOT, 'docs/assets/hex-field.svg');
const HTML_PAGES = [
  'index.html', 'gameplay.html', 'mechanics.html', 'heroes.html', 'enemies.html',
  'skills.html', 'effects.html', 'statuses.html', 'glossary.html',
];

function listFiles(dir, base = dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, base));
    else if (entry.isFile()) out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out.sort();
}

function idsOf(html) {
  const ids = new Set();
  const pattern = /\bid="([^"]+)"/g;
  let match;
  while ((match = pattern.exec(html))) ids.add(match[1]);
  return ids;
}

function verifyWikiPackage(dir) {
  const assert = (cond, msg) => { if (!cond) throw new Error(`WIKI PACKAGE SELF-CHECK FAIL: ${msg}`); };
  const sourceFiles = listFiles(SOURCE_DIR).filter((file) => file !== 'entities.js' && file !== 'assets/hex-field.svg');
  const expectedFiles = [...sourceFiles, 'assets/hex-field.svg', 'entities.js'].sort();
  const actualFiles = listFiles(dir);
  assert(JSON.stringify(actualFiles) === JSON.stringify(expectedFiles),
    `package file set mismatch: ${JSON.stringify(actualFiles)}`);

  const hexBytes = fs.readFileSync(HEX_SVG_SOURCE);
  const outHex = fs.readFileSync(path.join(dir, 'assets/hex-field.svg'));
  assert(hexBytes.equals(outHex), 'hex-field.svg must be copied verbatim from docs/assets');
  assert(outHex.toString('utf8').includes('width="590" height="490"'), 'hex-field.svg must be 590x490');

  const htmlByName = {};
  const idsByName = {};
  for (const page of HTML_PAGES) {
    assert(actualFiles.includes(page), `missing page ${page}`);
    const html = fs.readFileSync(path.join(dir, page), 'utf8');
    htmlByName[page] = html;
    const ids = idsOf(html);
    const rawIdCount = (html.match(/\bid="[^"]+"/g) || []).length;
    assert(ids.size === rawIdCount, `duplicate id in ${page}`);
    idsByName[page] = ids;

    assert(!html.includes('2026-12-21') && !html.includes('2026-12-23') && !html.includes('2026-12-25') && html.includes('2026-12-26'), `date marker mismatch in ${page}`);
    assert(!html.includes('.cjs'), `prototype .cjs reference remains in ${page}`);
    assert(!html.includes('间隔'), `停用词「间隔」remains in ${page}`);

    const ariaPattern = /\baria-labelledby="([^"]+)"/g;
    let ariaMatch;
    while ((ariaMatch = ariaPattern.exec(html))) {
      for (const id of ariaMatch[1].trim().split(/\s+/)) {
        assert(ids.has(id), `broken aria-labelledby "${id}" in ${page}`);
      }
    }
  }

  for (const page of HTML_PAGES) {
    const html = htmlByName[page];
    const linkPattern = /\b(?:href|src)="([^"]+)"/g;
    let match;
    while ((match = linkPattern.exec(html))) {
      const raw = match[1];
      if (/^(?:https?:|mailto:|data:|tel:)/i.test(raw) || raw.startsWith('//')) continue;
      const [targetPart, hashPart] = raw.split('#');
      if (!targetPart) {
        assert(!hashPart || idsByName[page].has(decodeURIComponent(hashPart)), `missing local anchor #${hashPart} in ${page}`);
        continue;
      }
      const targetPath = path.resolve(path.dirname(path.join(dir, page)), targetPart);
      assert(targetPath.startsWith(dir + path.sep) && fs.existsSync(targetPath), `broken link ${raw} in ${page}`);
      if (hashPart && targetPath.endsWith('.html')) {
        const targetName = path.basename(targetPath);
        const targetIds = idsByName[targetName] || idsOf(fs.readFileSync(targetPath, 'utf8'));
        assert(targetIds.has(decodeURIComponent(hashPart)), `missing target anchor ${raw} from ${page}`);
      }
    }
  }

  const appJs = fs.readFileSync(path.join(dir, 'app.js'), 'utf8');
  const codexJs = fs.readFileSync(path.join(dir, 'codex.js'), 'utf8');
  assert(!appJs.includes('.cjs') && !appJs.includes('间隔'), 'app.js retains prototype source or forbidden word');
  assert(!codexJs.includes('.cjs') && !codexJs.includes('间隔'), 'codex.js retains prototype source or forbidden word');
  new Function(appJs);
  new Function(codexJs);

  const staticIndexPattern = /\{\s*title:\s*"(?:[^"\\]|\\.)*",\s*page:\s*"([^"]+)",\s*anchor:\s*"([^"]+)"/g;
  let indexMatch;
  let staticIndexCount = 0;
  while ((indexMatch = staticIndexPattern.exec(appJs))) {
    staticIndexCount++;
    const pageName = `${indexMatch[1]}.html`;
    assert(htmlByName[pageName], `search index target missing ${pageName}`);
    assert(indexMatch[2].startsWith('#') && idsByName[pageName].has(indexMatch[2].slice(1)),
      `search index anchor missing ${pageName}${indexMatch[2]}`);
  }
  assert(staticIndexCount > 80, `static search index unexpectedly small (${staticIndexCount})`);

  assert(htmlByName['mechanics.html'].includes('width="590" height="490"'), 'mechanics svg size not 490');
  assert(htmlByName['mechanics.html'].includes('offset (col,row)') && !htmlByName['mechanics.html'].includes('axial(q,r)'), 'mechanics offset coordinates');
  assert(htmlByName['gameplay.html'].includes('截断 3 层') && htmlByName['gameplay.html'].includes('1..4 人'), 'gameplay rules sync');
  assert(!htmlByName['effects.html'].includes('只有 <span class="mono">damage</span> 改 HP'), 'effects heal contradiction remains');
  assert(htmlByName['effects.html'].includes('mount_status') && htmlByName['effects.html'].includes('detonate_category'), '9 effect verbs missing');
  assert(!htmlByName['heroes.html'].includes('迁入正式客户端时会回调治疗量'), 'stale hero migration note remains');

  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(dir, 'entities.js'), 'utf8'), sandbox, { filename: 'entities.js' });
  const entities = sandbox.window.WIKI_ENTITIES;
  assert(entities && entities.skills.length === 130 && entities.statuses.length === 12
    && entities.ruleStatuses.length === 30 && entities.zones.length === 6
    && entities.mvpHeroes.length === 34 && entities.enemies.length === 31,
    'generated entities parse/count check failed');
  assert(entities.skills.every((s) => s.inShop) && entities.meta.shopSkillCount === 130 && entities.meta.isolatedSkillCount === 0, 'shop-only skills check');
  assert(entities.statuses.some((s) => s.id === 'st_breach' && s.duration === 10), 'st_breach check');

  return { files: actualFiles.length, pages: HTML_PAGES.length, staticIndexCount };
}

function buildWiki(options = {}) {
  const outDir = path.resolve(options.outDir || DEFAULT_OUT_DIR);
  const parentDir = path.dirname(outDir);
  fs.mkdirSync(parentDir, { recursive: true });
  const token = `${process.pid}-${Date.now()}`;
  const stageDir = path.join(parentDir, `.wiki-stage-${token}`);
  const backupDir = path.join(parentDir, `.wiki-backup-${token}`);

  try {
    fs.rmSync(stageDir, { recursive: true, force: true });
    fs.mkdirSync(stageDir, { recursive: true });
    for (const file of listFiles(SOURCE_DIR)) {
      if (file === 'entities.js' || file === 'assets/hex-field.svg') continue;
      const dest = path.join(stageDir, ...file.split('/'));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(path.join(SOURCE_DIR, ...file.split('/')), dest);
    }
    fs.mkdirSync(path.join(stageDir, 'assets'), { recursive: true });
    fs.copyFileSync(HEX_SVG_SOURCE, path.join(stageDir, 'assets/hex-field.svg'));

    const payload = buildEntitiesPayload();
    fs.writeFileSync(path.join(stageDir, 'entities.js'), renderEntitiesJs(payload), 'utf8');
    const verification = verifyWikiPackage(stageDir);

    if (fs.existsSync(outDir)) {
      fs.renameSync(outDir, backupDir);
      try {
        fs.renameSync(stageDir, outDir);
      } catch (error) {
        fs.renameSync(backupDir, outDir);
        throw error;
      }
      fs.rmSync(backupDir, { recursive: true, force: true });
    } else {
      fs.renameSync(stageDir, outDir);
    }

    return { outDir, verification, meta: payload.meta };
  } finally {
    fs.rmSync(stageDir, { recursive: true, force: true });
    if (fs.existsSync(backupDir) && !fs.existsSync(outDir)) {
      fs.renameSync(backupDir, outDir);
    }
  }
}

module.exports = { buildWiki, verifyWikiPackage, DEFAULT_OUT_DIR, HTML_PAGES };

if (require.main === module) {
  const args = process.argv.slice(2);
  const outIndex = args.indexOf('--out');
  const outDir = outIndex >= 0 && args[outIndex + 1] ? args[outIndex + 1] : undefined;
  const result = buildWiki({ outDir });
  console.log(`[wiki] 整目录替换完成：${result.outDir}（${result.verification.files} 个文件，${result.verification.pages} 页）`);
  console.log(`[wiki] 自检通过：静态搜索索引 ${result.verification.staticIndexCount} 条 0 断链；技能 ${result.meta.skillCount}（商店 ${result.meta.shopSkillCount}）/ 状态 ${result.meta.totalStatusCodexCount}（自治 ${result.meta.statusCount} + 规则 ${result.meta.ruleStatusCount}）/ 格域 ${result.meta.zoneCount}（已实装 ${result.meta.implementedZoneCount}）/ 英雄 ${result.meta.mvpHeroCount} / 敌方 ${result.meta.enemyCount}`);
}
