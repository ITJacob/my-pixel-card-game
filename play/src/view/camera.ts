export interface Size { width: number; height: number }
export interface Rect { x: number; y: number; width: number; height: number }
export interface Insets { top: number; right: number; bottom: number; left: number }
export interface Point { x: number; y: number }
export interface CameraTransform { scale: number; x: number; y: number }

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;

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

function clampAxis(pos: number, origin: number, length: number, scale: number, availStart: number, availLength: number): number {
  const size = length * scale;
  if (size <= availLength) return availStart + (availLength - size) / 2 - origin * scale;
  const minPos = availStart + availLength - (origin + length) * scale;
  const maxPos = availStart - origin * scale;
  return Math.min(maxPos, Math.max(minPos, pos));
}

export function clampCamera(transform: CameraTransform, view: Size, bounds: Rect, insets: Insets): CameraTransform {
  const base = fitScale(view, bounds, insets);
  const rawScale = Number.isFinite(transform.scale) ? transform.scale : base * MIN_ZOOM;
  const scale = Math.min(base * MAX_ZOOM, Math.max(base * MIN_ZOOM, rawScale));
  const avail = availableSize(view, insets);
  return {
    scale,
    x: clampAxis(Number.isFinite(transform.x) ? transform.x : 0, bounds.x, bounds.width, scale, insets.left, avail.width),
    y: clampAxis(Number.isFinite(transform.y) ? transform.y : 0, bounds.y, bounds.height, scale, insets.top, avail.height),
  };
}

export function fitCamera(view: Size, bounds: Rect, insets: Insets): CameraTransform {
  const scale = fitScale(view, bounds, insets) * MIN_ZOOM;
  return clampCamera({ scale, x: 0, y: 0 }, view, bounds, insets);
}

export function panCamera(
  transform: CameraTransform,
  dx: number,
  dy: number,
  view: Size,
  bounds: Rect,
  insets: Insets,
): CameraTransform {
  return clampCamera({ ...transform, x: transform.x + dx, y: transform.y + dy }, view, bounds, insets);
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
  const scale = transform.scale * factor;
  const worldX = (anchor.x - transform.x) / transform.scale;
  const worldY = (anchor.y - transform.y) / transform.scale;
  return clampCamera({ scale, x: anchor.x - worldX * scale, y: anchor.y - worldY * scale }, view, bounds, insets);
}
