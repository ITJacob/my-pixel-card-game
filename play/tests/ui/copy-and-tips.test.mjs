import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MVP_HEROES, STATUS_LIST, describeSkill } from '../../.test-dist/sim/index.js';
import { relatedStatuses, skillSummary, statusFullText, statusName } from '../../.test-dist/view/labels.js';

const RAW_KEYS_RE = /\bst_[a-z0-9_]+|\bon_(applied|tick|expire|damaged|opportunity|kill)\b|\b(refresh|independent|stackPolicy|maxStacks|StatusDef)\b|\b[a-z]+_[a-z]+\b/;
const STATUS_TOKEN_RE = /\b(prey|dawn|root|sewage|affliction|breach|ledger|vigil|quarry|lease|debt|ban|hack|appraise|oath|shepherd|appetite|snare|waybill)\b/;

test('skill copy embeds potion/status/mark effects inline and uses natural wording', () => {
  const h14Talent = MVP_HEROES.h14A.talent;
  assert.match(skillSummary(h14Talent), /预服药/);
  assert.match(skillSummary(h14Talent), /回 8 血/);
  assert.match(skillSummary(h14Talent), /量表 \+14/);
  assert.doesNotMatch(skillSummary(h14Talent), /预服增益状态/);

  const h05L2 = MVP_HEROES.h05B.chain.find((s) => s.id === 'sk_l2_05B');
  assert.match(h05L2.describe, /不能自主移动/);

  const h21L4 = MVP_HEROES.h21A.chain.find((s) => s.id === 'sk_l4_21A');
  assert.match(h21L4.describe, /污水/);
  for (const hero of Object.values(MVP_HEROES)) {
    for (const skill of [hero.talent, ...(hero.chain ?? [])]) {
      assert.equal(skill.describe, describeSkill(skill));
      assert.doesNotMatch(skillSummary(skill), RAW_KEYS_RE, `${skill.id} card text leaked raw key`);
      assert.doesNotMatch(skillSummary(skill), STATUS_TOKEN_RE, `${skill.id} card text leaked category token`);
      assert.doesNotMatch(skillSummary(skill), /间隔/);
    }
  }
});

test('relatedStatuses separates applied vs condition-read marks, deduplicates by category and stays Chinese', () => {
  const talentRel = relatedStatuses(MVP_HEROES.h14A.talent);
  const dawnItems = talentRel.filter((item) => item.name === '预服药');
  assert.equal(dawnItems.length, 1, 'same potion applied and read by talent appears once');
  assert.equal(dawnItems[0].role, 'apply');

  const l3Rel = relatedStatuses(MVP_HEROES.h14A.chain.find((s) => s.id === 'sk_l3_14A'));
  assert.ok(l3Rel.some((item) => item.name === '预服药' && item.role === 'read'), 'L3 marks potion as condition-read');
  assert.match(l3Rel.find((item) => item.role === 'read').full, /自己不会挂上它/);

  const h05TalentRel = relatedStatuses(MVP_HEROES.h05B.talent);
  assert.ok(h05TalentRel.some((item) => item.kind === 'zone'), 'talent zone effect has zone related info');

  for (const status of STATUS_LIST) {
    const text = statusFullText(status);
    assert.ok(text.includes(statusName(status.id)));
    assert.ok(text.length >= 30);
    assert.doesNotMatch(text, RAW_KEYS_RE);
    assert.doesNotMatch(text, STATUS_TOKEN_RE);
    assert.doesNotMatch(text, /间隔|tick/);
  }
  const sewageText = statusFullText(STATUS_LIST.find((s) => s.id === 'st_sewage'));
  assert.match(sewageText, /每 4 拍/);
  assert.match(sewageText, /4 点伤害/);
});

test('UI replaces native selects with custom pickers, embeds status chips and uses popover tips', () => {
  const source = readFileSync('src/ui/app.ts', 'utf8');
  assert.ok(!source.includes("createElement('select')"), 'app.ts must not create native <select> elements');
  assert.ok(!source.includes('<select'), 'app.ts must not render <select> markup');
  for (const marker of ['slot-pick-btn', 'codex-level-btn', 'relatedStatuses', 'statusFullText', 'attachTip', 'helpDot', 'closeTipsNow', 'openEnemyDetailModal', 'modal-back-btn', 'encounter-unit-grid', 'opening-card-head']) {
    const target = marker === 'modal-back-btn' ? readFileSync('src/ui/dialog.ts', 'utf8') : source;
    assert.ok(target.includes(marker), `should wire ${marker}`);
  }
  assert.ok(!source.includes('tipChip'), 'app.ts must not use legacy tooltip tipChip popups');
  assert.ok(!source.includes('buildSkillTipContent'), 'app.ts must not use legacy buildSkillTipContent popups');
  for (const removed of ['policyControls', 'policy-chip', '沿用缺省', '覆盖策略']) {
    assert.ok(!source.includes(removed), `manual policy override UI should be removed: ${removed}`);
  }
  for (const stale of ['shop-odds-line', 'shop-quota-line', 'shop-active-only-hint', 'rosterSummaryStrip', 'formationSwapMode', 'swap-mode-btn', 'intel-modal-backdrop']) {
    assert.ok(!source.includes(stale), `stale verbose block should be removed: ${stale}`);
  }
  for (const synced of ['./icons.js', 'unitStatsBar', 'skillMetaBar', 'codexEnemyTier', 'codexStatusGroup', 'STATUS_CODEX_LIST', 'ZONE_CODEX_LIST', 'codex-status-btn', "id: 'zones'"]) {
    assert.ok(source.includes(synced), `app.ts should wire synced icon/inline-enemy/codex feature: ${synced}`);
  }
  const wikiCodex = readFileSync('../wiki/codex.js', 'utf8');
  const wikiCodexCode = wikiCodex.replace(/\/\/.*$/gm, '');
  assert.ok(!wikiCodexCode.includes("createElement('select')"), 'wiki/codex.js must not create native <select>');
  assert.ok(!/<select[\s>]/i.test(wikiCodexCode), 'wiki/codex.js must not render <select markup');
  assert.ok(wikiCodex.includes('initEnemies'), 'wiki/codex.js should define initEnemies');
  assert.ok(wikiCodex.includes('initRuleStatuses'), 'wiki/codex.js should define initRuleStatuses');
  assert.ok(wikiCodex.includes('initZones'), 'wiki/codex.js should define initZones');
  const tipsSource = readFileSync('src/ui/tips.ts', 'utf8');
  assert.ok(tipsSource.includes('document.body.append(popoverEl)'));
  assert.ok(tipsSource.includes("event.key === 'Escape'"));
  const css = readFileSync('src/styles.css', 'utf8');
  for (const cls of [
    '.tip-popover', '.slot-pick-btn', '.tip-chip', '.codex-tier-group[hidden]', '.codex-status-group[hidden]',
    '.codex-zone-card', '.sidebar-panel-body', '.sidebar-enemy-switcher', '.encounter-picker',
    '.game-detail-modal', '.enemy-unit-chips',
  ]) {
    assert.ok(css.includes(cls), `styles.css should define ${cls}`);
  }
  assert.ok(css.includes('display: none !important'), 'hidden filter groups must override inline-flex');
  assert.ok(!css.includes('.prep-meta-line { display: none; }'), 'prep dual enemy choice bar must stay visible on narrow/short screens');
  assert.ok(!css.includes('.skill-shop-tab { overflow-y: auto; }'), 'shop tab must not rely on scrollbars');
  assert.ok(!css.includes('.formation-tab { overflow-y: auto; }'), 'formation tab must not rely on scrollbars');
});

test('native browser alert/confirm are replaced by styled game dialog and detail modal supports portrait-first zero-scroll layout', () => {
  for (const file of ['src/ui/app.ts', 'src/view/battle-view.ts', 'src/view/hud.ts', 'src/ui/dialog.ts', 'src/ui/tips.ts']) {
    const text = readFileSync(file, 'utf8');
    assert.ok(!text.includes('window.confirm'), `${file} must not use window.confirm`);
    assert.ok(!text.includes('window.alert'), `${file} must not use window.alert`);
    assert.ok(!text.includes('window.prompt'), `${file} must not use window.prompt`);
  }
  const dialog = readFileSync('src/ui/dialog.ts', 'utf8');
  for (const marker of ['game-dialog-backdrop', 'game-dialog-confirm', 'game-dialog-cancel', 'Escape', 'confirmDialog', 'showContentModal', 'game-detail-modal']) {
    assert.ok(dialog.includes(marker), `dialog.ts should include ${marker}`);
  }
  const app = readFileSync('src/ui/app.ts', 'utf8');
  for (const marker of [
    'showContentModal', 'openSkillDetailModal', 'openShopBuyModal', 'openHeroDetailModal', 'openEnemyDetailModal',
    'enemy-unit-chips', 'buildCodexUnitCard', 'unitSkillButton', 'statusBadgesRow', 'unit-selector-strip', 'unit-detail-card',
  ]) {
    assert.ok(app.includes(marker), `app.ts should wire ${marker}`);
  }
  assert.ok(!app.includes('relatedStatusChips'), 'status tags must be flat non-popup badges, not separate tooltip chips');
  const css = readFileSync('src/styles.css', 'utf8');
  for (const cls of ['.unit-skill-btn', '.unit-skill-grid', '.status-badge', '.unit-detail-card', '.unit-selector-strip', '.unit-role-badge']) {
    assert.ok(css.includes(cls), `styles.css should define ${cls}`);
  }
  assert.ok(!css.includes('.card-inline-summary'), 'shop/loadout cards must not render overflowing inline summary paragraphs');
  assert.ok(css.includes('.game-dialog-backdrop') && css.includes('.game-dialog-confirm.is-danger'));
  assert.ok(css.includes('pointer-events: none !important'), 'tip popover must not intercept button clicks');
  assert.ok(
    css.includes('grid-auto-rows: minmax(104px, auto)') && css.includes('.skill-offer:last-child:nth-child(odd)'),
    'shop grid must allocate balanced non-overlapping rows for 5 offers',
  );
});
