import assert from "node:assert/strict";
import { test } from "node:test";
import { newestFeed, readParking } from "../src/parking-client.ts";
import type { Feed } from "../src/parking.ts";

const liveUrl = "https://example.test/parking.json";
const feed: Feed = { checkedAt: "2026-12-01T12:01:00Z", publishedAt: null, garages: [] };
const snapshot = { campus: feed, city: null, failed: ["city"] };

test("uses the minute feed and keeps independent failures", async t => {
  const call = t.mock.method(globalThis, "fetch", async (url: string) => {
    assert.equal(url, liveUrl);
    return Response.json(snapshot);
  });
  assert.deepEqual(await readParking(liveUrl, new AbortController().signal), snapshot);
  assert.equal(call.mock.callCount(), 1);
});

test("marks a static backup stale if the live endpoint is unreachable", async t => {
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url === liveUrl) return new Response(null, { status: 503 });
    assert.match(url, /^\.\/parking\.json\?t=/);
    return Response.json(snapshot);
  });
  const fallback = await readParking(liveUrl, new AbortController().signal);
  assert.deepEqual(fallback.failed, ["campus", "city"]);
  assert.equal(fallback.campus?.checkedAt, feed.checkedAt);
  assert.deepEqual(await readParking(undefined, new AbortController().signal), snapshot);
});

test("an older backup or missing source cannot replace a newer official reading", () => {
  const old = { ...feed, checkedAt: "2026-12-01T11:50:00Z" };
  assert.equal(newestFeed(feed, old), feed);
  assert.equal(newestFeed(feed, null), feed);
  assert.equal(newestFeed(null, old), old);
  assert.equal(newestFeed(old, feed), feed);
});

test("bad numbers, duplicate IDs and corrupt forecasts never break the other feed", async t => {
  const garage = { id: "campus-17", name: "Lot 17", lot: "17", coordinates: [-89.41, 43.07], available: 50 };
  const campus = { ...feed, garages: [garage, { ...garage, available: -1, outlook: { forecasts: null } }, null,
    { ...garage, id: "campus-6", coordinates: [999, 70] }] };
  t.mock.method(globalThis, "fetch", async () => Response.json({ qualityVersion: 1, campus, city: { garages: "invalid" }, failed: {} }));
  const data = await readParking(liveUrl, new AbortController().signal);
  assert.equal(data.city, null);
  assert.equal(data.campus?.garages.length, 1);
  assert.deepEqual(data.campus?.garages[0], { ...garage, available: null, hours: "", address: "" });
});

test("a wholly invalid live response falls back to the static snapshot", async t => {
  t.mock.method(globalThis, "fetch", async (url: string) => Response.json(url === liveUrl ? { city: {}, campus: [] } : snapshot));
  const data = await readParking(liveUrl, new AbortController().signal);
  assert.deepEqual(data.failed, ["campus", "city"]);
  assert.deepEqual(data.campus, feed);
});

test("a pre-protection response or a held feed never exposes numbers, even if its raw values are present", async t => {
  const garage = { id: "campus-17", name: "Lot 17", lot: "17", coordinates: [-89.41, 43.07], available: 522 };
  const campus = { ...feed, garages: [garage] };
  let data: unknown = { campus };
  t.mock.method(globalThis, "fetch", async () => Response.json(data));
  const old = await readParking(liveUrl, new AbortController().signal);
  assert.equal(old.campus?.garages[0].available, null);
  assert.equal(old.campus?.issue?.reason, "unverified");
  data = { qualityVersion: 1, campus: { ...campus, issue: { reason: "frozen", since: "invalid" } } };
  const held = await readParking(liveUrl, new AbortController().signal);
  assert.equal(held.campus?.garages[0].available, null);
  assert.deepEqual(held.campus?.issue, { reason: "frozen" });
});
