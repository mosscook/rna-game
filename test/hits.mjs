/* Cleaver hits: a fast tip cannot skip through a rival between steps, and a player's Cleaver is checked against where
   rivals were on their screen (lag compensation). Runs the real sim with no page. */
import {makeGame, RS} from '../src/game.js';
const SEG = globalThis.SoupSegments;
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) fails++; };

/* the same strands, spawn points and wiggles every run, so runs with and without lag can be compared */
function seedRandom(n){ let a = n >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function setup(){
  seedRandom(7);
  const {sim} = makeGame({minStrands:0, round:600});
  sim.reset(4242);
  const a = sim.addHuman('A', 'h1'), b = sim.addHuman('B', 'h2');
  sim.start();
  const mv = RS.recipeSeq('Mover'), cl = RS.recipeSeq('Cleaver');
  a.s.setSeq(mv + cl, [{fn:'Mover', start:0, end:mv.length - 1}, {fn:'Cleaver', start:mv.length, end:mv.length + cl.length - 1}]);
  for (const p of [a, b]){ p.inv = 0; p.tx = p.s.head.x; p.ty = p.s.head.y; }
  for (let i = 0; i < 20; i++){ hold(a); hold(b); sim.step(1 / 30); }
  return {sim, a, b};
}
const hold = p => { p.tx = p.s.head.x; p.ty = p.s.head.y; };
const tipOf = a => { const f = sim0(a).find(f => f.fn === 'Cleaver'); return a.s.nodes[SEG.get('Cleaver').tips(f)[0]]; };
const sim0 = a => a.s.functions;
/* translate a's whole strand so its first spike tip lands on (x, y) */
const putTip = (a, x, y) => { const t = tipOf(a), h = a.s.head; a.s.place(h.x + x - t.x, h.y + y - t.y); hold(a); };

/* 1. tunneling: the tip jumps from 20 px on one side of a rival letter to 20 px on the other each step (hit reach 13) */
{
  const {sim, a, b} = setup();
  let hits = 0;
  for (let k = 0; k < 12; k++){
    const n = b.s.nodes, j = Math.floor(n.length / 2), p = n[j], q0 = n[j - 1], q1 = n[j + 1];
    let dx = q1.x - q0.x, dy = q1.y - q0.y; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
    const side = k % 2 ? 1 : -1;
    putTip(a, p.x - dy * 20 * side, p.y + dx * 20 * side);
    b.inv = 0; hold(b);
    const before = b.stats.hitsTaken + b.stats.cutsTaken;
    sim.step(1 / 30);
    if (b.stats.hitsTaken + b.stats.cutsTaken > before){ hits = k + 1; break; }
  }
  ok(hits > 0 && hits <= 2, `a tip that crosses a rival between steps strikes it (on crossing ${hits})`);
}

/* 2. lag compensation: a tip waits on a rival's path; with 0.2 s of lag the strike lands about 6 steps later,
   when the rival's position 0.2 s ago reaches the tip */
function firstHit(lag){
  const {sim, a, b} = setup();
  a.lag = lag;
  /* b swims toward a far point; once it is under way, the tip waits 100 px ahead on its path */
  const h0 = {x:b.s.head.x, y:b.s.head.y}, goal = {x:h0.x + Math.cos(b.s.heading) * 2000, y:h0.y + Math.sin(b.s.heading) * 2000};
  const away = {x:h0.x + 600, y:h0.y + 600};
  for (let k = 0; k < 12; k++){ b.tx = goal.x; b.ty = goal.y; putTip(a, away.x, away.y); sim.step(1 / 30); }
  const h1 = b.s.head, d = Math.hypot(h1.x - h0.x, h1.y - h0.y) || 1;
  const P = {x:h1.x + (h1.x - h0.x) / d * 100, y:h1.y + (h1.y - h0.y) / d * 100};
  for (let k = 0; k < 60; k++){
    b.tx = goal.x; b.ty = goal.y; b.inv = 0;
    putTip(a, P.x, P.y);
    const before = b.stats.hitsTaken + b.stats.cutsTaken;
    sim.step(1 / 30);
    if (b.stats.hitsTaken + b.stats.cutsTaken > before) return k;
  }
  return -1;
}
const k0 = firstHit(0), k1 = firstHit(0.2);
ok(k0 >= 0 && k1 >= 0 && k1 - k0 >= 4 && k1 - k0 <= 8, `lag compensation: first strike at step ${k0} with no lag, ${k1} with 0.2 s (expected about 6 later)`);
const k2 = firstHit(2);
ok(k2 >= 0 && k2 - k0 <= 9, `lag compensation is capped (2 s of lag strikes at step ${k2})`);

/* 3. the page and the server lay strands out at the same size */
ok(RS.S.glyphSize === globalThis.SoupSim.GLYPH, `strand size matches the page (glyph ${RS.S.glyphSize})`);

if (fails){ console.log(`${fails} failed`); process.exit(1); }
console.log('hits ok');
