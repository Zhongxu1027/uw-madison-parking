import { DurableObject } from "cloudflare:workers";
import { loadParking } from "../scripts/parking-feeds.ts";
import { QUALITY_VERSION, safeFeed, withhold } from "../src/parking.ts";
import { initializeHistory, recordAndForecast } from "./outlook.ts";

const MINUTE = 60_000;
const SNAPSHOT = "latest-parking";

export class ParkingData extends DurableObject {
  pending = null;

  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => initializeHistory(ctx.storage.sql));
  }

  async latest() {
    const minute = Math.floor(Date.now() / MINUTE);
    const previous = await this.ctx.storage.get(SNAPSHOT);
    if (previous?.qualityVersion === QUALITY_VERSION && previous.minute >= minute) return previous;

    // The cron and visitors use the same object and share an in-flight collection.
    if (this.pending) {
      const snapshot = await this.pending;
      return snapshot.minute >= minute ? snapshot : this.latest();
    }
    this.pending = this.collect(minute, previous).finally(() => { this.pending = null; });
    return this.pending;
  }

  async collect(minute, previous) {
    const result = await loadParking();
    const failed = [];
    const now = Date.now();
    for (const source of ["campus", "city"]) {
      // Run only on this collection's response. A fallback is never a new observation.
      try {
        result[source] = this.ctx.storage.transactionSync(() =>
          recordAndForecast(this.ctx.storage.sql, source, result[source], now));
      } catch (error) {
        console.error("Parking history update failed", source, error);
        if (result[source]) result[source] = withhold(result[source], { reason: "unverified" });
      }
      if (!result[source]) {
        failed.push(source);
        const last = previous?.[source];
        result[source] = last ? withhold(last, last.issue ?? { reason: "unverified" }) : null;
      } else result[source] = safeFeed(source, result[source], now);
    }
    const snapshot = { ...result, qualityVersion: QUALITY_VERSION, failed, minute, attemptedAt: new Date(now).toISOString() };
    await this.ctx.storage.put(SNAPSHOT, snapshot);
    return snapshot;
  }
}

function parking(env) {
  return env.PARKING.getByName("uw-madison-visitor-parking");
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(parking(env).latest());
  },

  async fetch(request, env) {
    if (new URL(request.url).pathname !== "/parking.json") return new Response("Not found", { status: 404 });
    const headers = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" };
    if (request.method !== "GET") return new Response(null, { status: 405, headers: { ...headers, Allow: "GET" } });
    const snapshot = await parking(env).latest();
    return Response.json(snapshot, { headers });
  },
};
