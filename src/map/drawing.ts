import { type CampusMapData, type Layer, type Point, project } from "./geometry";
import { inBounds, overlaps, screen, type Box, type Size, type View } from "./layout";

type Drawing = Record<Layer | "paths", Path2D>;

const drawings = new WeakMap<CampusMapData, Drawing>();
function artwork(data: CampusMapData) {
  const baked = drawings.get(data);
  if (baked) return baked;
  const result = Object.fromEntries(Object.entries(data.layers).map(([key, path]) => [key, new Path2D(path)])) as Drawing;
  const paths = new Path2D();
  for (const [x, y, ...links] of data.walk) {
    for (const next of links) {
      paths.moveTo(x, y);
      paths.lineTo(data.walk[next][0], data.walk[next][1]);
    }
  }
  result.paths = paths;
  drawings.set(data, result);
  return result;
}

function drawBase(ctx: CanvasRenderingContext2D, art: Drawing, { scale, center }: View, size: Size) {
  ctx.fillStyle = "#f3f2ed";
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.save();
  ctx.translate(size.width / 2, size.height / 2);
  ctx.scale(scale, scale);
  ctx.translate(-center[0], -center[1]);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  function fill(layer: keyof Drawing, color: string) {
    ctx.fillStyle = color;
    ctx.fill(art[layer]);
  }
  function line(layer: keyof Drawing, color: string, width: number) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke(art[layer]);
  }

  fill("green", "#d8eacc");
  fill("wood", "#c5dfbb");
  fill("pitch", "#c0dfb5");
  line("pitch", "#edf5e6", 2);
  fill("water", "#abdaf3");
  ctx.save();
  ctx.clip(art.water);
  line("water", "#bce4f7", 45);
  line("water", "#d1edfa", 16);
  ctx.restore();
  fill("parking", "#e8e8e2");
  line("trail", "#fffdf6", Math.max(1.1 / scale, 3));
  if (scale > .3) line("paths", "#fffefc", Math.max(.85 / scale, 1.9));
  line("rail", "#d2d1cc", Math.max(1 / scale, 3));
  ctx.setLineDash([4, 10]);
  line("rail", "#d2d1cc", Math.max(2.3 / scale, 5.5));
  ctx.setLineDash([]);
  fill("houses", "#e5e4de");
  fill("buildings", "#deded8");
  if (scale > .38) {
    line("houses", "#d9d8d1", .6 / scale);
    line("buildings", "#cecec6", .8 / scale);
  }

  const roads = [
    ["service", 4, 1.2], ["street", 8, 3.6], ["avenue", 10, 5.5], ["highway", 12, 7.4],
  ] as const;
  for (const [key, metres, minPixels] of roads) {
    if (key !== "service") line(key, "#dfdfda", Math.max(metres, minPixels / scale) + 1.6 / scale);
  }
  for (const [key, metres, minPixels] of roads) {
    line(key, key === "highway" ? "#fffdf6" : "#fff", Math.max(metres, minPixels / scale));
  }
  ctx.restore();
}

// Labels are painted in CSS pixels for sharp, constant-size type at every zoom level.
function drawNames(ctx: CanvasRenderingContext2D, data: CampusMapData, view: View, size: Size, skipped: Box[]) {
  const occupied = [...skipped];
  const { scale } = view;
  const compact = size.width < 550 || size.height < 420;
  function label(name: string, point: Point, font: string, color: string, halo: string, angle = 0, pad = 8) {
    const [x, y] = screen(point, view, size);
    if (x < 0 || x > size.width || y < 0 || y > size.height) return false;
    ctx.font = font;
    const length = ctx.measureText(name).width;
    const a = angle * Math.PI / 180;
    const w = Math.abs(Math.cos(a)) * length + 12;
    const h = Math.abs(Math.sin(a)) * length + 13;
    const box = { x: x - w / 2, y: y - h / 2, width: w, height: h };
    if (!inBounds(box, size) || occupied.some(rect => overlaps(box, rect, pad))) return false;
    occupied.push(box);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = halo;
    ctx.lineWidth = 3;
    ctx.lineJoin = "round";
    ctx.strokeText(name, 0, 0);
    ctx.fillStyle = color;
    ctx.fillText(name, 0, 0);
    ctx.restore();
    return true;
  }

  for (const lon of [-89.41, -89.402, -89.425]) {
    if (label("Lake Mendota", project([lon, 43.0825]), "italic " + (compact ? 15 : 21) + "px Georgia, serif",
      "#477f9d", "#ffffff16")) break;
  }
  if (!compact) {
    const area = (s: string, lon: number, lat: number) =>
      label(s, project([lon, lat]), '600 11px "Inter Variable", sans-serif', "#969994", "#f4f4efcf");
    area("V I L A S", -89.412, 43.063);
    area("R E G E N T", -89.428, 43.0682);
    area("G R E E N B U S H", -89.4027, 43.0645);
    if (scale < .52) area("U N I V E R S I T Y   H E I G H T S", -89.4225, 43.0714);
    label("Lakeshore Nature Preserve", project([-89.4346, 43.0869]),
      '600 12px "Inter Variable", sans-serif', "#608b58", "#e0efd9de");
  }
  const seen = new Map<string, Point[]>();
  for (const [name, x, y, angle, rank] of data.labels) {
    if (rank === 2 && scale < .26 || rank === 1 && scale < .14) continue;
    const [sx, sy] = screen([x, y], view, size);
    const others = seen.get(name) ?? [];
    if (others.some(p => Math.hypot(sx - p[0], sy - p[1]) < 410)) continue;
    const minor = rank === 2;
    if (label(name, [x, y], (minor ? "480 " : "540 ") + (compact ? 10 : minor ? 10.5 : 11.5) +
        'px "Inter Variable", sans-serif', minor ? "#898a85" : "#777a76", "#fffffff2", angle, scale < .55 ? 18 : 10)) {
      others.push([sx, sy]);
      seen.set(name, others);
    }
  }
}

export function paintMap(canvas: HTMLCanvasElement, data: CampusMapData, view: View, size: Size, occupied: Box[]) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(size.width * ratio), h = Math.round(size.height * ratio);
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  drawBase(ctx, artwork(data), view, size);
  drawNames(ctx, data, view, size, occupied);
}
