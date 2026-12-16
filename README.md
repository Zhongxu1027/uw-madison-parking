# UW–Madison Visitor Parking

Use the [interactive parking map](https://zhongxu1027.github.io/uw-madison-parking/) to compare visitor parking, plan a visit or find a parked car. Try [a two-hour visit to Bascom Hall](https://zhongxu1027.github.io/uw-madison-parking/?b=0050) or [a four-hour stay near Computer Sciences](https://zhongxu1027.github.io/uw-madison-parking/?b=0155&stay=240). English and Simplified Chinese are available in the header.

## Plan a visit

- Search buildings, departments, streets, campus numbers or lots. Press `/` for search, use the arrow keys to choose a result and Enter to confirm. Tap a landmark on the map to select a destination.
- Set arrival to now, 15, 30 or 60 minutes from now, or a Madison date and time within seven days. The default stay is two hours. Durations range from 30 minutes to 24 hours.
- Filter by spaces, total parking cost, walking time, operator or visitor EV charging. Sort by distance, spaces, price or lot number. When forecasts are unavailable, the planner offers price and distance comparisons and pauses space filters.
- Choose **Spaces** or **Price** on the map. Select a marker or card for a cost breakdown, entry rules, vehicle clearances, trends and navigation. Tap grouped markers to zoom. The map also supports dragging, pinch zoom, arrow keys, `+`, `-` and Home.
- **Share** copies a link with the building (`b`), facility (`lot`), arrival delay (`in`) or Unix time in milliseconds (`at`), and duration in minutes (`stay`). Past arrivals revert to the present. Filters, GPS, personal notes and unrelated URL parameters are omitted.

The initial list prioritizes open spaces. With a destination, the nearest open location leads unless an even closer facility has no confirmed count. Full and restricted facilities come last in this view. Counts from 1 to 19 are marked as limited. Estimates and displayed times use `America/Chicago`, including daylight saving changes.

## Saved parking, privacy and offline use

**Saved** keeps favorite garages. **My car** records the facility, entry time and an optional level or space note. Entry can be backdated up to seven days. The estimated running cost follows the same rates as the planner. Edit the record or confirm **End parking** to remove it. Saving a location does not pay for or reserve parking.

Favorites, the last three selected buildings, language and the parking record are kept in the browser's local storage. If storage is blocked, the app shows a warning and changes last for the current tab. Location is requested only on demand, is used in memory and is excluded from shared links, history state and usage events. **Route from my location** calculates an approximate walk back to the car on-device. Opening directions hands the selected route to Google Maps.

After an online production visit on a supported device, a service worker caches the app, map and directory under the site's own path. The browser may evict this cache. Offline visits can still use local search, rates, saved parking and the map. A location fix may require a signal. Live counts and external directions require a connection. The cache excludes parking snapshots, analytics and personalized URLs.

## Visitor rates and access

The planner divides each visit at changes in the applicable rate. It rounds up within each period and applies published session caps. Totals are estimates in USD. Actual charges may differ due to events, special restrictions, validation or rounding. Charging fees are separate. University Hospital has a different night schedule and offers patient validation. Each campus garage’s `visitorRate` in [the directory](src/data/garages.json) selects its [rate schedule](src/visitor-rates.ts). The city garage has its own half-hour rate and caps. [UW visitor rates](https://transportation.wisc.edu/rates/#visitor-rates) · [UW Health patient parking](https://www.uwhealth.org/locations/university-hospital-170) · [City garage rates](https://www.cityofmadison.com/parking/garages-lots/state-street-campus-garage) · [City cap periods](https://www.cityofmadison.com/parking/garages-lots/hourly-rates/explanation-of-rates)

Access notes, charging locations and clearance data were reviewed on December 15, 2026. They are curated in [src/facilities.ts](src/facilities.ts) and the entry checks in [src/planner.ts](src/planner.ts) and [src/parking.ts](src/parking.ts). Recheck these sources when UW changes an entrance or reopens a lot. Remove the Lot 130 closure when confirmed, and review the dated detours for Lots 7 and 17. Lot 29's visitor overnight restriction is flagged when a stay extends past local midnight. Check posted limits for the specific entrance and floor. General parking availability does not indicate charger availability. [UW lot hours](https://transportation.wisc.edu/parking-lots/locations-and-hours/) · [Construction notices](https://transportation.wisc.edu/construction/) · [EV charging](https://transportation.wisc.edu/parking-lots/#evcharge) · [Clearance directory](https://transportation.wisc.edu/parking-lots/lot-clearance-info/)

## Map data and routing

The [bundled map and pedestrian network](src/data/campus-map.json) are derived from © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), extracted December 16, 2026 UTC, and are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The production app displays attribution and needs no third-party tile service. The map uses a local projection in metres with north up.

The app finds short walks over the connected pedestrian network and estimates time at 80 metres/minute. It falls back to straight-line distance × 1.3 when a usable path is missing. Connections to building or garage coordinates are approximate. Routes may include stairs and may miss closures. Always follow signs at the site.

To refresh the map, export the following two Overpass queries to `campus.json` and `overview.json`, then run `npm run build:map -- /path/to/campus.json /path/to/overview.json`. The smaller second query adds context on tall screens. The raw exports stay outside Git. Normal builds use the committed extract.

```text
[out:json][timeout:45][bbox:43.052,-89.455,43.097,-89.376];
(way["highway"];
way["railway"="rail"];
way["building"];
way["natural"~"water|wood|wetland|scrub|grassland|beach"];
way["landuse"~"grass|forest|recreation_ground|cemetery|meadow|village_green|allotments|farmland"];
way["leisure"~"park|pitch|nature_reserve|garden|golf_course|stadium|track|playground|common"];
way["waterway"~"stream|river|canal"];
way["amenity"="parking"];
relation["natural"="water"];
);
out geom;
```

```text
[out:json][timeout:45][bbox:43.018,-89.455,43.052,-89.376];
(way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential)"];
way["railway"="rail"];
way["natural"~"water|wood|wetland|scrub|grassland"];
way["landuse"~"forest|recreation_ground|cemetery|meadow"];
way["leisure"~"park|nature_reserve|garden|golf_course|stadium|common"];
relation["natural"="water"];
);
out geom;
```

## Parking and building data

Building names, addresses, coordinates, and departments come from the campus map. The search index covers the buildings in the official directory. [UW building data](https://www.map.wisc.edu/api/v1/buildings) · [Campus building directory](https://www.map.wisc.edu/buildings/)

A Cloudflare Worker on the Free plan checks both parking feeds every minute. A SQLite-backed Durable Object stores the latest readings and shares them between the scheduled job and visitors. If either source fails, the service keeps that source’s last successful reading and its original timestamp. The site shows the city’s publication time separately from the time it checked the feed. All times are local to Madison. [Campus parking feed](https://www.map.wisc.edu/api/v1/parking) · [City parking feed](https://www.cityofmadison.com/parking/data/ramp-availability.json)

When UW publishes a missing count, the app displays no numeric availability. The local directory keeps omitted facilities accessible for saved places and rates. Refresh failures, readings at least 15 minutes old and implausible future timestamps suppress counts. Open the timestamp in the header to check each source.

## Parking trends and estimates

**View trend** opens the last two hours of measured spaces and the next hour of estimates. Move over the chart or focus it and use the arrow keys to inspect individual readings. The solid line shows observations and the dashed line shows estimates. Arrive now uses observed counts. Relative arrival times use eligible forecasts that align with the requested time. A current observation is labeled separately when a forecast is missing.

The Worker keeps eight weeks of measurements in the existing Durable Object. Every five-minute interval retains the latest valid count for each garage, including zero. UW observations use their check time. City observations use their publication time, so checking the same release twice adds no points. Failed, stale and undated city readings are excluded.

For each garage the Worker matches the latest reading and each target time to observations within five minutes on previous Madison dates. Weekdays and weekends are compared separately. The median change across matched dates is added to the current count and rounded to a nonnegative integer. Each of the 15, 30 and 60 minute estimates requires at least three distinct matching dates. A garage may have enough data for only some horizons. Entry restrictions at the target time take priority. Events and temporary closures can still change availability.

The live `/parking.json` response adds an optional `outlook` to each garage with a valid reading. It contains `asOf`, `weekend`, two hours of `history` and three `forecasts` with target times, counts, sample days and entry restrictions. Outlook timestamps are Unix milliseconds. Older snapshots and the Pages backup work without this field.

The Worker saves the first available forecasts in each five-minute interval and checks them against later official counts in the corresponding target interval. Each feed's `accuracy` reports matched sample counts and rolling mean absolute errors in spaces over 56 days. Compare `mae` with `baselineMae` for the same observations to see whether the forecasts improve on holding the current count constant. Lower values indicate smaller errors. Results appear only after forecasts can be scored.

## Feed alerts and usage statistics

The **Check parking feed freshness** workflow checks the deployed endpoint hourly. It uses the `PARKING_API_URL` repository variable when set, otherwise the Pages snapshot. A failed request, an empty source, or a reading at least 15 minutes old opens a GitHub issue. For city data the check also considers the publication time when supplied. Subsequent failures share the open issue, which closes after recovery. Enable issue notifications for the repository to receive alerts.

When checking the live Worker, the workflow also checks whether valid observations reached history and whether the three estimates respect their sample thresholds. It logs the error comparisons when available. The initial collection period is a healthy state.

Set the public `GOATCOUNTER_ENDPOINT` repository variable to your GoatCounter site's HTTPS `/count` URL and rebuild Pages to enable counting. For a local build use `VITE_GOATCOUNTER_ENDPOINT`. An empty endpoint disables collection. The frontend sends fixed event names and public building IDs and omits cookies, referrers, search terms and page URLs. [GoatCounter counting endpoint](https://www.goatcounter.com/help/pixel)

Use totals for `building-<id>` to see destination choices and `route-walk` and `route-drive` to compare directions clicks. Divide `first-selection` by `page-open` to get the fraction of page opens followed by a manual building choice. Each page load contributes at most one first selection. Opening a shared building link contributes a page open.

## Deployment

GitHub Pages hosts the website. The **Publish campus parking** GitHub Actions workflow builds the frontend and a static backup of the parking data. With the `PARKING_API_URL` repository variable set, the frontend checks the Worker every minute. If the Worker is unreachable, it marks the backup as stale and keeps any newer reading already on screen. Without that variable, it reads the Pages snapshot.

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

Run `npm run update:buildings` to refresh the building directory, `npm test` for logic, map, feed and data tests, and `npm run build` to type-check and create the site and offline worker in `dist/`.

The Playwright suite builds the app under its Pages subdirectory and uses controlled feed responses. It checks keyboard and touch interactions, phone and desktop layouts, filters, car recovery, offline reloads, sharing and automated accessibility rules. Choose a Playwright installation or supply an existing Chrome executable through `CHROME_BIN`.

```sh
npx playwright install chromium webkit
npm run test:browser
PW_BROWSER=webkit npm run test:browser
```

To exercise history locally, run `npm ci --prefix worker` and `npm run dev --prefix worker`. Start the frontend in a second terminal with `VITE_PARKING_API_URL=http://127.0.0.1:8787/parking.json npm run dev`. Local storage starts independently of production. Request `http://127.0.0.1:8787/__scheduled` to simulate a scheduled check or leave the page visible for minute-by-minute polling. The automated tests use an in-memory SQLite database to check multi-day patterns without waiting or writing to the live service.
