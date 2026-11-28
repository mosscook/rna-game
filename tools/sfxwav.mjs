/* The game's sounds with no browser: a table of how long and how loud each is and where its energy sits, and WAV files
   to listen to. The sounds are arithmetic in public/sfx.js, so Node makes exactly what the page plays.
     node tools/sfxwav.mjs                               the table only
     node tools/sfxwav.mjs --medley docs/sfx/medley.wav  every sound in turn at its own level, in the table's order (a small 8-bit WAV)
     node tools/sfxwav.mjs --each out/                   one WAV per sound (and per variant), each at full level */
import {writeFileSync, mkdirSync} from 'node:fs';
globalThis.window = globalThis;
await import('../public/sfx.js');
const S = globalThis.SoupSfx, SR = S.SR;
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };

export function wav(samples, rate = SR){
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + samples.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  return b;
}
/* the same as an 8-bit mu-law WAV: half the size, and still fine for a listen */
export function wavSmall(samples, rate = SR){
  const b = Buffer.alloc(58 + samples.length);
  b.write('RIFF', 0); b.writeUInt32LE(50 + samples.length, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(18, 16); b.writeUInt16LE(7, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.writeUInt16LE(0, 36);
  b.write('fact', 38); b.writeUInt32LE(4, 42); b.writeUInt32LE(samples.length, 46); b.write('data', 50); b.writeUInt32LE(samples.length, 54);
  for (let i = 0; i < samples.length; i++){
    let v = Math.round(Math.max(-1, Math.min(1, samples[i])) * 32635), sign = v < 0 ? 0x80 : 0; if (v < 0) v = -v; v += 132;
    let exp = 7; for (let m = 0x4000; (v & m) === 0 && exp > 0; m >>= 1) exp--;
    b[58 + i] = ~(sign | (exp << 4) | ((v >> (exp + 3)) & 0x0f)) & 0xff;
  }
  return b;
}
/* how much of a sound's energy lies in each band (Hz edges), by a plain FFT */
export function bands(x, edges){
  let n = 1; while (n < x.length) n *= 2;
  const re = new Float64Array(n), im = new Float64Array(n); re.set(x);
  for (let i = 1, j = 0; i < n; i++){ let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j){ const t = re[i]; re[i] = re[j]; re[j] = t; } }
  for (let len = 2; len <= n; len *= 2){
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len){ let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++){ const a = i + k, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } }
  }
  /* aw: the same energy weighted the way the ear hears it (the A curve: less for low notes, most around 2-4 kHz) */
  const out = new Array(edges.length + 1).fill(0); let total = 0, cen = 0, aw = 0;
  for (let k = 1; k < n / 2; k++){
    const f = k * SR / n, p = re[k] * re[k] + im[k] * im[k], f2 = f * f; let b = 0; while (b < edges.length && f >= edges[b]) b++; out[b] += p; total += p; cen += p * f;
    const ra = 12194 ** 2 * f2 * f2 / ((f2 + 20.6 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2)) * 1.2589; aw += p * ra * ra;
  }
  return {share:out.map(v => v / (total || 1)), centroid:cen / (total || 1), ear:10 * Math.log10(aw / (total || 1) + 1e-12)};
}
/* the loudest 50 ms, as RMS in dB */
export function loudest(x){
  const w = Math.floor(0.05 * SR); let sum = 0, best = 0;
  for (let i = 0; i < x.length; i++){ sum += x[i] * x[i]; if (i >= w) sum -= x[i - w] * x[i - w]; if (sum > best) best = sum; }
  return 10 * Math.log10(best / w + 1e-12);
}
export const all = () => S.NAMES.flatMap(n => (S.SOUNDS[n].variants || [undefined]).map(v => ({name:n, variant:v, key:v ? `${n}-${v}` : n, def:S.SOUNDS[n], data:S.render(n, v)})));

if (import.meta.url === `file://${process.argv[1]}`){
  const list = all(), pct = v => String(Math.round(v * 100)).padStart(3) + '%';
  console.log('sound                 sec  gain  loudest 50 ms  to the ear, after gain   <250 Hz  250-1k  1k-4k   >4k   centre');
  for (const s of list){
    const b = bands(s.data, [250, 1000, 4000]), l = loudest(s.data), g = 20 * Math.log10(s.def.gain);
    console.log(s.key.padEnd(20), (s.data.length / SR).toFixed(2).padStart(5), s.def.gain.toFixed(2).padStart(5), (l.toFixed(1) + ' dB').padStart(12), ((l + g + b.ear).toFixed(1) + ' dB').padStart(16), '          ',
      pct(b.share[0]).padStart(6), pct(b.share[1]).padStart(7), pct(b.share[2]).padStart(6), pct(b.share[3]).padStart(6), (Math.round(b.centroid) + ' Hz').padStart(9));
  }
  const total = list.reduce((n, s) => n + s.data.length, 0);
  console.log(`${list.length} buffers, ${(total / SR).toFixed(1)} s, ${Math.round(total * 4 / 1024)} KB in memory once made; sfx.js itself is the only download`);
  const each = arg('each');
  if (each){ mkdirSync(each, {recursive:true}); for (const s of list) writeFileSync(`${each}/${s.key}.wav`, wav(s.data)); console.log(`wrote ${list.length} WAVs to ${each}`); }
  const med = arg('medley');
  if (med){
    /* one of each in the table's order (a fold is the Mover's), then the four letters A G U C and a lucky fold, 0.25 s
       apart, at the game's own levels (all raised together, so it is easy to hear) */
    const parts = list.filter(s => !s.variant || s.variant === s.def.variants[0]).map(s => ({d:s.data, g:s.def.gain, rate:1}));
    const pick = S.render('pickup'); for (const b of 'AGUC') parts.push({d:pick, g:S.SOUNDS.pickup.gain, rate:S.BASE_RATE[b]});
    parts.push({d:S.render('fold', 'Mover+'), g:S.SOUNDS.fold.gain, rate:1});
    const gap = Math.floor(0.25 * SR), len = parts.reduce((n, p) => n + Math.ceil(p.d.length / p.rate) + gap, 0), out = new Float32Array(len); let at = 0;
    for (const p of parts){ const n = Math.ceil(p.d.length / p.rate); for (let i = 0; i < n; i++){ const j = i * p.rate, k = Math.floor(j), f = j - k; out[at + i] = ((p.d[k] || 0) * (1 - f) + (p.d[k + 1] || 0) * f) * p.g * 1.6; } at += n + gap; }
    writeFileSync(med, wavSmall(out)); console.log(`wrote ${med}: ${(len / SR).toFixed(1)} s, ${Math.round((58 + len) / 1024)} KB`);
  }
}
