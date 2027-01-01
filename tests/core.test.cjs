// Unit tests for the shared feed code. Run: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const HB = require(path.join(__dirname, '..', 'sources.js'));

const D = 864e5;
const NOW = new Date('2026-12-15T12:00:00Z');
const iso = ms => new Date(NOW.getTime() + ms).toISOString();
const ctx = (routes, F = {}) => ({
  now: NOW, F,
  getJSON: async url => { const k = Object.keys(routes).sort((a, b) => b.length - a.length).find(r => url.includes(r) && (r !== 'teams/25' || /teams\/25$/.test(url))); if (!k) throw new Error('no fixture for ' + url); return routes[k]; },
});

test('merge keeps 6 months of history and drops older', () => {
  const out = HB.merge([{ id: 'a', cat: 'nba', start: iso(-7 * D) }, { id: 'b', cat: 'nba', start: iso(-200 * D) }], [], { now: NOW });
  assert.deepEqual(out.map(e => e.id), ['a']);
});

test('merge takes the newest copy of an event (changed time)', () => {
  const out = HB.merge([{ id: 'g', cat: 'nba', start: iso(D), seen: 1, title: 'old' }], [{ id: 'g', cat: 'nba', start: iso(D + 36e5), seen: 2, title: 'new' }], { now: NOW });
  assert.equal(out.length, 1);
  assert.equal(out[0].title, 'new');
});

test('merge removes cancelled upcoming events only within the span the feed covered', () => {
  const old = [
    { id: 'x', cat: 'nba', start: iso(3 * D), seen: 1 },   // cancelled: inside the span, missing
    { id: 'far', cat: 'nba', start: iso(90 * D), seen: 1 }, // beyond what this fetch covered: keep
    { id: 'past', cat: 'nba', start: iso(-2 * D), seen: 1 }, // history: keep
    { id: 'p1', cat: 'pogo', start: iso(3 * D), seen: 1 },   // other source: untouched
  ];
  const fresh = [{ id: 'y', cat: 'nba', start: iso(10 * D), seen: 2 }];
  const ids = HB.merge(old, fresh, { now: NOW, removeMissing: ['nba'] }).map(e => e.id).sort();
  assert.deepEqual(ids, ['far', 'p1', 'past', 'y']);
});

test('zoned keeps 9 AM Eastern across daylight saving', () => {
  const winter = HB.zoned('2027-03-08T09:00', 'America/New_York');
  const summer = HB.zoned('2027-03-15T09:00', 'America/New_York');
  assert.equal(winter.toISOString(), '2027-03-08T14:00:00.000Z'); // EST, UTC-5
  assert.equal(summer.toISOString(), '2027-03-15T13:00:00.000Z'); // EDT, UTC-4
});

test('checkEvent accepts a well-formed event', () => {
  const cats = { fortnite: {} };
  assert.deepEqual(HB.checkEvent({ cat: 'fortnite', title: 'X', date: '2026-12-19T14:00-05:00', end: '2026-12-19T16:00-05:00', url: 'https://x.y' }, cats).errors, []);
  assert.deepEqual(HB.checkEvent({ cat: 'fortnite', title: 'MM', date: '2026-12-07T09:00', zone: 'America/New_York', repeat: 'weekly', until: '2027-04-01' }, cats).errors, []);
});

test('checkEvent catches the mistakes that used to break the page', () => {
  const cats = { fortnite: {}, mine: {} };
  const errs = e => HB.checkEvent(e, cats).errors.join(' | ');
  assert.match(errs({ cat: 'fortnite', title: 'No date' }), /bad date/);
  assert.match(errs({ cat: 'nope', title: 'X', date: '2026-12-01' }), /unknown cat/);
  assert.match(errs({ cat: 'fortnite', title: 'X', date: '2026-12-02', end: '2026-12-01' }), /before start/);
  assert.match(errs({ cat: 'fortnite', title: 'X', date: '2026-13-45' }), /bad date/);
  assert.match(errs({ cat: 'fortnite', title: 'X', date: '2026-12-01', url: 'javascript:alert(1)' }), /url/);
  assert.match(errs({ cat: 'fortnite', title: 'X', date: '2026-12-07T09:00-05:00', repeat: 'weekly', until: '2027-04-01' }), /daylight saving/);
  assert.match(errs({ cat: 'fortnite', title: 'X', date: '2026-12-01', zone: 'Mars/Base' }), /zone/);
});

test('ESPN scoreboard games: teams, rankings, score and TV', async () => {
  const ev = { id: '1', date: '2026-12-29T21:30Z', status: { type: { state: 'post', shortDetail: 'Final' } }, links: [{ href: 'https://espn.com/g/1' }],
    competitions: [{ notes: [{ headline: 'Pop-Tarts Bowl' }], broadcasts: [{ names: ['ESPN'] }], competitors: [
      { homeAway: 'away', score: '31', curatedRank: { current: 99 }, team: { displayName: 'Oklahoma State Cowboys', shortDisplayName: 'Oklahoma St', abbreviation: 'OKST', location: 'Oklahoma State' } },
      { homeAway: 'home', score: '24', curatedRank: { current: 14 }, team: { displayName: 'Clemson Tigers', shortDisplayName: 'Clemson', abbreviation: 'CLEM', location: 'Clemson' } }] }] };
  const unranked = JSON.parse(JSON.stringify(ev)); unranked.id = '2'; unranked.competitions[0].competitors.forEach(c => { c.curatedRank.current = 99; c.team.displayName = 'Team ' + c.homeAway; c.team.shortDisplayName = c.team.location = c.team.displayName; });
  const { events } = await HB.sources.cfb(ctx({ 'college-football/scoreboard': { events: [ev, unranked] } }, { cfbTop25: true, cfbTeams: ['Oklahoma State'] }));
  assert.equal(events.length, 1, 'unranked game without a followed team is filtered out');
  assert.equal(events[0].title, 'Oklahoma St at #14 Clemson');
  assert.equal(events[0].score, 'OKST 31 – 24 CLEM');
  assert.match(events[0].sub, /Pop-Tarts Bowl · ESPN/);
});

test('ESPN team schedule: score objects and broadcast media names', async () => {
  const { events } = await HB.sources.nba(ctx({ 'teams/25/schedule': { events: [{ id: '9', date: '2026-12-13T01:00Z',
    competitions: [{ status: { type: { state: 'post', shortDetail: 'Final' } }, broadcasts: [{ media: { shortName: 'FanDuel SN' } }], competitors: [
      { homeAway: 'away', score: { displayValue: '118' }, team: { displayName: 'Oklahoma City Thunder', shortDisplayName: 'Thunder', abbreviation: 'OKC' } },
      { homeAway: 'home', score: { displayValue: '101' }, team: { displayName: 'Utah Jazz', shortDisplayName: 'Jazz', abbreviation: 'UTA' } }] }] }] } }, { nbaTeam: 25 }));
  assert.equal(events[0].score, 'OKC 118 – 101 UTA');
  assert.equal(events[0].sub, 'FanDuel SN');
});

test('Pokémon GO: keeps local times as written, filters types, detects all-day events', async () => {
  const { events } = await HB.sources.pogo(ctx({ ScrapedDuck: [
    { eventID: 'rh', name: 'Raid Hour', eventType: 'raid-hour', start: '2026-12-16T18:00:00.000', end: '2026-12-16T19:00:00.000', link: 'https://leekduck.com/x' },
    { eventID: 'rd', name: 'Raid Day', eventType: 'raid-day', start: '2026-12-19T00:00:00.000', end: '2026-12-19T23:59:00.000' },
    { eventID: 'gbl', name: 'GBL', eventType: 'go-battle-league', start: '2026-12-15T21:00:00.000Z', end: '2026-12-22T21:00:00.000Z' },
  ] }, { pogoTypes: ['raid-hour', 'raid-day'] }));
  assert.deepEqual(events.map(e => e.id), ['pogorh', 'pogord']);
  assert.equal(events[0].start, '2026-12-16T18:00:00.000', 'no time zone added: it is local time for the viewer');
  assert.equal(events[1].allDay, true);
});

test('MLB: Red Sox filter in the request and TBD start times', async () => {
  let asked = '';
  const c = { now: NOW, F: { mlbTeamId: 111 }, getJSON: async url => { if (url.includes('statsapi')) { asked = url; return { dates: [{ games: [{ gamePk: 5, gameDate: '2027-02-19T08:33:00Z', gameType: 'S', seriesDescription: 'Spring Training', status: { abstractGameState: 'Preview', startTimeTBD: true }, teams: { away: { team: { name: 'Northeastern Huskies' } }, home: { team: { name: 'Boston Red Sox' } } } }] }] }; } throw new Error('no news'); } };
  const { events } = await HB.sources.mlb(c);
  assert.match(asked, /teamId=111/);
  assert.equal(events[0].tbd, true);
  assert.equal(events[0].sub, 'Spring Training');
});

test('Red Sox news: only headlines that name the Red Sox', async () => {
  const heads = ['Draymond Green latest among athletes to suit up', 'Bobby Shantz, 1952 AL MVP, dies at 101', '2027 MLB predictions: One stat to make or break every AL team', 'White Sox sign a pitcher', 'Red Sox trade Jarren Duran to Padres'];
  let asked = '';
  const { news } = await HB.sources.mlb({ now: NOW, F: { mlbTeamId: 111 }, getJSON: async url => { if (url.includes('statsapi')) return { dates: [] }; asked = url; return { articles: heads.map(headline => ({ headline, published: '2026-12-02T05:08:23Z' })) }; } });
  assert.match(asked, /team=2&/);
  assert.deepEqual(news.map(n => n.headline), ['Red Sox trade Jarren Duran to Padres']);
});

test('links from feeds must be http(s)', () => {
  assert.equal(HB.safeUrl('javascript:alert(1)'), '');
  assert.equal(HB.safeUrl('https://ok.example'), 'https://ok.example');
  assert.equal(HB.safeUrl('https://ok.example/path?q=1'), 'https://ok.example/path?q=1');
  assert.equal(HB.safeUrl('https://evil.example/"onclick="alert(1)'), '');
  assert.equal(HB.safeUrl('https://evil.example/\nattack'), '');
  assert.equal(HB.safeUrl('data:text/html,hi'), '');
});

test('team details: score, home/away, winner and record for results', async () => {
  const { events } = await HB.sources.nba(ctx({ 'teams/25/schedule': { events: [{ id: '7', date: '2026-12-22T01:00Z',
    competitions: [{ status: { type: { state: 'post', shortDetail: 'Final' } }, competitors: [
      { homeAway: 'away', winner: false, score: { displayValue: '101' }, record: [{ type: 'total', summary: '12-18' }], team: { displayName: 'Utah Jazz', shortDisplayName: 'Jazz', abbreviation: 'UTA' } },
      { homeAway: 'home', winner: true, score: { displayValue: '118' }, record: [{ type: 'total', summary: '24-6' }], team: { displayName: 'Oklahoma City Thunder', shortDisplayName: 'Thunder', abbreviation: 'OKC' } }] }] }] },
    'teams/25': { team: { displayName: 'Oklahoma City Thunder', standingSummary: '1st in Northwest Division', record: { items: [{ type: 'total', summary: '24-6' }] } } } }, { nbaTeam: 25 }));
  const okc = events[0].teams.find(t => t.abbr === 'OKC');
  assert.deepEqual(okc, { name: 'Oklahoma City Thunder', short: 'Thunder', abbr: 'OKC', score: '118', home: true, winner: true, rec: '24-6' });
});

test('team records show only in season', () => {
  const now = +NOW, g = (days, state, sub = '') => ({ start: iso(days * D), state, sub });
  assert.equal(HB.inSeason('nba', [], now), true);
  assert.equal(HB.inSeason('cfb', [g(-17, 'post'), g(-1, 'post')], now), false, 'last game played');
  assert.equal(HB.inSeason('cfb', [g(-17, 'post'), g(14, 'pre')], now), true, 'waiting for the bowl');
  assert.equal(HB.inSeason('cfb', [g(-250, 'post'), g(40, 'pre')], now), false, 'summer');
  assert.equal(HB.inSeason('cfb', [g(-250, 'post'), g(5, 'pre')], now), true, 'opening week');
  assert.equal(HB.inSeason('mlb', [g(1, 'pre', 'Spring Training'), g(35, 'pre')], now), false, 'spring training');
  assert.equal(HB.inSeason('mlb', [g(1, 'pre', 'NESN')], now), true, 'opening day');
  assert.equal(HB.inSeason('mlb', [g(-2, 'post'), g(3, 'pre')], now), true, 'All-Star break');
  assert.equal(HB.inSeason('mlb', [g(-2, 'post'), g(1, 'pre', 'World Series')], now), false, 'postseason');
  assert.equal(HB.inSeason('mlb', [], now), false);
});

test('extra feeds keep the few fields the cards use', () => {
  const west = HB.extras.west.slim({ children: [{ name: 'Western Conference', standings: { entries: [{ team: { id: '25', displayName: 'Oklahoma City Thunder', abbreviation: 'OKC' }, stats: [{ name: 'playoffSeed', displayValue: '8' }, { name: 'overall', displayValue: '18-14' }] }] } }] });
  assert.deepEqual([west[0].id, west[0].seed, west[0].rec, west[0].conf], ['25', 8, '18-14', 'Western Conference']);
});

test('a live Thunder game takes its score from the scoreboard', async () => {
  const game = (score, state) => ({ id: '9', date: iso(-36e5), status: { type: { state } }, competitions: [{ competitors: [['home', 'Oklahoma City Thunder', 'OKC', score && '61'], ['away', 'Milwaukee Bucks', 'MIL', score && '50']].map(([homeAway, displayName, abbreviation, s]) => ({ homeAway, team: { displayName, abbreviation }, ...(s ? { score: s } : {}) })) }] });
  const out = await HB.sources.nba(ctx({ '/schedule': { events: [game(false, 'in')] }, 'nba/scoreboard': { events: [game(true, 'in')] } }, { nbaTeam: 25 }));
  assert.equal(out.events[0].score, 'MIL 50 – 61 OKC');
  const down = await HB.sources.nba(ctx({ '/schedule': { events: [game(false, 'in')] } }, { nbaTeam: 25 }));
  assert.equal(down.events.length, 1, 'scoreboard down: game still listed');
});

test('college football leaves a week after the last game and comes back for the next season', () => {
  const now = +NOW, g = (days, state) => ({ start: iso(days * D), state });
  assert.equal(HB.collegeOn([g(-3, 'post')], now), true, 'just ended');
  assert.equal(HB.collegeOn([g(-9, 'post')], now), false, 'over');
  assert.equal(HB.collegeOn([g(-9, 'post'), g(8, 'pre')], now), true, 'between playoff rounds');
  assert.equal(HB.collegeOn([g(-200, 'post'), g(60, 'pre')], now), false, 'summer');
});

test('AL East standings are the Red Sox division, best record first', () => {
  const e = (id, w, l) => ({ team: { id, displayName: 'T' + id, abbreviation: 'T' }, stats: [{ name: 'wins', displayValue: String(w) }, { name: 'losses', displayValue: String(l) }, { name: 'overall', displayValue: `${w}-${l}` }] });
  const out = HB.extras.aleast.slim({ children: [{ children: [{ standings: { entries: [e('9', 1, 1)] } }, { standings: { entries: [e('2', 87, 75), e('30', 98, 64)] } }] }] });
  assert.deepEqual(out.map(t => t.id), ['30', '2']);
});

test('tech news file is checked', () => {
  const s = i => ({ tag: 'AI', title: 'T' + i, summary: 'S', source: 'X', url: 'https://x.test/' + i }), ok = { updated: NOW.toISOString(), days: [{ date: '2026-12-15', stories: [s(1), s(2), s(3)] }] };
  assert.deepEqual(HB.checkTech(ok), []);
  assert.ok(HB.checkTech({ ...ok, days: [{ date: '2026-12-15', stories: [s(1), s(1), { ...s(3), url: 'javascript:x', tag: 'Gossip' }] }] }).length >= 3);
  assert.ok(HB.checkTech({}).length);
});
