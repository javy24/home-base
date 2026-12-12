{
const C = window.HB_CONFIG;
const CATS = C.categories;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => /^https?:\/\//i.test(String(u || '')) ? u : '';
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

/* ---------- dates ---------- */
const pad = n => String(n).padStart(2, '0');
const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ymd = d => dayKey(d).replaceAll('-', '');
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const startOfMonth = d => new Date(d.getFullYear(), d.getMonth(), 1);
const parseLocal = s => { const [a, b] = s.split('T'); const [y, m, d] = a.split('-').map(Number); const [h, mi] = (b || '').split(':').map(Number); return new Date(y, m - 1, d, h || 0, mi || 0); };
const parseWhen = s => /([zZ]|[+-]\d\d:?\d\d)$/.test(s) ? new Date(s) : parseLocal(s);
const hm = ms => { const h = Math.floor(ms / 36e5), m = Math.floor(ms % 36e5 / 6e4); return h ? `${h}h ${pad(m)}m` : `${m}m`; };
const fmtTime = d => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const fmtDay = d => d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
const fmtLong = d => d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
const ago = t => { const m = Math.round((Date.now() - t) / 6e4); return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; };

const tzName = o => (new Intl.DateTimeFormat([], { timeZoneName: o }).formatToParts(new Date()).find(p => p.type === 'timeZoneName') || {}).value || '';
const tzShort = (new Intl.DateTimeFormat([], { timeZoneName: 'short' }).formatToParts(new Date()).find(p => p.type === 'timeZoneName') || {}).value || '';
/* ---------- state ---------- */
const saved = load('hb:prefs', {});
const prefs = { off: saved.off || Object.keys(CATS).filter(k => CATS[k].on === false), fav: { ...C.favorites } };
Object.entries(saved.fav || {}).forEach(([k, v]) => { if (v || saved.v === 2) prefs.fav[k] = v; });
prefs.v = 2;
const F = C.filters || {};
let mine = load('hb:mine', []);
const S = { events: [], data: {}, errors: {}, month: startOfMonth(new Date()), sel: dayKey(new Date()) };

const isOn = cat => !prefs.off.includes(cat);
const favOf = e => { const f = (prefs.fav[e.cat] || '').trim().toLowerCase(); return !!f && (e.names || []).some(n => n && n.toLowerCase().includes(f)); };
const isAllDay = e => e.allDay || e.tbd;
// Multi-day events (like Winterfest) are "ongoing", not "live".
const isLong = e => !!e.end && e.end - e.start > 864e5;
const sameDayRange = e => e.end && !isLong(e) && !isAllDay(e);
const timeRange = e => sameDayRange(e) ? `${fmtTime(e.start)} – ${fmtTime(e.end)}` : fmtTime(e.start);

/* ---------- fetching ---------- */
// Feed cache lives in sessionStorage so it never piles up; clear what older versions left in localStorage.
try { Object.keys(localStorage).filter(k => k.startsWith('hb:http:')).forEach(k => localStorage.removeItem(k)); } catch {}
async function getJSON(url, ttlMin = 4) {
  const k = 'hb:http:' + url;
  try { const c = JSON.parse(sessionStorage.getItem(k)); if (c && Date.now() - c.t < ttlMin * 6e4) return c.d; } catch {}
  const r = await fetch(url, { signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const d = await r.json();
  try { sessionStorage.setItem(k, JSON.stringify({ t: Date.now(), d })); } catch {}
  return d;
}

const now = () => new Date();
const range = () => [addDays(now(), -1), addDays(now(), C.daysAhead)];
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/';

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
    start: new Date(e.date), state: st.state, status: st.shortDetail,
    score: st.state && st.state !== 'pre' && home && away ? `${away.team?.abbreviation || nm(away)} ${sc(away)} – ${sc(home)} ${home.team?.abbreviation || nm(home)}` : '',
    url: safeUrl(e.links?.[0]?.href), tbd: e.timeValid === false,
    names: comp.flatMap(t => [t.team?.displayName, t.team?.shortDisplayName, t.team?.location, t.team?.abbreviation]),
  };
}

// Football: load this week's scoreboard (the same simple request the UFC card uses), then the next
// few weeks from the season calendar ESPN sends with it. If the calendar is missing, try a date range.
async function espnFootball(path, cat, extra, keep = () => true) {
  const base = `${ESPN}football/${path}/scoreboard?limit=300${extra}`;
  const seen = new Map();
  const add = d => (d.events || []).forEach(e => seen.set(e.id, e));
  const first = await getJSON(base);
  add(first);
  const t = Date.now(), horizon = t + 45 * 864e5;
  const weeks = (first.leagues?.[0]?.calendar || []).flatMap(s => s && typeof s === 'object'
    ? (s.entries || []).map(w => ({ type: s.value, week: w.value, start: new Date(w.startDate), end: new Date(w.endDate) })) : [])
    .filter(w => w.end > t && w.start < horizon).slice(0, 5);
  if (weeks.length) await Promise.allSettled(weeks.map(w => getJSON(`${base}&seasontype=${w.type}&week=${w.week}`).then(add)));
  else { const [a, b] = range(); await Promise.allSettled([getJSON(`${base}&dates=${ymd(a)}-${ymd(addDays(a, 21))}`).then(add)]); }
  return { events: [...seen.values()].map(e => espnTeamGame(e, cat)).filter(keep) };
}

const sources = {
  async mlb() {
    const [a, b] = range();
    const team = F.mlbTeamId ? `&teamId=${F.mlbTeamId}` : '';
    const end = F.mlbTeamId ? addDays(new Date(), 120) : b;
    const d = await getJSON(`https://statsapi.mlb.com/api/v1/schedule?sportId=1${team}&startDate=${dayKey(a)}&endDate=${dayKey(end)}&hydrate=broadcasts(all)`);
    const map = { Preview: 'pre', Live: 'in', Final: 'post' };
    const games = (d.dates || []).flatMap(x => x.games || []).map(g => {
      const A = g.teams.away, H = g.teams.home, state = map[g.status?.abstractGameState] || 'pre';
      const tv = [...new Set((g.broadcasts || []).filter(x => x.type === 'TV').map(x => x.name))].slice(0, 2).join(', ');
      return {
        id: 'mlb' + g.gamePk, cat: 'mlb', title: `${A.team.name} at ${H.team.name}`,
        sub: [g.gameType !== 'R' ? g.seriesDescription : '', tv].filter(Boolean).join(' · '),
        start: new Date(g.gameDate), state, status: g.status?.detailedState,
        score: state !== 'pre' && A.score != null ? `${A.team.name} ${A.score} – ${H.score} ${H.team.name}` : '',
        tbd: g.status?.startTimeTBD, url: `https://www.mlb.com/gameday/${g.gamePk}`,
        names: [A.team.name, H.team.name],
      };
    });
    let news = [];
    try { news = ((await getJSON(ESPN + 'baseball/mlb/news?limit=10', 10)).articles || []).sort((x, y) => new Date(y.published) - new Date(x.published)); } catch {}
    return { events: games, news };
  },
  cfb: () => {
    const teams = (F.cfbTeams || []).map(t => t.toLowerCase());
    const pick = e => (!F.cfbTop25 && !teams.length) || (F.cfbTop25 && e.ranked) || e.names.some(n => n && teams.includes(n.toLowerCase()));
    return espnFootball('college-football', 'cfb', '&groups=80', pick);
  },
  async nba() {
    if (!F.nbaTeam) return { events: [] };
    const d = await getJSON(`${ESPN}basketball/nba/teams/${F.nbaTeam}/schedule`, 10);
    const t = Date.now() - 864e5;
    return { events: (d.events || []).map(e => espnTeamGame(e, 'nba')).filter(e => e.start >= t) };
  },
  async ufc() {
    const d = await getJSON(`${ESPN}mma/ufc/scoreboard`);
    const cards = (d.events || []).map(e => {
      const fights = (e.competitions || []).map(f => {
        const p = f.competitors || [];
        const name = x => x?.athlete?.displayName || x?.athlete?.shortName || 'TBA';
        return { a: name(p[0]), b: name(p[1]), w: f.type?.abbreviation || f.type?.text || '', n: f.matchNumber ?? 0, state: f.status?.type?.state };
      });
      if (fights.some(f => f.n)) fights.sort((x, y) => y.n - x.n); else fights.reverse();
      return {
        id: 'ufc' + e.id, cat: 'ufc', title: e.name, start: new Date(e.date),
        sub: [e.competitions?.[0]?.venue?.fullName, e.competitions?.[0]?.venue?.address?.city].filter(Boolean).join(', '),
        state: e.status?.type?.state, status: e.status?.type?.shortDetail,
        url: safeUrl(e.links?.[0]?.href) || 'https://www.espn.com/mma/schedule/_/league/ufc', fights,
      };
    });
    const seen = new Set(cards.map(c => c.title));
    const later = (d.leagues?.[0]?.calendar || [])
      .filter(c => c && typeof c === 'object' && c.startDate && !seen.has(c.label))
      .map(c => ({ id: 'ufcc' + c.label, cat: 'ufc', title: c.label, start: new Date(c.startDate), tbd: true, url: 'https://www.espn.com/mma/schedule/_/league/ufc' }))
      .filter(c => c.start > addDays(now(), -1));
    return { events: [...cards, ...later], cards };
  },
  async pogo() {
    const d = await getJSON('https://raw.githubusercontent.com/bigfoott/ScrapedDuck/data/events.min.json', 30);
    const types = new Set(F.pogoTypes || []);
    const label = { 'community-day': 'Community Day', 'raid-hour': 'Raid Hour', 'pokemon-spotlight-hour': 'Spotlight Hour', 'raid-day': 'Raid Day',
      event: 'Event', 'pokemon-go-tour': 'GO Tour', season: 'Season' };
    const t = Date.now();
    // Times without a "Z" are the player's local time (that's how Pokémon GO events run).
    const events = (Array.isArray(d) ? d : []).filter(e => e.start && e.end && (!types.size || types.has(e.eventType))).map(e => {
      const x = { id: 'pogo' + e.eventID, cat: 'pogo', title: e.name, sub: label[e.eventType] || e.heading || '', url: safeUrl(e.link),
        start: parseWhen(e.start), end: parseWhen(e.end) };
      if (x.start.getHours() === 0 && x.start.getMinutes() === 0 && x.end - x.start < 864e5 && x.end.getHours() === 23) x.allDay = true;
      x.state = t < x.start ? 'pre' : t < x.end ? 'in' : 'post';
      return x;
    }).filter(e => e.end > addDays(new Date(), -1));
    return { events };
  },
  async fortnite() {
    const d = await getJSON('https://fortnite-api.com/v2/news/br', 30);
    return { events: [], news: d.data?.motds || [] };
  },
  async tech() {
    const d = await getJSON('https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=14');
    return { events: [], news: d.hits || [] };
  },
  async apple() {
    const out = { events: [], news: [], ios: null };
    const q = 'apple iOS iPhone macOS';
    const [n, f] = await Promise.allSettled([
      getJSON(`https://hn.algolia.com/api/v1/search_by_date?tags=story&query=${encodeURIComponent(q)}&optionalWords=${encodeURIComponent(q)}&numericFilters=points%3E40&hitsPerPage=8`, 20),
      getJSON('https://api.ipsw.me/v4/device/iPhone17,1?type=ipsw', 120),
    ]);
    if (n.status === 'fulfilled') out.news = n.value.hits || [];
    if (f.status === 'fulfilled') out.ios = [...(f.value.firmwares || [])].sort((x, y) => new Date(y.releasedate) - new Date(x.releasedate))[0] || null;
    if (n.status === 'rejected' && f.status === 'rejected') throw n.reason;
    return out;
  },
};

function mk(e, extra) {
  const allDay = !e.date.includes('T');
  let end = e.end ? parseWhen(e.end) : null;
  if (end && !e.end.includes('T')) end = addDays(end, 1); // a date-only end means "through that day"
  const x = { ...e, ...extra, start: parseWhen(e.date), end, allDay };
  if (x.end) { const t = Date.now(); x.state = t < x.start ? 'pre' : t < x.end ? 'in' : 'post'; }
  return x;
}
// Move the date part of 'YYYY-MM-DD...' by n days, keeping the time and zone as written.
const shiftStr = (s, n) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); const x = new Date(Date.UTC(y, m - 1, d + n)); return x.toISOString().slice(0, 10) + s.slice(10); };
function expand(list) {
  return list.flatMap((e, i) => {
    if (e.repeat !== 'weekly' || !e.until) return [{ ...e, _i: i }];
    const out = [];
    for (let k = 0; k < 104; k++) {
      const date = shiftStr(e.date, 7 * k);
      if (date.slice(0, 10) > e.until) break;
      out.push({ ...e, date, end: e.end && shiftStr(e.end, 7 * k), _i: i + '-' + k });
    }
    return out;
  });
}

// US holidays (plus a few fun ones), computed for this year and next.
function holidays() {
  const nth = (y, m, wd, n) => { const d = new Date(y, m, 1); d.setDate(1 + (wd - d.getDay() + 7) % 7 + (n - 1) * 7); return d; };
  const last = (y, m, wd) => { const d = new Date(y, m + 1, 0); d.setDate(d.getDate() - (d.getDay() - wd + 7) % 7); return d; };
  const easter = y => { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), da = (h + l - 7 * m + 114) % 31 + 1; return new Date(y, mo - 1, da); };
  const y0 = new Date().getFullYear(), out = [];
  for (const y of [y0, y0 + 1]) {
    const D = (m, d) => new Date(y, m, d);
    [["New Year's Day", D(0, 1)], ['Martin Luther King Jr. Day', nth(y, 0, 1, 3)], ["Valentine's Day", D(1, 14)], ["Presidents' Day", nth(y, 1, 1, 3)],
     ['Daylight saving time starts (clocks forward)', nth(y, 2, 0, 2)], ["St. Patrick's Day", D(2, 17)], ['Easter', easter(y)], ["Mother's Day", nth(y, 4, 0, 2)],
     ['Memorial Day', last(y, 4, 1)], ["Father's Day", nth(y, 5, 0, 3)], ['Juneteenth', D(5, 19)], ['Independence Day', D(6, 4)], ['Labor Day', nth(y, 8, 1, 1)],
     ['Halloween', D(9, 31)], ['Daylight saving time ends (clocks back)', nth(y, 10, 0, 1)], ['Veterans Day', D(10, 11)], ['Thanksgiving', nth(y, 10, 4, 4)],
     ['Christmas Eve', D(11, 24)], ['Christmas', D(11, 25)], ["New Year's Eve", D(11, 31)]]
      .forEach(([title, d]) => out.push({ cat: 'holiday', id: 'hol' + dayKey(d), title, start: d, allDay: true }));
  }
  const from = addDays(new Date(), -1), to = addDays(new Date(), 400);
  return out.filter(e => e.start >= from && e.start <= to);
}

function curated() {
  const out = [...holidays()];
  expand(C.events || []).forEach(e0 => {
    const { _i: i, ...e } = e0;
    const x = mk(e, { id: 'cfg' + i });
    out.push(x);
    // Long events also get an "ends" marker on the calendar.
    if (isLong(x)) out.push({ cat: x.cat, url: x.url, approx: x.approx, id: x.id + '-end', title: x.title + ' ends', start: e.end.includes('T') ? x.end : addDays(x.end, -1), allDay: !e.end.includes('T'), marker: true });
  });
  mine.forEach(e => out.push(mk(e, { cat: e.cat || 'mine', mine: true })));
  return out;
}

function rebuild() {
  S.events = [...curated(), ...Object.values(S.data).flatMap(d => d.events || [])].sort((a, b) => a.start - b.start);
  const t = Date.now();
  S.events.forEach(e => { if (e.end && !e.marker) e.state = t < e.start ? 'pre' : t < e.end ? 'in' : 'post'; });
}

async function loadAll() {
  $('#updated').textContent = 'Updating…';
  await Promise.all(Object.entries(sources).map(async ([k, fn]) => {
    try { S.data[k] = await fn(); delete S.errors[k]; }
    catch (err) { S.errors[k] = err.message || 'failed'; if (!S.data[k]) S.data[k] = { events: [] }; }
    rebuild(); render();
  }));
  $('#updated').textContent = 'Updated ' + fmtTime(new Date()) + '.';
}

/* ---------- rendering ---------- */
const visible = () => S.events.filter(e => isOn(e.cat));
const color = c => (CATS[c] || CATS.mine).color;
const catName = c => (CATS[c] || CATS.mine).name;

function upcoming() {
  const t = Date.now(), today = dayKey(new Date());
  return visible().filter(e => {
    if (e.state === 'post') return false;
    if (e.state === 'in') return !isLong(e);
    if (isAllDay(e)) return dayKey(e.start) >= today;
    return e.start.getTime() >= t;
  });
}

function when(e, withDay) {
  if (e.state === 'in') return isLong(e) ? `Through ${fmtDay(new Date(e.end - 1))}` : `<span class="live-dot">● Live</span>${e.end ? ' until ' + fmtTime(e.end) : ''}`;
  if (e.state === 'post') return e.end ? 'Ended' : esc(e.status || 'Final');
  const pre = e.approx ? '≈ ' : '';
  if (isAllDay(e)) return '<span>' + pre + (withDay || e.approx ? fmtDay(e.start) : e.tbd ? 'Time TBA' : 'All day') + '</span>';
  return [withDay ? pre + fmtDay(e.start) : pre, isLong(e) ? fmtTime(e.start) : timeRange(e)].filter(Boolean).map(x => `<span>${x}</span>`).join('');
}

function evItem(e, withDay) {
  const title = e.url ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a>` : `<b>${esc(e.title)}</b>`;
  const sub = e.score ? `<span class="score">${esc(e.score)}</span>${e.sub ? ' · ' + esc(e.sub) : ''}` : esc([catName(e.cat), e.sub].filter(Boolean).join(' · '));
  return `<li class="ev${favOf(e) ? ' fav' : ''}"><i class="dot" style="background:${color(e.cat)}"></i><div>${title}<small>${sub}</small>`
    + (e.mine ? `<button class="del" type="button" data-del="${esc(e.id)}" aria-label="Remove ${esc(e.title)}">Remove</button>` : '')
    + `</div><time>${when(e, withDay)}</time></li>`;
}

function greeting() {
  const h = new Date().getHours();
  const part = h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const today = upcoming().filter(e => dayKey(e.start) === dayKey(new Date())).length;
  $('#hello').textContent = `${part}. ${fmtLong(new Date())}. ${today ? `${today} thing${today > 1 ? 's' : ''} on today.` : 'Nothing on today, yet.'}`;
}

let heroEvent = null;
function renderHero() {
  const up = upcoming();
  // Prefer a timed event in the next 7 days so "next up" isn't an all-day placeholder.
  const soon = up.find(e => !isAllDay(e) && e.start - Date.now() < 7 * 864e5) || up[0];
  heroEvent = soon || null;
  if (!soon) {
    $('#nextTitle').textContent = Object.keys(S.data).length ? 'Nothing scheduled' : 'Loading your schedule…';
    $('#nextMeta').textContent = ''; $('#count').innerHTML = ''; $('#queue').innerHTML = '';
    return;
  }
  $('#nextTitle').innerHTML = soon.url ? `<a href="${esc(soon.url)}" target="_blank" rel="noopener">${esc(soon.title)}</a>` : esc(soon.title);
  $('#nextMeta').innerHTML = esc([catName(soon.cat), isAllDay(soon) ? fmtLong(soon.start) : `${fmtLong(soon.start)}, ${timeRange(soon)} ${tzShort}`, soon.score || soon.sub].filter(Boolean).join(' · '));
  tick();
  const rest = up.filter(e => e !== soon).slice(0, 6);
  $('#queue').innerHTML = rest.map(e => `<li class="${favOf(e) ? 'fav' : ''}"><i class="tag" style="background:${color(e.cat)}"></i><div>${e.url ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a>` : `<b>${esc(e.title)}</b>`}<small>${esc(catName(e.cat))}</small></div><time>${when(e, true)}</time></li>`).join('') || '<li><div>Nothing else coming up.</div></li>';
}

function tick() {
  $('#clock').textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const e = heroEvent; if (!e) return;
  if (e.state === 'in') {
    const left = e.end ? e.end - Date.now() : 0;
    if (e.end && left <= 0) { rebuild(); render(); return; }
    $('#count').innerHTML = `<div class="live">Live now${e.status ? ' · ' + esc(e.status) : ''}</div>` + (left > 0 ? `<div><b>${hm(left)}</b><span>left</span></div>` : '');
    return;
  }
  if (e.end && e.start <= Date.now()) { rebuild(); render(); return; }
  let ms = e.start - Date.now();
  if (isAllDay(e)) { const days = Math.round((new Date(e.start).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5); $('#count').innerHTML = days <= 0 ? '<div class="live">Today</div>' : `<div><b>${days}</b><span>${days === 1 ? 'day' : 'days'}</span></div>`; return; }
  if (ms <= 0) { $('#count').innerHTML = '<div class="live">Starting now</div>'; return; }
  const parts = [[Math.floor(ms / 864e5), 'days'], [Math.floor(ms % 864e5 / 36e5), 'hours'], [Math.floor(ms % 36e5 / 6e4), 'min'], [Math.floor(ms % 6e4 / 1e3), 'sec']];
  while (parts.length > 2 && parts[0][0] === 0) parts.shift();
  $('#count').innerHTML = parts.map(([v, l]) => `<div><b>${pad(v)}</b><span>${v === 1 ? l.replace(/s$/, '') : l}</span></div>`).join('');
}

function renderChips() {
  const counts = {};
  const t = Date.now();
  S.events.forEach(e => { if (e.start >= t - 864e5) counts[e.cat] = (counts[e.cat] || 0) + 1; });
  $('#chips').innerHTML = Object.entries(CATS).map(([k, c]) =>
    `<button class="chip" type="button" data-cat="${k}" aria-pressed="${isOn(k)}"><i style="background:${c.color}"></i>${esc(c.name)} <em>${counts[k] || 0}</em></button>`).join('');
}

function byDay(list) { const m = {}; list.forEach(e => (m[dayKey(e.start)] ||= []).push(e)); return m; }

function renderCal() {
  const m = S.month;
  $('#monthLabel').textContent = m.toLocaleDateString([], { month: 'long', year: 'numeric' });
  const start = addDays(m, -m.getDay()), today = dayKey(new Date()), map = byDay(visible());
  let html = '';
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i), k = dayKey(d), evs = map[k] || [];
    if (i === 35 && d.getMonth() !== m.getMonth()) break;
    const sorted = [...evs].sort((a, b) => favOf(b) - favOf(a));
    const cats = [...new Set(evs.map(e => e.cat))];
    html += `<button type="button" class="cell${d.getMonth() !== m.getMonth() ? ' out' : ''}${k === today ? ' today' : ''}${k === S.sel ? ' sel' : ''}" data-k="${k}" aria-label="${esc(fmtLong(d))}, ${evs.length} event${evs.length === 1 ? '' : 's'}">`
      + `<span class="n">${d.getDate()}</span>`
      + sorted.slice(0, 2).map(e => `<span class="mini" style="background:${color(e.cat)}">${favOf(e) ? '★ ' : ''}${esc(e.title)}</span>`).join('')
      + (evs.length > 2 ? `<span class="more">+${evs.length - 2} more</span>` : '')
      + `<span class="dots">${cats.slice(0, 4).map(c => `<i style="background:${color(c)}"></i>`).join('')}</span></button>`;
  }
  $('#grid').innerHTML = html;
}

function renderDay() {
  const d = parseLocal(S.sel);
  $('#dayLabel').textContent = S.sel === dayKey(new Date()) ? `Today, ${fmtDay(d)}` : fmtLong(d);
  const evs = visible().filter(e => dayKey(e.start) === S.sel).sort((a, b) => (favOf(b) - favOf(a)) || (a.start - b.start));
  $('#dayList').innerHTML = evs.map(e => evItem(e)).join('') || '<li class="empty">Nothing on this day.</li>';
  const f = $('#addForm'); if (!f.date.value || f.dataset.auto) { f.date.value = S.sel; f.dataset.auto = '1'; }
}

const errBox = k => `<p class="err">Couldn't load this feed right now (${esc(S.errors[k])}). It'll retry on the next refresh.</p>`;
const loading = '<p class="empty">Loading…</p>';
const newsList = items => `<ul class="list news">${items.join('')}</ul>`;
const espnNews = a => `<li><a href="${esc(safeUrl(a.links?.web?.href) || 'https://www.espn.com/mlb/')}" target="_blank" rel="noopener">${esc(a.headline)}</a><small>${a.published ? esc(ago(new Date(a.published))) : ''}</small></li>`;
const hnItem = h => `<li><a href="${esc(safeUrl(h.url) || 'https://news.ycombinator.com/item?id=' + h.objectID)}" target="_blank" rel="noopener">${esc(h.title)}</a><small>${esc(h.points)} points · <a href="https://news.ycombinator.com/item?id=${esc(h.objectID)}" target="_blank" rel="noopener">${esc(h.num_comments || 0)} comments</a> · ${esc(ago(new Date(h.created_at)))}</small></li>`;

function gamesPanel(k, days, emptyMsg) {
  const d = S.data[k]; if (!d) return loading;
  const t = Date.now() - 6 * 36e5, end = t + days * 864e5;
  const evs = (d.events || []).filter(e => e.start >= t && e.start <= end || e.state === 'in');
  const sorted = [...evs].sort((a, b) => (favOf(b) - favOf(a)) || (a.start - b.start)).slice(0, 8);
  let html = S.errors[k] ? errBox(k) : '';
  html += sorted.length ? `<ul class="list">${sorted.map(e => evItem(e, true)).join('')}</ul>` : (S.errors[k] ? '' : `<p class="empty">${emptyMsg}</p>`);
  const more = evs.length - sorted.length;
  if (more > 0) html += `<p class="empty">+${more} more on the calendar.</p>`;
  return html;
}

function eventPanel(cat, max, emptyHtml) {
  const t = Date.now(), today = dayKey(new Date());
  const list = S.events.filter(e => e.cat === cat && !e.marker);
  const live = list.filter(e => e.state === 'in' && !isLong(e));
  const ongoing = list.filter(e => e.state === 'in' && isLong(e));
  const next = list.filter(e => !e.state || e.state === 'pre').filter(e => isAllDay(e) ? dayKey(e.start) >= today : e.start > t).slice(0, max);
  let html = live.map(e => {
    const pct = Math.min(100, Math.max(0, (t - e.start) / (e.end - e.start) * 100));
    return `<div class="now"><p class="now-k"><span class="live-dot">● Live now</span> · ${esc(hm(e.end - t))} left</p>`
      + `<p class="big">${e.url ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a>` : esc(e.title)}</p>`
      + `<p class="empty">${esc(timeRange(e))}${e.sub ? ' · ' + esc(e.sub) : ''}</p><div class="prog"><i style="width:${pct.toFixed(1)}%;background:${color(cat)}"></i></div></div>`;
  }).join('');
  if (ongoing.length) html += `<p class="sub">Going on now</p><ul class="list">${ongoing.slice(0, 4).map(e => evItem(e, true)).join('')}</ul>`;
  html += `<p class="sub">Coming up</p>` + (next.length ? `<ul class="list">${next.map(e => evItem(e, true)).join('')}</ul>` : emptyHtml);
  return html;
}

function renderPanels() {
  document.querySelectorAll('.panel').forEach(p => { p.style.setProperty('--c', color(p.dataset.cat)); p.classList.toggle('hidden', !isOn(p.dataset.cat)); });

  // MLB
  { const d = S.data.mlb;
    let html = gamesPanel('mlb', 7, '');
    if (d && !(d.events || []).some(e => e.start >= Date.now() - 6 * 36e5 && e.start <= Date.now() + 7 * 864e5)) {
      const next = (d.events || []).find(e => e.start > Date.now()) || curated().find(e => e.cat === 'mlb' && e.start > Date.now());
      html = (S.errors.mlb ? errBox('mlb') : '') + `<p class="big">Hot stove season</p><p class="empty">No Red Sox games in the next week.${next ? ` Next on the calendar: ${esc(next.title)}, ${next.approx ? '≈ ' : ''}${esc(fmtDay(next.start))}.` : ''}</p>`;
    }
    if (d?.news?.length) html += `<p class="sub">Breaking news</p>` + newsList(d.news.slice(0, 5).map(espnNews));
    $('#p-mlb').innerHTML = html;
  }

  $('#p-nba').innerHTML = gamesPanel('nba', 10, 'No Thunder games in the next 10 days.');
  $('#p-cfb').innerHTML = gamesPanel('cfb', 21, 'No games in the next 3 weeks.');

  // UFC
  { const d = S.data.ufc; let html = '';
    if (!d) html = loading;
    else {
      if (S.errors.ufc) html += errBox('ufc');
      const card = (d.cards || []).find(c => c.state !== 'post' || c.start > Date.now() - 864e5);
      if (card) {
        html += `<p class="big"><a href="${esc(card.url)}" target="_blank" rel="noopener">${esc(card.title)}</a></p><p class="empty">${esc(fmtLong(card.start))} · ${card.state === 'in' ? '<span class="live-dot">● Live</span>' : esc(fmtTime(card.start))}${card.sub ? ' · ' + esc(card.sub) : ''}</p>`;
        if (card.fights?.length) html += `<p class="sub">Fight card</p><ul class="list fights">${card.fights.slice(0, 8).map(f => `<li><div>${esc(f.a)} vs ${esc(f.b)}</div><span>${esc(f.w)}</span></li>`).join('')}</ul>`;
      }
      const later = (d.events || []).filter(e => e !== card && e.start > Date.now()).slice(0, 4);
      if (later.length) html += `<p class="sub">Later</p><ul class="list">${later.map(e => evItem(e, true)).join('')}</ul>`;
      if (!card && !later.length && !S.errors.ufc) html += '<p class="empty">No cards announced yet.</p>';
    }
    $('#p-ufc').innerHTML = html;
  }

  // Fortnite + Pokémon GO: live now, going on now, coming up
  const fn = S.data.fortnite;
  $('#p-fortnite').innerHTML = eventPanel('fortnite', 5, '<p class="empty">Nothing on the schedule. Add events in config.js or with "Add my own event".</p>')
    + (fn && !S.errors.fortnite && fn.news?.length ? `<p class="sub">In-game news</p>` + fn.news.slice(0, 3).map(m => `<div class="motd${m.tileImage || m.image ? '' : ' noimg'}">${m.tileImage || m.image ? `<img src="${esc(safeUrl(m.tileImage || m.image))}" alt="" loading="lazy">` : ''}<div><b>${esc(m.title)}</b><p>${esc(m.body)}</p></div></div>`).join('') : '');
  $('#p-pogo').innerHTML = !S.data.pogo ? loading : (S.errors.pogo ? errBox('pogo') : '') + eventPanel('pogo', 6, S.errors.pogo ? '' : '<p class="empty">No events announced yet.</p>');

  // Apple & iOS
  { const d = S.data.apple; let html = '';
    if (!d) html = loading;
    else {
      if (S.errors.apple) html += errBox('apple');
      if (d.ios) html += `<div class="ios"><span class="big">iOS ${esc(d.ios.version)}</span><small>Latest public release · build ${esc(d.ios.buildid)}${d.ios.releasedate ? ' · ' + esc(fmtDay(new Date(d.ios.releasedate))) : ''}</small></div>`;
      const cur = curated().filter(e => e.cat === 'tech' && e.start > Date.now()).slice(0, 3);
      if (cur.length) html += `<p class="sub">Coming up</p><ul class="list">${cur.map(e => evItem(e, true)).join('')}</ul>`;
      if (d.news?.length) html += `<p class="sub">Apple talk on Hacker News</p>` + newsList(d.news.slice(0, 5).map(hnItem));
    }
    $('#p-apple').innerHTML = html;
  }

  // Tech
  { const d = S.data.tech;
    $('#p-tech').innerHTML = !d ? loading : S.errors.tech ? errBox('tech') : `<ul class="list news tech">${(d.news || []).slice(0, 12).map(hnItem).join('')}</ul>`;
  }
}

// Masonry: put each card in the shortest column, keeping the page order as much as possible.
function layoutPanels() {
  const box = $('.panels'), panels = [...box.querySelectorAll('.panel')];
  const n = Math.max(1, Math.min(3, Math.floor((box.clientWidth + 20) / 360)));
  const cols = Array.from({ length: n }, () => Object.assign(document.createElement('div'), { className: 'pcol' }));
  const h = new Array(n).fill(0);
  const heights = panels.map(p => p.offsetHeight); // measure before moving anything
  panels.forEach((p, k) => { const i = h.indexOf(Math.min(...h)); cols[i].append(p); h[i] += heights[k] ? heights[k] + 20 : 0; });
  box.replaceChildren(...cols);
}

function render() { greeting(); renderHero(); renderChips(); renderCal(); renderDay(); renderPanels(); layoutPanels(); layoutPanels(); }

/* ---------- events ---------- */
$('#chips').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return;
  const k = b.dataset.cat;
  prefs.off = isOn(k) ? [...prefs.off, k] : prefs.off.filter(x => x !== k);
  save('hb:prefs', prefs); render();
});
$('#grid').addEventListener('click', e => {
  const c = e.target.closest('.cell'); if (!c) return;
  S.sel = c.dataset.k;
  const d = parseLocal(S.sel);
  if (d.getMonth() !== S.month.getMonth()) S.month = startOfMonth(d);
  renderCal(); renderDay();
});
$('#prevBtn').addEventListener('click', () => { S.month = new Date(S.month.getFullYear(), S.month.getMonth() - 1, 1); renderCal(); });
$('#nextBtn').addEventListener('click', () => { S.month = new Date(S.month.getFullYear(), S.month.getMonth() + 1, 1); renderCal(); });
$('#todayBtn').addEventListener('click', () => { S.month = startOfMonth(new Date()); S.sel = dayKey(new Date()); renderCal(); renderDay(); });
document.addEventListener('keydown', e => {
  if (e.target.closest('input,select,textarea,dialog')) return;
  if (e.key === 'ArrowLeft') $('#prevBtn').click();
  if (e.key === 'ArrowRight') $('#nextBtn').click();
});

$('#addCat').innerHTML = Object.entries(CATS).map(([k, c]) => `<option value="${k}"${k === 'mine' ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
$('#addForm').date.addEventListener('input', e => delete e.target.form.dataset.auto);
$('#addForm').addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target, date = f.date.value + (f.time.value ? 'T' + f.time.value : '');
  mine.push({ id: 'my' + Date.now(), title: f.title.value.trim(), date, cat: f.cat.value });
  save('hb:mine', mine);
  S.sel = f.date.value; S.month = startOfMonth(parseLocal(f.date.value));
  f.title.value = ''; f.time.value = ''; f.dataset.auto = '1';
  rebuild(); render();
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-del]'); if (!b) return;
  mine = mine.filter(x => x.id !== b.dataset.del); save('hb:mine', mine); rebuild(); render();
});

const dlg = $('#settings'), sf = $('#settingsForm');
$('#settingsBtn').addEventListener('click', () => {
  ['mlb', 'cfb', 'nba'].forEach(k => sf[k].value = prefs.fav[k] || '');
  dlg.showModal ? dlg.showModal() : dlg.setAttribute('open', '');
});
dlg.addEventListener('close', () => {
  if (dlg.returnValue !== 'save') return;
  ['mlb', 'cfb', 'nba'].forEach(k => prefs.fav[k] = sf[k].value.trim());
  save('hb:prefs', prefs); render();
});

$('#refreshBtn').addEventListener('click', () => {
  try { Object.keys(sessionStorage).filter(k => k.startsWith('hb:http:')).forEach(k => sessionStorage.removeItem(k)); } catch {}
  loadAll();
});

/* ---------- go ---------- */
try { const z = Intl.DateTimeFormat().resolvedOptions().timeZone; $('#tz').textContent = tzName('long') || z.replace(/_/g, ' '); } catch {}
rebuild(); render();
loadAll();
let lastW = 0;
const panelsRO = new ResizeObserver(() => { const w = $('.panels').clientWidth; if (w !== lastW) { lastW = w; layoutPanels(); } });
panelsRO.observe($('.panels'));
setInterval(tick, 1000);
setInterval(loadAll, 5 * 6e4);
setInterval(() => { rebuild(); render(); }, 6e4);
}
