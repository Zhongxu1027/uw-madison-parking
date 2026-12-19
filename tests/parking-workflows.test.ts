import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { refreshDirectory } from "../scripts/update-buildings.ts";

test("Pages checks UW once per UTC day, revalidates the directory and remembers a failed attempt", async t => {
  t.mock.method(console, "warn", () => {});
  t.mock.method(console, "log", () => {});
  const requests: (string | null)[] = [];
  const day = (i: number) => "2026-12-" + i;
  const now = (i: number) => Date.parse(day(i) + "T00:00:00Z");
  const fetcher: typeof fetch = async (_, init) => {
    requests.push(new Headers(init?.headers).get("If-None-Match"));
    switch (requests.length) {
      case 1: return Response.json(Array.from({ length: 160 }, (_, i) => ({
        object_type: "building", building_number: String(i), name: "Test " + i, lnglat: [-89, 43],
      })), { headers: { etag: '"buildings"' } });
      case 2: return new Response(null, { status: 304 });
      case 3: return new Response(null, { status: 503, headers: { "Retry-After": "129600" } });
      default: return Response.json([]);
    }
  };
  const first = await refreshDirectory({}, day(15), fetcher, now(15));
  assert.equal(first.buildings?.length, 160);
  for (let i = 1; i < 288; i++) {
    assert.equal(await refreshDirectory(first, day(15), fetcher, now(15) + 300_000 * i), first);
  }
  assert.equal(requests.length, 1);
  const same = await refreshDirectory(first, day(16), fetcher, now(16));
  assert.equal(same.buildings, first.buildings);
  const outage = await refreshDirectory(same, day(17), fetcher, now(17));
  assert.equal(outage.day, day(17));
  assert.equal(outage.buildings, first.buildings);
  await refreshDirectory(outage, day(17), fetcher, now(17) + 300_000);
  const skipped = await refreshDirectory(outage, day(18), fetcher, now(18));
  assert.equal(skipped.day, day(18));
  await refreshDirectory(skipped, day(18), fetcher, now(18) + 13 * 3_600_000);
  assert.deepEqual(requests, [null, '"buildings"', '"buildings"']);
  const invalid = await refreshDirectory(skipped, day(19), fetcher, now(19));
  assert.equal(invalid.buildings, first.buildings);
  assert.equal(invalid.day, day(19));
});

test("even a cold directory failure keeps the bundled fallback for subsequent builds", async t => {
  t.mock.method(console, "warn", () => {});
  let attempts = 0;
  const down = async () => { attempts++; throw new Error("offline"); };
  const first = await refreshDirectory({}, "2026-12-19", down);
  assert.equal(first.buildings, undefined);
  await refreshDirectory(first, "2026-12-19", down);
  assert.equal(attempts, 1);
  await assert.rejects(refreshDirectory({}, "", down), /offline/);
});

test("only a new outage fails the run, subsequent failures warn and recovery closes the issue", () => {
  function run(outcome: string, issue = "") {
    // The shell function intercepts every call, including issue mutations.
    const result = spawnSync("bash", ["-c", `
      gh() {
        if [[ "$1" == api ]]; then
          if [[ "$ISSUE" == unavailable ]]; then return 7; fi
          echo "$ISSUE"
        else
          echo "$@"
        fi
      }
      source scripts/parking-alert.sh
    `], { encoding: "utf8", env: {
      ISSUE: issue, OUTCOME: outcome, RUN_URL: "https://example.invalid/run",
      GITHUB_REPOSITORY: "local/test", GITHUB_STEP_SUMMARY: "/dev/null",
    } });
    return { status: result.status, out: result.stdout.trim() };
  }
  const first = run("failure");
  assert.equal(first.status, 1);
  assert.match(first.out, /^issue create .*Parking feed freshness alert/);
  for (let i = 0; i < 4; i++) {
    const later = run("failure", "12");
    assert.equal(later.status, 0);
    assert.match(later.out, /^::warning::.*#12/);
    assert.doesNotMatch(later.out, /issue create|issue close/);
  }
  assert.deepEqual(run("success", "12"), { status: 0, out: "issue close 12" });
  assert.deepEqual(run("success"), { status: 0, out: "" });
  assert.equal(run("failure", "unavailable").status, 7);
  assert.equal(run("failure").status, 1);
});
