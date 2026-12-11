# UW–Madison Visitor Parking

[Open the parking site](https://zhongxu1027.github.io/uw-madison-parking/)

Search by building name, address, or number, or choose a popular destination. Selecting a building updates the shareable URL (for example, `?b=0155` for Computer Sciences). Confirmed spaces are ordered by proximity. A garage with an unknown or stale count comes first if it is closer than the nearest confirmed space. Full garages and garages closed to visitors appear last. Counts from 1 to 19 are marked as limited. Estimated walking time uses straight-line distance × 1.3 divided by 80 metres per minute. Each card links to driving and walking directions.

The site opens in English. Visitors can switch to Simplified Chinese in the header, and the browser remembers their choice.

## Visitor rates

Each parking card shows the standard visitor rate that applies at the current Madison time, including the billing increment and any applicable session cap. Use **Hours & access** for the facility’s schedule. Lot 130 has its own surface-lot tariff and overnight closure. University Hospital has a different night schedule and offers ticket validation for patients. The State Street Campus Garage uses the city’s rates.

Rate schedules were checked on December 1, 2026. Each campus garage’s `visitorRate` in [the directory](src/data/garages.json) selects its schedule in [src/visitor-rates.ts](src/visitor-rates.ts). Schedules apply in Madison local time and also work with previously published parking snapshots. Posted event prices and temporary access restrictions can take precedence. [UW visitor rates](https://transportation.wisc.edu/rates/#visitor-rates) · [UW lot hours](https://transportation.wisc.edu/parking-lots/locations-and-hours/) · [UW Health patient parking](https://www.uwhealth.org/locations/university-hospital-170) · [City garage rates](https://www.cityofmadison.com/parking/garages-lots/state-street-campus-garage) · [City evening and weekend caps](https://www.cityofmadison.com/parking/garages-lots/hourly-rates/explanation-of-rates)

## Parking and building data

Building names, addresses, coordinates, and departments come from the campus map. The search index covers the buildings in the official directory. [UW building data](https://www.map.wisc.edu/api/v1/buildings) · [Campus building directory](https://www.map.wisc.edu/buildings/)

A Cloudflare Worker on the Free plan checks both parking feeds every minute. A SQLite-backed Durable Object stores the latest readings and shares them between the scheduled job and visitors. If either source fails, the service keeps that source’s last successful reading and its original timestamp. The site shows the city’s publication time separately from the time it checked the feed. All times are local to Madison. [Campus parking feed](https://www.map.wisc.edu/api/v1/parking) · [City parking feed](https://www.cityofmadison.com/parking/data/ramp-availability.json)

On December 1, 2026, the campus feed included Lot 75 and Lot 130 with `properties.availability` set to `null`. Their cards identify the missing count and display a numeric count as soon as UW supplies one.

## Parking trends and estimates

**View trend** opens the last two hours of measured spaces and the next hour of estimates. Move over the chart or focus it and use the arrow keys to inspect individual readings. The solid line shows observations and the dashed line shows estimates. Current counts still determine sorting and recommendations.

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

Run `npm run update:buildings` to refresh the building directory, `npm test` to check the parking and search logic, and `npm run build` to generate the production site in `dist/`.

To exercise history locally, run `npm ci --prefix worker` and `npm run dev --prefix worker`. Start the frontend in a second terminal with `VITE_PARKING_API_URL=http://127.0.0.1:8787/parking.json npm run dev`. Local storage starts independently of production. Request `http://127.0.0.1:8787/__scheduled` to simulate a scheduled check or leave the page visible for minute-by-minute polling. The automated tests use an in-memory SQLite database to check multi-day patterns without waiting or writing to the live service.
