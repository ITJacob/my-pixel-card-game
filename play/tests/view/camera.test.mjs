import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fitCamera, fitScale, clampCamera, panCamera, panAxisBounds, zoomCamera, MIN_ZOOM, MAX_ZOOM,
} from '../../.test-dist/view/camera.js';
import { boardBounds, hexToPixel, HEX_SIZE } from '../../.test-dist/view/coordinates.js';
import { neighbors } from '../../.test-dist/sim/geometry.js';

const bounds = boardBounds();

function assertBoardFullyInside(transform, view, insets) {
  const left = transform.x + bounds.x * transform.scale;
  const right = transform.x + (bounds.x + bounds.width) * transform.scale;
  const top = transform.y + bounds.y * transform.scale;
  const bottom = transform.y + (bounds.y + bounds.height) * transform.scale;
  assert.ok(left >= insets.left - 1e-6, `left ${left} < ${insets.left}`);
  assert.ok(right <= view.width - insets.right + 1e-6, `right ${right} > ${view.width - insets.right}`);
  assert.ok(top >= insets.top - 1e-6, `top ${top} < ${insets.top}`);
  assert.ok(bottom <= view.height - insets.bottom + 1e-6, `bottom ${bottom} > ${view.height - insets.bottom}`);
}

function assertWithinPanBounds(transform, view, insets) {
  const availW = Math.max(1, view.width - insets.left - insets.right);
  const availH = Math.max(1, view.height - insets.top - insets.bottom);
  const bx = panAxisBounds(bounds.x, bounds.width, transform.scale, insets.left, availW);
  const by = panAxisBounds(bounds.y, bounds.height, transform.scale, insets.top, availH);
  assert.ok(transform.x >= bx.min - 1e-6 && transform.x <= bx.max + 1e-6, `x ${transform.x} outside [${bx.min}, ${bx.max}]`);
  assert.ok(transform.y >= by.min - 1e-6 && transform.y <= by.max + 1e-6, `y ${transform.y} outside [${by.min}, ${by.max}]`);

  const left = transform.x + bounds.x * transform.scale;
  const right = transform.x + (bounds.x + bounds.width) * transform.scale;
  const top = transform.y + bounds.y * transform.scale;
  const bottom = transform.y + (bounds.y + bounds.height) * transform.scale;
  const visibleW = Math.min(right, view.width - insets.right) - Math.max(left, insets.left);
  const visibleH = Math.min(bottom, view.height - insets.bottom) - Math.max(top, insets.top);
  assert.ok(visibleW >= Math.min(availW, bounds.width * transform.scale) * 0.5 - 1e-6, `visibleW ${visibleW} too small`);
  assert.ok(visibleH >= Math.min(availH, bounds.height * transform.scale) * 0.5 - 1e-6, `visibleH ${visibleH} too small`);
}

test('hexToPixel maps every logical neighbor to an exact adjacent hex and keeps mirror symmetry', () => {
  const pitch = HEX_SIZE * Math.sqrt(3);
  const originCenter = hexToPixel({ col: 0, row: 0 });
  const farCenter = hexToPixel({ col: 8, row: 11 });
  const midX = (originCenter.x + farCenter.x) / 2;
  const midY = (originCenter.y + farCenter.y) / 2;
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 9; col++) {
      const p = hexToPixel({ col, row });
      const angles = [];
      for (const n of neighbors(col, row)) {
        const np = hexToPixel(n);
        const dx = np.x - p.x;
        const dy = np.y - p.y;
        assert.ok(Math.abs(Math.hypot(dx, dy) - pitch) < 1e-6, `neighbor not equidistant at ${col},${row}`);
        const deg = ((Math.atan2(dy, dx) * 180 / Math.PI) % 360 + 360) % 360;
        angles.push(Math.round(deg));
      }
      const expectedAngles = neighbors(col, row).length === 6 ? [0, 60, 120, 180, 240, 300] : angles.slice().sort((a, b) => a - b);
      angles.sort((a, b) => a - b);
      assert.deepEqual(angles, expectedAngles, `neighbor angles not hexagonal at ${col},${row}`);
      const mirrored = hexToPixel({ col: 8 - col, row: 11 - row });
      assert.ok(Math.abs((p.x + mirrored.x) / 2 - midX) < 1e-6, `mirror x center drift at ${col},${row}`);
      assert.ok(Math.abs((p.y + mirrored.y) / 2 - midY) < 1e-6, `mirror y center drift at ${col},${row}`);
    }
  }
});

test('boardBounds encloses every hex and unit label margin on the 9x12 grid', () => {
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 9; col++) {
      const p = hexToPixel({ col, row });
      assert.ok(p.x - HEX_SIZE > bounds.x, `hex left outside at ${col},${row}`);
      assert.ok(p.x + HEX_SIZE < bounds.x + bounds.width, `hex right outside at ${col},${row}`);
      assert.ok(p.y - 58 > bounds.y, `status/cast bar margin too small at ${col},${row}`);
      assert.ok(p.y + 45 < bounds.y + bounds.height, `gauge bar margin too small at ${col},${row}`);
    }
  }
});

test('fitCamera shows the whole battlefield inside safe insets on mobile, landscape and desktop', () => {
  const cases = [
    { view: { width: 349, height: 541 }, insets: { top: 78, right: 10, bottom: 54, left: 10 } },
    { view: { width: 340, height: 380 }, insets: { top: 92, right: 10, bottom: 54, left: 10 } },
    { view: { width: 820, height: 360 }, insets: { top: 56, right: 10, bottom: 54, left: 10 } },
    { view: { width: 1360, height: 740 }, insets: { top: 180, right: 10, bottom: 54, left: 10 } },
  ];
  for (const { view, insets } of cases) {
    const camera = fitCamera(view, bounds, insets);
    assert.ok(camera.scale > 0 && Number.isFinite(camera.scale));
    assert.ok(Math.abs(camera.scale - fitScale(view, bounds, insets)) < 1e-9);
    assertBoardFullyInside(camera, view, insets);
    for (const cell of [{ col: 0, row: 0 }, { col: 8, row: 11 }, { col: 8, row: 0 }, { col: 0, row: 11 }]) {
      const p = hexToPixel(cell);
      const sx = camera.x + p.x * camera.scale;
      const sy = camera.y + p.y * camera.scale;
      assert.ok(sx > insets.left && sx < view.width - insets.right, `corner x ${sx} outside`);
      assert.ok(sy > insets.top && sy < view.height - insets.bottom, `corner y ${sy} outside HUD`);
    }
  }
});

test('pan works at default 1x fit and stays within finite bounds at all zoom levels', () => {
  const view = { width: 349, height: 541 };
  const insets = { top: 78, right: 10, bottom: 54, left: 10 };
  const fit = fitCamera(view, bounds, insets);
  const step = 40;
  const right = panCamera(fit, step, 0, view, bounds, insets);
  const left = panCamera(fit, -step, 0, view, bounds, insets);
  const down = panCamera(fit, 0, step, view, bounds, insets);
  const up = panCamera(fit, 0, -step, view, bounds, insets);
  assert.ok(Math.abs((right.x - fit.x) - step) < 1e-6);
  assert.ok(Math.abs((left.x - fit.x) + step) < 1e-6);
  assert.ok(Math.abs((down.y - fit.y) - step) < 1e-6);
  assert.ok(Math.abs((up.y - fit.y) + step) < 1e-6);
  assertWithinPanBounds(right, view, insets);
  assertWithinPanBounds(left, view, insets);
  assertWithinPanBounds(down, view, insets);
  assertWithinPanBounds(up, view, insets);

  for (const zoomFactor of [MIN_ZOOM, 1, 3]) {
    const zoomed = zoomCamera(fit, zoomFactor, { x: 180, y: 300 }, view, bounds, insets);
    const farA = panCamera(zoomed, 100000, -100000, view, bounds, insets);
    const farB = panCamera(zoomed, -100000, 100000, view, bounds, insets);
    assertWithinPanBounds(zoomed, view, insets);
    assertWithinPanBounds(farA, view, insets);
    assertWithinPanBounds(farB, view, insets);
  }
});

test('zoomCamera clamps zoom range, keeps anchor fixed, and avoids drift past bounds', () => {
  const view = { width: 349, height: 541 };
  const insets = { top: 78, right: 10, bottom: 54, left: 10 };
  const fit = fitCamera(view, bounds, insets);
  const anchor = { x: 200, y: 320 };
  const zoomed = zoomCamera(fit, 3, anchor, view, bounds, insets);
  const worldBeforeX = (anchor.x - fit.x) / fit.scale;
  const worldBeforeY = (anchor.y - fit.y) / fit.scale;
  const worldAfterX = (anchor.x - zoomed.x) / zoomed.scale;
  const worldAfterY = (anchor.y - zoomed.y) / zoomed.scale;
  assert.ok(Math.abs(worldBeforeX - worldAfterX) < 1e-6, `${worldBeforeX} != ${worldAfterX}`);
  assert.ok(Math.abs(worldBeforeY - worldAfterY) < 1e-6, `${worldBeforeY} != ${worldAfterY}`);

  const panned = panCamera(fit, 50, -35, view, bounds, insets);
  const zoomedOut = zoomCamera(panned, 0.8, anchor, view, bounds, insets);
  const pannedWorldX = (anchor.x - panned.x) / panned.scale;
  const pannedWorldY = (anchor.y - panned.y) / panned.scale;
  const outWorldX = (anchor.x - zoomedOut.x) / zoomedOut.scale;
  const outWorldY = (anchor.y - zoomedOut.y) / zoomedOut.scale;
  assert.ok(Math.abs(pannedWorldX - outWorldX) < 1e-6, 'zooming out must not snap back to center');
  assert.ok(Math.abs(pannedWorldY - outWorldY) < 1e-6, 'zooming out must not snap back to center');

  const overZoom = zoomCamera(fit, 1000, anchor, view, bounds, insets);
  assert.ok(Math.abs(overZoom.scale - fit.scale * MAX_ZOOM) < 1e-9);
  const overZoomAgain = zoomCamera(overZoom, 2, { x: 10, y: 10 }, view, bounds, insets);
  assert.ok(Math.abs(overZoomAgain.x - overZoom.x) < 1e-9);
  assert.ok(Math.abs(overZoomAgain.y - overZoom.y) < 1e-9);

  const underZoom = zoomCamera(overZoom, 0.0001, anchor, view, bounds, insets);
  assert.ok(Math.abs(underZoom.scale - fit.scale * MIN_ZOOM) < 1e-9);
  const underZoomAgain = zoomCamera(underZoom, 0.5, { x: 300, y: 500 }, view, bounds, insets);
  assert.ok(Math.abs(underZoomAgain.x - underZoom.x) < 1e-9);
  assert.ok(Math.abs(underZoomAgain.y - underZoom.y) < 1e-9);

  const invalid = zoomCamera(fit, Number.NaN, anchor, view, bounds, insets);
  assert.ok(Number.isFinite(invalid.scale) && Number.isFinite(invalid.x) && Number.isFinite(invalid.y));
});

test('clampCamera survives degenerate insets without producing NaN', () => {
  const view = { width: 120, height: 90 };
  const insets = { top: 200, right: 200, bottom: 200, left: 200 };
  const camera = clampCamera({ scale: Number.NaN, x: Number.NaN, y: Number.NaN }, view, bounds, insets);
  assert.ok(Number.isFinite(camera.scale) && camera.scale > 0);
  assert.ok(Number.isFinite(camera.x) && Number.isFinite(camera.y));
});
