/* =====================================================================
   RNA world map: a blend of the places early RNA might have formed.
   Built from the "RNA world environments" notes:
     a tide-pool lagoon in the middle; white chimneys (a pore maze with nursery pockets) sinking west
     to black smokers; a volcanic island east with hot spring terraces, spillways and geysers, clay
     flats at its base and UV shallows on its beaches; a cold corner of ice veins; pumice rafts drifting
     on the currents; meteorites anywhere; and the dilute open ocean as a desert at the edges.
   The terrain is a grid of 50 px cells. It is drawn in 500 px chunks that are rendered once, cached,
   and only drawn when on screen, so a big map costs about the same as a small one.
   ===================================================================== */
/* a factory: the browser uses the default instance; a server room makes its own with SoupMap.create() */
const makeSoupMap = () => {
'use strict';
const TAU = Math.PI * 2;
/* the size is fixed for the classic map; a generated world (worldgen.js) can be smaller, so W/H/GW/GH are reset per map */
const BASE_W = 9200, BASE_H = 6000, CELL = 50, CH = 10, CR = 0.8;
let W = BASE_W, H = BASE_H, GW = W / CELL, GH = H / CELL;
/* ground types, places and regions: biomes.js */
const BIO = window.SoupBiomes, CELLS = BIO.CELLS, K = BIO.K, MIX = BIO.MIX;
const SOLID = CELLS.map(c => c.solid ? 1 : 0), COL = CELLS.map(c => c.color);
const byLayer = list => list.sort((a, b) => CELLS[a].layer - CELLS[b].layer);
const WATER_LAYERS = byLayer(CELLS.map((c, i) => i).filter(i => CELLS[i].layer && !CELLS[i].edge));
const WALL_LAYERS = byLayer(CELLS.map((c, i) => i).filter(i => CELLS[i].edge));
const LABELS = [];

/* ---------- seeded randomness and smooth noise ---------- */
let seed = 1;
const rng = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const rr = (a, b) => a + rng() * (b - a);
let lat = null;
function noise(x, y){
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const g = (i, j) => lat[((i & 63) * 64 + (j & 63))];
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = g(xi, yi), b = g(xi + 1, yi), c = g(xi, yi + 1), d = g(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y) => (noise(x, y) + 0.5 * noise(x * 2.1, y * 2.1) + 0.25 * noise(x * 4.3, y * 4.3)) / 1.75;

/* ---------- state ---------- */
let grid = null, flows = [], pools = [], springs = [], smokers = [], geysers = [], rafts = [], craters = [], meteors = [], uvFlashes = [];
/* dents: where meteorites have struck this round, the ground is lowered in a bowl (walls there can be breached), and
   stays so until the round ends. Sent to every screen (net state 'dn'), so the server and every page agree */
let dents = [];
const DENT_DEPTH = 0.24, DENT_RIM = 0.05;
let lavas = [];   /* active volcanoes: lava pools in vents and calderas, and lava running down the island's channels */
let raftRoute = null, melted = new Set(), byType = [], tide = 1, clock = 0, iceT = 12, meteorT = 30, uvT = 4;
const cellIdx = (cx, cy) => cy * GW + cx;
const typeAtCell = (cx, cy) => (cx < 0 || cy < 0 || cx >= GW || cy >= GH) ? K.DEEP : grid[cellIdx(cx, cy)];
const typeAt = (x, y) => typeAtCell(Math.floor(x / CELL), Math.floor(y / CELL));

/* ---------- generation ---------- */
/* the lobby: before a room's game starts, players wait in a small walled pool with clumps of letters that keep refilling.
   No hazards, no tide effects, nothing that moves but letters and strands. */
let lobby = false, lobbyClumps = [], lobbyEnv = false;   /* lobbyEnv: a room's host turned environmental effects on (meteorites, UV) */
function generate(s, opt){
  seed = s >>> 0 || 1; world = null; surf = null;
  flowCache = null;
  clearChunks();
  if (opt && opt.lobby) return generateMiniLobby(seed);
  return generateWorld(seed, !opt || !opt.world || opt.world === true ? {size:0.7} : opt.world);
}

/* ---------- a generated world (worldgen.js): depth bands instead of painted regions ----------
   The world gives a depth field; the game reads walls and swim speed straight from it (smooth, 12.5 px), and keeps
   its 50 px grid of ground types for everything else: letters, shelters, bots' paths, the tide on the highland
   shallows, UV on the island's beaches, brine in the ice. Chimney pits are black smokers; big volcanoes' calderas
   hold hot springs with a geyser; the larger streams are currents. */
let world = null, surf = null, worldHash = 0;
/* how a generated world is drawn (the page's look settings, editable in ?dev):
   fill     0..1   how strongly each band is filled with its place's colour (0: the deep colour everywhere)
   depth    0..1.5 how much darker each deeper band gets (1: the lab's steps; 0: every band equally bright)
   line     0..1   the outline drawn where each band starts
   lineW    ×      its width, times THE line width (tokens.css --line-w, 2px on screen at normal zoom): keep it 1
   lineFade 0..1   how much the outlines dim with depth (0: every line equally bright)
   wall     0..1   the least brightness walls keep, so they read as solid even with no fill
   wallLine 0..2   how much brighter the wall's edge is (toward white); it is as wide as every other line
   deep     [r,g,b] the colour of the black depths, and of the ground where fill is 0
   colours  {place: [r,g,b]} each place's colour (missing ones use worldgen's) */
const LOOK_BASE = {vig:0.56, edgeFade:480, darkFill:0.3, fill:1, depth:1, line:0, lineW:1, lineFade:0.5, wall:0, wallLine:1, hueShift:0, gap:0, layers:3, gapCurve:1, sides:3, sideDark:0.6, bright:1, sat:1, deep:[3, 5, 7], colours:{}, coloursLow:{}};
/* hue shifting: each place's layers run from its top colour (the highest layer) to a bottom colour (the deepest). The
   bottom is the place's coloursLow entry if it has one, or else the top colour turned hueShift degrees round the wheel */
function hueTurn([r, g, b], deg){
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d || !deg) return [r * 255, g * 255, b * 255];
  const s = d / (1 - Math.abs(2 * l - 1)); let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = ((h * 60 + deg) % 360 + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  const [a, bb, cc] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(a + m) * 255, (bb + m) * 255, (cc + m) * 255];
}
const PLACE_KEYS = () => Object.keys(window.WorldGen.PLACE_COL);
function lowsOf(L){
  const out = {}, base = window.WorldGen.PLACE_COL;
  for (const id of PLACE_KEYS()){ const top = (L.colours && L.colours[id]) || base[id]; out[id] = (L.coloursLow && L.coloursLow[id]) || hueTurn(top, L.hueShift || 0); }
  return out;
}
const shifting = L => !!(L.hueShift || (L.coloursLow && Object.keys(L.coloursLow).length));
let look = Object.assign({}, LOOK_BASE);
function setWorldLook(o){
  const key = L => JSON.stringify([L.colours || {}, L.coloursLow || {}, L.hueShift || 0]), recol = key(Object.assign({}, LOOK_BASE, o || {})) !== key(look);
  look = Object.assign({}, LOOK_BASE, o || {});
  if (recol && surf) surf.recolour(look.colours, lowsOf(look));
  mini.dirty = true; over.dirty = true; far.dirty = true; far.job = null; clearChunks();
}
const PLACE_NAME = {lagoon:'TIDE-POOL LAGOON', flats:'HIGHLANDS', island:'VOLCANIC ISLAND', chimneys:'WHITE CHIMNEYS', ice:'ICE VEINS', ridge:'OCEAN RIDGE'};
const MEND_E = 0.62;   /* the generated world's ice mends at this elevation and above (the top two swimmable bands) */
function generateWorld(s, o){
  const WG = window.WorldGen, size = Math.max(0.4, Math.min(1, o.size || 0.7));
  W = Math.round(BASE_W * size / 100) * 100; H = Math.round(BASE_H * size / 100) * 100; GW = W / CELL; GH = H / CELL;
  flows = []; pools = []; springs = []; smokers = []; geysers = []; rafts = []; craters = []; meteors = []; uvFlashes = []; dents = []; LABELS.length = 0;
  melted = new Set(); tide = 1; clock = 0; iceT = 12; meteorT = rr(25, 40); uvT = 3; lobby = false; lobbyClumps = []; raftRoute = [];
  world = WG.generate(Object.assign({}, o.settings || {}, {seed:s, W, H, RES:25, scale:size}));
  surf = WG.surface(world); if (Object.keys(look.colours).length || shifting(look)) surf.recolour(look.colours, lowsOf(look));
  /* the surface's height, with this round's meteorite dents pressed into it */
  { const raw = surf.elev; surf.elev = (x, y) => { let e = raw(x, y); for (let k = 0; k < dents.length; k++) e = dentAt(dents[k], e, x, y); return e; }; }
  /* a fingerprint of the depth field: the room sends its own, so a browser can tell if it grew a different map */
  worldHash = 0; for (let n = 0; n < world.E.length; n++) worldHash = (worldHash + Math.round(world.E[n] * 1000) * (n % 997 + 1)) % 2147483647;
  const WALL = WG.WALL, G = world.GX, R = world.RES, idAt = (x, y) => world.PIDS[world.pid[Math.min(world.GY - 1, Math.floor(y / R)) * G + Math.min(G - 1, Math.floor(x / R))]];
  const calderas = world.vents.filter(v => v.kind === 'caldera');
  grid = new Uint8Array(GW * GH);
  for (let cy = 0; cy < GH; cy++) for (let cx = 0; cx < GW; cx++){
    const x = (cx + 0.5) * CELL, y = (cy + 0.5) * CELL, e = surf.elev(x, y), id = idAt(x, y);
    let t;
    if (e >= WALL) t = id === 'ice' ? K.ICE : id === 'chimneys' ? K.CHIMNEY : id === 'flats' ? K.RIDGE : K.ROCK;
    else if (id === 'lagoon') t = K.LAGOON;
    else if (calderas.some(v => Math.hypot(x - v.x, y - v.y) < v.R * 0.8)) t = K.SPRING;
    else if (e < 0.14) t = K.DEEP;
    else if (id === 'flats') t = e >= 0.5 ? K.FLATS : K.OCEAN;
    else if (id === 'island') t = e >= 0.62 ? K.UV : e >= 0.38 ? K.CLAY : K.OCEAN;
    else if (id === 'chimneys') t = e >= 0.62 ? K.POCKET : K.PORE;
    else if (id === 'ice') t = e >= MEND_E ? K.BRINE : K.SLUSH;   /* only the higher ice mends, so mending means a trip deep in */
    else t = K.OCEAN;
    grid[cy * GW + cx] = t;
  }
  for (const v of world.vents) if (v.kind === 'chimney') smokers.push({x:v.x, y:v.y, r:Math.max(40, v.R * 0.3)});
  /* active volcanoes: about half the shields and calderas, chosen from the seed so every screen agrees. A shield's vent
     pit holds a lava pool and lava runs down its channels; an active caldera's floor is a lava lake (and has no geyser).
     The lava swells and ebbs: each flow's front creeps down its channel and back over half a minute or so */
  lavas = [];
  const cones = world.vents.filter(v => v.kind === 'shield' || v.kind === 'caldera');
  let active = cones.filter(v => hash(s, v.k) < 0.5); if (!active.length && cones.length) active = [cones[0]];
  /* at least one active shield with a channel, so there is always a flow to see */
  const shields = cones.filter(v => v.kind === 'shield'), ownerOf = path => shields.reduce((a, u) => !a || Math.hypot(path[0].x - u.x, path[0].y - u.y) < Math.hypot(path[0].x - a.x, path[0].y - a.y) ? u : a, null);
  if (world.lavas.length && !world.lavas.some(path => active.includes(ownerOf(path)))){ const o = ownerOf(world.lavas[0]); if (o) active.push(o); }
  for (const v of active){
    const P = 34 + hash(s, v.k + 7) * 22, ph = hash(s, v.k + 11);
    if (v.kind === 'caldera'){ lavas.push({kind:'pool', x:v.x, y:v.y, r0:v.R * 0.22, r1:v.R * 0.4, lo:0, P, ph}); continue; }
    lavas.push({kind:'pool', x:v.x, y:v.y, r0:v.R * 0.1, r1:v.R * 0.18, lo:0, P, ph});
    for (const path of world.lavas){
      /* each channel belongs to the shield it starts nearest */
      if (ownerOf(path) !== v || Math.hypot(path[0].x - v.x, path[0].y - v.y) > v.R * 0.6) continue;
      /* from the vent itself, and no further than 1400 px down the channel */
      let pts = [{x:v.x, y:v.y}, ...path.map(q => ({x:q.x, y:q.y}))];
      for (let it = 0; it < 2; it++){ const q2 = [pts[0]]; for (let k = 0; k + 1 < pts.length; k++){ const A = pts[k], B = pts[k + 1]; q2.push({x:A.x * 0.75 + B.x * 0.25, y:A.y * 0.75 + B.y * 0.25}, {x:A.x * 0.25 + B.x * 0.75, y:A.y * 0.25 + B.y * 0.75}); } q2.push(pts[pts.length - 1]); pts = q2; }
      const cum = [0];
      for (let k = 1; k < pts.length; k++){ cum.push(cum[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y)); if (cum[k] > 1400){ pts.length = k + 1; break; } }
      cum.length = pts.length;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of pts){ x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
      lavas.push({kind:'flow', pts, cum, total:cum[cum.length - 1], w:18, lo:0.3, P, ph:ph + 0.08, box:[x0, y0, x1, y1]});
    }
  }
  for (const v of calderas){ const sp = {x:v.x, y:v.y, r:v.R * 0.55, k:springs.length}; springs.push(sp); if (!active.includes(v)) geysers.push({x:v.x + v.R * 0.25, y:v.y, r:85, t:rr(2, 10), phase:'wait'}); }
  for (const c of world.craters) if (c.R > 200) springs.push({x:c.x, y:c.y, r:c.R * 0.4, k:springs.length});
  if (geysers.length && springs.length < 2) geysers.length = 0;
  /* the bigger streams run as currents, toward deep water */
  world.rivers.filter(r => r[r.length - 1].f >= 3).sort((a, b) => b.length - a.length).slice(0, 24).forEach(r => {
    const pts = r.filter((q, k) => k % 4 === 0 || k === r.length - 1).map(q => ({x:q.x, y:q.y}));
    if (pts.length > 1) flows.push({pts, w:Math.min(150, 60 + 12 * Math.sqrt(r[r.length - 1].f)), v:55, kind:'melt'});
  });
  /* names, at the middle of each place's biggest stretch */
  const sum = {};
  for (let n = 0; n < world.pid.length; n += 3){ if (world.ramp[n] < 0.99) continue; const id = world.PIDS[world.pid[n]]; if (!PLACE_NAME[id]) continue; const q = sum[id] || (sum[id] = {x:0, y:0, n:0}); q.x += (n % G + 0.5) * R; q.y += (Math.floor(n / G) + 0.5) * R; q.n++; }
  for (const id in sum){ const q = sum[id]; if (q.n > 50) LABELS.push({t:PLACE_NAME[id], x:q.x / q.n, y:q.y / q.n}); }
  byType = CELLS.map(() => []);
  for (let i = 0; i < grid.length; i++) if (!SOLID[grid[i]]) byType[grid[i]].push(i);
  buildMinimap();
  /* humans start in the ring mounds, one per mound in turn; bots fill the mounds after them, then the lagoon */
  const homes = world.spawns.map(p => ({x:p.x, y:p.y}));
  const bots = homes.slice(1).concat(homes.slice(0, 1));
  return {player:homes[0], homes, bots};
}

/* the lobby as a mini generated world: one small lagoon from two impacts, three ring mounds and a few rosettes, a
   ring of highland around it and a scrap of the outer places at the edges, drawn in the world's own look. Still the
   lobby: no hazards, no currents, letters gathered in clumps that refill, humans one per mound */
const MINI_LOBBY = {size:0.4, settings:{layout:'ring', asymmetry:0, pattern:0, lagoon:2500, impacts:2, ispread:0.5, mounds:3, rin:150, rim:44, door:70, rosettes:16,
  craters:20, basins:0, chimneys:0, calderas:0, lava:0, rivers:0.4, spread:20, pockets:0}};
function generateMiniLobby(s){
  const sp = generateWorld(s, MINI_LOBBY);
  lobby = true; flows = []; smokers = []; geysers = []; springs = []; lavas = []; LABELS.length = 0;
  const c = world.centre, open = (x, y) => !solidAt(x, y) && !solidAt(x + 70, y) && !solidAt(x - 70, y) && !solidAt(x, y + 70) && !solidAt(x, y - 70);
  /* clumps: one inside each mound, then open lagoon water around the middle */
  lobbyClumps = world.mounds.map(m => ({x:m.x, y:m.y, r:Math.min(110, m.rin * 0.55)}));
  for (let t = 0; t < 400 && lobbyClumps.length < 8; t++){
    const a = rr(0, TAU), d = Math.sqrt(Math.random()) * c.RX * 0.85, x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d * 0.8;
    if (open(x, y) && lobbyClumps.every(q => Math.hypot(q.x - x, q.y - y) > 360)) lobbyClumps.push({x, y, r:110});
  }
  LABELS.push({t:'LOBBY', x:c.x, y:Math.max(120, c.y - c.RY - 40)});
  byType = CELLS.map(() => []);
  for (let i = 0; i < grid.length; i++) if (!SOLID[grid[i]]) byType[grid[i]].push(i);
  buildMinimap();
  return sp;
}

/* ---------- queries ---------- */
function placeRafts(dt){
  const n = raftRoute.length - 1, perim = 2 * Math.PI * Math.sqrt(((1180 + 380) ** 2 + (1380 + 420) ** 2) / 2);
  for (const r of rafts){
    r.u = (r.u + dt * 32 / perim) % 1; r.rot += r.spin * dt;
    const f = r.u * n, k = Math.floor(f), a = raftRoute[k], b = raftRoute[k + 1];
    r.x = a.x + (b.x - a.x) * (f - k); r.y = a.y + (b.y - a.y) * (f - k);
  }
}
function raftWallAt(x, y){
  for (const r of rafts){
    const d = Math.hypot(x - r.x, y - r.y);
    if (d < r.r - 16 || d > r.r + 16) continue;
    const a = Math.atan2(y - r.y, x - r.x) - r.rot;
    if (r.gaps.some(g => Math.abs(((a - g + Math.PI * 3) % TAU) - Math.PI) < 0.42)) continue;
    return r;
  }
  return null;
}
const raftInside = (x, y) => rafts.find(r => Math.hypot(x - r.x, y - r.y) < r.r - 18) || null;
const solidAt = (x, y) => world ? (x < 0 || y < 0 || x >= W || y >= H || surf.elev(x, y) >= window.WorldGen.WALL) : (!!SOLID[typeAt(x, y)] || !!raftWallAt(x, y));
const lowTide = () => tide < 0.35;
const poolAt = (x, y) => pools.find(p => Math.hypot(x - p.x, y - p.y) < p.r * 0.9) || null;
const saltAt = (x, y) => { const p = poolAt(x, y); return !!(p && p.salt && tide < 0.45); };
const smokerAt = (x, y, pad) => smokers.find(s => Math.hypot(x - s.x, y - s.y) < s.r + (pad || 0)) || null;
/* a dent: a smooth bowl DENT_DEPTH deep at its centre, and a low rim just outside that never rises into a wall */
function dentAt(d, e, x, y){
  const dx = x - d.x, dy = y - d.y, q = (dx * dx + dy * dy) / (d.r * d.r);
  if (q >= 1.6) return e;
  if (q < 1){ const f = 1 - q; return e - DENT_DEPTH * f * f * (3 - 2 * f); }
  const u = (Math.sqrt(q) - 1) / 0.265, rim = DENT_RIM * Math.sin(Math.PI * Math.min(1, u));
  return e >= window.WorldGen.WALL - 0.03 ? e : Math.min(window.WorldGen.WALL - 0.03, e + rim);
}
/* press a new dent into the ground, and redraw what it touches */
function addDent(x, y, r){
  if (!world) return;
  const d = {x:Math.round(x), y:Math.round(y), r:Math.round(r)}; dents.push(d); redrawAround(d);
}
function redrawAround(d){
  const S = CH * CELL, R = d.r * 1.3;
  for (let ky = Math.floor((d.y - R) / S); ky <= Math.floor((d.y + R) / S); ky++) for (let kx = Math.floor((d.x - R) / S); kx <= Math.floor((d.x + R) / S); kx++){
    const k = kx + ',' + ky, c = chunks.get(k); if (c){ chunkBytes -= c.__b || 0; chunks.delete(k); } jobs.delete(k);
  }
  mini.dirty = true; over.dirty = true; far.dirty = true; far.job = null; flowCache = null;
}
const craterAt = (x, y) => craters.find(c => Math.hypot(x - c.x, y - c.y) < c.r) || null;
function speedAt(x, y){
  const t = typeAt(x, y);
  if (world){ const v = window.WorldGen.speedOf(surf.elev(x, y)); return t === K.FLATS ? v * (0.45 + 0.55 * Math.min(1, tide / 0.55)) : v; }
  if (t === K.FLATS) return 0.3 + 0.7 * Math.min(1, tide / 0.55);
  return CELLS[t].speed || 1;
}
const cellAt = (x, y) => CELLS[typeAt(x, y)];
/* shelters: nursery pockets, ice veins and the inside of a pumice raft keep out radiation and meteorites */
const shelterAt = (x, y) => !!CELLS[typeAt(x, y)].shelter || !!raftInside(x, y);
/* lava: how far it reaches now (0..1 of its full size) */
const lavaExt = q => q.lo + (1 - q.lo) * (0.5 - 0.5 * Math.cos(TAU * (clock / q.P + q.ph)));
/* the nearest lava to a point: {d, x, y}, d being the distance from the lava's edge (negative inside), x, y the nearest
   point of its middle. Only lava within 'within' px is looked at; null if none */
function lavaNear(x, y, within = 0){
  let best = null;
  for (const q of lavas){
    if (q.kind === 'pool'){
      const r = q.r0 + (q.r1 - q.r0) * lavaExt(q), d = Math.hypot(x - q.x, y - q.y) - r;
      if (d <= within && (!best || d < best.d)) best = {d, x:q.x, y:q.y};
      continue;
    }
    const b = q.box, pad = q.w + within;
    if (x < b[0] - pad || x > b[2] + pad || y < b[1] - pad || y > b[3] + pad) continue;
    const L = lavaExt(q) * q.total, P = q.pts;
    for (let k = 1; k < P.length && q.cum[k - 1] < L; k++){
      const A = P[k - 1], B0 = P[k], sl = q.cum[k] - q.cum[k - 1] || 1, f = Math.min(1, (L - q.cum[k - 1]) / sl);
      const bx = A.x + (B0.x - A.x) * f, by = A.y + (B0.y - A.y) * f, vx = bx - A.x, vy = by - A.y, vv = vx * vx + vy * vy || 1;
      const u = Math.max(0, Math.min(1, ((x - A.x) * vx + (y - A.y) * vy) / vv)), px = A.x + vx * u, py = A.y + vy * u, d = Math.hypot(x - px, y - py) - q.w;
      if (d <= within && (!best || d < best.d)) best = {d, x:px, y:py};
    }
  }
  return best;
}
const lavaAt = (x, y, pad = 0) => !!lavaNear(x, y, pad);
function zoneAt(x, y){
  if (smokerAt(x, y, 90)) return 'smoker';
  if (lavas.length && lavaAt(x, y, 40)) return 'lava';
  if (raftInside(x, y)) return 'raft';
  if (craterAt(x, y)) return 'crater';
  const t = typeAt(x, y);
  if (t === K.LAGOON) return saltAt(x, y) ? 'salt' : 'lagoon';
  if (t === K.FLATS) return lowTide() ? 'stranded' : 'flats';
  return CELLS[t].zone || 'ocean';
}
/* water flow at a point: spillways, seeps, meltwater and the gyre */
/* the current at a point, from a 25 px grid filled in as it is asked for: the streams do not change during a round,
   and testing every stream for every letter and strand each step was the biggest cost in the sim (browser and server) */
const FC = 25; let flowCache = null, flowGW = 0, flowGH = 0;
function flowAt(x, y){
  if (!flows.length) return {x:0, y:0};
  if (!flowCache){ flowGW = Math.ceil(W / FC) + 1; flowGH = Math.ceil(H / FC) + 1; flowCache = new Float32Array(flowGW * flowGH * 2).fill(NaN); }
  const i = Math.max(0, Math.min(flowGW - 1, Math.floor(x / FC))), j = Math.max(0, Math.min(flowGH - 1, Math.floor(y / FC))), o = (j * flowGW + i) * 2;
  if (flowCache[o] !== flowCache[o]){ const r = flowRaw((i + 0.5) * FC, (j + 0.5) * FC); flowCache[o] = r.x; flowCache[o + 1] = r.y; }
  return {x:flowCache[o], y:flowCache[o + 1]};
}
function flowRaw(x, y){
  let fx = 0, fy = 0;
  for (const f of flows){
    const P = f.pts;
    for (let i = 0; i + 1 < P.length; i++){
      const a = P[i], b = P[i + 1], vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy || 1;
      if (x < Math.min(a.x, b.x) - f.w || x > Math.max(a.x, b.x) + f.w || y < Math.min(a.y, b.y) - f.w || y > Math.max(a.y, b.y) + f.w) continue;
      let u = ((x - a.x) * vx + (y - a.y) * vy) / l2; u = Math.max(0, Math.min(1, u));
      const d = Math.hypot(a.x + vx * u - x, a.y + vy * u - y);
      if (d > f.w / 2) continue;
      const l = Math.sqrt(l2), k = f.v * (1 - d / (f.w / 2) * 0.5);
      fx += vx / l * k; fy += vy / l * k; break;
    }
  }
  return {x:fx, y:fy};
}

/* ---------- letters: where they gather and what they are ---------- */
const fromMix = m => { let r = Math.random(); for (const b of ['A', 'U', 'G', 'C']){ r -= m[b]; if (r < 0) return b; } return 'A'; };
function spawnSpot(){
  if (lobby){
    /* the lobby's letters gather in clumps */
    const c = lobbyClumps[Math.floor(Math.random() * lobbyClumps.length)], a = Math.random() * TAU, d = Math.sqrt(Math.random()) * c.r;
    return {x:c.x + Math.cos(a) * d, y:c.y + Math.sin(a) * d, b:fromMix(MIX.soup), home:{x:c.x, y:c.y, r:c.r + 30}};
  }
  /* pick a cell weighted by how rich its type is (drained flats get richer at low tide), then a letter from its mix */
  let total = 0; const w = CELLS.map((inf, t) => { const v = byType[t].length * inf.spawn * (inf.lowTideSpawn ? (lowTide() ? inf.lowTideSpawn : 1) : 1); total += v; return v; });
  let r = Math.random() * total, t = 0; for (; t < w.length; t++){ r -= w[t]; if (r < 0) break; }
  t = Math.min(t, w.length - 1);
  const list = byType[t]; if (!list.length) return null;
  const i = list[Math.floor(Math.random() * list.length)], cx = i % GW, cy = Math.floor(i / GW);
  const x = (cx + Math.random()) * CELL, y = (cy + Math.random()) * CELL;
  return {x, y, b:fromMix(MIX[CELLS[t].mix]), home:{x:(cx + 0.5) * CELL, y:(cy + 0.5) * CELL, r:140}};
}

/* ---------- path finding for bots: breadth-first over open cells ---------- */
function lineClear(x0, y0, x1, y1){
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (CELL * 0.5));
  for (let k = 1; k < n; k++){ const x = x0 + (x1 - x0) * k / n, y = y0 + (y1 - y0) * k / n; if (SOLID[typeAt(x, y)]) return false; }
  return true;
}
function findPath(x0, y0, x1, y1, maxNodes){
  if (![x0, y0, x1, y1].every(Number.isFinite)) return null;
  /* both ends inside the map: a cell off the edge has no path back, and once looped forever here */
  const cell = (x, y) => cellIdx(Math.max(0, Math.min(GW - 1, Math.floor(x / CELL))), Math.max(0, Math.min(GH - 1, Math.floor(y / CELL))));
  const s = cell(x0, y0), g = cell(x1, y1);
  if (SOLID[grid[g]]) return null;
  const prev = new Int32Array(GW * GH).fill(-1), q = new Int32Array(Math.min(GW * GH, maxNodes || GW * GH)); let h = 0, t = 0;
  q[t++] = s; prev[s] = s;
  while (h < t){
    const c = q[h++]; if (c === g) break;
    const cx = c % GW, cy = (c - cx) / GW;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]){
      const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
      const n = ny * GW + nx; if (prev[n] >= 0 || SOLID[grid[n]]) continue;
      prev[n] = c; if (t < q.length) q[t++] = n;
    }
  }
  if (prev[g] < 0) return null;
  const out = []; for (let c = g, n = 0; c !== s && n < GW * GH; c = prev[c], n++) out.push({x:(c % GW + 0.5) * CELL, y:(Math.floor(c / GW) + 0.5) * CELL});
  return out.reverse();
}

/* ---------- the living map: tide, geysers, rafts, shifting ice, meteorites, UV flashes ---------- */
function update(dt, ev, heads){
  clock += dt;
  if (lobby && !lobbyEnv){ tide = 0.5 + 0.5 * Math.cos(clock * TAU / 80); return; }   /* the lobby has no hazards, unless its host turns them on */
  /* tides: an 80-second cycle, high to low and back */
  tide = 0.5 + 0.5 * Math.cos(clock * TAU / 80);
  placeRafts(dt);
  for (const c of craters){ c.age += dt; }
  craters = craters.filter(c => c.age < c.life);
  /* geysers bubble, then burst and fling whatever sits on them toward another pool */
  for (const g of geysers){
    g.t -= dt;
    /* where it will throw you is chosen when it starts to bubble, so every screen can show it */
    if (g.phase === 'wait' && g.t <= 0){ g.phase = 'bubble'; g.t = 1.6; const others = springs.filter(s => Math.hypot(s.x - g.x, s.y - g.y) > 300); g.to = (others.length ? others : springs)[Math.floor(Math.random() * (others.length || springs.length))]; }
    else if (g.phase === 'bubble' && g.t <= 0){ g.phase = 'burst'; g.t = 0.7; ev.geyser && ev.geyser(g, g.to || springs[Math.floor(Math.random() * springs.length)]); }
    else if (g.phase === 'burst' && g.t <= 0){ g.phase = 'wait'; g.t = 9 + Math.random() * 7; }
  }
  /* meteorites: a warning streak, then an impact that wipes out what is nearby and leaves a warm crater full of letters */
  meteorT -= dt;
  if (meteorT <= 0){
    meteorT = 35 + Math.random() * 30;
    let x, y, tries = 0;
    /* aimed near a player 40% of the time: in single player that is you; in a room a different player each time (it used to
       be whoever joined first, every time). heads.aim lists the players' heads; with none, the first strand as before */
    const near = heads.length && Math.random() < 0.4, pool = heads.aim && heads.aim.length ? heads.aim : heads;
    const tg = near ? (pool.length > 1 && pool !== heads ? pool[Math.floor(Math.random() * pool.length)] : pool[0]) : null;
    do { x = near ? tg.x + (Math.random() - 0.5) * 1400 : 500 + Math.random() * (W - 1000); y = near ? tg.y + (Math.random() - 0.5) * 1000 : 500 + Math.random() * (H - 1000); tries++; }
    while (tries < 40 && (SOLID[typeAt(x, y)] || shelterAt(x, y) || typeAt(x, y) === K.DEEP));
    meteors.push({x, y, t:4.5, r:240});
  }
  for (const m of meteors){
    m.t -= dt;
    if (m.t <= 0){ craters.push({x:m.x, y:m.y, r:150, age:0, life:90}); addDent(m.x, m.y, 170); ev.meteor && ev.meteor(m); }
  }
  meteors = meteors.filter(m => m.t > 0);
  /* UV: bright flashes over the shallows, mostly where a strand is swimming there */
  uvT -= dt;
  if (uvT <= 0){
    uvT = 3 + Math.random() * 4;
    const inUV = heads.filter(h => typeAt(h.x, h.y) === K.UV);
    let x, y;
    if (inUV.length && Math.random() < 0.7){ const h = inUV[Math.floor(Math.random() * inUV.length)]; x = h.x + (Math.random() - 0.5) * 500; y = h.y + (Math.random() - 0.5) * 500; }
    else { const list = byType[K.UV]; if (!list.length) return; const i = list[Math.floor(Math.random() * list.length)]; x = (i % GW + 0.5) * CELL; y = (Math.floor(i / GW) + 0.5) * CELL; }
    uvFlashes.push({x, y, r:150 + Math.random() * 50, t:3.5});
  }
  for (const u of uvFlashes){ u.t -= dt; if (u.t <= 0) ev.uv && ev.uv(u); }
  uvFlashes = uvFlashes.filter(u => u.t > 0);
}

/* ---------- drawing: cached terrain chunks, plus what moves ---------- */
/* the ground's chunks, newest last. The cache is capped by bytes (raised parallax layers make chunks bigger), and a
   generated-world chunk is drawn a few rows at a time within each frame's time budget, so no frame freezes on it */
const chunks = new Map(), jobs = new Map(); let renderBudget = 0, chunkBytes = 0, chunkDeadline = 0;
const CHUNK_BYTES = 72e6, CHUNK_MS = 6;   /* about 27 chunks: the view, its ring, and room to warm a jump's destination */
const chunkSize = c => { const f = c.floor || c; let b = f.width * f.height * 4; if (c.layers) for (const q of c.layers) if (q) b += q.c.width * q.c.height * 4 * (q.side ? 2 : 1); return b; };
function storeChunk(key, c){
  c.__b = chunkSize(c); chunks.set(key, c); chunkBytes += c.__b;
  while ((chunkBytes > CHUNK_BYTES || chunks.size > 64) && chunks.size > 1){ const k = chunks.keys().next().value; chunkBytes -= chunks.get(k).__b || 0; chunks.delete(k); }
}
function clearChunks(){ chunks.clear(); jobs.clear(); chunkBytes = 0; }
function dirty(cx, cy){ const k = Math.floor(cx / CH) + ',' + Math.floor(cy / CH), c = chunks.get(k); if (c){ chunkBytes -= c.__b || 0; chunks.delete(k); } jobs.delete(k); mini.dirty = true; over.dirty = true; far.dirty = true; far.job = null; }
const hash = (a, b) => { let h = Math.imul(a, 374761393) + Math.imul(b, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
/* the microscope look (lens.js) can draw the ground out of focus: each chunk is blurred once, when it is made.
   It is drawn with a margin first, so neighbouring chunks blur into each other without seams */
let softPx = 0, softMode = 'low';
function setSoft(px, mode){ if (px === softPx && (mode || softMode) === softMode) return; softPx = px; softMode = mode || softMode; clearChunks(); }
/* a generated world is drawn from its depth field: each pixel takes its place's colour at its band's brightness, black
   in the depths, with a soft one-pixel edge between bands (the lab's look, without the raised layers) */
/* ---------- the generated world's ground, one chunk at a time ----------
   Each pixel: the deep colour, then each band from the deep up at its brightness, blended toward the deep by fill;
   walls keep a dim tint; outlines where each band starts; the wall's edge brighter. With a layer gap (parallax), the
   top bands are pictures of their own: the floor is drawn with everything above band L shown as band L, and each raised
   band k (L-1 up to the walls, band 0) gets a transparent picture of just its shape, so drawBase can lift it toward the
   eye. Their 'sides' are the same shapes darkened, stacked between one layer and the next like cliff faces */
/* low detail (the Lo button, or switched on by itself on a slow device) draws the ground flat */
let lowDetail = false;
/* THE line width (tokens.css --line-w), in map units: LWm for the hazards drawn each frame at the current zoom;
   terrLine for the terrain's band lines, at normal zoom (they are drawn into cached pictures, so a new value redraws them) */
let LWm = 2, terrLine = 1.6;
function setLineW(v, normal){
  LWm = v;
  if (normal && Math.abs(normal - terrLine) / terrLine > 0.12){ terrLine = normal; clearChunks(); }
}
function setLow(v){ v = !!v; if (v === lowDetail) return; lowDetail = v; clearChunks(); }
const parallaxLayers = Lk => !lowDetail && Lk.gap > 0 ? Math.max(1, Math.min(4, Math.round(Lk.layers || 3))) : 0;
function renderWorldChunk(kx, ky){ const j = worldChunkJob(kx, ky); j.run(Infinity); return j.result; }
function worldChunkJob(kx, ky){
  const WG = window.WorldGen, T = WG.T, BR = WG.BRIGHT, Lk = look, L = parallaxLayers(Lk);
  /* drawn a little under screen resolution when filled (the bands are smooth curves); at full resolution with outlines */
  const R = softPx && softMode === 'low' ? 0.34 : Lk.line > 0 ? CR : 0.6, S = CH * CELL, pad = softPx && !L ? Math.ceil(softPx * 4) : 0, n = Math.round((S + 2 * pad) * R), step = (S + 2 * pad) / n;
  const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), img = g.createImageData(n, n), d = img.data, col = [0, 0, 0], low = [0, 0, 0], bc = [0, 0, 0], hs = shifting(Lk);
  const x0 = kx * S - pad, y0 = ky * S - pad, m = n + 1, ev = new Float32Array(m * m);
  /* elevation rows are read as the pixel rows that need them are drawn */
  let evRow = 0; const fillEv = upto => { for (; evRow <= upto && evRow < m; evRow++) for (let px = 0; px < m; px++) ev[evRow * m + px] = surf.elev(x0 + (px + 0.5) * step, y0 + (evRow + 0.5) * step); };
  const [d0, d1, d2] = Lk.deep, fill = Lk.fill, sp = Lk.depth, lineA = Lk.line, lw = Math.max(0.3, Lk.lineW) * terrLine / step, fade = Lk.lineFade, wallB = Lk.wall, wl = Lk.wallLine == null ? 1 : Lk.wallLine;
  const brt = Lk.bright == null ? 1 : Lk.bright, sat = Lk.sat == null ? 1 : Lk.sat, tone = brt !== 1 || sat !== 1;
  const bright = BR.map(v => Math.max(0, 1 - (1 - v) * sp)), lineM = BR.map(v => 1 - fade * (1 - v));
  /* the raised bands' pictures, and the box each one's pixels fall in */
  const lay = []; for (let k = 0; k < L; k++) lay.push({img:g.createImageData(n, n), x0:n, y0:n, x1:-1, y1:-1});
  let e = 0, grad = 1;
  const bandCol = k => {
    if (!hs && !tone) return col;
    const f = hs ? (6 - k) / 6 : 1; bc[0] = low[0] + (col[0] - low[0]) * f; bc[1] = low[1] + (col[1] - low[1]) * f; bc[2] = low[2] + (col[2] - low[2]) * f;
    /* brightness and saturation */
    if (tone){ const gr = (bc[0] + bc[1] + bc[2]) / 3; for (let q = 0; q < 3; q++) bc[q] = (gr + (bc[q] - gr) * sat) * brt; }
    return bc;
  };
  /* the colour of this pixel with nothing above band 'top' (top 0 = everything, walls included) */
  const out = [0, 0, 0];
  function shade(top){
    let r = d0, gg = d1, b = d2;
    if (fill > 0) for (let k = 6; k >= top; k--){
      const a = (e - T[k]) / grad + 0.5; if (a <= 0) break;
      const t = a > 1 ? 1 : a, cc = bandCol(k);
      r += (d0 + (cc[0] * bright[k] - d0) * fill - r) * t; gg += (d1 + (cc[1] * bright[k] - d1) * fill - gg) * t; b += (d2 + (cc[2] * bright[k] - d2) * fill - b) * t;
    }
    /* walls keep at least a dim tint of their place, so they still read as solid */
    if (top === 0 && wallB > 0 && wallB > fill * bright[0]){
      const a = (e - T[0]) / grad + 0.5;
      if (a > 0){ const t = a > 1 ? 1 : a; r += (d0 + (col[0] * wallB - d0) - r) * t; gg += (d1 + (col[1] * wallB - d1) - gg) * t; b += (d2 + (col[2] * wallB - d2) - b) * t; }
    }
    /* outlines where each band starts */
    if (lineA > 0) for (let k = 6; k >= Math.max(1, top); k--){
      const a = (1 - Math.abs(e - T[k]) / (grad * lw)) * lineA; if (a <= 0) continue;
      const mm = lineM[k], t = a > 1 ? 1 : a, cc = bandCol(k);
      r += (cc[0] * mm - r) * t; gg += (cc[1] * mm - gg) * t; b += (cc[2] * mm - b) * t;
    }
    /* the wall's edge, where swimming stops: as wide as every other line (THE line width), only brighter: at full
       brightness and lifted toward white by wallLine, even in a filled look. At 0 it is drawn like the other outlines */
    if (top === 0){ const la = Math.max(lineA, Math.min(1, wl) * 0.9), a = (1 - Math.abs(e - T[0]) / (grad * lw)) * la;
      if (a > 0){
        const t = a > 1 ? 1 : a, mm = wl > 0 ? 1 : lineM[0], wh = Math.min(0.9, 0.3 * wl);   /* up to 90% of the way to white (wallLine 3) */
        const tr = col[0] * mm + (255 - col[0] * mm) * wh, tg = col[1] * mm + (255 - col[1] * mm) * wh, tb = col[2] * mm + (255 - col[2] * mm) * wh;
        r += (tr - r) * t; gg += (tg - gg) * t; b += (tb - b) * t;
      } }
    out[0] = r; out[1] = gg; out[2] = b; return out;
  }
  function row(py){
  fillEv(py + 1);
  for (let px = 0; px < n; px++){
    const x = x0 + (px + 0.5) * step, y = y0 + (py + 0.5) * step, o = (py * n + px) * 4;
    if (x < 0 || y < 0 || x >= W || y >= H){ d[o] = d0; d[o + 1] = d1; d[o + 2] = d2; d[o + 3] = 255; continue; }
    const i = py * m + px, ex = ev[i + 1] - ev[i], ey = ev[i + m] - ev[i]; e = ev[i]; grad = Math.sqrt(ex * ex + ey * ey) + 1e-6;
    if (e < T[6] - (lw + 1) * grad){ d[o] = d0; d[o + 1] = d1; d[o + 2] = d2; d[o + 3] = 255; continue; }
    /* each band's colour: the place's colour, or with hue shifting, part way from its bottom colour (band 6) to its top (band 0) */
    if (hs) surf.colour2(x, y, col, low); else { surf.colour(x, y, col); low[0] = col[0]; low[1] = col[1]; low[2] = col[2]; }
    const f = shade(L); d[o] = f[0]; d[o + 1] = f[1]; d[o + 2] = f[2]; d[o + 3] = 255;
    for (let k = 0; k < L; k++){
      const a = (e - T[k]) / grad + 0.5 + lw * 0.6; if (a <= 0) continue;
      const q = lay[k], qd = q.img.data, s2 = shade(k);
      qd[o] = s2[0]; qd[o + 1] = s2[1]; qd[o + 2] = s2[2]; qd[o + 3] = 255 * (a > 1 ? 1 : a);
      if (px < q.x0) q.x0 = px; if (px > q.x1) q.x1 = px; if (py < q.y0) q.y0 = py; if (py > q.y1) q.y1 = py;
    }
  }
  }
  let py = 0;
  const job = {result:null, run(deadline){
    do { row(py); py++; } while (py < n && performance.now() < deadline);
    if (py < n) return false;
    job.result = finish(); return true;
  }};
  return job;
  function finish(){
  g.putImageData(img, 0, 0);
  if (L){
    /* each raised band as a picture of just its box, with a darkened copy for its sides */
    const dark = Math.max(0, Math.min(1, Lk.sideDark == null ? 0.6 : Lk.sideDark)), layers = lay.map(q => {
      if (q.x1 < 0) return null;
      const w = q.x1 - q.x0 + 1, h = q.y1 - q.y0 + 1, lc = document.createElement('canvas'); lc.width = w; lc.height = h;
      lc.getContext('2d').putImageData(q.img, -q.x0, -q.y0, q.x0, q.y0, w, h);
      let side = null;
      if ((Lk.sides || 0) > 0){ side = document.createElement('canvas'); side.width = w; side.height = h; const sg = side.getContext('2d');
        sg.drawImage(lc, 0, 0); sg.globalCompositeOperation = 'source-atop'; sg.fillStyle = `rgba(${d0},${d1},${d2},${dark})`; sg.fillRect(0, 0, w, h); }
      return {c:lc, side, x:q.x0 * step, y:q.y0 * step, w:w * step, h:h * step};
    });
    return {floor:c, layers};
  }
  if (!pad) return c;
  const o2 = document.createElement('canvas'); o2.width = o2.height = Math.round(S * R);
  const q = o2.getContext('2d'); q.filter = `blur(${(softPx * R * (softMode === 'low' ? 0.5 : 1)).toFixed(2)}px)`;
  q.drawImage(c, -pad * R, -pad * R);
  return o2;
  }
}
function renderChunk(kx, ky){ return renderWorldChunk(kx, ky); }
function chunk(kx, ky){
  const key = kx + ',' + ky;
  let c = chunks.get(key);
  if (c){ chunks.delete(key); chunks.set(key, c); return c; }
  /* the generated world: continue (or start) this chunk's drawing until the frame's time budget runs out */
  if (world){
    if (performance.now() > chunkDeadline) return null;
    let j = jobs.get(key); if (!j){ j = worldChunkJob(kx, ky); jobs.set(key, j); }
    if (!j.run(chunkDeadline)) return null;
    jobs.delete(key); storeChunk(key, j.result); return j.result;
  }
  if (renderBudget <= 0) return null;
  renderBudget--;
  c = renderChunk(kx, ky); storeChunk(key, c);
  return c;
}
/* draw the ground under everything: only the chunks in view, at most a few new ones per frame */
/* draw the chunks around a point ahead of time (the start screen calls this, so a round starts without black squares) */
function warm(x, y, ms, rad){
  if (!world) return;
  if (over.dirty){ buildMinimap(over); return; }   /* the overview first: it stands in for chunks not drawn yet */
  if (far.dirty){ buildMinimap(far, Math.min(ms, 6)); return; }   /* then its finer copy, a few rows at a time */
  chunkDeadline = performance.now() + ms; const S = CH * CELL, r = rad || 1, cx = Math.floor(x / S), cy = Math.floor(y / S);
  for (let d = 0; d <= r; d++) for (let ky = cy - d; ky <= cy + d; ky++) for (let kx = cx - d; kx <= cx + d; kx++){
    if (Math.max(Math.abs(kx - cx), Math.abs(ky - cy)) !== d || kx < 0 || ky < 0 || kx * S >= W || ky * S >= H) continue;
    if (!chunks.has(kx + ',' + ky)){ chunk(kx, ky); if (performance.now() > chunkDeadline) return; }
  }
}
/* whether the chunks around a point are all drawn (a jump waits for this before it cuts) */
function ready(x, y, rad){
  if (!world) return true; const S = CH * CELL, r = rad || 1, cx = Math.floor(x / S), cy = Math.floor(y / S);
  for (let ky = cy - r; ky <= cy + r; ky++) for (let kx = cx - r; kx <= cx + r; kx++){
    if (kx < 0 || ky < 0 || kx * S >= W || ky * S >= H) continue;
    if (!chunks.has(kx + ',' + ky)) return false;
  }
  return true;
}
let boostUntil = 0;
/* a jump (switching the strand watched): build chunks faster for a moment */
function boost(ms){ boostUntil = performance.now() + (ms || 1200); }
function drawBase(g, camX, camY, vw, vh, t){
  if (world && over.dirty) buildMinimap(over);
  const now = performance.now();
  renderBudget = 3; chunkDeadline = now + (now < boostUntil ? CHUNK_MS * 2.5 : CHUNK_MS);
  /* parallax, as a camera above the water sees it: the strands swim at the surface, and the ground lies below it, each
     layer deeper than the one above. A layer at depth d is drawn scaled about the middle of the view by 1 / (1 + d x gap),
     as a pinhole camera would see it: the walls (which reach the surface, and are where strands collide) are drawn as
     they are, and deeper ground looks a little smaller and slides more slowly than the strands as the view moves. Off to
     the sides you look down past the edge of each layer at the one below, and its sides (thin darkened slices, if on)
     fill that drop like cliff faces */
  const L = world ? parallaxLayers(look) : 0, P = L ? look.gap : 0, cx = camX + vw / 2, cy = camY + vh / 2;
  const hOf = i => Math.pow(i + 1, look.gapCurve || 1), top = L ? hOf(L - 1) : 0;
  par.cx = cx; par.cy = cy; par.P = P; par.top = top;
  const zOf = depth => 1 / (1 + depth * P);
  const at = (depth, fn) => { const z = zOf(depth); if (z === 1) return fn(); g.save(); g.translate(cx, cy); g.scale(z, z); g.translate(-cx, -cy); fn(); g.restore(); };
  /* the deepest layer looks smallest, so more of the map is needed to fill the view */
  const zf = zOf(top), hw = vw / 2 / zf, hh = vh / 2 / zf, S = CH * CELL;
  const k0 = Math.max(0, Math.floor((cx - hw) / S)), k1 = Math.min(Math.ceil(W / S) - 1, Math.floor((cx + hw) / S));
  const j0 = Math.max(0, Math.floor((cy - hh) / S)), j1 = Math.min(Math.ceil(H / S) - 1, Math.floor((cy + hh) / S));
  at(top, () => {
    for (let ky = j0; ky <= j1; ky++) for (let kx = k0; kx <= k1; kx++){
      const c = chunk(kx, ky);
      if (c) g.drawImage(c.floor || c, kx * S, ky * S, S + 1, S + 1);   /* a pixel of overlap hides seams when the floor is drawn scaled */
      else if (world && over.c){
        /* not drawn yet (a jump to another strand, or fast swimming): the overview picture of that square stands in until
           the detailed chunk is ready, so the view never shows empty blocks (the finer one once it is made) */
        const M = far.c && !far.dirty ? far : over, R = M.R, sx = kx * CH * R, sy = ky * CH * R, sw = Math.min(CH * R, M.c.width - sx), sh = Math.min(CH * R, M.c.height - sy);
        if (sw > 0 && sh > 0){ g.imageSmoothingEnabled = true; g.drawImage(M.c, sx, sy, sw, sh, kx * S, ky * S, sw / R * CELL + 1, sh / R * CELL + 1); }
      }
      else { g.fillStyle = COL[K.OCEAN]; g.fillRect(kx * S, ky * S, S, S); }
    }
  });
  if (L){
    const slices = Math.round(look.sides || 0), list = [];
    for (let ky = j0; ky <= j1; ky++) for (let kx = k0; kx <= k1; kx++){ const c = chunks.get(kx + ',' + ky); if (c && c.layers) list.push([kx, ky, c]); }
    /* from the deepest raised layer up to the walls; each one's sides span the drop to the layer below it */
    for (let i = 0; i < L; i++){
      const k = L - 1 - i, d1 = top - hOf(i), d0 = i ? top - hOf(i - 1) : top;
      for (let s2 = 0; s2 < slices; s2++){ const dd = d0 + (d1 - d0) * s2 / slices;
        at(dd, () => { for (const [kx, ky, c] of list){ const q = c.layers[k]; if (q && q.side) g.drawImage(q.side, kx * S + q.x, ky * S + q.y, q.w, q.h); } }); }
      at(d1, () => { for (const [kx, ky, c] of list){ const q = c.layers[k]; if (q) g.drawImage(q.c, kx * S + q.x, ky * S + q.y, q.w + 1, q.h + 1); } });
    }
  }
  /* warm the cache just outside the view so swimming into new ground does not stutter */
  for (let ky = j0 - 1; ky <= j1 + 1 && renderBudget > 0 && performance.now() < chunkDeadline; ky++) for (let kx = k0 - 1; kx <= k1 + 1 && renderBudget > 0; kx++){
    if (kx < 0 || ky < 0 || kx * S >= W || ky * S >= H || chunks.has(kx + ',' + ky)) continue; chunk(kx, ky);
  }
  /* the tide: water floods the flats and drains away again */
  const cx0 = Math.max(0, Math.floor(camX / CELL)), cx1 = Math.min(GW - 1, Math.floor((camX + vw) / CELL)), cy0 = Math.max(0, Math.floor(camY / CELL)), cy1 = Math.min(GH - 1, Math.floor((camY + vh) / CELL));
  /* salt pools glow green as they dry out */
  for (const p of pools){
    if (!p.salt || !seen(p.x, p.y, p.r + 60, camX, camY, vw, vh)) continue;
    const k = Math.max(0, (0.45 - tide) / 0.45);
    g.globalAlpha = 0.12 + 0.3 * k; g.fillStyle = '#6f9a5c'; g.beginPath(); g.arc(p.x, p.y, p.r * 0.85, 0, TAU); g.fill();
    g.globalAlpha = 0.5 + 0.4 * k; g.setLineDash([3, 6]); g.strokeStyle = '#8fc07a'; g.lineWidth = LWm; g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
  }
  /* the UV shallows: sunlight glints, a few points in each shallow cell twinkling briefly, so the shallows read as
     bright, sunlit water without drawing the cell grid. Stateless (a function of the clock), so nothing is stored */
  {
    g.fillStyle = '#dfe8ff';
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++){
      if (grid[cy * GW + cx] !== K.UV) continue;
      {
        const id = cy * GW + cx, per = 3 + hash(id, 1) * 4, ph = (t / per + hash(id, 2)) % 1;
        if (ph > 0.1) continue;
        const cyc = Math.floor(t / per + hash(id, 2)), a = Math.sin(Math.PI * ph / 0.1);
        const x = (cx + hash(id, cyc * 7 + 3)) * CELL, y = (cy + hash(id, cyc * 7 + 5)) * CELL, r = 0.6 + 0.9 * a;
        g.globalAlpha = 0.32 * a; g.fillRect(x - r * 2, y - 0.5, r * 4, 1); g.fillRect(x - 0.5, y - r * 2, 1, r * 4);
      }
    }
    g.globalAlpha = 1;
  }
}
const seen = (x, y, pad, camX, camY, vw, vh) => x > camX - pad && x < camX + vw + pad && y > camY - pad && y < camY + vh + pad;
/* the parallax of the last drawBase, so hazards can be drawn at a depth: deep things (a vent's core, a chimney's floor)
   sit with the deepest ground, and things on a slope with the ground under them */
const par = {cx:0, cy:0, P:0, top:0};
const zAt = depth => 1 / (1 + depth * par.P);
const proj = (x, y, depth) => { const z = zAt(depth); return {x:par.cx + (x - par.cx) * z, y:par.cy + (y - par.cy) * z, z}; };
/* how deep the ground is at a point, as a parallax depth: walls at 0, the deepest band at the bottom of the stack */
const depthAt = (x, y) => { if (!surf) return 0; const e = surf.elev(x, y), WL = window.WorldGen.WALL, lo = window.WorldGen.T[6]; return par.top * Math.max(0, Math.min(1, (WL - e) / (WL - lo))); };
const smooth01 = u => u * u * (3 - 2 * u);
function drawOver(g, camX, camY, vw, vh, t){
  /* currents: motes that wink into being somewhere along a stream, drift with it for a few seconds and fade away.
     Stateless: each mote's life is a function of the clock, so nothing is stored and every screen agrees closely enough */
  for (let fi = 0; fi < flows.length; fi++){
    const f = flows[fi], P = f.pts;
    if (!f.cum){ f.cum = [0]; for (let i = 1; i < P.length; i++) f.cum.push(f.cum[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y)); }
    const total = f.cum[f.cum.length - 1]; if (total < 1) continue;
    const n = Math.ceil(total / 55), rgb = f.kind === 'spill' ? '170,235,235' : f.kind === 'melt' ? '200,230,255' : '160,195,235';
    for (let k = 0; k < n; k++){
      const life = 2.6 + hash(fi * 977 + k, 3) * 2.4, tt = t / life + hash(fi * 977 + k, 5), cyc = Math.floor(tt), age = tt - cyc;
      const travel = life * f.v * 0.6, d = hash(fi * 977 + k, cyc * 31 + 7) * total + age * travel;
      if (d >= total) continue;
      let i = 1; while (i < f.cum.length - 1 && f.cum[i] < d) i++;
      const A = P[i - 1], B = P[i], seg = f.cum[i] - f.cum[i - 1] || 1, u = (d - f.cum[i - 1]) / seg;
      const ux = (B.x - A.x) / seg, uy = (B.y - A.y) / seg, o = (hash(fi * 977 + k, cyc * 31 + 11) - 0.5) * f.w * 0.7;
      const x = A.x + (B.x - A.x) * u - uy * o, y = A.y + (B.y - A.y) * u + ux * o;
      if (!seen(x, y, 10, camX, camY, vw, vh)) continue;
      const fade = Math.sin(Math.PI * age), r = 1.2 + hash(fi * 977 + k, 13) * 1.6;
      g.fillStyle = `rgba(${rgb},${(0.55 * fade * fade).toFixed(3)})`; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    }
  }
  /* lava: a vent's core glows from deep down (drawn at the deepest layer, so it sits under the terrain as the view moves),
     and flows run down the slope as a ribbon that follows the ground under it (each point at its own depth), widening as
     it goes, with a dark crust, a glowing body, and bright clots carried downhill; a hot front glows while it advances */
  for (const q of lavas){
    const ext = lavaExt(q);
    if (q.kind === 'pool'){
      const r = q.r0 + (q.r1 - q.r0) * ext; if (!seen(q.x, q.y, r + 80, camX, camY, vw, vh)) continue;
      const br = 0.85 + 0.15 * Math.sin(t * 1.7 + q.ph * 9);
      /* the core, at the bottom of the stack */
      const c = proj(q.x, q.y, par.top), cr = r * 0.55 * c.z;
      const cg = g.createRadialGradient(c.x, c.y, 0, c.x, c.y, cr * 1.8);
      cg.addColorStop(0, `rgba(255,236,170,${(0.95 * br).toFixed(3)})`); cg.addColorStop(0.35, 'rgba(255,150,60,.8)'); cg.addColorStop(1, 'rgba(160,40,16,0)');
      g.fillStyle = cg; g.beginPath(); g.arc(c.x, c.y, cr * 1.8, 0, TAU); g.fill();
      /* the pool's surface: a glow with a dark crust ring, and heat shimmering up from the core to it */
      const gr = g.createRadialGradient(q.x, q.y, r * 0.3, q.x, q.y, r + 50);
      gr.addColorStop(0, `rgba(240,140,60,${(0.35 * br).toFixed(3)})`); gr.addColorStop(r / (r + 50) * 0.8, 'rgba(180,56,22,.4)'); gr.addColorStop(r / (r + 50), 'rgba(80,20,10,.45)'); gr.addColorStop(1, 'rgba(80,20,10,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(q.x, q.y, r + 50, 0, TAU); g.fill();
      for (let k = 0; k < 3; k++){
        const u = (t * 0.3 + k / 3 + q.ph) % 1, p2 = proj(q.x, q.y, par.top * (1 - u));
        g.globalAlpha = 0.35 * Math.sin(Math.PI * u); g.strokeStyle = '#ffb070'; g.lineWidth = LWm; g.beginPath(); g.arc(p2.x, p2.y, r * (0.35 + 0.5 * u) * p2.z, 0, TAU); g.stroke();
      }
      g.globalAlpha = 1; continue;
    }
    const b = q.box; if (b[2] < camX - 60 || b[0] > camX + vw + 60 || b[3] < camY - 60 || b[1] > camY + vh + 60) continue;
    const P = q.pts, Lx = ext * q.total;
    if (!q.dep || q.depTop !== par.top){ q.dep = P.map(p => depthAt(p.x, p.y)); q.depTop = par.top; }
    /* the visible part, each point lifted to its depth */
    const pts = [];
    for (let k = 0; k < P.length; k++){
      if (q.cum[k] <= Lx){ pts.push(proj(P[k].x, P[k].y, q.dep[k])); pts[pts.length - 1].d = q.cum[k]; continue; }
      const f = (Lx - q.cum[k - 1]) / (q.cum[k] - q.cum[k - 1] || 1), x = P[k - 1].x + (P[k].x - P[k - 1].x) * f, y = P[k - 1].y + (P[k].y - P[k - 1].y) * f;
      const pp = proj(x, y, q.dep[k - 1] + (q.dep[k] - q.dep[k - 1]) * f); pp.d = Lx; pts.push(pp); break;
    }
    if (pts.length < 2) continue;
    g.lineJoin = 'round'; g.lineCap = 'round';
    /* crust, body and core, segment by segment so the ribbon widens downhill */
    const layers = [['rgba(60,14,8,.55)', 2.2, 10], ['rgba(170,52,22,.55)', 2, 0], ['rgba(240,125,50,.45)', 0.9, 0]];
    for (const [col, wk, add] of layers){
      g.strokeStyle = col;
      for (let k = 1; k < pts.length; k++){ const wd = q.w * (0.75 + 0.6 * pts[k].d / q.total); g.lineWidth = (wd * wk + add) * pts[k].z; g.beginPath(); g.moveTo(pts[k - 1].x, pts[k - 1].y); g.lineTo(pts[k].x, pts[k].y); g.stroke(); }
    }
    /* bright clots carried down the flow */
    const n = Math.max(2, Math.round(Lx / 90));
    for (let k = 0; k < n; k++){
      const d = ((t * 38 + k * Lx / n + q.ph * 500) % Lx);
      let i = 1; while (i < pts.length - 1 && pts[i].d < d) i++;
      const A = pts[i - 1], B = pts[i], f = (d - A.d) / ((B.d - A.d) || 1), x = A.x + (B.x - A.x) * f, y = A.y + (B.y - A.y) * f;
      g.globalAlpha = 0.75; g.fillStyle = '#ffd890'; g.beginPath(); g.arc(x, y, q.w * 0.32 * B.z, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
    /* the front: glows while it advances, dull while it ebbs */
    const F = pts[pts.length - 1], adv = Math.sin(TAU * (clock / q.P + q.ph)) > 0, fr = g.createRadialGradient(F.x, F.y, 2, F.x, F.y, q.w * 2.4);
    fr.addColorStop(0, adv ? 'rgba(255,175,90,.6)' : 'rgba(200,80,40,.25)'); fr.addColorStop(1, 'rgba(200,80,40,0)');
    g.fillStyle = fr; g.beginPath(); g.arc(F.x, F.y, q.w * 2.4, 0, TAU); g.fill();
  }
  /* craters: a warm rim that cools over time */
  for (const c of craters){
    if (!seen(c.x, c.y, c.r + 260, camX, camY, vw, vh)) continue;
    const k = 1 - c.age / c.life;
    /* the first moments: a shockwave racing out and embers thrown from the bowl */
    if (c.age < 1.4){
      const u = c.age / 1.4, R = c.r * (0.6 + 2.2 * smooth01(u));
      g.globalAlpha = 0.7 * (1 - u); g.strokeStyle = '#ffd2a0'; g.lineWidth = LWm; g.beginPath(); g.arc(c.x, c.y, R, 0, TAU); g.stroke();
      g.fillStyle = '#ffb36a';
      for (let e = 0; e < 14; e++){ const a = hash(e, Math.round(c.x)) * TAU, d = c.r * (0.4 + 1.6 * smooth01(u) * (0.6 + 0.6 * hash(e, 7))); g.globalAlpha = 0.9 * (1 - u); g.fillRect(c.x + Math.cos(a) * d - 2, c.y + Math.sin(a) * d - 2, 4, 4); }
    }
    /* the bowl, warm at first and cooling */
    const gr = g.createRadialGradient(c.x, c.y, c.r * 0.1, c.x, c.y, c.r);
    gr.addColorStop(0, `rgba(240,130,60,${(0.4 * k).toFixed(3)})`); gr.addColorStop(1, 'rgba(120,50,30,0)');
    g.globalAlpha = 1; g.fillStyle = gr; g.beginPath(); g.arc(c.x, c.y, c.r, 0, TAU); g.fill();
    g.globalAlpha = 0.35 * k + 0.12; g.strokeStyle = '#7a5644'; g.lineWidth = LWm; g.beginPath(); g.arc(c.x, c.y, c.r * 1.05, 0, TAU); g.stroke(); g.globalAlpha = 1;
  }
  /* black smokers: towers pouring black, scalding plumes */
  /* black smokers: the heat starts at the chimney's floor, deep down, and rises through the layers as rings that grow
     and cool on the way up (each drawn at its depth, so they slide against one another as the view moves). The damaging
     area is a clear, solid-edged disc at the top */
  for (const s of smokers){
    if (!seen(s.x, s.y, s.r + 150, camX, camY, vw, vh)) continue;
    const fl = proj(s.x, s.y, par.top);
    const cg = g.createRadialGradient(fl.x, fl.y, 0, fl.x, fl.y, s.r * 0.9 * fl.z);
    cg.addColorStop(0, 'rgba(255,170,90,.85)'); cg.addColorStop(0.5, 'rgba(220,70,30,.5)'); cg.addColorStop(1, 'rgba(120,20,10,0)');
    g.fillStyle = cg; g.beginPath(); g.arc(fl.x, fl.y, s.r * 0.9 * fl.z, 0, TAU); g.fill();
    for (let k = 0; k < 5; k++){
      const u = (t * 0.45 + k / 5) % 1, p2 = proj(s.x, s.y, par.top * (1 - u)), w = 1 - u;
      g.globalAlpha = 0.55 * Math.sin(Math.PI * Math.min(1, u * 1.2)) * (0.4 + 0.6 * w); g.strokeStyle = u < 0.5 ? '#ffb070' : '#ff6a3c'; g.lineWidth = LWm;
      g.beginPath(); g.arc(p2.x, p2.y, s.r * (0.3 + 0.55 * u) * p2.z, 0, TAU); g.stroke();
    }
    /* the black plume at the top */
    for (let k = 0; k < 4; k++){ const a = t * 0.6 + k * 1.6, u = (t * 0.4 + k * 0.25) % 1, rr2 = s.r * (0.4 + u * 0.8); g.globalAlpha = 0.45 * (1 - u); g.fillStyle = '#0c0c0c'; g.beginPath(); g.arc(s.x + Math.cos(a) * rr2 * 0.5, s.y + Math.sin(a) * rr2 * 0.5, s.r * 0.3, 0, TAU); g.fill(); }
    /* where it burns: a red disc with a solid edge that throbs a little */
    const th = 0.5 + 0.5 * Math.sin(t * 4 + s.x);
    g.globalAlpha = 0.14 + 0.06 * th; g.fillStyle = '#ff4a2a'; g.beginPath(); g.arc(s.x, s.y, s.r, 0, TAU); g.fill();
    g.globalAlpha = 0.75 + 0.2 * th; g.strokeStyle = '#ff6a3c'; g.lineWidth = LWm; g.stroke(); g.globalAlpha = 1;
  }
  /* geysers: a vent in the hot-spring floor. Idle, a slow stream of bubbles rises from it to the surface, so it can be
     found. Its timing is telegraphed: about 2.5 s before the burst the bubbles quicken (the end of 'wait'), then, while it
     builds ('bubble', 1.6 s), a column of water climbs from the vent toward the surface and a swelling dome churns there;
     the burst ('burst', 0.7 s) is a jet that breaks the surface and throws spray up toward the eye (a negative depth, so
     it rises above the water in the parallax) and out, falling back as a splash. No ring and no aim line. Drawing only:
     the timing is the map's, unchanged */
  for (const q of geysers){
    if (!seen(q.x, q.y, q.r + 80, camX, camY, vw, vh)) continue;
    const bub = q.phase === 'bubble', bur = q.phase === 'burst';
    const pre = q.phase === 'wait' ? Math.max(0, 1 - q.t / 2.5) : bub ? 1 : 0;   /* the quickening before the build */
    const b = bub ? 1 - q.t / 1.6 : bur ? 1 : 0, u = bur ? 1 - q.t / 0.7 : 0;
    const vd = Math.max(par.top * 0.35, depthAt(q.x, q.y)), v = proj(q.x, q.y, vd);
    /* the vent's mouth, on the floor */
    g.globalAlpha = 0.8; g.fillStyle = '#0a1616'; g.beginPath(); g.arc(v.x, v.y, q.r * 0.22 * v.z, 0, TAU); g.fill();
    g.globalAlpha = 0.2 + 0.5 * b; g.strokeStyle = '#bfeeea'; g.lineWidth = LWm; g.stroke();
    /* bubbles, vent to surface: a few, slow, idle; more and faster as the burst nears; none while it bursts */
    const nb = Math.round(5 + 5 * pre + 8 * b), rate = 0.45 + 1.2 * pre + 2.4 * b;
    if (!bur) for (let k = 0; k < nb; k++){
      const w = (t * rate * (0.8 + 0.4 * hash(k, 7)) + hash(k, 3)) % 1, a = hash(k, 9) * TAU + t * 0.4;
      const d = q.r * 0.2 * hash(k, 5) * (0.3 + w) * (1 + 0.6 * b), p2 = proj(q.x + Math.cos(a) * d, q.y + Math.sin(a) * d, vd * (1 - w));
      g.globalAlpha = (0.5 + 0.25 * pre) * Math.sin(Math.PI * w); g.strokeStyle = '#e6fbf8'; g.lineWidth = LWm;
      g.beginPath(); g.arc(p2.x, p2.y, (2.5 + 4 * w) * p2.z, 0, TAU); g.stroke();
    }
    /* the build: the column climbs from the vent toward the surface, and a dome swells and churns where it will break */
    if (bub || bur){
      const top = proj(q.x, q.y, vd * (1 - (bur ? 1 : b * b)));
      const fade = bur ? 1 - u * u : 1;
      g.lineCap = 'round'; g.strokeStyle = '#e6fbf8';
      g.globalAlpha = (0.18 + 0.12 * b) * fade; g.lineWidth = q.r * 0.18 * v.z;   /* the column's body: an exception to the line width */
      g.beginPath(); g.moveTo(v.x, v.y); g.lineTo(top.x, top.y); g.stroke();
      g.globalAlpha = 0.7 * fade; g.lineWidth = LWm; g.stroke(); g.lineCap = 'butt';
      if (bub){
        const dr = q.r * (0.12 + 0.3 * b) * (1 + 0.08 * Math.sin(t * 22));
        g.globalAlpha = 0.1 + 0.18 * b; g.fillStyle = '#e6fbf8'; g.beginPath(); g.arc(q.x, q.y, dr, 0, TAU); g.fill();
        g.globalAlpha = 0.35 + 0.35 * b; g.strokeStyle = '#e6fbf8'; g.lineWidth = LWm; g.beginPath();
        for (let k = 0; k <= 24; k++){ const a = k / 24 * TAU, rr = dr * (1 + 0.12 * Math.sin(a * 5 + t * 14)); k ? g.lineTo(q.x + Math.cos(a) * rr, q.y + Math.sin(a) * rr) : g.moveTo(q.x + Math.cos(a) * rr, q.y + Math.sin(a) * rr); }
        g.stroke();
      }
    }
    /* the burst: spray thrown up out of the water and outward, falling back; a splash spreads on the surface */
    if (bur){
      const H = par.P > 0 ? Math.min(0.45 / par.P, par.top * 0.8 + 0.6) : 0;
      for (let k = 0; k < 22; k++){
        const a = hash(k, 21) * TAU, sp = 0.4 + 0.6 * hash(k, 22), uu = Math.min(1, u * (1.1 + 0.4 * hash(k, 23)));
        const d = q.r * 1.3 * sp * uu, h = -H * sp * Math.sin(Math.PI * uu), p2 = proj(q.x + Math.cos(a) * d, q.y + Math.sin(a) * d, h);
        g.globalAlpha = 0.95 * (1 - uu * uu); g.fillStyle = '#eefcfa'; g.beginPath(); g.arc(p2.x, p2.y, (2 + 2.5 * hash(k, 24)) * p2.z, 0, TAU); g.fill();
      }
      /* the jet above the water: a plume of puffs from the surface up to its crown, rising and then sinking back */
      const ch = H * Math.sin(Math.PI * Math.min(1, u * 1.4));
      for (let k = 0; k < 5; k++){
        const f = k / 4, c = proj(q.x, q.y, -ch * f), cr = q.r * (0.09 + 0.07 * f) * c.z;
        g.globalAlpha = 0.3 * (1 - u); g.fillStyle = '#eefcfa'; g.beginPath(); g.arc(c.x, c.y, cr, 0, TAU); g.fill();
        g.globalAlpha = 0.85 * (1 - u); g.strokeStyle = '#eefcfa'; g.lineWidth = LWm; g.stroke();
      }
      g.globalAlpha = 0.6 * (1 - u); g.strokeStyle = '#e8fbfa'; g.lineWidth = LWm; g.beginPath(); g.arc(q.x, q.y, q.r * (0.35 + 0.9 * u), 0, TAU); g.stroke();
    }
    g.globalAlpha = 1;
  }
  /* the mending ice (the high ice veins, K.BRINE): a quiet cold shimmer, so where healing happens can be read at a
     glance: in each cell a small asterisk now and then fades in and out. Stateless, like the UV glints */
  {
    const cx0 = Math.max(0, Math.floor(camX / CELL)), cx1 = Math.min(GW - 1, Math.floor((camX + vw) / CELL)), cy0 = Math.max(0, Math.floor(camY / CELL)), cy1 = Math.min(GH - 1, Math.floor((camY + vh) / CELL));
    g.strokeStyle = '#cfeeff'; g.lineWidth = LWm; g.lineCap = 'round';
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++){
      const id = cy * GW + cx; if (grid[id] !== K.BRINE) continue;
      const per = 4 + hash(id, 11) * 4, ph = (t / per + hash(id, 12)) % 1; if (ph > 0.3) continue;
      const cyc = Math.floor(t / per + hash(id, 12)), a = Math.sin(Math.PI * ph / 0.3), x = (cx + hash(id, cyc * 5 + 1)) * CELL, y = (cy + hash(id, cyc * 5 + 2)) * CELL, r = 3 + 2 * a;
      g.globalAlpha = 0.4 * a; g.beginPath();
      for (let k = 0; k < 3; k++){ const an = k * Math.PI / 3 + hash(id, 13); g.moveTo(x - Math.cos(an) * r, y - Math.sin(an) * r); g.lineTo(x + Math.cos(an) * r, y + Math.sin(an) * r); }
      g.stroke();
    }
    g.globalAlpha = 1; g.lineCap = 'butt';
  }
  /* pumice rafts: foamy rings with gaps, shelters that drift on the gyre */
  for (const r of rafts){
    if (!seen(r.x, r.y, r.r + 30, camX, camY, vw, vh)) continue;
    g.globalAlpha = 0.18; g.fillStyle = '#b9ad94'; g.beginPath(); g.arc(r.x, r.y, r.r - 16, 0, TAU); g.fill(); g.globalAlpha = 1;
    for (let k = 0; k < 40; k++){
      const a = k / 40 * TAU, rel = a;
      if (r.gaps.some(gp => Math.abs(((rel - gp + Math.PI * 3) % TAU) - Math.PI) < 0.42)) continue;
      const aa = a + r.rot, x = r.x + Math.cos(aa) * r.r, y = r.y + Math.sin(aa) * r.r;
      g.fillStyle = k % 3 ? '#a99f88' : '#8a826f'; g.beginPath(); g.arc(x, y, 10 + hash(k, 7) * 6, 0, TAU); g.fill();
      g.fillStyle = '#4d473c'; g.beginPath(); g.arc(x + 3, y - 2, 2, 0, TAU); g.fill();
    }
  }
  /* biome names, faint, so the map can be learned */
  for (const L of LABELS){ if (seen(L.x, L.y, 300, camX, camY, vw, vh)) label(g, L.t, L.x, L.y); }
}
/* warnings drawn above the strands: UV flashes and incoming meteorites */
function drawWarnings(g, camX, camY, vw, vh, t, early, text){
  for (const u of uvFlashes){
    if (u.t > early || !seen(u.x, u.y, u.r + 40, camX, camY, vw, vh)) continue;
    const pulse = 0.5 + 0.5 * Math.sin(t * 14);
    g.globalAlpha = 0.1 + 0.14 * pulse; g.fillStyle = '#e8e2a0'; g.beginPath(); g.arc(u.x, u.y, u.r, 0, TAU); g.fill();
    g.globalAlpha = 1; g.lineWidth = LWm; g.strokeStyle = '#e3c54a'; g.setLineDash([10, 8]); g.stroke(); g.setLineDash([]);
    /* time left as a ring that recedes around the zone, rather than a number */
    timerRing(g, u.x, u.y, u.r + 12, Math.max(0, u.t) / Math.max(u.t0 || early, 0.1), '#ffe27a');
    text('UV', u.x, u.y - u.r - 22);
  }
  for (const m of meteors){
    if (!seen(m.x, m.y, m.r + 400, camX, camY, vw, vh)) continue;
    const k = 1 - m.t / 4.5;
    g.globalAlpha = 0.2 + 0.3 * k; g.strokeStyle = '#ff9a5a'; g.lineWidth = LWm; g.setLineDash([12, 8]); g.beginPath(); g.arc(m.x, m.y, m.r, 0, TAU); g.stroke(); g.setLineDash([]);
    const sx = m.x - 900 * (1 - k), sy = m.y - 700 * (1 - k);
    g.globalAlpha = 0.9; g.strokeStyle = '#ffd2a0'; g.lineWidth = LWm; g.beginPath(); g.moveTo(sx - 120, sy - 95); g.lineTo(sx, sy); g.stroke();
    g.fillStyle = '#fff3e0'; g.beginPath(); g.arc(sx, sy, 7, 0, TAU); g.fill(); g.globalAlpha = 1;
    timerRing(g, m.x, m.y, m.r + 14, Math.max(0, m.t) / 4.5, '#ffb27a');
    text('METEORITE', m.x, m.y - m.r - 24);
  }
}
/* a warning's time left: a ring from 12 o'clock, clockwise, that shrinks to nothing as the moment arrives */
function timerRing(g, x, y, r, f, col){
  f = Math.max(0, Math.min(1, f)); if (f <= 0) return;
  g.globalAlpha = 0.25; g.strokeStyle = col; g.lineWidth = LWm; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
  g.globalAlpha = 0.95; g.lineWidth = LWm; g.lineCap = 'round'; g.beginPath(); g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * f); g.stroke();
  g.lineCap = 'butt'; g.globalAlpha = 1;
}
let label = (g, t, x, y) => { g.font = '800 42px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(230,235,255,.13)'; g.fillText(t, x, y); };

/* ---------- minimap: the whole map drawn once at one pixel per cell ---------- */
const mini = {c:null, dirty:true, R:1};
/* the whole-map view (spectating): the minimap's look at three pixels a cell, built when first asked for */
const over = {c:null, dirty:true, R:3};
/* the whole-map view's own, finer copy (six pixels a cell), built the first time that view is opened */
const far = {c:null, dirty:true, R:6, full:true, slow:true};
/* returns true once built. A slow one (the whole-map view's) samples a few rows per call within ms, so it never freezes
   a frame; the caller shows the coarser picture until it is done */
function buildMinimap(M = mini, ms = Infinity){
  const R = world ? M.R : 1, PW = GW * R, PH = GH * R;
  if (!world || !M.slow){ M.job = null; }
  const c = M.c && !M.job ? M.c : (M.job ? M.job.c : document.createElement('canvas'));
  if (!M.job){ c.width = PW; c.height = PH; }
  const g = c.getContext && c.getContext('2d'); if (!g){ M.dirty = false; return true; }   /* no canvas (a server room): nothing to draw */
  if (world){
    /* the world's own look (fill, outlines, walls, colours), with half the bands: wall, shallows (1-2), middle (3-4),
       deep (5-6) and black. At one pixel per 50 px cell the full seven bands are a blur of rings; four read at a glance */
    /* the whole-map view's copy (full) keeps all seven bands, like the big map */
    const WG = window.WorldGen, T = WG.T, BR = WG.BRIGHT, Lk = look, col = [0, 0, 0], [d0, d1, d2] = Lk.deep;
    const CUT = M.full ? T.slice(0, 7) : [T[0], T[2], T[4], T[6]], REP = M.full ? [0, 1, 2, 3, 4, 5, 6] : [0, 1.5, 3.5, 5.5], NB = CUT.length;
    const brAt = r => { const k = Math.floor(r), f = r - k, v = BR[k] + (BR[Math.min(6, k + 1)] - BR[k]) * f; return Math.max(0, 1 - (1 - v) * Lk.depth); };
    const J = M.job || (M.job = {c, row:0, band:new Uint8Array(PW * PH), cols:new Float32Array(PW * PH * 3)});
    const band = J.band, cols = J.cols, low = [0, 0, 0], hs = shifting(Lk), end = performance.now() + ms;
    for (let cy = J.row; cy < PH; cy++){
      if (cy > J.row && performance.now() > end){ J.row = cy; return false; }
      for (let cx = 0; cx < PW; cx++){
        const x = (cx + 0.5) * CELL / R, y = (cy + 0.5) * CELL / R, e = surf.elev(x, y), n = cy * PW + cx;
        let b = 0; while (b < NB && e < CUT[b]) b++; band[n] = b;
        /* with hue shifting, the colour part way down for this band */
        if (hs){ surf.colour2(x, y, col, low); const f = (6 - REP[Math.min(NB - 1, b)]) / 6; for (let k = 0; k < 3; k++) col[k] = low[k] + (col[k] - low[k]) * f; } else surf.colour(x, y, col);
        cols[n * 3] = col[0]; cols[n * 3 + 1] = col[1]; cols[n * 3 + 2] = col[2];
      }
    }
    M.job = null;
    const img = g.createImageData(PW, PH);
    /* a little more fill than the big map, so the overview never goes all black; lines where the coarse band changes */
    const fill = Math.max(Lk.fill, 0.3), line = Math.max(Lk.line, Lk.fill < 0.5 ? 0.6 : 0);
    for (let cy = 0; cy < PH; cy++) for (let cx = 0; cx < PW; cx++){
      const n = cy * PW + cx, b = band[n], o = n * 4, cr = cols[n * 3], cg = cols[n * 3 + 1], cb = cols[n * 3 + 2];
      let r = d0, gg = d1, bb = d2;
      if (b < NB){
        const m = brAt(REP[b]) * (M.full ? 1 : 1.15);
        r = d0 + (cr * m - d0) * fill; gg = d1 + (cg * m - d1) * fill; bb = d2 + (cb * m - d2) * fill;
        if (b === 0 && Lk.wall > fill * m){ r = d0 + (cr * Lk.wall - d0); gg = d1 + (cg * Lk.wall - d1); bb = d2 + (cb * Lk.wall - d2); }
      }
      /* an edge: a neighbour (right or below) is a shallower coarse band; the line takes the shallower band's brightness */
      const nb = Math.min(cx < PW - 1 ? band[n + 1] : b, cy < PH - 1 ? band[n + PW] : b, cx > 0 ? band[n - 1] : b, cy > 0 ? band[n - PW] : b);
      if (line > 0 && nb < b){ const mm = 1 - Lk.lineFade * (1 - brAt(REP[nb])) * 0.8; r += (cr * mm - r) * line; gg += (cg * mm - gg) * line; bb += (cb * mm - bb) * line; }
      img.data[o] = Math.min(255, r); img.data[o + 1] = Math.min(255, gg); img.data[o + 2] = Math.min(255, bb); img.data[o + 3] = 255;
    }
    /* active lava, at its fullest */
    const st = CELL / 2 / R, hot = (x, y) => { const cx = Math.floor(x / CELL * R), cy = Math.floor(y / CELL * R); if (cx < 0 || cy < 0 || cx >= PW || cy >= PH) return; const o = (cy * PW + cx) * 4; img.data[o] = 235; img.data[o + 1] = 96; img.data[o + 2] = 36; };
    for (const q of lavas){
      if (q.kind === 'pool'){ for (let y = q.y - q.r1; y <= q.y + q.r1; y += st) for (let x = q.x - q.r1; x <= q.x + q.r1; x += st) if (Math.hypot(x - q.x, y - q.y) <= q.r1) hot(x, y); continue; }
      for (let k = 1; k < q.pts.length; k++){ const A = q.pts[k - 1], B = q.pts[k], n = Math.ceil(Math.hypot(B.x - A.x, B.y - A.y) / st); for (let j = 0; j <= n; j++) hot(A.x + (B.x - A.x) * j / n, A.y + (B.y - A.y) * j / n); }
    }
    g.putImageData(img, 0, 0); M.c = c; M.dirty = false; return true;
  }
  M.dirty = false; return true;
}
/* the whole map as one picture, in map coordinates (the caller's transform places it), for the whole-map view */
function drawOverview(g, fine){
  let M = world ? (fine ? far : over) : mini;
  if (M === far && far.dirty && !buildMinimap(far, 5)) M = over;   /* the fine copy is still being made: the coarse one meanwhile */
  if (M.dirty) buildMinimap(M);
  if (!M.c) return;
  g.imageSmoothingEnabled = true; g.drawImage(M.c, 0, 0, GW * CELL, GH * CELL);
}
/* the part of the map the minimap shows: the lobby's pool and a margin, or the whole world */
function miniView(){ return {x:0, y:0, w:W, h:H}; }
function drawMinimap(g, x, y, w){
  if (mini.dirty) buildMinimap();
  const v = miniView(), k = w / v.w, px = X => x + (X - v.x) * k, py = Y => y + (Y - v.y) * k;
  g.imageSmoothingEnabled = true; g.drawImage(mini.c, v.x / CELL, v.y / CELL, v.w / CELL, v.h / CELL, x, y, w, v.h * k);
  for (const s of smokers){ g.fillStyle = '#ff6a3a'; g.fillRect(px(s.x) - 1, py(s.y) - 1, 2.5, 2.5); }
  for (const r of rafts){ g.fillStyle = '#c9bfa6'; g.beginPath(); g.arc(px(r.x), py(r.y), 2, 0, TAU); g.fill(); }
  for (const m of meteors){ g.strokeStyle = '#ff9a5a'; g.beginPath(); g.arc(px(m.x), py(m.y), 4, 0, TAU); g.stroke(); }
}

/* ---------- network: a server room sends its live map state; a client mirrors it ----------
   The terrain itself comes from the seed (generate is deterministic), so only what changes during a round is sent. */
const r2 = v => Math.round(v * 100) / 100, PHC = {wait:'w', bubble:'b', burst:'x'};
function netState(){
  return {c:r2(clock), r:rafts.map(r => [Math.round(r.u * 1e5) / 1e5, r2(r.rot)]), g:geysers.map(g => [PHC[g.phase], r2(g.t), g.to ? springs.indexOf(g.to) : -1]),
          dn:dents.map(d => [d.x, d.y, d.r]),
          cr:craters.map(c => [Math.round(c.x), Math.round(c.y), c.r, r2(c.age), c.life]), m:meteors.map(m => [Math.round(m.x), Math.round(m.y), r2(m.t), m.r]),
          uv:uvFlashes.map(u => [Math.round(u.x), Math.round(u.y), Math.round(u.r), r2(u.t)]), melt:[...melted]};
}
const PH = {w:'wait', b:'bubble', x:'burst'};
function applyNet(st){
  if (!st || !grid) return;
  clock = st.c; tide = 0.5 + 0.5 * Math.cos(clock * TAU / 80);
  st.r.forEach((v, i) => { const r = rafts[i]; if (r){ r.u = v[0]; r.rot = v[1]; } }); placeRafts(0);
  st.g.forEach((v, i) => { const g = geysers[i]; if (g){ g.phase = PH[v[0]] || 'wait'; g.t = v[1]; g.to = v[2] >= 0 ? springs[v[2]] : null; } });
  /* dents the server pressed in since the last update (or all of them, joining mid-round) */
  if (st.dn && st.dn.length > dents.length) for (const v of st.dn.slice(dents.length)) addDent(v[0], v[1], v[2]);
  craters = st.cr.map(v => ({x:v[0], y:v[1], r:v[2], age:v[3], life:v[4]}));
  meteors = st.m.map(v => ({x:v[0], y:v[1], t:v[2], r:v[3]}));
  uvFlashes = st.uv.map(v => ({x:v[0], y:v[1], r:v[2], t:v[3]}));
  const now = new Set(st.melt);
  for (const key of [...melted]) if (!now.has(key)){ grid[key] = K.ICE; melted.delete(key); dirty(key % GW, Math.floor(key / GW)); }
  for (const key of now) if (!melted.has(key)){ grid[key] = K.BRINE; melted.add(key); dirty(key % GW, Math.floor(key / GW)); }
}
/* between server updates a client keeps the clock, tide, rafts and timers moving, but makes no events of its own */
function coast(dt){
  if (!grid || !raftRoute) return;
  clock += dt; tide = 0.5 + 0.5 * Math.cos(clock * TAU / 80); placeRafts(dt);
  for (const c of craters) c.age += dt;
  for (const g of geysers) g.t = Math.max(0, g.t - dt);
  for (const m of meteors) m.t = Math.max(0, m.t - dt);
  for (const u of uvFlashes) u.t = Math.max(0, u.t - dt);
}

/* ---------- queries for the bots: where is the nearest or a random cell of some kinds ---------- */
function nearestOf(types, x, y, maxD){
  const cx0 = Math.floor(x / CELL), cy0 = Math.floor(y / CELL), want = new Uint8Array(CELLS.length);
  for (const t of types) want[t] = 1;
  const R = Math.ceil((maxD || 3000) / CELL);
  for (let r = 0; r <= R; r++){
    let best = null, bd = 1e9;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++){
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const cx = cx0 + dx, cy = cy0 + dy;
      if (cx < 0 || cy < 0 || cx >= GW || cy >= GH || !want[grid[cy * GW + cx]]) continue;
      const d = dx * dx + dy * dy; if (d < bd){ bd = d; best = {x:(cx + 0.5) * CELL, y:(cy + 0.5) * CELL}; }
    }
    if (best) return best;
  }
  return null;
}
function randomOf(types){
  let total = 0; for (const t of types) total += byType[t].length;
  if (!total) return null;
  let r = Math.floor(Math.random() * total);
  for (const t of types){ const L = byType[t]; if (r < L.length){ const i = L[r]; return {x:(i % GW + 0.5) * CELL, y:(Math.floor(i / GW) + 0.5) * CELL}; } r -= L.length; }
  return null;
}

return {get W(){ return W; }, get H(){ return H; }, get world(){ return world; }, get surface(){ return surf; }, get worldHash(){ return world ? worldHash : 0; }, get worldLook(){ return JSON.parse(JSON.stringify(look)); }, setWorldLook, LOOK_BASE, CELL, K, CELLS, generate, update, typeAt, cellAt, solidAt, speedAt, flowAt, zoneAt, shelterAt, saltAt, smokerAt, lowTide, poolAt,
  setLobbyEnv:on => { lobbyEnv = !!on; if (!lobbyEnv){ meteors = []; uvFlashes = []; } },
  spawnSpot, miniView, findPath, lineClear, nearestOf, randomOf, netState, applyNet, coast, typeCount:t => byType[t].length, drawBase, drawOver, drawWarnings, setLineW, drawMinimap, drawOverview, boost, ready,
  setLabelDrawer:f => { label = f; },
  get lavas(){ return lavas; }, lavaAt, lavaNear, lowsOf, warm, setLow,
  get lobby(){ return lobby; }, get tide(){ return tide; }, get springs(){ return springs; }, get smokers(){ return smokers; }, get rafts(){ return rafts; }, get pools(){ return pools; },
  get meteors(){ return meteors; }, get uvFlashes(){ return uvFlashes; }, get craters(){ return craters; }, get geysers(){ return geysers; }, get chunkCount(){ return chunks.size; }, get chunkMB(){ return chunkBytes / 1e6; },  setSoft, renderChunk};
};
window.SoupMap = makeSoupMap();
window.SoupMap.create = makeSoupMap;
