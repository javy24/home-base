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
      score: st.state && st.state !== 'pre' && home && away ? `${away.team?.abbreviation || nm(away)} ${sc(away)} – ${sc(home)} ${home.team?.abbreviation || nm(home)}` : '',
      url: safeUrl(e.links?.[0]?.href), tbd: e.timeValid === false,
      names: comp.flatMap(t => [t.team?.displayName, t.team?.shortDisplayName, t.team?.location, t.team?.abbreviation]).filter(Boolean),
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
      return { events: (d.events || []).map(e => espnTeamGame(e, 'nba')) };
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

  const api = { sources, merge, KEEP_DAYS, DAY, safeUrl };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HB = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
