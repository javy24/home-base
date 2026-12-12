// Home Base settings. Edit this file to change what the dashboard shows.
window.HB_CONFIG = {
  name: 'Home Base',

  // How far ahead the live feeds look, in days.
  daysAhead: 60,

  // Default favorite teams. Matching is "name contains", e.g. 'Yankees', 'Dodgers',
  // 'Panthers', 'North Carolina'. You can also change these in Settings on the page.
  favorites: { mlb: '', nfl: '', cfb: '' },

  // Categories: name and calendar color. Set on:false to hide one by default.
  categories: {
    mlb:      { name: 'MLB',              color: '#4B9CD3', on: true },
    nfl:      { name: 'NFL',              color: '#2B4C86', on: true },
    cfb:      { name: 'College football', color: '#E8772E', on: true },
    ufc:      { name: 'UFC',              color: '#D7263D', on: true },
    fortnite: { name: 'Fortnite',         color: '#8B5CF6', on: true },
    tech:     { name: 'Tech & Apple',     color: '#14A39A', on: true },
    mine:     { name: 'My events',        color: '#E3A008', on: true },
  },

  // Events the live feeds don't cover.
  //   date / end: 'YYYY-MM-DD' (all day), 'YYYY-MM-DDTHH:MM' (your local time),
  //               or with a time zone, e.g. '2026-12-12T14:00-05:00' (Eastern; -06:00 is Central).
  //               Times with a zone are converted to whatever time zone your device is in.
  //   end:        optional. Gives a time range and a "Live now" badge while it's on.
  //   approx:     true shows a ≈ sign, for dates that are estimates or leaks.
  events: [
    // Fortnite
    { cat: 'fortnite', title: 'Infinite Hours', date: '2026-12-12T14:00-05:00', end: '2026-12-12T16:00-05:00',
      sub: 'Infinite Stampede SMG + Shockwave Grenades, double Infinite progress, returning Sprites', url: 'https://www.fortnite.com/news' },
    { cat: 'fortnite', title: 'Infinite Hours (second session)', date: '2026-12-12T21:00-05:00', end: '2026-12-12T23:00-05:00',
      sub: 'Same boosts as the first session; end time not confirmed by Epic', url: 'https://www.fortnite.com/news' },
    { cat: 'fortnite', title: 'Winterfest', date: '2026-12-17T09:00-05:00', end: '2027-01-07T09:00-05:00', approx: true,
      sub: 'Leaked dates, lines up with the v44.10 update. Daily presents in the cabin', url: 'https://www.fortnite.com/news' },
    { cat: 'fortnite', title: 'Reload Championship: Qualifier 1', date: '2027-01-16', end: '2027-01-31',
      sub: 'Finals Jan 30–31', url: 'https://www.fortnite.com/competitive' },

    // Everything else
    { cat: 'nfl', title: 'Super Bowl LXI', date: '2027-02-14', approx: true, url: 'https://www.nfl.com/super-bowl/' },
    { cat: 'mlb', title: 'Spring training: pitchers & catchers report', date: '2027-02-15', approx: true, url: 'https://www.mlb.com/news' },
    { cat: 'mlb', title: 'MLB Opening Day', date: '2027-03-25', approx: true, url: 'https://www.mlb.com/schedule' },
    { cat: 'tech', title: 'WWDC 2027 keynote (usually early June)', date: '2027-06-07', approx: true, url: 'https://developer.apple.com/wwdc/' },
  ],
};
