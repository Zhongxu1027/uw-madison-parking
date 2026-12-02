# UW–Madison Visitor Parking

[Open the parking site](https://zhongxu1027.github.io/uw-madison-parking/)

Search for a campus building by name, street address, or building number, or choose one of eight popular destinations. Garages with recent reports of open visitor spaces and no known entry restriction appear first. Within each group, garages are sorted by straight-line distance to the selected building. Each result includes driving directions to the garage and walking directions to the building.

The site opens in English. Visitors can switch to Simplified Chinese in the header, and the browser remembers their choice.

## Visitor rates

Each parking card shows the standard visitor rate that applies at the current Madison time, including the billing increment and any applicable session cap. Use **Hours & access** for the facility’s schedule. Lot 130 has its own surface-lot tariff and overnight closure. University Hospital has a different night schedule and offers ticket validation for patients. The State Street Campus Garage uses the city’s rates.

Rate schedules were checked on December 1, 2026. The site calculates the applicable time band locally. Posted event prices and temporary access restrictions can take precedence. The published schedules are maintained in [src/visitor-rates.ts](src/visitor-rates.ts). Sources include [UW visitor rates](https://transportation.wisc.edu/rates/#visitor-rates), [UW lot hours](https://transportation.wisc.edu/parking-lots/locations-and-hours/), [UW Health patient parking](https://www.uwhealth.org/locations/university-hospital-170), [State Street Campus Garage rates](https://www.cityofmadison.com/parking/garages-lots/state-street-campus-garage), and the [city’s explanation of evening and weekend caps](https://www.cityofmadison.com/parking/garages-lots/hourly-rates/explanation-of-rates).

## Parking and building data

Building names, addresses, coordinates, and departments come from the campus map. The search index covers the buildings in the official directory. [UW building data](https://www.map.wisc.edu/api/v1/buildings) · [Campus building directory](https://www.map.wisc.edu/buildings/)

A Cloudflare Worker on the Free plan checks both parking feeds every minute. A SQLite-backed Durable Object stores the latest readings and shares them between the scheduled job and visitors. If either source fails, the service keeps that source’s last successful reading and its original timestamp. The site shows the city’s publication time separately from the time it checked the feed. All times are local to Madison. [Campus parking feed](https://www.map.wisc.edu/api/v1/parking) · [City parking feed](https://www.cityofmadison.com/parking/data/ramp-availability.json)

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
