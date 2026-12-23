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
  assert.match(errs({ cat: 'fortnite', title: 'X', date: '2026-12-01', kind: 'sprites', sprites: [{ name: 'Leaky', status: 'leak' }] }), /status/);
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

test('links from feeds must be http(s)', () => {
  assert.equal(HB.safeUrl('javascript:alert(1)'), '');
  assert.equal(HB.safeUrl('https://ok.example'), 'https://ok.example');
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

test('Fortnite stats: season, lifetime, modes and Battle Pass level from fortnite-api.com', async () => {
  const mk = (wins, matches) => ({ status: 200, data: { account: { id: 'x', name: 'javyjavy24' }, battlePass: { level: 87, progress: 40 },
    stats: { all: { overall: { wins, matches, kills: 120, deaths: 80, kd: 1.5, winRate: 6.25, top10: 30, minutesPlayed: 900 }, solo: { wins: 2, matches: 40, kd: 1.2 }, squad: { wins: 3, matches: 40, kd: 1.8 } },
      gamepad: { overall: { wins, matches } } } } });
  let seenAuth = '';
  const c = { now: NOW, F: {}, player: { name: 'javyjavy24', accountType: 'epic' }, fnKey: 'k',
    getJSON: async (url, ttl, headers) => { seenAuth = headers && headers.authorization; return /timeWindow=season/.test(url) ? mk(5, 80) : mk(40, 900); } };
  const { player } = await HB.sources.fnstats(c);
  assert.equal(seenAuth, 'k');
  assert.equal(player.name, 'javyjavy24');
  assert.equal(player.level, 87);
  assert.equal(player.season.wins, 5);
  assert.equal(player.lifetime.wins, 40);
  assert.deepEqual(Object.keys(player.seasonModes), ['solo', 'squad']);
  assert.ok(HB.sources.fnstats.serverOnly, 'never runs in the browser');
  await assert.rejects(HB.sources.fnstats({ ...c, fnKey: '' }), /no API key/);
});
