// Javy's Tings settings. Edit this file to change what the dashboard shows.
window.HB_CONFIG = {
  name: "Javy's Tings",

  // How far ahead the live feeds look, in days.
  daysAhead: 60,

  // Default favorite teams. Matching is "name contains", e.g. 'Yankees', 'Dodgers',
  // 'Panthers', 'North Carolina'. You can also change these in Settings on the page.
  favorites: { mlb: 'Red Sox', cfb: 'Oklahoma State', nba: 'Thunder' },

  // Which games to show.
  //   mlbTeamId:  MLB Stats API team id (Red Sox = 111). Set to null for every game.
  //   cfbTop25:   only college football games with a ranked team...
  //   cfbTeams:   ...plus these teams' games, ranked or not.
  //   nbaTeam:    ESPN team id (Thunder = 25).
  //   pogoTypes:  Pokémon GO event types to show (from Leek Duck). Others available: 'go-battle-league',
  //               'raid-battles', 'max-mondays', 'max-battles', 'choose-your-path', 'timed-research', 'go-pass', 'research'.
  filters: { mlbTeamId: 111, cfbTop25: true, cfbTeams: ['Oklahoma State'], nbaTeam: 25,
    pogoTypes: ['community-day', 'raid-hour', 'pokemon-spotlight-hour', 'raid-day', 'event', 'pokemon-go-tour', 'season'] },

  // Categories: name and calendar color. Set on:false to hide one by default.
  categories: {
    mlb:      { name: 'MLB',              color: '#4B9CD3', on: true },
    cfb:      { name: 'College football', color: '#E8772E', on: true },
    nba:      { name: 'NBA',              color: '#DB2777', on: true },
    ufc:      { name: 'UFC',              color: '#D7263D', on: true },
    fortnite: { name: 'Fortnite',         color: '#8B5CF6', on: true },
    pogo:     { name: 'Pokémon GO',       color: '#CA8A04', on: true },
    tech:     { name: 'Tech & Apple',     color: '#14A39A', on: true },
    holiday:  { name: 'Holidays',         color: '#16A34A', on: true },
    mine:     { name: 'My events',        color: '#64748B', on: true },
  },

  // Weather and the sky in the banner. Any US location works (National Weather Service).
  weather: { name: 'Tulsa', lat: 36.154, lon: -95.9928 },

  // Events the live feeds don't cover.
  //   date / end: 'YYYY-MM-DD' (all day), 'YYYY-MM-DDTHH:MM' (your local time),
  //               or with a time zone, e.g. '2026-12-12T14:00-05:00' (Eastern; -06:00 is Central).
  //               Times with a zone are converted to whatever time zone your device is in.
  //   end:        optional. Gives a time range and a "Live now" badge while it's on.
  //   approx:     true shows a ≈ sign, for dates that are estimates or leaks.
  //   repeat:     'weekly' with until: 'YYYY-MM-DD' repeats the event every week up to that date.
  //   zone:       e.g. 'America/New_York': date/end are wall-clock times there (no offset). Use it for weekly repeats
  //               so the time stays right when daylight saving changes. Check edits with: node scripts/validate.cjs
  //   Holidays are added automatically (see holidays in app.js).
  events: [
    // Fortnite
    { cat: 'fortnite', title: 'Winterfest', date: '2026-12-17', end: '2027-01-08',
      sub: "Live with v44.10: Crackshot's Cabin returns with 14 presents to unwrap. Ends Jan 8 at 9 AM ET (Epic support page)", url: 'https://www.epicgames.com/help/fortnite-battle-royale-c-34254770/gameplay-c-33726977/when-is-winterfest-2026-a19672315' },
    { cat: 'fortnite', title: 'Double XP Day', date: '2026-12-19T09:00-05:00', end: '2026-12-20T09:00-05:00',
      sub: 'Battle Royale, First Person and Reload (Epic v44.10 update notes)', url: 'https://communities.epicgames.com/thread/v44-10-fortnite-battle-royale-update-notes/cnLF' },
    { cat: 'fortnite', title: 'Double XP Day', date: '2026-12-26T09:00-05:00', end: '2026-12-27T09:00-05:00',
      sub: 'Battle Royale, First Person and Reload (Epic community post)', url: 'https://communities.epicgames.com/thread/infinite-hours-double-xp-day-december-26-2026/gVzb' },
    { cat: 'fortnite', title: 'LEGO Fortnite Odyssey: Doctor Doom invasion', date: '2026-12-05', end: '2027-01-08',
      sub: "Doomstadt opened Dec 18, catch-up weeks from Dec 25. Epic says Doom's forces withdraw Jan 8", url: 'https://communities.epicgames.com/thread/doctor-doom-wants-your-world-defend-lego-fortnite-odyssey/u2JA' },
    { cat: 'fortnite', title: 'Fortnite Reload: Doomsday Island opens', date: '2026-12-17',
      sub: "Pick the Avengers or Doctor Doom each match. No end date found in Epic's announcement", url: 'https://www.fortnite.com/news/doomsday-descends-into-fortnite-reload' },
    { cat: 'fortnite', title: 'Palworld collab', date: '2026-12-17T19:00-05:00',
      sub: 'Depresso outfit and emote in the Item Shop at the 7 PM ET reset (Epic announced it on X, Dec 10)', url: 'https://beebom.com/fortnite-palworld-crossover-free-depresso-skin/' },
    { cat: 'fortnite', title: 'Sauron boss arrives (Lord of the Rings)', date: '2026-12-31',
      sub: 'Defeat Sauron to earn the One Ring. Epic announced the date on X, as quoted by Nintendo Life. No end date given', url: 'https://www.nintendolife.com/news/2026/12/the-lord-of-the-rings-journeys-into-fortnites-next-update' },
    { cat: 'fortnite', title: 'Lord of the Rings leaves the Item Shop', date: '2027-01-09T19:00-05:00',
      sub: "Last call for the Lord of the Rings Bundle: Epic's shop page lists it until Jan 10, 12 AM GMT (7 PM ET Jan 9)", url: 'https://www.fortnite.com/item-shop/offers/lord-of-the-rings-bundle-a681fdbb' },
    { cat: 'fortnite', title: 'Reload Championship: Qualifier 1', date: '2027-01-16', end: '2027-01-31',
      sub: 'Duos. Rounds Jan 16–17, Heats Jan 23–24, Last Chance Jan 25–26, Finals Jan 30–31 (NA East Jan 30, NA West Jan 31)', url: 'https://www.fortnite.com/competitive/fncs-2027-overview' },
    { cat: 'fortnite', title: 'Fortnite World Championship: Qualifier 1', date: '2027-02-13', end: '2027-02-28',
      sub: 'Trios (formerly FNCS Majors). Rounds Feb 13–14, Heats Feb 20–21, Last Chance Feb 22–23, Finals Feb 27–28', url: 'https://www.fortnite.com/competitive/fncs-2027-overview' },
    { cat: 'fortnite', title: 'Fortnite update v44.20', date: '2027-01-08',
      sub: "Date Epic lists for v44.20 on its developer forum. Epic hasn't posted what's in it", url: 'https://forums.unrealengine.com/t/v44-10-known-issues-and-pre-release-updates/2882575' },
    // The Fortnite season card counts from "Season N begins" to "Season N ends": keep those words in both titles.
    { cat: 'fortnite', title: 'Fortnite Infinite Season 1 begins', date: '2026-12-05',
      sub: "Epic's v44.00 update notes", url: 'https://communities.epicgames.com/thread/v44-00-fortnite-infinite-update-notes/iN80' },
    { cat: 'fortnite', title: 'Fortnite Infinite Season 1 ends', date: '2027-03-03',
      sub: "Battle Pass end date (Eastern Time) on Epic's Battle Pass page. Epic says season end dates can change", url: 'https://www.fortnite.com/battle-pass' },

    // Everything else
    { cat: 'mlb', title: 'MLB Opening Day', date: '2027-03-25',
      sub: 'Scheduled (Opening Night game Mar 24). At risk if the lockout, on since Dec 2, drags on', url: 'https://www.mlb.com/news/mlb-2027-schedule-released' },
  ],
};
