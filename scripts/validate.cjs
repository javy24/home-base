// Checks config.js and data/events.json before anything goes live.
// Run: node scripts/validate.cjs   (exit code 1 on any error; warnings don't fail)
// Used by CI on every push and by the scheduled refresher before it commits.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const HB = require(path.join(ROOT, 'sources.js'));
const errors = [], warnings = [];

// config.js
let C = {};
try {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'), sandbox, { filename: 'config.js' });
  C = sandbox.window.HB_CONFIG;
  if (!C || typeof C !== 'object') throw new Error('config.js must set window.HB_CONFIG');
} catch (err) {
  console.error('config.js could not be loaded:', err.message);
  process.exit(1);
}

const cats = C.categories || {};
if (!Object.keys(cats).length) errors.push('config: no categories');
for (const [k, c] of Object.entries(cats)) {
  if (!c || typeof c.name !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(c.color || '')) errors.push(`config: category "${k}" needs a name and a #rrggbb color`);
}
if (!cats.mine) errors.push('config: category "mine" is required (used for your own events)');
if (!Number.isFinite(C.daysAhead) || C.daysAhead < 1) errors.push('config: daysAhead must be a positive number');

const ids = new Set();
(C.events || []).forEach((e, i) => {
  const label = `event ${i + 1} (${e && e.title ? e.title : 'untitled'})`;
  const r = HB.checkEvent(e, cats);
  r.errors.forEach(m => errors.push(`${label}: ${m}`));
  r.warnings.forEach(m => warnings.push(`${label}: ${m}`));
  const key = e && `${e.cat}|${e.title}|${e.date}`;
  if (key && ids.has(key)) warnings.push(`${label}: duplicate of an earlier event`);
  ids.add(key);
});

// data/events.json (written by the GitHub job)
const dataFile = path.join(ROOT, 'data', 'events.json');
if (fs.existsSync(dataFile)) {
  try {
    const d = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
    if (!Array.isArray(d.events)) errors.push('data/events.json: events must be a list');
    else d.events.forEach((e, i) => {
      if (!e || !e.id || !e.cat || !e.title || isNaN(Date.parse(e.start))) errors.push(`data/events.json: event ${i + 1} is missing id, cat, title or a valid start`);
      if (e && e.url && !HB.safeUrl(e.url)) errors.push(`data/events.json: event ${i + 1} has an unsafe url`);
    });
    const dupes = (d.events || []).length - new Set((d.events || []).map(e => e && e.id)).size;
    if (dupes) errors.push(`data/events.json: ${dupes} duplicate event ids`);
    for (const [k, src] of Object.entries(d.sources || {})) {
      (src.news || []).forEach((item, i) => {
        if (item && item.url && !HB.safeUrl(item.url)) errors.push(`data/events.json: ${k} news ${i + 1} has an unsafe url`);
        if (item && item.image && !HB.safeUrl(item.image)) errors.push(`data/events.json: ${k} news ${i + 1} has an unsafe image`);
      });
    }
  } catch (err) { errors.push('data/events.json: not valid JSON (' + err.message + ')'); }
}

// data/tech.json (the Tech tab)
try { HB.checkTech(JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'tech.json'), 'utf8'))).forEach(m => errors.push('data/tech.json: ' + m)); }
catch (err) { errors.push('data/tech.json: ' + err.message); }

warnings.forEach(m => console.log('warning:', m));
if (errors.length) {
  errors.forEach(m => console.error('ERROR:', m));
  console.error(`\n${errors.length} error(s). Fix these before publishing.`);
  process.exit(1);
}
console.log(`OK: ${(C.events || []).length} hand-entered events and the saved data are valid.`);
