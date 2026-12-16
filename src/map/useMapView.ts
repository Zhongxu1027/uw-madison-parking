import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Point } from "./geometry";
import { constrain, fit, zoom, type Size, type View } from "./layout";

function middle(size: Size): Point {
  return [size.width / 2, size.height / 2];
}

function gesture(points: Map<number, Point>) {
  const [a, b] = points.values();
  if (!b) return { midpoint: a, spread: 0 };
  return {
    midpoint: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as Point,
    spread: Math.hypot(a[0] - b[0], a[1] - b[1]),
  };
}

export function useMapView(bounds: Point[], focus: string, expanded: boolean) {
  const container = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const dragged = useRef(false);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [manual, setManual] = useState<{ focus: string; view: View } | null>(null);

  useLayoutEffect(() => {
    const element = container.current!;
    const update = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => { setManual(null); }, [focus, expanded]);
  const view = manual?.focus === focus ? constrain(manual.view, size) : fit(bounds, size);
  const change = useCallback((next: (current: View) => View) => {
    setManual(prev => ({ focus, view: next(prev?.focus === focus ? prev.view : fit(bounds, size)) }));
  }, [bounds, focus, size]);

  function pan(dx: number, dy: number, current: View) {
    return constrain({
      center: [current.center[0] - dx / current.scale, current.center[1] - dy / current.scale], scale: current.scale,
    }, size);
  }

  const zoomBy = useCallback((factor: number, anchor: Point = middle(size)) => {
    change(current => zoom(current, size, factor, anchor));
  }, [size, change]);

  useEffect(() => {
    const element = surface.current;
    if (!element) return;
    function wheel(event: WheelEvent) {
      if (!expanded && window.matchMedia("(max-width: 800px)").matches && !event.ctrlKey) return;
      event.preventDefault();
      const rect = element!.getBoundingClientRect();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : 1);
      const factor = 2 ** Math.max(-.65, Math.min(.65, -delta / (event.ctrlKey ? 75 : 380)));
      zoomBy(factor, [event.clientX - rect.left, event.clientY - rect.top]);
    }
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [expanded, zoomBy]);

  function localPoint(event: PointerEvent<HTMLDivElement>): Point {
    const rect = event.currentTarget.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  }
  function release(event: PointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId);
    if (!pointers.current.size) event.currentTarget.classList.remove("is-panning");
  }
  const interactions = {
    onPointerDown(event: PointerEvent<HTMLDivElement>) {
      if (event.button !== 0) return;
      if (pointers.current.size === 0) dragged.current = false;
      pointers.current.set(event.pointerId, localPoint(event));
      if (pointers.current.size >= 2) dragged.current = true;
    },
    onPointerMove(event: PointerEvent<HTMLDivElement>) {
      const active = pointers.current;
      const last = active.get(event.pointerId);
      if (!last) return;
      const point = localPoint(event);
      if (!dragged.current && Math.hypot(point[0] - last[0], point[1] - last[1]) < 5) return;
      dragged.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      event.currentTarget.classList.add("is-panning");
      const before = gesture(active);
      active.set(event.pointerId, point);
      const after = gesture(active);
      change(current => {
        const adjusted = before.spread && after.spread ?
          zoom(current, size, after.spread / before.spread, before.midpoint) : current;
        return pan(after.midpoint[0] - before.midpoint[0], after.midpoint[1] - before.midpoint[1], adjusted);
      });
    },
    onPointerUp: release,
    onPointerCancel: release,
    onPointerLeave(event: PointerEvent<HTMLDivElement>) {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) release(event);
    },
    onClickCapture(event: React.MouseEvent) {
      if (dragged.current && event.detail) { event.preventDefault(); event.stopPropagation(); }
    },
    onDoubleClick(event: React.MouseEvent<HTMLDivElement>) {
      if ((event.target as Element).closest("button")) return;
      const rect = event.currentTarget.getBoundingClientRect();
      zoomBy(1.6, [event.clientX - rect.left, event.clientY - rect.top]);
    },
    onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
      const moves: Record<string, Point> = { ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 80], ArrowDown: [0, -80] };
      const delta = moves[event.key];
      if (delta) change(current => pan(delta[0], delta[1], current));
      else if (event.key === "+" || event.key === "=") zoomBy(1.5);
      else if (event.key === "-") zoomBy(1 / 1.5);
      else if (event.key === "Home") setManual(null);
      else return;
      event.preventDefault();
    },
  };
  return { container, surface, size, view, interactions, zoomBy,
    reset: (points: Point[]) => setManual({ focus, view: fit(points, size) }) };
}
