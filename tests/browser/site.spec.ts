import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import garages from "../../src/data/garages.json" with { type: "json" };
import { CITY_GARAGE, type Garage } from "../../src/parking";

const at = Date.parse("2026-12-01T14:00:00-06:00");
const checkedAt = new Date(at).toISOString();
const time = 60_000;
const campus: Garage[] = garages.map((garage, i) => {
  const available = garage.lot === "130" || garage.lot === "75" ? null : garage.lot === "6" ? 12 : garage.lot === "7" ? 0 : i * 25;
  const outlook = available === null ? undefined : {
    asOf: at, weekend: false,
    history: [10, 5, 0].map(delta => ({ at: at - delta * time, available: available + delta })),
    forecasts: ([15, 30, 60] as const).map(minutes => ({
      at: at + minutes * time, minutes, available: minutes === 60 ? null : available + minutes,
      sampleDays: minutes === 60 ? 2 : 3, restricted: false,
    })),
  };
  return { ...garage, coordinates: [garage.coordinates[0], garage.coordinates[1]], available, outlook };
});
const snapshot = {
  qualityVersion: 1,
  campus: { checkedAt, publishedAt: null, garages: campus },
  city: { checkedAt, publishedAt: checkedAt, garages: [{ ...CITY_GARAGE, available: 754 }] },
};

async function load(page: Page, query = "") {
  await page.clock.setFixedTime(at);
  await page.route("**/parking.json?*", route => route.fulfill({ json: snapshot }));
  await page.goto("./" + query);
  await expect(page.locator(".freshness.connected")).toBeVisible();
  await expect(page.locator(".campus-map, .map-pin, .map-buttons, canvas")).toHaveCount(0);
  expect(await page.evaluate(() => performance.getEntriesByType("resource").some(r => r.name.includes("campus-map")))).toBe(false);
  await page.evaluate(() => document.fonts.ready);
}
function card(page: Page, id: string) {
  return page.locator('.parking-card[data-id="' + id + '"]');
}
async function expectFit(page: Page) {
  const overflow = await page.evaluate(() => {
    const selectors = ["html", ".workspace", ".topbar", ".planner", ".parking-card", ".card-facts", ".card-address",
      ".result-panel", ".modal", ".modal-inner", ".parking-details", ".planner-controls", ".detail-actions", ".result-heading"];
    return [...document.querySelectorAll<HTMLElement>(selectors.join(","))].flatMap(el =>
      el.scrollWidth > el.clientWidth + 2 ? [[el.className || el.tagName, el.scrollWidth, el.clientWidth]] : []);
  });
  expect(overflow).toEqual([]);
}
async function checkAccessibility(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const issues = result.violations.map(({ id, nodes }) => [id, nodes.slice(0, 4).map(n => [n.target, n.failureSummary])]);
  expect(issues).toEqual([]);
}

test("parking rows show spaces, total price, directions and a direct link to details", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", err => errors.push(err.message));
  page.on("console", msg => { if (msg.type() === "error") errors.push(msg.text()); });
  await load(page);
  await expect(page.locator(".parking-card")).toHaveCount(16);
  const first = page.locator(".parking-card").first();
  await expect(first).toHaveAttribute("data-id", "city-5");
  await expect(first).toContainText("$3.60");
  await first.locator(".drive-link").click({ trial: true });
  await expect(first.locator(".drive-link")).toHaveAttribute("href", /415\+N\+Lake\+St.*travelmode=driving/);
  await expect(first.locator(".count-block")).toContainText("754");
  await expect(page.locator(".parking-card").nth(3)).toBeInViewport({ ratio: 1 });
  await card(page, "campus-6").locator(".card-trigger").click();
  await expect(page).toHaveURL(/lot=campus-6/);
  await expect(page.getByRole("heading", { name: "HC White Garage" })).toBeVisible();
  await page.getByRole("button", { name: "View trend" }).click();
  await page.getByRole("slider").press("End");
  await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", /Forecast.*42/);
  await page.getByText("Hours & access").click();
  await expect(page.getByText("Official details")).toBeVisible();
  await page.getByRole("button", { name: "Back to results" }).click();
  await expect(page.locator(".parking-card")).toHaveCount(16);
  await expectFit(page);
  expect(errors).toEqual([]);
});

test("desktop compares parking in aligned columns and preserves scroll and focus on return", async ({ page }) => {
  await load(page, "?b=0050");
  const cards = page.locator(".parking-card");
  for (const width of [801, 900, 1030, 1031, 1280, 1600]) {
    await page.setViewportSize({ width, height: 800 });
    await expectFit(page);
    for (const selector of [".count-block", ".cost-block", ".walk-block"]) {
      const positions = await cards.locator(selector).evaluateAll(elements =>
        elements.map(element => element.getBoundingClientRect().left));
      expect(positions).toHaveLength(16);
      expect(Math.max(...positions) - Math.min(...positions)).toBeLessThan(1);
    }
  }
  const row = cards.nth(12);
  await row.evaluate(el => el.scrollIntoView({ block: "center" }));
  const before = await page.evaluate(() => scrollY);
  expect(before).toBeGreaterThan(800);
  await row.locator(".card-trigger").click();
  await expect(page.locator(".parking-details")).toBeVisible();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await page.locator(".back").click();
  await expect(row.locator(".card-trigger")).toBeFocused();
  await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(before, 0);
});

test("search, keyboard, walking estimates, share, cost and filters survive live changes", async ({ page }) => {
  await load(page);
  await page.keyboard.press("/");
  const field = page.locator("#building-search");
  await expect(field).toBeFocused();
  await expect(page.locator(".search-entry.popular")).toHaveCount(8);
  await field.fill("Bascom");
  await field.press("ArrowDown");
  await field.press("Enter");
  await expect(page).toHaveURL(/\?b=0050$/);
  await expect(page.locator(".parking-card").first()).toHaveAttribute("data-id", "campus-6");
  await expect(page.locator(".parking-card").first()).toContainText("5 min");
  await page.getByLabel("Duration").selectOption("240");
  await expect(page).toHaveURL(/stay=240/);
  await expect(card(page, "campus-6").locator(".cost-block")).toHaveText("$7Est. total");
  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByRole("button", { name: "Open spaces", exact: true }).click();
  await page.getByRole("button", { name: "5 min", exact: true }).click();
  await page.getByRole("button", { name: "Show 1 location" }).click();
  await expect(page.locator(".parking-card")).toHaveCount(1);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await card(page, "campus-6").locator(".card-trigger").click();
  await expect(page.locator('.detail-actions a[href*="walking"]')).toHaveAttribute("href", /origin=43\..*destination=43\..*walking/);
  await expect(page.getByText("Price breakdown")).toBeVisible();
  await page.reload();
  await expect(field).toHaveValue("Bascom Hall");
  await expect(page.getByRole("heading", { name: "HC White Garage" })).toBeVisible();
  await expect(page.getByLabel("Duration")).toHaveValue("240");
  await page.keyboard.press("Escape");
  await page.getByLabel("Arrival", { exact: true }).selectOption("30");
  await expect(card(page, "campus-6")).toContainText("~42");
  await page.getByLabel("Arrival", { exact: true }).selectOption("60");
  await expect(card(page, "campus-6")).toContainText("12 now");
  await page.getByLabel("Arrival", { exact: true }).selectOption("custom");
  await page.locator('[type="date"]').fill("2026-12-05");
  await page.locator('[type="time"]').fill("10:30");
  await page.getByRole("button", { name: "Set arrival" }).click();
  await expect(page).toHaveURL(/at=/);
  await expect(card(page, "campus-17")).toContainText("Free");
  await expectFit(page);
});

test("saved lots, parking memory, parking cost and Chinese persist without sharing the note", async ({ page }) => {
  await load(page);
  await card(page, "campus-17").locator(".bookmark").click();
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(page.locator(".parking-card")).toHaveCount(1);
  await page.locator(".card-trigger").click();
  await page.locator(".park-here").click();
  await page.locator('.car-form input[type="text"]').fill("North stairwell L3");
  await page.getByRole("button", { name: "Save parking spot" }).click();
  await page.locator(".language").click();
  await page.clock.setFixedTime(at + 65 * time);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await page.getByRole("button", { name: "我的车", exact: true }).click();
  await expect(page.getByText("North stairwell L3")).toBeVisible();
  await expect(page.locator(".car-stats")).toContainText("1 小时 5 分钟");
  await expect(page.locator(".car-stats")).toContainText("$3");
  await expect(page.locator('dialog a[href*="walking"]')).toHaveAttribute("href", /destination=43\..*walking/);
  expect(page.url()).not.toContain("North");
  await page.getByText("结束停车").click();
  await page.getByText("清除记录").click();
  await expect(page.locator("dialog")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("uw-madison-parking.car"))).toBeNull();
});

test("mobile starts with three full rows, supports touch search and never asks for device location", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true,
    hasTouch: true });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "geolocation", { get() {
      document.documentElement.dataset.locationAccessed = "yes";
      return undefined;
    } });
  });
  const page = await context.newPage();
  await load(page);
  await expectFit(page);
  await expect(page.locator(".parking-card").nth(2)).toBeInViewport({ ratio: 1 });
  await page.locator("#building-search").tap();
  await expect(page.getByRole("option", { name: "Use my location" })).toHaveCount(0);
  await page.getByRole("option", { name: "Bascom Hall" }).tap();
  await expect(page.locator("#building-search")).toHaveValue("Bascom Hall");
  await expect(page.locator(".walk-block").first()).toContainText("5 min");
  await page.locator(".language").tap();
  await expect(page.locator(".walk-block").first()).toContainText("5 分钟");
  await expectFit(page);
  for (const width of [320, 360, 375, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expectFit(page);
  }
  await page.locator(".parking-card .card-trigger").first().tap();
  await expect(page.locator(".detail-actions")).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-location-accessed", "yes");
  await expectFit(page);
  await context.close();
});

test("no page overflow or accessibility violations on primary screens", async ({ page }) => {
  await load(page);
  await checkAccessibility(page);
  await page.locator("#building-search").focus();
  await checkAccessibility(page);
  await page.keyboard.press("Escape");
  await page.locator(".filter-trigger").click();
  await checkAccessibility(page);
  await page.keyboard.press("Escape");
  await card(page, "campus-6").locator(".card-trigger").click();
  await checkAccessibility(page);
  await page.locator(".back").click();
  for (const width of [320, 375, 390, 428, 768, 820, 1024, 1280, 1920]) {
    await page.setViewportSize({ width, height: 830 });
    await page.waitForTimeout(100);
    await expectFit(page);
  }
});

test("EV filter, posted clearances and construction closures agree between the list and detail", async ({ page }) => {
  await load(page);
  await page.locator(".filter-trigger").click();
  await page.getByRole("checkbox", { name: "EV charging" }).check();
  await page.getByRole("button", { name: "Show 9 locations" }).click();
  await expect(page.locator(".parking-card")).toHaveCount(9);
  await expect(card(page, "campus-15")).toHaveCount(0);
  await card(page, "campus-17").locator(".card-trigger").click();
  await expect(page.locator(".advisory")).toContainText("east entrance");
  await expect(page.getByRole("link", { name: "Charging rules" })).toHaveAttribute("href", /#evcharge/);
  await page.getByText("Vehicle clearance").click();
  await expect(page.locator(".clearances")).toContainText("East entrance8′ 2″");
  await expect(page.getByRole("link", { name: "Posted clearances" })).toHaveAttribute("href", /lot-clearance-info/);
  await checkAccessibility(page);
  await page.goBack();
  await expect(page.locator(".parking-card")).toHaveCount(9);
  await page.getByRole("button", { name: "Clear filters" }).click();
  const closed = card(page, "campus-130");
  await expect(closed).toContainText("Closed");
  await expect(closed.getByRole("link")).toHaveCount(0);
  await closed.locator(".card-trigger").click();
  await expect(page.getByRole("link", { name: "Construction updates" })).toHaveAttribute("href", /construction/);
  await expect(page.locator(".drive-link, .stay-cost, .park-here")).toHaveCount(0);
});

test("numeric building search, garage search in Chinese, browser back and forward, and mobile scroll restoration", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 720 });
  await load(page);
  const field = page.locator("#building-search");
  await field.fill("50");
  await field.press("Enter");
  await expect(field).toHaveValue("Bascom Hall");
  const row = page.locator(".parking-card").nth(10);
  await row.evaluate(el => el.scrollIntoView({ block: "center" }));
  const before = await page.evaluate(() => scrollY);
  expect(before).toBeGreaterThan(1000);
  await row.locator(".card-trigger").click();
  await expect(page.locator(".parking-details")).toBeVisible();
  const url = page.url();
  await expect.poll(() => page.evaluate(() => scrollY)).toEqual(0);
  await page.goBack();
  await expect(page.locator(".parking-card")).toHaveCount(16);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(before, 0);
  await page.goForward();
  await expect(page).toHaveURL(url);
  await expect(page.locator(".parking-details")).toBeVisible();
  await page.locator(".back").click();
  await expect(page.locator(".parking-card")).toHaveCount(16);
  await field.fill("17 号停车场");
  await field.press("Enter");
  await expect(page).toHaveURL(/b=0050&lot=campus-17/);
  await field.fill("市营车库");
  await field.press("Enter");
  await expect(page).toHaveURL(/b=0050&lot=city-5/);
  await page.locator(".back").click();
  await expect(page).toHaveURL(/\?b=0050$/);
});

test("share fallback excludes other URL fields and private notes while retaining a useful visit", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined });
    localStorage.setItem("uw-madison-parking.car", JSON.stringify({ id: "city-5", note: "Secret location", at: 1788888800000 }));
  });
  await load(page, "?from=secret&lot=campus-17&stay=240&b=0050&in=15#fragment");
  await page.locator(".details-nav").getByRole("button", { name: "Share" }).click();
  const link = await page.getByRole("textbox", { name: "Copy link" }).inputValue();
  expect(link).toEqual(new URL("./?b=0050&lot=campus-17&in=15&stay=240", page.url()).href);
  await page.getByRole("textbox", { name: "Copy link" }).focus();
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(link);
});

test("new readings do not erase saved locations or display stale data after a failed refresh", async ({ page }) => {
  await load(page);
  const row = card(page, "campus-6");
  await row.locator(".bookmark").click();
  await page.unrouteAll();
  await page.route("**/parking.json?*", route => route.fulfill({ json: {
    qualityVersion: 1,
    campus: { ...snapshot.campus, garages: [null, { ...campus[1], outlook: { forecasts: null } }] },
    city: { ...snapshot.city, publishedAt: new Date(at - 20 * time).toISOString() },
  } }));
  await page.locator(".refresh").click();
  await expect(page.locator(".freshness")).toContainText("City delayed");
  await expect(page.locator(".source-delay a")).toHaveAttribute("href", /cityofmadison.com/);
  await card(page, "campus-17").locator(".card-trigger").click();
  await expect(page.locator(".source-delay")).toHaveCount(0);
  await page.locator(".back").click();
  await expect(page.locator(".source-delay")).toBeVisible();
  await expect(row).toContainText("No live count");
  await expect(card(page, "city-5")).toContainText("Stale");
  await expect(page.locator(".parking-card")).toHaveCount(16);
  await page.unrouteAll();
  await page.route("**/parking.json?*", route => route.fulfill({ status: 503, body: "" }));
  await page.locator(".refresh").click();
  await expect(page.locator(".freshness")).toContainText("Counts unavailable");
  await expect(page.locator(".parking-card .count-block.open")).toHaveCount(0);
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(row).toBeVisible();
  await page.unrouteAll();
  await page.route("**/parking.json?*", route => route.fulfill({ json: snapshot }));
  await page.locator(".refresh").click();
  await expect(page.locator(".freshness.connected")).toBeVisible();
  await expect(row).toContainText("12");
});

test("empty states recover, and no forecast cannot silently turn a space filter into empty results", async ({ page }) => {
  await load(page);
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(page.getByText("No saved parking yet")).toBeVisible();
  await page.getByRole("button", { name: "Show all parking", exact: true }).last().click();
  await page.locator(".filter-trigger").click();
  await page.getByRole("button", { name: "Free", exact: true }).click();
  await page.getByRole("button", { name: "Show 0 locations" }).click();
  await expect(page.getByText("No parking matches")).toBeVisible();
  await page.getByText("Clear filters").click();
  await page.locator(".filter-trigger").click();
  await page.getByText("20+ spaces", { exact: true }).click();
  await page.locator("dialog .primary").click();
  const n = await page.locator(".parking-card").count();
  expect(n).toBeLessThan(16);
  await page.getByLabel("Arrival", { exact: true }).selectOption("60");
  await expect(page.locator(".parking-card")).toHaveCount(16);
  await expect(page.getByLabel("Sort by")).toHaveValue("price");
  await page.getByText("Show current spaces").click();
  await expect(page.locator(".parking-card")).toHaveCount(n);
  await expect(page.getByLabel("Sort by")).toHaveValue("spaces");
});

test("storage restrictions keep search and session favorites usable", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get: () => { throw Error("disabled"); } });
  });
  await load(page, "?b=0050");
  await card(page, "campus-6").locator(".bookmark").click();
  await expect(page.getByText(/Storage is blocked/)).toBeVisible();
  await expect(page.locator("#building-search")).toHaveValue("Bascom Hall");
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(page.locator(".parking-card")).toHaveCount(1);
  await expect(page.locator(".parking-card")).toHaveAttribute("data-id", "campus-6");
});

test("search, rates and saved cards can be used while a slow request is still pending", async ({ page }) => {
  let resume!: () => void;
  const hold = new Promise<void>(resolve => { resume = resolve; });
  await page.clock.setFixedTime(at);
  await page.route("**/parking.json?*", async route => { await hold; await route.fulfill({ json: snapshot }); });
  await page.goto("./");
  try {
    await expect(page.locator(".parking-card")).toHaveCount(16);
    await expect(page.locator(".freshness")).toContainText("Updating parking");
    await page.locator("#building-search").fill("Bascom");
    await page.locator("#building-search").press("Enter");
    await expect(card(page, "campus-6").locator(".walk-block")).toContainText("5 min");
    await expect(card(page, "city-5")).toContainText("$3.60");
    await expect(card(page, "city-5")).not.toContainText("754");
    await card(page, "city-5").locator(".bookmark").click();
  } finally { resume(); }
  await expect(page.locator(".freshness.connected")).toBeVisible();
  await expect(card(page, "city-5")).toContainText("754");
  await expect(card(page, "city-5").locator(".bookmark")).toHaveAttribute("aria-pressed", "true");
});

test.describe("offline support", () => {
  test.use({ serviceWorkers: "allow" });

  test("offline reload retains local search, estimates and parked car without caching maps or availability", async ({ page, context }) => {
    await load(page);
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.getByRole("button", { name: "My car", exact: true }).click();
    await page.locator(".car-form select").selectOption("campus-6");
    await page.getByRole("button", { name: "Save parking spot" }).click();
    const cached = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async key =>
      (await (await caches.open(key)).keys()).map(r => r.url)))).flat());
    expect(cached.some(url => url.includes("campus-map"))).toBeFalsy();
    expect(cached.some(url => url.endsWith(".js"))).toBeTruthy();
    expect(cached.some(url => url.includes("parking.json"))).toBeFalsy();
    await page.unrouteAll();
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText("Offline", { exact: true })).toBeVisible();
    await expect(page.locator(".refresh")).toBeDisabled();
    const resources = await page.evaluate(() => performance.getEntriesByType("resource").map(r => r.name));
    expect(resources.filter(url => url.includes("parking.json"))).toEqual([]);
    await page.locator("#building-search").fill("Bascom");
    await page.locator("#building-search").press("Enter");
    await expect(card(page, "campus-6").locator(".walk-block")).toContainText("5 min");
    await expect(page.locator(".parking-card .count-block.open")).toHaveCount(0);
    await page.getByRole("button", { name: "My car", exact: true }).click();
    await expect(page.getByText("HC White Garage (Lot 6)")).toBeVisible();
  });

  test("parked car details and notes remain available offline, walking directions omit the origin", async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await load(page);
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    const car = page.locator(".header-actions button[aria-label='My car']");
    await car.click();
    await page.locator(".car-form select").selectOption("campus-6");
    const time = page.locator('input[type="datetime-local"]');
    await time.fill("2026-12-01T15:30");
    await page.getByText("Save parking spot").click();
    await expect(page.getByRole("alert")).toContainText("last 7 days");
    await time.fill("2026-12-01T12:25");
    await page.locator('.car-form input[type="text"]').fill("By the lift");
    await page.getByText("Save parking spot").click();
    await car.click();
    await expect(page.locator(".car-stats")).toContainText("1 hr 35 min");
    await expect(page.locator(".car-stats")).toContainText("$4");
    await page.locator("dialog button[title=Edit]").click();
    await expect(time).toHaveValue("2026-12-01T12:25");
    await page.locator('.car-form input[type="text"]').fill("Level 5 east");
    await page.getByText("Save changes").click();
    await page.unrouteAll();
    await context.setOffline(true);
    await page.reload();
    await car.click();
    await expect(page.locator("dialog .car-note")).toHaveText("Level 5 east");
    await expect(page.locator(".car-heading")).toContainText("600 N. Park Street");
    const link = page.getByRole("link", { name: "Walk to my car" });
    await expect(link).toHaveAttribute("href", /destination=43\..*travelmode=walking/);
    expect(await link.getAttribute("href")).not.toMatch(/origin=|Level/);
    await page.getByRole("button", { name: "Parking details" }).click();
    await expect(page.getByRole("heading", { name: "HC White Garage" })).toBeVisible();
    expect(page.url()).not.toMatch(/Level/);
    await expectFit(page);
  });
});

test("a campus hold hides all its numbers and forecasts without blocking the city, rates or directions", async ({ page }) => {
  await load(page, "?b=0050");
  const row = card(page, "campus-6");
  await page.locator(".filter-trigger").click();
  await page.getByText("20+ spaces", { exact: true }).click();
  await page.locator("dialog .primary").click();
  await page.unrouteAll();
  let held = true;
  // Even a malformed server payload containing the original numbers must not leak them.
  const issue = { reason: "frozen", since: new Date(at - 180 * time).toISOString() };
  await page.route("**/parking.json?*", route => route.fulfill({ json: held ?
    { ...snapshot, campus: { ...snapshot.campus, issue } } : snapshot }));
  await page.locator(".refresh").click();
  await expect(page.locator(".freshness")).toContainText("UW counts paused");
  await expect(page.locator(".issue-notice")).toContainText("automatically");
  await expect(card(page, "city-5").locator(".count-block")).toContainText("754");
  await page.locator(".filter-trigger").click();
  await page.getByRole("button", { name: "Campus", exact: true }).click();
  await expect(page.locator("dialog .primary")).toHaveText("Show 15 locations");
  await expect(page.locator("dialog")).toContainText("Space filters are paused");
  await page.locator("dialog .primary").click();
  await expect(page.locator(".parking-card")).toHaveCount(15);
  await expect(row.locator(".count-block")).toHaveText("No live count");
  await expect(row.locator(".drive-link")).toBeVisible();
  await expect(row.locator(".walk-block")).toBeVisible();
  await expect(row.locator(".cost-block")).toContainText("$");
  await expect(page.locator('.result-heading option[value="spaces"]')).toHaveCount(0);
  await page.getByLabel("Arrival", { exact: true }).selectOption("15");
  await expect(page.locator(".plan-notice")).toContainText("Space forecasts are unavailable");
  await expect(page.locator(".plan-notice button")).toHaveCount(0);
  await row.locator(".card-trigger").click();
  await expect(page.locator(".parking-details .count-block")).toHaveText("No live count");
  await expect(page.locator(".parking-details .garage-outlook")).toHaveCount(0);
  await page.locator(".issue-notice button").click();
  await expect(page.locator("dialog")).toContainText("Unchanged since");
  await expect(page.locator("dialog")).toContainText("90 minutes");
  await expectFit(page);
  await page.keyboard.press("Escape");
  held = false;
  await page.locator(".refresh").click();
  await expect(page.locator(".freshness.connected")).toBeVisible();
  await expect(page.locator(".issue-notice")).toHaveCount(0);
  await expect(page.locator(".parking-details .count-block")).toContainText("~27");
  await expect(page.locator(".parking-details .garage-outlook")).toBeVisible();
});

test("with both feeds paused the Chinese mobile page stays usable and each feed recovers independently", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await load(page);
  await page.unrouteAll();
  const issue = { reason: "frozen", since: new Date(at - 190 * time).toISOString() };
  let state = 0;
  await page.route("**/parking.json?*", route => route.fulfill({ json: {
    ...snapshot, campus: state < 2 ? { ...snapshot.campus, issue } : snapshot.campus,
    city: state < 1 ? { ...snapshot.city, issue: { reason: "jump" } } : snapshot.city,
  } }));
  await page.locator(".refresh").click();
  await expect(page.locator(".freshness")).toContainText("Counts unavailable");
  await expect(page.locator(".parking-card")).toHaveCount(16);
  await expect(page.getByLabel("Sort by")).toHaveValue("price");
  await expect(page.locator(".count-block.open")).toHaveCount(0);
  await expect(page.locator(".issue-notice")).toContainText("changed sharply");
  await expectFit(page);
  await page.locator(".language").click();
  await expect(page.locator(".issue-notice")).toContainText("自动显示");
  await expect(page.locator(".issue-notice")).toContainText("长时间未变");
  await expect(card(page, "city-5")).not.toContainText("754");
  await page.locator(".issue-notice button").click();
  await expect(page.locator("dialog")).toContainText("校方未提供发布时间");
  await expect(page.locator("dialog")).toContainText("市府发布");
  await expectFit(page);
  await checkAccessibility(page);
  await page.keyboard.press("Escape");
  state = 1;
  await page.locator(".refresh").click();
  await expect(card(page, "city-5").locator(".count-block")).toContainText("754");
  await expect(card(page, "campus-6").locator(".count-block")).toContainText("暂无实时数据");
  await expect(page.locator(".issue-notice")).not.toContainText("市营");
  await card(page, "city-5").locator(".card-trigger").click();
  await expect(page.locator(".issue-notice")).toHaveCount(0);
  await page.locator(".back").click();
  state = 2;
  await page.locator(".refresh").click();
  await expect(page.locator(".freshness.connected")).toBeVisible();
  await expect(card(page, "campus-6").locator(".count-block")).toContainText("12");
  await expect(page.locator(".issue-notice")).toHaveCount(0);
  await expectFit(page);
});

test("an open tab releases the hold on the next confirmed minute poll without a click", async ({ page }) => {
  await page.clock.install({ time: at });
  let phase = "frozen";
  let requests = 0;
  await page.route("**/parking.json?*", route => {
    const fetched = new Date(at + requests++ * time).toISOString();
    const issue = phase === "healthy" ? undefined : { reason: phase, since: checkedAt };
    return route.fulfill({ json: {
      qualityVersion: 1, campus: { ...snapshot.campus, checkedAt: fetched, issue },
      city: { ...snapshot.city, checkedAt: fetched, publishedAt: fetched },
    } });
  });
  await page.goto("./");
  const label = card(page, "campus-6").locator(".count-block");
  await expect(label).toHaveText("No live count");
  phase = "confirming";
  await page.clock.fastForward(61_000);
  await expect(label).toHaveText("Checking");
  phase = "healthy";
  await page.clock.fastForward(61_000);
  await expect(label).toContainText("12");
  await expect(page.locator(".freshness.connected")).toBeVisible();
  await expect(page.locator(".issue-notice")).toHaveCount(0);
  expect(requests).toBeGreaterThanOrEqual(3);
});
