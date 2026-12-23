// Fetches every live feed and merges the results into data/events.json.
// Run by .github/workflows/update-data.yml every few hours; also runnable locally: node scripts/update-data.cjs
// Keeps about 6 months of past events, adds new ones, updates changed ones (times, scores), and only
// rewrites the file when something actually changed.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'data', 'events.json');
const HB = require(path.join(ROOT, 'sources.js'));

// Read the dashboard's config.js (it sets window.HB_CONFIG) to get the team filters.
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'), sandbox);
const C = sandbox.window.HB_CONFIG || {};

async function getJSON(url, ttl, extraHeaders) {
  const r = await fetch(url, { headers: { 'user-agent': 'personal-dashboard-data-job', accept: 'application/json', ...(extraHeaders || {}) }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) {
    let msg = 'HTTP ' + r.status;
    try { const j = await r.json(); if (j && j.error) msg += ': ' + j.error; } catch {}
    throw new Error(msg);
  }
  return r.json();
}

function readPrev() {
  try { return JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { return { events: [], sources: {} }; }
}

// Everything except timestamps, to tell whether anything really changed.
const contentOf = d => JSON.stringify({
  events: d.events.map(({ seen, ...e }) => e),
  sources: Object.fromEntries(Object.entries(d.sources).map(([k, v]) => [k, { news: v.news, ios: v.ios, team: v.team, player: v.player, history: v.history }])),
});

function write(d) {
  // One event per line keeps the file readable and the GitHub history easy to follow.
  const lines = d.events.map(e => '    ' + JSON.stringify(e)).join(',\n');
  const text = `{\n  "updated": ${JSON.stringify(d.updated)},\n  "sources": ${JSON.stringify(d.sources, null, 2).replace(/\n/g, '\n  ')},\n  "events": [\n${lines}\n  ]\n}\n`;
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, text);
}

(async () => {
  const now = new Date(), stamp = now.toISOString();
  const prev = readPrev();
  const ctx = { getJSON, F: C.filters || {}, now, player: C.fortnitePlayer || {}, fnKey: process.env.FORTNITE_API_KEY || '' };
  const sources = { ...(prev.sources || {}) };
  const fetched = [], ok = [];

  for (const [k, fn] of Object.entries(HB.sources)) {
    try {
      const res = await fn(ctx);
      (res.events || []).forEach(e => { e.seen = now.getTime(); fetched.push(e); });
      sources[k] = { updated: stamp, ok: true, ...(res.news ? { news: res.news } : {}), ...(res.ios !== undefined ? { ios: res.ios } : {}), ...(res.team ? { team: res.team } : {}), ...(res.player ? { player: res.player } : {}) };
      // Daily history of season totals, for a trend chart (one entry per day, about 4 months).
      if (res.player && res.player.season) {
        const day = stamp.slice(0, 10), h = (prev.sources?.[k]?.history || []).filter(x => x.day !== day);
        h.push({ day, wins: res.player.season.wins, kills: res.player.season.kills, matches: res.player.season.matches });
        sources[k].history = h.slice(-120);
      }
      ok.push(k);
      console.log(`ok    ${k}: ${(res.events || []).length} events`);
    } catch (err) {
      // Keep the last good data for this source; just record the failure.
      sources[k] = { ...(sources[k] || {}), ok: false, error: String(err.message || err), failedAt: stamp };
      console.log(`FAIL  ${k}: ${err.message || err}`);
    }
  }

  const events = HB.merge(prev.events || [], fetched, { now, removeMissing: ok.filter(k => k !== 'ufc') });
  const next = { updated: stamp, sources, events };

  if (prev.events && contentOf(next) === contentOf({ events: prev.events, sources: prev.sources || {} })) {
    console.log('No changes.');
    return;
  }
  write(next);
  console.log(`Saved ${events.length} events (${ok.length}/${Object.keys(HB.sources).length} feeds ok).`);
})().catch(err => { console.error(err); process.exit(1); });
