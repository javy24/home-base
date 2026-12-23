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
  const k = 'hb:http:' + url;
  try { const c = JSON.parse(sessionStorage.getItem(k)); if (c && Date.now() - c.t < ttlMin * 6e4) return c.d; } catch {}
  const r = await fetch(url, { signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const d = await r.json();
  try { sessionStorage.setItem(k, JSON.stringify({ t: Date.now(), d })); } catch {}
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
  await Promise.all(Object.keys(sources).filter(k => !sources[k].serverOnly).map(async k => { await loadSource(k); rebuild(); render(); }));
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
      + sorted.slice(0, 2).map(e => `<span class="mini" style="background:${labelColor(e.cat)}">${favOf(e) ? '★ ' : ''}${esc(e.title)}</span>`).join('')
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

const feed = cat => S.events.filter(e => e.cat === cat && !e.marker);
const savedAt = k => S.snap.sources[k]?.updated;
const have = k => !!(S.data[k] || savedAt(k) || S.hist.some(e => e.cat === k));
const newsOf = k => (S.data[k]?.news?.length ? S.data[k].news : S.snap.sources[k]?.news) || [];
const errBox = k => !S.errors[k] ? ''
  : have(k) ? `<p class="stale">Live update didn't load${savedAt(k) ? `, showing data saved ${esc(ago(new Date(savedAt(k))))}` : ', showing saved data'}.</p>`
  : `<p class="err">Couldn't load this feed right now (${esc(S.errors[k])}). It'll retry on the next refresh.</p>`;
const loading = '<p class="empty">Loading…</p>';
const newsList = items => `<ul class="list news">${items.join('')}</ul>`;
const espnNews = a => `<li><a href="${esc(safeUrl(a.url) || 'https://www.espn.com/mlb/')}" target="_blank" rel="noopener">${esc(a.headline)}</a><small>${a.published ? esc(ago(new Date(a.published))) : ''}</small></li>`;
const hnItem = h => `<li><a href="${esc(safeUrl(h.url) || 'https://news.ycombinator.com/item?id=' + h.objectID)}" target="_blank" rel="noopener">${esc(h.title)}</a><small>${esc(h.points)} points · <a href="https://news.ycombinator.com/item?id=${esc(h.objectID)}" target="_blank" rel="noopener">${esc(h.num_comments || 0)} comments</a> · ${esc(ago(new Date(h.created_at)))}</small></li>`;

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
      + `<p class="big">${e.url ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a>` : esc(e.title)}</p>`
      + `<p class="empty">${esc(timeRange(e))}${e.sub ? ' · ' + esc(e.sub) : ''}</p><div class="prog"><i style="width:${pct.toFixed(1)}%;background:${color(cat)}"></i></div></div>`;
  }).join('');
  if (ongoing.length) html += `<p class="sub">Going on now</p><ul class="list">${ongoing.slice(0, 4).map(e => evItem(e, true)).join('')}</ul>`;
  html += `<p class="sub">Coming up</p>` + (next.length ? `<ul class="list">${next.map(e => evItem(e, true)).join('')}</ul>` : emptyHtml);
  return html;
}

// Fortnite Sprites: next Mastery Monday, drops out recently (collapsed) and upcoming drops with details.
function spritesSection() {
  const t = Date.now(), today = dayKey(new Date());
  const fn = S.events.filter(e => e.cat === 'fortnite' && !e.marker);
  const drops = fn.filter(e => e.kind === 'sprites');
  const isPast = e => isAllDay(e) ? dayKey(e.start) < today : e.start <= t;
  const recent = drops.filter(e => isPast(e) && e.start > t - 21 * 864e5).slice(-2).reverse();
  const next = drops.filter(e => !isPast(e)).slice(0, 3);
  const mm = fn.find(e => e.kind === 'sprite-bonus' && dayKey(e.start) >= today);
  const tag = { new: 'New', returning: 'Returning' };
  const thumb = n => { const f = spImgFile(SP_IMG[n]?.Standard?.file); return f ? `<img class="spr-img" src="${esc(f)}" alt="" loading="lazy" width="40" height="40">` : ''; };
  const list = e => e.sprites?.length ? `<ul class="spr">${e.sprites.map(s =>
    `<li>${thumb(s.name)}<b>${esc(s.name)}</b>${s.rarity ? ` <span class="rar r-${esc(s.rarity.toLowerCase())}">${esc(s.rarity)}</span>` : ''}${s.status ? ` <span class="st st-${esc(s.status)}">${esc(tag[s.status] || s.status)}</span>` : ''}${s.ability ? `<small>${esc(s.ability)}</small>` : ''}</li>`).join('')}</ul>` : '';
  const head = e => `${e.url ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a>` : `<b>${esc(e.title)}</b>`}`;
  const whenTxt = e => (e.approx ? '≈ ' : '') + fmtDay(e.start) + (isAllDay(e) ? '' : ', ' + fmtTime(e.start));
  let html = `<p class="sub sp-link-row">Sprites <a href="#sprites">Open tracker</a></p>`;
  if (mm) html += `<p class="mm">${dayKey(mm.start) === today ? '<b>Mastery Monday today</b>' : `Next Mastery Monday: <b>${esc(fmtDay(mm.start))}, ${esc(fmtTime(mm.start))}</b>`} · 2x Sprite XP and Dust</p>`;
  html += next.map(e => `<div class="drop"><p class="drop-h">${head(e)}<time>${esc(whenTxt(e))}</time></p>${e.sub ? `<p class="empty">${esc(e.sub)}</p>` : ''}${list(e)}</div>`).join('');
  if (!next.length) html += '<p class="empty">No new Sprite drops announced yet.</p>';
  const strip = e => (e.sprites || []).map(s => thumb(s.name)).join('');
  html += recent.map(e => `<details class="drop"><summary><span>Out now: ${esc(e.title)} <span class="empty">· ${esc(fmtDay(e.start))}</span></span>${strip(e) ? `<span class="spr-strip" aria-hidden="true">${strip(e)}</span>` : ''}</summary>${list(e)}</details>`).join('');
  return html;
}

// My Fortnite: stats saved by the data job (it holds the API key; the page never sees it).
function fnStatsCard() {
  const P = C.fortnitePlayer || {}, src = S.snap.sources.fnstats || {}, p = src.player;
  const n = (v, d = 0) => (v == null ? '–' : Number(v).toLocaleString([], { maximumFractionDigits: d, minimumFractionDigits: d }));
  if (!P.name) return '<p class="empty">Add your Epic name to fortnitePlayer in config.js.</p>';
  if (!p) {
    const err = String(src.error || '');
    const why = /no API key/i.test(err) || !src.error ? 'needs its API key'
      : /not public|private|403/i.test(err) ? 'is private in Fortnite'
      : /not found|404/i.test(err) ? `couldn't find the account "${esc(P.name)}"` : 'couldn\'t load yet';
    return `<p class="fs-name">${esc(P.name)}</p><p class="empty">Your stats ${why}. To turn them on:</p><ol class="fs-steps">
      <li>In Fortnite: Settings, Account and Privacy, turn on <b>Show on Career Leaderboard</b>.</li>
      <li>Get a free API key at <a href="https://dash.fortnite-api.com/" target="_blank" rel="noopener">dash.fortnite-api.com</a>.</li>
      <li>In your GitHub repository: Settings, Secrets and variables, Actions, add a secret named <b>FORTNITE_API_KEY</b>.</li></ol>
      <p class="empty">Stats appear after the next data update.</p>`;
  }
  const s = p.season || {}, l = p.lifetime || {};
  const tile = (label, v) => `<div class="fs-tile"><b>${v}</b><span>${label}</span></div>`;
  const hist = (src.history || []).slice(-30);
  const daily = hist.map((h, i) => i ? Math.max(0, h.wins - hist[i - 1].wins) : null).slice(1);
  const max = Math.max(1, ...daily);
  const chart = daily.length >= 2 ? `<p class="sub">Wins per day <small>last ${daily.length} days</small></p><div class="fs-chart" role="img" aria-label="Wins per day: ${daily.join(', ')}">${daily.map((w, i) =>
    `<span style="height:${Math.max(4, w / max * 100)}%" title="${esc(hist[i + 1].day)}: ${w} win${w === 1 ? '' : 's'}"></span>`).join('')}</div>` : '';
  const modes = Object.entries(p.seasonModes || {});
  const label = { solo: 'Solo', duo: 'Duos', trio: 'Trios', squad: 'Squads' };
  return `<div class="fs-head"><p class="fs-name">${esc(p.name)}</p>${p.level != null ? `<span class="fs-lvl" title="Battle Pass level">Level <b>${n(p.level)}</b></span>` : ''}</div>
    <p class="sub">This season</p>
    <div class="fs-tiles">${tile('Wins', n(s.wins))}${tile('Win rate', n(s.winRate, 1) + '%')}${tile('K/D', n(s.kd, 2))}${tile('Kills', n(s.kills))}${tile('Matches', n(s.matches))}${tile('Top 10', n(s.top10))}</div>
    ${modes.length ? `<table class="fs-modes"><thead><tr><th scope="col">Mode</th><th scope="col">Wins</th><th scope="col">K/D</th><th scope="col">Matches</th></tr></thead><tbody>${modes.map(([m, v]) =>
      `<tr><th scope="row">${label[m] || m}</th><td>${n(v.wins)}</td><td>${n(v.kd, 2)}</td><td>${n(v.matches)}</td></tr>`).join('')}</tbody></table>` : ''}
    ${chart}
    <p class="sub">Lifetime</p>
    <p class="fs-life">${n(l.wins)} wins · ${n(l.kills)} kills · ${n(l.kd, 2)} K/D · ${n(l.matches)} matches</p>
    <p class="empty fs-foot">Updated ${src.updated ? esc(ago(new Date(src.updated))) : ''} from fortnite-api.com</p>`;
}

function renderPanels() {
  const card = (id, fn) => { try { fn(); } catch (err) { console.error(`Card ${id} failed:`, err); const el = $('#' + id); if (el) el.innerHTML = '<p class="err">This card hit an error. The rest of the page is fine.</p>'; } };
  document.querySelectorAll('.panel').forEach(p => { p.style.setProperty('--c', color(p.dataset.cat)); p.classList.toggle('hidden', !isOn(p.dataset.cat)); });

  card('p-mlb', () => { const games = feed('mlb').filter(e => e.id.startsWith('mlb'));
    let html = gamesPanel('mlb', 7, '');
    if (have('mlb') && !games.some(e => e.start >= Date.now() - 6 * 36e5 && e.start <= Date.now() + 7 * 864e5)) {
      const next = games.find(e => e.start > Date.now()) || feed('mlb').find(e => e.start > Date.now());
      html = errBox('mlb') + `<p class="big">Hot stove season</p><p class="empty">No Red Sox games in the next week.${next ? ` Next on the calendar: ${esc(next.title)}, ${next.approx ? '≈ ' : ''}${esc(fmtDay(next.start))}.` : ''}</p>`;
    }
    if (newsOf('mlb').length) html += `<p class="sub">Breaking news</p>` + newsList(newsOf('mlb').slice(0, 5).map(espnNews));
    $('#p-mlb').innerHTML = html;
  });

  card('p-fnstats', () => { $('#p-fnstats').innerHTML = fnStatsCard(); });
  card('p-nba', () => { $('#p-nba').innerHTML = gamesPanel('nba', 10, 'No Thunder games in the next 10 days.'); });
  card('p-cfb', () => { $('#p-cfb').innerHTML = gamesPanel('cfb', 21, 'No games in the next 3 weeks.'); });

  card('p-ufc', () => { let html = '';
    if (!have('ufc')) html = S.errors.ufc ? errBox('ufc') : loading;
    else {
      html += errBox('ufc');
      const card = feed('ufc').find(c => c.fights?.length && (c.state !== 'post' || c.start > Date.now() - 864e5) && c.start > Date.now() - 2 * 864e5);
      if (card) {
        html += `<p class="big"><a href="${esc(card.url)}" target="_blank" rel="noopener">${esc(card.title)}</a></p><p class="empty">${esc(fmtLong(card.start))} · ${card.state === 'in' ? '<span class="live-dot">● Live</span>' : esc(fmtTime(card.start))}${card.sub ? ' · ' + esc(card.sub) : ''}</p>`;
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
  $('#p-fortnite').innerHTML = eventPanel('fortnite', 4, '<p class="empty">Nothing on the schedule. Add events in config.js or with "Add my own event".</p>', e => e.kind === 'sprites' || e.kind === 'sprite-bonus')
    + spritesSection()
    + (fnNews.length ? `<p class="sub">In-game news</p>` + fnNews.slice(0, 3).map(m => `<div class="motd${m.image ? '' : ' noimg'}">${m.image ? `<img src="${esc(safeUrl(m.image))}" alt="" loading="lazy">` : ''}<div><b>${esc(m.title)}</b><p>${esc(m.body)}</p></div></div>`).join('') : ''); });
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
function layoutPanels() {
  const box = $('.panels'), panels = [...box.querySelectorAll('.panel')];
  const n = Math.max(1, Math.min(3, Math.floor((box.clientWidth + 20) / 360)));
  const cols = Array.from({ length: n }, () => Object.assign(document.createElement('div'), { className: 'pcol' }));
  const h = new Array(n).fill(0);
  const heights = panels.map(p => p.offsetHeight); // measure before moving anything
  panels.forEach((p, k) => { const i = h.indexOf(Math.min(...h)); cols[i].append(p); h[i] += heights[k] ? heights[k] + 20 : 0; });
  box.replaceChildren(...cols);
}

/* ---------- Today: live now, on today, results, your teams ---------- */
const GAME_CATS = ['nba', 'mlb', 'cfb', 'ufc'];
const teamInfo = k => S.data[k]?.team || S.snap.sources[k]?.team || null;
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
function todayItem(e) {
  const live = e.state === 'in';
  const title = e.url ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a>` : `<b>${esc(e.title)}</b>`;
  const right = live ? `<span class="live-dot">● Live</span>${e.status ? `<small>${esc(e.status)}</small>` : ''}` : esc(isAllDay(e) ? 'All day' : timeRange(e));
  return `<li class="ti${favOf(e) ? ' fav' : ''}"><i class="dot" style="background:${color(e.cat)}"></i><div>${title}<small>${esc(live && e.score ? e.score : [catName(e.cat), e.sub].filter(Boolean).join(' · '))}</small></div><span class="ti-r">${right}</span></li>`;
}
function renderToday() {
  const now = Date.now(), today = dayKey(new Date()), vis = visible().filter(e => !e.marker);
  const live = vis.filter(e => e.state === 'in' && !isLong(e));
  const todays = vis.filter(e => dayKey(e.start) === today && e.state !== 'in' && e.state !== 'post' && !isLong(e) && (isAllDay(e) || e.start >= now - 36e5)).sort((a, b) => a.start - b.start);
  const results = vis.filter(e => GAME_CATS.includes(e.cat) && e.state === 'post' && e.start > now - 40 * 36e5 && e.start <= now)
    .sort((a, b) => (favOf(b) - favOf(a)) || (b.start - a.start)).slice(0, 6);
  const nextAfter = vis.filter(e => dayKey(e.start) > today && !isLong(e) && e.state !== 'post').sort((a, b) => a.start - b.start)[0];

  const onToday = `<div class="tcard"><h3>On today <small>${esc(fmtDay(new Date()))}</small></h3>${
    live.length || todays.length ? `<ul class="tlist">${[...live, ...todays].slice(0, 7).map(todayItem).join('')}</ul>`
    : `<p class="empty">Nothing else on today.${nextAfter ? ` Next: <b>${esc(nextAfter.title)}</b>, ${esc(fmtDay(nextAfter.start))}${isAllDay(nextAfter) ? '' : ' at ' + esc(fmtTime(nextAfter.start))}.` : ''}</p>`}</div>`;

  const res = `<div class="tcard"><h3>Results <small>last day and a half</small></h3>${results.length ? `<ul class="tlist">${results.map(e => {
    const r = resultLine(e);
    return `<li class="ti"><span class="wl wl-${r.wl || 'n'}" aria-label="${r.wl === 'W' ? 'Win' : r.wl === 'L' ? 'Loss' : 'Final'}">${r.wl || 'F'}</span><div>${e.url ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(r.text)}</a>` : `<b>${esc(r.text)}</b>`}<small>${esc(catName(e.cat))} · ${esc(fmtDay(e.start))}</small></div></li>`;
  }).join('')}</ul>` : '<p class="empty">No finals in the last day and a half.</p>'}</div>`;

  // Your teams: one row per favorite with record, last result and next game.
  const rows = [['nba', 'NBA'], ['cfb', 'College football'], ['mlb', 'MLB']].filter(([k]) => isOn(k) && (prefs.fav[k] || '').trim()).map(([k]) => {
    const fav = prefs.fav[k].trim(), games = feed(k).filter(e => myTeam(e) || favOf(e)); // favOf: games saved before team details existed
    const last = games.filter(e => e.state === 'post' && e.start <= now).sort((a, b) => b.start - a.start)[0];
    const next = games.filter(e => e.state !== 'post' && (e.start > now - 4 * 36e5)).sort((a, b) => a.start - b.start)[0];
    const info = k === 'nba' ? teamInfo('nba') : null;
    let rec = info?.record || (last && myTeam(last)?.mine.rec) || (next && myTeam(next)?.mine.rec) || '';
    if (/^0-0(-0)?$/.test(rec)) rec = ''; // no games played yet
    const standing = (info?.standing || '').replace(/Conference Division$/, 'Conference'); // ESPN sometimes says 'Western Conference Division'
    const lr = last ? resultLine(last) : null;
    const nm = next ? myTeam(next) : null;
    const nextTxt = next ? (next.state === 'in' ? `<span class="live-dot">● Live</span> ${esc(next.score || '')}` : `${nm && nm.opp ? (nm.mine.home ? 'vs ' : 'at ') + esc(nm.opp.short || nm.opp.name) : esc(next.title)}, ${esc(fmtDay(next.start))}${isAllDay(next) ? '' : ' ' + esc(fmtTime(next.start))}${next.sub ? ` <span class="muted">· ${esc(next.sub)}</span>` : ''}`) : (k === 'mlb' ? 'Offseason' : 'Nothing scheduled');
    return `<li class="team"><i class="dot" style="background:${color(k)}"></i><div class="team-b"><p class="team-h"><b>${esc(fav)}</b>${rec ? `<span class="rec">${esc(rec)}</span>` : ''}${standing ? `<span class="muted">${esc(standing)}</span>` : ''}</p>
      ${lr ? `<p class="team-l"><span class="wl wl-${lr.wl || 'n'} sm">${lr.wl || 'F'}</span>${esc(lr.text)} <span class="muted">· ${esc(fmtDay(last.start))}</span></p>` : ''}
      <p class="team-n"><span class="muted">Next:</span> ${nextTxt}</p></div></li>`;
  });
  const teams = rows.length ? `<div class="tcard"><h3>Your teams</h3><ul class="teams">${rows.join('')}</ul></div>` : '';
  $('#today').innerHTML = `${live.length ? `<p class="live-banner"><span class="live-dot">● Live now</span> ${live.slice(0, 3).map(e => esc(e.score || e.title)).join(' · ')}</p>` : ''}<div class="tgrid">${onToday}${res}${teams}</div>`;
}

function render() {
  for (const [name, fn] of [['greeting', greeting], ['hero', renderHero], ['today', renderToday], ['chips', renderChips], ['calendar', renderCal], ['day', renderDay], ['cards', renderPanels], ['layout', layoutPanels], ['layout', layoutPanels]]) {
    try { fn(); } catch (err) { console.error(`Render step "${name}" failed:`, err); }
  }
}

/* ---------- Sprites tab ---------- */
// Built only from kind: 'sprites' entries and spriteVariants in config.js (Epic-confirmed). Progress is saved on this device:
// { [sprite]: { forms: { Standard: 1, Infinite: 1, ... }, m: 1 } }
const SP_KEY = 'hb:sprites';
const VARIANTS = C.spriteVariants || [];
const spNorm = raw => {
  const out = {};
  Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}).forEach(([k, v]) => {
    if (typeof k !== 'string' || k.length > 60 || !v || typeof v !== 'object') return;
    const forms = {};
    if (v.forms && typeof v.forms === 'object') Object.keys(v.forms).forEach(f => { if (v.forms[f] && f.length < 30) forms[f] = 1; });
    if (v.f && !Object.keys(forms).length) forms.Standard = 1; // progress saved before forms existed
    if (v.m && !Object.keys(forms).length) forms.Standard = 1;
    if (Object.keys(forms).length || v.m) out[k] = { forms, m: v.m ? 1 : 0 };
  });
  return out;
};
let spProgress = spNorm(load(SP_KEY, {}));
let spFilter = 'all';
const spState = name => spProgress[name] || { forms: {}, m: 0 };
const variantOut = v => !v.since || v.since <= dayKey(new Date());

function spriteCatalog() {
  const today = dayKey(new Date()), byName = new Map();
  validEvents.filter(e => e.kind === 'sprites' && Array.isArray(e.sprites)).forEach(e => {
    const start = parseIn(e.date, e.zone);
    e.sprites.forEach(s => {
      if (s.variant) return; // older entries that described a variant type as a Sprite
      const prev = byName.get(s.name);
      if (prev) { if (s.status === 'returning' && start > prev.released) prev.returns.push(start); return; }
      const forms = ['Standard', ...(s.variants || []).filter(n => VARIANTS.some(v => v.name === n && variantOut(v) && !v.bonus))];
      byName.set(s.name, { ...s, forms, released: start, out: dayKey(start) <= today, url: e.url, returns: [] });
    });
  });
  return [...byName.values()].sort((a, b) => a.released - b.released || a.name.localeCompare(b.name));
}

// ---- Original Sprite illustrations (not Epic's art): a creature colored and badged by its ability ----
const GLYPHS = {
  drop: 'M12 3s6 6.8 6 11a6 6 0 0 1-12 0c0-4.2 6-11 6-11z',
  shield: 'M12 3l7 3v5.5c0 4.3-2.9 7.9-7 9.5-4.1-1.6-7-5.2-7-9.5V6z',
  heal: 'M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z',
  bolt: 'M13.5 2 5 13.5h6L10 22l9-12h-6.2z',
  cloak: 'M12 3a7 7 0 0 0-7 7v11l2.3-1.8L9.7 21 12 19.2 14.3 21l2.4-1.8L19 21V10a7 7 0 0 0-7-7zm-2.5 6.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zm5 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z',
  eye: 'M12 5C6.5 5 2.7 9.3 1.5 12c1.2 2.7 5 7 10.5 7s9.3-4.3 10.5-7C21.3 9.3 17.5 5 12 5zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8z',
  clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 5v5.4l4 2.4-1 1.7-5-3V7z',
  star: 'M12 2.5l2.9 6 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.2 1.3-6.6L2.5 9.3l6.6-.8z',
  wheel: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 6a4 4 0 1 1 0 8 4 4 0 0 1 0-8zm-1-4.9v3.1a5 5 0 0 0-3.1 1.8L5.2 6.4A8 8 0 0 1 11 3.1zm2 0a8 8 0 0 1 5.8 3.3l-2.7 1.6A5 5 0 0 0 13 6.2z',
  food: 'M15.5 3a4.5 4.5 0 0 0-4.4 5.5L4.6 15a2.1 2.1 0 1 0 1.5 3.5 2.1 2.1 0 1 0 3.4 1.5l6.5-6.5A4.5 4.5 0 1 0 15.5 3z',
  up: 'M12 3l8 8.5h-5V21H9v-9.5H4z',
  snow: 'M11 2h2v4.3l3-1.7 1 1.7-4 2.3v2.3l2-1.1 1 1.7-2 1.2 2 1.1-1 1.8-2-1.2v2.3l4 2.3-1 1.7-3-1.7V22h-2v-4.3l-3 1.7-1-1.7 4-2.3v-2.3l-2 1.2-1-1.8 2-1.1-2-1.2 1-1.7 2 1.1V8.5L7 6.3l1-1.7 3 1.7z',
  heart: 'M12 21s-8-5.2-8-11.2A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8 2.8C20 15.8 12 21 12 21z',
  target: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 4a6 6 0 1 1 0 12 6 6 0 0 1 0-12zm0 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  foot: 'M8.5 3C10 3 11 4.8 11 7s-.8 4-2.5 4S6 9.2 6 7s1-4 2.5-4zm7 6c1.5 0 2.5 1.8 2.5 4s-.8 4-2.5 4S13 15.2 13 13s1-4 2.5-4zM8 13c1.4 0 2 1.3 2 2.5S9.4 18 8 18s-2-1.3-2-2.5S6.6 13 8 13zm7.5 6c1.1 0 1.5 1 1.5 1.5s-.4 1.5-1.5 1.5-1.5-.7-1.5-1.5.4-1.5 1.5-1.5z',
  ammo: 'M9 2c1.7 1.6 2.5 3.6 2.5 6v12h-5V8c0-2.4.8-4.4 2.5-6zm7 4c1.3 1.3 2 3 2 5v9h-4v-9c0-2 .7-3.7 2-5z',
  squad: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zm7.2 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-3.6 3.1-6 7-6s7 2.4 7 6zm14.6 0c0-2.3-.9-4.2-2.4-5.5.6-.2 1.3-.3 2-.3 3.3 0 5.8 2.2 5.8 5.8z',
  pepper: 'M14 3c.6 1.4 2 2 3 2v2c-1 0-2 .5-2.4 1.5 2.4 1.4 3.4 4.4 2.4 7.5-1.3 4-6.2 6.7-11 5 3.5-1.6 4.5-5 4.7-8.3.2-2.6 1.7-4 3.3-4.3-.2-1-.4-2.3 0-5.4z',
};
// Order matters: the first match wins, so specific abilities come before general words like "heal".
const KEYS = [
  [/water/i, 'drop', 200], [/pepper|spicy/i, 'pepper', 8], [/slid/i, 'snow', 190], [/vehicle|fuel/i, 'wheel', 28], [/food/i, 'food', 22],
  [/squadmate/i, 'squad', 170], [/shield|bubble/i, 'shield', 222], [/revive|get back up/i, 'heart', 340],
  [/heal/i, 'heal', 150], [/cloak/i, 'cloak', 268], [/vehicle|fuel/i, 'wheel', 28], [/footstep|reveal|mark/i, 'eye', 300], [/cooldown|recharge/i, 'clock', 205],
  [/food/i, 'food', 22], [/ammo/i, 'ammo', 40], [/shock/i, 'bolt', 52], [/sprint|jump|faster/i, 'bolt', 48], [/upgrade/i, 'up', 280],
  [/xp|sprite dust/i, 'star', 45], [/infinite/i, 'star', 190],
];
const hashOf = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
function spriteLook(s) {
  const k = KEYS.find(([re]) => re.test(`${s.name} ${s.ability || ''}`));
  const h = hashOf(s.name);
  return { glyph: k ? k[1] : 'star', hue: k ? (k[2] + (h % 70) - 35 + 360) % 360 : h % 360, seed: h };
}
function spriteArt(s, halo) {
  const { glyph, hue, seed } = spriteLook(s);
  const top = ['', '<path d="M50 14 Q48 2 56 0" class="sa-line"/><circle cx="56" cy="1.5" r="3.5" class="sa-tip"/>',
    '<path d="M28 26 L22 8 L40 20 Z" class="sa-body"/><path d="M72 26 L78 8 L60 20 Z" class="sa-body"/>',
    '<path d="M36 18 Q30 4 42 8" class="sa-line"/><path d="M64 18 Q70 4 58 8" class="sa-line"/>'][seed % 4];
  const eyeY = 48 + (seed % 3), look = (seed >> 3) % 3 - 1;
  return `<svg class="sa" viewBox="-8 -6 116 112" role="img" aria-label="Illustration of ${esc(s.name)}">
    ${halo ? '<circle cx="50" cy="54" r="50" class="sa-halo"/>' : ''}
    <g class="sa-spark"><path d="M8 20l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><path d="M90 74l1.5 3.5 3.5 1.5-3.5 1.5-1.5 3.5-1.5-3.5-3.5-1.5 3.5-1.5z"/></g>
    ${top}
    <path class="sa-body" d="M50 14C77 14 90 34 90 57c0 23-17 36-40 36S10 80 10 57c0-23 13-43 40-43z"/>
    <path class="sa-shine" d="M30 30c6-7 14-9 20-9-8 4-13 9-15 15z"/>
    <ellipse cx="37" cy="${eyeY}" rx="8.5" ry="10" fill="#fff"/><ellipse cx="63" cy="${eyeY}" rx="8.5" ry="10" fill="#fff"/>
    <circle cx="${38 + look * 2}" cy="${eyeY + 1}" r="4.6" fill="#13294B"/><circle cx="${64 + look * 2}" cy="${eyeY + 1}" r="4.6" fill="#13294B"/>
    <circle cx="${39.5 + look * 2}" cy="${eyeY - 1}" r="1.6" fill="#fff"/><circle cx="${65.5 + look * 2}" cy="${eyeY - 1}" r="1.6" fill="#fff"/>
    <ellipse cx="27" cy="${eyeY + 13}" rx="5" ry="3" class="sa-blush"/><ellipse cx="73" cy="${eyeY + 13}" rx="5" ry="3" class="sa-blush"/>
    <circle cx="50" cy="77" r="12.5" fill="#fff"/><g transform="translate(40.4 67.4) scale(.8)"><path d="${GLYPHS[glyph]}" class="sa-glyph"/></g>
  </svg>`;
}
const FORM_ICON = {
  Standard: '<circle cx="12" cy="12" r="5"/>',
  Infinite: '<path d="M7 8.5c-2 0-3.5 1.6-3.5 3.5S5 15.5 7 15.5c3 0 5-7 10-7 2 0 3.5 1.6 3.5 3.5S19 15.5 17 15.5c-5 0-7-7-10-7z" fill="none" stroke="currentColor" stroke-width="2.2"/>',
  Unvaulted: '<path d="M7 11V8a5 5 0 0 1 9.6-2" fill="none" stroke="currentColor" stroke-width="2.2"/><rect x="5" y="11" width="14" height="10" rx="2"/>',
  Frozen: '<path d="M11 2h2v20h-2zM2 11h20v2H2z"/>',
};
const formIcon = f => `<svg viewBox="0 0 24 24" aria-hidden="true" class="fi">${FORM_ICON[f] || FORM_ICON.Standard}</svg>`;

const fmtShort = d => d.toLocaleDateString([], { month: 'short', day: 'numeric' });
// Official Sprite art saved in assets/sprites/ (listed in its manifest). Sprites without it keep their illustration.
let SP_IMG = {};
Promise.all(['assets/sprites/manifest.json', 'assets/sprites/variants.json'].map(u => fetch(u, { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null)))
  .then(([wiki, curated]) => {
    // Standard art from the wiki manifest, every other variant from the hand-checked list.
    Object.entries((wiki && wiki.sprites) || {}).forEach(([n, e]) => { if (e && e.forms && e.forms.Standard) (SP_IMG[n] ||= {}).Standard = e.forms.Standard; });
    Object.entries((curated && curated.sprites) || {}).forEach(([n, forms]) => Object.assign(SP_IMG[n] ||= {}, forms));
    if (location.hash === '#sprites') renderSprites(); else { try { renderPanels(); layoutPanels(); layoutPanels(); } catch {} }
  });
const spImgFile = f => /^[a-z0-9-]+\.(png|jpe?g|webp)$/.test(f || '') ? 'assets/sprites/' + f : '';

function spCard(s) {
  const st = spState(s.name), have = s.forms.filter(f => st.forms[f]).length, any = have > 0, all = have === s.forms.length;
  const cls = ['sc', any ? 'is-have' : '', all ? 'is-complete' : '', st.m ? 'is-mastered' : '', s.out ? '' : 'is-soon'].filter(Boolean).join(' ');
  const halo = s.forms.includes('Infinite') && st.forms.Infinite;
  const status = st.m ? 'Mastered' : all ? 'All forms' : any ? `${have} of ${s.forms.length} forms` : s.out ? 'Not found yet' : `Arrives ${fmtDay(s.released)}`;
  return `<article class="${cls}" style="--sh:${spriteLook(s).hue}">
    <div class="sc-art">
      <span class="sc-tag ${s.status === 'returning' ? 'is-ret' : ''}">${s.status === 'returning' ? 'Returning' : 'New'}</span>
      ${st.m ? '<span class="sc-crown" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg></span>' : ''}
      ${(() => {
        const pv = spPreview[s.name], src = spImgFile(SP_IMG[s.name]?.[pv]?.file) || spImgFile(SP_IMG[s.name]?.Standard?.file);
        return src ? `<div class="sc-photo${halo ? ' has-halo' : ''}"><img src="${esc(src)}" alt="${esc(s.name)} Sprite" loading="lazy" width="512" height="512"></div>` : spriteArt(s, halo);
      })()}
    </div>
    <div class="sc-body">
      <div class="sc-head"><h3>${esc(s.name)}</h3><span class="sc-status">${esc(status)}</span></div>
      ${s.ability ? `<p class="sc-ab" title="${esc(s.ability)}">${esc(s.ability)}</p>` : ''}
      ${s.out ? `<p class="sc-vlabel">Variants <span>${have}/${s.forms.length}</span></p><div class="sc-vars" role="group" aria-label="Variants of ${esc(s.name)} you have">${s.forms.map(f => {
        const src = spImgFile(SP_IMG[s.name]?.[f]?.file);
        return `<button type="button" class="vbtn f-${esc(f.toLowerCase().replace(/[^a-z]+/g, '-'))}" data-sp="${esc(s.name)}" data-form="${esc(f)}" aria-pressed="${!!st.forms[f]}" aria-label="${esc(f)} ${esc(s.name)}" title="${esc(f)}">`
          + (src ? `<img src="${esc(src)}" alt="" loading="lazy" width="96" height="96">` : `<span class="vbtn-ic">${formIcon(f)}</span>`)
          + `<span class="vbtn-n">${esc(f)}</span>${st.forms[f] ? '<span class="vbtn-ok" aria-hidden="true">✓</span>' : ''}</button>`;
      }).join('')}</div>
      <button type="button" class="sc-master" data-sp="${esc(s.name)}" data-k="m" aria-pressed="${!!st.m}" aria-label="Mastered ${esc(s.name)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${GLYPHS.star}"/></svg>Mastered</button>` : ''}
      <p class="sc-meta">${s.out ? 'Since ' + esc(fmtShort(s.released)) : 'Arrives ' + esc(fmtShort(s.released))}${s.returns.length ? ' · returned ' + esc(s.returns.map(fmtDay).join(', ')) : ''}${s.url ? ` · <a href="${esc(s.url)}" target="_blank" rel="noopener">Epic notes</a>` : ''}</p>
    </div>
  </article>`;
}

let spQuery = '';
const spPreview = {}; // Sprite name -> variant shown in the big picture (last tapped)
function renderSprites() {
  const all = spriteCatalog(), today = dayKey(new Date());
  const out = all.filter(s => s.out), soon = all.filter(s => !s.out);
  const st = s => spState(s.name);
  const totalForms = out.reduce((n, s) => n + s.forms.length, 0);
  const found = out.filter(s => s.forms.some(f => st(s).forms[f])).length;
  const forms = out.reduce((n, s) => n + s.forms.filter(f => st(s).forms[f]).length, 0);
  const mastered = out.filter(s => st(s).m).length;
  const pct = totalForms ? Math.round(forms / totalForms * 100) : 0;
  const C2 = 2 * Math.PI * 52;
  $('#spRing').innerHTML = `<svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="rg-bg"/><circle cx="60" cy="60" r="52" class="rg-fg" stroke-dasharray="${C2.toFixed(1)}" stroke-dashoffset="${(C2 * (1 - pct / 100)).toFixed(1)}" transform="rotate(-90 60 60)"/></svg><div class="rg-txt"><b>${pct}%</b><span>collected</span></div>`;
  $('#spStats').innerHTML = [['Sprites', found, out.length], ['Forms', forms, totalForms], ['Mastered', mastered, out.length]].map(([l, n, d]) =>
    `<div class="sp-stat"><b>${n}<small>/${d}</small></b><span>${l}</span></div>`).join('');

  const mm = curated().filter(e => e.kind === 'sprite-bonus' && dayKey(e.start) >= today).sort((a, b) => a.start - b.start)[0];
  const nextVar = VARIANTS.filter(v => !variantOut(v)).sort((a, b) => a.since.localeCompare(b.since))[0];
  const nextUp = [soon[0] && { label: soon[0].name, d: soon[0].released }, nextVar && { label: `${nextVar.name} variant`, d: parseLocal(nextVar.since) }].filter(Boolean).sort((a, b) => a.d - b.d)[0];
  $('#spNext').innerHTML = [
    mm ? (dayKey(mm.start) === today ? '<span class="pill pill-live">Mastery Monday today</span> 2x Sprite XP and Dust' : `<span class="pill">Mastery Monday</span> ${esc(fmtDay(mm.start))}, ${esc(fmtTime(mm.start))}`) : '',
    nextUp ? `<span class="pill">Next from Epic</span> ${esc(nextUp.label)}, ${esc(fmtDay(nextUp.d))}` : '',
  ].filter(Boolean).map(x => `<span class="sp-next-i">${x}</span>`).join('');

  const q = spQuery.trim().toLowerCase();
  const keep = s => (!q || `${s.name} ${s.ability || ''}`.toLowerCase().includes(q)) && (spFilter === 'all'
    || (spFilter === 'todo' && !s.forms.some(f => st(s).forms[f]))
    || (spFilter === 'forms' && s.forms.some(f => st(s).forms[f]) && s.forms.some(f => !st(s).forms[f]))
    || (spFilter === 'mastered' && st(s).m));
  const group = (title, list, note) => {
    const shown = list.filter(keep); if (!shown.length) return '';
    const f = list.reduce((n, s) => n + s.forms.filter(x => st(s).forms[x]).length, 0), t = list.reduce((n, s) => n + s.forms.length, 0);
    return `<section class="sp-group"><div class="sp-gh"><h2>${title}</h2><span>${f}/${t} forms</span><div class="sp-gbar"><i style="width:${t ? f / t * 100 : 0}%"></i></div></div>${note ? `<p class="hint">${note}</p>` : ''}<div class="sp-grid">${shown.map(spCard).join('')}</div></section>`;
  };
  const looks = VARIANTS.filter(v => v.look).map(v => v.name);
  const guide = `<section class="sp-group"><div class="sp-gh"><h2>Variant types</h2></div><div class="sp-vgrid">${VARIANTS.filter(v => !v.look).map(v => `<div class="vt f-${esc(v.name.toLowerCase())}${variantOut(v) ? '' : ' is-soon'}">
      ${(() => { const ex = { Infinite: 'nox-infinite.webp', Frozen: 'nox-frozen.webp', 'Out of Time': 'nox-out-of-time.webp' }[v.name]; return ex ? `<img class="vt-img" src="assets/sprites/${ex}" alt="${esc(v.name)} Nox" loading="lazy" width="64" height="64">` : `<span class="vt-ic">${formIcon(v.name)}</span>`; })()}<div><p class="vt-h"><b>${esc(v.name)}</b><span>${variantOut(v) ? 'Since ' + esc(fmtDay(parseLocal(v.since))) : 'Arrives ' + esc(fmtDay(parseLocal(v.since)))}</span></p>
      <p>${esc(v.ability || '')}${v.bonus ? ' (a bonus on returning Sprites, not a separate variant to collect)' : ''}</p>${v.url ? `<a href="${esc(v.url)}" target="_blank" rel="noopener">Epic notes</a>` : ''}</div></div>`).join('')}
      ${looks.length ? `<div class="vt f-looks wide"><div><p class="vt-h"><b>Collectible looks</b><span>Returning Sprites</span></p><p>They change how a Sprite looks, not what it does. Which Sprite has which look comes from the game files.</p>
        <div class="vt-strip">${looks.map(l => { const f = (SP_IMG['Water']?.[l] || SP_IMG['Zero Point']?.[l])?.file; const who = SP_IMG['Water']?.[l] ? 'Water' : 'Zero Point'; return `<figure>${f ? `<img src="${esc(spImgFile(f))}" alt="${esc(l)} ${who}" loading="lazy" width="64" height="64">` : ''}<figcaption>${esc(l)}</figcaption></figure>`; }).join('')}</div></div></div>` : ''}</div>
      <p class="hint">New Sprites come in Standard, Infinite and (from Dec 24) Frozen. Returning Sprites come back with their collectible looks.</p></section>`;
  let html = group('New this season', out.filter(s => s.status !== 'returning'))
    + group('Returning', out.filter(s => s.status === 'returning'), 'Back with their collectible looks from past seasons, as listed in the game files.')
    + group('Coming soon', soon)
    + (spFilter === 'all' && !q ? guide : '');
  if (!html.replace(guide, '')) html = `<p class="sp-empty">${q ? `No Sprites match "${esc(spQuery)}".` : { todo: 'You\'ve found every Sprite out so far.', forms: 'No partly collected Sprites: each one is either complete or still to find.', mastered: 'Nothing mastered yet. Tap "Mark mastered" on a Sprite.' }[spFilter] || ''}</p>` + (spFilter === 'all' && !q ? guide : '');
  $('#spBody').innerHTML = html;
  $('#spFilter').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.f === spFilter)));
  $('#spCode').value = 'JT1:' + btoa(unescape(encodeURIComponent(JSON.stringify(spProgress))));
}
$('#spSearch').addEventListener('input', e => { spQuery = e.target.value; renderSprites(); });
// Hovering or focusing a variant shows it in the card's big picture; leaving shows the last tapped one again.
const spShow = (btn, form) => {
  const card = btn.closest('.sc'), img = card && card.querySelector('.sc-photo img'); if (!img) return;
  const name = btn.dataset.sp, f = spImgFile(SP_IMG[name]?.[form]?.file) || spImgFile(SP_IMG[name]?.Standard?.file);
  if (f && img.getAttribute('src') !== f) img.setAttribute('src', f);
  img.alt = `${form && form !== 'Standard' ? form + ' ' : ''}${name} Sprite`;
};
$('#spBody').addEventListener('mouseover', e => { const b = e.target.closest('.vbtn'); if (b) spShow(b, b.dataset.form); });
$('#spBody').addEventListener('focusin', e => { const b = e.target.closest('.vbtn'); if (b) spShow(b, b.dataset.form); });
$('#spBody').addEventListener('mouseout', e => { const b = e.target.closest('.vbtn'); if (b && !b.contains(e.relatedTarget)) spShow(b, spPreview[b.dataset.sp] || 'Standard'); });

$('#spBody').addEventListener('click', e => {
  const b = e.target.closest('[data-sp]'); if (!b) return;
  const name = b.dataset.sp, cur = spState(name), st = { forms: { ...cur.forms }, m: cur.m };
  if (b.dataset.form) spPreview[name] = b.dataset.form;
  if (b.dataset.form) {
    if (st.forms[b.dataset.form]) delete st.forms[b.dataset.form]; else st.forms[b.dataset.form] = 1;
    if (!Object.keys(st.forms).length) st.m = 0; // can't have mastered a Sprite you don't have
  } else {
    st.m = st.m ? 0 : 1;
    if (st.m && !Object.keys(st.forms).length) st.forms.Standard = 1; // mastering means you have it
  }
  if (Object.keys(st.forms).length || st.m) spProgress[name] = st; else delete spProgress[name];
  save(SP_KEY, spProgress); renderSprites();
  const sel = b.dataset.form ? `[data-sp="${CSS.escape(name)}"][data-form="${CSS.escape(b.dataset.form)}"]` : `[data-sp="${CSS.escape(name)}"][data-k="m"]`;
  const again = document.querySelector(sel); if (again) again.focus();
});
$('#spFilter').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (!b) return; spFilter = b.dataset.f; renderSprites(); });
$('#spCopy').addEventListener('click', async () => {
  const code = $('#spCode').value;
  try { await navigator.clipboard.writeText(code); $('#spMsg').textContent = 'Copied. Paste it on your other device.'; }
  catch { $('#spCode').select(); $('#spMsg').textContent = 'Select the code above and copy it.'; }
});
$('#spImport').addEventListener('submit', e => {
  e.preventDefault();
  try {
    const raw = $('#spPaste').value.trim();
    if (!raw.startsWith('JT1:')) throw new Error();
    const clean = spNorm(JSON.parse(decodeURIComponent(escape(atob(raw.slice(4))))));
    spProgress = clean; save(SP_KEY, spProgress); $('#spPaste').value = '';
    renderSprites(); $('#spMsg').textContent = `Loaded progress for ${Object.keys(clean).length} Sprites.`;
  } catch { $('#spMsg').textContent = "That code didn't work. Copy the whole code, starting with JT1:"; }
});

// Views: #sprites shows the Sprite tracker, anything else the dashboard.
function route() {
  const view = location.hash === '#sprites' ? 'sprites' : 'home';
  $('#view-home').hidden = view !== 'home';
  $('#view-sprites').hidden = view !== 'sprites';
  document.querySelectorAll('.tabs a').forEach(a => { if (a.dataset.view === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  document.title = view === 'sprites' ? "Sprites · Javy's Tings" : "Javy's Tings";
  if (view === 'sprites') { try { renderSprites(); } catch (err) { console.error('Sprites tab failed:', err); } }
  else { try { layoutPanels(); layoutPanels(); } catch {} } // re-measure cards that were hidden
}
window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); });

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
route();
loadAll();  // route() runs before loadAll so a #sprites link opens straight on the tracker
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
