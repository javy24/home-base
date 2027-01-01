// Team records in the header, plus the standings, matchup, season and countdown cards. Optional layer: if it fails, the rest still works.
// To drop a card: delete its <article> in index.html and its entry in CARDS below.
(() => {
const A = window.HB_APP, C = window.HB_CONFIG, HB = window.HB;
if (!A) return;
const { S, $, esc, load, save, fmtTime, fmtDay, dayKey } = A;
const DAY = 864e5, link = u => esc(HB.safeUrl(u)), n = v => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const dark = matchMedia('(prefers-color-scheme: dark)');
const logo = (path, alt, cls = 'lg') => `<img class="${cls}" src="https://a.espncdn.com/combiner/i?img=/i/teamlogos/${esc(dark.matches ? path.replace('/500/', '/500-dark/') : path)}.png&amp;w=96&amp;h=96" alt="${esc(alt)}" data-alt="${esc(alt)}" width="96" height="96" loading="lazy">`;
// A logo that can't load turns into the team's letters.
document.addEventListener('error', e => { const i = e.target; if (i.tagName === 'IMG' && i.dataset.alt) i.replaceWith(Object.assign(document.createElement('span'), { className: 'lg-t', textContent: i.dataset.alt })); }, true);
const daysTo = d => Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / DAY);
const paint = (el, html) => { if (el && el.dataset.h !== html) { const open = !!el.querySelector('details[open]'); el.innerHTML = html; el.dataset.h = html; if (open) el.querySelector('details')?.setAttribute('open', ''); } };

/* ---------- data: live feed first, then the newest copy (this device's, or data/extras.json from the GitHub job) ---------- */
const X = {}, failed = {};
const F = {
  ...HB.extras, // standings and rankings (sources.js)
};
async function pull(k) {
  const f = F[k], url = f.url, key = 'hb:x:' + k, c = load(key, null);
  if (c && c.url === url && c.d && c.t >= (X[k]?.t || 0)) { X[k] = c; if (Date.now() - c.t < f.min * 6e4) return; }
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined }); if (!r.ok) throw new Error('HTTP ' + r.status);
    X[k] = { t: Date.now(), url, d: f.slim(await r.json()) }; save(key, X[k]); delete failed[k];
  } catch (err) { failed[k] = err.message || 'failed'; }
}
async function savedCopy() {
  try { const r = await fetch('data/extras.json', { cache: 'no-cache' }); if (!r.ok) return; const d = await r.json(); Object.keys(HB.extras).forEach(k => { if (d[k]?.d && d[k].t > (X[k]?.t || 0)) X[k] = d[k]; }); all(); } catch {}
}
async function pullAll() { await savedCopy(); await Promise.all(Object.keys(F).map(k => pull(k))); all(); }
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
    const live = games.find(e => e.state === 'in' && Date.now() - (e.seen || 0) < 15 * 6e4 && sideOf(e, t).score !== ''), me = live && sideOf(live, t), op = live && live.teams.find(x => x !== me), rec = record(t, games);
    if (!rec) return '';
    const sc = live ? `${me.score}–${op?.score || 0}` : '';
    return `<a class="rec-p" data-team="${esc(t.abbr)}" href="${link(live?.url || t.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(`${t.name} record ${rec}${live ? `, live now ${me.score} to ${op?.score}` : ''}`)}">${logo(t.logo, t.abbr)}<b>${esc(rec)}</b>${sc ? `<span class="rec-l">${esc(sc)}</span>` : ''}</a>`;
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
    return `<div class="x-vs">${[me, o].map(t => `<div>${logo('nba/500/' + String(t.abbr || '').toLowerCase(), t.abbr, 'lg big')}<b>${esc(t.short)}</b></div>`).join(`<p>${home ? 'vs' : 'at'}</p>`)}</div>
      <p class="x-when">${g.state === 'in' ? `<span class="live-dot">● Live</span> ${esc(g.score)}` : `${esc(fmtDay(g.start))}, ${esc(fmtTime(g.start))}`}</p>
      <table class="x-t x-tape"><thead class="sr"><tr><th>Thunder</th><th>Stat</th><th>${esc(o.short)}</th></tr></thead><tbody>${rows.map(([l, k, v]) => { const a = v(me[k]), b = v(o[k]); return `<tr><td class="${a > b ? 'top' : ''}">${esc(me[k])}</td><th scope="row">${l}</th><td class="${b > a ? 'top' : ''}">${esc(o[k])}</td></tr>`; }).join('')}</tbody></table>`;
  },
  west() {
    if (!X.west) return wait('west'); const t = X.west.d.filter(x => /West/.test(x.conf)).sort((a, b) => a.seed - b.seed);
    return `<table class="x-t x-west"><thead><tr><th>#</th><th>Team</th><th>W-L</th><th>Behind</th><th>Streak</th></tr></thead><tbody>${t.map(x => `<tr class="${x.id === '25' ? 'me' : ''}${n(x.seed) === 6 || n(x.seed) === 10 ? ' cut' : ''}"><td>${n(x.seed)}</td><th scope="row">${logo('nba/500/' + String(x.abbr || '').toLowerCase(), '', 'lg')}${esc(x.short)}</th><td>${esc(x.rec)}</td><td>${esc(x.gb)}</td><td>${esc(x.streak)}</td></tr>`).join('')}</tbody></table><p class="x-foot">Top 6 make the playoffs. 7 to 10 go to the play-in.</p>`;
  },
  aleast() {
    if (!X.aleast) return wait('aleast');
    return `<table class="x-t x-west"><thead><tr><th>#</th><th>Team</th><th>W-L</th><th>Behind</th><th>Streak</th></tr></thead><tbody>${X.aleast.d.map((x, i) => `<tr class="${x.id === '2' ? 'me' : ''}"><td>${i + 1}</td><th scope="row">${logo('mlb/500/' + String(x.abbr || '').toLowerCase(), '', 'lg')}${esc(x.short)}</th><td>${esc(x.rec)}</td><td>${esc(x.gb)}</td><td>${esc(x.streak)}</td></tr>`).join('')}</tbody></table>`;
  },
  rank() {
    if (!X.rank) return wait('rank'); const R = X.rank.d; if (!R.length) return '<p class="empty">No rankings out yet.</p>'; const r = R[poll] || R[0];
    const row = t => { const d = t.was ? n(t.was) - n(t.n) : 0; return `<li><b>${n(t.n)}</b>${logo('ncaa/500/' + n(t.id), '', 'lg')}<span>${esc(t.team)}</span><small>${esc(t.rec)}</small><em class="${d > 0 ? 'up' : d < 0 ? 'dn' : ''}">${d > 0 ? `▲ ${d}` : d < 0 ? `▼ ${-d}` : '–'}</em></li>`; };
    return `<div class="x-tabs" role="group" aria-label="Which ranking">${R.map((x, i) => `<button type="button" data-poll="${i}" aria-pressed="${x === r}">${esc(x.name)}</button>`).join('')}</div><ol class="x-rank">${r.list.slice(0, 10).map(row).join('')}</ol>${more('11 to 25', `<ol class="x-rank">${(r.list || []).slice(10).map(row).join('')}</ol>`)}<p class="x-foot">${esc(r.when)}</p>`;
  },
  fort() {
    const fn = S.events.filter(e => e.cat === 'fortnite'), a = fn.filter(e => /Season \d+ begins/.test(e.title) && e.start <= Date.now()).pop(), b = a && fn.find(e => /Season \d+ ends/.test(e.title) && e.start > a.start); if (!a || !b) return '<p class="empty">No season dates confirmed yet.</p>';
    const pc = Math.round(100 * Math.min(1, Math.max(0, (Date.now() - a.start) / (b.start - a.start)))), left = daysTo(b.start), next = S.events.filter(e => e.cat === 'fortnite' && e.start > Date.now() && e !== b).sort((x, y) => x.start - y.start)[0];
    return `<p class="x-big">${left > 0 ? `${left} <small>days left</small>` : 'Season over'}</p><div class="x-bar" role="progressbar" aria-valuenow="${pc}" aria-valuemin="0" aria-valuemax="100" aria-label="Season progress"><i style="width:${pc}%"></i></div><p class="x-ends"><span>${esc(fmtDay(a.start))}</span><span>${pc}% done</span><span>${esc(fmtDay(b.start))}</span></p>${next ? `<p class="x-foot">Next: ${esc(next.title)}, ${esc(fmtDay(next.start))}</p>` : ''}`;
  },
};
const cards = [...document.querySelectorAll('[data-x]')];
// Seasonal cards: the top 25 leaves after the college season, AL East shows during the Red Sox regular season.
const SEASON = { rank: () => HB.collegeOn(S.events.filter(e => e.cat === 'cfb'), Date.now()), aleast: () => HB.inSeason('mlb', S.events.filter(e => isGame(e, TEAMS[2])), Date.now()) };
const on = c => !c.dataset.cat || A.visible().some(e => e.cat === c.dataset.cat) || !S.events.some(e => e.cat === c.dataset.cat);
function all() {
  try { header(); } catch (err) { console.error('Team records failed:', err); }
  cards.forEach(c => { c.hidden = !on(c) || (SEASON[c.dataset.x] && !SEASON[c.dataset.x]()); try { paint(c.querySelector('.x-body'), CARDS[c.dataset.x]()); } catch (err) { console.error(`Card ${c.dataset.x} failed:`, err); paint(c.querySelector('.x-body'), '<p class="empty">This card hit an error. The rest of the page is fine.</p>'); } });
  A.layoutPanels();
}
$('#view-home').addEventListener('click', e => { const b = e.target.closest('[data-poll]'); if (b) { poll = +b.dataset.poll; all(); document.querySelector(`[data-poll="${poll}"]`)?.focus(); } });
A.onRender.push(all); all(); pullAll(); dark.addEventListener('change', all);
setInterval(() => { if (!document.hidden) pullAll(); }, 5 * 6e4);
document.addEventListener('visibilitychange', () => { if (!document.hidden) pullAll(); });
})();
