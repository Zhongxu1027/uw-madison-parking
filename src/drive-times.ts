import type { Garage } from "./parking.ts";

export type Trip = { departedAt: number; durations: ReadonlyMap<string, number> };
type Point = { lat: number; lng: number };
type RouteItem = { condition?: string; durationMillis?: number };
type RoutesLibrary = { RouteMatrix: {
  computeRouteMatrix(request: {
    origins: Point[]; destinations: Point[]; travelMode: "DRIVING";
    routingPreference: "TRAFFIC_AWARE"; fields: string[];
  }): Promise<{ matrix: { rows: { items: RouteItem[] }[] } }>;
} };
type MapsWindow = Window & { google?: { maps?: { importLibrary(name: "routes"): Promise<RoutesLibrary> } };
  parkingMapsReady?: () => void };

let loading: Promise<RoutesLibrary> | undefined;
function loadRoutes(key: string) {
  const host: MapsWindow = window;
  if (host.google?.maps?.importLibrary) return host.google.maps.importLibrary("routes");
  if (!loading) {
    loading = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      const timeout = window.setTimeout(failed, 12000);
      function finish() {
        window.clearTimeout(timeout);
        delete host.parkingMapsReady;
      }
      function failed() {
        finish();
        script.remove();
        reject(new Error("Google Maps could not be loaded"));
      }
      host.parkingMapsReady = () => { finish(); resolve(); };
      const query = new URLSearchParams({ key, loading: "async", callback: "parkingMapsReady", v: "weekly" });
      script.src = "https://maps.googleapis.com/maps/api/js?" + query;
      script.async = true;
      script.onerror = failed;
      document.head.append(script);
    }).then(() => host.google!.maps!.importLibrary("routes")).catch(error => {
      loading = undefined;
      throw error;
    });
  }
  return loading;
}

export async function getDriveTimes(key: string, origin: GeolocationCoordinates, garages: Garage[]): Promise<Trip> {
  const { RouteMatrix } = await loadRoutes(key);
  const departedAt = Date.now();
  const { matrix } = await RouteMatrix.computeRouteMatrix({
    origins: [{ lat: origin.latitude, lng: origin.longitude }],
    destinations: garages.map(({ coordinates: [lng, lat] }) => ({ lat, lng })),
    travelMode: "DRIVING", routingPreference: "TRAFFIC_AWARE", fields: ["condition", "durationMillis"],
  });
  const durations = new Map<string, number>();
  matrix.rows[0]?.items.forEach((item, index) => {
    if (item.condition === "ROUTE_EXISTS" && typeof item.durationMillis === "number") {
      durations.set(garages[index].id, item.durationMillis);
    }
  });
  return { departedAt, durations };
}
