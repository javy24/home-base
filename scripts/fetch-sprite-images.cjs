// Downloads official Fortnite Sprite art for every Sprite in config.js into assets/sprites/.
// Source: the Fortnite Wiki's file API (fortnite.fandom.com), which hosts Epic's in-game icons.
// Run by .github/workflows/sprite-images.yml (the GitHub runner has full internet access).
// Writes assets/sprites/manifest.json with the chosen file, its source page and the other candidates,
// so every pick can be reviewed. Use config.js spriteImageOverrides { 'Sprite name': 'File:Exact title.png' } to fix a pick.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'assets', 'sprites');
const API = 'https://fortnite.fandom.com/api.php';
const UA = 'personal-dashboard-image-fetch/1.0 (non-commercial fan dashboard)';

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8'), sandbox);
const C = sandbox.window.HB_CONFIG;
const overrides = C.spriteImageOverrides || {};
const names = [...new Set((C.events || []).filter(e => e.kind === 'sprites' && Array.isArray(e.sprites)).flatMap(e => e.sprites.map(s => s.name)))];
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function api(params) {
  const url = API + '?' + new URLSearchParams({ format: 'json', ...params });
  const r = await fetch(url, { headers: { 'user-agent': UA } });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  return r.json();
}
async function search(q) {
  const d = await api({ action: 'query', list: 'search', srnamespace: '6', srsearch: q, srlimit: '20' });
  return (d.query?.search || []).map(x => x.title);
}
async function info(titles) {
  if (!titles.length) return [];
  const d = await api({ action: 'query', titles: titles.slice(0, 50).join('|'), prop: 'imageinfo', iiprop: 'url|size|mime' });
  return Object.values(d.query?.pages || {}).filter(p => p.imageinfo).map(p => ({ title: p.title, ...p.imageinfo[0] }));
}
// Higher is better: name match, "Sprite" in the title, a square-ish PNG icon; avoid variant art for the base image.
function score(c, name, want) {
  const t = c.title.toLowerCase(), n = name.toLowerCase();
  let s = 0;
  if (!t.includes(n)) return -100;
  if (/sprite/.test(t)) s += 30;
  if (/icon/.test(t)) s += 10;
  if (/\.png$/.test(t)) s += 8;
  if (c.width && c.height) s += Math.abs(c.width - c.height) / Math.max(c.width, c.height) < 0.2 ? 10 : 0;
  if (c.width >= 256) s += 5;
  const isInf = /infinite/.test(t);
  if (want === 'Infinite') s += isInf ? 40 : -40; else if (isInf) s -= 40;
  if (/(gem|holo|quack|gold|cube|frozen|shadow)/.test(t) && want === 'Standard') s -= 25;
  if (/(skin|outfit|banner|loading|map|location|shrine)/.test(t)) s -= 30;
  return s;
}
async function download(url, file) {
  const r = await fetch(url, { headers: { 'user-agent': UA } });
  if (!r.ok) throw new Error(`HTTP ${r.status} downloading ${url}`);
  const buf = Buffer.from(await r.arrayBuffer());
  fs.writeFileSync(path.join(OUT, file), buf);
  return buf.length;
}

async function prefix(p) {
  const d = await api({ action: 'query', list: 'allimages', aiprefix: p, ailimit: '50' });
  return (d.query?.allimages || []).map(x => 'File:' + x.name.replace(/_/g, ' '));
}
const VARIANT_PREFIX = /^File:(Galaxy|Gummy|Gold|Holofoil|Quack|Cube|Gem|Frozen|Shadow|Infinite) /i;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  // Only replace images this job made last time (listed in its manifest); hand-checked variant art (variants.json) stays.
  try {
    const old = JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8'));
    Object.values(old.sprites || {}).forEach(e => Object.values(e.forms || {}).forEach(f => { if (f && /^[a-z0-9-]+\.(png|jpe?g|webp)$/.test(f.file || '')) { try { fs.unlinkSync(path.join(OUT, f.file)); } catch {} } }));
  } catch {}
  const manifest = { source: 'Fortnite Wiki (fortnite.fandom.com), Epic Games in-game art', fetched: new Date().toISOString(), sprites: {} };
  for (const name of names) {
    const entry = { name, forms: {}, available: [] };
    try {
      // Everything the wiki has that starts with the Sprite's name, or a variant prefix + name.
      const pre = [...new Set([...(await prefix(`${name} Sprite`)), ...(await prefix(`Infinite ${name}`))])];
      // For review: anything at all starting with the name, and full-text hits mentioning it with "Sprite".
      entry.wide = [...new Set([...(await prefix(name)), ...(await search(`"${name}" Sprite`))])].filter(t => t.toLowerCase().includes(name.toLowerCase())).slice(0, 40);
      entry.available = pre;
      for (const want of ['Standard', 'Infinite']) {
        const forced = overrides[want === 'Standard' ? name : `${name} (${want})`];
        const exact = want === 'Standard' ? `File:${name} Sprite - Item - Fortnite.png` : `File:Infinite ${name} Sprite - Item - Fortnite.png`;
        const titles = forced ? [forced] : [exact, ...pre.filter(t => / - Item - /.test(t) && (want === 'Standard' ? !VARIANT_PREFIX.test(t) : /^File:Infinite /i.test(t)))];
        const found = (await info([...new Set(titles)])).filter(c => /image\/(png|webp|jpeg)/.test(c.mime || ''));
        const pick = found.find(c => c.title === (forced || exact)) || found[0];
        if (!pick) { console.log(`none  ${name} [${want}]`); continue; }
        const ext = (pick.mime || 'image/png').split('/')[1].replace('jpeg', 'jpg');
        const file = `${slug(name)}${want === 'Standard' ? '' : '-' + slug(want)}.${ext}`;
        const bytes = await download(pick.url, file);
        entry.forms[want] = { file, title: pick.title, page: pick.descriptionurl, width: pick.width, height: pick.height, bytes };
        console.log(`ok    ${name} [${want}] <- ${pick.title} (${pick.width}x${pick.height})`);
      }
    } catch (err) { console.log(`FAIL  ${name}: ${err.message}`); entry.error = String(err.message); }
    manifest.sprites[name] = entry;
  }
  // Second wiki (fortnite.weirdgloop.org): download every candidate for Sprites without art into assets/sprites/review/
  // (not used by the site). Each candidate is checked by eye before it's added to variants.json.
  const GLOOP = 'https://fortnite.weirdgloop.org/api.php';
  const REVIEW = path.join(OUT, 'review');
  fs.mkdirSync(REVIEW, { recursive: true });
  manifest.review = {};
  let curated = {}; try { curated = JSON.parse(fs.readFileSync(path.join(OUT, 'variants.json'), 'utf8')).sprites || {}; } catch {}
  const isNew = n => (C.events || []).some(e => e.kind === 'sprites' && (e.sprites || []).some(x => x.name === n && x.status === 'new'));
  const missing = names.filter(n => isNew(n) ? ['Standard', 'Infinite', 'Frozen'].some(f => !(curated[n] && curated[n][f])) : !(manifest.sprites[n] && manifest.sprites[n].forms && manifest.sprites[n].forms.Standard));
  for (const name of missing) {
    try {
      const q = async params => { const r = await fetch(GLOOP + '?' + new URLSearchParams({ format: 'json', ...params }), { headers: { 'user-agent': UA } }); return r.ok ? r.json() : {}; };
      const files = new Set();
      for (const p of [name, `${name} Sprite`, `Infinite ${name}`, `Frozen ${name}`, `${name} (`]) {
        const d = await q({ action: 'query', list: 'allimages', aiprefix: p, ailimit: '50' });
        (d.query?.allimages || []).forEach(x => files.add('File:' + x.name.replace(/_/g, ' ')));
      }
      const s2 = await q({ action: 'query', list: 'search', srnamespace: '6', srsearch: `${name} Sprite`, srlimit: '30' });
      (s2.query?.search || []).forEach(x => files.add(x.title));
      // Exact item file names first (Standard, Infinite, Frozen, Out of Time), so unrelated items can't crowd them out.
      const exact = ['', 'Infinite ', 'Frozen '].map(p => `File:${p}${name} - Item - Fortnite.png`).concat(name === 'Nox' ? ['File:Nox (Out of Time) - Item - Fortnite.png'] : []);
      const titles = [...new Set([...exact, ...[...files].filter(t => t.toLowerCase().includes(name.toLowerCase()) && /\.(png|webp|jpe?g)$/i.test(t))])].slice(0, 25);
      const got = [];
      for (let i = 0; i < titles.length; i += 20) {
        const d = await q({ action: 'query', titles: titles.slice(i, i + 20).join('|'), prop: 'imageinfo', iiprop: 'url|size|mime' });
        for (const pg of Object.values(d.query?.pages || {})) {
          const ii = pg.imageinfo && pg.imageinfo[0]; if (!ii) continue;
          const file = `${slug(name)}--${slug(pg.title.replace(/^File:/, '')).slice(0, 70)}.${(ii.mime || 'image/png').split('/')[1].replace('jpeg', 'jpg')}`;
          const r = await fetch(ii.url, { headers: { 'user-agent': UA } });
          if (r.ok) { fs.writeFileSync(path.join(REVIEW, file), Buffer.from(await r.arrayBuffer())); got.push({ file, title: pg.title, page: ii.descriptionurl, width: ii.width, height: ii.height }); }
        }
      }
      manifest.review[name] = got;
      console.log(`gloop ${name}: ${got.length} candidate images`);
    } catch (err) { manifest.review[name] = { error: String(err.message) }; console.log(`gloop FAIL ${name}: ${err.message}`); }
  }

  // SpriteCatch: Burdie's page shows its Infinite form, which neither wiki has yet. Save its Burdie images for review.
  try {
    const page = 'https://spritecatch.com/sprites/burdie/';
    const html = await (await fetch(page, { headers: { 'user-agent': UA, accept: 'text/html' } })).text();
    const srcs = [...new Set([...html.matchAll(/(?:src|srcset|data-src)="([^"]+)"/gi)].flatMap(m => m[1].split(',').map(x => x.trim().split(' ')[0])).filter(u => /burdie/i.test(u) && /\.(png|webp|jpe?g)(\?|$)/i.test(u)))];
    manifest.spritecatch = [];
    for (const u of srcs.slice(0, 12)) {
      const url = new URL(u, page).href, r = await fetch(url, { headers: { 'user-agent': UA } });
      if (!r.ok) continue;
      const file = 'burdie--spritecatch-' + slug(url.split('/').pop().split('?')[0]).slice(0, 60) + '.' + ((r.headers.get('content-type') || 'image/png').split('/')[1] || 'png').replace('jpeg', 'jpg');
      fs.writeFileSync(path.join(REVIEW, file), Buffer.from(await r.arrayBuffer()));
      manifest.spritecatch.push({ url, file });
    }
    console.log(`scatch burdie: ${manifest.spritecatch.length} images from ${srcs.length} found`);
  } catch (err) { console.log(`scatch FAIL: ${err.message}`); }

  // Epic's own update notes: list every image with the text around it, for Sprites the wiki doesn't have yet.
  const notes = [...new Set((C.events || []).filter(e => e.kind === 'sprites' && e.url).map(e => e.url))];
  manifest.epic = [];
  for (const url of notes) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html' } });
      const html = await r.text();
      const imgs = [...html.matchAll(/<img[^>]+src="([^"]+)"[^>]*>/gi)].map(m => {
        const at = m.index, alt = (m[0].match(/alt="([^"]*)"/i) || [])[1] || '';
        const text = html.slice(Math.max(0, at - 600), at + 600).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
        return { src: m[1], alt, near: names.filter(n => new RegExp('\\b' + n + '\\b', 'i').test(text)), text: text.slice(300, 900) };
      });
      manifest.epic.push({ url, status: r.status, bytes: html.length, images: imgs.length, withSprites: imgs.filter(i => i.near.length) });
      console.log(`epic  ${url}: HTTP ${r.status}, ${imgs.length} images, ${imgs.filter(i => i.near.length).length} near Sprite names`);
    } catch (err) { manifest.epic.push({ url, error: String(err.message) }); console.log(`epic  FAIL ${url}: ${err.message}`); }
  }
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
})().catch(err => { console.error(err); process.exit(1); });
