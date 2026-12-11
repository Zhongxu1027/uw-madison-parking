import assert from "node:assert/strict";
import test from "node:test";
import { checkFreshness } from "../scripts/check-parking.ts";
import { CITY_GARAGE } from "../src/parking.ts";

test("the monitor distinguishes a stale publication from a recent fetch and clears on recovery", () => {
  const now = Date.parse("2026-12-01T12:00:00Z");
  const fresh = { checkedAt: new Date(now).toISOString(), publishedAt: null, garages: [CITY_GARAGE] };
  const expired = new Date(now - 15 * 60_000).toISOString();
  const problems = checkFreshness({
    campus: { ...fresh, checkedAt: expired }, city: { ...fresh, publishedAt: expired },
  }, now);
  assert.deepEqual(problems.map(problem => problem.split(" ")[0]), ["campus", "city"]);
  assert.equal(checkFreshness({ campus: fresh, city: { ...fresh, garages: [] } }, now).length, 1);
  assert.equal(checkFreshness({ campus: null, city: { ...fresh, checkedAt: "invalid" } }, now).length, 2);
  assert.deepEqual(checkFreshness({ campus: fresh, city: fresh }, now), []);
});

test("live history monitoring accepts the collection period but detects stalled history and premature estimates", () => {
  const now = Date.parse("2026-12-11T12:00:00Z");
  const checkedAt = new Date(now).toISOString();
  const forecasts = ([15, 30, 60] as const).map(minutes => ({
    minutes, at: now + minutes * 60_000, available: null as number | null, sampleDays: 1, restricted: false,
  }));
  const history = [{ at: now, available: 35 }];
  const garage = { ...CITY_GARAGE, available: 35, outlook: { asOf: now, weekend: false, history, forecasts } };
  const live = {
    campus: { checkedAt, publishedAt: null, garages: [{ ...CITY_GARAGE, available: null }] },
    city: { checkedAt, publishedAt: checkedAt, garages: [garage] },
  };
  assert.deepEqual(checkFreshness(live, now, true), []);
  forecasts[0].available = 13;
  assert.match(checkFreshness(live, now, true)[0], /inconsistent forecasts/);
  forecasts[0].sampleDays = 3;
  assert.deepEqual(checkFreshness(live, now, true), []);
  history[0].at -= 300_000;
  assert.match(checkFreshness(live, now, true)[0], /latest observation/);
  assert.deepEqual(checkFreshness(live, now), []);
});
