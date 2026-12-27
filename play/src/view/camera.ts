export interface Size { width: number; height: number }
export interface Rect { x: number; y: number; width: number; height: number }
export interface Insets { top: number; right: number; bottom: number; left: number }
export interface Point { x: number; y: number }
export interface CameraTransform { scale: number; x: number; y: number }

export const MIN_ZOOM = 0.65;
export const MAX_ZOOM = 4;
export const PAN_OVERSCROLL_RATIO = 0.5;

export function availableSize(view: Size, insets: Insets): Size {
  return {
    width: Math.max(1, view.width - insets.left - insets.right),
    height: Math.max(1, view.height - insets.top - insets.bottom),
  };
}

export function fitScale(view: Size, bounds: Rect, insets: Insets): number {
  const avail = availableSize(view, insets);
  return Math.min(avail.width / bounds.width, avail.height / bounds.height);
}

export function panAxisBounds(
  origin: number,
  length: number,
  scale: number,
  availStart: number,
  availLength: number,
): { min: number; max: number } {
  const size = length * scale;
  const alignStart = availStart - origin * scale;
  const alignEnd = availStart + availLength - (origin + length) * scale;
  const slack = Math.min(availLength, size) * PAN_OVERSCROLL_RATIO;
  return {
    min: Math.min(alignStart, alignEnd) - slack,
    max: Math.max(alignStart, alignEnd) + slack,
  };
}

function clampAxis(pos: number, origin: number, length: number, scale: number, availStart: number, availLength: number): number {
  const { min, max } = panAxisBounds(origin, length, scale, availStart, availLength);
  return Math.min(max, Math.max(min, pos));
}

function centeredAxis(origin: number, length: number, scale: number, availStart: number, availLength: number): number {
  return availStart + (availLength - length * scale) / 2 - origin * scale;
}

export function clampCamera(transform: CameraTransform, view: Size, bounds: Rect, insets: Insets): CameraTransform {
  const base = fitScale(view, bounds, insets);
  const rawScale = Number.isFinite(transform.scale) ? transform.scale : base;
  const scale = Math.min(base * MAX_ZOOM, Math.max(base * MIN_ZOOM, rawScale));
  const avail = availableSize(view, insets);
  const defaultX = centeredAxis(bounds.x, bounds.width, scale, insets.left, avail.width);
  const defaultY = centeredAxis(bounds.y, bounds.height, scale, insets.top, avail.height);
  return {
    scale,
    x: clampAxis(Number.isFinite(transform.x) ? transform.x : defaultX, bounds.x, bounds.width, scale, insets.left, avail.width),
    y: clampAxis(Number.isFinite(transform.y) ? transform.y : defaultY, bounds.y, bounds.height, scale, insets.top, avail.height),
  };
}

export function fitCamera(view: Size, bounds: Rect, insets: Insets): CameraTransform {
  const scale = fitScale(view, bounds, insets);
  const avail = availableSize(view, insets);
  const x = centeredAxis(bounds.x, bounds.width, scale, insets.left, avail.width);
  const y = centeredAxis(bounds.y, bounds.height, scale, insets.top, avail.height);
  return clampCamera({ scale, x, y }, view, bounds, insets);
}

export function panCamera(
  transform: CameraTransform,
  dx: number,
  dy: number,
  view: Size,
  bounds: Rect,
  insets: Insets,
): CameraTransform {
  const safeDx = Number.isFinite(dx) ? dx : 0;
  const safeDy = Number.isFinite(dy) ? dy : 0;
  return clampCamera({ ...transform, x: transform.x + safeDx, y: transform.y + safeDy }, view, bounds, insets);
}

export function zoomCamera(
  transform: CameraTransform,
  factor: number,
  anchor: Point,
  view: Size,
  bounds: Rect,
  insets: Insets,
): CameraTransform {
  if (!Number.isFinite(factor) || factor <= 0) return clampCamera(transform, view, bounds, insets);
  const base = fitScale(view, bounds, insets);
  const currentScale = Number.isFinite(transform.scale) && transform.scale > 0 ? transform.scale : base;
  const scale = Math.min(base * MAX_ZOOM, Math.max(base * MIN_ZOOM, currentScale * factor));
  const worldX = (anchor.x - transform.x) / currentScale;
  const worldY = (anchor.y - transform.y) / currentScale;
  return clampCamera({ scale, x: anchor.x - worldX * scale, y: anchor.y - worldY * scale }, view, bounds, insets);
}
