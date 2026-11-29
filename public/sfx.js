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
/* ---- the wetter, stranger blocks: squelch, rasp, stick, gurgle, eerie ----
   resonate: a resonant band-pass (a state-variable filter) run over a source signal src(i, u); f is its centre in Hz,
   or a function of 0..1 (a sweep); q how sharp (higher rings more); shape(u) the loudness over time */
function resonate(o, t0, dur, src, f, q, amp, shape){
  const a = Math.floor(t0 * SR), n = Math.min(o.length - a, Math.floor(dur * SR)), sweep = typeof f === 'function'; let lo = 0, bp = 0, F = 0;
  for (let i = 0; i < n; i++){
    const u = i / n; if (i === 0 || (sweep && !(i & 15))) F = 2 * Math.sin(Math.PI * Math.min(sweep ? f(u) : f, SR / 6) / SR);
    const x = src(i, u), hp = x - lo - bp / q; bp += F * hp; lo += F * bp;
    o[a + i] += bp * amp * (shape ? shape(u) : 1);
  }
}
const noise = () => rand() * 2 - 1;
/* squelch: something soft pressed and let go. Noise and a few low pulses through a ringing filter that slides from
   f0 to f1 (down is a squish, up a slurp), with a thump under it */
function squelch(o, t0, dur, f0, f1, amp, q = 7){
  const k = Math.log(f1 / f0); let pulse = 0;
  resonate(o, t0, dur, (i, u) => { pulse = (i % Math.floor(SR / (90 + 60 * u))) < 3 ? 1 : pulse * 0.7; return noise() * 0.6 + pulse; },
    u => f0 * Math.exp(k * u), q, amp, u => Math.min(1, u * 25) * Math.pow(1 - u, 1.3));
  tone(o, t0, dur * 0.6, Math.max(260, f0 * 0.5), Math.max(260, f1 * 0.4), amp * 0.35, dur * 0.2, 0.006);
}
/* rasp: a throaty creak, vocal fry. Irregular clicks (fr0 -> fr1 a second, jittered) through two formants, so it
   sounds like a voice or a hinge rather than a buzzer. fm: the first formant's centre, Hz (or a function of 0..1) */
function rasp(o, t0, dur, fr0, fr1, fm, amp, shape = hump){
  let next = 0, c = 0;
  const src = i => { if (i >= next){ const fr = fr0 + (fr1 - fr0) * (i / (dur * SR)); next = i + SR / fr * (0.75 + rand() * 0.5); c = 1; } else c *= 0.6; return c + noise() * 0.08; };
  resonate(o, t0, dur, src, fm, 4, amp, shape);
  next = 0; resonate(o, t0, dur, src, typeof fm === 'function' ? u => fm(u) * 2.6 : fm * 2.6, 6, amp * 0.45, shape);
}
/* stick: tacky things pulling apart, velcro, a wet tongue. n tiny pops over dur seconds, bunched at the start when peel */
function stick(o, t0, dur, n, amp, fLo = 900, fHi = 3200, peel = true){
  for (let k = 0; k < n; k++){
    const u = peel ? Math.pow(rand(), 1.8) : rand(), f = fLo + (fHi - fLo) * rand(), a = amp * (0.4 + 0.6 * rand()) * (peel ? 1 - u * 0.6 : 1);
    resonate(o, t0 + u * dur, 0.006 + rand() * 0.01, () => noise(), f, 6, a, u2 => Math.min(1, u2 * 8) * (1 - u2));
  }
}
/* gurgle: liquid moving through a narrow throat. Bubble chirps in clumps (each a quick rising sine), over a low glug:
   noise through a ringing filter that wobbles a few times a second */
function gurgle(o, t0, dur, density, fLo, fHi, amp, glug = 0.5){
  let t = 0;
  while (t < dur){
    const clump = 1 + Math.floor(rand() * 4);
    for (let c = 0; c < clump && t < dur; c++){
      const f = fLo + (fHi - fLo) * rand() * rand(), d = 0.012 + rand() * 0.03, u = t / dur;
      tone(o, t0 + t, d * 2.5, f, f * (1.6 + rand()), amp * (0.5 + 0.5 * rand()) * hump(Math.min(1, u * 1.2 + 0.1)), d, 0.003, 2.2);
      t += d * (0.6 + rand());
    }
    t += (0.05 + rand() * 0.25) / density;
  }
  if (glug > 0){ const w = 5 + rand() * 6; resonate(o, t0, dur, () => noise(), u => 380 + 150 * Math.sin(TAU * w * u * dur), 14, amp * glug, u => hump(u) * (0.6 + 0.4 * Math.sin(TAU * w * 0.5 * u * dur))); }
}
/* eerie: two sines a hair apart (they beat, slowly), a stray overtone that is no whole multiple, a slow wobble and a
   sag in pitch. A note that is not quite right */
function eerie(o, t0, dur, f, amp, sag = 0.03, att = 0.08){
  const a = Math.floor(t0 * SR), n = Math.min(o.length - a, Math.floor(dur * SR)), na = Math.max(1, Math.floor(att * SR)); let p1 = 0, p2 = 0, p3 = 0;
  for (let i = 0; i < n; i++){
    const u = i / n, wob = 1 + 0.006 * Math.sin(TAU * 5.3 * u * dur), ff = f * (1 - sag * u) * wob;
    p1 += TAU * ff / SR; p2 += TAU * ff * 1.013 / SR; p3 += TAU * ff * 2.41 / SR;
    let e = Math.pow(1 - u, 1.4); if (i < na) e *= 0.5 - 0.5 * Math.cos(Math.PI * i / na);
    o[a + i] += (Math.sin(p1) + Math.sin(p2) * 0.8 + Math.sin(p3) * 0.18 * (1 - u)) * amp * 0.5 * e;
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
const AMB = ['1', '2', '3'];      /* each ambient sound comes in three takes, so the background never loops audibly */
const SOUNDS = {
  /* ---- your strand ---- */
  pickup:{label:'Letter picked up', gain:0.3, prio:2, gap:0.07, len:0.22, muffle:4200,
    make(o){ squelch(o, 0, 0.12, 380, 1300, 0.9, 9); tone(o, 0.03, 0.12, 520, 820, 0.45, 0.04, 0.004, 2); }},
  drop:{label:'Letter dropped or lost', gain:0.24, prio:1, gap:0.08, len:0.26, muffle:3800,
    make(o){ stick(o, 0, 0.08, 7, 0.7, 1200, 3000); squelch(o, 0.03, 0.18, 900, 320, 0.7); }},
  fold:{label:'Fold: a working segment', gain:0.36, prio:2, gap:0.2, len:1.1, variants:Object.keys(CHORDS), muffle:4500,
    /* a gooey schlorp as it folds, then its chord: notes that beat and sag a little. v: 'Mover', or 'Mover+' for a lucky fold */
    make(o, v = 'Mover'){
      const lucky = v.endsWith('+'), ch = CHORDS[lucky ? v.slice(0, -1) : v] || CHORDS.Mover;
      squelch(o, 0, 0.22, 260, 1100, 0.7, 6);
      ch.forEach((n, i) => eerie(o, 0.12 + i * 0.08, 0.8 - i * 0.1, st(n), 0.75 - i * 0.12, 0.02, 0.02));
      if (lucky) gurgle(o, 0.3, 0.6, 3, 900, 2400, 0.45, 0);
    }},
  junk:{label:'Fold: junk', gain:0.36, prio:2, gap:0.2, len:0.45, muffle:1800,
    make(o){ rasp(o, 0, 0.32, 70, 38, u => 650 - 300 * u, 1, u => Math.min(1, u * 20) * Math.pow(1 - u, 1.5)); squelch(o, 0.02, 0.2, 600, 260, 0.5, 5); }},
  damage:{label:'Damage taken (or a hit nearby)', gain:0.5, prio:2, gap:0.12, len:0.42, muffle:3000,
    make(o){ rasp(o, 0, 0.3, 120, 45, u => 1100 - 600 * u, 1, u => Math.min(1, u * 30) * Math.pow(1 - u, 2)); stick(o, 0, 0.12, 10, 0.6, 1400, 3200); squelch(o, 0.03, 0.25, 700, 280, 0.5); }},
  sizzle:{label:'Burned: lava or a smoker\'s heat', gain:0.34, prio:2, gap:0.3, len:0.8, muffle:3800,
    make(o){ stick(o, 0, 0.7, 40, 0.75, 1500, 3600, false); hiss(o, 0, 0.7, 0.35, 3600, 1200, fall(4)); rasp(o, 0, 0.5, 90, 50, 800, 0.5, fall(5)); }},
  cut:{label:'Cut: a strand is cut', gain:0.42, prio:2, gap:0.2, len:0.75, muffle:3400,
    /* a wet tear: tacky pops racing apart, a squelch, then a low note that sags */
    make(o){ stick(o, 0, 0.14, 22, 0.8, 1000, 3200); squelch(o, 0.05, 0.3, 1400, 300, 0.8, 6); eerie(o, 0.1, 0.6, st(0), 0.6, 0.12, 0.03); }},
  snick:{label:'Your Cleaver cut someone', gain:0.34, prio:2, gap:0.2, len:0.4, muffle:4200,
    make(o){ squelch(o, 0, 0.08, 500, 2200, 0.9, 10); stick(o, 0.02, 0.1, 9, 0.5, 1600, 3400); eerie(o, 0.05, 0.3, st(19), 0.4, 0.08, 0.01); }},
  regrow:{label:'Cleaver grown back', gain:0.28, prio:2, gap:0.3, len:0.6, muffle:3800,
    /* a creak that rises, as if something stretched back into shape */
    make(o){ rasp(o, 0, 0.45, 25, 110, u => 400 + 900 * u, 1); gurgle(o, 0.1, 0.4, 3, 600, 1600, 0.35, 0); }},
  join:{label:'Fragment or cut-off piece taken on', gain:0.38, prio:2, gap:0.3, len:0.8, muffle:3600,
    /* a long slurp, then a sticky gloop as it latches on */
    make(o){ squelch(o, 0, 0.45, 220, 1500, 0.9, 5); gurgle(o, 0.05, 0.4, 4, 500, 1400, 0.4, 0.3); squelch(o, 0.42, 0.22, 900, 300, 0.7, 8); stick(o, 0.45, 0.12, 8, 0.4); }},
  repairer:{label:'Repairer sets off', gain:0.3, prio:2, gap:0.5, len:1.0, muffle:4200,
    /* chittering: a quick, bright creak that flutters, and bubbles running up the strand */
    make(o){ rasp(o, 0, 0.8, 140, 220, u => 900 + 500 * Math.sin(u * 40), 0.8); gurgle(o, 0.1, 0.8, 3, 700, 2000, 0.45, 0); }},
  mend:{label:'A segment mended', gain:0.32, prio:2, gap:0.25, len:0.7, muffle:3200,
    make(o){ squelch(o, 0, 0.18, 300, 800, 0.6, 7); eerie(o, 0.1, 0.55, st(12), 0.8, -0.03, 0.04); }},
  icemend:{label:'Mended by the ice', gain:0.26, prio:2, gap:0.25, len:1.1, muffle:5500,
    /* a glassy creak and crystal ticks */
    make(o){ rasp(o, 0, 0.7, 12, 30, u => 1600 - 500 * u, 0.6, u => hump(u) * 0.8); stick(o, 0.05, 0.8, 14, 0.5, 2400, 3800, false); eerie(o, 0.1, 0.9, st(28), 0.5, 0.01, 0.1); }},
  death:{label:'Strand falls apart', gain:0.44, prio:2, gap:0.6, len:1.6, muffle:2800,
    /* a long gurgling dissolve, under a creak that groans down */
    make(o){ gurgle(o, 0, 1.4, 2.5, 300, 1100, 0.7, 0.7); rasp(o, 0.05, 1.2, 60, 18, u => 900 - 550 * u, 0.7, u => hump(Math.sqrt(u)) * (1 - u)); eerie(o, 0, 1.3, st(7), 0.4, 0.2, 0.05); }},
  respawn:{label:'A new core forms', gain:0.3, prio:2, gap:0.6, len:1.0, muffle:4200,
    make(o){ eerie(o, 0, 0.9, st(12), 0.6, -0.02, 0.4); eerie(o, 0.05, 0.85, st(19), 0.45, -0.02, 0.45); squelch(o, 0.5, 0.16, 300, 1100, 0.6, 9); }},
  /* ---- hazards ---- */
  heat:{label:'Close to a smoker or lava', gain:0.36, prio:1, gap:2.5, len:1.2, muffle:2000,
    make(o){ gurgle(o, 0, 1.1, 2, 300, 700, 0.6, 0.9); stick(o, 0.1, 1.0, 12, 0.35, 1200, 2600, false); }},
  uvwarn:{label:'UV flash coming', gain:0.34, prio:3, gap:0.3, len:0.5, muffle:6000,
    make(o){ eerie(o, 0, 0.22, st(24), 1, -0.04, 0.01); eerie(o, 0.13, 0.32, st(28), 1, -0.05, 0.01); }},
  uvflash:{label:'UV flash', gain:0.3, prio:2, gap:0.2, len:0.9, muffle:5500,
    make(o){ hiss(o, 0, 0.6, 0.45, 4500, 1800, fall(6)); stick(o, 0, 0.5, 18, 0.5, 2000, 3800, false); [31, 35].forEach((n, i) => eerie(o, i * 0.02, 0.8, st(n), 0.5, 0.04, 0.005)); }},
  meteorwarn:{label:'Meteorite coming', gain:0.42, prio:3, gap:0.5, len:1.1, muffle:2600,
    /* a moan that falls, twice: low, but with enough at 300-700 Hz to come out of a laptop's small speakers */
    make(o){ for (const t of [0, 0.48]){ eerie(o, t, 0.5, 470, 1, 0.3, 0.12); rasp(o, t, 0.5, 30, 22, u => 650 - 250 * u, 0.35); } }},
  impact:{label:'Meteorite lands', gain:0.58, prio:3, gap:0.5, len:1.6, muffle:2400,
    make(o){
      tone(o, 0, 0.5, 400, 150, 1, 0.16, 0.012, 0.4); rasp(o, 0, 0.5, 90, 30, u => 900 - 500 * u, 0.9, fall(5));
      stick(o, 0, 0.3, 20, 0.6, 1000, 2600); gurgle(o, 0.2, 1.3, 2.5, 300, 900, 0.6, 0.6);
    }},
  bubbles:{label:'Geyser about to burst', gain:0.26, prio:1, gap:1, len:1.5, muffle:4000,
    make(o){ gurgle(o, 0, 1.45, 5, 400, 1400, 1, 0.5); }},
  geyser:{label:'Geyser bursts', gain:0.4, prio:2, gap:0.5, len:1.1, muffle:4200,
    make(o){ hiss(o, 0, 0.9, 1, u => 500 + 3000 * Math.sin(Math.PI * Math.min(1, u * 1.6) / 2), 250, u => Math.min(1, u * 14) * Math.pow(1 - u, 1.6)); gurgle(o, 0.05, 0.9, 6, 500, 1600, 0.6, 0.4); }},
  /* ---- the round ---- */
  start:{label:'Round starts', gain:0.34, prio:2, gap:1, len:1.3, muffle:4500,
    make(o){ squelch(o, 0, 0.25, 250, 1200, 0.6, 6); [12, 19, 24].forEach((n, i) => eerie(o, 0.1 + i * 0.12, 1.0 - i * 0.15, st(n), 0.8, -0.015, 0.02)); }},
  thirty:{label:'30 seconds left', gain:0.28, prio:2, gap:1, len:0.9, muffle:4500,
    make(o){ eerie(o, 0, 0.3, st(19), 1, 0.03, 0.01); eerie(o, 0.18, 0.3, st(19), 0.85, 0.03, 0.01); eerie(o, 0.36, 0.5, st(24), 0.7, 0.05, 0.01); }},
  end:{label:'Round over', gain:0.36, prio:3, gap:1, len:1.9, muffle:3800,
    make(o){ [24, 19, 16, 12].forEach((n, i) => eerie(o, i * 0.15, 1.2, st(n), 0.8, 0.04, 0.02)); gurgle(o, 0.6, 1.1, 1.5, 300, 900, 0.4, 0.5); }},
  /* ---- around you: a quiet background that changes with the place you are in (see the ear's ambience) ---- */
  amb_tidal:{label:'Around: lagoon and flats (sloshing, gurgles)', gain:0.16, prio:1, gap:1.5, len:1.9, variants:AMB, muffle:2600,
    make(o){ resonate(o, 0, 1.8, () => noise(), u => 380 + 300 * hump(u), 3, 0.5, u => Math.pow(hump(u), 1.5)); gurgle(o, 0.3, 1.3, 1.2, 350, 1100, 0.5, 0.2); }},
  amb_flats:{label:'Around: highlands and clay (dry crackle, breath)', gain:0.14, prio:1, gap:1.5, len:1.8, variants:AMB, muffle:3200,
    make(o){ hiss(o, 0, 1.7, 0.35, u => 900 + 500 * Math.sin(u * 5), 300, u => Math.pow(hump(u), 2)); stick(o, 0.1, 1.5, 10, 0.5, 1200, 3000, false); }},
  amb_island:{label:'Around: volcanic island (glugs, distant crackle)', gain:0.16, prio:1, gap:1.5, len:1.9, variants:AMB, muffle:2200,
    make(o){ gurgle(o, 0, 1.8, 1, 320, 700, 0.6, 0.6); stick(o, 0.2, 1.4, 8, 0.35, 900, 2200, false); }},
  amb_vents:{label:'Around: chimneys (bubbling vents, metal creak)', gain:0.17, prio:1, gap:1.5, len:1.9, variants:AMB, muffle:2600,
    make(o){ gurgle(o, 0, 1.8, 2.2, 300, 900, 0.6, 0.7); rasp(o, 0.3, 1.2, 9, 16, u => 520 + 80 * Math.sin(u * 9), 0.45, u => hump(u)); }},
  amb_ice:{label:'Around: ice veins (creaks, crystal ticks)', gain:0.15, prio:1, gap:1.5, len:1.9, variants:AMB, muffle:4200,
    make(o){ rasp(o, 0, 1.6, 8, 20, u => 450 + 350 * u, 0.7, u => hump(u)); stick(o, 0.2, 1.5, 9, 0.5, 2200, 3700, false); }},
  amb_deep:{label:'Around: open water (distant moans)', gain:0.16, prio:1, gap:1.5, len:1.9, variants:AMB, muffle:1800,
    make(o){ eerie(o, 0, 1.8, 290 + rand() * 60, 0.8, 0.08 + rand() * 0.08, 0.6); rasp(o, 0.2, 1.4, 14, 9, u => 420 - 100 * u, 0.4, u => hump(u)); }},
  amb_stream:{label:'Around: in a current (running gurgle)', gain:0.17, prio:1, gap:1, len:1.6, variants:AMB, muffle:3000,
    make(o){ gurgle(o, 0, 1.5, 6, 450, 1500, 0.8, 0.5); hiss(o, 0, 1.5, 0.2, 1400, 400, hump); }}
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
    else if (d.variants) variant = opt && opt.v != null ? opt.v : d.variants[0];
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
    let heatAt = -9, clock = 0, ambT = 2, ambK = 0;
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
      if (p && MAP && p.alive) ambience(dt, p.s.head, world);
      puffs();
    }
    /* the background: every few seconds, a quiet sound of the place your strand is in (three takes of each, in turn,
       so it never loops audibly); in a current, the water running past instead, more often */
    const PLACE = {lagoon:'tidal', stranded:'tidal', salt:'tidal', raft:'tidal', flats:'flats', clay:'flats', uv:'island', spring:'island', crater:'island',
      lava:'island', pores:'vents', pocket:'vents', smoker:'vents', ice:'ice', slush:'ice', ocean:'deep'};
    function ambience(dt, h, world){
      if (world.state !== 'play' && !world.lobby) return;
      ambT -= dt; if (ambT > 0) return;
      const fl = MAP.flowAt ? MAP.flowAt(h.x, h.y) : null, stream = fl && (fl.x * fl.x + fl.y * fl.y) > 400;
      const kind = stream ? 'stream' : PLACE[MAP.zoneAt ? MAP.zoneAt(h.x, h.y) : ''] || 'deep';
      ambK++; play('amb_' + kind, {v:AMB[ambK % 3]});
      ambT = (stream ? 1.4 : 2.6) + ((ambK * 0.618) % 1) * (stream ? 1 : 3);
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
