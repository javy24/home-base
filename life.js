// The "alive" layer: Tulsa sky, weather, Sprite sidekick, daily picks and mouse effects.
// Everything here is optional: if any part fails, the calendar and cards in app.js still work.
(() => {
const A = window.HB_APP, C = window.HB_CONFIG;
if (!A) return;
const { S, $, esc, load, save, fmtTime, fmtDay, dayKey } = A;
const PLACE = C.weather || { name: 'Tulsa', lat: 36.154, lon: -95.9928 };
const rmq = matchMedia('(prefers-reduced-motion: reduce)'), fine = matchMedia('(hover: hover) and (pointer: fine)');
let animOn = load('hb:anim', true) !== false;
const moving = () => animOn && !rmq.matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const guard = (name, fn) => { try { return fn(); } catch (err) { console.error(`${name} failed:`, err); } };

/* ---------- weather (National Weather Service, api.weather.gov) ---------- */
let WX = load('hb:wx', null), wxErr = '';
function skyKind(p) {
  const t = String(p?.shortForecast || '').toLowerCase(), pop = p?.pop ?? 0;
  const maybe = /chance/.test(t) && pop < 40;
  const cloud = /mostly cloudy|overcast|^cloudy|\bcloudy$/.test(t) && !/partly/.test(t) ? 0.85 : /partly/.test(t) ? 0.45 : /mostly (sunny|clear)/.test(t) ? 0.2 : 0;
  if (!maybe) {
    if (/thunder|t-storm/.test(t)) return { kind: 'storm', cloud: 1 };
    if (/snow|flurr|sleet|ice|wintry|freezing/.test(t)) return { kind: 'snow', cloud: 0.8 };
    if (/rain|shower|drizzle/.test(t)) return { kind: 'rain', cloud: 0.9 };
  } else return { kind: 'cloudy', cloud: Math.max(cloud, 0.6) };
  if (/fog|haze|smoke/.test(t)) return { kind: 'fog', cloud: 0.7 };
  return { kind: cloud > 0.6 ? 'cloudy' : cloud > 0.3 ? 'partly' : 'clear', cloud };
}
const slim = p => ({ name: p.name, start: p.startTime, end: p.endTime, day: !!p.isDaytime, temp: p.temperature, pop: p.probabilityOfPrecipitation?.value ?? 0, wind: `${p.windSpeed || ''} ${p.windDirection || ''}`.trim(), shortForecast: p.shortForecast || '', detail: p.detailedForecast || '' });
async function wxJSON(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
async function loadWeather() {
  try {
    let g = load('hb:wxgrid', null);
    if (!g || g.at !== `${PLACE.lat},${PLACE.lon}` || Date.now() - g.t > 864e5) {
      const p = (await wxJSON(`https://api.weather.gov/points/${PLACE.lat},${PLACE.lon}`)).properties;
      g = { at: `${PLACE.lat},${PLACE.lon}`, t: Date.now(), days: p.forecast, hours: p.forecastHourly };
      save('hb:wxgrid', g);
    }
    if (![g.days, g.hours].every(u => String(u).startsWith('https://api.weather.gov/'))) throw new Error('unexpected address');
    const [d, h, a] = await Promise.all([wxJSON(g.days), wxJSON(g.hours),
      wxJSON(`https://api.weather.gov/alerts/active?point=${PLACE.lat},${PLACE.lon}`).catch(() => ({ features: [] }))]);
    WX = { t: Date.now(), days: d.properties.periods.map(slim), hours: h.properties.periods.slice(0, 48).map(slim),
      alerts: (a.features || []).map(f => f.properties || {}).map(x => ({ event: x.event, headline: x.headline, severity: x.severity, ends: x.ends || x.expires })) };
    wxErr = ''; save('hb:wx', WX);
  } catch (err) { wxErr = err.message || 'failed'; }
  paintWeather(); sayBriefing();
}
const hoursNow = () => (WX?.hours || []).filter(p => Date.parse(p.end) > Date.now());
const nowWx = () => hoursNow()[0] || null;

const SUN = '<circle class="w-sun" cx="24" cy="24" r="9"/><g class="w-rays">' + Array.from({ length: 8 }, (_, i) => `<path d="M24 6v5" transform="rotate(${i * 45} 24 24)"/>`).join('') + '</g>';
const MOON = '<path class="w-moon" d="M30 8a16 16 0 1 0 10 26A14 14 0 0 1 30 8z"/>';
const CLOUD = '<path class="w-cloud" d="M14 38a8 8 0 0 1 0-16 11 11 0 0 1 21-2 9 9 0 0 1 0 18z"/>';
function wxIcon(p) {
  const { kind } = skyKind(p), orb = p?.day ? SUN : MOON;
  const drops = kind === 'rain' || kind === 'storm' ? '<g class="w-rain"><path d="M17 41l-2 5M25 41l-2 5M33 41l-2 5"/></g>' : kind === 'snow' ? '<g class="w-snow"><circle cx="16" cy="44" r="1.8"/><circle cx="25" cy="45" r="1.8"/><circle cx="34" cy="44" r="1.8"/></g>' : '';
  const bolt = kind === 'storm' ? '<path class="w-bolt" d="M27 28l-6 9h5l-2 8 8-11h-5l3-6z"/>' : '';
  const art = kind === 'clear' ? orb : kind === 'partly' ? `<g transform="translate(10 -6) scale(.8)">${orb}</g>${CLOUD}` : `<g transform="translate(0 -6)">${CLOUD}</g>${drops}${bolt}`;
  return `<svg class="wi" viewBox="0 0 48 48" aria-hidden="true">${art}</svg>`;
}
const hr = d => d.toLocaleTimeString([], { hour: 'numeric' });

function dayRows() {
  const by = new Map();
  (WX?.days || []).filter(p => Date.parse(p.end) > Date.now()).forEach(p => {
    const k = dayKey(new Date(p.start)), r = by.get(k) || { k, start: p.start };
    if (p.day) { r.hi = p.temp; r.p = p; } else { r.lo = p.temp; r.p ||= p; }
    r.pop = Math.max(r.pop || 0, p.pop); by.set(k, r);
  });
  return [...by.values()].slice(0, 5);
}
function paintWeather() {
  const p = nowWx(), box = $('#wxCard'), chip = $('#wxChip');
  // Alerts first: this is Oklahoma.
  const al = (WX && Date.now() - WX.t < 36e5 ? WX.alerts : []).filter(a => !a.ends || Date.parse(a.ends) > Date.now());
  const note = $('#wxAlert');
  note.hidden = !al.length;
  note.innerHTML = al.length ? `<span><b>${esc(al[0].event)}</b> for ${esc(PLACE.name)}${al[0].ends ? ` until ${esc(fmtDay(new Date(al[0].ends)))}, ${esc(fmtTime(new Date(al[0].ends)))}` : ''}${al.length > 1 ? ` · ${al.length - 1} more` : ''}</span><a href="https://www.weather.gov/tsa/" target="_blank" rel="noopener">Details</a>` : '';
  if (!p) {
    chip.hidden = true;
    box.innerHTML = `<h2>${esc(PLACE.name)} weather</h2><p class="empty">${wxErr ? "The National Weather Service didn't answer. It'll try again in a few minutes." : 'Loading the forecast…'}</p>`;
    return;
  }
  const rows = dayRows(), t = rows[0] || {};
  const hilo = [t.hi != null ? `High ${t.hi}°` : '', t.lo != null ? `Low ${t.lo}°` : ''].filter(Boolean).join(' · ');
  chip.hidden = false;
  chip.innerHTML = `${wxIcon(p)}<span><b>${p.temp}°</b><small>${esc(p.shortForecast)}</small></span>`;
  chip.setAttribute('aria-label', `${PLACE.name}: ${p.temp} degrees, ${p.shortForecast}. Show the forecast`);

  const hrs = hoursNow().slice(0, 24), W = 640, H = 160, top = 26, bot = 112;
  const temps = hrs.map(h => h.temp), lo = Math.min(...temps), hi = Math.max(...temps), span = Math.max(8, hi - lo);
  const x = i => 14 + i * (W - 28) / Math.max(1, hrs.length - 1), y = v => bot - (v - lo) / span * (bot - top);
  const line = hrs.map((h, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(h.temp).toFixed(1)}`).join('');
  const iHi = temps.indexOf(hi), iLo = temps.indexOf(lo), anchor = i => i < 2 ? 'start' : i > hrs.length - 3 ? 'end' : 'middle';
  const wet = Math.max(...hrs.map(h => h.pop));
  const all = rows.flatMap(r => [r.hi, r.lo]).filter(v => v != null), mn = Math.min(...all), sp = Math.max(1, Math.max(...all) - mn);
  box.innerHTML = `<div class="wx-top"><div class="wx-now">${wxIcon(p)}<div><h2>${esc(PLACE.name)}</h2><p>${esc(p.shortForecast)}</p></div><b class="wx-t">${p.temp}°</b></div>
      <p class="wx-say">${esc(wearLine())}<small>${esc([hilo, p.wind && `Wind ${p.wind}`].filter(Boolean).join(' · '))}</small></p></div>
    <div class="wx-chart" id="wxChart"><p class="sub">Next 24 hours</p>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Temperature over the next 24 hours, from ${temps[0]} degrees now, high ${hi}, low ${lo}">
        <defs><linearGradient id="wxg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="g0"/><stop offset="1" class="g1"/></linearGradient></defs><path class="wx-area" d="${line}L${x(hrs.length - 1).toFixed(1)} ${bot + 12}L${x(0)} ${bot + 12}Z"/><path class="wx-line" d="${line}"/>
        ${[[iHi, -10], [iLo, 20]].filter(([i], k) => !k || iLo !== iHi).map(([i, dy]) => `<circle class="wx-dot" cx="${x(i)}" cy="${y(temps[i])}" r="4"/><text class="wx-lab" x="${x(i)}" y="${y(temps[i]) + dy}" text-anchor="${anchor(i)}">${temps[i]}°</text>`).join('')}
        ${hrs.map((h, i) => i % 4 === 0 ? `<text class="wx-ax" x="${x(i)}" y="${H - 6}" text-anchor="${anchor(i)}">${i ? esc(hr(new Date(h.start))) : 'Now'}</text>` : '').join('')}
        <g class="wx-cross" hidden><path d="M0 ${top - 8}V${bot + 12}"/><circle r="5"/></g></svg>
      <div class="wx-tip" hidden></div>
      <p class="wx-wet">${wet >= 15 ? `Rain or snow chance peaks at <b>${wet}%</b> around ${esc(hr(new Date(hrs.find(h => h.pop === wet).start)))}.` : 'Staying dry for the next 24 hours.'}</p></div>
    <ul class="wx-days">${rows.map((r, i) => { const a = r.lo ?? r.hi, b = r.hi ?? r.lo;
      return `<li><span>${i ? esc(new Date(r.start).toLocaleDateString([], { weekday: 'short' })) : 'Today'}</span>${wxIcon(r.p)}<em>${r.lo != null ? r.lo + '°' : ''}</em><i><s style="left:${(a - mn) / sp * 100}%;width:${Math.max(6, (b - a) / sp * 100)}%"></s></i><em>${r.hi != null ? r.hi + '°' : ''}</em></li>`; }).join('')}</ul>
    <details class="wx-more"><summary>Hour by hour</summary><table><thead><tr><th scope="col">Time</th><th scope="col">Temp</th><th scope="col">Rain</th><th scope="col">Sky</th></tr></thead><tbody>${hrs.map(h => `<tr><th scope="row">${esc(hr(new Date(h.start)))}</th><td>${h.temp}°</td><td>${h.pop}%</td><td>${esc(h.shortForecast)}</td></tr>`).join('')}</tbody></table></details>
    <p class="wx-src">National Weather Service, ${esc(fmtTime(new Date(WX.t)))}${wxErr ? ". Latest update didn't load." : ''}</p>`;
  const wrap = $('#wxChart'), svg = wrap.querySelector('svg'), cross = wrap.querySelector('.wx-cross'), tip = wrap.querySelector('.wx-tip');
  const at = e => {
    const r = svg.getBoundingClientRect(), i = clamp(Math.round(((e.clientX - r.left) / r.width * W - 14) / (W - 28) * (hrs.length - 1)), 0, hrs.length - 1), h = hrs[i];
    cross.removeAttribute('hidden'); cross.setAttribute('transform', `translate(${x(i)} 0)`); cross.querySelector('circle').setAttribute('cy', y(h.temp));
    tip.hidden = false; tip.innerHTML = `<b>${h.temp}°</b> ${esc(hr(new Date(h.start)))}<br>${esc(h.shortForecast)}${h.pop ? `, ${h.pop}% rain` : ''}`;
    tip.style.left = clamp(x(i) / W * r.width, 70, r.width - 70) + 'px';
  };
  svg.addEventListener('pointermove', at); svg.addEventListener('pointerdown', at);
  svg.addEventListener('pointerleave', () => { cross.setAttribute('hidden', ''); tip.hidden = true; });
  sky.dirty = true;
}
function wearLine() {
  const h = hoursNow().slice(0, 12); if (!h.length) return '';
  const lo = Math.min(...h.map(x => x.temp)), hi = Math.max(...h.map(x => x.temp)), wet = h.find(x => x.pop >= 50);
  if (h.some(x => skyKind(x).kind === 'storm')) return 'Storms around. Keep an eye on the sky.';
  if (h.some(x => skyKind(x).kind === 'snow')) return 'Snow is in the forecast. Bundle up.';
  if (wet) return `Bring an umbrella. Rain likely around ${hr(new Date(wet.start))}.`;
  if (lo <= 25) return 'Heavy coat weather.';
  if (hi - lo >= 18) return `Layers today: ${lo}° to ${hi}° ahead.`;
  if (lo <= 45) return 'Grab a jacket.';
  if (hi >= 95) return 'Hot one. Drink some water.';
  return hi >= 65 ? 'Nice out. Get outside if you can.' : 'Hoodie weather.';
}

/* ---------- the sky ---------- */
// Sun height above the horizon, in degrees (standard low-precision solar formula).
function sunAt(ms) {
  const rad = Math.PI / 180, d = ms / 864e5 - 10957.5;
  const g = (357.529 + 0.98560028 * d) * rad, L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, e = 23.439 * rad;
  const dec = Math.asin(Math.sin(e) * Math.sin(L)), ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const ha = ((280.46061837 + 360.98564737 * d + PLACE.lon) * rad - ra), H = Math.atan2(Math.sin(ha), Math.cos(ha));
  return { alt: Math.asin(Math.sin(PLACE.lat * rad) * Math.sin(dec) + Math.cos(PLACE.lat * rad) * Math.cos(dec) * Math.cos(H)) / rad, H: H / rad };
}
// [sun height, top color, bottom color]. Every color is dark enough for white text (4.5:1), so blends are too.
const SKY = [[-14, '#0A1433', '#1A2B5C'], [-6, '#17204F', '#6B3A73'], [0, '#29407C', '#A5452F'], [7, '#225C95', '#8F5A35'], [16, '#1F68A8', '#2C7CB3']];
const GREY = ['#33465C', '#53667B'];
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
function skyColors(alt, cloud) {
  let i = SKY.findIndex(k => alt < k[0]); if (i < 0) i = SKY.length;
  const a = SKY[Math.max(0, i - 1)], b = SKY[Math.min(SKY.length - 1, i)], t = a === b ? 0 : (alt - a[0]) / (b[0] - a[0]);
  const dayness = clamp((alt + 6) / 14, 0, 1), g = clamp(cloud - 0.35, 0, 0.65) * dayness * 1.2;
  return [1, 2].map(k => mix(mix(rgb(a[k]), rgb(b[k]), t), rgb(GREY[k - 1]), g).map(Math.round));
}
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const stars = Array.from({ length: 150 }, () => ({ x: rnd(), y: rnd() * 0.85, r: 0.4 + rnd() * 1.1, p: rnd() * 6.3, d: 0.3 + rnd() }));
const puffs = Array.from({ length: 9 }, () => ({ x: rnd(), y: rnd() * 0.5, s: 0.6 + rnd() * 0.9, v: 0.3 + rnd() * 0.7 }));
const drops = Array.from({ length: 150 }, () => ({ x: rnd(), y: rnd(), v: 0.6 + rnd() * 0.7, w: rnd() * 6.3 }));
// A made-up skyline with nods to downtown Tulsa: a tall slab, a stepped art deco tower, a pyramid top and an arena curve.
const TOWN = [];
{ let x = 0; while (x < 1) { const w = 0.012 + rnd() * 0.022; TOWN.push({ x, w, h: 0.12 + rnd() * 0.22, far: true, k: 'box' }); x += w + rnd() * 0.004; } }
[[.44, .03, .34, 'box'], [.475, .022, .5, 'deco'], [.5, .036, .3, 'box'], [.545, .024, .62, 'pyr'], [.572, .03, .42, 'box'], [.61, .034, .86, 'box'], [.65, .026, .5, 'deco'], [.682, .03, .36, 'box'], [.72, .024, .7, 'deco'], [.75, .034, .44, 'box'], [.79, .075, .26, 'dome'], [.87, .028, .54, 'pyr'], [.902, .034, .38, 'box'], [.94, .024, .58, 'box'], [.968, .032, .32, 'box'],
 [.02, .04, .2, 'box'], [.08, .03, .28, 'box'], [.13, .05, .18, 'box'], [.2, .03, .26, 'deco'], [.25, .05, .16, 'box'], [.32, .03, .24, 'box'], [.37, .04, .2, 'box']].forEach(([x, w, h, k]) => TOWN.push({ x, w, h, k }));
TOWN.forEach(b => { b.win = Array.from({ length: 60 }, () => rnd()); });
const sky = { dirty: true, mx: 0, my: 0, tx: 0, ty: 0, px: -1, py: -1, glow: 0, seen: true, flash: 0, nextFlash: 6, shoot: null, nextShoot: 5 };

function drawSky(cv, now, dt) {
  const hero = cv.parentElement, W = hero.clientWidth, H = hero.clientHeight; if (!W) return;
  const dpr = Math.min(2, devicePixelRatio || 1);
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const { alt, H: ha } = sunAt(Date.now()), w = WX ? skyKind(nowWx()) : { kind: 'clear', cloud: 0.15 };
  const [c0, c1] = skyColors(alt, w.cloud), t = now / 1000, night = clamp((-alt + 1) / 9, 0, 1);
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, `rgb(${c0})`); bg.addColorStop(1, `rgb(${c1})`);
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const px = sky.mx, py = sky.my, clear = 1 - w.cloud * 0.85;
  // stars
  if (night > 0.02) stars.forEach(s => { g.globalAlpha = night * clear * (0.45 + 0.4 * Math.sin(t * 1.3 * s.d + s.p)); g.fillStyle = '#fff'; g.beginPath(); g.arc(s.x * W - px * 10 * s.d, s.y * H - py * 5 * s.d, s.r, 0, 6.3); g.fill(); });
  // sun by day, moon (with tonight's phase) by night: right of the text, crossing left to right
  const isDay = alt > -3, prog = isDay ? clamp((ha + 80) / 160, 0, 1) : (() => { const h = new Date().getHours() + new Date().getMinutes() / 60; return clamp(((h + 24 - 18) % 24) / 12, 0, 1); })();
  const ox = W * (0.5 + prog * 0.42) - px * 16, oy = H * (0.62 - Math.sin(prog * Math.PI) * 0.4) - py * 8;
  g.globalAlpha = clear;
  const halo = g.createRadialGradient(ox, oy, 2, ox, oy, isDay ? 150 : 80);
  halo.addColorStop(0, isDay ? 'rgba(255,214,130,.55)' : 'rgba(210,225,255,.3)'); halo.addColorStop(1, 'rgba(255,214,130,0)');
  g.fillStyle = halo; g.fillRect(ox - 160, oy - 160, 320, 320);
  g.beginPath(); g.arc(ox, oy, isDay ? 15 : 12, 0, 6.3); g.fillStyle = isDay ? '#FFDC8A' : '#E9EFFB'; g.fill();
  if (!isDay) { // shade the unlit part: half the disc, plus or minus the curved edge between light and dark
    const ph = ((Date.now() / 864e5 - 10962.76) % 29.530588) / 29.530588, k = Math.cos(ph * 2 * Math.PI), wax = ph < 0.5;
    g.globalAlpha = 0.9 * clear; g.fillStyle = `rgb(${c0})`; g.beginPath();
    g.arc(ox, oy, 12.4, Math.PI / 2, -Math.PI / 2, !wax); // dark side: left while growing, right while shrinking
    g.ellipse(ox, oy, 12.4 * Math.abs(k), 12.4, 0, -Math.PI / 2, Math.PI / 2, wax ? k < 0 : k > 0); g.fill();
  }
  // shooting star, now and then on clear nights
  if (night > 0.8 && clear > 0.5) {
    sky.nextShoot -= dt; if (sky.nextShoot < 0) { sky.shoot = { x: 0.35 + Math.random() * 0.5, y: Math.random() * 0.3, l: 0 }; sky.nextShoot = 14 + Math.random() * 20; }
    const s = sky.shoot; if (s) { s.l += dt * 1.3; const sx = (s.x + s.l * 0.18) * W, sy = (s.y + s.l * 0.4) * H, tail = g.createLinearGradient(sx - 70, sy - 26, sx, sy); tail.addColorStop(0, 'rgba(255,255,255,0)'); tail.addColorStop(1, 'rgba(255,255,255,.9)'); g.globalAlpha = Math.max(0, 1 - s.l); g.strokeStyle = tail; g.lineWidth = 1.6; g.beginPath(); g.moveTo(sx - 70, sy - 26); g.lineTo(sx, sy); g.stroke(); if (s.l > 1) sky.shoot = null; }
  }
  // clouds
  const n = Math.round(w.cloud * puffs.length);
  puffs.slice(0, n).forEach((c, i) => { const cx = ((c.x + t * 0.004 * c.v) % 1.3 - 0.15) * W - px * 22 * c.s, cy = c.y * H - py * 8; g.globalAlpha = (night > 0.5 ? 0.07 : 0.13) * (1 - (cx < W * 0.55 ? 0.75 : 0)); g.fillStyle = '#fff'; [[0, 0, 60, 20], [-38, 8, 42, 15], [40, 7, 46, 16], [8, -11, 34, 18]].forEach(([dx, dy, rx, ry]) => { g.beginPath(); g.ellipse(cx + dx * c.s, cy + dy * c.s, rx * c.s, ry * c.s, 0, 0, 6.3); g.fill(); }); });
  // skyline: two depths, windows on at night
  const sW = Math.max(W, 900), sx0 = W - sW;
  TOWN.forEach(b => {
    const bx = sx0 + b.x * sW - px * (b.far ? 5 : 12), bw = b.w * sW, bh = b.h * H, by = H - bh;
    g.globalAlpha = b.far ? 0.22 : 0.42; g.fillStyle = '#071230'; g.beginPath();
    if (b.k === 'pyr') { g.moveTo(bx, H); g.lineTo(bx, by + bw * 0.7); g.lineTo(bx + bw / 2, by); g.lineTo(bx + bw, by + bw * 0.7); g.lineTo(bx + bw, H); }
    else if (b.k === 'deco') { g.rect(bx, by + bh * 0.24, bw, bh); g.rect(bx + bw * 0.2, by + bh * 0.12, bw * 0.6, bh * 0.12); g.rect(bx + bw * 0.38, by, bw * 0.24, bh * 0.12); g.rect(bx + bw / 2 - 0.8, by - 9, 1.6, 9); }
    else if (b.k === 'dome') g.ellipse(bx + bw / 2, H, bw / 2, bh, 0, Math.PI, 0);
    else g.rect(bx, by, bw, bh);
    g.fill();
    if (!b.far && b.x > 0.5 && b.k !== 'dome' && night > 0.05) { let k = 0; const y0 = by + (b.k === 'box' ? 6 : bh * 0.3); g.fillStyle = '#FFD98A'; for (let yy = y0; yy < H - 4; yy += 8) for (let xx = bx + 4; xx < bx + bw - 4; xx += 7) { const v = b.win[k++ % 60]; if (v > 0.45) { g.globalAlpha = night * (0.35 + v * 0.45) * (v > 0.93 ? 0.6 + 0.4 * Math.sin(t * 0.7 + k) : 1); g.fillRect(xx, yy, 2.6, 3.6); } } }
  });
  // rain, snow, fog, soft lightning
  if (w.kind === 'rain' || w.kind === 'storm') { g.globalAlpha = 0.34; g.strokeStyle = '#D5E8FA'; g.lineWidth = 1; g.beginPath(); drops.forEach(d => { d.y += dt * d.v * 2.6; if (d.y > 1) { d.y = -0.1; d.x = Math.random(); } const x = d.x * W - px * 14, y = d.y * H; g.moveTo(x, y); g.lineTo(x - 3 + px * 3, y + 12); }); g.stroke(); }
  if (w.kind === 'snow') { g.fillStyle = '#fff'; drops.forEach(d => { d.y += dt * d.v * 0.28; if (d.y > 1) { d.y = -0.05; d.x = Math.random(); } g.globalAlpha = 0.65; g.beginPath(); g.arc(d.x * W + Math.sin(t + d.w) * 9 - px * 20 * d.v, d.y * H, 1 + d.v, 0, 6.3); g.fill(); }); }
  if (w.kind === 'fog') { const f = g.createLinearGradient(0, H * 0.3, 0, H); f.addColorStop(0, 'rgba(200,212,226,0)'); f.addColorStop(1, 'rgba(200,212,226,.22)'); g.globalAlpha = 1; g.fillStyle = f; g.fillRect(0, 0, W, H); }
  if (w.kind === 'storm') { sky.nextFlash -= dt; if (sky.nextFlash < 0) { sky.flash = 0.2; sky.nextFlash = 9 + Math.random() * 12; } if (sky.flash > 0.005) { g.globalAlpha = sky.flash; g.fillStyle = '#DCE9FF'; g.fillRect(W * 0.4, 0, W * 0.6, H); sky.flash *= Math.pow(0.08, dt); } }
  // light around the cursor
  if (sky.px >= 0 && sky.glow > 0.01) { const l = g.createRadialGradient(sky.px, sky.py, 0, sky.px, sky.py, 170); l.addColorStop(0, `rgba(255,255,255,${0.13 * sky.glow})`); l.addColorStop(1, 'rgba(255,255,255,0)'); g.globalAlpha = 1; g.fillStyle = l; g.fillRect(0, 0, W, H); }
  // keep the words readable whatever the sky does
  const sc = g.createLinearGradient(0, 0, W * 0.62, 0); sc.addColorStop(0, 'rgba(6,16,40,.24)'); sc.addColorStop(1, 'rgba(6,16,40,0)'); g.globalAlpha = 1; g.fillStyle = sc; g.fillRect(0, 0, W, H);
}
function runSky() {
  const cv = $('#sky'), hero = cv.parentElement; let last = 0, lastStill = 0;
  new IntersectionObserver(([e]) => { sky.seen = e.isIntersecting; }).observe(hero);
  new ResizeObserver(() => { sky.dirty = true; }).observe(hero);
  const frame = now => {
    requestAnimationFrame(frame);
    if (!sky.seen || document.hidden) { last = now; return; }
    if (!moving()) { if (sky.dirty || now - lastStill > 6e4) { sky.dirty = false; lastStill = now; sky.mx = sky.my = 0; drawSky(cv, 0, 0); } return; }
    if (now - last < 30) return; // about 30 frames a second is plenty
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    sky.mx += (sky.tx - sky.mx) * Math.min(1, dt * 5); sky.my += (sky.ty - sky.my) * Math.min(1, dt * 5);
    sky.glow += ((sky.px >= 0 ? 1 : 0) - sky.glow) * Math.min(1, dt * 6);
    drawSky(cv, now, dt);
  };
  requestAnimationFrame(frame);
}

/* ---------- Sprite sidekick ---------- */
const dayNum = () => { const d = new Date(); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
function todaysSprite() {
  const list = A.sprites().filter(s => s.out && A.spriteImg(s.name)); return list.length ? list[dayNum() % list.length] : null;
}
let said = 0, bubbleTimer = 0, briefed = false;
function lines() {
  const out = [], now = Date.now(), ev = A.visible();
  const game = ev.filter(e => A.favOf(e) && (e.state === 'in' || (e.state !== 'post' && e.start > now))).sort((a, b) => a.start - b.start)[0];
  const won = ev.filter(e => A.favOf(e) && e.state === 'post' && e.start > now - 48 * 36e5).sort((a, b) => b.start - a.start)[0];
  if (game) out.push(game.state === 'in' ? `${game.title} is live${game.score ? `: ${game.score}` : ''}!` : dayKey(game.start) === dayKey(new Date()) ? `Game day! ${game.title}, ${fmtTime(game.start)}.` : `Next one: ${game.title}, ${fmtDay(game.start)}.`);
  const p = nowWx(); if (p) out.push(`${p.temp}° in ${PLACE.name}. ${wearLine()}`);
  if (won) { const r = A.resultLine(won); if (r.wl) out.push(r.wl === 'W' ? `${r.text}. Love to see it.` : `${r.text}. We'll get the next one.`); }
  const rec = pickRecord(), open = openPicks().filter(e => !picks[e.id]).length;
  if (open) out.push(`${open} game${open > 1 ? 's' : ''} waiting for your pick.`);
  else if (rec.w + rec.l) out.push(`You're ${rec.w}-${rec.l} on your picks${rec.streak > 1 ? `, ${rec.streak} in a row` : ''}.`);
  const s = todaysSprite(); if (s) out.push(`I'm ${s.name}, today's Sprite. Come back tomorrow for someone new.`);
  return out;
}
function say(text, ms = 6500) {
  const b = $('#buddySay'); b.textContent = text; b.classList.add('on'); clearTimeout(bubbleTimer); bubbleTimer = setTimeout(() => b.classList.remove('on'), ms);
}
function sayBriefing() { if (briefed || !A.sprites().length || !todaysSprite()) return; const l = lines(); if (!l.length) return; briefed = true; said = 1; setTimeout(() => say(l[0]), 700); }
function paintSprite() {
  const s = todaysSprite(), card = $('#sotd'), bud = $('#buddy');
  if (!s) { bud.hidden = true; card.innerHTML = '<h2>Sprite of the day</h2><p class="empty">Loading…</p>'; return; }
  const src = A.spriteImg(s.name);
  bud.hidden = false;
  const img = bud.querySelector('img'); if (img.getAttribute('src') !== src) img.src = src;
  bud.setAttribute('aria-label', `${s.name}, today's Sprite. Hear an update`);
  if (card.dataset.k === s.name + s.have) return; card.dataset.k = s.name + s.have;
  card.innerHTML = `<h2>Sprite of the day</h2><div class="sotd-b"><img src="${esc(src)}" alt="${esc(s.name)} Sprite" width="112" height="112"><div><b>${esc(s.name)}</b><p>${esc(s.ability || '')}</p><p class="sotd-h">${s.have ? 'In your collection' : 'Not in your collection yet'}</p></div></div><a class="more-l" href="#sprites">Open the tracker</a>`;
}

/* ---------- Your call: pick winners, graded automatically ---------- */
let picks = load('hb:picks', {}); if (!picks || typeof picks !== 'object' || Array.isArray(picks)) picks = {};
const winnerOf = e => { const [a, b] = e.teams || []; if (!a || !b) return ''; if (a.winner !== b.winner) return a.winner ? a.name : b.name; const x = parseFloat(a.score), y = parseFloat(b.score); return x > y ? a.name : y > x ? b.name : ''; };
function gradePicks() {
  let ch = false;
  S.events.forEach(e => { const p = picks[e.id]; if (p && !p.r && e.state === 'post') { const w = winnerOf(e); if (w) { p.r = w === p.pick ? 'W' : 'L'; p.final = e.score || ''; ch = true; if (p.r === 'W') setTimeout(() => { confetti(); say(`You called it: ${p.short}!`); }, 1200); } } });
  if (ch) save('hb:picks', picks);
}
function pickRecord() {
  const d = Object.values(picks).filter(p => p && p.r).sort((a, b) => b.start - a.start); let streak = 0; for (const p of d) { if (p.r !== 'W') break; streak++; }
  return { w: d.filter(p => p.r === 'W').length, l: d.filter(p => p.r === 'L').length, streak, last: d.slice(0, 10).reverse() };
}
const real = t => t && t.name && !/\b(tbd|tba)\b/i.test(t.name);
function openPicks() {
  const now = Date.now(), up = A.visible().filter(e => (e.teams || []).length === 2 && e.teams.every(real) && e.state !== 'post' && e.start > now - 5 * 36e5 && e.start < now + 4 * 864e5 && (e.state === 'pre' || picks[e.id]));
  // Your teams first, then whatever is on next; shown in time order.
  return up.sort((a, b) => (A.favOf(b) - A.favOf(a)) || (a.start - b.start)).slice(0, 3).sort((a, b) => a.start - b.start);
}
function paintPicks() {
  const box = $('#picks'), list = openPicks(), r = pickRecord();
  const html = `<div class="pk-h"><h2>Your call</h2>${r.w + r.l ? `<p class="pk-rec"><b>${r.w}-${r.l}</b>${r.streak > 1 ? `<span>${r.streak} straight</span>` : ''}</p>` : ''}</div>
    ${list.length ? list.map(e => { const p = picks[e.id], lock = e.state === 'in' || e.start <= Date.now();
      return `<div class="pk" style="--gc:${A.color(e.cat)}"><p>${lock ? `<span class="live-dot">● ${e.state === 'in' ? 'Live' : 'Locked'}</span> ${esc(e.state === 'in' ? e.score || '' : '')}` : esc(`${dayKey(e.start) === dayKey(new Date()) ? 'Today' : fmtDay(e.start)}${A.isAllDay(e) ? '' : ', ' + fmtTime(e.start)}`)}</p>
        <div role="group" aria-label="Who wins, ${esc(e.title)}?">${e.teams.map(t => `<button type="button" data-pick="${esc(e.id)}" data-team="${esc(t.name)}" aria-pressed="${p?.pick === t.name}"${lock ? ' disabled' : ''}>${esc(t.short || t.name)}${t.rec ? `<small>${esc(t.rec)}</small>` : ''}</button>`).join('')}</div></div>`; }).join('') : '<p class="empty">No games to call in the next few days.</p>'}
    ${r.last.length ? `<p class="pk-last" aria-label="Last ${r.last.length} picks: ${r.last.map(p => p.r === 'W' ? 'right' : 'wrong').join(', ')}">${r.last.map(p => `<i class="wl wl-${p.r} sm" title="${esc(p.title || '')}${p.final ? ', ' + esc(p.final) : ''}">${p.r}</i>`).join('')}</p>` : '<p class="pk-foot">Tap who you think wins. Picks lock at game time and grade themselves.</p>'}`;
  if (box.dataset.h !== html) { const f = document.activeElement?.dataset?.pick && [document.activeElement.dataset.pick, document.activeElement.dataset.team]; box.innerHTML = html; box.dataset.h = html; if (f) [...box.querySelectorAll('[data-pick]')].find(b => b.dataset.pick === f[0] && b.dataset.team === f[1])?.focus(); }
}

/* ---------- confetti ---------- */
function confetti() {
  if (!moving() || document.hidden) return;
  const cv = document.createElement('canvas'); cv.className = 'confetti'; cv.setAttribute('aria-hidden', 'true'); document.body.append(cv);
  const W = cv.width = innerWidth, H = cv.height = innerHeight, g = cv.getContext('2d'), cols = ['#4B9CD3', '#FFD166', '#EF3B24', '#ffffff', '#8B5CF6', '#1F9D55'];
  const bits = Array.from({ length: 130 }, (_, i) => ({ x: i % 2 ? W : 0, y: H * 0.55, vx: (i % 2 ? -1 : 1) * (200 + Math.random() * W * 0.55), vy: -350 - Math.random() * 550, r: Math.random() * 6, s: 5 + Math.random() * 6, c: cols[i % cols.length] }));
  let last = performance.now(), life = 0;
  const f = now => { const dt = Math.min(0.05, (now - last) / 1000); last = now; life += dt; g.clearRect(0, 0, W, H); bits.forEach(b => { b.vy += 900 * dt; b.vx *= 0.985; b.x += b.vx * dt; b.y += b.vy * dt; b.r += dt * 7; g.save(); g.globalAlpha = clamp(3.2 - life, 0, 1); g.translate(b.x, b.y); g.rotate(b.r); g.fillStyle = b.c; g.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); g.restore(); }); life < 3.2 ? requestAnimationFrame(f) : cv.remove(); };
  requestAnimationFrame(f);
}
let partied = load('hb:partied', null);
function celebrate() {
  const wins = A.visible().filter(e => A.favOf(e) && e.state === 'post' && Date.now() - e.start < 36 * 36e5 && A.resultLine(e).wl === 'W');
  const fresh = wins.filter(e => !(partied || []).includes(e.id)); if (!fresh.length) return;
  partied = [...(partied || []), ...fresh.map(e => e.id)].slice(-40); save('hb:partied', partied);
  setTimeout(() => { confetti(); say(`${A.resultLine(fresh[fresh.length - 1]).text}. That's a win!`, 8000); }, 1500);
}

/* ---------- mouse: glow on cards, sky parallax, sidekick lean, calendar preview ---------- */
function mouse() {
  const hero = $('.hero'), bud = $('#buddy'), pop = $('#calPop'); let ev = null, queued = false;
  const GLOW = '.card,.tcard';
  const apply = () => {
    queued = false; if (!ev || !moving()) return; const { clientX: x, clientY: y } = ev;
    sky.tx = x / innerWidth - 0.5; sky.ty = y / innerHeight - 0.5;
    const r = hero.getBoundingClientRect(), inside = y > r.top && y < r.bottom; sky.px = inside ? x - r.left : -1; sky.py = y - r.top;
    document.querySelectorAll('#view-home ' + GLOW).forEach(c => { const b = c.getBoundingClientRect(), near = x > b.left - 120 && x < b.right + 120 && y > b.top - 120 && y < b.bottom + 120; if (near) { c.style.setProperty('--gx', x - b.left + 'px'); c.style.setProperty('--gy', y - b.top + 'px'); } c.classList.toggle('lit', near); });
    if (!bud.hidden) { const b = bud.getBoundingClientRect(), dx = clamp((x - b.left - b.width / 2) / 400, -1, 1), dy = clamp((y - b.top - b.height / 2) / 300, -1, 1); bud.style.setProperty('--lean', dx * 16 + 'deg'); bud.style.setProperty('--sx', dx * 6 + 'px'); bud.style.setProperty('--sy', dy * 4 + 'px'); }
  };
  addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; ev = e; if (!queued) { queued = true; requestAnimationFrame(apply); } }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { sky.px = -1; sky.tx = sky.ty = 0; document.querySelectorAll('.lit').forEach(c => c.classList.remove('lit')); });
  // calendar preview
  let cur = null;
  const hide = () => { cur = null; pop.classList.remove('on'); };
  const show = c => {
    if (c.dataset.k === cur) return; cur = c.dataset.k;
    const evs = A.visible().filter(e => dayKey(e.start) === cur).sort((a, b) => (A.favOf(b) - A.favOf(a)) || (a.start - b.start)); if (!evs.length) return hide();
    pop.innerHTML = `<b>${esc(fmtDay(evs[0].start))}</b>${evs.slice(0, 6).map(e => `<p><i style="background:${A.color(e.cat)}"></i><span>${A.favOf(e) ? '★ ' : ''}${esc(e.title)}</span><small>${esc(e.state === 'post' && e.score ? e.score : A.isAllDay(e) ? 'All day' : fmtTime(e.start))}</small></p>`).join('')}${evs.length > 6 ? `<small>+${evs.length - 6} more</small>` : ''}`;
    const r = c.getBoundingClientRect(), w = 280, h = pop.offsetHeight, below = r.bottom + 8 + h < innerHeight;
    pop.style.left = clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8) + 'px'; pop.style.top = (below ? r.bottom + 8 : Math.max(8, r.top - h - 8)) + 'px'; pop.classList.add('on');
  };
  const grid = $('#grid');
  grid.addEventListener('pointerover', e => { if (e.pointerType === 'touch' || !fine.matches) return; const c = e.target.closest('.cell'); if (c) show(c); });
  grid.addEventListener('pointerleave', hide); grid.addEventListener('click', hide); addEventListener('scroll', hide, { passive: true });
}

/* ---------- wiring ---------- */
$('#wxChip').addEventListener('click', () => $('#wxCard').scrollIntoView({ behavior: moving() ? 'smooth' : 'auto', block: 'center' }));
$('#buddy').addEventListener('click', () => { const l = lines(); if (l.length) say(l[said++ % l.length]); const i = $('#buddy img'); if (moving()) i.animate([{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(2px) scale(1.12,.86)', offset: 0.2 }, { transform: 'translateY(-20px) scale(.94,1.08) rotate(8deg)', offset: 0.55 }, { transform: 'translateY(0) scale(1.08,.92)', offset: 0.85 }, { transform: 'none' }], { duration: 560, easing: 'ease-out' }); });
$('#picks').addEventListener('click', e => {
  const b = e.target.closest('[data-pick]'); if (!b) return; const g = S.events.find(x => x.id === b.dataset.pick); if (!g || g.start <= Date.now()) return paintPicks();
  const t = g.teams.find(x => x.name === b.dataset.team); if (!t) return;
  if (picks[g.id]?.pick === t.name) delete picks[g.id]; else { picks[g.id] = { pick: t.name, short: t.short || t.name, title: g.title, start: +g.start }; say(A.myTeam(g) && !A.favOf({ ...g, names: [t.name] }) ? `${t.short}? Against your own team? Bold.` : `Locked in: ${t.short}.`, 3500); }
  save('hb:picks', picks); paintPicks();
});
const dlg = $('#settings'), box = $('#settingsForm').anim;
const setAnim = () => { document.documentElement.classList.toggle('still', !animOn); sky.dirty = true; };
$('#settingsBtn').addEventListener('click', () => { box.checked = animOn; });
dlg.addEventListener('close', () => { if (dlg.returnValue === 'save') { animOn = box.checked; save('hb:anim', animOn); setAnim(); } });
setAnim();

// The sky runs up behind the header; once you scroll, the header becomes frosted glass.
const root = document.documentElement, bar = $('.bar');
new ResizeObserver(() => root.style.setProperty('--barh', bar.offsetHeight + 'px')).observe(bar);
const topBar = () => bar.classList.toggle('clear', location.hash !== '#sprites' && scrollY < 12);
root.classList.add('sky-on'); topBar();
addEventListener('scroll', topBar, { passive: true }); addEventListener('hashchange', topBar);

function refresh() {
  guard('Picks', () => { gradePicks(); paintPicks(); }); guard('Sprite of the day', paintSprite); if (WX || wxErr) guard('Briefing', sayBriefing); guard('Celebration', celebrate);
  // A live score in the browser tab while your team plays.
  guard('Title', () => { if (location.hash === '#sprites') return; const g = A.visible().find(e => A.favOf(e) && e.state === 'in' && e.score); document.title = g ? `${g.score} · Javy's Tings` : "Javy's Tings"; });
}
A.onRender.push(refresh);
refresh();
guard('Weather', paintWeather); guard('Sky', runSky); guard('Mouse', mouse);
loadWeather();
setInterval(() => { if (!document.hidden) loadWeather(); }, 10 * 6e4);
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - (WX?.t || 0) > 10 * 6e4) loadWeather(); });
// Cards rise into place the first time you see them.
if (moving()) { const io = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; io.unobserve(e.target); e.target.animate([{ opacity: 0.2, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.7,.2,1)' }); })); document.querySelectorAll('#view-home .card').forEach(c => io.observe(c)); }
})();
