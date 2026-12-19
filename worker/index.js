import { DurableObject } from "cloudflare:workers";
import { collectParking } from "./collection.ts";
import { QUALITY_VERSION } from "../src/parking.ts";
import { initializeHistory, recordAndForecast } from "./outlook.ts";

const MINUTE = 60_000;
const SNAPSHOT = "latest-parking";
const CACHE = "campus-validator";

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
    this.pending = this.collect(previous).finally(() => { this.pending = null; });
    return this.pending;
  }

  async collect(previous) {
    const validator = await this.ctx.storage.get(CACHE);
    const { snapshot, cache } = await collectParking(previous, validator ?? null, (source, feed, now) =>
      this.ctx.storage.transactionSync(() => recordAndForecast(this.ctx.storage.sql, source, feed, now)));
    const updates = { [SNAPSHOT]: snapshot };
    if (cache !== (validator ?? null)) updates[CACHE] = cache;
    await this.ctx.storage.put(updates);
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
