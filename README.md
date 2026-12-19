# UW–Madison Visitor Parking

Use the [parking finder](https://zhongxu1027.github.io/uw-madison-parking/) to compare visitor parking, plan a visit or find a parked car. Try [a two-hour visit to Bascom Hall](https://zhongxu1027.github.io/uw-madison-parking/?b=0050) or [a four-hour stay near Computer Sciences](https://zhongxu1027.github.io/uw-madison-parking/?b=0155&stay=240). English and Simplified Chinese are available in the header.

## Plan a visit

- Search buildings, departments, streets, campus numbers or lots. Press `/` for search, use the arrow keys to choose a result and Enter to confirm. Choose a popular or recent destination from the search box.
- Set arrival to now, 15, 30 or 60 minutes from now, or a Madison date and time within seven days. The default stay is two hours. Durations range from 30 minutes to 24 hours.
- Filter by spaces, total parking cost, walking time, operator or visitor EV charging. Sort by distance, spaces, price or lot number. When the selected garages have no current counts or arrival forecasts, the planner keeps price and walking comparisons available and pauses space filters.
- Compare spaces and estimated total prices side by side. Selecting a building adds walk times. Open any row to check the cost breakdown, entry rules, vehicle clearances and trends. Use **Directions** on the row to start navigation.
- **Share** copies a link with the building (`b`), facility (`lot`), arrival delay (`in`) or Unix time in milliseconds (`at`), and duration in minutes (`stay`). Past arrivals revert to the present. Filters, personal notes and unrelated URL parameters are omitted.

The initial list prioritizes open spaces. With a destination, the nearest open location leads unless an even closer facility has no confirmed count. Full and restricted facilities come last in this view. Counts from 1 to 19 are marked as limited. Estimates and displayed times use `America/Chicago`, including daylight saving changes.

## Saved parking, privacy and offline use

**Saved** keeps favorite garages. **My car** records the facility, entry time and an optional level or space note. Entry can be backdated up to seven days. The estimated running cost follows the same rates as the planner. Edit the record or confirm **End parking** to remove it. Saving a location does not pay for or reserve parking.

Favorites, the last three selected buildings, language and the parking record are kept in the browser's local storage. If storage is blocked, the app shows a warning and changes last for the current tab. The site never requests your device location. Selecting directions opens Google Maps. **Walk to my car** supplies only the garage destination, leaving the starting point to the navigation app.

After an online production visit on a supported device, a service worker caches the app, walking distances and directory under the site's own path. The browser may evict this cache. Offline visits can still use local search, rates, saved parking and walking estimates. Live counts and external directions require a connection. The cache excludes parking snapshots, analytics and personalized URLs.

## Visitor rates and access

The planner divides each visit at changes in the applicable rate. It rounds up within each period and applies published session caps. Totals are estimates in USD. Actual charges may differ due to events, special restrictions, validation or rounding. Charging fees are separate. University Hospital has a different night schedule and offers patient validation. Each campus garage’s `visitorRate` in [the directory](src/data/garages.json) selects its [rate schedule](src/visitor-rates.ts). The city garage has its own half-hour rate and caps. [UW visitor rates](https://transportation.wisc.edu/rates/#visitor-rates) · [UW Health patient parking](https://www.uwhealth.org/locations/university-hospital-170) · [City garage rates](https://www.cityofmadison.com/parking/garages-lots/state-street-campus-garage) · [City cap periods](https://www.cityofmadison.com/parking/garages-lots/hourly-rates/explanation-of-rates)

Access notes, charging locations and clearance data were reviewed on December 15, 2026. They are curated in [src/facilities.ts](src/facilities.ts) and the entry checks in [src/planner.ts](src/planner.ts) and [src/parking.ts](src/parking.ts). Recheck these sources when UW changes an entrance or reopens a lot. Remove the Lot 130 closure when confirmed, and review the dated detours for Lots 7 and 17. Lot 29's visitor overnight restriction is flagged when a stay extends past local midnight. Check posted limits for the specific entrance and floor. General parking availability does not indicate charger availability. [UW lot hours](https://transportation.wisc.edu/parking-lots/locations-and-hours/) · [Construction notices](https://transportation.wisc.edu/construction/) · [EV charging](https://transportation.wisc.edu/parking-lots/#evcharge) · [Clearance directory](https://transportation.wisc.edu/parking-lots/lot-clearance-info/)

## Walking estimates

The [walking distance table](src/data/walk-distances.json) is derived from © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), extracted December 16, 2026 UTC. The table is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

The [generator](scripts/build-walk-distances.ts) computes distances along connected public pedestrian paths. The app looks up distances by garage and building ID and estimates walking time at 80 metres per minute. New or uncertain connections use straight-line distance × 1.3, marked with ≈. Building entrances are approximate. Paths can include stairs or temporary closures.

When the directory or walkways change, export this Overpass query as JSON outside the repository, then run `npm run build:walks -- /path/to/paths.json`. Normal builds use the committed table. No routing service is called during a search.

```text
[out:json][timeout:45][bbox:43.052,-89.455,43.097,-89.376];
way["highway"~"^(path|footway|cycleway|steps|pedestrian)$"];
out geom;
```

## Parking and building data

Building names, addresses, coordinates, and departments come from the campus map. The search index covers the buildings in the official directory. [UW building data](https://www.map.wisc.edu/api/v1/buildings) · [Campus building directory](https://www.map.wisc.edu/buildings/)

A Cloudflare Worker on the Free plan normally checks both parking feeds once per minute. A SQLite-backed Durable Object stores the latest readings and shares them between the scheduled job and visitors. If a request fails, the service keeps the directory and previous timestamp while hiding that source’s counts. The site shows the city’s publication time separately from the time it checked the feed. All times are local to Madison. [Campus parking feed](https://www.map.wisc.edu/api/v1/parking) · [City parking feed](https://www.cityofmadison.com/parking/data/ramp-availability.json)

### Requests to the data providers

The cron, page visits, GitHub health checks and static backups all share the same minute snapshot. The Worker sends the previous UW ETag with each conditional request. If UW returns HTTP 304, the Worker rechecks the saved values for a freeze. The validator and raw counts stay in private Durable Object storage.

Each source has its own persistent retry time. The Worker doubles the delay after each consecutive failure. HTTP 403 starts at one hour and tops out at six hours, HTTP 429 at 15 minutes up to one hour, and other errors at two minutes up to 30 minutes. A longer `Retry-After` takes precedence. A valid response resets the failure count. A source with frozen, missing, delayed or unverified readings waits five minutes between checks. A tentative recovery or a city jump is checked again the next minute. Skipped polls preserve the last check time and never add observations.

The live snapshot's `upstream` field reports HTTP status, consecutive failures, and any retry time per source. The most recent failure remains visible for 24 hours after the error, including after recovery. The Worker logs each failed attempt without response bodies.

Pages restores the last validated directory from GitHub Actions cache. The first build each UTC day checks UW for changes using its ETag when available. Other builds reuse the result, including a fallback to the last usable directory or the bundled copy on failure. Cache eviction can cause another check. The five-minute static parking backup schedule is independent of directory updates.

### How to read the counts

Open **Updates & sources** in the header or **Details** in a data warning. UW supplies no publication timestamp. “Checked” records when the service fetched the data. The city provides its own publication time. These are estimates of visitor spaces. Check the entrance sign before parking. [UW visitor counts](https://transportation.wisc.edu/parking-lots/lot-occupancy-count/) · [City availability](https://www.cityofmadison.com/parking/garages-lots/current-hourly-parking-availability)

The two sources recover independently. [The service](worker/quality.ts) uses the following checks, which are site heuristics and can pause a genuinely quiet source.

- A campus hold starts when at least five comparable garages have unchanged counts across 90 minutes with no gap over 15 minutes. Reordering the directory or dropping a count does not establish recovery. Two polls in different minutes with counts changed from the held baseline and at least five comparable garages release the hold. A single full garage remains a valid zero.
- A city change of 200 or more spaces within 15 minutes needs confirmation from another publication. A return to the earlier range also clears the hold. The service checks the [926 public spaces listed by the city](https://www.cityofmadison.com/parking/garages-lots/state-street-campus-garage), rejects conflicting or regressive timestamps and never treats a repeated poll as a new publication.
- A missing count stays blank. The service hides failed, undated city, future and expired readings. The age limit is 15 minutes. Directory entries, walking estimates, rates, directions and saved places remain usable.

A held source has an `issue` with a `reason` and an optional `since` time. Its counts are null and it carries no forecasts, history or accuracy summaries. The client also rejects numbers in responses without the current `qualityVersion`. Visible pages check again every minute and restore counts automatically.

## Parking trends and estimates

**View trend** opens the last two hours of measured spaces and the next hour of estimates. Move over the chart or focus it and use the arrow keys to inspect individual readings. The solid line shows observations and the dashed line shows estimates. Arrive now uses observed counts. Relative arrival times use eligible forecasts that align with the requested time. A current observation is labeled separately when a forecast is missing.

The Worker keeps eight weeks of measurements in the existing Durable Object. Every five-minute interval retains the latest valid count for each garage, including zero. UW observations use their check time. City observations use their publication time, so checking the same release twice adds no points. Failed, stale and undated city readings are excluded. Numeric observations from suspect periods remain in the original five-minute history. Separate quality metadata marks the affected windows, including the start of a freeze before it was detected. On first use the Worker checks the existing history without rewriting it. Held observations do not enter displayed trends or future matches.

For each garage the Worker matches the latest reading and each target time to observations within five minutes on previous Madison dates. Weekdays and weekends are compared separately. The median change across matched dates is added to the current count and rounded to a nonnegative integer. Each of the 15, 30 and 60 minute estimates requires at least three distinct matching dates. A garage may have enough data for only some horizons. Entry restrictions at the target time take priority. Events and temporary closures can still change availability.

The live `/parking.json` response adds an optional `outlook` to each garage with a valid reading. It contains `asOf`, `weekend`, two hours of `history` and three `forecasts` with target times, counts, sample days and entry restrictions. Outlook timestamps are Unix milliseconds. Older snapshots and the Pages backup work without this field.

The Worker saves the first available forecasts in each five-minute interval and checks them against later official counts in the corresponding target interval. Each feed's `accuracy` reports matched sample counts and rolling mean absolute errors in spaces over 56 days. Compare `mae` with `baselineMae` for the same observations to see whether the forecasts improve on holding the current count constant. Lower values indicate smaller errors. Campus scores remain provisional until counts change. Scores that overlap a hold are discarded. Results appear only after forecasts can be scored. Matching the upstream count does not verify how many spaces were physically free.

## Feed alerts and usage statistics

The **Check parking feed freshness** workflow checks the deployed endpoint hourly. It uses the `PARKING_API_URL` repository variable when set, otherwise the Pages snapshot. A failed request, a quality hold, missing numeric data, a missing city publication time, or a reading at least 15 minutes old opens a GitHub issue. Only the first failure of an incident fails the workflow and opens a bot issue. While that issue stays open, later failures leave a warning and a run summary without another failed run. The first healthy check closes the issue and resets the alert. GitHub issue subscription notifications are separate.

When checking the live Worker, the workflow also checks whether valid observations reached history and whether the three estimates respect their sample thresholds. It logs the error comparisons when available. The initial collection period is a healthy state.

Set the public `GOATCOUNTER_ENDPOINT` repository variable to your GoatCounter site's HTTPS `/count` URL and rebuild Pages to enable counting. For a local build use `VITE_GOATCOUNTER_ENDPOINT`. An empty endpoint disables collection. The frontend sends fixed event names and public building IDs and omits cookies, referrers, search terms and page URLs. [GoatCounter counting endpoint](https://www.goatcounter.com/help/pixel)

Use totals for `building-<id>` to see destination choices and `route-walk` and `route-drive` to compare directions clicks. Divide `first-selection` by `page-open` to get the fraction of page opens followed by a manual building choice. Each page load contributes at most one first selection. Opening a shared building link contributes a page open.

## Deployment

GitHub Pages hosts the website. The **Publish campus parking** GitHub Actions workflow builds the frontend and a static backup of the parking data. With the `PARKING_API_URL` repository variable set, the frontend checks the Worker every minute. The backup uses the same checked Worker response and omits forecasts. If the Worker is unreachable, the app can still show the directory and hides live numbers. Without that variable, the browser reads the Pages snapshot and its build uses the project’s default Worker. Deploy the Worker before publishing frontend changes that require a new quality version.

To deploy the data service to a Cloudflare Workers Free account, sign in to Wrangler and run the following from the repository root.

```sh
npm ci --prefix worker
npm run deploy --prefix worker
```

The Worker configuration creates the SQLite-backed Durable Object and registers the `* * * * *` cron trigger. Set the GitHub Actions repository variable `PARKING_API_URL` to the deployed HTTPS URL followed by `/parking.json`, then run **Publish campus parking**.

## Local development

Use Node.js 24 or later. To download current parking data and start the local site, run the following from the repository root.

```sh
npm ci
npm run update:parking
npm run dev
```

Run `npm run update:buildings` for a manual directory refresh outside the daily Pages cache, `npm test` for logic, walking distance, feed and data tests, and `npm run build` to type-check and create the site and offline worker in `dist/`.

The Playwright suite builds the app under its Pages subdirectory and uses controlled feed responses. It checks keyboard and touch interactions, phone and desktop layouts, filters, car recovery, offline reloads, sharing and automated accessibility rules. Choose a Playwright installation or supply an existing Chrome executable through `CHROME_BIN`.

```sh
npx playwright install chromium webkit
npm run test:browser
PW_BROWSER=webkit npm run test:browser
```

To exercise history locally, run `npm ci --prefix worker` and `npm run dev --prefix worker`. Start the frontend in a second terminal with `VITE_PARKING_API_URL=http://127.0.0.1:8787/parking.json npm run dev`. Local storage starts independently of production. Request `http://127.0.0.1:8787/__scheduled` to simulate a scheduled check or leave the page visible for minute-by-minute polling. The automated tests use an in-memory SQLite database to check multi-day patterns without waiting or writing to the live service.
