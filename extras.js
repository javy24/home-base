// Team records in the header, plus the numbered "Trying out" cards. Optional layer: if it fails, the rest still works.
// To drop a card: delete its <article> in index.html and its entry in CARDS below.
(() => {
const A = window.HB_APP, C = window.HB_CONFIG, HB = window.HB;
if (!A) return;
const { S, $, esc, load, save, fmtTime, fmtDay, dayKey } = A;
const DAY = 864e5, link = u => esc(HB.safeUrl(u));
const dark = matchMedia('(prefers-color-scheme: dark)');
const logo = (path, alt, cls = 'lg') => `<img class="${cls}" src="https://a.espncdn.com/combiner/i?img=/i/teamlogos/${esc(dark.matches ? path.replace('/500/', '/500-dark/') : path)}.png&amp;w=96&amp;h=96" alt="${esc(alt)}" data-alt="${esc(alt)}" width="96" height="96" loading="lazy">`;
// A logo that can't load turns into the team's letters.
document.addEventListener('error', e => { const i = e.target; if (i.tagName === 'IMG' && i.dataset.alt) i.replaceWith(Object.assign(document.createElement('span'), { className: 'lg-t', textContent: i.dataset.alt })); }, true);
const daysTo = d => Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / DAY);
const paint = (el, html) => { if (el && el.dataset.h !== html) { const open = !!el.querySelector('details[open]'); el.innerHTML = html; el.dataset.h = html; if (open) el.querySelector('details')?.setAttribute('open', ''); } };

/* ---------- data: live feed first, then the newest copy (this device's, or data/extras.json from the GitHub job) ---------- */
const X = {}, failed = {};
const GRIM = /kill|dead|death|die[sd]?\b|dying|murder|massacre|bomb|crash|attack|assassinat|execut|war\b|battle|invasion|invade|troops|army|explo[ds]|explosion|shoot|shot|gunm[ae]n|terror|genocide|disaster|earthquake|tsunami|fire\b|sinks?\b|sank|hostage|coup|slave|riot|victims?|injur|suicide|nazi/i; // keep 'On this day' light
const F = {
  ...HB.extras, // standings, team stats, injuries and rankings (sources.js)
  otd: { url: () => { const n = new Date(); return `https://en.wikipedia.org/api/rest_v1/feed/onthisday/selected/${String(n.getMonth() + 1).padStart(2, '0')}/${String(n.getDate()).padStart(2, '0')}`; }, min: 1440, slim: d => d.selected.filter(x => !GRIM.test(x.text)).map(x => ({ year: x.year, text: x.text, url: x.pages?.[0]?.content_urls?.desktop?.page || '' })) },
};
async function pull(k) {
  const f = F[k], url = typeof f.url === 'function' ? f.url() : f.url, key = 'hb:x:' + k, c = load(key, null);
  if (c && c.url === url && c.d && c.t >= (X[k]?.t || 0)) { X[k] = c; if (Date.now() - c.t < f.min * 6e4) return; }
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined }); if (!r.ok) throw new Error('HTTP ' + r.status);
    X[k] = { t: Date.now(), url, d: f.slim(await r.json()) }; save(key, X[k]); delete failed[k];
  } catch (err) { failed[k] = err.message || 'failed'; }
}
async function savedCopy() {
  try { const r = await fetch('data/extras.json', { cache: 'no-cache' }); if (!r.ok) return; const d = await r.json(); Object.keys(HB.extras).forEach(k => { if (d[k]?.d && d[k].t > (X[k]?.t || 0)) X[k] = d[k]; }); all(); } catch {}
}
async function pullAll() { await savedCopy(); await Promise.all(Object.keys(F).map(async k => { await pull(k); all(); })); }
const wait = k => `<p class="empty">${failed[k] ? "Couldn't load this right now. It tries again every few minutes." : 'Loading…'}</p>`;

/* ---------- team records in the header ---------- */
const TEAMS = [
  { cat: 'nba', abbr: 'OKC', name: 'Thunder', logo: 'nba/500-dark/okc', url: 'https://www.espn.com/nba/team/_/name/okc' },
  { cat: 'cfb', abbr: 'OKST', name: 'Oklahoma State', logo: 'ncaa/500-dark/197', url: 'https://www.espn.com/college-football/team/_/id/197' },
  { cat: 'mlb', abbr: 'BOS', name: 'Red Sox', logo: 'mlb/500-dark/bos', url: 'https://www.espn.com/mlb/team/_/name/bos' },
];
const okc = () => X.west?.d.find(t => t.id === '25');
const isGame = (e, t) => e.cat === t.cat && (e.teams || []).some(x => x.name.includes(t.name));
const sideOf = (e, t) => e.teams.find(x => x.name.includes(t.name));
function record(t, games) {
  if (t.cat === 'nba') { const r = okc()?.rec || S.snap.sources.nba?.team?.record; if (r) return r; }
  const g = t.cat === 'mlb' ? games.filter(HB.regularSeason) : games;
  const last = g.filter(e => e.state === 'post').sort((a, b) => b.start - a.start)[0], next = g.find(e => e.state !== 'post');
  return (last && sideOf(last, t).rec) || (next && sideOf(next, t).rec) || '';
}
function header() {
  const o = okc();
  if (o) { const n = o.seed, th = n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'; S.nbaLive = { record: o.rec, standing: `${n}${th} in ${o.conf}` }; }
  paint($('#recs'), TEAMS.map(t => {
    const games = S.events.filter(e => isGame(e, t)); if (!HB.inSeason(t.cat, games, Date.now())) return '';
    const live = games.find(e => e.state === 'in'), me = live && sideOf(live, t), op = live && live.teams.find(x => x !== me), rec = record(t, games);
    if (!rec && !live) return '';
    return `<a class="rec-p${live ? ' on' : ''}" data-team="${t.abbr}" href="${link(live?.url || t.url)}" target="_blank" rel="noopener" aria-label="${esc(live ? `${t.name} live: ${me.score} to ${op?.score}` : `${t.name} record ${rec}`)}">${logo(t.logo, t.abbr)}<b>${live ? `${esc(me.score || '0')}–${esc(op?.score || '0')}` : esc(rec)}</b></a>`;
  }).join(''));
}

/* ---------- the cards ---------- */
const thunderGames = () => S.events.filter(e => isGame(e, TEAMS[0])).sort((a, b) => a.start - b.start);
const more = (label, html) => `<details class="x-more"><summary>${label}</summary>${html}</details>`;
let poll = 0;
const CARDS = {
  count() {
    const up = S.events.filter(e => e.start > Date.now() && daysTo(e.start) > 0).sort((a, b) => a.start - b.start), pick = fn => up.find(fn);
    const list = [pick(e => e.cat === 'holiday'), pick(e => e.cat === 'ufc'), pick(e => e.cat === 'pogo' && /community day/i.test(e.title + e.sub)), pick(e => /^Fortnite update/.test(e.title)), pick(e => /Season \d+ ends/.test(e.title)), pick(e => e.title === 'MLB Opening Day')]
      .filter(e => e && (e.cat === 'holiday' || A.visible().includes(e))).sort((a, b) => a.start - b.start);
    return `<ul class="x-count">${list.map(e => { const n = daysTo(e.start); return `<li><b style="--c:${A.color(e.cat)}">${n}</b><div><span>${esc(e.title)}</span><small>${n === 1 ? 'day' : 'days'} · ${esc(fmtDay(e.start))}</small></div></li>`; }).join('')}</ul>`;
  },
  match() {
    const g = thunderGames().find(e => e.state !== 'post' && e.start > Date.now() - 5 * 36e5); if (!g) return '<p class="empty">No Thunder game on the schedule.</p>';
    if (!X.west) return wait('west');
    const o = X.west.d.find(t => g.teams.some(x => x.name === t.name) && t.id !== '25'), me = okc(); if (!o || !me) return '<p class="empty">Waiting on the next opponent.</p>';
    const home = sideOf(g, TEAMS[0]).home, w = r => { const [a, b] = r.split('-').map(Number); return a / (a + b || 1); };
    const rows = [['Record', 'rec', w], ['Scores', 'pf', Number], ['Allows', 'pa', x => -x], ['Margin', 'diff', Number], ['Last 10', 'l10', w], ['Streak', 'streak', x => (x[0] === 'W' ? 1 : -1) * +x.slice(1)]];
    return `<div class="x-vs">${[me, o].map(t => `<div>${logo('nba/500/' + t.abbr.toLowerCase(), t.abbr, 'lg big')}<b>${esc(t.short)}</b></div>`).join(`<p>${home ? 'vs' : 'at'}</p>`)}</div>
      <p class="x-when">${g.state === 'in' ? `<span class="live-dot">● Live</span> ${esc(g.score)}` : `${esc(fmtDay(g.start))}, ${esc(fmtTime(g.start))}`}</p>
      <table class="x-t x-tape"><thead class="sr"><tr><th>Thunder</th><th>Stat</th><th>${esc(o.short)}</th></tr></thead><tbody>${rows.map(([l, k, v]) => { const a = v(me[k]), b = v(o[k]); return `<tr><td class="${a > b ? 'top' : ''}">${esc(me[k])}</td><th scope="row">${l}</th><td class="${b > a ? 'top' : ''}">${esc(o[k])}</td></tr>`; }).join('')}</tbody></table>`;
  },
  season() {
    const g = thunderGames().filter(e => e.state === 'post').map(e => { const m = sideOf(e, TEAMS[0]), o = e.teams.find(x => x !== m); return { e, o, home: m.home, a: +m.score, b: +o.score, d: m.score - o.score }; }).filter(x => x.d);
    if (!g.length) return '<p class="empty">No games played yet.</p>';
    const W = 600, H = 210, mid = 105, max = Math.max(...g.map(x => Math.abs(x.d))), bw = W / g.length, k = 92 / max;
    const text = x => `${x.d > 0 ? 'Won' : 'Lost'} ${x.a}–${x.b} ${x.home ? 'vs' : 'at'} ${x.o.short}`, best = g.reduce((a, b) => b.d > a.d ? b : a), worst = g.reduce((a, b) => b.d < a.d ? b : a);
    return `<p class="x-key"><span><i class="kw"></i>Won by</span><span><i class="kl"></i>Lost by</span></p>
      <div class="x-chart"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Point margin in each of ${g.length} Thunder games. The full list is below."><line x1="0" x2="${W}" y1="${mid}" y2="${mid}"/>${g.map((x, i) => { const h = Math.max(3, Math.abs(x.d) * k); return `<rect class="${x.d > 0 ? 'kw' : 'kl'}" x="${(i * bw + bw * 0.14).toFixed(1)}" width="${(bw * 0.72).toFixed(1)}" y="${(x.d > 0 ? mid - h : mid).toFixed(1)}" height="${h.toFixed(1)}" rx="2"/>`; }).join('')}</svg>${g.map((x, i) => `<i class="hit" style="left:${100 * i / g.length}%;width:${100 / g.length}%" data-tip="${esc(`${fmtDay(x.e.start)}: ${text(x)}`)}"></i>`).join('')}</div>
      <p class="x-tip" id="seasonTip" data-rest="${esc(`Best: +${best.d} ${best.home ? 'vs' : 'at'} ${best.o.short}. Worst: ${worst.d} ${worst.home ? 'vs' : 'at'} ${worst.o.short}.`)}">${esc(`Best: +${best.d} ${best.home ? 'vs' : 'at'} ${best.o.short}. Worst: ${worst.d} ${worst.home ? 'vs' : 'at'} ${worst.o.short}.`)}</p>
      ${more(`All ${g.length} results`, `<ul class="x-res">${[...g].reverse().map(x => `<li><span class="wl wl-${x.d > 0 ? 'W' : 'L'} sm">${x.d > 0 ? 'W' : 'L'}</span><span>${x.a}–${x.b} ${x.home ? 'vs' : 'at'} ${esc(x.o.short)}</span><small>${esc(fmtDay(x.e.start))}</small></li>`).join('')}</ul>`)}`;
  },
  west() {
    if (!X.west) return wait('west'); const t = X.west.d.filter(x => /West/.test(x.conf)).sort((a, b) => a.seed - b.seed);
    return `<table class="x-t x-west"><thead><tr><th>#</th><th>Team</th><th>W-L</th><th>Behind</th><th>Streak</th></tr></thead><tbody>${t.map(x => `<tr class="${x.id === '25' ? 'me' : ''}${x.seed === 6 || x.seed === 10 ? ' cut' : ''}"><td>${x.seed}</td><th scope="row">${logo('nba/500/' + x.abbr.toLowerCase(), '', 'lg')}${esc(x.short)}</th><td>${esc(x.rec)}</td><td>${esc(x.gb)}</td><td>${esc(x.streak)}</td></tr>`).join('')}</tbody></table><p class="x-foot">Top 6 make the playoffs. 7 to 10 go to the play-in.</p>`;
  },
  hurt() {
    if (!X.roster) return wait('roster'); const l = X.roster.d;
    return l.length ? `<ul class="x-hurt">${l.map(p => `<li><div><b>${esc(p.name)}</b><small>${esc(p.pos)} · updated ${esc(fmtDay(new Date(p.date)))}</small></div><span class="${/out/i.test(p.status) ? 'out' : ''}">${esc(p.status)}</span></li>`).join('')}</ul>` : '<p class="empty">Nobody listed. Everyone is healthy.</p>';
  },
  nums() {
    if (!X.stats) return wait('stats'); const s = X.stats.d, o = okc() || {};
    return `<dl class="x-nums">${[['Points', s.avgPoints], ['Allowed', o.pa], ['Rebounds', s.avgRebounds], ['Assists', s.avgAssists], ['Steals', s.avgSteals], ['Blocks', s.avgBlocks], ['Shooting', s.fieldGoalPct && s.fieldGoalPct + '%'], ['From three', s.threePointPct && s.threePointPct + '%'], ['Free throws', s.freeThrowPct && s.freeThrowPct + '%'], ['At home', o.home], ['On the road', o.road], ['Last 10', o.l10]].filter(x => x[1]).map(([l, v]) => `<div><dt>${l}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl><p class="x-foot">Points through blocks are per game.</p>`;
  },
  rank() {
    if (!X.rank) return wait('rank'); const R = X.rank.d; if (!R.length) return '<p class="empty">No rankings out yet.</p>'; const r = R[poll] || R[0];
    const row = t => { const d = t.was ? t.was - t.n : 0; return `<li><b>${t.n}</b>${logo('ncaa/500/' + t.id, '', 'lg')}<span>${esc(t.team)}</span><small>${esc(t.rec)}</small><em class="${d > 0 ? 'up' : d < 0 ? 'dn' : ''}">${d > 0 ? `▲ ${d}` : d < 0 ? `▼ ${-d}` : '–'}</em></li>`; };
    return `<div class="x-tabs" role="group" aria-label="Which ranking">${R.map((x, i) => `<button type="button" data-poll="${i}" aria-pressed="${x === r}">${esc(x.name)}</button>`).join('')}</div><ol class="x-rank">${r.list.slice(0, 10).map(row).join('')}</ol>${more('11 to 25', `<ol class="x-rank">${r.list.slice(10).map(row).join('')}</ol>`)}<p class="x-foot">${esc(r.when)}</p>`;
  },
  radar() {
    const still = document.documentElement.classList.contains('still') || matchMedia('(prefers-reduced-motion: reduce)').matches, slot = Math.floor(Date.now() / 3e5);
    return `<a href="https://radar.weather.gov/station/KINX/standard" target="_blank" rel="noopener"><img class="x-radar" src="https://radar.weather.gov/ridge/standard/KINX_${still ? '0' : 'loop'}.gif?t=${slot}" alt="Weather radar around Tulsa" width="600" height="550" loading="lazy"></a><p class="x-foot">National Weather Service, Tulsa radar. Refreshes every 5 minutes.</p>`;
  },
  sun() {
    if (!A.sunAt) return '<p class="empty">Not available.</p>';
    const d0 = new Date().setHours(0, 0, 0, 0), alt = ms => A.sunAt(ms).alt + 0.833;
    const times = base => { let r = 0, s = 0; for (let m = 0; m < 1440; m++) { const a = alt(base + m * 6e4), b = alt(base + (m + 1) * 6e4); if (a < 0 && b >= 0) r = base + (m + 1) * 6e4; if (a >= 0 && b < 0) s = base + (m + 1) * 6e4; } return { r, s, len: s - r }; };
    const t = times(d0), y = times(d0 - DAY), diff = Math.round((t.len - y.len) / 6e4), now = Date.now(), p = Math.min(1, Math.max(0, (now - t.r) / t.len)), up = now > t.r && now < t.s;
    const full = HB.nextFullMoon(now), len = `${Math.floor(t.len / 36e5)}h ${Math.round(t.len % 36e5 / 6e4)}m`, x = 20 + 260 * p, yy = 100 - 84 * Math.sin(Math.PI * p);
    return `<svg class="x-sun" viewBox="0 0 300 112" aria-hidden="true"><path d="M20 100 ${Array.from({ length: 41 }, (_, i) => `L${20 + 6.5 * i} ${(100 - 84 * Math.sin(Math.PI * i / 40)).toFixed(1)}`).join(' ')}"/><line x1="4" x2="296" y1="100" y2="100"/>${up ? `<circle cx="${x.toFixed(1)}" cy="${yy.toFixed(1)}" r="9"/>` : ''}</svg>
      <div class="x-rise"><p><small>Sunrise</small><b>${esc(fmtTime(new Date(t.r)))}</b></p><p><small>Daylight</small><b>${len}</b></p><p><small>Sunset</small><b>${esc(fmtTime(new Date(t.s)))}</b></p></div>
      <p class="x-foot">${diff ? `About ${Math.abs(diff)} minute${Math.abs(diff) === 1 ? '' : 's'} ${diff > 0 ? 'more' : 'less'} daylight than yesterday. ` : ''}Next full moon: ${esc(fmtDay(new Date(full)))}.</p>`;
  },
  weekend() {
    const n = new Date(), dow = n.getDay(), fri = new Date(n); fri.setHours(0, 0, 0, 0); fri.setDate(n.getDate() + (dow === 0 ? -2 : dow === 6 ? -1 : 5 - dow));
    const days = [0, 1, 2].map(i => { const d = new Date(fri); d.setDate(fri.getDate() + i); return d; }).filter(d => dayKey(d) >= dayKey(n));
    return days.map(d => { const ev = A.visible().filter(e => dayKey(e.start) === dayKey(d)).sort((a, b) => (A.favOf(b) - A.favOf(a)) || (a.start - b.start)), top = ev.slice(0, 4).sort((a, b) => a.start - b.start);
      return `<p class="sub">${esc(fmtDay(d))}</p>${top.length ? `<ul class="x-day">${top.map(e => `<li><i style="background:${A.color(e.cat)}"></i><span>${A.favOf(e) ? '★ ' : ''}${esc(e.title)}</span><small>${A.isAllDay(e) ? 'All day' : esc(fmtTime(e.start))}</small></li>`).join('')}</ul>` : '<p class="empty">Nothing yet.</p>'}${ev.length > 4 ? `<p class="x-foot">and ${ev.length - 4} more</p>` : ''}`; }).join('');
  },
  fort() {
    const a = S.events.find(e => /^Season launch/.test(e.title)), b = S.events.find(e => /Season \d+ ends/.test(e.title)); if (!a || !b) return '<p class="empty">No season dates confirmed yet.</p>';
    const pc = Math.round(100 * Math.min(1, Math.max(0, (Date.now() - a.start) / (b.start - a.start)))), left = daysTo(b.start), next = S.events.filter(e => e.cat === 'fortnite' && e.start > Date.now() && e !== b).sort((x, y) => x.start - y.start)[0];
    return `<p class="x-big">${left > 0 ? `${left} <small>days left</small>` : 'Season over'}</p><div class="x-bar" role="progressbar" aria-valuenow="${pc}" aria-valuemin="0" aria-valuemax="100" aria-label="Season progress"><i style="width:${pc}%"></i></div><p class="x-ends"><span>${esc(fmtDay(a.start))}</span><span>${pc}% done</span><span>${esc(fmtDay(b.start))}</span></p>${next ? `<p class="x-foot">Next: ${esc(next.title)}, ${esc(fmtDay(next.start))}</p>` : ''}`;
  },
  otd() {
    if (!X.otd) return wait('otd');
    return `${X.otd.d.length ? '' : '<p class="empty">Nothing cheerful today.</p>'}<ul class="x-otd">${[...X.otd.d].sort((a, b) => b.year - a.year).slice(0, 4).map(x => `<li><b>${esc(x.year)}</b><span>${esc(x.text)}${x.url ? ` <a href="${link(x.url)}" target="_blank" rel="noopener" aria-label="Read more about ${esc(x.year)}">Read</a>` : ''}</span></li>`).join('')}</ul><p class="x-foot">From Wikipedia</p>`;
  },
  links: () => `<ul class="x-links">${[['Fortnite item shop', 'https://www.fortnite.com/item-shop', 'fortnite'], ['Thunder', 'https://www.nba.com/thunder', 'nba'], ['Red Sox', 'https://www.mlb.com/redsox', 'mlb'], ['OSU Athletics', 'https://okstate.com', 'cfb'], ['UFC', 'https://www.ufc.com/events', 'ufc'], ['Pokémon GO', 'https://pokemongo.com', 'pogo'], ['Apple news', 'https://www.apple.com/newsroom/', 'tech']].map(([l, u, c]) => `<li><a href="${u}" target="_blank" rel="noopener"><i style="background:${A.color(c)}"></i>${l}</a></li>`).join('')}</ul>`,
};
const cards = [...document.querySelectorAll('[data-x]')];
let lastLay = '';
function layout() {
  const box = $('#xCols'); if (!box || !box.clientWidth) return;
  const list = cards.filter(c => c.closest('#xCols') && !c.hidden), n = Math.max(1, Math.min(3, Math.floor((box.clientWidth + 22) / 350))), sig = n + '|' + list.map(c => c.dataset.x + Math.round(c.offsetHeight / 8)).join();
  if (sig === lastLay) return;
  const h = new Array(n).fill(0), cols = h.map(() => Object.assign(document.createElement('div'), { className: 'pcol' })), hs = list.map(c => c.offsetHeight);
  list.forEach((c, k) => { const i = h.indexOf(Math.min(...h)); cols[i].append(c); h[i] += hs[k] + 22; });
  cards.filter(c => c.hidden && c.closest('#xCols')).forEach(c => cols[0].append(c));
  box.replaceChildren(...cols); lastLay = n + '|' + list.map(c => c.dataset.x + Math.round(c.offsetHeight / 8)).join();
}
const on = c => !c.dataset.cat || A.visible().some(e => e.cat === c.dataset.cat) || !S.events.some(e => e.cat === c.dataset.cat);
function all() {
  try { header(); } catch (err) { console.error('Team records failed:', err); }
  cards.forEach(c => { c.hidden = !on(c); try { paint(c.querySelector('.x-body'), CARDS[c.dataset.x]()); } catch (err) { console.error(`Card ${c.dataset.x} failed:`, err); paint(c.querySelector('.x-body'), '<p class="empty">This card hit an error. The rest of the page is fine.</p>'); } });
  layout();
}
$('#view-home').addEventListener('click', e => { const b = e.target.closest('[data-poll]'); if (b) { poll = +b.dataset.poll; all(); document.querySelector(`[data-poll="${poll}"]`)?.focus(); } });
$('#view-home').addEventListener('pointerover', e => { const t = $('#seasonTip'); if (t) t.textContent = e.target.dataset?.tip || t.dataset.rest; });
A.onRender.push(all); all(); pullAll(); dark.addEventListener('change', all);
new ResizeObserver(layout).observe($('#xCols') || document.body);
setInterval(() => { if (!document.hidden) pullAll(); }, 5 * 6e4);
document.addEventListener('visibilitychange', () => { if (!document.hidden) pullAll(); });
})();
