// Feed code shared by the page (browser) and the data job (scripts/update-data.cjs).
// Every source returns plain JSON: events with start/end as strings, so they can be saved and merged.
// Times ending in Z or an offset are exact; times without one (Pokémon GO) are the viewer's local time.
(function (root) {
  const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/';
  const DAY = 864e5;
  const KEEP_DAYS = 183; // about 6 months of history
  const safeUrl = u => /^https?:\/\//i.test(String(u || '')) ? u : '';
  const pad = n => String(n).padStart(2, '0');
  const ymdUTC = d => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
  const dashUTC = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const toMs = s => { const t = Date.parse(s); return isNaN(t) ? 0 : t; };

  function espnTeamGame(e, cat) {
    const c = e.competitions?.[0] || {};
    const comp = c.competitors || [];
    const home = comp.find(t => t.homeAway === 'home') || comp[1];
    const away = comp.find(t => t.homeAway === 'away') || comp[0];
    const rk = t => { const r = t?.curatedRank?.current; return r && r <= 25 ? r : 0; };
    const nm = t => (rk(t) ? `#${rk(t)} ` : '') + (t?.team?.shortDisplayName || t?.team?.displayName || 'TBD');
    const sc = t => t?.score?.displayValue ?? t?.score ?? '';
    const st = (e.status || c.status || {}).type || {};
    const tv = [...new Set((c.broadcasts || []).flatMap(b => b.names || [b.media?.shortName]).filter(Boolean))].join(', ') || c.broadcast || '';
    return {
      id: cat + e.id, cat, ranked: comp.some(rk),
      title: home && away ? `${nm(away)} at ${nm(home)}` : e.name,
      sub: [c.notes?.[0]?.headline, tv].filter(Boolean).join(' · '),
      start: e.date, state: st.state, status: st.shortDetail,
      score: st.state && st.state !== 'pre' && home && away && sc(home) !== '' && sc(away) !== '' ? `${away.team?.abbreviation || nm(away)} ${sc(away)} – ${sc(home)} ${home.team?.abbreviation || nm(home)}` : '',
      url: safeUrl(e.links?.[0]?.href), tbd: e.timeValid === false,
      names: comp.flatMap(t => [t.team?.displayName, t.team?.shortDisplayName, t.team?.location, t.team?.abbreviation]).filter(Boolean),
      // Per-team detail for results and records: name, score, home/away, winner and season record.
      teams: [away, home].filter(Boolean).map(t => ({
        name: t.team?.displayName || '', short: t.team?.shortDisplayName || '', abbr: t.team?.abbreviation || '',
        score: String(sc(t) ?? ''), home: t.homeAway === 'home', winner: t.winner === true,
        rec: ((Array.isArray(t.records) ? t.records : Array.isArray(t.record) ? t.record : []).find(r => r && (r.type === 'total' || r.name === 'overall' || r.name === 'All Splits')) || {}).summary || '',
      })),
    };
  }

  // Football: this week's scoreboard, then the next few weeks from the season calendar ESPN sends with it.
  async function espnFootball(ctx, path, cat, extra, keep) {
    const base = `${ESPN}football/${path}/scoreboard?limit=300${extra}`;
    const seen = new Map();
    const add = d => (d.events || []).forEach(e => seen.set(e.id, e));
    const first = await ctx.getJSON(base);
    add(first);
    const t = ctx.now.getTime(), horizon = t + 45 * DAY;
    const weeks = (first.leagues?.[0]?.calendar || []).flatMap(s => s && typeof s === 'object'
      ? (s.entries || []).map(w => ({ type: s.value, week: w.value, start: toMs(w.startDate), end: toMs(w.endDate) })) : [])
      .filter(w => w.end > t && w.start < horizon).slice(0, 5);
    if (weeks.length) await Promise.allSettled(weeks.map(w => ctx.getJSON(`${base}&seasontype=${w.type}&week=${w.week}`).then(add)));
    else await Promise.allSettled([ctx.getJSON(`${base}&dates=${ymdUTC(new Date(t - DAY))}-${ymdUTC(new Date(t + 21 * DAY))}`).then(add)]);
    return { events: [...seen.values()].map(e => espnTeamGame(e, cat)).filter(keep || (() => true)) };
  }

  const sources = {
    async mlb(ctx) {
      const F = ctx.F, t = ctx.now.getTime();
      const team = F.mlbTeamId ? `&teamId=${F.mlbTeamId}` : '';
      const end = new Date(t + (F.mlbTeamId ? 120 : 60) * DAY);
      const d = await ctx.getJSON(`https://statsapi.mlb.com/api/v1/schedule?sportId=1${team}&startDate=${dashUTC(new Date(t - DAY))}&endDate=${dashUTC(end)}&hydrate=broadcasts(all)`);
      const map = { Preview: 'pre', Live: 'in', Final: 'post' };
      const events = (d.dates || []).flatMap(x => x.games || []).map(g => {
        const A = g.teams.away, H = g.teams.home, state = map[g.status?.abstractGameState] || 'pre';
        const tv = [...new Set((g.broadcasts || []).filter(x => x.type === 'TV').map(x => x.name))].slice(0, 2).join(', ');
        return {
          id: 'mlb' + g.gamePk, cat: 'mlb', title: `${A.team.name} at ${H.team.name}`,
          sub: [g.gameType !== 'R' ? g.seriesDescription : '', tv].filter(Boolean).join(' · '),
          start: g.gameDate, state, status: g.status?.detailedState,
          score: state !== 'pre' && A.score != null ? `${A.team.name} ${A.score} – ${H.score} ${H.team.name}` : '',
          tbd: !!g.status?.startTimeTBD, url: `https://www.mlb.com/gameday/${g.gamePk}`, names: [A.team.name, H.team.name],
          teams: [[A, false], [H, true]].map(([t, home]) => ({ name: t.team.name, short: t.team.teamName || t.team.name, abbr: t.team.abbreviation || '',
            score: t.score != null ? String(t.score) : '', home, winner: !!t.isWinner, rec: t.leagueRecord ? `${t.leagueRecord.wins}-${t.leagueRecord.losses}` : '' })),
        };
      });
      let news = [];
      try {
        news = ((await ctx.getJSON(ESPN + 'baseball/mlb/news?limit=10', 10)).articles || [])
          .sort((x, y) => toMs(y.published) - toMs(x.published)).slice(0, 8)
          .map(a => ({ headline: a.headline, published: a.published, url: safeUrl(a.links?.web?.href) }));
      } catch {}
      return { events, news };
    },
    cfb(ctx) {
      const F = ctx.F, teams = (F.cfbTeams || []).map(t => t.toLowerCase());
      const pick = e => (!F.cfbTop25 && !teams.length) || (F.cfbTop25 && e.ranked) || e.names.some(n => teams.includes(n.toLowerCase()));
      return espnFootball(ctx, 'college-football', 'cfb', '&groups=80', pick);
    },
    async nba(ctx) {
      if (!ctx.F.nbaTeam) return { events: [] };
      const d = await ctx.getJSON(`${ESPN}basketball/nba/teams/${ctx.F.nbaTeam}/schedule`, 10);
      // Team record and standing (e.g. "24-6", "1st in Northwest Division").
      let team = null;
      try {
        const t = (await ctx.getJSON(`${ESPN}basketball/nba/teams/${ctx.F.nbaTeam}`, 30)).team;
        if (t) team = { name: t.displayName || '', record: ((t.record && t.record.items) || []).find(i => i.type === 'total')?.summary || t.record?.items?.[0]?.summary || '', standing: t.standingSummary || '' };
      } catch {}
      const games = d.events || [], t = ctx.now.getTime();
      // The schedule has no score while a game is on, so take tonight's game from the scoreboard.
      if (games.some(e => { const s = t - toMs(e.date); return s > -6e5 && s < 5 * 36e5; })) {
        try {
          const live = new Map(((await ctx.getJSON(`${ESPN}basketball/nba/scoreboard`, 0.5)).events || []).map(e => [e.id, e]));
          games.forEach((e, i) => { if (live.has(e.id)) games[i] = live.get(e.id); });
        } catch {}
      }
      return { events: games.map(e => espnTeamGame(e, 'nba')), team };
    },
    async ufc(ctx) {
      const d = await ctx.getJSON(`${ESPN}mma/ufc/scoreboard`);
      const cards = (d.events || []).map(e => {
        const fights = (e.competitions || []).map(f => {
          const p = f.competitors || [];
          const name = x => x?.athlete?.displayName || x?.athlete?.shortName || 'TBA';
          return { a: name(p[0]), b: name(p[1]), w: f.type?.abbreviation || f.type?.text || '', n: f.matchNumber ?? 0 };
        });
        if (fights.some(f => f.n)) fights.sort((x, y) => y.n - x.n); else fights.reverse();
        return {
          id: 'ufc' + e.id, cat: 'ufc', title: e.name, start: e.date,
          sub: [e.competitions?.[0]?.venue?.fullName, e.competitions?.[0]?.venue?.address?.city].filter(Boolean).join(', '),
          state: e.status?.type?.state, status: e.status?.type?.shortDetail,
          url: safeUrl(e.links?.[0]?.href) || 'https://www.espn.com/mma/schedule/_/league/ufc', fights: fights.map(({ a, b, w }) => ({ a, b, w })),
        };
      });
      const titles = new Set(cards.map(c => c.title));
      const later = (d.leagues?.[0]?.calendar || [])
        .filter(c => c && typeof c === 'object' && c.startDate && c.label && !titles.has(c.label))
        .map(c => ({ id: 'ufcc' + c.label, cat: 'ufc', title: c.label, start: c.startDate, tbd: true, url: 'https://www.espn.com/mma/schedule/_/league/ufc' }));
      return { events: [...cards, ...later] };
    },
    async pogo(ctx) {
      const d = await ctx.getJSON('https://raw.githubusercontent.com/bigfoott/ScrapedDuck/data/events.min.json', 30);
      const types = new Set(ctx.F.pogoTypes || []);
      const label = { 'community-day': 'Community Day', 'raid-hour': 'Raid Hour', 'pokemon-spotlight-hour': 'Spotlight Hour', 'raid-day': 'Raid Day',
        event: 'Event', 'pokemon-go-tour': 'GO Tour', season: 'Season' };
      const events = (Array.isArray(d) ? d : []).filter(e => e.start && e.end && e.eventID && (!types.size || types.has(e.eventType))).map(e => {
        // A same-day event from 00:00 to 23:59 is an all-day event.
        const allDay = e.start.slice(0, 10) === e.end.slice(0, 10) && e.start.slice(11, 16) === '00:00' && e.end.slice(11, 13) === '23';
        return { id: 'pogo' + e.eventID, cat: 'pogo', title: e.name, sub: label[e.eventType] || e.heading || '', url: safeUrl(e.link),
          start: e.start, end: e.end, allDay: allDay || undefined };
      });
      return { events };
    },
    async fortnite(ctx) {
      const d = await ctx.getJSON('https://fortnite-api.com/v2/news/br', 30);
      return { events: [], news: (d.data?.motds || []).slice(0, 6).map(m => ({ title: m.title, body: m.body, image: safeUrl(m.tileImage || m.image) })) };
    },
    async tech(ctx) {
      const d = await ctx.getJSON('https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=14');
      return { events: [], news: (d.hits || []).map(hn) };
    },
    async apple(ctx) {
      const q = 'apple iOS iPhone macOS';
      const [n, f] = await Promise.allSettled([
        ctx.getJSON(`https://hn.algolia.com/api/v1/search_by_date?tags=story&query=${encodeURIComponent(q)}&optionalWords=${encodeURIComponent(q)}&numericFilters=points%3E40&hitsPerPage=8`, 20),
        ctx.getJSON('https://api.ipsw.me/v4/device/iPhone17,1?type=ipsw', 120),
      ]);
      if (n.status === 'rejected' && f.status === 'rejected') throw n.reason;
      const fw = f.status === 'fulfilled' ? [...(f.value.firmwares || [])].sort((x, y) => toMs(y.releasedate) - toMs(x.releasedate))[0] : null;
      return { events: [], news: n.status === 'fulfilled' ? (n.value.hits || []).map(hn) : [],
        ios: fw ? { version: fw.version, buildid: fw.buildid, releasedate: fw.releasedate } : null };
    },
  };
  const hn = h => ({ title: h.title, url: safeUrl(h.url), objectID: h.objectID, points: h.points, num_comments: h.num_comments, created_at: h.created_at });

  // Merge newly fetched events into what we already know. Keeps about 6 months of history.
  // removeMissing: for sources fetched successfully, drop upcoming events that disappeared from the feed
  // (cancelled or removed), but only within the time span the feed covered.
  function merge(oldList, newList, opts = {}) {
    const now = (opts.now || new Date()).getTime(), cutoff = now - (opts.keepDays || KEEP_DAYS) * DAY;
    const byId = new Map();
    (oldList || []).forEach(e => e && e.id && byId.set(e.id, e));
    const fresh = new Set();
    (newList || []).forEach(e => {
      if (!e || !e.id) return;
      const o = byId.get(e.id);
      if (!o || (e.seen || 0) >= (o.seen || 0)) byId.set(e.id, e);
      fresh.add(e.id);
    });
    if (opts.removeMissing) {
      for (const src of opts.removeMissing) {
        const span = (newList || []).filter(e => e.cat === src).map(e => toMs(e.start));
        const max = span.length ? Math.max(...span) : 0;
        for (const [id, e] of byId) if (e.cat === src && !fresh.has(id) && toMs(e.start) > now && toMs(e.start) <= max) byId.delete(id);
      }
    }
    return [...byId.values()].filter(e => toMs(e.end || e.start) >= cutoff).sort((a, b) => toMs(a.start) - toMs(b.start));
  }

  // Wall-clock time in an IANA zone -> exact instant, so a weekly "9 AM ET" stays 9 AM ET across daylight saving.
  // local: 'YYYY-MM-DD' or 'YYYY-MM-DDTHH:MM'; zone: e.g. 'America/New_York'.
  function zoned(local, zone) {
    const [d, t = '00:00'] = local.split('T');
    const [y, m, dd] = d.split('-').map(Number), [h, mi] = t.split(':').map(Number);
    const fmt = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const offset = ms => { const p = Object.fromEntries(fmt.formatToParts(new Date(ms)).map(x => [x.type, x.value])); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - ms; };
    const guess = Date.UTC(y, m - 1, dd, h || 0, mi || 0);
    let ts = guess - offset(guess);
    ts = guess - offset(ts); // second pass settles times near a daylight saving switch
    return new Date(ts);
  }

  // Checks one hand-entered event from config.js. Returns { errors, warnings }; the page skips events with errors
  // and scripts/validate.cjs (run in CI and by the refresher) refuses them.
  const DATE_RE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?([zZ]|[+-]\d{2}:?\d{2})?)?$/;
  const hasOffset = s => /([zZ]|[+-]\d{2}:?\d{2})$/.test(s);
  function checkEvent(e, cats) {
    const errors = [], warnings = [];
    const at = s => { if (!s.includes('T')) return Date.parse(s + 'T00:00Z'); if (e.zone && !hasOffset(s)) return zoned(s, e.zone).getTime(); return Date.parse(hasOffset(s) ? s : s + 'Z'); };
    if (!e || typeof e !== 'object') return { errors: ['not an object'], warnings };
    if (!cats || !cats[e.cat]) errors.push(`unknown cat "${e.cat}"`);
    if (typeof e.title !== 'string' || !e.title.trim()) errors.push('missing title');
    if (typeof e.date !== 'string' || !DATE_RE.test(e.date) || isNaN(at(e.date))) errors.push(`bad date "${e.date}"`);
    if (e.end !== undefined && (typeof e.end !== 'string' || !DATE_RE.test(e.end) || isNaN(at(e.end)))) errors.push(`bad end "${e.end}"`);
    if (!errors.length && e.end && at(e.end) < at(e.date)) errors.push('end is before start');
    if (e.zone !== undefined) { try { new Intl.DateTimeFormat('en-US', { timeZone: e.zone }); } catch { errors.push(`unknown zone "${e.zone}"`); } }
    if (e.zone && typeof e.date === 'string' && hasOffset(e.date)) errors.push('use either zone or a UTC offset, not both');
    if (e.url !== undefined && !safeUrl(e.url)) errors.push('url must start with http(s)://');
    if (e.repeat !== undefined) {
      if (e.repeat !== 'weekly') errors.push(`unknown repeat "${e.repeat}"`);
      if (typeof e.until !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(e.until)) errors.push('repeat needs until: YYYY-MM-DD');
      else if (typeof e.date === 'string' && e.until < e.date.slice(0, 10)) errors.push('until is before date');
      // A fixed offset like -05:00 is only right for half the year in the US.
      if (!errors.length && hasOffset(e.date) && !e.zone) {
        const off = s => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', timeZoneName: 'shortOffset' }).formatToParts(new Date(s)).find(p => p.type === 'timeZoneName').value;
        if (off(e.date.slice(0, 10) + 'T12:00Z') !== off(e.until + 'T12:00Z')) errors.push('weekly repeat crosses a daylight saving change: write the local time without an offset and add zone: "America/New_York"');
      }
    }
    if (e.kind !== undefined && !['sprites', 'sprite-bonus'].includes(e.kind)) errors.push(`unknown kind "${e.kind}"`);
    if (e.sprites !== undefined) {
      if (!Array.isArray(e.sprites)) errors.push('sprites must be a list');
      else e.sprites.forEach((s, i) => {
        if (!s || typeof s.name !== 'string' || !s.name.trim()) errors.push(`sprite ${i + 1}: missing name`);
        if (s && s.status !== undefined && !['new', 'returning'].includes(s.status)) errors.push(`sprite ${i + 1}: status must be "new" or "returning"`);
      });
    }
    if (e.approx) warnings.push('marked approx: only confirmed events belong on the calendar');
    return { errors, warnings };
  }

  // Is a team in season? Thunder always count. College: from 10 days before the first game until the last one ends
  // (the wait for a bowl game counts). Baseball: regular season only, All-Star break included.
  const regularSeason = e => !/exhibition|spring training|all-star|wild card|division series|championship series|world series/i.test(e.sub || '');
  function inSeason(cat, games, now) {
    if (cat === 'nba') return true;
    const g = cat === 'mlb' ? games.filter(regularSeason) : games, at = e => +new Date(e.start);
    const next = Math.min(...g.filter(e => e.state !== 'post' && at(e) > now - DAY / 2).map(at)), last = Math.max(...g.filter(e => e.state === 'post').map(at));
    if (cat === 'mlb') return next - now < 2 * DAY || (next - now < 7 * DAY && now - last < 7 * DAY);
    return next - now < 10 * DAY || (next - now < 45 * DAY && now - last < 45 * DAY);
  }
  // College football as a whole: from 10 days before the first game until a week after the last one (final poll included).
  const collegeOn = (games, now) => inSeason('cfb', games, now) || games.some(e => e.state === 'post' && now - new Date(e.start) < 7 * DAY && now >= +new Date(e.start));
  // Next full moon in ms (Meeus, Astronomical Algorithms, ch. 49, main terms: good to a few minutes).
  function nextFullMoon(now) {
    const r = Math.PI / 180, s = x => Math.sin(x * r);
    for (let k = Math.floor((now / DAY + 2440587.5 - 2451550.09766) / 29.530588861) - 1 + 0.5; ; k++) {
      const M = 2.5534 + 29.1053567 * k, P = 201.5643 + 385.81693528 * k, F = 160.7108 + 390.67050284 * k;
      const jd = 2451550.09766 + 29.530588861 * k - 0.40614 * s(P) + 0.17302 * s(M) + 0.01614 * s(2 * P) + 0.01043 * s(2 * F) + 0.00734 * s(P - M) - 0.00515 * s(P + M) + 0.00209 * s(2 * M);
      const ms = (jd - 2440587.5) * DAY - 7e4; if (ms > now) return ms;
    }
  }

  // Extra feeds for the cards in extras.js: url, how long a copy stays fresh (minutes), and the few fields we keep.
  const ESPN_V2 = 'https://site.api.espn.com/apis/v2/';
  const extras = {
      west: { url: ESPN_V2 + 'sports/basketball/nba/standings', min: 10, slim: d => (d.children || []).flatMap(c => c.standings.entries.map(e => {
          const s = Object.fromEntries(e.stats.map(x => [x.name, x.displayValue]));
        return { conf: c.name, id: e.team.id, name: e.team.displayName, short: e.team.shortDisplayName || e.team.displayName, abbr: e.team.abbreviation, seed: +s.playoffSeed, rec: s.overall, gb: s.gamesBehind, streak: s.streak, l10: s['Last Ten Games'], diff: s.differential, pf: s.avgPointsFor, pa: s.avgPointsAgainst, home: s.Home, road: s.Road };
      })) },
      aleast: { url: ESPN_V2 + 'sports/baseball/mlb/standings?level=3', min: 30, slim: d => {
          const div = (d.children || []).flatMap(c => c.children || []).find(v => v.standings.entries.some(e => e.team.id === '2')); if (!div) throw new Error('no Red Sox division');
          return div.standings.entries.map(e => { const s = Object.fromEntries(e.stats.map(x => [x.name, x.displayValue])); return { id: e.team.id, short: e.team.shortDisplayName || e.team.displayName, abbr: e.team.abbreviation, rec: s.overall, gb: s.gamesBehind, streak: s.streak, w: +s.wins, l: +s.losses }; })
            .sort((a, b) => (b.w - b.l) - (a.w - a.l) || b.w - a.w);
        } },
      rank: { url: ESPN + 'football/college-football/rankings', min: 360, slim: d => d.rankings.filter(r => /^(AP|CFP Rankings|AP Poll)/.test(r.shortName)).map(r => ({ name: /CFP/.test(r.shortName) ? 'Playoff rankings' : 'AP poll', when: r.occurrence?.displayValue || '', list: r.ranks.map(t => ({ n: t.current, was: t.previous, id: t.team.id, team: t.team.nickname || t.team.location, abbr: t.team.abbreviation, rec: t.recordSummary || '' })) })) },
  };

  // Checks data/tech.json (the Tech tab, written once a day). Returns a list of problems.
  const TECH_TAGS = ['AI', 'Security', 'Release', 'Gadgets', 'Gaming', 'Policy', 'Business', 'Science'];
  function checkTech(d) {
    const errors = [], day = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
    if (!d || !Array.isArray(d.days) || !d.days.length) return ['days must be a list with at least one day'];
    if (!toMs(d.updated)) errors.push('updated must be a date and time');
    if (d.days.length > 7) errors.push('keep at most 7 days');
    d.days.forEach((x, i) => {
      if (!day(x.date)) errors.push(`day ${i + 1}: bad date`);
      if (i && x.date >= d.days[i - 1].date) errors.push(`day ${i + 1}: days must go newest first, one per date`);
      if (!Array.isArray(x.stories) || x.stories.length < 3 || x.stories.length > 10) return errors.push(`day ${i + 1}: needs 3 to 10 stories`);
      x.stories.forEach((s, j) => {
        const at = `day ${i + 1}, story ${j + 1}: `;
        if (!TECH_TAGS.includes(s.tag)) errors.push(at + `tag must be one of ${TECH_TAGS.join(', ')}`);
        if (!s.title || s.title.length > 90) errors.push(at + 'title missing or over 90 characters');
        if (!s.summary || s.summary.length > 320) errors.push(at + 'summary missing or over 320 characters');
        if (!s.source || !safeUrl(s.url)) errors.push(at + 'needs source and url');
        if ((s.also || s.alsoUrl) && !(s.also && safeUrl(s.alsoUrl))) errors.push(at + 'also and alsoUrl go together');
        if (s.date !== undefined && !day(s.date)) errors.push(at + 'bad date');
      });
      if (new Set(x.stories.map(s => s.url)).size !== x.stories.length) errors.push(`day ${i + 1}: same link twice`);
    });
    return errors;
  }

  const api = { collegeOn, checkTech, extras, inSeason, regularSeason, nextFullMoon, sources, merge, zoned, checkEvent, KEEP_DAYS, DAY, safeUrl };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HB = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
