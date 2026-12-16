type ParkingEvent = "page-open" | "first-selection" | "route-walk" | "route-drive" | `building-${string}`;

export function countEvent(event: ParkingEvent) {
  const endpoint = import.meta.env.VITE_GOATCOUNTER_ENDPOINT;
  if (!endpoint || !navigator.onLine || navigator.doNotTrack === "1") return;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return;
  }
  if (url.protocol !== "https:") return;
  url.search = new URLSearchParams({ p: event, e: "1", ns: "1" }).toString();
  void fetch(url, {
    mode: "no-cors", credentials: "omit", referrerPolicy: "no-referrer",
    cache: "no-store", keepalive: true,
  }).catch(() => { /* Counting is optional even if the endpoint is blocked. */ });
}
