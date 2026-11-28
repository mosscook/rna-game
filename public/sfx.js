/* RNA Strand Soup: sound effects. No audio files: every sound is a few lines of arithmetic, rendered once into a small
   buffer the first time sound is switched on, and played back as a one-shot (the cheapest thing Web Audio can do).

   Three parts, top to bottom:
     1. SOUNDS     the registry: every sound's loudness, priority and recipe, in one place (tune them here)
     2. the engine an AudioContext made only after a tap or key press, 6 voices, repeats merged, asleep when silent
     3. the ear    watches the game (your strand, the map's hazards, the puffs the page already draws) and decides
                   what to play. It only reads: the sim never hears about sound, so the game plays the same with it on or off.

   const sfx = SoupSfx.create({MAP, SEG});
   sfx.play('pickup', {base:'A'})                 one of yours: full level, centred
   sfx.play('fold', {fn:'Cleaver', x, y})         with x, y (world px): quieter with distance from the listener, and panned
   sfx.setOn(true) / sfx.setVolume(0..1)          the bottom bar's button and slider (remembered in localStorage)
   each frame: sfx.track(dt, strand's player, world)   and from the page's hooks: sfx.changed(), sfx.fx(e)

   The recipes are plain functions of (buffer, variant), so Node can run them too: tools/sfxsheet.mjs draws them and
   writes WAVs, test/sfx.mjs checks their levels. */
(G => {
'use strict';
const SR = 24000;                 /* buffers are made at 24 kHz: nothing here is brighter than about 6 kHz, and it halves the work */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

/* ---------- 1. the recipes' building blocks (pure arithmetic into a Float32Array) ---------- */
/* its own random numbers, so a sound is the same every time and the game's Math.random is never touched */
let seed = 1;
const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; };
/* a sine that glides from f0 to f1 and dies away: f0 < f1 is a bubble or a drop, f0 > f1 a thud or a sigh.
   att: seconds to fade in (soft starts, so nothing clicks); dec: seconds for the level to fall to about a third */
function tone(o, t0, dur, f0, f1, amp, dec, att = 0.004, curve = 1){
  const a = Math.floor(t0 * SR), n = Math.min(o.length - a, Math.floor(dur * SR)), na = Math.floor(att * SR), nf = Math.floor(0.004 * SR);
  const w0 = TAU * f0 / SR, dw = TAU * (f1 - f0) / SR, fade = Math.exp(-1 / (dec * SR));
  let ph = 0, e = amp;
  for (let i = 0; i < n; i++){
    ph += w0 + dw * (curve === 1 ? i / n : Math.pow(i / n, curve));
    let v = Math.sin(ph) * e; e *= fade;
    if (i < na) v *= 0.5 - 0.5 * Math.cos(Math.PI * i / na);
    if (n - i < nf) v *= (n - i) / nf;
    o[a + i] += v;
  }
}
/* a plucked, slightly glassy note (a thumb piano under water): the note, plus two quieter overtones that are not
   whole multiples of it and fade faster. glass: how much of the overtones (0 = round and dull, 1 = glassy) */
function pluck(o, t0, f, amp, dec, glass = 0.35){
  const room = o.length / SR - t0, d = (k) => Math.min(dec * k * 5, room);
  tone(o, t0, d(1), f, f, amp, dec, 0.003);
  if (glass > 0){ tone(o, t0, d(0.35), f * 2.76, f * 2.76, amp * 0.28 * glass, dec * 0.35, 0.002); if (f * 5.4 < 7000) tone(o, t0, d(0.18), f * 5.4, f * 5.4, amp * 0.12 * glass, dec * 0.18, 0.002); }
}
/* filtered hiss: noise between hp and lp Hz. lp may be a function of 0..1 (a sweep). shape(0..1) is its loudness over time */
function hiss(o, t0, dur, amp, lp, hp, shape){
  const a = Math.floor(t0 * SR), n = Math.min(o.length - a, Math.floor(dur * SR)), sweep = typeof lp === 'function'; let y = 0, y2 = 0, z = 0;
  const kh = 1 - Math.exp(-TAU * (hp || 20) / SR); let kl = sweep ? 0 : 1 - Math.exp(-TAU * lp / SR);
  for (let i = 0; i < n; i++){
    const u = i / n; if (sweep && !(i & 31)) kl = 1 - Math.exp(-TAU * lp(u) / SR);
    y += (rand() * 2 - 1 - y) * kl; y2 += (y - y2) * kl; z += (y2 - z) * kh;
    o[a + i] += (y2 - z) * amp * shape(u) * 3;
  }
}
const hump = u => Math.sin(Math.PI * u);                         /* swells and fades */
const fall = k => u => Math.min(1, u * 60) * Math.exp(-u * k);   /* starts at once, dies away */
/* a handful of bubbles: n of them over dur seconds, more and louder toward the end if swell */
function bubbles(o, t0, dur, n, fLo, fHi, amp, swell){
  for (let k = 0; k < n; k++){
    const u = swell ? Math.sqrt(rand()) : rand(), f = fLo + (fHi - fLo) * rand() * rand();
    tone(o, t0 + u * dur, 0.07, f, f * (1.5 + rand() * 0.5), amp * (swell ? 0.35 + 0.65 * u : 0.5 + 0.5 * rand()), 0.03, 0.006);
  }
}
/* the finishing pass every sound gets: muffle it (water takes the top off), cut the silence off the end, fade the last
   20 ms, and bring the loudest point to 1 so each sound's gain below means the same thing */
function finish(o, muffle){
  const k = 1 - Math.exp(-TAU * (muffle || 5000) / SR); let y = 0, y2 = 0, peak = 0, last = 0;
  for (let i = 0; i < o.length; i++){ y += (o[i] - y) * k; y2 += (y - y2) * k; o[i] = y2; const v = Math.abs(y2); if (v > peak) peak = v; }
  if (!(peak > 0)) return o;
  for (let i = o.length - 1; i > 0; i--) if (Math.abs(o[i]) > peak * 0.008){ last = i; break; }
  o = o.subarray(0, Math.min(o.length, last + Math.floor(0.03 * SR)));
  const tail = Math.min(o.length, Math.floor(0.02 * SR));
  for (let i = 0; i < o.length; i++) o[i] /= peak;
  for (let i = 0; i < tail; i++) o[o.length - 1 - i] *= i / tail;
  return o;
}

/* the notes: D major pentatonic (D E F# A B), which cannot clash with itself however sounds overlap */
const D4 = 293.66, st = n => D4 * Math.pow(2, n / 12);
/* letters: the two that pair are a fifth apart (A with U, G with C), and the bigger molecules (the purines A and G)
   are the lower notes. One buffer, played at these speeds */
const BASE_RATE = {A:1, G:Math.pow(2, 2 / 12), U:Math.pow(2, 7 / 12), C:Math.pow(2, 9 / 12)};
/* a fold's little chord, by what it made: semitones above D4, one after another. Unknown types get the first */
const CHORDS = {Mover:[12, 19, 24], Cleaver:[19, 24, 26], Membrane:[7, 12, 16], Detector:[21, 24, 28], 'Self-cutter':[26, 21, 19], Joiner:[12, 14, 19], Repairer:[16, 19, 24]};

/* ---------- the registry ----------
   gain  how loud, 0..1 (every recipe's loudest point is 1 before this). The dev panel's sliders change these
   prio  when all the voices are busy, a higher one may take a lower one's voice (3 = warnings, 2 = yours, 1 = scenery)
   gap   seconds before the same sound may start again: rapid repeats merge into one
   len   seconds;  muffle: the low-pass over the whole sound, Hz (default 5000)
   far   how much of it is left when it is somebody else's, before distance (default 0.5)
   make(o, v)  the recipe. v is the variant, for the sounds that have them (variants lists the ones made ahead of time) */
const SOUNDS = {
  pickup:{label:'Letter picked up', gain:0.26, prio:2, gap:0.07, len:0.26,
    make(o){ tone(o, 0, 0.05, 470, 590, 0.5, 0.03, 0.003); pluck(o, 0.012, 587.33, 1, 0.075, 0.5); }},
  drop:{label:'Letter dropped or lost', gain:0.2, prio:1, gap:0.08, len:0.2,
    make(o){ tone(o, 0, 0.16, 560, 300, 1, 0.05, 0.004, 0.6); }},
  fold:{label:'Fold: a working segment', gain:0.36, prio:2, gap:0.2, len:0.95, variants:Object.keys(CHORDS),
    /* v: 'Mover', or 'Mover+' for a lucky fold (one more note on top, an octave above the last) */
    make(o, v = 'Mover'){
      const lucky = v.endsWith('+'), ch = CHORDS[lucky ? v.slice(0, -1) : v] || CHORDS.Mover;
      tone(o, 0, 0.09, st(ch[0]) * 0.5, st(ch[0]), 0.35, 0.05, 0.004);
      ch.forEach((n, i) => pluck(o, 0.03 + i * 0.07, st(n), 1 - i * 0.12, 0.2 + i * 0.03, 0.4));
      if (lucky){ pluck(o, 0.03 + 3 * 0.07, st(ch[2] + 12), 0.5, 0.22, 0.9); pluck(o, 0.03 + 4 * 0.07, st(ch[2] + 19), 0.35, 0.22, 0.9); }
    }},
  junk:{label:'Fold: junk', gain:0.34, prio:2, gap:0.2, len:0.34, muffle:1400,
    make(o){ pluck(o, 0, st(0), 1, 0.06, 0); pluck(o, 0.08, st(-2), 0.8, 0.07, 0); hiss(o, 0, 0.06, 0.25, 900, 200, fall(8)); }},
  damage:{label:'Damage taken (or a hit nearby)', gain:0.5, prio:2, gap:0.12, len:0.34, muffle:2600,
    make(o){ tone(o, 0, 0.2, 440, 210, 1, 0.07, 0.005, 0.5); hiss(o, 0, 0.09, 0.5, 1600, 300, fall(7)); }},
  sizzle:{label:'Burned: lava or a smoker\'s heat', gain:0.32, prio:2, gap:0.3, len:0.7, muffle:4200,
    make(o){
      hiss(o, 0, 0.7, 0.7, 4200, 1300, u => Math.min(1, u * 30) * Math.exp(-u * 4.5) * (0.6 + 0.4 * Math.sin(u * 150)));
      for (let k = 0; k < 9; k++) hiss(o, 0.03 + rand() * 0.4, 0.012, 0.9, 5000, 1800, hump);
      tone(o, 0, 0.18, 300, 170, 0.5, 0.06, 0.006);
    }},
  cut:{label:'Cut: a strand is cut', gain:0.4, prio:2, gap:0.2, len:0.6, muffle:3600,
    make(o){
      hiss(o, 0, 0.05, 0.7, 3000, 500, fall(6));
      tone(o, 0.01, 0.34, st(24), st(12), 0.8, 0.12, 0.004, 0.5); tone(o, 0.01, 0.3, st(24) * 2.76, st(12) * 2.76, 0.16, 0.05);
      tone(o, 0.02, 0.3, 380, 190, 0.8, 0.09, 0.008, 0.5);
    }},
  snick:{label:'Your Cleaver cut someone', gain:0.34, prio:2, gap:0.2, len:0.36,
    make(o){ hiss(o, 0, 0.03, 0.5, 4500, 1200, u => Math.min(1, u * 12) * Math.exp(-u * 5)); pluck(o, 0.005, st(19), 0.9, 0.05, 0.8); pluck(o, 0.07, st(26), 1, 0.07, 0.8); }},
  regrow:{label:'Cleaver grown back', gain:0.26, prio:2, gap:0.3, len:0.42,
    make(o){ [[0, 420], [0.09, 530], [0.18, 670]].forEach(([t, f], i) => tone(o, t, 0.09, f, f * 1.9, 0.7 + i * 0.15, 0.04, 0.006)); pluck(o, 0.2, st(26), 0.4, 0.09, 0.6); }},
  join:{label:'Fragment or cut-off piece taken on', gain:0.36, prio:2, gap:0.3, len:0.62,
    make(o){ tone(o, 0, 0.14, 250, 620, 0.9, 0.09, 0.012, 1.6); pluck(o, 0.13, st(12), 0.8, 0.2, 0.3); pluck(o, 0.15, st(19), 0.7, 0.22, 0.3); }},
  repairer:{label:'Repairer sets off', gain:0.3, prio:2, gap:0.5, len:0.95,
    make(o){ [16, 19, 24, 28, 31].forEach((n, i) => pluck(o, i * 0.075, st(n), 0.9 - i * 0.1, 0.22, 0.7)); hiss(o, 0, 0.5, 0.06, 5000, 2500, hump); }},
  mend:{label:'A segment mended', gain:0.3, prio:2, gap:0.25, len:0.6, muffle:3200,
    make(o){ pluck(o, 0, st(7), 0.9, 0.16, 0.15); pluck(o, 0.12, st(12), 1, 0.2, 0.15); }},
  icemend:{label:'Mended by the ice', gain:0.24, prio:2, gap:0.25, len:0.9, muffle:6500,
    make(o){ pluck(o, 0, st(28), 1, 0.3, 1); pluck(o, 0.1, st(31), 0.7, 0.32, 1); tone(o, 0, 0.5, st(40), st(40), 0.1, 0.2, 0.01); }},
  death:{label:'Strand falls apart', gain:0.42, prio:2, gap:0.6, len:1.25, muffle:3000,
    make(o){
      [[0, 700], [0.1, 560], [0.22, 450], [0.37, 350], [0.55, 270], [0.76, 210]].forEach(([t, f], i) => tone(o, t, 0.2, f, f * 0.62, 1 - i * 0.1, 0.08, 0.006));
      hiss(o, 0, 1.2, 0.3, 1100, 250, u => hump(Math.sqrt(u)) * (1 - u)); bubbles(o, 0.05, 0.9, 8, 300, 900, 0.3, false);
    }},
  respawn:{label:'A new core forms', gain:0.28, prio:2, gap:0.6, len:0.75,
    make(o){ tone(o, 0, 0.6, st(12), st(12), 0.6, 0.5, 0.22); tone(o, 0, 0.6, st(19), st(19), 0.45, 0.5, 0.28); tone(o, 0.3, 0.12, 400, 900, 0.5, 0.06, 0.01); pluck(o, 0.4, st(24), 0.7, 0.14, 0.5); }},
  heat:{label:'Close to a smoker or lava', gain:0.36, prio:1, gap:2.5, len:1.0, muffle:1800,
    make(o){
      hiss(o, 0, 1.0, 1, 900, 280, u => hump(u) * (0.75 + 0.25 * Math.sin(u * 56)));
      tone(o, 0, 1.0, 262, 247, 0.3, 2, 0.3); bubbles(o, 0.1, 0.8, 6, 320, 620, 0.28, false);
    }},
  uvwarn:{label:'UV flash coming', gain:0.34, prio:3, gap:0.3, len:0.4, muffle:6500,
    make(o){ pluck(o, 0, st(24), 0.9, 0.06, 0.6); pluck(o, 0.11, st(28), 1, 0.08, 0.6); }},
  uvflash:{label:'UV flash', gain:0.3, prio:2, gap:0.2, len:0.8, muffle:6500,
    make(o){ hiss(o, 0, 0.6, 0.5, 4500, 1800, fall(6)); [31, 35, 38].forEach((n, i) => tone(o, i * 0.012, 0.7, st(n), st(n) * 0.985, 0.5 - i * 0.1, 0.2, 0.006)); }},
  meteorwarn:{label:'Meteorite coming', gain:0.4, prio:3, gap:0.5, len:1.0, muffle:2600,
    /* two soft swells, falling: low, but with enough at 300-700 Hz to come out of a laptop's small speakers */
    make(o){ for (const t of [0, 0.46]) { const e = 0.42;
      const a = Math.floor(t * SR), n = Math.floor(e * SR); let p1 = 0, p2 = 0;
      for (let i = 0; i < n; i++){ const u = i / n, f = 470 - 130 * u; p1 += TAU * f / SR; p2 += TAU * f * 2 / SR; o[a + i] += (Math.sin(p1) + 0.25 * Math.sin(p2)) * Math.pow(hump(u), 1.5); }
      hiss(o, t, e, 0.12, 1100, 300, hump); } }},
  impact:{label:'Meteorite lands', gain:0.58, prio:3, gap:0.5, len:1.5, muffle:2400,
    make(o){
      tone(o, 0, 0.5, 400, 150, 1, 0.16, 0.012, 0.4); tone(o, 0, 0.4, 620, 260, 0.45, 0.1, 0.012, 0.4);
      hiss(o, 0, 0.5, 0.8, 1400, 280, fall(5)); hiss(o, 0.05, 1.4, 0.45, 800, 250, u => hump(Math.sqrt(u)) * (1 - u));
      bubbles(o, 0.25, 1.0, 10, 300, 800, 0.2, false);
    }},
  bubbles:{label:'Geyser about to burst', gain:0.24, prio:1, gap:1, len:1.5,
    make(o){ bubbles(o, 0, 1.4, 22, 420, 1300, 1, true); }},
  geyser:{label:'Geyser bursts', gain:0.4, prio:2, gap:0.5, len:1.0, muffle:4500,
    make(o){ hiss(o, 0, 0.9, 1, u => 500 + 3200 * Math.sin(Math.PI * Math.min(1, u * 1.6) / 2), 250, u => Math.min(1, u * 14) * Math.pow(1 - u, 1.6)); tone(o, 0, 0.3, 200, 520, 0.4, 0.14, 0.02); bubbles(o, 0.1, 0.7, 12, 500, 1500, 0.3, false); }},
  start:{label:'Round starts', gain:0.34, prio:2, gap:1, len:1.1,
    make(o){ tone(o, 0, 0.1, 300, 600, 0.3, 0.05, 0.006); [12, 19, 24].forEach((n, i) => pluck(o, 0.04 + i * 0.12, st(n), 0.85 + i * 0.07, 0.3, 0.4)); }},
  thirty:{label:'30 seconds left', gain:0.26, prio:2, gap:1, len:0.7,
    make(o){ pluck(o, 0, st(19), 1, 0.12, 0.3); pluck(o, 0.17, st(19), 0.85, 0.12, 0.3); pluck(o, 0.34, st(24), 0.6, 0.16, 0.3); }},
  end:{label:'Round over', gain:0.36, prio:3, gap:1, len:1.7,
    make(o){ [24, 19, 16, 12].forEach((n, i) => pluck(o, i * 0.14, st(n), 0.9, 0.4, 0.4)); pluck(o, 0.62, st(0), 0.7, 0.5, 0.2); pluck(o, 0.62, st(7), 0.6, 0.5, 0.2); }}
};
const NAMES = Object.keys(SOUNDS);
const DEFAULT_GAIN = Object.fromEntries(NAMES.map(n => [n, SOUNDS[n].gain]));
/* one sound as samples. The same numbers come out every time (the random bits restart from the sound's name) */
function render(name, variant){
  const d = SOUNDS[name]; if (!d) return null;
  seed = 7; for (const c of name + (variant || '')) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) | 0;
  const o = new Float32Array(Math.ceil(d.len * SR));
  d.make(o, variant);
  return finish(o, d.muffle);
}

/* ---------- 2. the engine ---------- */
const WARM_FIRST = ['pickup', 'drop', 'fold', 'junk', 'damage', 'cut', 'start'];   /* made first: the ones a round needs straight away */
const VOICES = 6;                 /* sounds at once. More than this and a small speaker turns to mush anyway */
const QUIET = 0.55;               /* the slider's starting point (its loudness goes with the square: this is about a third of full) */
const SLEEP_AFTER = 20;           /* seconds of silence before the audio device is let go (it wakes on the next sound) */
const HEAR = 1500;                /* px: other strands' sounds further than this are not played at all */
const NEAR = 420;                 /* px at which somebody else's sound is down to half */

function create(o){
  o = o || {};
  const MAP = o.MAP, SEG = o.SEG;
  const AC = o.AudioContext || G.AudioContext || G.webkitAudioContext;   /* o.AudioContext, o.remember:false: for tests */
  const store = (() => { try { return o.remember === false ? null : G.localStorage || null; } catch(e){ return null; } })();
  /* waking and resting the audio device answer later, and may refuse: never an error worth reporting */
  const wake = () => { try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch(e){} }, rest = () => { try { const p = ctx.suspend(); if (p && p.catch) p.catch(() => {}); } catch(e){} };
  const load = (k, d) => { try { const v = JSON.parse(store.getItem(k) || 'null'); return v == null ? d : v; } catch(e){ return d; } };
  const save = (k, v) => { try { store.setItem(k, JSON.stringify(v)); } catch(e){} };
  /* off until someone turns it on: a classroom of laptops without headphones should be silent unless the teacher wants otherwise */
  const pref = load('soup2.sfx', {});
  let on = !!pref.on, vol = typeof pref.vol === 'number' ? clamp(pref.vol, 0, 1) : QUIET;
  /* dev-panel tuning: a master trim and any changed gains, remembered on this device */
  const tuned = load('soup2.sfxTune', {});
  let master = typeof tuned.master === 'number' ? tuned.master : 1;
  for (const [k, v] of Object.entries(tuned.gains || {})) if (SOUNDS[k] && typeof v === 'number') SOUNDS[k].gain = v;
  const saveTune = () => save('soup2.sfxTune', {master, gains:tuneChanged().gains});
  function tuneChanged(){ const gains = {}; for (const n of NAMES) if (SOUNDS[n].gain !== DEFAULT_GAIN[n]) gains[n] = SOUNDS[n].gain; return {master, gains}; }

  let ctx = null, out = null, bufs = new Map(), queue = [], sleepT = 0, lastPlay = 0;
  const slots = [];               /* the voices: each keeps its own volume and pan nodes for good; only the one-shot source is new per sound */
  const lastAt = Object.create(null);
  const stats = {played:0, merged:0, dropped:0, stolen:0, renderMs:0, rendered:0};
  let lx = 0, ly = 0, hasEar = false;

  const level = () => vol * vol * master;
  function buffer(name, variant){
    const key = variant ? name + '|' + variant : name;
    let b = bufs.get(key);
    if (!b){
      const t0 = performance.now(), data = render(name, variant);
      b = ctx.createBuffer(1, data.length, SR); b.getChannelData(0).set(data);
      bufs.set(key, b); stats.rendered++; stats.renderMs += performance.now() - t0;
    }
    return b;
  }
  /* make the sounds one at a time between frames (each takes a millisecond or two; all of them, about two seconds
     after sound is first switched on), so switching it on never costs a visible frame. One asked for sooner is made on the spot */
  function warm(){
    if (!ctx || !queue.length) return;
    const [n, v] = queue.shift(); buffer(n, v);
    if (queue.length) setTimeout(warm, 60);
  }
  /* needs a tap or a key press first (browsers refuse to start audio otherwise): called from those */
  function unlock(force){
    if (!AC || (!on && !ctx && !force)) return false;
    if (!ctx){
      try { ctx = new AC({latencyHint:'interactive'}); } catch(e){ return false; }
      /* everything goes through one volume and a soft ceiling: however many sounds pile up, the output bends instead
         of clipping, and never passes about 0.8 of full scale */
      out = ctx.createGain(); out.gain.value = level();
      const lim = ctx.createWaveShaper(), curve = new Float32Array(513);
      for (let i = 0; i < 513; i++){ const x = (i - 256) / 256 * 2; curve[i] = Math.tanh(x * 1.25) * 0.8; }
      /* the curve covers levels from -2 to 2 (a WaveShaper reads -1..1, so halve on the way in). Quiet sound passes unchanged */
      const pre = ctx.createGain(); pre.gain.value = 0.5;
      lim.curve = curve; out.connect(pre); pre.connect(lim); lim.connect(ctx.destination);
      for (let i = 0; i < VOICES; i++){
        const g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        g.gain.value = 0; if (p){ g.connect(p); p.connect(out); } else g.connect(out);
        slots.push({g, p, src:null, end:0, prio:0});
      }
      queue = []; for (const n of WARM_FIRST.concat(NAMES.filter(n => !WARM_FIRST.includes(n)))){ const vs = SOUNDS[n].variants; if (vs) for (const v of vs) queue.push([n, v]); else queue.push([n]); }
      setTimeout(warm, 0);
    }
    if (on && ctx.state === 'suspended') wake();
    return true;
  }
  /* asleep when there is nothing to hear: no audio thread work at all while the start screen sits there, the game is
     paused, the tab is hidden or sound is off */
  function nap(){ sleepT = 0; if (!ctx || ctx.state !== 'running') return; if (!on || ctx.currentTime - lastPlay > SLEEP_AFTER || (G.document && G.document.hidden)) rest(); else sleepT = setTimeout(nap, 5000); }

  let heard = o.onPlay || null;   /* told about every sound that starts (tests, the dev panel) */
  /* opt: x, y (world px: somebody else's, so quieter with distance and panned), gain and rate (multipliers),
     base (a letter: sets the pitch), fn and lucky (a fold's chord), force (the dev panel's audition: plays even when off) */
  function play(name, opt){
    const d = SOUNDS[name];
    if (!d || !(on || (opt && opt.force))) return false;
    if (!ctx){ if (!(opt && opt.force) || !unlock(true)) return false; }
    if (ctx.state !== 'running' && G.document && G.document.hidden) return false;
    const now = ctx.currentTime;
    let g = d.gain * (opt && opt.gain != null ? opt.gain : 1), pan = 0;
    if (opt && opt.x != null && hasEar){
      const dx = opt.x - lx, dy = opt.y - ly, dd = Math.sqrt(dx * dx + dy * dy);
      if (dd > HEAR){ stats.dropped++; return false; }
      g *= (d.far != null ? d.far : 0.5) / (1 + dd * dd / (NEAR * NEAR)); pan = clamp(dx / 900, -0.7, 0.7);
    }
    if (g < 0.004){ stats.dropped++; return false; }
    if (lastAt[name] != null && now - lastAt[name] < d.gap){ stats.merged++; return false; }
    /* a free voice; failing that, the least important one that is nearest its end, if this sound matters at least as much */
    let s = null;
    for (const v of slots) if (v.end <= now){ s = v; break; }
    if (!s){
      for (const v of slots) if (!s || v.prio < s.prio || (v.prio === s.prio && v.end < s.end)) s = v;
      if (s.prio > d.prio || (s.prio === d.prio && s.end - now > 0.25)){ stats.dropped++; return false; }
      stats.stolen++;
    }
    let variant; if (name === 'fold') variant = (opt && CHORDS[opt.fn] ? opt.fn : 'Mover') + (opt && opt.lucky ? '+' : '');
    const src = ctx.createBufferSource(); src.buffer = buffer(name, variant);
    const rate = (opt && opt.base && BASE_RATE[opt.base] || 1) * (opt && opt.rate || 1);
    src.playbackRate.value = rate;
    /* a voice taken over: fade the old sound out over 8 ms first, so there is no click */
    let at = now; const gp = s.g.gain;
    gp.cancelScheduledValues(now);
    if (s.src && s.end > now){ at = now + 0.009; gp.setValueAtTime(gp.value, now); gp.linearRampToValueAtTime(0, now + 0.008); try { s.src.stop(at); } catch(e){} }
    gp.setValueAtTime(g, at);
    if (s.p) s.p.pan.setValueAtTime(pan, at);
    src.connect(s.g); src.start(at);
    s.src = src; s.end = at + src.buffer.duration / rate; s.prio = d.prio;
    lastAt[name] = now; lastPlay = now; stats.played++;
    if (heard) heard(name, variant || (opt && opt.base) || '', g);
    if (ctx.state !== 'running') wake();   /* asleep: the sound is lined up, and plays as the device wakes */
    if (!sleepT) sleepT = setTimeout(nap, 5000);
    return true;
  }
  function setOn(v){
    on = !!v; save('soup2.sfx', {on, vol});
    if (on) unlock(); else if (ctx){ for (const s of slots) if (s.src && s.end > ctx.currentTime){ try { s.src.stop(); } catch(e){} s.end = 0; } nap(); }
    ear.fresh();
  }
  function setVolume(v){ vol = clamp(+v || 0, 0, 1); save('soup2.sfx', {on, vol}); if (out) out.gain.value = level(); }
  if (G.document){
    /* sound was left on last time: start it at the first tap or key press of this visit */
    const first = () => { if (on) unlock(); };
    G.document.addEventListener('pointerdown', first, {passive:true}); G.document.addEventListener('keydown', first, {passive:true});
    G.document.addEventListener('visibilitychange', () => { if (ctx && G.document.hidden) nap(); });
  }

  /* ---------- 3. the ear: what happened, worked out from what the page can already see ----------
     The same code serves single player and rooms, because it never asks the sim: it compares your strand with how it
     was a moment ago (in a room that strand is the server's, mirrored by net.js), reads the map's hazard lists (which a
     room sends anyway), and listens to the puffs both draw. So rooms need no new messages. */
  const ear = (() => {
    let who = null, was = null, dirty = false, pollT = 0, hazT = 0, stateWas = null, lobbyWas = false, tlWas = 0, quietT = 0, seedWas = null;
    let heatAt = -9, clock = 0;
    const own = {hit:-9, cut:-9, death:-9, fold:-9, join:-9};      /* when your own strand last made each kind of sound */
    const told = new Map();                                        /* hazards already announced: key -> stage */
    let gey = [];
    /* puffs wait a moment (0.12 s) so your own events can claim them first; a fixed ring, nothing made per puff */
    const ring = Array.from({length:16}, () => ({kind:'', x:0, y:0, at:-1})); let ringN = 0;

    const snap = p => {
      const s = p.s, segs = s.segments, fns = s.functions, len = s.length, folded = segs.length ? segs[segs.length - 1].end + 1 : 0;
      let dam = 0, armed = false; for (const f of fns){ if (f.damaged) dam++; if (f.jstate === 'armed' && !f.damaged) armed = true; }
      return {len, folded, nseg:segs.length, dam, armed, helpers:s.helpers ? s.helpers.length : 0, cutter:!!s.cutter, rest:p.rest ? p.rest.size : 0, alive:!!p.alive, last:len ? s.seq[len - 1] : '', segs};
    };
    /* start again from how things are now, without a sound: a new strand to follow, a new map, or the tab was away */
    function fresh(){ who = null; was = null; told.clear(); gey = []; quietT = 0.3; for (const r of ring) r.at = -1; }
    const mine = kind => { own[kind] = clock; };
    function diff(p){
      const a = was, b = snap(p), h = p.s.head; was = b;
      if (!a) return;
      if (a.alive !== b.alive){ if (b.alive) play('respawn'); else { play('death'); mine('death'); } return; }
      if (!b.alive) return;
      if (b.helpers > a.helpers) play('repairer');
      if (b.rest > a.rest){ play('snick'); mine('cut'); }
      else if (b.rest < a.rest && b.folded >= a.folded) play('regrow');
      if (b.folded > a.folded){
        if (b.len > a.len){ play('join', a.armed ? null : RATE_UP); mine('join'); }      /* a whole piece arrived: a Joiner's take, or a cut-off piece taken on */
        else {
          const made = b.segs.filter(g => g.start >= a.folded && g.fn);
          if (made.length) play('fold', {fn:made[0].fn, lucky:made.some(g => g.q > 1)}); else play('junk');
          mine('fold');
        }
      } else if (b.folded < a.folded){
        /* folded letters gone: a Repairer leaving and its helpers tidying are quiet; a Self-cutter's own cut is a drop; the rest is a cut */
        if (b.helpers > a.helpers || a.helpers || b.helpers){ /* quiet */ }
        else if (a.cutter || b.cutter){ play('drop'); mine('cut'); }
        else { play('cut'); mine('cut'); }
      } else if (b.len > a.len) play('pickup', BASE[b.last] || null);
      else if (b.len < a.len && !a.helpers) play('drop');
      if (b.dam > a.dam){
        const hot = MAP && (MAP.smokerAt(h.x, h.y, 220) || (MAP.lavas && MAP.lavas.length && MAP.lavaNear(h.x, h.y, b.len * 14 + 60)));
        play(hot ? 'sizzle' : 'damage'); mine('hit');
      } else if (b.dam < a.dam && b.folded >= a.folded) play(MAP && MAP.cellAt(h.x, h.y).mends ? 'icemend' : 'mend');
    }
    const BASE = {A:{base:'A'}, U:{base:'U'}, G:{base:'G'}, C:{base:'C'}}, RATE_UP = {rate:1.19};
    const pos = {x:0, y:0, gain:1, rate:1};
    /* hazards, five times a second: warnings for the ones close enough to matter. A UV flash is only announced once the
       page would draw its warning (1.8 s ahead, or a Detector's 4.5 s), so sound gives away nothing the screen does not */
    function hazards(p, h){
      const early = MAP.uvFlashes.length && SEG ? SEG.warnEarly(p.s.functions.filter(f => !f.damaged)) : 1.8;
      for (const u of MAP.uvFlashes){
        if (u.t > early) continue;
        const d = Math.hypot(u.x - h.x, u.y - h.y) - u.r; if (d > 260) continue;
        const key = 'u' + Math.round(u.x) + ',' + Math.round(u.y), stage = u.t <= 0.9 ? 2 : 1;
        if ((told.get(key) || 0) >= stage) continue;
        told.set(key, stage);
        play('uvwarn', {gain:d <= 0 ? 1 : 1 / (1 + d * d / 16000), rate:stage === 2 ? 1.26 : 1});
      }
      for (const m of MAP.meteors){
        const d = Math.hypot(m.x - h.x, m.y - h.y) - m.r; if (d > 900) continue;
        const key = 'm' + Math.round(m.x) + ',' + Math.round(m.y), stage = m.t <= 1.3 ? 2 : 1;
        if ((told.get(key) || 0) >= stage) continue;
        told.set(key, stage);
        play('meteorwarn', {gain:d <= 0 ? 1 : Math.max(0.25, 1 / (1 + d * d / 160000)), rate:stage === 2 ? 1.33 : 1});
      }
      if (told.size > 40) told.clear();
      const gs = MAP.geysers;
      for (let i = 0; i < gs.length; i++){
        const g = gs[i];
        if (g.phase === 'bubble' && gey[i] !== 'bubble' && Math.hypot(g.x - h.x, g.y - h.y) < 700) play('bubbles', {x:g.x, y:g.y, gain:2});
        gey[i] = g.phase;
      }
      /* heat: a low rumble when the head is close to a smoker or lava (at most every few seconds) */
      if (clock - heatAt > 2.5 && p.alive && (MAP.smokerAt(h.x, h.y, 110) || (MAP.lavas && MAP.lavas.length && MAP.lavaNear(h.x, h.y, 70)))){ heatAt = clock; play('heat'); }
    }
    /* the round: start, 30 seconds left, over */
    function round(world){
      const st = world.state, lobby = !!world.lobby, tl = world.timeLeft;
      if (stateWas != null){
        /* a round begins: from the start screen, the results, or a room's lobby (not when joining one already going) */
        if (st === 'play' && !lobby && (stateWas === 'ready' || stateWas === 'idle' || stateWas === 'over' || (stateWas === 'play' && lobbyWas))) play('start');
        else if (st === 'over' && stateWas === 'play') play('end');
        else if (st === 'play' && !lobby && tlWas > 30 && tl <= 30 && tl > 28) play('thirty');
      }
      stateWas = st; lobbyWas = lobby; tlWas = tl;
    }
    /* a puff the page draws, sorted into a kind of sound by its colour and size (sim.js chooses those) */
    function fx(e){
      if (!on) return;
      const kind = e.flash ? (e.col === 'sun' ? 'uvflash' : 'impact') : e.col === 'flow' ? 'geyser' : e.col === 'mg' ? 'hit'
        : e.col === 'warn' ? (e.r >= 55 ? 'death' : e.r >= 36 ? 'cut' : 'hit') : e.r >= 33 ? 'join' : e.r >= 29 ? 'fold' : '';
      if (!kind) return;
      const r = ring[ringN]; ringN = (ringN + 1) % ring.length;
      r.kind = kind; r.x = e.x; r.y = e.y; r.at = clock + 0.12;
    }
    const FAR = {hit:'damage', cut:'cut', death:'death', fold:'fold', join:'join', uvflash:'uvflash', impact:'impact', geyser:'geyser'};
    function puffs(){
      for (const r of ring){
        if (r.at < 0 || r.at > clock) continue;
        r.at = -1;
        /* yours already made its own sound */
        if (own[r.kind] != null && clock - own[r.kind] < 0.45 && Math.hypot(r.x - lx, r.y - ly) < 900) continue;
        pos.x = r.x; pos.y = r.y; pos.gain = r.kind === 'fold' || r.kind === 'join' ? 0.6 : r.kind === 'impact' || r.kind === 'uvflash' || r.kind === 'geyser' ? 2 : 1; pos.rate = 1;
        play(FAR[r.kind], pos);
      }
    }
    /* each frame. p: the strand on screen (yours, or the one being watched); world: the sim or the room's mirror */
    function track(dt, p, world){
      if (!on) return;
      clock += dt;
      if (dt > 0.5 || p !== who || world.seed !== seedWas){ fresh(); who = p || null; seedWas = world.seed; }
      hazT += dt;
      const slow = hazT > 0.2; if (slow){ hazT = 0; round(world); }
      if (quietT > 0){ quietT -= dt; return; }
      if (p){
        const s = p.s, h = s.head; lx = h.x; ly = h.y; hasEar = true;
        /* compare the strand with how it was: at once when the page says it changed or its length, life or resting
           Cleavers differ (all free to check), and twice a second anyway for what gives no sign (a mend, a watched strand's fold) */
        pollT += dt;
        if (dirty || pollT > 0.5 || !was || s.length !== was.len || !!p.alive !== was.alive || (p.rest ? p.rest.size : 0) !== was.rest){ dirty = false; pollT = 0; diff(p); }
        if (slow && MAP && p.alive && !world.lobby) hazards(p, h);
      }
      puffs();
    }
    return {track, fx, fresh, changed(){ dirty = true; }};
  })();

  return {
    play, track:ear.track, fx:ear.fx, changed:ear.changed, setOn, setVolume, unlock,
    listen(x, y){ lx = x; ly = y; hasEar = true; },
    get on(){ return on; }, get volume(){ return vol; }, get supported(){ return !!AC; }, get running(){ return !!ctx && ctx.state === 'running'; },
    get stats(){ return Object.assign({voices:ctx ? slots.filter(s => s.end > ctx.currentTime).length : 0, state:ctx ? ctx.state : 'none', buffers:bufs.size, kb:Math.round([...bufs.values()].reduce((n, b) => n + b.length * 4, 0) / 1024)}, stats); },
    /* dev panel: audition and tune */
    NAMES, SOUNDS, DEFAULT_GAIN, VOICES,
    audition(name, opt){ return play(name, Object.assign({force:true}, opt)); },
    get master(){ return master; }, setMaster(v){ master = clamp(+v || 0, 0, 2); saveTune(); if (out) out.gain.value = level(); },
    setGain(name, v){ if (SOUNDS[name]){ SOUNDS[name].gain = clamp(+v || 0, 0, 1); saveTune(); } },
    tuneChanged,
    tuneApply(t){ master = t && typeof t.master === 'number' ? t.master : 1; for (const n of NAMES) SOUNDS[n].gain = t && t.gains && typeof t.gains[n] === 'number' ? t.gains[n] : DEFAULT_GAIN[n]; saveTune(); if (out) out.gain.value = level(); },
    /* make every sound now, in one go (about 0.1 s): for the sound lab and tests. The game makes them a few at a time instead */
    prepare(){ if (!ctx && !unlock(true)) return; while (queue.length){ const [n, v] = queue.shift(); buffer(n, v); } },
    get context(){ return ctx; }, set onPlay(f){ heard = f; }
  };
}

G.SoupSfx = {create, render, SOUNDS, NAMES, SR, CHORDS, BASE_RATE, VOICES, QUIET};
})(typeof window !== 'undefined' ? window : globalThis);
