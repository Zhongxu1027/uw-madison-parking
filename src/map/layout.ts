import { mapBounds, type Point } from "./geometry.ts";

export interface Size { width: number; height: number }
export interface View { center: Point; scale: number }
export interface Box extends Size { x: number; y: number }
export interface Pin extends Size { id: string; point: Point }

export function screen(point: Point, view: View, size: Size): Point {
  return [
    (point[0] - view.center[0]) * view.scale + size.width / 2,
    (point[1] - view.center[1]) * view.scale + size.height / 2,
  ];
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(n, max));
}

export const MAX_ZOOM = 3.2;
export function minimumScale({ width, height }: Size) {
  // At overview scale only, a tall screen may show the surrounding area.
  return Math.max(.001, width / (mapBounds.right - mapBounds.left), height / 12_300);
}

export function constrain({ center, scale }: View, size: Size): View {
  const { left, right, top, bottom } = mapBounds;
  scale = clamp(scale, minimumScale(size), MAX_ZOOM);
  const w = size.width / (2 * scale), h = size.height / (2 * scale);
  const y = 2 * h > bottom - top ? (top + bottom) / 2 : clamp(center[1], top + h, bottom - h);
  return { scale, center: [clamp(center[0], left + w, right - w), y] };
}

export function zoom(view: View, size: Size, factor: number, anchor: Point): View {
  const scale = clamp(view.scale * factor, minimumScale(size), MAX_ZOOM);
  const k = 1 / view.scale - 1 / scale;
  return constrain({ scale, center: [
    view.center[0] + (anchor[0] - size.width / 2) * k,
    view.center[1] + (anchor[1] - size.height / 2) * k,
  ] }, size);
}

export function fit(points: Point[], size: Size, maxScale = 0.9): View {
  if (!size.width || !size.height) return { center: [0, 0], scale: 1 };
  if (!points.length) points = [[-1230, -1010], [1500, 720]];
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const west = Math.min(...xs), east = Math.max(...xs), north = Math.min(...ys), south = Math.max(...ys);
  const small = size.width < 570 || size.height < 415;
  const padX = small ? Math.min(45, size.width * .11) : Math.min(113, size.width * .12);
  const padY = small ? Math.min(62, size.height * .195) : Math.min(115, size.height * .16);
  const scale = Math.max(minimumScale(size), Math.min(maxScale,
    (size.width - 2 * padX) / Math.max(1, east - west), (size.height - 2 * padY) / Math.max(1, south - north)));
  const upperMargin = (size.height - (south - north) * scale) / 2;
  const slack = Math.max(0, upperMargin - 48);
  const shift = clamp(small ? -6 : Math.min(size.height * .06, upperMargin - 130), -slack, slack);
  return constrain({
    scale, center: [(west + east) / 2 + (small ? 0 : 12) / scale, (north + south) / 2 + shift / scale],
  }, size);
}

export function overlaps(a: Box, b: Box, gap = 0) {
  return a.x < b.x + b.width + gap && a.x + a.width + gap > b.x &&
    a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;
}

export function inBounds(box: Box, size: Size, margin = 4) {
  return box.x >= margin && box.y >= margin &&
    box.x + box.width <= size.width - margin && box.y + box.height <= size.height - margin;
}

// Keep the lot's anchor exact. Labels on adjacent ramps (especially 46 and 83)
// may move, with a short leader to the real spot. Sorting the list never moves a pin.
const offsets: Point[] = [[0, 0]];
for (let r = 7; r <= 148; r += 7) {
  for (let i = 0; i < 16; i++) {
    offsets.push([Math.round(Math.cos(Math.PI * i / 8) * r), Math.round(Math.sin(Math.PI * i / 8) * r)]);
  }
}

export function placePins(pins: Pin[], size: Size, reserved: Box[]) {
  const obstacles = [...reserved];
  const placed = [];
  for (const pin of [...pins].sort((a, b) => a.id.localeCompare(b.id, "en"))) {
    const { width, height, point: [px, py] } = pin;
    if (px < 0 || py < 0 || px > size.width || py > size.height) continue;
    const x = Math.round(px - width / 2), y = Math.round(py - height - 5);
    let chosen = { x, y, width, height };
    for (const [dx, dy] of offsets) {
      const candidate = { x: x + dx, y: y + dy, width, height };
      if (inBounds(candidate, size) && !obstacles.some(other => overlaps(candidate, other, 5))) {
        chosen = candidate;
        break;
      }
    }
    obstacles.push(chosen);
    placed.push({ ...chosen, anchor: pin.point, id: pin.id, moved: chosen.x !== x || chosen.y !== y });
  }
  return placed;
}
