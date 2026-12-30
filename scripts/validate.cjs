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

// Sprite variant types and the variants each Sprite lists
const variantNames = new Set();
(C.spriteVariants || []).forEach((v, i) => {
  if (!v || typeof v.name !== 'string' || !v.name.trim()) errors.push(`spriteVariants ${i + 1}: missing name`);
  else variantNames.add(v.name);
  if (v && (typeof v.since !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v.since))) errors.push(`spriteVariants ${i + 1}: since must be YYYY-MM-DD`);
  if (v && v.url !== undefined && !HB.safeUrl(v.url)) errors.push(`spriteVariants ${i + 1}: url must start with http(s)://`);
});
const spriteNames = new Map();
(C.events || []).filter(e => e && e.kind === 'sprites' && Array.isArray(e.sprites)).forEach(e => e.sprites.forEach(sp => {
  if (!sp) return;
  if (sp.variants !== undefined && (!Array.isArray(sp.variants) || sp.variants.some(v => !variantNames.has(v))))
    errors.push(`Sprite ${sp.name}: variants must be names from spriteVariants (${[...variantNames].join(', ')})`);
  if (spriteNames.has(sp.name) && sp.status !== 'returning') warnings.push(`Sprite ${sp.name} is listed twice; later listings should be status 'returning'`);
  spriteNames.set(sp.name, true);
}));

// data/events.json (written by the GitHub job)
const dataFile = path.join(ROOT, 'data', 'events.json');
if (fs.existsSync(dataFile)) {
  try {
    const d = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
    if (!Array.isArray(d.events)) errors.push('data/events.json: events must be a list');
    else d.events.forEach((e, i) => {
      if (!e || !e.id || !e.cat || !e.title || isNaN(Date.parse(e.start))) errors.push(`data/events.json: event ${i + 1} is missing id, cat, title or a valid start`);
    });
    const dupes = (d.events || []).length - new Set((d.events || []).map(e => e && e.id)).size;
    if (dupes) errors.push(`data/events.json: ${dupes} duplicate event ids`);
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
