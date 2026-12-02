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
