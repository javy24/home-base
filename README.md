# Javy's Tings

A personal dashboard: Red Sox, Thunder, college football (top 25 + Oklahoma State), UFC, Fortnite,
holidays, Apple/iOS and tech news,
all on one calendar. Plain HTML/CSS/JS with no build step.

## Run it locally

```bash
cd home-base && python3 -m http.server 8080
```

Then open http://localhost:8080.

## Customize

- **config.js**: favorite teams, category colors, how many days ahead to look, and hand-picked
  dates (Fortnite events, Apple events, anything the live feeds don't cover).
- **Settings** button on the page: favorite teams (saved in your browser).
- **Add my own event** under the calendar: one-off events (saved in your browser).

## Live data sources (fetched by your browser, no API keys)

| Section | Source |
| --- | --- |
| MLB games | statsapi.mlb.com |
| MLB news, college football, NBA, UFC | site.api.espn.com (unofficial public endpoints) |
| Fortnite in-game news | fortnite-api.com |
| Tech headlines, Apple talk | hn.algolia.com (Hacker News) |
| Latest iOS version | api.ipsw.me |

ESPN's endpoints are unofficial and could change or start blocking browsers. If a feed fails,
its panel shows a message and the rest keeps working.

## Sprites tab

`#sprites` (the Sprites tab) tracks Fortnite Sprites: each Sprite's forms (Standard plus its variants such as Infinite or
Unvaulted), which you've mastered, what's coming next, and the next Mastery Monday. It's built only from the
`kind: 'sprites'` entries and `spriteVariants` in `config.js` (Epic-confirmed). Checkmarks are saved on each device;
"Move your progress to another device" copies them over with a code.

## Saved data and history

The live feeds only describe what's happening now; they drop events once they're over. So the dashboard keeps its own memory:

- **`data/events.json`**: a GitHub Actions job (`.github/workflows/update-data.yml`, script `scripts/update-data.cjs`) runs every 3 hours, fetches every feed, and merges the results into this file. It keeps about 6 months of past events, adds new ones, updates changed ones (times, scores) and removes upcoming events that were cancelled. It only commits when something changed. Run it by hand from the repo's Actions tab ("Update dashboard data" → "Run workflow").
- **Browser backup**: each browser also saves what it has seen (localStorage key `hb:hist`), so the calendar still works if the saved file is ever unavailable.
- The page loads the saved file first, then the live feeds on top for up-to-the-minute scores. If a live feed fails, its card says it's showing saved data.

`sources.js` holds the feed code used by both the page and the job, so they always agree.

## Checks and tests

Everything that changes the site is checked first:

- `node scripts/validate.cjs` validates `config.js` (required fields, real dates, end after start, safe links,
  weekly repeats that cross daylight saving must use `zone`) and the saved data. The data job runs it before saving.
- `node --test tests/*.test.cjs`: unit tests for the feed code, history merging, time zones and validation.
- `node tests/smoke.cjs`: loads the real page in a browser with every outside feed blocked and checks that it still
  works, survives a broken config entry, and doesn't bring back cancelled events. Needs Playwright.
- `.github/workflows/checks.yml` runs all three on every push, including the scheduled refresher's.

The page itself skips invalid events and draws each section separately, so one bad entry or card can't blank it.

## Putting it on a domain

Any static host works: drop this folder on Cloudflare Pages, Netlify, Vercel or GitHub Pages,
then point your domain at it in that host's settings.

## The living banner, weather (life.js)

`life.js` is an optional layer on top of `app.js`; if it fails, the calendar still works.

- **Sky:** drawn from the real sun position, moon phase and forecast for `weather` in config.js (Tulsa).
- **Weather and alerts:** National Weather Service (`api.weather.gov`), straight from the browser, no key. Refreshes every 10 minutes.
- **Animations** can be turned off in Settings, and follow the device's reduced-motion setting.

## Team records and the "Trying out" cards (extras.js)

- **Records in the header:** the Thunder always show. Oklahoma State shows only during its season, and the Red Sox only in the regular season (`HB.inSeason` in sources.js decides, from the schedule).
- **Numbered cards:** each has an `<article data-x="...">` in index.html and a matching entry in `CARDS`. Delete both to drop one.
- Sources: ESPN (standings, rankings, logos) and National Weather Service radar. Straight from the browser, no keys. The data job also saves the ESPN parts to `data/extras.json`, used when a live feed can't be reached.

## Tech tab (tech.js)

`data/tech.json` holds up to 7 days of 3 to 10 checked stories, newest day first. A scheduled Claude task rewrites it every day; `HB.checkTech` in sources.js defines the format and the validator enforces it. Below it: what's trending on Hacker News.

## Seasons

The college football card and top 25 leave a week after the last game and return 10 days before the first. The AL East card shows during the Red Sox regular season.
