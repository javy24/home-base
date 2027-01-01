// The Tech tab: data/tech.json, rewritten once a day by a scheduled Claude task, plus what's trending on Hacker News.
(() => {
const A = window.HB_APP, HB = window.HB; if (!A) return;
const { $, esc, dayKey, fmtTime } = A, link = u => esc(HB.safeUrl(u));
let D = null, failed = false, last = 0;
const date = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const long = s => date(s).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }), short = s => date(s).toLocaleDateString([], { month: 'short', day: 'numeric' });
const story = (s, lead) => `<article class="card tk-s${lead ? ' lead' : ''}"><p class="tk-tag" data-tag="${esc(s.tag)}">${esc(s.tag)}</p><h2><a href="${link(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a></h2><p>${esc(s.summary)}</p>
  <p class="tk-src"><a href="${link(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.source)}</a>${s.also ? `<a href="${link(s.alsoUrl)}" target="_blank" rel="noopener noreferrer">${esc(s.also)}</a>` : ''}${s.date ? `<span>${esc(short(s.date))}</span>` : ''}</p></article>`;
function render() {
  if (location.hash !== '#tech') return;
  const box = $('#tkBody'), now = D?.days?.[0], hn = A.newsOf('tech');
  $('#tkDate').textContent = now ? `${long(now.date)} · updated ${dayKey(new Date(D.updated)) === dayKey(new Date()) ? fmtTime(new Date(D.updated)) : short(dayKey(new Date(D.updated)))}` : '';
  const html = (now ? `<div class="tk-grid">${now.stories.map((s, i) => story(s, !i)).join('')}</div>` : `<div class="card"><p class="empty">${failed ? "Couldn't load today's stories. Trending is below." : 'Loading…'}</p></div>`)
    + (D?.days?.length > 1 ? `<section class="card tk-old"><h2>Earlier this week</h2>${D.days.slice(1).map(d => `<h3>${esc(long(d.date))}</h3><ul>${d.stories.map(s => `<li><a href="${link(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a><small>${esc(s.source)}</small></li>`).join('')}</ul>`).join('')}</section>` : '')
    + (hn.length ? `<section class="card"><h2>Trending on Hacker News</h2><ul class="list news tech">${hn.slice(0, 12).map(A.hnItem).join('')}</ul></section>` : '');
  if (box.dataset.h !== html) { box.innerHTML = html; box.dataset.h = html; }
}
async function pull() {
  if (Date.now() - last < 10 * 6e4) return; last = Date.now();
  try { const r = await fetch('data/tech.json', { cache: 'no-cache' }); if (!r.ok) throw new Error('HTTP ' + r.status); const d = await r.json(); if (HB.checkTech(d).length) throw new Error('bad file'); D = d; failed = false; } catch (err) { failed = true; last = 0; }
  render();
}
A.onRender.push(render); addEventListener('hashchange', () => { render(); pull(); }); pull();
document.addEventListener('visibilitychange', () => { if (!document.hidden) pull(); });
setInterval(() => { if (!document.hidden) pull(); }, 15 * 6e4);
})();
