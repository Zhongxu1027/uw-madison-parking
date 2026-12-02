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
