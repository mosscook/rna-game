/* Sound effects (public/sfx.js), checked with no browser and no speakers.
   1. Every sound: renders the same each time, starts and ends at silence (no clicks), peaks at exactly 1 before its
      gain, is short, sits where a laptop's small speakers can play it (250 Hz - 4 kHz) and is not harsh (little above 4 kHz).
   2. The ear: a real round is played with sound on (against a stand-in for the browser's audio) and what it chose to
      play is compared with what happened: a pickup sound for each letter collected, a fold sound for each fold.
   3. Listening changes nothing: the same round with sound off and with sound on ends in exactly the same state. */
import '../src/dom-shim.js';
import {makeGame} from '../src/game.js';
await import('../public/sfx.js');
import {bands, all} from '../tools/sfxwav.mjs';
const S = globalThis.SoupSfx, SR = S.SR;
let bad = 0; const fail = m => { bad++; console.error('FAIL ' + m); };

/* ---------- 1. the sounds ---------- */
const list = all();
for (const s of list){
  const d = s.data, again = S.render(s.name, s.variant);
  let peak = 0, ok = true; for (let i = 0; i < d.length; i++){ if (!(d[i] === d[i])) ok = false; if (d[i] !== again[i]) ok = false; peak = Math.max(peak, Math.abs(d[i])); }
  if (!ok) fail(`${s.key}: not the same twice, or not a number`);
  if (Math.abs(peak - 1) > 1e-3) fail(`${s.key}: peak ${peak}`);
  if (Math.abs(d[0]) > 0.02 || Math.abs(d[d.length - 1]) > 0.001) fail(`${s.key}: starts or ends away from silence (${d[0]}, ${d[d.length - 1]})`);
  if (d.length / SR > 2) fail(`${s.key}: longer than 2 s`);
  /* a soft start: no jump at the beginning (the first half millisecond stays under a tenth of full) */
  for (let i = 0; i < 0.0005 * SR; i++) if (Math.abs(d[i]) > 0.1){ fail(`${s.key}: starts too suddenly`); break; }
  const b = bands(d, [250, 1000, 4000]).share;
  if (b[1] + b[2] < 0.75) fail(`${s.key}: only ${Math.round((b[1] + b[2]) * 100)}% of it is between 250 Hz and 4 kHz`);
  if (b[3] > 0.2) fail(`${s.key}: ${Math.round(b[3] * 100)}% of it is above 4 kHz`);
  if (!(s.def.gain > 0 && s.def.gain <= 0.6)) fail(`${s.key}: gain ${s.def.gain}`);
  if (!s.def.label || !(s.def.prio >= 1 && s.def.prio <= 3) || !(s.def.gap > 0)) fail(`${s.key}: needs a label, a prio of 1-3 and a gap`);
}
console.log(`sounds ok: ${list.length} buffers from ${S.NAMES.length} sounds`);

/* ---------- a stand-in for the browser's audio: remembers nothing, plays nothing ---------- */
const param = () => ({value:0, setValueAtTime(v){ this.value = v; }, linearRampToValueAtTime(){}, cancelScheduledValues(){}});
class FakeAudio {
  constructor(){ this.currentTime = 0; this.state = 'running'; this.destination = {}; }
  createGain(){ return {gain:param(), connect(){}, disconnect(){}}; }
  createStereoPanner(){ return {pan:param(), connect(){}}; }
  createWaveShaper(){ return {connect(){}}; }
  createBuffer(c, n){ const d = new Float32Array(n); return {length:n, duration:n / SR, getChannelData:() => d}; }
  createBufferSource(){ return {buffer:null, playbackRate:param(), connect(){}, start(){}, stop(){}}; }
  resume(){ this.state = 'running'; } suspend(){ this.state = 'suspended'; }
}
const mem = new Map();
globalThis.localStorage = {getItem:k => mem.has(k) ? mem.get(k) : null, setItem:(k, v) => mem.set(k, String(v))};
globalThis.AudioContext = FakeAudio;
globalThis.setTimeout = () => 0;   /* the engine's timers (making buffers ahead, falling asleep) are not wanted here */

/* ---------- 2 and 3. a round, with and without the ear ---------- */
function round(withSound){
  /* the same random numbers both times */
  let r = 12345; const rnd = Math.random; Math.random = () => { r = (Math.imul(r, 1103515245) + 12345) & 0x7fffffff; return r / 0x7fffffff; };
  const heard = {}, hooks = {};
  const {sim, MAP} = makeGame({minStrands:10, round:100, hooks:{dirty:p => hooks.dirty && hooks.dirty(p), fx:e => hooks.fx && hooks.fx(e), end(){}}});
  sim.reset(777);
  const me = sim.addHuman('AUG', 'h1');
  let sfx = null;
  if (withSound){
    sfx = S.create({MAP, SEG:globalThis.SoupSegments, onPlay:(n, v, g) => { heard[n] = (heard[n] || 0) + 1; if (!(g > 0 && g <= 1.2)) fail(`${n} played at ${g}`); }});
    sfx.setOn(true);
    hooks.dirty = p => { if (p === me) sfx.changed(); }; hooks.fx = e => sfx.fx(e);
  }
  const dt = 1 / 30; let folds = 0, deaths = 0, wasAlive = true;
  if (sfx) for (let k = 0; k < 30; k++){ sfx.context.currentTime += dt; sfx.track(dt, me, sim); }   /* the start screen */
  sim.start();
  for (let k = 0; k < 30 * 100 && sim.state === 'play'; k++){
    /* steer to the nearest letter; fold when the tail is long; walk into trouble now and then */
    let best = null, bd = 1e9; for (const q of sim.nucs){ const d = Math.hypot(q.x - me.s.head.x, q.y - me.s.head.y); if (d < bd){ bd = d; best = q; } }
    if (best){ me.tx = best.x; me.ty = best.y; }
    if (me.alive && me.s.tail.length >= 9 && k % 20 === 0){ if (sim.fold(me)) folds++; }
    if (k === 900) MAP.meteors.push({x:me.s.head.x + 300, y:me.s.head.y, t:3, r:240});
    if (k === 1500) MAP.uvFlashes.push({x:me.s.head.x, y:me.s.head.y, r:170, t:3.5});
    if (k === 2400 && me.alive) me.s.damage();
    sim.step(dt);
    if (wasAlive && !me.alive) deaths++; wasAlive = me.alive;
    if (sfx){ sfx.context.currentTime += dt; sfx.track(dt, me, sim); }
  }
  /* run on to the end of the round */
  for (let k = 0; k < 400 && sim.state === 'play'; k++){ sim.step(dt); if (sfx){ sfx.context.currentTime += dt; sfx.track(dt, me, sim); } }
  if (sfx) for (let k = 0; k < 30; k++){ sfx.context.currentTime += dt; sfx.track(dt, me, sim); }   /* the results screen */
  Math.random = rnd;
  const print = sim.players.map(p => `${p.name}:${p.s.seq}:${Math.round(p.s.head.x)},${Math.round(p.s.head.y)}`).join('|') + '|' + sim.nucs.length + '|' + r;
  return {heard, print, stats:me.stats, folds, deaths, sfx};
}
const quiet = round(false), loud = round(true);
if (quiet.print !== loud.print) fail('the round played differently with sound on');
const h = loud.heard, st = loud.stats;
console.log('heard in one round:', Object.entries(h).map(([k, v]) => `${k} ${v}`).join(', '));
console.log(`the round: ${st.letters} letters, ${loud.folds} folds, ${loud.deaths} deaths, ${st.hitsTaken} hits and ${st.cutsTaken} cuts taken`);
/* letters picked up within 70 ms of each other share one sound, so a few fewer sounds than letters is right */
if (!(h.pickup >= st.letters * 0.8 && h.pickup <= st.letters)) fail(`pickups: ${h.pickup} sounds for ${st.letters} letters`);
/* (other strands' folds nearby are heard too, so there can be more) */
if ((h.fold || 0) + (h.junk || 0) < loud.folds) fail(`folds: ${(h.fold || 0) + (h.junk || 0)} sounds for ${loud.folds} folds`);
if (!h.start || !h.end) fail('no start or end sound');
if (!h.meteorwarn || !h.impact) fail('no meteorite warning or impact');
if (!h.uvwarn || !h.uvflash) fail('no UV warning or flash');
if (loud.deaths && !h.death) fail('died without a sound');
const a = loud.sfx.stats;
console.log(`engine: ${a.played} played, ${a.merged} merged into a neighbour, ${a.dropped} too far or too faint, ${a.stolen} voices taken over`);
if (bad) process.exit(1);
console.log('sfx ok');
