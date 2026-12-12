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

  // Dates the live feeds don't cover. Format 'YYYY-MM-DD' or 'YYYY-MM-DDTHH:MM' (your local time).
  // approx: true shows a ≈ sign, for dates that are estimates. Replace them as real dates are announced.
  events: [
    { date: '2026-12-18', cat: 'fortnite', title: 'Winterfest (usually starts mid-December)', approx: true, url: 'https://www.fortnite.com/news' },
    { date: '2027-02-14', cat: 'nfl', title: 'Super Bowl LXI', approx: true, url: 'https://www.nfl.com/super-bowl/' },
    { date: '2027-02-15', cat: 'mlb', title: 'Spring training: pitchers & catchers report', approx: true, url: 'https://www.mlb.com/news' },
    { date: '2027-03-25', cat: 'mlb', title: 'MLB Opening Day', approx: true, url: 'https://www.mlb.com/schedule' },
    { date: '2027-06-07', cat: 'tech', title: 'WWDC 2027 keynote (usually early June)', approx: true, url: 'https://developer.apple.com/wwdc/' },
  ],
};
