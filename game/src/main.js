// Saltwind Archipelago — trade low, sail fast, outrun the storm.
// Storybook-chart open-world sailing/trading game. Canvas 2D, offline, no assets.
// Systems (all real, see world.js): 12 islands, 5 biomes, 6 ports, 6 goods with
// per-port price spreads, 9 delivery commissions, 4 upgrade lines x 3 tiers,
// 3 pirate AIs, day/night + a storm wall that pushes west daily, discovery +
// minimap/full chart, 12-day win/lose. WASD sail, Shift catch the wind,
// E dock/trade, Space broadside, M chart. localStorage save.
import { WORLD, ISLANDS, REEF, GOODS, PORTS, QUESTS, UPGRADES, PIRATE_KINDS, MAP_COST, priceAt, trendAt, stormX } from './world.js';

const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const statusEl = document.getElementById('status');
let W = 1280, H = 720, DPR = 1;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
}
window.addEventListener('resize', resize); resize();

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot'); // '1'..'4' deterministic screenshot scenes
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function rng(seed) { let s = seed * 2654435761 >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// ---------- state ----------
function freshState() {
  return {
    mode: 'title', // title | sail | trade | chart | won | lost
    t: 0, dayFloat: 1.32, gold: 420,
    ship: { x: 1330, y: 1330, vx: 0, vy: 0, heading: -0.5, hull: 100, maxHull: 100 },
    cargo: [0, 0, 0, 0, 0, 0], holdCap: 24,
    upgrades: [0, 0, 0, 0], hasMap: false,
    quest: 0, questDone: [], discovered: ISLANDS.map(() => false),
    pirates: [], balls: [], particles: [], floaters: [],
    dockPort: -1, nearPort: -1, msg: '', msgT: 0, shake: 0, cannonCd: 0,
    spawnT: 14, wind: 0.6, kills: 0, earned: 0,
  };
}
let S = freshState();

function save() {
  if (SHOT) return;
  try {
    const { pirates, balls, particles, floaters, ...keep } = S;
    localStorage.setItem('saltwind-save', JSON.stringify(keep));
  } catch (e) { /* private mode */ }
}
function load() {
  try {
    const raw = localStorage.getItem('saltwind-save');
    if (!raw) return false;
    const keep = JSON.parse(raw);
    S = Object.assign(freshState(), keep, { pirates: [], balls: [], particles: [], floaters: [], mode: 'sail' });
    return true;
  } catch (e) { return false; }
}
function say(text) { S.msg = text; S.msgT = 4.5; if (statusEl) statusEl.textContent = text; }
function floater(x, y, text, color) { S.floaters.push({ x, y, text, color: color || '#ffd97a', t: 0 }); }
function cargoUsed() { return S.cargo.reduce((a, b) => a + b, 0); }

// ---------- input ----------
const keys = new Set();
let mouse = { x: 0, y: 0, down: false };
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
  if (e.repeat) return;
  keys.add(k);
  if (SHOT) return;
  if (S.mode === 'title') { if (k === 'enter' || k === ' ') startGame(); return; }
  if (S.mode === 'won' || S.mode === 'lost') { if (k === 'enter') { S = freshState(); S.mode = 'sail'; say('A new voyage begins. Buy low, sail fast.'); } return; }
  if (k === 'm') { S.mode = S.mode === 'chart' ? 'sail' : 'chart'; return; }
  if (k === 'e') {
    if (S.mode === 'trade') { S.mode = 'sail'; save(); }
    else if (S.nearPort >= 0) dock(S.nearPort);
    return;
  }
  if (S.mode === 'trade') tradeKey(k, e.shiftKey);
  if (k === ' ' && S.mode === 'sail') fireBroadside();
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
cv.addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
cv.addEventListener('mousedown', (e) => {
  mouse.down = true; mouse.x = e.clientX; mouse.y = e.clientY;
  if (SHOT) return;
  if (S.mode === 'title') { startGame(); return; }
  if (S.mode === 'trade') tradeClick(mouse.x, mouse.y);
  else if (S.mode === 'sail' && S.nearPort >= 0 && mouse.y > H - 90) dock(S.nearPort);
});
window.addEventListener('mouseup', () => { mouse.down = false; });

function startGame() {
  if (!load()) { S = freshState(); }
  S.mode = 'sail';
  say('Day 1. Buy low at one port, sell high at another. The storm eats the east.');
}

// ---------- trade ----------
function dock(port) {
  S.dockPort = port; S.mode = 'trade';
  const q = QUESTS[S.quest];
  if (q && q.to === port && S.cargo[q.good] >= q.qty) {
    S.cargo[q.good] -= q.qty; S.gold += q.reward; S.earned += q.reward;
    S.questDone.push(S.quest); S.quest++;
    say(`Commission delivered: +${q.reward} gold.`);
    floater(S.ship.x, S.ship.y - 60, `+${q.reward}g`, '#ffd97a');
  } else say(`Docked at ${PORTS[port].name}. 1-6 buy, Shift+1-6 sell, E to sail.`);
  save();
}
function buyGood(g, n) {
  const p = priceAt(S.dockPort, g, S.dayFloat) * n;
  if (S.gold < p) { say('Not enough gold.'); return; }
  if (cargoUsed() + n > S.holdCap) { say('Hold is full. Upgrade the Hold.'); return; }
  S.gold -= p; S.cargo[g] += n;
  say(`Bought ${n} ${GOODS[g].name} for ${p}g.`);
}
function sellGood(g, n) {
  n = Math.min(n, S.cargo[g]);
  if (n <= 0) { say(`No ${GOODS[g].name} aboard.`); return; }
  const p = Math.floor(priceAt(S.dockPort, g, S.dayFloat) * 0.92) * n;
  S.cargo[g] -= n; S.gold += p; S.earned += p;
  say(`Sold ${n} ${GOODS[g].name} for ${p}g.`);
}
function buyUpgrade(i) {
  const tier = S.upgrades[i];
  if (tier >= 3) { say(`${UPGRADES[i].name} is fully upgraded.`); return; }
  const cost = UPGRADES[i].cost[tier];
  if (S.gold < cost) { say(`Need ${cost}g for ${UPGRADES[i].name} ${tier + 1}.`); return; }
  S.gold -= cost; S.upgrades[i]++;
  if (UPGRADES[i].id === 'hull') { S.ship.maxHull += 40; S.ship.hull += 40; }
  if (UPGRADES[i].id === 'hold') S.holdCap += 12;
  say(`${UPGRADES[i].name} upgraded to tier ${tier + 1}.`);
  save();
}
function buyMap() {
  if (S.hasMap) { say('You already hold the treasure map. Sail for the Crown Reef, southwest.'); return; }
  if (S.gold < MAP_COST) { say(`The treasure map costs ${MAP_COST}g. Trade up first.`); return; }
  S.gold -= MAP_COST; S.hasMap = true;
  say('Treasure map bought! The Sunken Crown Reef is marked southwest. Outrun the storm.');
  save();
}
function repair() {
  const missing = S.ship.maxHull - Math.floor(S.ship.hull);
  const cost = missing * 2;
  if (missing <= 0) { say('Hull is sound.'); return; }
  if (S.gold < cost) { say(`Repairs cost ${cost}g.`); return; }
  S.gold -= cost; S.ship.hull = S.ship.maxHull;
  say('Hull repaired.');
}
function tradeKey(k, shift) {
  const n = parseInt(k, 10);
  if (n >= 1 && n <= 6) { if (shift) sellGood(n - 1, 1); else buyGood(n - 1, 1); return; }
  if (k === 'q') buyUpgrade(0); else if (k === 'w') buyUpgrade(1);
  else if (k === 'r') buyUpgrade(2); else if (k === 't') buyUpgrade(3);
  else if (k === 'f') buyMap(); else if (k === 'g') repair();
}
let tradeButtons = []; // rebuilt each render: {x,y,w,h,fn}
function tradeClick(x, y) {
  for (const b of tradeButtons) if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) { b.fn(); return; }
}

// ---------- combat ----------
function fireBroadside() {
  if (S.cannonCd > 0) return;
  S.cannonCd = 0.9;
  const tier = S.upgrades[2];
  const count = 2 + tier;
  const dmg = 9 + tier * 4;
  let target = null, best = 460;
  for (const p of S.pirates) { const d = dist(S.ship, p); if (d < best) { best = d; target = p; } }
  const base = target ? Math.atan2(target.y - S.ship.y, target.x - S.ship.x) : S.ship.heading + Math.PI / 2;
  for (let i = 0; i < count; i++) {
    const a = base + (i - (count - 1) / 2) * 0.09;
    S.balls.push({ x: S.ship.x, y: S.ship.y, vx: Math.cos(a) * 520, vy: Math.sin(a) * 520, t: 0, foe: false, dmg });
  }
  burst(S.ship.x + Math.cos(base) * 34, S.ship.y + Math.sin(base) * 34, 8, '#ffd97a');
  S.shake = Math.max(S.shake, 3);
}
function burst(x, y, n, color) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 30 + Math.random() * 90;
    S.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: 0, life: 0.5 + Math.random() * 0.5, color, r: 2 + Math.random() * 3 });
  }
}
function spawnPirate(forceKind) {
  const day = Math.floor(S.dayFloat);
  const kindIdx = forceKind !== undefined ? forceKind : (day >= 8 && Math.random() < 0.22 ? 2 : Math.random() < 0.45 ? 1 : 0);
  const kind = PIRATE_KINDS[kindIdx];
  const a = Math.random() * Math.PI * 2;
  const p = {
    kind: kindIdx, x: clamp(S.ship.x + Math.cos(a) * 620, 60, WORLD.w - 60),
    y: clamp(S.ship.y + Math.sin(a) * 620, 60, WORLD.h - 60),
    vx: 0, vy: 0, heading: 0, hp: kind.hp, maxHp: kind.hp, cd: 1 + Math.random() * 2, orbitDir: Math.random() < 0.5 ? 1 : -1,
  };
  S.pirates.push(p);
  return p;
}

// ---------- update ----------
function update(dt) {
  S.t += dt;
  if (S.msgT > 0) S.msgT -= dt;
  S.shake = Math.max(0, S.shake - dt * 14);
  S.cannonCd = Math.max(0, S.cannonCd - dt);
  for (const f of S.floaters) { f.t += dt; f.y -= dt * 34; }
  S.floaters = S.floaters.filter((f) => f.t < 1.6);
  for (const p of S.particles) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy *= 0.94; }
  S.particles = S.particles.filter((p) => p.t < p.life);
  if (S.mode !== 'sail' && S.mode !== 'chart') return;

  const prevDay = Math.floor(S.dayFloat);
  S.dayFloat += dt / WORLD.daySeconds;
  if (Math.floor(S.dayFloat) > prevDay) {
    say(`Day ${Math.floor(S.dayFloat)}. The storm wall creeps west.`);
    save();
  }
  if (S.dayFloat > WORLD.days + 1) { S.mode = 'lost'; say('Twelve days gone. The storm takes the archipelago.'); return; }

  // sailing: WASD/arrows thrust, Shift catches the wind
  const ship = S.ship;
  let ax = 0, ay = 0;
  if (keys.has('a') || keys.has('arrowleft')) ax -= 1;
  if (keys.has('d') || keys.has('arrowright')) ax += 1;
  if (keys.has('w') || keys.has('arrowup')) ay -= 1;
  if (keys.has('s') || keys.has('arrowdown')) ay += 1;
  const boost = keys.has('shift') ? 1.65 : 1;
  const topSpeed = 205 * Math.pow(1.18, S.upgrades[0]) * boost;
  if (ax || ay) {
    const m = Math.hypot(ax, ay);
    ship.vx += (ax / m) * 260 * boost * dt;
    ship.vy += (ay / m) * 260 * boost * dt;
    const want = Math.atan2(ay, ax);
    let d = want - ship.heading;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    ship.heading += clamp(d, -2.6 * dt, 2.6 * dt);
  }
  const sp = Math.hypot(ship.vx, ship.vy);
  if (sp > topSpeed) { ship.vx *= topSpeed / sp; ship.vy *= topSpeed / sp; }
  ship.vx *= Math.pow(0.35, dt); ship.vy *= Math.pow(0.35, dt);
  ship.x = clamp(ship.x + ship.vx * dt, 40, WORLD.w - 40);
  ship.y = clamp(ship.y + ship.vy * dt, 40, WORLD.h - 40);
  if (sp > 60 && Math.random() < 0.6) {
    S.particles.push({ x: ship.x - Math.cos(ship.heading) * 30, y: ship.y - Math.sin(ship.heading) * 30, vx: -ship.vx * 0.15, vy: -ship.vy * 0.15, t: 0, life: 0.9, color: 'rgba(255,255,255,0.75)', r: 3 + Math.random() * 4 });
  }
  // island collision: soft push-out, no beaching
  for (const isl of ISLANDS) {
    const d = dist(ship, isl), min = isl.r * 0.82;
    if (d < min && d > 0.01) {
      ship.x = isl.x + (ship.x - isl.x) / d * min;
      ship.y = isl.y + (ship.y - isl.y) / d * min;
      ship.vx *= 0.6; ship.vy *= 0.6;
    }
    if (!S.discovered[ISLANDS.indexOf(isl)] && d < isl.r + 330) {
      S.discovered[ISLANDS.indexOf(isl)] = true;
      floater(isl.x, isl.y - isl.r - 24, isl.name, '#fff3d6');
      say(`Discovered ${isl.name}.`);
    }
  }
  // nearest port
  S.nearPort = -1;
  PORTS.forEach((port, i) => {
    const isl = ISLANDS[port.island];
    if (dist(ship, isl) < isl.r + 120) S.nearPort = i;
  });
  // storm damage
  const sx = stormX(S.dayFloat);
  if (ship.x > sx) {
    ship.hull -= dt * 7;
    if (Math.random() < 0.3) burst(ship.x, ship.y, 3, '#b9a7ff');
    if (S.msgT <= 0) say('Inside the storm! Sail west, now!');
  }
  // win check
  if (S.hasMap && dist(ship, REEF) < REEF.r) {
    S.mode = 'won';
    say('The Sunken Crown is yours.');
    save();
    return;
  }
  // pirates
  S.spawnT -= dt;
  const wantPirates = Math.min(1 + Math.floor(S.dayFloat / 3), 4);
  if (S.spawnT <= 0 && S.pirates.length < wantPirates && S.dayFloat > 1.6) { spawnPirate(); S.spawnT = 16; }
  for (const p of S.pirates) {
    const kind = PIRATE_KINDS[p.kind];
    const d = dist(p, ship);
    const toShip = Math.atan2(ship.y - p.y, ship.x - p.x);
    let moveA = toShip;
    if (p.kind === 1 && d < 300) moveA = toShip + p.orbitDir * Math.PI / 2; // orbiter circles
    if (p.kind === 2 && d < 260) moveA = toShip + Math.PI * 0.7; // flagship keeps broadside range
    if (d > 90) { p.vx += Math.cos(moveA) * 150 * dt; p.vy += Math.sin(moveA) * 150 * dt; }
    const ps = Math.hypot(p.vx, p.vy);
    if (ps > kind.speed) { p.vx *= kind.speed / ps; p.vy *= kind.speed / ps; }
    p.vx *= Math.pow(0.4, dt); p.vy *= Math.pow(0.4, dt);
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (ps > 12) p.heading = Math.atan2(p.vy, p.vx);
    p.cd -= dt;
    if (d < kind.range && p.cd <= 0) {
      p.cd = p.kind === 2 ? 1.6 : 2.3;
      const shots = p.kind === 2 ? 3 : 1;
      for (let i = 0; i < shots; i++) {
        const a = toShip + (i - (shots - 1) / 2) * 0.1 + (Math.random() - 0.5) * 0.06;
        S.balls.push({ x: p.x, y: p.y, vx: Math.cos(a) * 430, vy: Math.sin(a) * 430, t: 0, foe: true, dmg: kind.dmg });
      }
      burst(p.x + Math.cos(toShip) * 30, p.y + Math.sin(toShip) * 30, 5, '#ffb37a');
    }
  }
  // cannonballs
  for (const b of S.balls) {
    b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.foe) {
      if (dist(b, ship) < 34) { b.t = 99; ship.hull -= b.dmg; S.shake = Math.max(S.shake, 5); burst(b.x, b.y, 10, '#ff9a6a'); floater(ship.x, ship.y - 44, `-${b.dmg} hull`, '#ff9a6a'); }
    } else {
      for (const p of S.pirates) {
        if (dist(b, p) < 36) {
          b.t = 99; p.hp -= b.dmg; burst(b.x, b.y, 9, '#ffd97a');
          if (p.hp <= 0 && !p.dead) {
            p.dead = true; S.kills++;
            const loot = 60 + p.kind * 70 + Math.floor(Math.random() * 50);
            S.gold += loot; S.earned += loot;
            floater(p.x, p.y - 40, `Pirate sunk +${loot}g`, '#ffd97a');
            burst(p.x, p.y, 34, '#ffb37a');
          }
          break;
        }
      }
    }
  }
  S.balls = S.balls.filter((b) => b.t < 1.15);
  S.pirates = S.pirates.filter((p) => !p.dead);
  if (ship.hull <= 0) { S.mode = 'lost'; say('Your ship breaks apart under the salt wind.'); }
}

// ---------- rendering ----------
function camera() {
  if (SHOT === '1') return { x: 1600, y: 1100, zoom: Math.min(W / 1680, H / 940) };
  if (SHOT === '2') return { x: 1080, y: 1180, zoom: Math.min(W / 1250, H / 760) };
  if (SHOT === '3') return { x: 1620, y: 1180, zoom: Math.min(W / 1400, H / 820) };
  const zoom = clamp(Math.min(W / 1280, H / 720), 0.55, 1.15);
  return {
    x: clamp(S.ship.x, W / zoom / 2 - 160, WORLD.w - W / zoom / 2 + 160),
    y: clamp(S.ship.y, H / zoom / 2 - 120, WORLD.h - H / zoom / 2 + 120),
    zoom,
  };
}
function toScreen(cam, x, y) {
  return [W / 2 + (x - cam.x) * cam.zoom, H / 2 + (y - cam.y) * cam.zoom];
}
function blobPath(x, y, r, seed, wobble) {
  const rand = rng(seed);
  const pts = [];
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = r * (1 - wobble / 2 + rand() * wobble);
    pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.82]);
  }
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const p = pts[i % n], q = pts[(i + 1) % n];
    const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
    if (i === 0) ctx.moveTo(mx, my); else ctx.quadraticCurveTo(p[0], p[1], mx, my);
  }
  ctx.closePath();
}
const BIOME = {
  jungle: { sand: '#ecd9a0', land: '#3e8e5a', dark: '#2c6b42', accent: '#57b877' },
  volcano: { sand: '#cbb59a', land: '#6b5546', dark: '#4a382c', accent: '#ff7a3c' },
  ice: { sand: '#eef6fb', land: '#cfe8f5', dark: '#9fc8e0', accent: '#ffffff' },
  desert: { sand: '#f2ddae', land: '#e3c07e', dark: '#c49a54', accent: '#f7ead0' },
  crystal: { sand: '#e6ddc8', land: '#8d9bb8', dark: '#64739a', accent: '#bfe9ff' },
};
function drawIsland(isl, cam) {
  const [x, y] = toScreen(cam, isl.x, isl.y);
  const r = isl.r * cam.zoom;
  if (x < -r * 1.6 || x > W + r * 1.6 || y < -r * 1.6 || y > H + r * 1.6) return;
  const c = BIOME[isl.biome];
  // shallow halo + sand + land
  ctx.fillStyle = 'rgba(120,220,205,0.35)';
  blobPath(x, y, r * 1.22, isl.seed + 5, 0.22); ctx.fill();
  ctx.fillStyle = c.sand;
  blobPath(x, y, r, isl.seed, 0.24); ctx.fill();
  ctx.fillStyle = c.land;
  blobPath(x, y, r * 0.8, isl.seed + 9, 0.3); ctx.fill();
  const rand = rng(isl.seed * 7 + 3);
  if (isl.biome === 'jungle') {
    for (let i = 0; i < 26; i++) {
      const a = rand() * Math.PI * 2, d = rand() * r * 0.62;
      const tx = x + Math.cos(a) * d, ty = y + Math.sin(a) * d * 0.8;
      ctx.fillStyle = i % 3 ? c.dark : c.accent;
      ctx.beginPath(); ctx.arc(tx, ty, (7 + rand() * 9) * cam.zoom, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath(); ctx.arc(tx - 3 * cam.zoom, ty - 3 * cam.zoom, 4 * cam.zoom, 0, 7); ctx.fill();
    }
  } else if (isl.biome === 'volcano') {
    ctx.fillStyle = c.dark;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.55, y + r * 0.34); ctx.lineTo(x, y - r * 0.62); ctx.lineTo(x + r * 0.55, y + r * 0.34);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.moveTo(x, y - r * 0.62); ctx.lineTo(x + r * 0.55, y + r * 0.34); ctx.lineTo(x + r * 0.08, y + r * 0.34);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(30,20,14,0.35)'; ctx.lineWidth = 2.4 * cam.zoom;
    for (const fx of [-0.34, -0.16, 0.2, 0.38]) {
      ctx.beginPath(); ctx.moveTo(x + fx * r * 0.4, y - r * 0.42);
      ctx.quadraticCurveTo(x + fx * r, y - r * 0.05, x + fx * r * 1.25, y + r * 0.32); ctx.stroke();
    }
    ctx.fillStyle = '#ff8a3c';
    ctx.beginPath(); ctx.ellipse(x, y - r * 0.58, r * 0.17, r * 0.07, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd97a';
    ctx.beginPath(); ctx.ellipse(x, y - r * 0.58, r * 0.09, r * 0.038, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#ff6a2a'; ctx.lineWidth = 5 * cam.zoom; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y - r * 0.55);
    ctx.quadraticCurveTo(x + r * 0.2, y - r * 0.1, x + r * 0.34, y + r * 0.32); ctx.stroke();
    // smoke puffs
    for (let i = 0; i < 5; i++) {
      const ph = (S.t * 0.14 + i / 5) % 1;
      ctx.fillStyle = `rgba(240,240,245,${0.5 * (1 - ph)})`;
      ctx.beginPath();
      ctx.arc(x + ph * r * 0.5, y - r * 0.66 - ph * r * 0.55, (10 + ph * 26) * cam.zoom, 0, 7);
      ctx.fill();
    }
  } else if (isl.biome === 'ice') {
    for (let i = 0; i < 12; i++) {
      const a = rand() * Math.PI * 2, d = rand() * r * 0.6;
      const tx = x + Math.cos(a) * d, ty = y + Math.sin(a) * d * 0.8, s = (14 + rand() * 26) * cam.zoom;
      ctx.fillStyle = i % 2 ? '#ffffff' : c.dark;
      ctx.beginPath();
      ctx.moveTo(tx - s * 0.5, ty + s * 0.3); ctx.lineTo(tx, ty - s); ctx.lineTo(tx + s * 0.5, ty + s * 0.3);
      ctx.closePath(); ctx.fill();
    }
  } else if (isl.biome === 'desert') {
    ctx.strokeStyle = c.dark; ctx.lineWidth = 3 * cam.zoom;
    for (let i = 0; i < 6; i++) {
      const dy = (rand() - 0.5) * r;
      ctx.beginPath();
      ctx.arc(x + (rand() - 0.5) * r * 0.7, y + dy, r * (0.24 + rand() * 0.2), Math.PI * 1.08, Math.PI * 1.72);
      ctx.stroke();
    }
    for (let i = 0; i < 5; i++) { // palms
      const tx = x + (rand() - 0.5) * r * 1.1, ty = y + (rand() - 0.5) * r * 0.7;
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3.4 * cam.zoom;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.quadraticCurveTo(tx + 6 * cam.zoom, ty - 18 * cam.zoom, tx + 12 * cam.zoom, ty - 26 * cam.zoom); ctx.stroke();
      ctx.strokeStyle = '#3e8e5a'; ctx.lineWidth = 3 * cam.zoom;
      for (let j = 0; j < 5; j++) {
        const a = -Math.PI / 2 + (j - 2) * 0.55;
        ctx.beginPath(); ctx.moveTo(tx + 12 * cam.zoom, ty - 26 * cam.zoom);
        ctx.lineTo(tx + 12 * cam.zoom + Math.cos(a) * 20 * cam.zoom, ty - 26 * cam.zoom + Math.sin(a) * 14 * cam.zoom + 6 * cam.zoom);
        ctx.stroke();
      }
    }
  } else if (isl.biome === 'crystal') {
    for (let i = 0; i < 9; i++) {
      const a = rand() * Math.PI * 2, d = rand() * r * 0.55;
      const tx = x + Math.cos(a) * d, ty = y + Math.sin(a) * d * 0.8, s = (16 + rand() * 30) * cam.zoom;
      ctx.fillStyle = i % 2 ? '#bfe9ff' : '#8fd0f5';
      ctx.beginPath();
      ctx.moveTo(tx - s * 0.28, ty + s * 0.3); ctx.lineTo(tx, ty - s); ctx.lineTo(tx + s * 0.28, ty + s * 0.3);
      ctx.closePath(); ctx.fill();
    }
    // lighthouse beam
    const beamA = S.t * 0.5 + isl.seed;
    const grad = ctx.createRadialGradient(x, y - r * 0.3, 4, x, y - r * 0.3, r * 2.4);
    grad.addColorStop(0, 'rgba(255,240,190,0.55)'); grad.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x, y - r * 0.3);
    ctx.arc(x, y - r * 0.3, r * 2.4, beamA - 0.16, beamA + 0.16);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff6da';
    ctx.beginPath(); ctx.arc(x, y - r * 0.3, 9 * cam.zoom, 0, 7); ctx.fill();
  }
  if (isl.port >= 0) drawPort(isl, x, y, r, cam);
  // name label
  const discovered = SHOT || S.discovered[ISLANDS.indexOf(isl)];
  if (discovered) {
    ctx.font = `700 ${Math.max(13, 17 * cam.zoom)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(8,40,52,0.55)';
    ctx.fillText(isl.name, x + 1, y + r * 0.98 + 1);
    ctx.fillStyle = '#fff3d6';
    ctx.fillText(isl.name, x, y + r * 0.98);
  }
}
function drawPort(isl, x, y, r, cam) {
  const rand = rng(isl.seed * 13 + 1);
  // dock planks toward the south shore
  ctx.fillStyle = '#8a6a44';
  ctx.fillRect(x - 7 * cam.zoom, y + r * 0.55, 14 * cam.zoom, r * 0.55);
  ctx.fillStyle = '#a37f52';
  for (let i = 0; i < 6; i++) ctx.fillRect(x - 16 * cam.zoom, y + r * (0.58 + i * 0.09), 32 * cam.zoom, 4 * cam.zoom);
  // houses with coral roofs + lantern glow
  for (let i = 0; i < 7; i++) {
    const a = rand() * Math.PI * 2, d = r * (0.28 + rand() * 0.34);
    const hx = x + Math.cos(a) * d, hy = y + Math.sin(a) * d * 0.78;
    const s = (15 + rand() * 9) * cam.zoom;
    ctx.fillStyle = '#f6ead2';
    ctx.fillRect(hx - s / 2, hy - s / 2, s, s * 0.8);
    ctx.fillStyle = i % 2 ? '#d96a4a' : '#c24e5e';
    ctx.beginPath();
    ctx.moveTo(hx - s * 0.62, hy - s / 2); ctx.lineTo(hx, hy - s * 1.05); ctx.lineTo(hx + s * 0.62, hy - s / 2);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffca6a';
    ctx.fillRect(hx - s * 0.14, hy - s * 0.12, s * 0.28, s * 0.3);
  }
  // crane
  const cxp = x + r * 0.42, cyp = y + r * 0.3;
  ctx.strokeStyle = '#6e5232'; ctx.lineWidth = 5 * cam.zoom; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cxp, cyp); ctx.lineTo(cxp, cyp - r * 0.52); ctx.lineTo(cxp + r * 0.34, cyp - r * 0.52); ctx.stroke();
  ctx.lineWidth = 2 * cam.zoom;
  ctx.beginPath(); ctx.moveTo(cxp + r * 0.3, cyp - r * 0.52); ctx.lineTo(cxp + r * 0.3, cyp - r * 0.3); ctx.stroke();
  ctx.fillStyle = '#b5854d';
  ctx.fillRect(cxp + r * 0.3 - 9 * cam.zoom, cyp - r * 0.3, 18 * cam.zoom, 15 * cam.zoom);
  // lanterns
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + isl.seed;
    const lx = x + Math.cos(a) * r * 0.88, ly = y + Math.sin(a) * r * 0.72;
    const g = ctx.createRadialGradient(lx, ly, 1, lx, ly, 26 * cam.zoom);
    g.addColorStop(0, 'rgba(255,190,90,0.85)'); g.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(lx, ly, 26 * cam.zoom, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd97a';
    ctx.beginPath(); ctx.arc(lx, ly, 3.4 * cam.zoom, 0, 7); ctx.fill();
  }
}
function drawShip(x, y, heading, scale, opts) {
  const o = Object.assign({ sail: '#f7ecd2', hull: '#7a4a2b', trim: '#d96a4a', flag: '#e8b64c', pirate: false }, opts || {});
  ctx.save();
  ctx.translate(x, y); ctx.rotate(heading); ctx.scale(scale, scale);
  // wake shadow
  ctx.fillStyle = 'rgba(6,40,52,0.35)';
  ctx.beginPath(); ctx.ellipse(-4, 7, 46, 15, 0, 0, 7); ctx.fill();
  // hull
  ctx.fillStyle = o.hull;
  ctx.beginPath();
  ctx.moveTo(44, 0); ctx.quadraticCurveTo(30, 15, -6, 16);
  ctx.quadraticCurveTo(-38, 15, -44, 4); ctx.lineTo(-44, -4);
  ctx.quadraticCurveTo(-38, -15, -6, -16); ctx.quadraticCurveTo(30, -15, 44, 0);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = o.trim; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(42, 0); ctx.quadraticCurveTo(28, 13, -6, 14); ctx.quadraticCurveTo(-36, 13, -42, 3);
  ctx.stroke();
  ctx.fillStyle = '#a9743f';
  ctx.fillRect(-40, -11, 62, 22);
  // stern cabin
  ctx.fillStyle = o.trim;
  ctx.fillRect(-42, -10, 16, 20);
  ctx.fillStyle = '#ffca6a';
  ctx.fillRect(-39, -6, 4, 4); ctx.fillRect(-39, 2, 4, 4);
  // masts + sails (billowed)
  const billow = 7 + Math.sin(S.t * 2.2) * 1.6;
  for (const [mx, sw] of [[14, 36], [-14, 28]]) {
    ctx.strokeStyle = '#5e3d22'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(mx, 0); ctx.lineTo(mx, -6); ctx.stroke();
    ctx.fillStyle = o.sail;
    ctx.beginPath();
    ctx.moveTo(mx, -4);
    ctx.quadraticCurveTo(mx - sw * 0.9, -sw * 0.62, mx - sw * 0.28, -sw * 1.28);
    ctx.quadraticCurveTo(mx + billow, -sw * 0.66, mx, -4);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(140,110,70,0.5)'; ctx.lineWidth = 1.4; ctx.stroke();
    // yard + flag
    ctx.strokeStyle = '#5e3d22'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(mx - sw * 0.3, -sw * 1.28); ctx.lineTo(mx + 6, -sw * 1.34); ctx.stroke();
    ctx.fillStyle = o.flag;
    ctx.beginPath();
    ctx.moveTo(mx + 2, -sw * 1.36);
    ctx.quadraticCurveTo(mx + 14, -sw * 1.36 + Math.sin(S.t * 6) * 2, mx + 20, -sw * 1.3);
    ctx.lineTo(mx + 2, -sw * 1.22);
    ctx.closePath(); ctx.fill();
  }
  if (o.pirate) { // skull-ish dark pennant + red lanterns
    ctx.fillStyle = '#111118';
    ctx.beginPath(); ctx.moveTo(-14, -34); ctx.lineTo(4, -30); ctx.lineTo(-14, -25); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ff5a4a';
    ctx.beginPath(); ctx.arc(-40, 0, 3.4, 0, 7); ctx.fill();
  }
  ctx.restore();
}

function drawSea(cam) {
  const dayPhase = (S.dayFloat % 1); // 0 dawn .. 0.5 dusk .. 1 dawn
  const daylight = clamp(Math.sin(dayPhase * Math.PI) * 1.25, 0.12, 1);
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  const top = mixColor([10, 74, 92], [16, 110, 128], daylight);
  const bot = mixColor([6, 44, 66], [10, 84, 104], daylight);
  grad.addColorStop(0, top); grad.addColorStop(1, bot);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  // chart speckles + wave arcs (world-anchored grid)
  const step = 150;
  const x0 = Math.floor((cam.x - W / cam.zoom / 2) / step) * step;
  const y0 = Math.floor((cam.y - H / cam.zoom / 2) / step) * step;
  ctx.strokeStyle = 'rgba(190,235,225,0.20)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  for (let gx = x0; gx < cam.x + W / cam.zoom / 2 + step; gx += step) {
    for (let gy = y0; gy < cam.y + H / cam.zoom / 2 + step; gy += step) {
      const rand = rng((gx * 31 + gy * 17) | 0);
      const [sx, sy] = toScreen(cam, gx + rand() * 90, gy + rand() * 90);
      const w = (16 + rand() * 20) * cam.zoom;
      const ph = Math.sin(S.t * 1.4 + gx * 0.01 + gy * 0.013) * 3;
      ctx.beginPath(); ctx.arc(sx, sy + ph, w, Math.PI * 1.12, Math.PI * 1.62); ctx.stroke();
      ctx.beginPath(); ctx.arc(sx + w * 0.7, sy + 7 * cam.zoom + ph, w * 0.62, Math.PI * 1.12, Math.PI * 1.62); ctx.stroke();
    }
  }
  // compass roses on the chart
  for (const [rx, ry] of [[900, 300], [2550, 2250], [300, 1250]]) {
    const [sx, sy] = toScreen(cam, rx, ry);
    if (sx < -120 || sx > W + 120 || sy < -120 || sy > H + 120) continue;
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(S.t * 0.02);
    ctx.strokeStyle = 'rgba(255,243,214,0.35)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(0, 0, 44 * cam.zoom, 0, 7); ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, len = (i % 2 ? 26 : 46) * cam.zoom;
      ctx.fillStyle = i % 2 ? 'rgba(255,243,214,0.3)' : 'rgba(232,182,76,0.55)';
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * len, Math.sin(a) * len);
      ctx.lineTo(Math.cos(a + 0.16) * 9 * cam.zoom, Math.sin(a + 0.16) * 9 * cam.zoom);
      ctx.lineTo(Math.cos(a - 0.16) * 9 * cam.zoom, Math.sin(a - 0.16) * 9 * cam.zoom);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  return daylight;
}
function mixColor(a, b, t) {
  return `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], t))).join(',')})`;
}
function drawStorm(cam) {
  const sxWorld = stormX(S.dayFloat);
  const [sx] = toScreen(cam, sxWorld, 0);
  if (sx > W + 60) return;
  const grad = ctx.createLinearGradient(sx - 190 * cam.zoom, 0, sx + 320 * cam.zoom, 0);
  grad.addColorStop(0, 'rgba(46,32,84,0)');
  grad.addColorStop(0.38, 'rgba(52,36,96,0.55)');
  grad.addColorStop(0.62, 'rgba(34,24,72,0.88)');
  grad.addColorStop(1, 'rgba(16,12,44,0.97)');
  ctx.fillStyle = grad;
  ctx.fillRect(Math.max(0, sx - 190 * cam.zoom), 0, W, H);
  // rolling cloud wall
  const rand = rng(999);
  for (let i = 0; i < 26; i++) {
    const cy = (i / 26) * H + Math.sin(S.t * 0.7 + i * 1.7) * 14;
    const cx = sx + Math.sin(i * 2.39 + S.t * 0.4) * 46 * cam.zoom;
    const r = (70 + rand() * 90) * cam.zoom;
    ctx.fillStyle = i % 3 ? 'rgba(58,42,104,0.75)' : 'rgba(38,28,80,0.85)';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(150,130,220,0.20)';
    ctx.beginPath(); ctx.arc(cx - r * 0.3, cy - r * 0.34, r * 0.55, 0, 7); ctx.fill();
  }
  // lightning
  const flash = Math.sin(S.t * 2.7) > 0.965 || (SHOT === '1') || (SHOT === '3');
  if (flash) {
    const lx = sx + 90 * cam.zoom, ly = H * 0.16;
    ctx.strokeStyle = 'rgba(255,246,200,0.95)'; ctx.lineWidth = 3.4; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(lx, ly);
    ctx.lineTo(lx - 16, ly + 64); ctx.lineTo(lx + 6, ly + 70); ctx.lineTo(lx - 22, ly + 150);
    ctx.stroke();
    ctx.fillStyle = 'rgba(220,210,255,0.13)'; ctx.fillRect(0, 0, W, H);
  }
  // rain streaks near the wall
  ctx.strokeStyle = 'rgba(190,200,255,0.4)'; ctx.lineWidth = 1.6;
  const rrand = rng(4242);
  for (let i = 0; i < 60; i++) {
    const rx = sx - 130 * cam.zoom + rrand() * 330 * cam.zoom;
    const ry = ((rrand() * H + S.t * 420) % H);
    ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 7, ry + 22); ctx.stroke();
  }
}
function drawRoute(cam) {
  // golden dashed route: ship -> current objective
  const q = QUESTS[S.quest];
  let target = null;
  if (S.hasMap) target = REEF;
  else if (q) target = ISLANDS[PORTS[q.to].island];
  if (!target) return;
  const [x1, y1] = toScreen(cam, S.ship.x, S.ship.y);
  const [x2, y2] = toScreen(cam, target.x, target.y);
  ctx.save();
  ctx.strokeStyle = 'rgba(255,205,92,0.9)'; ctx.lineWidth = 3.4;
  ctx.setLineDash([13, 11]); ctx.lineDashOffset = -S.t * 46;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo((x1 + x2) / 2, Math.min(y1, y2) - 90, x2, y2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#ffcd5c';
  ctx.beginPath(); ctx.arc(x2, y2, 7, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,92,0.7)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x2, y2, 13 + Math.sin(S.t * 3) * 3, 0, 7); ctx.stroke();
  ctx.restore();
}
function drawReef(cam) {
  const [x, y] = toScreen(cam, REEF.x, REEF.y);
  const r = REEF.r * cam.zoom;
  if (x < -r * 2 || x > W + r * 2 || y < -r * 2 || y > H + r * 2) return;
  ctx.fillStyle = 'rgba(120,220,205,0.4)';
  blobPath(x, y, r, 777, 0.3); ctx.fill();
  const rand = rng(555);
  for (let i = 0; i < 16; i++) {
    const a = rand() * Math.PI * 2, d = rand() * r * 0.8;
    ctx.fillStyle = i % 3 ? '#e88ca0' : '#f2b880';
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, (5 + rand() * 8) * cam.zoom, 0, 7); ctx.fill();
  }
  // golden crown silhouette above the reef
  ctx.save(); ctx.translate(x, y - r * 0.42 + Math.sin(S.t * 1.6) * 4 * cam.zoom); ctx.scale(cam.zoom, cam.zoom);
  ctx.fillStyle = '#e8b64c';
  ctx.beginPath();
  ctx.moveTo(-30, 12); ctx.lineTo(-30, -14); ctx.lineTo(-14, 0); ctx.lineTo(0, -22);
  ctx.lineTo(14, 0); ctx.lineTo(30, -14); ctx.lineTo(30, 12); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c24e5e';
  ctx.beginPath(); ctx.arc(0, 3, 5, 0, 7); ctx.fill();
  ctx.restore();
  ctx.font = `700 ${Math.max(13, 16 * cam.zoom)}px Georgia, serif`;
  ctx.textAlign = 'center'; ctx.fillStyle = '#ffe9b0';
  ctx.fillText(REEF.name, x, y + r * 0.95);
}
function panel(x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r || 14);
  ctx.fillStyle = 'rgba(10,38,52,0.82)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,122,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();
}
function drawHUD() {
  const day = Math.min(WORLD.days, Math.floor(S.dayFloat));
  if (SHOT === '1') {
    // cover HUD: only Day, gold, one commission banner
    panel(22, 20, 300, 74, 16);
    ctx.textAlign = 'left'; ctx.fillStyle = '#fff3d6';
    ctx.font = '700 34px Georgia, serif';
    ctx.fillText(`Day ${day} of 12`, 42, 58);
    ctx.font = '700 24px Georgia, serif'; ctx.fillStyle = '#ffd97a';
    ctx.fillText(`${S.gold} gold`, 42, 86);
    const q = QUESTS[S.quest];
    if (q) {
      const text = `Commission: ${q.qty} ${GOODS[q.good].name} -> ${PORTS[q.to].name}  (+${q.reward}g)`;
      ctx.font = '700 21px Georgia, serif';
      const w = ctx.measureText(text).width + 44;
      panel(W / 2 - w / 2, H - 66, w, 46, 23);
      ctx.textAlign = 'center'; ctx.fillStyle = '#fff3d6';
      ctx.fillText(text, W / 2, H - 36);
    }
    return;
  }
  panel(18, 16, 330, 96, 16);
  ctx.textAlign = 'left'; ctx.fillStyle = '#fff3d6';
  ctx.font = '700 27px Georgia, serif';
  ctx.fillText(`Day ${day} / 12`, 38, 50);
  ctx.font = '700 21px Georgia, serif'; ctx.fillStyle = '#ffd97a';
  ctx.fillText(`${S.gold} gold`, 190, 50);
  // hull bar
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(38, 64, 290, 13);
  const hf = clamp(S.ship.hull / S.ship.maxHull, 0, 1);
  ctx.fillStyle = hf > 0.35 ? '#57b877' : '#e05a4a';
  ctx.fillRect(38, 64, 290 * hf, 13);
  ctx.font = '600 14px Georgia, serif'; ctx.fillStyle = '#fff3d6';
  ctx.fillText(`Hull ${Math.max(0, Math.ceil(S.ship.hull))}/${S.ship.maxHull}   Cargo ${cargoUsed()}/${S.holdCap}${S.hasMap ? '   Map held' : ''}`, 38, 98);
  // objective banner
  const q = QUESTS[S.quest];
  const obj = S.hasMap ? 'Sail southwest to the Sunken Crown Reef!'
    : q ? `Commission: ${q.text} — ${q.qty} ${GOODS[q.good].name} to ${PORTS[q.to].name} (+${q.reward}g)`
    : `Earn ${MAP_COST}g and buy the treasure map at any port.`;
  ctx.font = '700 19px Georgia, serif';
  const w = Math.min(W - 40, ctx.measureText(obj).width + 44);
  panel(W / 2 - w / 2, H - 62, w, 44, 22);
  ctx.textAlign = 'center'; ctx.fillStyle = '#fff3d6';
  ctx.fillText(obj, W / 2, H - 34);
  if (S.nearPort >= 0 && S.mode === 'sail') {
    ctx.font = '700 22px Georgia, serif';
    const t = `Press E to dock at ${PORTS[S.nearPort].name}`;
    const tw = ctx.measureText(t).width + 48;
    panel(W / 2 - tw / 2, H - 122, tw, 48, 24);
    ctx.fillStyle = '#ffd97a'; ctx.fillText(t, W / 2, H - 91);
  }
  if (S.msg && S.msgT > 0) {
    ctx.font = '600 19px Georgia, serif';
    const mw = Math.min(W - 40, ctx.measureText(S.msg).width + 44);
    panel(W / 2 - mw / 2, 122, mw, 42, 21);
    ctx.fillStyle = '#fff3d6'; ctx.fillText(S.msg, W / 2, 150);
  }
  drawMinimap();
}
function drawMinimap() {
  const mw = 218, mh = 164, mx = W - mw - 18, my = 16;
  panel(mx - 6, my - 6, mw + 12, mh + 12, 14);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(mx, my, mw, mh, 10); ctx.clip();
  ctx.fillStyle = '#0d5468'; ctx.fillRect(mx, my, mw, mh);
  const sx = mw / WORLD.w, sy = mh / WORLD.h;
  const storm = stormX(S.dayFloat);
  ctx.fillStyle = 'rgba(52,36,96,0.85)';
  ctx.fillRect(mx + storm * sx, my, mw, mh);
  ISLANDS.forEach((isl, i) => {
    if (!S.discovered[i] && !SHOT) return;
    ctx.fillStyle = isl.port >= 0 ? '#ffd97a' : '#9fd8b4';
    ctx.beginPath(); ctx.arc(mx + isl.x * sx, my + isl.y * sy, isl.port >= 0 ? 4.4 : 3.2, 0, 7); ctx.fill();
  });
  ctx.fillStyle = '#e8b64c';
  ctx.beginPath(); ctx.arc(mx + REEF.x * sx, my + REEF.y * sy, 4.6, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(mx + S.ship.x * sx, my + S.ship.y * sy, 4.2, 0, 7); ctx.fill();
  ctx.strokeStyle = '#e05a4a'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(mx + S.ship.x * sx, my + S.ship.y * sy, 7, 0, 7); ctx.stroke();
  ctx.restore();
  ctx.font = '600 13px Georgia, serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#fff3d6';
  ctx.fillText('M — full chart', mx + 2, my + mh + 26);
}

function drawTrade() {
  tradeButtons = [];
  const pw = Math.min(860, W - 48), ph = Math.min(600, H - 40);
  const px = W / 2 - pw / 2, py = H / 2 - ph / 2;
  ctx.fillStyle = 'rgba(6,26,38,0.45)'; ctx.fillRect(0, 0, W, H);
  panel(px, py, pw, ph, 20);
  ctx.textAlign = 'left'; ctx.fillStyle = '#fff3d6';
  ctx.font = '700 32px Georgia, serif';
  ctx.fillText(`${PORTS[S.dockPort].name} — trading post`, px + 30, py + 48);
  ctx.font = '700 21px Georgia, serif'; ctx.fillStyle = '#ffd97a'; ctx.textAlign = 'right';
  ctx.fillText(`${S.gold} gold · cargo ${cargoUsed()}/${S.holdCap}`, px + pw - 30, py + 48);
  ctx.textAlign = 'left';
  // goods table
  const rowH = 47, top = py + 76;
  ctx.font = '600 16px Georgia, serif'; ctx.fillStyle = 'rgba(255,243,214,0.75)';
  ctx.fillText('GOOD', px + 34, top);
  ctx.fillText('BUY', px + pw * 0.42, top);
  ctx.fillText('SELL', px + pw * 0.56, top);
  ctx.fillText('ABOARD', px + pw * 0.7, top);
  GOODS.forEach((g, i) => {
    const y = top + 14 + i * rowH;
    if (i % 2 === 0) { ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(px + 18, y - 6, pw - 36, rowH - 4); }
    ctx.fillStyle = g.color;
    ctx.beginPath(); ctx.arc(px + 44, y + 17, 10, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff3d6'; ctx.font = '700 21px Georgia, serif';
    ctx.fillText(`${i + 1}. ${g.name}`, px + 66, y + 24);
    const buy = priceAt(S.dockPort, i, S.dayFloat);
    const sell = Math.floor(buy * 0.92);
    const trend = trendAt(S.dockPort, i, S.dayFloat);
    ctx.fillStyle = '#ffd97a';
    ctx.fillText(`${buy}g`, px + pw * 0.42, y + 24);
    ctx.fillStyle = trend > 0 ? '#7fe0a0' : trend < 0 ? '#ff9a8a' : 'rgba(255,243,214,0.6)';
    ctx.fillText(trend > 0 ? '▲' : trend < 0 ? '▼' : '—', px + pw * 0.42 + 62, y + 24);
    ctx.fillStyle = '#fff3d6';
    ctx.fillText(`${sell}g`, px + pw * 0.56, y + 24);
    ctx.fillText(`${S.cargo[i]}`, px + pw * 0.72, y + 24);
    // buy / sell buttons
    const bx = px + pw - 196;
    for (const [label, dx, fn] of [['BUY', 0, () => buyGood(i, 1)], ['SELL', 92, () => sellGood(i, 1)]]) {
      ctx.fillStyle = label === 'BUY' ? 'rgba(87,184,119,0.85)' : 'rgba(217,106,74,0.85)';
      ctx.beginPath(); ctx.roundRect(bx + dx, y + 2, 84, 34, 9); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = '700 16px Georgia, serif'; ctx.textAlign = 'center';
      ctx.fillText(label, bx + dx + 42, y + 24);
      ctx.textAlign = 'left';
      tradeButtons.push({ x: bx + dx, y: y + 2, w: 84, h: 34, fn });
    }
  });
  // upgrades + map + repair row
  const uy = top + 14 + 6 * rowH + 16;
  const keysHint = ['Q', 'W', 'R', 'T'];
  UPGRADES.forEach((u, i) => {
    const bw = (pw - 60 - 3 * 12) / 4;
    const bx = px + 30 + i * (bw + 12);
    const tier = S.upgrades[i];
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath(); ctx.roundRect(bx, uy, bw, 76, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,122,0.4)'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = '#fff3d6'; ctx.font = '700 19px Georgia, serif';
    ctx.fillText(`${keysHint[i]} ${u.name} ${'●'.repeat(tier)}${'○'.repeat(3 - tier)}`, bx + 14, uy + 28);
    ctx.font = '600 15px Georgia, serif'; ctx.fillStyle = 'rgba(255,243,214,0.8)';
    ctx.fillText(u.desc, bx + 14, uy + 50);
    ctx.fillStyle = '#ffd97a'; ctx.font = '700 16px Georgia, serif';
    ctx.fillText(tier >= 3 ? 'MAX' : `${u.cost[tier]}g`, bx + 14, uy + 69);
    tradeButtons.push({ x: bx, y: uy, w: bw, h: 76, fn: () => buyUpgrade(i) });
  });
  const by = uy + 92;
  const mapLabel = S.hasMap ? 'Treasure map held — sail southwest!' : `F — Buy treasure map (${MAP_COST}g)`;
  for (const [label, dx, w2, fn] of [[mapLabel, 0, pw * 0.56, buyMap], ['G — Repair hull', pw * 0.56 + 14, pw - 60 - pw * 0.56 - 14, repair]]) {
    ctx.fillStyle = 'rgba(232,182,76,0.9)';
    ctx.beginPath(); ctx.roundRect(px + 30 + dx, by, w2, 44, 12); ctx.fill();
    ctx.fillStyle = '#3a2a10'; ctx.font = '700 19px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText(label, px + 30 + dx + w2 / 2, by + 29);
    ctx.textAlign = 'left';
    tradeButtons.push({ x: px + 30 + dx, y: by, w: w2, h: 44, fn });
  }
  ctx.font = '600 16px Georgia, serif'; ctx.fillStyle = 'rgba(255,243,214,0.75)';
  ctx.fillText('1-6 buy · Shift+1-6 sell · Q/W/R/T upgrades · F map · G repair · E sail away', px + 30, py + ph - 18);
  if (S.msg && S.msgT > 0) {
    ctx.font = '700 19px Georgia, serif'; ctx.fillStyle = '#ffd97a'; ctx.textAlign = 'right';
    ctx.fillText(S.msg, px + pw - 30, py + ph - 44);
    ctx.textAlign = 'left';
  }
}
function drawChart() {
  ctx.fillStyle = 'rgba(6,26,38,0.55)'; ctx.fillRect(0, 0, W, H);
  const pw = Math.min(1060, W - 40), ph = Math.min(720, H - 40);
  const px = W / 2 - pw / 2, py = H / 2 - ph / 2;
  ctx.fillStyle = '#f2e3bc';
  ctx.beginPath(); ctx.roundRect(px, py, pw, ph, 18); ctx.fill();
  ctx.strokeStyle = '#b5854d'; ctx.lineWidth = 3; ctx.stroke();
  const mx = px + 36, my = py + 64, mw = pw - 72, mh = ph - 110;
  const sea = ctx.createLinearGradient(mx, my, mx + mw, my + mh);
  sea.addColorStop(0, '#cfe8dd'); sea.addColorStop(1, '#9fc9c4');
  ctx.fillStyle = sea; ctx.fillRect(mx, my, mw, mh);
  ctx.strokeStyle = 'rgba(90,130,130,0.25)'; ctx.lineWidth = 1;
  for (let gx = 1; gx < 8; gx++) { ctx.beginPath(); ctx.moveTo(mx + mw * gx / 8, my); ctx.lineTo(mx + mw * gx / 8, my + mh); ctx.stroke(); }
  for (let gy = 1; gy < 6; gy++) { ctx.beginPath(); ctx.moveTo(mx, my + mh * gy / 6); ctx.lineTo(mx + mw, my + mh * gy / 6); ctx.stroke(); }
  const sx = mw / WORLD.w, sy = mh / WORLD.h;
  const storm = stormX(S.dayFloat);
  const stormPx = mx + storm * sx;
  // jagged storm wall swallowing the east
  const sg = ctx.createLinearGradient(stormPx, my, mx + mw, my);
  sg.addColorStop(0, 'rgba(74,52,128,0.88)'); sg.addColorStop(1, 'rgba(30,20,64,0.96)');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.moveTo(mx + mw, my);
  for (let y = my; y <= my + mh; y += 18) {
    const jag = Math.sin(y * 0.11) * 22 + Math.sin(y * 0.031 + 2) * 30;
    ctx.lineTo(stormPx + jag, y);
  }
  ctx.lineTo(mx + mw, my + mh);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(210,190,255,0.75)'; ctx.lineWidth = 2.4;
  ctx.beginPath();
  for (let y = my; y <= my + mh; y += 18) {
    const jag = Math.sin(y * 0.11) * 22 + Math.sin(y * 0.031 + 2) * 30;
    if (y === my) ctx.moveTo(stormPx + jag, y); else ctx.lineTo(stormPx + jag, y);
  }
  ctx.stroke();
  ctx.save();
  ctx.translate(mx + mw - 34, my + mh / 2); ctx.rotate(Math.PI / 2);
  ctx.fillStyle = 'rgba(235,225,255,0.95)'; ctx.font = '700 21px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('T H E   S T O R M', 0, 0);
  ctx.restore();
  const labelOff = {
    'Emberpeak': [0, 1], 'Verdant Quay': [0, 1], 'Frostveil': [0, -1],
    'Saffron Dunes': [0, -1], 'Crystal Lantern': [0, 1], 'Rumrunner Cay': [0, 1],
    'Saltpan Atoll': [0, 1], 'Glacier Teeth': [0, 1], 'Silkstrand': [0, -1],
    'Cinder Shoals': [-1, 1], 'Pale Beacon': [0, -1], 'Turtleback Isle': [0, -1],
  };
  ISLANDS.forEach((isl, i) => {
    const x = mx + isl.x * sx, y = my + isl.y * sy, r = Math.max(13, isl.r * sx * 0.62);
    const known = SHOT || S.discovered[i];
    const seed = i * 2.399;
    // irregular coastline: sand rim + land blob
    for (const [rr, col] of [[r * 1.18, '#e8d49a'], [r, known ? BIOME[isl.biome].land : 'rgba(90,110,110,0.55)']]) {
      ctx.fillStyle = col;
      ctx.beginPath();
      for (let a = 0; a <= Math.PI * 2 + 0.1; a += 0.42) {
        const wob = 1 + 0.22 * Math.sin(a * 3 + seed) + 0.13 * Math.sin(a * 5 + seed * 2);
        const vx = x + Math.cos(a) * rr * wob, vy = y + Math.sin(a) * rr * 0.78 * wob;
        if (a === 0) ctx.moveTo(vx, vy); else ctx.lineTo(vx, vy);
      }
      ctx.closePath(); ctx.fill();
    }
    if (known) {
      ctx.save(); ctx.translate(x, y);
      if (isl.biome === 'volcano') {
        ctx.fillStyle = '#5a4038';
        ctx.beginPath(); ctx.moveTo(-r * 0.55, r * 0.4); ctx.lineTo(0, -r * 0.72); ctx.lineTo(r * 0.55, r * 0.4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ff8a3c';
        ctx.beginPath(); ctx.ellipse(0, -r * 0.66, r * 0.17, r * 0.08, 0, 0, 7); ctx.fill();
      } else if (isl.biome === 'jungle') {
        ctx.fillStyle = '#1f6b3a';
        for (const [tx, ty, tr] of [[-0.35, 0.1, 0.34], [0.05, -0.28, 0.42], [0.4, 0.18, 0.3]]) {
          ctx.beginPath(); ctx.arc(tx * r, ty * r, tr * r, 0, 7); ctx.fill();
        }
      } else if (isl.biome === 'ice') {
        ctx.fillStyle = '#eaf6ff';
        for (const [tx, th] of [[-0.4, 0.55], [0, 0.85], [0.4, 0.6]]) {
          ctx.beginPath(); ctx.moveTo(tx * r - r * 0.22, r * 0.42); ctx.lineTo(tx * r, -th * r); ctx.lineTo(tx * r + r * 0.22, r * 0.42); ctx.closePath(); ctx.fill();
        }
      } else if (isl.biome === 'desert') {
        ctx.strokeStyle = '#b5854d'; ctx.lineWidth = 2.4;
        for (const dy of [-0.25, 0.05, 0.35]) {
          ctx.beginPath(); ctx.arc(0, dy * r + r * 0.5, r * 0.55, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
        }
      } else {
        ctx.fillStyle = '#7fd8e8';
        ctx.beginPath(); ctx.moveTo(0, -r * 0.85); ctx.lineTo(r * 0.3, 0); ctx.lineTo(0, r * 0.55); ctx.lineTo(-r * 0.3, 0); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#fff3c4';
        ctx.beginPath(); ctx.arc(0, -r * 0.1, r * 0.16, 0, 7); ctx.fill();
      }
      ctx.restore();
    }
    if (isl.port >= 0) {
      ctx.fillStyle = '#c24e5e'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(x + r * 0.72, y + r * 0.55, 5, 0, 7); ctx.fill(); ctx.stroke();
    }
    const off = labelOff[isl.name] || [0, 1];
    ctx.font = '700 15px Georgia, serif'; ctx.textAlign = 'center';
    const lx = x + off[0] * r * 0.9, ly = y + off[1] * (r + 16) + (off[1] < 0 ? 4 : 0);
    ctx.strokeStyle = 'rgba(242,227,188,0.9)'; ctx.lineWidth = 3.5;
    ctx.strokeText(known ? isl.name : '?', lx, ly);
    ctx.fillStyle = '#4a3a20';
    ctx.fillText(known ? isl.name : '?', lx, ly);
  });
  // reef + ship + route
  ctx.fillStyle = '#e8b64c'; ctx.strokeStyle = '#8a6420'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(mx + REEF.x * sx, my + REEF.y * sy, 9, 0, 7); ctx.fill(); ctx.stroke();
  ctx.font = '700 15px Georgia, serif'; ctx.textAlign = 'left';
  ctx.strokeStyle = 'rgba(242,227,188,0.9)'; ctx.lineWidth = 3.5;
  ctx.strokeText(REEF.name, mx + REEF.x * sx + 15, my + REEF.y * sy + 5);
  ctx.fillStyle = '#4a3a20';
  ctx.fillText(REEF.name, mx + REEF.x * sx + 15, my + REEF.y * sy + 5);
  const q = QUESTS[S.quest];
  const target = S.hasMap ? REEF : q ? ISLANDS[PORTS[q.to].island] : null;
  if (target) {
    ctx.strokeStyle = 'rgba(194,78,94,0.9)'; ctx.lineWidth = 2.8; ctx.setLineDash([8, 7]);
    ctx.beginPath();
    ctx.moveTo(mx + S.ship.x * sx, my + S.ship.y * sy);
    ctx.lineTo(mx + target.x * sx, my + target.y * sy);
    ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#c24e5e'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.arc(mx + S.ship.x * sx, my + S.ship.y * sy, 7, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#4a3a20'; ctx.font = '700 30px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText(`Saltwind Archipelago — Day ${Math.min(12, Math.floor(S.dayFloat))} of 12`, W / 2, py + 42);
  ctx.font = '600 16px Georgia, serif';
  ctx.fillText('Red dots are ports · gold is the Crown Reef · M to close', W / 2, py + ph - 18);
}
function drawTitle(cam) {
  ctx.fillStyle = 'rgba(6,26,38,0.34)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(8,40,52,0.6)';
  ctx.font = '700 76px Georgia, serif';
  ctx.fillText('Saltwind Archipelago', W / 2 + 3, H * 0.3 + 3);
  ctx.fillStyle = '#fff3d6';
  ctx.fillText('Saltwind Archipelago', W / 2, H * 0.3);
  ctx.font = 'italic 700 27px Georgia, serif'; ctx.fillStyle = '#ffd97a';
  ctx.fillText('trade low, sail fast, outrun the storm', W / 2, H * 0.3 + 46);
  const lines = [
    '12 islands · 6 ports · 6 goods · 9 commissions · 4 upgrade lines',
    'Buy low, sell high, upgrade your ship, buy the treasure map (800g),',
    'and reach the Sunken Crown Reef before the storm eats the sea — 12 days.',
    '',
    'WASD sail · Shift catch the wind · E dock & trade · Space broadside · M chart',
  ];
  ctx.font = '600 21px Georgia, serif'; ctx.fillStyle = '#fff3d6';
  lines.forEach((l, i) => ctx.fillText(l, W / 2, H * 0.46 + i * 32));
  const pulse = 0.75 + Math.sin(S.t * 3) * 0.25;
  ctx.font = '700 30px Georgia, serif';
  ctx.fillStyle = `rgba(255,217,122,${pulse})`;
  ctx.fillText('Click or press Enter to set sail', W / 2, H * 0.82);
}
function drawEnd() {
  ctx.fillStyle = 'rgba(6,26,38,0.55)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = '700 64px Georgia, serif'; ctx.fillStyle = '#fff3d6';
  ctx.fillText(S.mode === 'won' ? 'The Crown Is Yours' : 'The Storm Prevails', W / 2, H * 0.36);
  ctx.font = '600 24px Georgia, serif'; ctx.fillStyle = '#ffd97a';
  const stats = `Day ${Math.min(12, Math.floor(S.dayFloat))} · ${S.gold} gold · earned ${S.earned}g · pirates sunk ${S.kills} · commissions ${S.questDone.length}/9 · islands found ${S.discovered.filter(Boolean).length}/12`;
  ctx.fillText(stats, W / 2, H * 0.36 + 54);
  ctx.font = '700 26px Georgia, serif'; ctx.fillStyle = '#fff3d6';
  ctx.fillText('Press Enter for a new voyage', W / 2, H * 0.36 + 120);
}
function render() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const cam = camera();
  if (S.shake > 0) {
    ctx.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake);
  }
  const daylight = drawSea(cam);
  drawReef(cam);
  for (const isl of ISLANDS) drawIsland(isl, cam);
  drawRoute(cam);
  // pirates
  for (const p of S.pirates) {
    const [x, y] = toScreen(cam, p.x, p.y);
    drawShip(x, y, p.heading, cam.zoom * (p.kind === 2 ? 1.25 : 0.95), {
      sail: '#4a4258', hull: '#2c2833', trim: '#8a2f3a', flag: '#111118', pirate: true,
    });
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(x - 26, y - 58 * cam.zoom, 52, 6);
    ctx.fillStyle = '#e05a4a'; ctx.fillRect(x - 26, y - 58 * cam.zoom, 52 * clamp(p.hp / p.maxHp, 0, 1), 6);
    ctx.font = '700 13px Georgia, serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffd9d0';
    ctx.fillText(PIRATE_KINDS[p.kind].name, x, y - 64 * cam.zoom);
  }
  // player ship (bigger on the cover shot)
  const [sx2, sy2] = toScreen(cam, S.ship.x, S.ship.y);
  drawShip(sx2, sy2, S.ship.heading, cam.zoom * (SHOT === '1' ? 4.1 : 1.12), {});
  // cannonballs + particles + floaters
  for (const b of S.balls) {
    const [x, y] = toScreen(cam, b.x, b.y);
    ctx.fillStyle = b.foe ? '#2c2833' : '#3a3a44';
    ctx.beginPath(); ctx.arc(x, y, 4.6, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,190,90,0.8)';
    ctx.beginPath(); ctx.arc(x - b.vx * 0.016, y - b.vy * 0.016, 3, 0, 7); ctx.fill();
  }
  for (const p of S.particles) {
    const [x, y] = toScreen(cam, p.x, p.y);
    ctx.globalAlpha = clamp(1 - p.t / p.life, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(x, y, p.r * cam.zoom, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.font = '700 20px Georgia, serif'; ctx.textAlign = 'center';
  for (const f of S.floaters) {
    const [x, y] = toScreen(cam, f.x, f.y);
    ctx.globalAlpha = clamp(1.6 - f.t, 0, 1);
    ctx.fillStyle = 'rgba(8,40,52,0.7)'; ctx.fillText(f.text, x + 1, y + 1);
    ctx.fillStyle = f.color; ctx.fillText(f.text, x, y);
  }
  ctx.globalAlpha = 1;
  drawStorm(cam);
  // night tint + vignette
  if (daylight < 0.92) { ctx.fillStyle = `rgba(10,16,52,${(0.92 - daylight) * 0.42})`; ctx.fillRect(0, 0, W, H); }
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.78);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(4,24,36,0.42)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);

  if (S.mode === 'title') drawTitle(cam);
  else if (S.mode === 'won' || S.mode === 'lost') drawEnd();
  else if (S.mode === 'trade') drawTrade();
  else if (S.mode === 'chart') drawChart();
  else drawHUD();
}

// ---------- deterministic screenshot scenes (?shot=1..4) ----------
function setupShot() {
  S = freshState();
  S.discovered = ISLANDS.map(() => true);
  if (SHOT === '1') {
    // cover: big ship foreground, volcano + jungle port + ice island, storm right
    S.mode = 'sail'; S.dayFloat = 5.34; S.gold = 1240; S.quest = 1;
    S.ship = { x: 1505, y: 1290, vx: 120, vy: -40, heading: -0.42, hull: 100, maxHull: 100 };
    S.cargo = [0, 2, 4, 0, 1, 0];
    for (let i = 0; i < 26; i++) {
      S.particles.push({ x: S.ship.x - 40 - i * 13, y: S.ship.y + 16 + Math.sin(i) * 7, vx: 0, vy: 0, t: i / 40, life: 1.4, color: 'rgba(255,255,255,0.55)', r: 2.2 + i * 0.16 });
    }
  } else if (SHOT === '2') {
    S.mode = 'trade'; S.dayFloat = 3.62; S.gold = 986; S.dockPort = 0; S.quest = 0;
    S.ship = { x: 1080, y: 1420, vx: 0, vy: 0, heading: -Math.PI / 2, hull: 86, maxHull: 100 };
    S.cargo = [1, 3, 4, 0, 2, 0]; S.upgrades = [1, 0, 1, 0];
    say('Rum is cheap here — Silkstrand pays triple.');
  } else if (SHOT === '3') {
    S.mode = 'sail'; S.dayFloat = 7.4; S.gold = 1730; S.quest = 4;
    S.ship = { x: 1290, y: 1210, vx: -90, vy: 30, heading: Math.PI + 0.32, hull: 54, maxHull: 140 };
    S.upgrades = [2, 1, 2, 1];
    const a = spawnPirate(1); a.x = 1580; a.y = 1010; a.heading = 2.6; a.hp = 26;
    const b = spawnPirate(2); b.x = 1620; b.y = 1420; b.heading = 3.4; b.hp = 96;
    for (let i = 0; i < 7; i++) {
      S.balls.push({ x: 1400 + i * 26, y: 1120 - i * 8, vx: -430, vy: 60, t: 0.2, foe: true, dmg: 8 });
      S.balls.push({ x: 1220 + i * 26, y: 1290 + i * 12, vx: 520, vy: 90, t: 0.2, foe: false, dmg: 17 });
    }
    burst(1315, 1195, 16, '#ffb37a');
    floater(S.ship.x, S.ship.y - 70, '-14 hull', '#ff9a6a');
    say('Flagship broadside! Inside the storm edge — sail west!');
  } else if (SHOT === '4') {
    S.mode = 'chart'; S.dayFloat = 6.3; S.gold = 1510; S.quest = 5; S.hasMap = false;
    S.ship = { x: 1560, y: 1500, vx: 0, vy: 0, heading: 0.4, hull: 92, maxHull: 100 };
  }
  S.t = 12.5;
}
if (SHOT) setupShot();

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!SHOT) update(dt);
  else { S.t += dt; for (const f of S.floaters) f.t += dt * 0.25; }
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
