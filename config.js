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

  // Fortnite Sprite variant types. Effects as Epic describes them; which Sprites have which variant comes from the game
  // files (v44.10). bonus: true is an effect, not a separate collectible form. look: true only changes the look.
  spriteVariants: [
    { name: 'Infinite', since: '2026-12-05', ability: 'Gain Sprite Dust every few seconds while in Infinite POIs', url: 'https://communities.epicgames.com/thread/v44-00-fortnite-infinite-update-notes/iN80' },
    { name: 'Unvaulted', bonus: true, since: '2026-12-05', ability: 'Gain Sprite XP slightly faster while a returning Sprite is equipped', url: 'https://communities.epicgames.com/thread/v44-00-fortnite-infinite-update-notes/iN80' },
    { name: 'Frozen', since: '2026-12-24', ability: 'Increases the chance of finding legendary loot in every Chest you open', url: 'https://communities.epicgames.com/thread/v44-10-fortnite-battle-royale-update-notes/cnLF' },
    { name: 'Out of Time', since: '2026-12-05', ability: 'Nox variant from the Out of Time live event' },
    // Collectible looks of returning Sprites (game files, v44.10). They change the look, not the ability.
    { name: 'Gold', since: '2026-12-05', look: true }, { name: 'Gummy', since: '2026-12-05', look: true },
    { name: 'Galaxy', since: '2026-12-05', look: true }, { name: 'Holofoil', since: '2026-12-05', look: true },
    { name: 'Gem', since: '2026-12-05', look: true }, { name: 'Quack', since: '2026-12-05', look: true },
    { name: 'Cube', since: '2026-12-05', look: true },
  ],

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
    { cat: 'fortnite', title: 'Infinite Hours', date: '2026-12-12T14:00-05:00', end: '2026-12-12T16:00-05:00',
      sub: 'Infinite Stampede SMG + Shockwave Grenades, double Infinite progress', url: 'https://www.fortnite.com/news' },
    { cat: 'fortnite', title: 'Infinite Hours (evening)', date: '2026-12-12T21:00-05:00', end: '2026-12-12T23:00-05:00',
      sub: 'Second session, same boosts', url: 'https://www.fortnite.com/news' },
    { cat: 'fortnite', title: 'Winterfest', date: '2026-12-17', end: '2027-01-08',
      sub: "Live with v44.10: Crackshot's Cabin returns with 14 presents to unwrap. Ends Jan 8 at 9 AM ET (Epic support page)", url: 'https://www.epicgames.com/help/fortnite-battle-royale-c-34254770/gameplay-c-33726977/when-is-winterfest-2026-a19672315' },
    { cat: 'fortnite', title: 'Double XP Day', date: '2026-12-19T09:00-05:00', end: '2026-12-20T09:00-05:00',
      sub: 'Battle Royale, First Person and Reload (Epic v44.10 update notes)', url: 'https://communities.epicgames.com/thread/v44-10-fortnite-battle-royale-update-notes/cnLF' },
    { cat: 'fortnite', title: 'Infinite Hours', date: '2026-12-19T14:00-05:00', end: '2026-12-19T16:00-05:00',
      sub: 'Infinite Variant Sprites show up more often in chests (Epic v44.10 update notes)', url: 'https://communities.epicgames.com/thread/v44-10-fortnite-battle-royale-update-notes/cnLF' },
    { cat: 'fortnite', title: 'Infinite Hours (evening)', date: '2026-12-19T21:00-05:00', end: '2026-12-19T23:00-05:00',
      sub: 'Second session, same boost', url: 'https://communities.epicgames.com/thread/v44-10-fortnite-battle-royale-update-notes/cnLF' },
    { cat: 'fortnite', title: 'Double XP Day', date: '2026-12-26T09:00-05:00', end: '2026-12-27T09:00-05:00',
      sub: 'Battle Royale, First Person and Reload (Epic community post)', url: 'https://communities.epicgames.com/thread/infinite-hours-double-xp-day-december-26-2026/gVzb' },
    { cat: 'fortnite', title: 'Infinite Hours', date: '2026-12-26T14:00-05:00', end: '2026-12-26T16:00-05:00',
      sub: 'Infinite Variant Sprites show up more often in chests (Epic community post)', url: 'https://communities.epicgames.com/thread/infinite-hours-double-xp-day-december-26-2026/gVzb' },
    { cat: 'fortnite', title: 'Infinite Hours (evening)', date: '2026-12-26T21:00-05:00', end: '2026-12-26T23:00-05:00',
      sub: 'Second session, same boost', url: 'https://communities.epicgames.com/thread/infinite-hours-double-xp-day-december-26-2026/gVzb' },
    { cat: 'fortnite', title: 'LEGO Fortnite Odyssey: Doctor Doom invasion', date: '2026-12-05', end: '2027-01-08',
      sub: "Doomstadt opened Dec 18, catch-up weeks from Dec 25. Epic says Doom's forces withdraw Jan 8", url: 'https://communities.epicgames.com/thread/doctor-doom-wants-your-world-defend-lego-fortnite-odyssey/u2JA' },
    { cat: 'fortnite', title: 'Fortnite Reload: Doomsday Island opens', date: '2026-12-17',
      sub: "Pick the Avengers or Doctor Doom each match. No end date found in Epic's announcement", url: 'https://www.fortnite.com/news/doomsday-descends-into-fortnite-reload' },
    { cat: 'fortnite', title: 'Palworld collab', date: '2026-12-17T19:00-05:00',
      sub: 'Depresso outfit and emote in the Item Shop at the 7 PM ET reset (Epic announced it on X, Dec 10)', url: 'https://beebom.com/fortnite-palworld-crossover-free-depresso-skin/' },
    // Fortnite Sprites. kind: 'sprites' entries are Sprite release days; the Sprites tab and the Fortnite card are built from them.
    // Only what Epic confirms (update notes on communities.epicgames.com, fortnite.com, @Fortnite / @FortniteStatus).
    // sprites: name, ability (Epic's wording), status: 'new' or 'returning', variants: forms besides the standard one,
    //          by name from spriteVariants (top of this file). rarity only if Epic gives it.
    { cat: 'fortnite', kind: 'sprites', title: 'Season launch: 10 new Sprites, 3 returning', date: '2026-12-05',
      sub: "From Epic's official v44.00 update notes", url: 'https://communities.epicgames.com/thread/v44-00-fortnite-infinite-update-notes/iN80',
      sprites: [
        { name: 'Fin', ability: 'Once maxed, lets an Infinite equip two Infinite-rarity items. Eliminating other Infinites levels it up', status: 'new', variants: ['Infinite', 'Frozen'] },
        { name: 'Nox', ability: 'All cooldown and recharge times are reduced', status: 'new', variants: ['Infinite', 'Out of Time', 'Frozen'] },
        { name: 'Dirk', ability: 'Crouch for a few seconds to become cloaked', status: 'new', variants: ['Infinite', 'Frozen'] },
        { name: 'Cammo', ability: 'Gain ammo with each level up; at max level, every elimination grants ammo', status: 'new', variants: ['Infinite', 'Frozen'], source: 'game files (v44.10)' },
        { name: 'Stitchup', ability: 'Healing consumables heal more', status: 'new', variants: ['Infinite', 'Frozen'] },
        { name: 'Fixem', ability: 'Vehicles you ride have extra Health and use fuel more slowly', status: 'new', variants: ['Infinite', 'Frozen'] },
        { name: 'Maddival', ability: 'Spawn a Shield Bubble Jr. when your Shield breaks', status: 'new', variants: ['Infinite', 'Frozen'] },
        { name: 'Specks', ability: 'Sprites in your inventory gain a percentage of the Sprite XP you earn', status: 'new', variants: ['Infinite', 'Frozen'] },
        { name: 'Burdie', ability: 'Nearby squadmates get a portion of any healing consumable you use', status: 'new', variants: ['Infinite', 'Frozen'] },
        { name: 'Durrry', ability: 'Find food when looting containers, and food heals you more', status: 'new', variants: ['Infinite', 'Frozen'] },
        { name: 'Water', ability: 'Restores Shield while you are in water', status: 'returning', variants: ['Gold', 'Gummy', 'Galaxy', 'Holofoil', 'Gem', 'Quack'] },
        { name: 'Ghost', ability: 'Temporary cloak after you reload', status: 'returning', variants: ['Gold', 'Gummy', 'Galaxy', 'Holofoil'] },
        { name: 'Peeky Peely', ability: 'Marks nearby rare Sprites and enemies carrying them, but also reveals your location', status: 'returning', variants: ['Gold', 'Gummy', 'Galaxy', 'Holofoil'] },
      ] },
    { cat: 'fortnite', kind: 'sprites', title: 'Sprites return: Air, Seven, Aura, Zero Point', date: '2026-12-12',
      sub: "Epic's v44.00 update notes; back with their variants (Infinite Hours, Dec 12)", url: 'https://communities.epicgames.com/thread/v44-00-fortnite-infinite-update-notes/iN80',
      sprites: [
        { name: 'Air', ability: 'Move faster and jump higher while sprinting. No fall damage', status: 'returning', variants: ['Gold', 'Gummy', 'Galaxy', 'Holofoil'] },
        { name: 'Seven', ability: 'Enemy footsteps are revealed to your squad', status: 'returning', variants: ['Gold', 'Gummy', 'Galaxy', 'Holofoil'] },
        { name: 'Aura', ability: 'Gain a Shock Rock charge after dealing enough damage', status: 'returning', variants: ['Gold', 'Gummy', 'Galaxy', 'Gem'] },
        { name: 'Zero Point', ability: 'Creates a Shield Bubble Jr. when you heal yourself', status: 'returning', variants: ['Gold', 'Gummy', 'Galaxy', 'Holofoil', 'Gem', 'Cube', 'Quack'] },
      ] },
    { cat: 'fortnite', kind: 'sprites', title: 'Winterfest update: 4 new Sprites', date: '2026-12-17',
      sub: "From Epic's official v44.10 update notes (with Infinite variants)", url: 'https://communities.epicgames.com/thread/v44-10-fortnite-battle-royale-update-notes/cnLF',
      sprites: [
        { name: 'Pepp', ability: 'Gain the Spicy Pepper effect and sprint faster', status: 'new', variants: ['Infinite', 'Frozen'] },
        { name: 'Chiri', ability: 'Get back up faster and revive teammates quicker', status: 'new', variants: ['Infinite', 'Frozen'] },
        { name: 'Snowbud', ability: 'Faster sliding', status: 'new', variants: ['Infinite', 'Frozen'] },
        { name: 'Glitch', ability: 'Upgrades a random item in your inventory each time it levels up', status: 'new', variants: ['Infinite', 'Frozen'] },
      ] },
    { cat: 'fortnite', kind: 'sprites', title: 'Frozen Sprite variant arrives', date: '2026-12-24',
      sub: "Out now: Epic's in-game news says Frozen Sprite variants have arrived. Epic hasn't posted a list of which Sprites get one", url: 'https://communities.epicgames.com/thread/v44-10-fortnite-battle-royale-update-notes/cnLF' },
    // Epic: "every Monday from 9 AM ET, earn 2x Sprite XP and 2x Sprite Dust all day long". Epic hasn't said when it ends,
    // so this only runs a few weeks ahead; the refresher extends it while Epic keeps running it.
    { cat: 'fortnite', kind: 'sprite-bonus', title: 'Mastery Monday', date: '2026-12-07T09:00', zone: 'America/New_York', repeat: 'weekly', until: '2027-01-25',
      sub: 'Epic: 9 AM ET Monday to 9 AM ET Tuesday, 2x Sprite XP and Sprite Dust, extra Sprite Chests', url: 'https://x.com/Fortnite/status/2137186845943640134' },
    { cat: 'fortnite', title: 'Reload Championship: Qualifier 1', date: '2027-01-16', end: '2027-01-31',
      sub: 'Duos. Rounds Jan 16–17, Heats Jan 23–24, Last Chance Jan 25–26, Finals Jan 30–31 (NA East Jan 30, NA West Jan 31)', url: 'https://www.fortnite.com/competitive/fncs-2027-overview' },
    { cat: 'fortnite', title: 'Fortnite World Championship: Qualifier 1', date: '2027-02-13', end: '2027-02-28',
      sub: 'Trios (formerly FNCS Majors). Rounds Feb 13–14, Heats Feb 20–21, Last Chance Feb 22–23, Finals Feb 27–28', url: 'https://www.fortnite.com/competitive/fncs-2027-overview' },
    { cat: 'fortnite', title: 'Fortnite update v44.20', date: '2027-01-08',
      sub: "Date Epic lists for v44.20 on its developer forum. Epic hasn't posted what's in it", url: 'https://forums.unrealengine.com/t/v44-10-known-issues-and-pre-release-updates/2882575' },
    { cat: 'fortnite', title: 'Fortnite Infinite Season 1 ends', date: '2027-03-03',
      sub: "Battle Pass end date (Eastern Time) on Epic's Battle Pass page. Epic says season end dates can change", url: 'https://www.fortnite.com/battle-pass' },

    // Everything else
    { cat: 'mlb', title: 'MLB Opening Day', date: '2027-03-25',
      sub: 'Scheduled (Opening Night game Mar 24). At risk if the lockout, on since Dec 2, drags on', url: 'https://www.mlb.com/news/mlb-2027-schedule-released' },
  ],
};
