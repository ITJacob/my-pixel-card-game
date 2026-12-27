import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PREP_NAV_ITEMS, shellPresentationFor } from '../../.test-dist/ui/shell-layout.js';
import { isLandscapeOrientation } from '../../.test-dist/ui/orientation.js';
import { cellAtPoint, hexToPixel } from '../../.test-dist/view/coordinates.js';
import { isValidRunState } from '../../.test-dist/persistence.js';
import {
  createRun, chooseOpeningHero, chooseEnemy, prepareBattle, setHeroPosition,
} from '../../.test-dist/run/index.js';

test('portrait shell presentation moves prep windows and bottom nav in and out together', () => {
  assert.deepEqual(PREP_NAV_ITEMS.map((item) => item.label), ['布局', '装配', '商店']);
  assert.deepEqual(PREP_NAV_ITEMS.map((item) => item.id), ['formation', 'loadout', 'skill-shop']);

  const opening = shellPresentationFor({ screen: 'opening', prepTab: 'formation', battleActive: false });
  assert.deepEqual(opening, {
    activeWindow: 'opening', bottomNavVisible: false, formationInteractive: false, battleInProgress: false,
  });

  for (const screen of ['preparation', 'choose-enemy']) {
    for (const item of PREP_NAV_ITEMS) {
      const state = shellPresentationFor({ screen, prepTab: item.id, battleActive: false });
      assert.equal(state.activeWindow, item.id);
      assert.equal(state.bottomNavVisible, true);
      assert.equal(state.formationInteractive, item.id === 'formation');
      assert.equal(state.battleInProgress, false);
    }
  }

  const fighting = shellPresentationFor({ screen: 'battle', prepTab: 'loadout', battleActive: true });
  assert.equal(fighting.activeWindow, null);
  assert.equal(fighting.bottomNavVisible, false);
  assert.equal(fighting.formationInteractive, false);
  assert.equal(fighting.battleInProgress, true);

  const returned = shellPresentationFor({ screen: 'preparation', prepTab: 'formation', battleActive: false });
  assert.equal(returned.activeWindow, 'formation');
  assert.equal(returned.bottomNavVisible, true);
  assert.equal(returned.battleInProgress, false);

  const ended = shellPresentationFor({ screen: 'run-end', prepTab: 'skill-shop', battleActive: false });
  assert.equal(ended.activeWindow, 'run-end');
  assert.equal(ended.bottomNavVisible, false);
});

test('landscape viewports are identified as blocked and square/portrait are allowed', () => {
  assert.equal(isLandscapeOrientation(844, 390), true);
  assert.equal(isLandscapeOrientation(740, 360), true);
  assert.equal(isLandscapeOrientation(390, 844), false);
  assert.equal(isLandscapeOrientation(390, 390), false);
  assert.equal(isLandscapeOrientation(0, 800), false);
  assert.equal(isLandscapeOrientation(Number.NaN, 800), false);
});

test('cellAtPoint maps every hex center back to its logical cell and rejects far points', () => {
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 9; col++) {
      const center = hexToPixel({ col, row });
      assert.deepEqual(cellAtPoint(center), { col, row });
      assert.deepEqual(cellAtPoint({ x: center.x + 7, y: center.y - 6 }), { col, row });
    }
  }
  assert.equal(cellAtPoint({ x: -500, y: -500 }), null);
  assert.equal(cellAtPoint({ x: Number.NaN, y: 0 }), null);
});

test('round-1 layout can preview and adjust formation before confirming enemy and starting battle', () => {
  const created = createRun(20261227);
  const opened = chooseOpeningHero(created, created.opening[0]).state;
  assert.equal(opened.mode, 'choose_enemy');
  assert.equal(opened.enemy, null);

  const occupied = new Set(Object.values(opened.roster).map((hero) => `${hero.col},${hero.row}`));
  let target = null;
  for (let row = 6; row < 12 && !target; row++) {
    for (let col = 0; col < 9; col++) {
      if (!occupied.has(`${col},${row}`)) {
        target = { col, row };
        break;
      }
    }
  }
  const moved = setHeroPosition(opened, opened.team[0], target.col, target.row);
  assert.equal(moved.ok, true);
  assert.equal(moved.state.mode, 'choose_enemy');

  const previewed = { ...moved.state, selectedEnemyId: opened.enemyChoices[1].id };
  assert.equal(isValidRunState(previewed), true);
  assert.equal(previewed.enemy, null, 'previewing an enemy option does not prematurely commit battle mode');

  const committed = chooseEnemy(previewed, previewed.selectedEnemyId);
  assert.equal(committed.ok, true);
  assert.equal(committed.state.mode, 'battle');
  assert.equal(committed.state.enemy.id, opened.enemyChoices[1].id);
  assert.doesNotThrow(() => prepareBattle(committed.state));
  assert.equal(setHeroPosition(committed.state, committed.state.team[0], target.col, target.row).ok, false);
});

test('source and CSS wire persistent battlefield, sliding windows, in-layout start controls and portrait lock', () => {
  const app = readFileSync('src/ui/app.ts', 'utf8');
  const view = readFileSync('src/view/battle-view.ts', 'utf8');
  const css = readFileSync('src/styles.css', 'utf8');
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));

  assert.equal(manifest.orientation, 'portrait');
  for (const marker of [
    'ensureRunShell', 'game-bottom-nav', 'prepWindowEls', 'shellPresentationFor', 'startFromLayout',
    'updateBattlefieldPreview', 'handleBoardTap', 'handleBoardDragMove', 'syncShellPresentation',
    'formationCollapsed', 'formation-collapse-btn', '--run-topbar-h',
  ]) {
    assert.ok(app.includes(marker), `app.ts should wire ${marker}`);
  }
  assert.ok(!app.includes('renderHexMap'), 'formation must operate directly on the persistent battlefield, not a duplicate SVG board');
  assert.ok(!app.includes('previewTimer'), 'post-battle return must not stall on a delayed preview timer');
  assert.ok(!app.includes('openEnemyUnitModal'), 'dead openEnemyUnitModal helper should be removed');
  assert.ok(!app.includes('inlineEnemyPanel'), 'dead inlineEnemyPanel helper should be removed');

  const switchSlice = app.slice(app.indexOf('private switchPrepTab('), app.indexOf('private openSkillDetailModal('));
  assert.ok(!switchSlice.includes('clearView()'), 'switching bottom nav must not destroy the run shell');
  assert.ok(!switchSlice.includes('this.renderPreparation()'), 'switching bottom nav must not re-mount run screens');

  const formationSlice = app.slice(app.indexOf('private formationPanel()'), app.indexOf('private loadoutPanel()'));
  for (const marker of ['encounter-picker', '选敌', '开战', 'prep-start-btn', 'formation-start-btn']) {
    assert.ok(formationSlice.includes(marker), `formation window should contain ${marker}`);
  }

  for (const marker of ['showPreview(', 'startBattle(', 'cellAtPoint', 'showReportPanel', 'onBoardDragMove', 'preserveCamera', 'dragHighlight']) {
    assert.ok(view.includes(marker), `BattleView should support ${marker}`);
  }
  for (const marker of [
    '.run-shell', '.battlefield-stage', '.game-bottom-nav', '.game-bottom-nav.is-offscreen', '.game-float-window',
    '.run-shell.is-battle-active', 'translate3d(-122%', 'translate3d(122%', 'translate3d(0, 145%',
    '.portrait-orientation-blocker', '@media (orientation: landscape)', '.game-float-window[hidden]',
    '.formation-collapse-btn', '--run-topbar-h', '.game-nav-btn.is-locked',
  ]) {
    assert.ok(css.includes(marker), `styles.css should define ${marker}`);
  }
  const shopTagSlice = css.slice(
    css.indexOf('.game-window-skill-shop .offer-tag'),
    css.indexOf('.game-window-skill-shop .offer-owner-line { color:'),
  );
  assert.ok(!shopTagSlice.includes('overflow: visible'), 'shop offer tags must clip with ellipsis, not overflow');
});
