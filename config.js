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

  // Events the live feeds don't cover.
  //   date / end: 'YYYY-MM-DD' (all day), 'YYYY-MM-DDTHH:MM' (your local time),
  //               or with a time zone, e.g. '2026-12-12T14:00-05:00' (Eastern; -06:00 is Central).
  //               Times with a zone are converted to whatever time zone your device is in.
  //   end:        optional. Gives a time range and a "Live now" badge while it's on.
  //   approx:     true shows a ≈ sign, for dates that are estimates or leaks.
  //   repeat:     'weekly' with until: 'YYYY-MM-DD' repeats the event every week up to that date.
  //   Holidays are added automatically (see holidays in app.js).
  events: [
    // Fortnite
    { cat: 'fortnite', title: 'Infinite Hours', date: '2026-12-12T14:00-05:00', end: '2026-12-12T16:00-05:00',
      sub: 'Infinite Stampede SMG + Shockwave Grenades, double Infinite progress, returning Sprites', url: 'https://www.fortnite.com/news' },
    { cat: 'fortnite', title: 'Infinite Hours (evening)', date: '2026-12-12T21:00-05:00', end: '2026-12-12T23:00-05:00',
      sub: 'Second session, same boosts', url: 'https://www.fortnite.com/news' },
    // Weekly Saturday sessions from Gamerant's schedule. Epic hasn't announced these yet, so they're marked ≈.
    { cat: 'fortnite', title: 'Infinite Hours', date: '2026-12-19T14:00-05:00', end: '2026-12-19T16:00-05:00', repeat: 'weekly', until: '2027-02-06',
      approx: true, sub: 'Weekly session (schedule not yet confirmed by Epic)', url: 'https://gamerant.com/fortnite-all-infinite-hour-start-times-dates-sprite-rates-up-ch8-s1/' },
    { cat: 'fortnite', title: 'Infinite Hours (evening)', date: '2026-12-19T21:00-05:00', end: '2026-12-19T23:00-05:00', repeat: 'weekly', until: '2027-02-06',
      approx: true, sub: 'Weekly session (schedule not yet confirmed by Epic)', url: 'https://gamerant.com/fortnite-all-infinite-hour-start-times-dates-sprite-rates-up-ch8-s1/' },
    { cat: 'fortnite', title: 'Winterfest', date: '2026-12-17', end: '2027-01-08',
      sub: 'Confirmed by Epic: gifts to unwrap through Jan 8. Start time not announced (likely with the v44.10 update)', url: 'https://esports.gg/guides/fortnite/when-is-fortnite-winterfest-2026/' },
    { cat: 'fortnite', title: 'Palworld collab', date: '2026-12-17T19:00-05:00',
      sub: 'Depresso outfit and emote in the Item Shop (announced at The Game Awards)', url: 'https://beebom.com/fortnite-palworld-crossover-free-depresso-skin/' },
    // Fortnite Sprites. kind: 'sprites' entries show in the Sprites section of the Fortnite card with their details.
    // Only Sprites confirmed by Epic (patch notes, fortnite.com, @Fortnite / @FortniteStatus). No leaks or fan-site reports.
    // sprites: name, rarity (if Epic gives it), what it does, and status: 'new' or 'returning'.
    { cat: 'fortnite', kind: 'sprites', title: 'Season launch: new Sprites', date: '2026-12-05',
      sub: "From Epic's official v44.00 update notes", url: 'https://communities.epicgames.com/thread/v44-00-fortnite-infinite-update-notes/iN80',
      sprites: [
        { name: 'Fin', ability: 'Once maxed, lets an Infinite equip two Infinite-rarity items. Eliminating other Infinites levels it up', status: 'new' },
        { name: 'Nox', ability: 'Shorter cooldown and recharge times', status: 'new' },
        { name: 'Dirk', ability: 'Crouch for a few seconds to cloak for a set time', status: 'new' },
        { name: 'Stitchup', ability: 'Healing items heal more', status: 'new' },
        { name: 'Fixem', ability: 'Vehicles you ride get extra health and use fuel more slowly', status: 'new' },
      ] },
    // Epic: "every Monday from 9 AM ET, earn 2x Sprite XP and 2x Sprite Dust all day long". Epic hasn't said when it ends,
    // so this only runs a few weeks ahead; the refresher extends it while Epic keeps running it.
    { cat: 'fortnite', kind: 'sprite-bonus', title: 'Mastery Monday', date: '2026-12-07T09:00-05:00', repeat: 'weekly', until: '2027-01-11',
      sub: 'Epic: every Monday from 9 AM ET, 2x Sprite XP and Sprite Dust all day, boosted Sprite Chests', url: 'https://x.com/Fortnite/status/2129998098244251956' },
    { cat: 'fortnite', title: 'Reload Championship: Qualifier 1', date: '2027-01-16', end: '2027-01-31',
      sub: 'Finals Jan 30–31', url: 'https://www.fortnite.com/competitive' },

    // Everything else
    { cat: 'mlb', title: 'Spring training: pitchers & catchers report', date: '2027-02-10', approx: true,
      sub: 'Estimate (usually Feb 9–11). Depends on the MLB lockout ending', url: 'https://www.springtrainingonline.com/2027-spring-training-reporting-dates/' },
    { cat: 'mlb', title: 'MLB Opening Day', date: '2027-03-25',
      sub: 'Scheduled (Opening Night game Mar 24). At risk if the lockout drags on', url: 'https://www.espn.com/mlb/story/_/id/49378324/mlb-set-earliest-opening-day-2027-there-season' },
    { cat: 'tech', title: 'WWDC 2027 keynote (usually early June)', date: '2027-06-07', approx: true, url: 'https://developer.apple.com/wwdc/' },
  ],
};
