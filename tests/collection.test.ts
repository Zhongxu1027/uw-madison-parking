import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { checkFreshness } from "../scripts/check-parking.ts";
import { retryAfter } from "../scripts/retry-after.ts";
import { collectParking } from "../worker/collection.ts";
import { initializeHistory, recordAndForecast, type HistorySql } from "../worker/outlook.ts";
import { parkingBackup } from "../scripts/update-parking.ts";
import type { Source } from "../src/parking.ts";

const start = Date.parse("2026-12-18T06:00:00Z");
const minute = 60_000;
const at = (m: number) => new Date(start + m * minute).toISOString();
const tag = 'W/"uw-v1"';

function campus(count = 20, etag = tag) {
  return Response.json({ type: "FeatureCollection", features: Array.from({ length: 6 }, (_, i) => ({
    properties: { lot: String(i + 1), name: "Lot " + i, availability: count + i },
    geometry: { type: "Point", coordinates: [-89, 43] },
  })) }, { headers: { etag } });
}

function monitor(t: import("node:test").TestContext) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const sql: HistorySql = { exec: (query, ...args) => db.prepare(query).all(...args) };
  initializeHistory(sql);
  let state: Awaited<ReturnType<typeof collectParking>> | undefined;
  const requests = { campus: [] as (string | null)[], city: [] as (string | null)[] };
  const records: Source[] = [];
  const logs = t.mock.method(console, "warn", () => {});
  async function tick(m: number, uw: Response | Error, city?: Response) {
    const clock = () => start + m * minute;
    const fetcher: typeof fetch = async (url, init) => {
      const source = String(url).includes("map.wisc.edu") ? "campus" : "city";
      requests[source].push(new Headers(init?.headers).get("If-None-Match"));
      if (source === "city") {
        const local = new Date(clock() - 6 * 60 * minute);
        const time = local.toISOString().slice(11, 16).replace(/^00:/, "12:");
        return city ?? Response.json({ modified: "December " + local.getUTCDate() + ", 2026 - " + time + " am",
          vacancies: { "5": 25 } });
      }
      if (uw instanceof Error) throw uw;
      return uw;
    };
    state = await collectParking(state?.snapshot, state?.cache ?? null, (source, feed, now) => {
      records.push(source);
      return recordAndForecast(sql, source, feed, now);
    }, fetcher, clock);
    state = structuredClone(state);
    return state.snapshot;
  }
  return { tick, records, requests, logs };
}

test("429 honors Retry-After across snapshots, hides stale numbers and leaves the city running", async t => {
  const { tick, records, requests, logs } = monitor(t);
  await tick(0, campus());
  const limited = await tick(1, new Response(null, { status: 429, headers: { "Retry-After": "7200" } }));
  const lastFailure = { at: at(1), status: 429, error: "http" };
  assert.deepEqual(limited.upstream.campus, { status: 429, error: "http", failures: 1, retryAt: at(121), lastFailure });
  assert.match(checkFreshness(limited, start + minute)[0], /campus collection failed .*HTTP 429/);
  assert.ok(limited.campus?.garages.every(g => g.available === null && !g.outlook));
  for (let i = 2; i < 121; i++) {
    const skipped = await tick(i, new Error("unexpected request"));
    assert.deepEqual(skipped.failed, ["campus"]);
    assert.deepEqual(skipped.upstream.campus, limited.upstream.campus);
    assert.equal(skipped.campus?.checkedAt, at(0));
    assert.equal(skipped.city?.checkedAt, at(i));
  }
  assert.equal(logs.mock.calls.length, 1);
  assert.equal(records.filter(s => s === "campus").length, 1);
  assert.equal(requests.campus.length, 2);
  const recovered = await tick(121, campus(35));
  assert.equal(recovered.campus?.garages[0].available, 35);
  assert.deepEqual(recovered.failed, []);
  assert.deepEqual(recovered.upstream.campus, { status: 200, failures: 0, lastFailure });
  assert.deepEqual(checkFreshness(recovered, start + 121 * minute, true), []);
  await tick(122, campus(36));
  assert.equal(requests.campus.length, 4);
  assert.ok(requests.city.every(etag => etag === null));
});

test("403 slows immediately even on cold start and repeated denials back off further", async t => {
  const { tick, requests } = monitor(t);
  const denied = () => new Response(null, { status: 403 });
  const first = await tick(0, denied());
  assert.equal(first.campus, null);
  assert.equal(first.upstream.campus?.retryAt, at(60));
  assert.match(checkFreshness(first, start)[0], /HTTP 403/);
  await tick(59, denied());
  const second = await tick(60, denied());
  assert.equal(requests.campus.length, 2);
  assert.equal(second.upstream.campus?.retryAt, at(180));
  assert.equal(second.upstream.campus?.failures, 2);
  assert.equal(retryAfter(new Date(at(180)).toUTCString(), start), start + 180 * minute);
  for (const header of ["bad", "-1", null, new Date(at(-1)).toUTCString()]) {
    assert.equal(retryAfter(header, start), 0);
  }
});

test("timeouts, invalid payloads and HTTP failures back off independently and reset on success", async t => {
  const { tick, requests } = monitor(t);
  const timed = await tick(0, new DOMException("timeout", "TimeoutError"), new Response(null, { status: 429 }));
  assert.deepEqual(timed.upstream.campus?.lastFailure, { at: at(0), status: null, error: "timeout" });
  assert.equal(timed.upstream.campus?.retryAt, at(2));
  assert.equal(timed.upstream.city?.retryAt, at(15));
  await tick(1, campus());
  const broken = await tick(2, Response.json({}));
  assert.deepEqual(broken.upstream.campus?.lastFailure, { at: at(2), status: 200, error: "invalid-data" });
  assert.equal(broken.upstream.campus?.retryAt, at(6));
  assert.equal((await tick(6, new Response(null, { status: 503 }))).upstream.campus?.retryAt, at(14));
  const ok = await tick(14, campus());
  assert.deepEqual(ok.failed, ["city"]);
  assert.equal(requests.city.length, 1);
  assert.equal(requests.campus.length, 4);
  const next = await tick(15, new Error("network"));
  assert.equal(next.upstream.campus?.retryAt, at(17));
  assert.equal(next.upstream.campus?.failures, 1);
  assert.deepEqual(next.failed, ["campus"]);
});

test("conditional checks still detect a freeze, skip held minutes and require two recovery samples", async t => {
  const { tick, requests } = monitor(t);
  const unchanged = () => new Response(null, { status: 304 });
  await tick(0, campus());
  for (let i = 1; i < 90; i++) {
    const fresh = await tick(i, unchanged());
    assert.equal(fresh.campus?.checkedAt, at(i));
    assert.equal(fresh.campus?.garages[0].available, 20);
  }
  const held = await tick(90, unchanged());
  assert.equal(held.campus?.issue?.reason, "frozen");
  assert.equal(held.upstream.campus?.retryAt, at(95));
  assert.ok(!JSON.stringify(held).includes("uw-v1"));
  assert.ok(held.campus?.garages.every(g => g.available === null && !g.outlook));
  const skipped = await tick(94, campus(40));
  assert.deepEqual(skipped.campus, held.campus);
  assert.ok(parkingBackup(skipped, null, start + 94 * minute).campus?.garages.every(g => g.available === null));
  assert.equal(requests.campus.length, 91);
  assert.equal(requests.campus[0], null);
  assert.ok(requests.campus.slice(1).every(etag => etag === tag));
  const confirming = await tick(95, campus(40, '"new"'));
  assert.equal(confirming.campus?.issue?.reason, "confirming");
  assert.equal(confirming.upstream.campus?.retryAt, undefined);
  const confirmed = await tick(96, unchanged());
  assert.equal(requests.campus.at(-1), '"new"');
  assert.deepEqual(confirmed.campus?.garages[0].outlook?.history, [{ at: start + 96 * minute, available: 40 }]);
  assert.deepEqual(checkFreshness(confirmed, start + 96 * minute, true), []);
});

test("304 without a validator cannot invent a count", async t => {
  const { tick } = monitor(t);
  const bad = await tick(0, new Response(null, { status: 304 }));
  assert.deepEqual(bad.failed, ["campus"]);
  assert.equal(bad.campus, null);
});
