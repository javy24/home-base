{
const C = window.HB_CONFIG;
const CATS = C.categories;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => HB.safeUrl(u);
const href = u => esc(safeUrl(u));
const ext = ' target="_blank" rel="noopener noreferrer"';
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

/* ---------- dates ---------- */
const pad = n => String(n).padStart(2, '0');
const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const startOfMonth = d => new Date(d.getFullYear(), d.getMonth(), 1);
const parseLocal = s => { const [a, b] = s.split('T'); const [y, m, d] = a.split('-').map(Number); const [h, mi] = (b || '').split(':').map(Number); return new Date(y, m - 1, d, h || 0, mi || 0); };
const parseWhen = s => /([zZ]|[+-]\d\d:?\d\d)$/.test(s) ? new Date(s) : parseLocal(s);
const hm = ms => { const h = Math.floor(ms / 36e5), m = Math.floor(ms % 36e5 / 6e4); return h ? `${h}h ${pad(m)}m` : `${m}m`; };
const fmtTime = d => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const fmtDay = d => d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
const fmtLong = d => d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
const ago = t => { const m = Math.max(0, Math.round((Date.now() - t) / 6e4)); return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; };

const tzName = o => (new Intl.DateTimeFormat([], { timeZoneName: o }).formatToParts(new Date()).find(p => p.type === 'timeZoneName') || {}).value || '';
const tzShort = (new Intl.DateTimeFormat([], { timeZoneName: 'short' }).formatToParts(new Date()).find(p => p.type === 'timeZoneName') || {}).value || '';
/* ---------- state ---------- */
const saved = load('hb:prefs', {});
const prefs = { off: saved.off || Object.keys(CATS).filter(k => CATS[k].on === false), fav: { ...C.favorites } };
Object.entries(saved.fav || {}).forEach(([k, v]) => { if (v || saved.v === 2) prefs.fav[k] = v; });
prefs.v = 2;
const F = C.filters || {};
let mine = load('hb:mine', []);
const S = { events: [], data: {}, errors: {}, month: startOfMonth(new Date()), sel: dayKey(new Date()),
  snap: { updated: null, sources: {}, events: [] },   // data/events.json, saved by the GitHub job
  hist: load('hb:hist', []) };                         // what this browser has seen (backup)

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
  if (!/^https:\/\//i.test(url)) throw new Error('blocked url');
  const k = 'hb:http:' + url;
  try { const c = JSON.parse(sessionStorage.getItem(k)); if (c && Date.now() - c.t < ttlMin * 6e4) return c.d; } catch {}
  const r = await fetch(url, { signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const d = await r.json();
  try { const raw = JSON.stringify({ t: Date.now(), d }); if (raw.length < 4e5) sessionStorage.setItem(k, raw); } catch {}
  return d;
}

// Feed code lives in sources.js (shared with the data job). Events arrive as plain JSON; dates become Date objects here.
const hydrate = p => ({ ...p, start: parseWhen(p.start), end: p.end ? parseWhen(p.end) : null });
const sources = HB.sources;

// zone: 'America/New_York' means the time is wall-clock time there (stays right across daylight saving).
const parseIn = (s, zone) => zone && s.includes('T') && !/([zZ]|[+-]\d\d:?\d\d)$/.test(s) ? HB.zoned(s, zone) : parseWhen(s);
function mk(e, extra) {
  const allDay = !e.date.includes('T');
  let end = e.end ? parseIn(e.end, e.zone) : null;
  if (end && !e.end.includes('T')) end = addDays(end, 1); // a date-only end means "through that day"
  const x = { ...e, ...extra, start: parseIn(e.date, e.zone), end, allDay };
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
  for (const y of [y0 - 1, y0, y0 + 1]) {
    const D = (m, d) => new Date(y, m, d);
    [["New Year's Day", D(0, 1)], ['Martin Luther King Jr. Day', nth(y, 0, 1, 3)], ["Valentine's Day", D(1, 14)], ["Presidents' Day", nth(y, 1, 1, 3)],
     ['Daylight saving time starts (clocks forward)', nth(y, 2, 0, 2)], ["St. Patrick's Day", D(2, 17)], ['Easter', easter(y)], ["Mother's Day", nth(y, 4, 0, 2)],
     ['Memorial Day', last(y, 4, 1)], ["Father's Day", nth(y, 5, 0, 3)], ['Juneteenth', D(5, 19)], ['Independence Day', D(6, 4)], ['Labor Day', nth(y, 8, 1, 1)],
     ['Halloween', D(9, 31)], ['Daylight saving time ends (clocks back)', nth(y, 10, 0, 1)], ['Veterans Day', D(10, 11)], ['Thanksgiving', nth(y, 10, 4, 4)],
     ['Christmas Eve', D(11, 24)], ['Christmas', D(11, 25)], ["New Year's Eve", D(11, 31)]]
      .forEach(([title, d]) => out.push({ cat: 'holiday', id: 'hol' + dayKey(d), title, start: d, allDay: true }));
  }
  const from = addDays(new Date(), -183), to = addDays(new Date(), 400);
  return out.filter(e => e.start >= from && e.start <= to);
}

// Hand-entered events that fail validation are skipped (and logged) rather than breaking the page.
const validEvents = (C.events || []).filter(e => {
  const { errors } = HB.checkEvent(e, CATS);
  if (errors.length) console.warn('Skipping invalid event in config.js:', e && e.title, errors);
  return !errors.length;
});
const validMine = () => mine.filter(e => e && typeof e.title === 'string' && typeof e.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(e.date));

function curated() {
  const out = [...holidays()];
  expand(validEvents).forEach(e0 => {
    const { _i: i, ...e } = e0;
    const x = mk(e, { id: 'cfg' + i });
    out.push(x);
    // Long events also get an "ends" marker on the calendar.
    if (isLong(x)) out.push({ cat: x.cat, url: x.url, approx: x.approx, id: x.id + '-end', title: x.title + ' ends', start: e.end.includes('T') ? x.end : addDays(x.end, -1), allDay: !e.end.includes('T'), marker: true });
  });
  validMine().forEach(e => out.push(mk(e, { cat: CATS[e.cat] ? e.cat : 'mine', mine: true })));
  return out;
}

function feedPlain() {
  const live = Object.values(S.data).flatMap(d => d.plain || []);
  return HB.merge(HB.merge(trustedHist(), S.snap.events), live);
}

// The saved file drops upcoming events that were cancelled. This browser's backup must not bring them back:
// ignore backup entries the saved file has newer knowledge about (same source, inside the span it covers, but missing).
function trustedHist() {
  const snapAt = Date.parse(S.snap.updated || '') || 0;
  if (!snapAt || !S.snap.events.length) return S.hist;
  const ids = new Set(S.snap.events.map(e => e.id)), maxStart = {};
  S.snap.events.forEach(e => { const t = Date.parse(e.start) || 0; if (t > (maxStart[e.cat] || 0)) maxStart[e.cat] = t; });
  const now = Date.now();
  return S.hist.filter(e => {
    if (ids.has(e.id) || !S.snap.sources[e.cat]?.ok || (e.seen || 0) > snapAt) return true;
    const t = Date.parse(e.start) || 0;
    return !(t > now && t <= (maxStart[e.cat] || 0));
  });
}

function rebuild() {
  S.events = [...curated(), ...feedPlain().map(hydrate)].sort((a, b) => a.start - b.start);
  const t = Date.now();
  S.events.forEach(e => {
    if (e.end && !e.marker) e.state = t < e.start ? 'pre' : t < e.end ? 'in' : 'post';
    // Saved data can say a game is live long after it ended; don't trust that past 5 hours.
    else if (e.state === 'in' && t - e.start > 5 * 36e5) e.state = 'post';
  });
}

async function loadSnapshot() {
  try {
    const r = await fetch('data/events.json', { cache: 'no-cache' });
    if (!r.ok) return;
    const d = await r.json();
    S.snap = { updated: d.updated || null, sources: d.sources || {}, events: Array.isArray(d.events) ? d.events : [] };
  } catch {}
}

// Keep this browser's own copy (about 6 months), so the calendar survives even if the saved file is unavailable.
function remember() {
  S.hist = HB.merge(trustedHist(), feedPlain());
  try { localStorage.setItem('hb:hist', JSON.stringify(S.hist)); }
  catch { S.hist = S.hist.filter(e => e.start && Date.parse(e.start) > Date.now() - 60 * 864e5); save('hb:hist', S.hist); }
}

async function loadSource(k, fresh) {
  try {
    const res = await sources[k]({ getJSON: fresh ? url => getJSON(url, 0.5) : getJSON, F, now: new Date() });
    const t = Date.now();
    (res.events || []).forEach(e => { e.seen = t; });
    S.data[k] = { ...res, plain: res.events || [] };
    delete S.errors[k];
  } catch (err) { S.errors[k] = err.message || 'failed'; }
}

let loadingAll = null, lastLoad = 0;
function loadAll() {
  if (!loadingAll) loadingAll = doLoadAll().finally(() => { loadingAll = null; lastLoad = Date.now(); });
  return loadingAll;
}
async function doLoadAll() {
  $('#updated').textContent = 'Updating…';
  await loadSnapshot();
  rebuild(); render();
  // Fetch every feed first, then draw once. Rebuilding after each source redrew the whole page eight times.
  await Promise.all(Object.keys(sources).map(k => loadSource(k)));
  rebuild(); render();
  remember();
  $('#updated').textContent = 'Updated ' + fmtTime(new Date()) + '.' + (S.snap.updated ? ` Saved data last changed ${ago(new Date(S.snap.updated))}.` : '');
}

/* ---------- rendering ---------- */
const visible = () => S.events.filter(e => isOn(e.cat));
const color = c => (CATS[c] || CATS.mine).color;
// Darker shade of a category color for white label text: same hue, darkened until it reaches 4.5:1 (WCAG AA).
const labelCache = {};
function labelColor(c) {
  const hex = color(c);
  if (labelCache[hex]) return labelCache[hex];
  const lin = v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const ratio = rgb => 1.05 / (0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]) + 0.05);
  let rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  for (let k = 0; k < 40 && ratio(rgb) < 4.6; k++) rgb = rgb.map(v => Math.round(v * 0.96));
  return (labelCache[hex] = '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join(''));
}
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
  const title = safeUrl(e.url) ? `<a href="${href(e.url)}"${ext}>${esc(e.title)}</a>` : `<b>${esc(e.title)}</b>`;
  const sub = e.score ? `<span class="score">${esc(e.score)}</span>${e.sub ? ' · ' + esc(tidySub(e)) : ''}` : esc([withDay ? '' : catName(e.cat), tidySub(e)].filter(Boolean).join(' · '));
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
// A live game in the banner reads as one scoreboard: "Houston 3 – 10 Oregon" (on phones, one team per line).
function scoreboard(e) {
  const t = e.teams || []; if (e.state !== 'in' || t.length !== 2 || t.some(x => x.score === '' || x.score == null)) return '';
  const names = e.title.split(/ (?:at|vs\.?) /), top = Math.max(...t.map(x => +x.score));
  return t.map((x, i) => { const rank = (names[i] || '').match(/^#\d+/), name = x.short || x.name;
    return `<span class="sb${+x.score < top ? ' behind' : ''}"><span>${rank ? `<small>${rank[0]}</small> ` : ''}${esc(name)}</span> <b>${esc(x.score)}</b></span>`; }).join('<i class="sb-d" aria-hidden="true">–</i>');
}
// "9:41 - 4th" reads better as "4th quarter, 9:41".
const gameClock = s => { const m = /^([\d:.]+) - (.+)$/.exec(s || ''); return m ? `${/^[1-4](st|nd|rd|th)$/.test(m[2]) ? m[2] + ' quarter' : m[2]}, ${m[1]}` : s || ''; };
const setHTML = (el, html) => { if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; } };
const kicker = (live, more) => setHTML($('#kicker'), live ? `<span class="k-live">${esc(live)}</span>${more ? ` ${esc(more)}` : ''}` : 'Next up');

function renderHero() {
  const up = upcoming();
  // Prefer a timed event in the next 7 days so "next up" isn't an all-day placeholder.
  const soon = up.find(e => !isAllDay(e) && e.start - Date.now() < 7 * 864e5) || up[0];
  heroEvent = soon || null;
  if (!soon) {
    $('#nextTitle').textContent = Object.keys(S.data).length ? 'Nothing scheduled' : 'Loading your schedule…';
    $('#nextMeta').textContent = ''; setHTML($('#count'), ''); kicker(); $('#queue').innerHTML = '';
    return;
  }
  const board = scoreboard(soon), title = board || esc(soon.title), on = soon.state === 'in';
  $('#nextTitle').classList.toggle('board', !!board);
  setHTML($('#nextTitle'), safeUrl(soon.url) ? `<a href="${href(soon.url)}"${ext}>${title}</a>` : title);
  $('#nextMeta').innerHTML = esc([catName(soon.cat), board ? '' : isAllDay(soon) ? fmtLong(soon.start) : on ? timeRange(soon) : `${fmtLong(soon.start)}, ${timeRange(soon)} ${tzShort}`, board ? tidySub(soon) : soon.score || tidySub(soon)].filter(Boolean).join(' · '));
  tick();
  const rest = up.filter(e => e !== soon).slice(0, 8);
  $('#queue').innerHTML = rest.map(e => `<li class="${favOf(e) ? 'fav' : ''}"><i class="tag" style="background:${color(e.cat)}"></i><div>${safeUrl(e.url) ? `<a href="${href(e.url)}"${ext}>${esc(e.title)}</a>` : `<b>${esc(e.title)}</b>`}<small>${esc(catName(e.cat))}</small></div><time>${when(e, true)}</time></li>`).join('') || '<li><div>Nothing else coming up.</div></li>';
}

function tick() {
  $('#clock').textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const e = heroEvent; if (!e) return;
  if (e.state === 'in') {
    const left = e.end ? e.end - Date.now() : 0;
    if (e.end && left <= 0) { rebuild(); render(); return; }
    setHTML($('#count'), ''); kicker('Live', gameClock(e.status) || (left > 0 ? `${hm(left)} left` : ''));
    return;
  }
  if (e.end && e.start <= Date.now()) { rebuild(); render(); return; }
  let ms = e.start - Date.now();
  if (isAllDay(e)) { const days = Math.round((new Date(e.start).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5); kicker(days <= 0 ? 'Today' : ''); setHTML($('#count'), days <= 0 ? '' : `<div><b>${days}</b><span>${days === 1 ? 'day' : 'days'}</span></div>`); return; }
  if (ms <= 0) { setHTML($('#count'), ''); kicker('Starting now'); return; }
  kicker();
  const parts = [[Math.floor(ms / 864e5), 'days'], [Math.floor(ms % 864e5 / 36e5), 'hours'], [Math.floor(ms % 36e5 / 6e4), 'min'], [Math.floor(ms % 6e4 / 1e3), 'sec']];
  while (parts.length > 2 && parts[0][0] === 0) parts.shift();
  setHTML($('#count'), parts.map(([v, l]) => `<div><b>${pad(v)}</b><span>${v === 1 ? l.replace(/s$/, '') : l}</span></div>`).join(''));
}

function renderChips() {
  const counts = {};
  const t = Date.now();
  S.events.forEach(e => { if (e.start >= t - 864e5) counts[e.cat] = (counts[e.cat] || 0) + 1; });
  $('#chips').innerHTML = Object.entries(CATS).map(([k, c]) =>
    `<button class="chip" type="button" data-cat="${k}" aria-pressed="${isOn(k)}"><i style="background:${c.color}"></i>${esc(c.name)} <em>${counts[k] || 0}</em></button>`).join('');
}

function byDay(list) { const m = {}; list.forEach(e => (m[dayKey(e.start)] ||= []).push(e)); return m; }

// Short team name for the small phone calendar, e.g. "OKC".
const favTag = e => myTeam(e)?.mine.abbr || (prefs.fav[e.cat] || '').trim().split(' ')[0].slice(0, 7);

// "OKC vs MIL" fits a calendar square; "Bucks at Thunder" doesn't.
const shortTitle = e => { const m = favOf(e) && myTeam(e); return m && m.mine.abbr && m.opp?.abbr ? `${m.mine.abbr} ${m.mine.home ? 'vs' : 'at'} ${m.opp.abbr}` : e.title; };
// Game channels can run to five names; the first two that aren't team apps or sites are enough.
const tidySub = e => { const p = String(e.sub || '').split(', '); if (e.cat !== 'nba' || p.length < 3) return e.sub; const tv = p.filter(x => !/\bapp$|\.com$|\+$/i.test(x)); return (tv.length ? tv : p).slice(0, 2).join(', '); };

// Say plainly when a category filter is hiding events, with one tap to bring them back.
function renderHidden() {
  const off = Object.keys(CATS).filter(k => !isOn(k) && CATS[k].on !== false && S.events.some(e => e.cat === k && e.start >= Date.now() - 864e5));
  const el = $('#hiddenNote');
  el.hidden = !off.length;
  el.innerHTML = off.length ? `<span><b>Hidden from your calendar:</b> ${off.map(k => esc(catName(k))).join(', ')}</span><button type="button" id="showAll">Show all</button>` : '';
}

function renderCal() {
  const m = S.month;
  const label = month => esc(m.toLocaleDateString([], { month, year: 'numeric' }));
  $('#monthLabel').innerHTML = `<span class="m-long">${label('long')}</span><span class="m-short">${label('short')}</span>`; // short name on phones
  const start = addDays(m, -m.getDay()), today = dayKey(new Date()), map = byDay(visible());
  let html = '';
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i), k = dayKey(d), evs = map[k] || [];
    if (i === 35 && d.getMonth() !== m.getMonth()) break;
    const sorted = [...evs].sort((a, b) => favOf(b) - favOf(a));
    const cats = [...new Set(evs.map(e => e.cat))];
    html += `<button type="button" class="cell${d.getMonth() !== m.getMonth() ? ' out' : ''}${k === today ? ' today' : ''}${k === S.sel ? ' sel' : ''}" data-k="${k}" aria-label="${esc(fmtLong(d))}, ${evs.length} event${evs.length === 1 ? '' : 's'}">`
      + `<span class="n">${d.getDate()}</span>`
      + sorted.slice(0, 2).map(e => `<span class="mini${favOf(e) ? ' mine' : ''}" style="--c:${color(e.cat)};--s:${labelColor(e.cat)}">${esc(shortTitle(e))}</span>`).join('')
      + (evs.length > 2 ? `<span class="more">+${evs.length - 2} more</span>` : '')
      + sorted.filter(favOf).slice(0, 2).map(e => `<span class="fav-tag" style="background:${labelColor(e.cat)}">${esc(favTag(e))}</span>`).join('')
      + `<span class="dots">${cats.slice(0, 4).map(c => `<i style="background:${color(c)}"></i>`).join('')}</span></button>`;
  }
  $('#grid').innerHTML = html;
}

function renderDay() {
  const d = parseLocal(S.sel);
  $('#dayLabel').textContent = S.sel === dayKey(new Date()) ? 'Today' : d.toLocaleDateString([], { weekday: 'long' });
  $('#dayDate').textContent = d.toLocaleDateString([], { month: 'long', day: 'numeric' });
  const evs = visible().filter(e => dayKey(e.start) === S.sel).sort((a, b) => (favOf(b) - favOf(a)) || (a.start - b.start));
  $('#dayList').innerHTML = evs.map(e => evItem(e)).join('') || '<li class="empty">Nothing on this day.</li>';
  const f = $('#addForm'); if (!f.date.value || f.dataset.auto) { f.date.value = S.sel; f.dataset.auto = '1'; }
}

const feed = cat => S.events.filter(e => e.cat === cat && !e.marker);
const savedAt = k => S.snap.sources[k]?.updated;
const have = k => !!(S.data[k] || savedAt(k) || S.hist.some(e => e.cat === k));
const newsOf = k => (S.data[k]?.news?.length ? S.data[k].news : S.snap.sources[k]?.news) || [];
const errBox = k => !S.errors[k] ? ''
  : have(k) ? `<p class="stale">Live update didn't load${savedAt(k) ? `, showing data saved ${esc(ago(new Date(savedAt(k))))}` : ', showing saved data'}.</p>`
  : `<p class="err">Couldn't load this feed right now (${esc(S.errors[k])}). It'll retry on the next refresh.</p>`;
const loading = '<p class="empty">Loading…</p>';
const newsList = items => `<ul class="list news">${items.join('')}</ul>`;
const espnNews = a => `<li><a href="${href(safeUrl(a.url) || 'https://www.espn.com/mlb/')}"${ext}>${esc(a.headline)}</a><small>${a.published ? esc(ago(new Date(a.published))) : ''}</small></li>`;
const hnId = h => String(h.objectID || '').replace(/\D/g, '');
const hnItem = h => { const id = hnId(h), page = id ? 'https://news.ycombinator.com/item?id=' + id : 'https://news.ycombinator.com/';
  return `<li><a href="${href(safeUrl(h.url) || page)}"${ext}>${esc(h.title)}</a><small>${esc(h.points)} points · <a href="${href(page)}"${ext}>${esc(h.num_comments || 0)} comments</a> · ${esc(ago(new Date(h.created_at)))}</small></li>`; };

function gamesPanel(k, days, emptyMsg) {
  if (!have(k)) return S.errors[k] ? errBox(k) : loading;
  const t = Date.now() - 6 * 36e5, end = t + days * 864e5;
  const evs = feed(k).filter(e => e.start >= t && e.start <= end || e.state === 'in');
  const sorted = [...evs].sort((a, b) => (favOf(b) - favOf(a)) || (a.start - b.start)).slice(0, 8);
  let html = errBox(k);
  html += sorted.length ? `<ul class="list">${sorted.map(e => evItem(e, true)).join('')}</ul>` : `<p class="empty">${emptyMsg}</p>`;
  const more = evs.length - sorted.length;
  if (more > 0) html += `<p class="empty">+${more} more on the calendar.</p>`;
  return html;
}

function eventPanel(cat, max, emptyHtml, skip = () => false) {
  const t = Date.now(), today = dayKey(new Date());
  const list = S.events.filter(e => e.cat === cat && !e.marker && !skip(e));
  const live = list.filter(e => e.state === 'in' && !isLong(e));
  const ongoing = list.filter(e => e.state === 'in' && isLong(e));
  const next = list.filter(e => !e.state || e.state === 'pre').filter(e => isAllDay(e) ? dayKey(e.start) >= today : e.start > t).slice(0, max);
  let html = live.map(e => {
    const pct = Math.min(100, Math.max(0, (t - e.start) / (e.end - e.start) * 100));
    return `<div class="now"><p class="now-k"><span class="live-dot">● Live now</span> · ${esc(hm(e.end - t))} left</p>`
      + `<p class="big">${safeUrl(e.url) ? `<a href="${href(e.url)}"${ext}>${esc(e.title)}</a>` : esc(e.title)}</p>`
      + `<p class="empty">${esc(timeRange(e))}${e.sub ? ' · ' + esc(e.sub) : ''}</p><div class="prog"><i style="width:${pct.toFixed(1)}%;background:${color(cat)}"></i></div></div>`;
  }).join('');
  if (ongoing.length) html += `<p class="sub">Going on now</p><ul class="list">${ongoing.slice(0, 4).map(e => evItem(e, true)).join('')}</ul>`;
  html += `<p class="sub">Coming up</p>` + (next.length ? `<ul class="list">${next.map(e => evItem(e, true)).join('')}</ul>` : emptyHtml);
  return html;
}

function renderPanels() {
  const card = (id, fn) => { try { fn(); } catch (err) { console.error(`Card ${id} failed:`, err); const el = $('#' + id); if (el) el.innerHTML = '<p class="err">This card hit an error. The rest of the page is fine.</p>'; } };
  document.querySelectorAll('.panel').forEach(p => { p.style.setProperty('--c', color(p.dataset.cat)); p.classList.toggle('hidden', !isOn(p.dataset.cat) || (p.dataset.cat === 'cfb' && !HB.collegeOn(feed('cfb'), Date.now()))); });

  card('p-mlb', () => { const games = feed('mlb').filter(e => e.id.startsWith('mlb'));
    let html = gamesPanel('mlb', 7, '');
    if (have('mlb') && !games.some(e => e.start >= Date.now() - 6 * 36e5 && e.start <= Date.now() + 7 * 864e5)) {
      const next = games.find(e => e.start > Date.now()) || feed('mlb').find(e => e.start > Date.now());
      html = errBox('mlb') + `<p class="big">Hot stove season</p><p class="empty">No Red Sox games in the next week.${next ? ` Next on the calendar: ${esc(next.title)}, ${next.approx ? '≈ ' : ''}${esc(fmtDay(next.start))}.` : ''}</p>`;
    }
    const sox = HB.soxNews(newsOf('mlb')).slice(0, 5); // checked again here so older saved news can't bring other teams back
    if (sox.length) html += `<p class="sub">Red Sox news</p>` + newsList(sox.map(espnNews));
    $('#p-mlb').innerHTML = html;
  });

  card('p-nba', () => { $('#p-nba').innerHTML = gamesPanel('nba', 10, 'No Thunder games in the next 10 days.'); });
  card('p-cfb', () => { $('#p-cfb').innerHTML = gamesPanel('cfb', 21, 'No games in the next 3 weeks.'); });

  card('p-ufc', () => { let html = '';
    if (!have('ufc')) html = S.errors.ufc ? errBox('ufc') : loading;
    else {
      html += errBox('ufc');
      const card = feed('ufc').find(c => c.fights?.length && (c.state !== 'post' || c.start > Date.now() - 864e5) && c.start > Date.now() - 2 * 864e5);
      if (card) {
        html += `<p class="big">${safeUrl(card.url) ? `<a href="${href(card.url)}"${ext}>${esc(card.title)}</a>` : esc(card.title)}</p><p class="empty">${esc(fmtLong(card.start))} · ${card.state === 'in' ? '<span class="live-dot">● Live</span>' : esc(fmtTime(card.start))}${card.sub ? ' · ' + esc(card.sub) : ''}</p>`;
        if (card.fights?.length) html += `<p class="sub">Fight card</p><ul class="list fights">${card.fights.slice(0, 8).map(f => `<li><div>${esc(f.a)} vs ${esc(f.b)}</div><span>${esc(f.w)}</span></li>`).join('')}</ul>`;
      }
      const later = feed('ufc').filter(e => e !== card && e.start > Date.now()).slice(0, 4);
      if (later.length) html += `<p class="sub">Later</p><ul class="list">${later.map(e => evItem(e, true)).join('')}</ul>`;
      if (!card && !later.length && !S.errors.ufc) html += '<p class="empty">No cards announced yet.</p>';
    }
    $('#p-ufc').innerHTML = html;
  });

  // Fortnite + Pokémon GO: live now, going on now, coming up
  card('p-fortnite', () => { const fnNews = newsOf('fortnite');
  $('#p-fortnite').innerHTML = eventPanel('fortnite', 4, '<p class="empty">Nothing on the schedule. Add events in config.js or with "Add my own event".</p>')
    + (fnNews.length ? `<p class="sub">In-game news</p>` + fnNews.slice(0, 3).map(m => { const img = safeUrl(m.image); return `<div class="motd${img ? '' : ' noimg'}">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : ''}<div><b>${esc(m.title)}</b><p>${esc(m.body)}</p></div></div>`; }).join('') : ''); });
  card('p-pogo', () => { $('#p-pogo').innerHTML = !have('pogo') ? (S.errors.pogo ? errBox('pogo') : loading) : errBox('pogo') + eventPanel('pogo', 6, '<p class="empty">No events announced yet.</p>'); });

  card('p-apple', () => { let html = '';
    const ios = S.data.apple?.ios || S.snap.sources.apple?.ios;
    if (!have('apple')) html = S.errors.apple ? errBox('apple') : loading;
    else {
      html += errBox('apple');
      const d = { ios };
      if (d.ios) html += `<div class="ios"><span class="big">iOS ${esc(d.ios.version)}</span><small>Latest public release · build ${esc(d.ios.buildid)}${d.ios.releasedate ? ' · ' + esc(fmtDay(new Date(d.ios.releasedate))) : ''}</small></div>`;
      const cur = curated().filter(e => e.cat === 'tech' && e.start > Date.now()).slice(0, 3);
      if (cur.length) html += `<p class="sub">Coming up</p><ul class="list">${cur.map(e => evItem(e, true)).join('')}</ul>`;
      if (newsOf('apple').length) html += `<p class="sub">Apple talk on Hacker News</p>` + newsList(newsOf('apple').slice(0, 5).map(hnItem));
    }
    $('#p-apple').innerHTML = html;
  });

  card('p-tech', () => { const news = newsOf('tech');
    $('#p-tech').innerHTML = !have('tech') ? (S.errors.tech ? errBox('tech') : loading) : errBox('tech') + `<ul class="list news tech">${news.slice(0, 12).map(hnItem).join('')}</ul>`; });
}

// Masonry: put each card in the shortest column, keeping the page order as much as possible.
const groups = [...document.querySelectorAll('.panels .grp')]; // page order; the columns below change, this doesn't
let lay = { key: '', at: [] };
function layoutPanels() {
  const box = $('.panels'); if (!box.clientWidth) return;
  const n = Math.max(1, Math.min(3, Math.floor((box.clientWidth + 22) / 360)));
  groups.forEach(g => g.classList.remove('none')); // an empty group must be measured again: its cards may be back
  const hs = groups.map(g => g.offsetHeight), full = groups.map((g, i) => i).filter(i => hs[i]), key = n + '|' + full.join();
  groups.forEach((g, i) => g.classList.toggle('none', !hs[i]));
  const tallest = at => { const h = new Array(n).fill(0); full.forEach((i, k) => { h[at[k]] += hs[i] + 22; }); return Math.max(...h); };
  // Try every way to split the groups over the columns and take the shortest page (at most 3^8 = 6,561 quick sums).
  let best = null, low = Infinity; const at = new Array(full.length).fill(0);
  (function next(k, used) {
    if (k === full.length) { const t = tallest(at); if (t < low - 1) { low = t; best = [...at]; } return; }
    for (let c = 0; c < Math.min(n, used + 1); c++) { at[k] = c; next(k + 1, Math.max(used, c + 1)); }
  })(0, 0);
  // Scores and news change card heights all day: leave cards where they are unless it would clearly help.
  if (!best || (key === lay.key && tallest(lay.at) - low < 240)) return;
  const cols = Array.from({ length: n }, () => Object.assign(document.createElement('div'), { className: 'pcol' }));
  full.forEach((i, k) => cols[best[k]].append(groups[i]));
  groups.forEach((g, i) => { if (!hs[i]) cols[0].append(g); });
  box.replaceChildren(...cols); lay = { key, at: best };
}

/* ---------- Today: live now, on today, results, your teams ---------- */
const GAME_CATS = ['nba', 'mlb', 'cfb', 'ufc'];
const teamInfo = k => (k === 'nba' && S.nbaLive) || S.data[k]?.team || S.snap.sources[k]?.team || null;
const nameHit = (t, fav) => !!fav && [t.name, t.short, t.abbr].some(n => n && n.toLowerCase().includes(fav));
function myTeam(e) {
  const fav = (prefs.fav[e.cat] || '').trim().toLowerCase(), t = e.teams || [];
  const mine = t.find(x => nameHit(x, fav));
  return mine ? { mine, opp: t.find(x => x !== mine) } : null;
}
function resultLine(e) {
  const m = myTeam(e);
  if (m && m.opp && m.mine.score !== '' && m.opp.score !== '') {
    const won = m.mine.winner || (!m.opp.winner && +m.mine.score > +m.opp.score);
    return { wl: won ? 'W' : 'L', text: `${m.mine.short || m.mine.name} ${m.mine.score}–${m.opp.score} ${m.mine.home ? 'vs' : 'at'} ${m.opp.short || m.opp.name}` };
  }
  return { wl: '', text: e.score || e.title };
}
function renderToday() {
  const now = Date.now(), vis = visible().filter(e => !e.marker);
  const live = vis.filter(e => e.state === 'in' && !isLong(e));
  const results = vis.filter(e => GAME_CATS.includes(e.cat) && e.state === 'post' && e.start > now - 40 * 36e5 && e.start <= now)
    .sort((a, b) => (favOf(b) - favOf(a)) || (b.start - a.start)).slice(0, 6);

  const res = `<div class="tcard"><h3>Results <small>last day and a half</small></h3>${results.length ? `<ul class="tlist">${results.map(e => {
    const r = resultLine(e);
    return `<li class="ti"><span class="wl wl-${r.wl || 'n'}" aria-label="${r.wl === 'W' ? 'Win' : r.wl === 'L' ? 'Loss' : 'Final'}">${r.wl || 'F'}</span><div>${safeUrl(e.url) ? `<a href="${href(e.url)}"${ext}>${esc(r.text)}</a>` : `<b>${esc(r.text)}</b>`}<small>${esc(catName(e.cat))} · ${esc(fmtDay(e.start))}</small></div></li>`;
  }).join('')}</ul>` : '<p class="empty">No finals in the last day and a half.</p>'}</div>`;

  // Your teams: one row per favorite with record, last result and next game.
  const rows = [['nba', 'NBA'], ['cfb', 'College football'], ['mlb', 'MLB']].filter(([k]) => isOn(k) && (prefs.fav[k] || '').trim() && HB.inSeason(k, feed(k).filter(e => myTeam(e)), now)).map(([k]) => {
    const fav = prefs.fav[k].trim(), games = feed(k).filter(e => myTeam(e) || favOf(e)); // favOf: games saved before team details existed
    const last = games.filter(e => e.state === 'post' && e.start <= now).sort((a, b) => b.start - a.start)[0];
    const next = games.filter(e => e.state !== 'post' && (e.start > now - 4 * 36e5)).sort((a, b) => a.start - b.start)[0];
    const info = k === 'nba' ? teamInfo('nba') : null;
    let rec = info?.record || (last && myTeam(last)?.mine.rec) || (next && myTeam(next)?.mine.rec) || '';
    if (/^0-0(-0)?$/.test(rec)) rec = ''; // no games played yet
    const standing = (info?.standing || '').replace(/Conference Division$/, 'Conference'); // ESPN sometimes says 'Western Conference Division'
    const lr = last ? resultLine(last) : null;
    const nm = next ? myTeam(next) : null;
    const nextTxt = next ? (next.state === 'in' ? `<span class="live-dot">● Live</span> ${esc(next.score || '')}` : `${nm && nm.opp ? (nm.mine.home ? 'vs ' : 'at ') + esc(nm.opp.short || nm.opp.name) : esc(next.title)}, ${esc(fmtDay(next.start))}${isAllDay(next) ? '' : ' ' + esc(fmtTime(next.start))}${next.sub ? ` <span class="muted">· ${esc(tidySub(next))}</span>` : ''}`) : (k === 'mlb' ? 'Offseason' : 'Nothing scheduled');
    return `<li class="team"><i class="dot" style="background:${color(k)}"></i><div class="team-b"><p class="team-h"><b>${esc(fav)}</b>${rec ? `<span class="rec">${esc(rec)}</span>` : ''}${standing ? `<span class="muted">${esc(standing)}</span>` : ''}</p>
      ${lr ? `<p class="team-l"><span class="wl wl-${lr.wl || 'n'} sm">${lr.wl || 'F'}</span>${esc(lr.text)} <span class="muted">· ${esc(fmtDay(last.start))}</span></p>` : ''}
      <p class="team-n"><span class="muted">Next:</span> ${nextTxt}</p></div></li>`;
  });
  const teams = rows.length ? `<div class="tcard"><h3>Your teams</h3><ul class="teams">${rows.join('')}</ul></div>` : '';
  $('#today').innerHTML = `${live.length ? `<p class="live-banner"><span class="live-dot">● Live now</span> ${live.slice(0, 3).map(e => esc(e.score || e.title)).join(' · ')}</p>` : ''}<div class="tgrid">${teams}${res}</div>`;
}

function render() {
  for (const [name, fn] of [['greeting', greeting], ['hero', renderHero], ['today', renderToday], ['chips', renderChips], ['hidden', renderHidden], ['calendar', renderCal], ['day', renderDay], ['cards', renderPanels], ['layout', layoutPanels], ['layout', layoutPanels]]) {
    try { fn(); } catch (err) { console.error(`Render step "${name}" failed:`, err); }
  }
  if (window.HB_APP) window.HB_APP.onRender.forEach(fn => { try { fn(); } catch (err) { console.error('Extra render step failed:', err); } });
}

// Views: #tech shows the daily tech news, anything else the dashboard.
function route() {
  const view = location.hash === '#tech' ? 'tech' : 'home';
  $('#view-home').hidden = view !== 'home';
  $('#view-tech').hidden = view !== 'tech';
  document.querySelectorAll('.tabs a').forEach(a => { if (a.dataset.view === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  document.title = view === 'tech' ? "Tech · Javy's Tings" : "Javy's Tings";
  if (view === 'home') { try { layoutPanels(); layoutPanels(); } catch {} } // re-measure cards that were hidden
}
window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); });

/* ---------- events ---------- */
$('#hiddenNote').addEventListener('click', e => {
  if (!e.target.closest('#showAll')) return;
  prefs.off = prefs.off.filter(k => CATS[k]?.on === false);
  save('hb:prefs', prefs); render();
});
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

// What life.js (sky, weather) and extras.js (records, extra cards) is allowed to use.
window.HB_APP = { S, $, esc, load, save, fmtTime, fmtDay, dayKey, visible, favOf, myTeam, resultLine, isAllDay, color, newsOf, hnItem, layoutPanels, onRender: [] };

/* ---------- go ---------- */
try { const z = Intl.DateTimeFormat().resolvedOptions().timeZone; $('#tz').textContent = tzName('long') || z.replace(/_/g, ' '); } catch {}
rebuild(); render();
route();
loadAll();  // route() runs before loadAll so a #tech link opens straight on the tech news
let lastW = 0;
const panelsRO = new ResizeObserver(() => { const w = $('.panels').clientWidth; if (w !== lastW) { lastW = w; layoutPanels(); } });
panelsRO.observe($('.panels'));
setInterval(tick, 1000);
setInterval(() => { if (!document.hidden) loadAll(); }, 5 * 6e4);
setInterval(async () => {
  if (document.hidden || loadingAll) return;
  const cats = [...new Set(S.events.filter(e => e.state === 'in' && !e.end && GAME_CATS.includes(e.cat)).map(e => e.cat))];
  if (!cats.length) return;
  await Promise.all(cats.map(k => loadSource(k, true)));
  rebuild(); render();
}, 6e4);
setInterval(() => { if (!document.hidden) { rebuild(); render(); } }, 6e4);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (Date.now() - lastLoad > 5 * 6e4) loadAll(); else { rebuild(); render(); }
});
}
