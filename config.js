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
    // sprites: name, rarity (if known), what it does, and status: 'new', 'returning' or 'leak'.
    { cat: 'fortnite', kind: 'sprites', title: 'Season launch: 10 new Sprites + 3 returning', date: '2026-12-05',
      sub: 'Fortnite Infinite Season 1 launch', url: 'https://dotesports.com/fortnite/news/all-sprites-in-fortnite-infinite',
      sprites: [
        { name: 'Fin', rarity: 'Mythic', ability: 'At max level, carry two Infinite-rarity items while you are an Infinite. Eliminating Infinites maxes it out and earns an Infinite-tier weapon', status: 'new' },
        { name: 'Nox', rarity: 'Legendary', ability: 'All cooldown and recharge times are shorter', status: 'new' },
        { name: 'Dirk', rarity: 'Legendary', ability: 'Crouch for a few seconds to cloak', status: 'new' },
        { name: 'Cammo', rarity: 'Legendary', ability: 'Ammo on every level up; at max level, ammo on every elimination', status: 'new' },
        { name: 'Maddival', rarity: 'Epic', ability: 'Drops a Shield Bubble Jr. when your shield breaks', status: 'new' },
        { name: 'Burdie', rarity: 'Epic', ability: 'Nearby squadmates get part of any healing you use', status: 'new' },
        { name: 'Durrry', ability: 'Find food in containers, and food heals more', status: 'new' },
        { name: 'Stitchup', rarity: 'Rare', ability: 'Healing items heal more', status: 'new' },
        { name: 'Fixem', rarity: 'Rare', ability: 'Vehicles you ride get extra health and use less fuel', status: 'new' },
        { name: 'Specks', rarity: 'Rare', ability: 'Other Sprites in your inventory share the Sprite XP you earn', status: 'new' },
        { name: 'Water', status: 'returning' }, { name: 'Ghost', ability: 'Cloak after reloading', status: 'returning' }, { name: 'Peeky Peely', status: 'returning' },
      ] },
    { cat: 'fortnite', kind: 'sprites', title: 'Sprites return: Air, Seven, Aura, Zero Point', date: '2026-12-12',
      sub: 'Back with 23 forms from Season 3 (Gem Aura, Holofoil Seven, Quack Zero Point…)', url: 'https://www.dexerto.com/fortnite/all-sprites-and-sprite-shrine-locations-in-fortnite-2995508/',
      sprites: [
        { name: 'Air', ability: 'Faster sprinting, higher jumps, no fall damage', status: 'returning' },
        { name: 'Seven', ability: 'Enemy footsteps are visible to your whole squad', status: 'returning' },
        { name: 'Aura', ability: 'Gain a Shock Rock charge after dealing enough damage', status: 'returning' },
        { name: 'Zero Point', status: 'returning' },
      ] },
    { cat: 'fortnite', kind: 'sprites', title: '4 new Sprites (Winterfest update)', date: '2026-12-17T09:00-05:00', approx: true,
      sub: 'In-game Sprite calendar shows 4 new arrivals; time estimated from the countdown. Names below are leaks', url: 'https://beebom.com/fortnite-winterfest-2026-update-44-10-patch-notes/',
      sprites: [
        { name: 'Snowman', ability: '"Chill": icy feet for sliding (leaked, placeholder name)', status: 'leak' },
        { name: 'Habanero', ability: '"Pepper": temporary speed boost (leaked, placeholder name)', status: 'leak' },
        { name: '2 more', ability: 'Not revealed yet', status: 'leak' },
      ] },
    { cat: 'fortnite', kind: 'sprites', title: 'Reported Sprite returns', date: '2027-02-03', approx: true,
      sub: 'Reported 4 Sprites returning; sources disagree (Feb 3 or 4)', url: 'https://outputlag.com/guides/fortnite-infinite-season-1-end-date/' },
    { cat: 'fortnite', kind: 'sprites', title: 'Reported: 1 new Sprite + returns', date: '2027-02-18', approx: true,
      sub: 'Reported, not confirmed by Epic', url: 'https://www.theclick.gg/fortnite-infinite-sprite-release-calendar/' },
    { cat: 'fortnite', kind: 'sprite-bonus', title: 'Mastery Monday', date: '2026-12-07T09:00-05:00', repeat: 'weekly', until: '2027-03-01',
      sub: 'All day: 2x Sprite XP and Sprite Dust, more Sprite Chests and Wanted Posters', url: 'https://fntimers.com/mastery-monday' },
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
