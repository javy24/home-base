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

## Putting it on a domain

Any static host works: drop this folder on Cloudflare Pages, Netlify, Vercel or GitHub Pages,
then point your domain at it in that host's settings.
