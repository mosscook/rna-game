/* Checks the interface system (public/ui/):
   - ui/ui.js and the interface lab's script parse
   - every var(--name) used anywhere in the page, the stylesheets or the lab is defined somewhere (a typo would
     otherwise silently fall back to nothing)
   - every knob in ui.js moves a variable that tokens.css defines, and the presets name real knobs
   - components.css has no raw colours, and game.css has them only between its raw-colours markers
   - the game page loads the stylesheets in order, and ui.js */
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const pub = new URL('../public/', import.meta.url);
const read = f => readFileSync(new URL(f, pub), 'utf8');
let bad = 0;
const fail = msg => { bad++; console.error('ui: ' + msg); };
const stripComments = css => css.replace(/\/\*[\s\S]*?\*\//g, '');

const files = {tokens:read('ui/tokens.css'), components:read('ui/components.css'), game:read('ui/game.css'), uijs:read('ui/ui.js'),
  page:read('index.html'), lab:read('lab/ui.html')};

/* scripts parse */
const parse = (code, name) => { try { new vm.Script(code, {filename:name}); } catch(e){ fail(`${name}: ${e.message}`); } };
parse(files.uijs, 'ui/ui.js');
for (const [i, m] of [...files.lab.matchAll(/<script>([\s\S]*?)<\/script>/g)].entries()) parse(m[1], `lab/ui.html script ${i + 1}`);

/* variables: defined by a declaration (in CSS, a style attribute or a script's setProperty) somewhere in public/ */
const tokenNames = new Set([...stripComments(files.tokens).matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]));
const declared = new Set(tokenNames);
for (const f of ['components', 'game', 'page', 'lab']) for (const m of files[f].matchAll(/(--[\w-]+)\s*:/g)) declared.add(m[1]);
for (const f of ['rna-strand.js', 'map.js', 'lens.js', 'index.html']) for (const m of read(f).matchAll(/setProperty\(\s*['"`](--[\w-]+)/g)) declared.add(m[1]);
for (const m of read('index.html').matchAll(/\[\s*'(--base-[a-z])'/g)) declared.add(m[1]);
for (const f of ['components', 'game', 'page', 'lab']){
  for (const m of stripComments(files[f]).matchAll(/var\(\s*(--[\w-]+)\s*([,)])/g)){
    if (m[2] === ',') continue;  /* var(--x, fallback) is allowed to be unset */
    if (!declared.has(m[1])) fail(`${f}: var(${m[1]}) is not defined anywhere (add it to ui/tokens.css)`);
  }
}

/* knobs and presets */
const ctx = {window:{}};
vm.runInNewContext(files.uijs, ctx);
const UI = ctx.window.SoupUI;
if (!UI) fail('ui/ui.js did not set window.SoupUI');
else {
  const ids = new Set();
  for (const k of UI.KNOBS){
    if (k.group) continue;
    if (ids.has(k.id)) fail(`knob ${k.id} is listed twice`); ids.add(k.id);
    const props = k.type === 'choice' ? Object.values(k.choices).flatMap(c => Object.keys(c.set)) : [k.css];
    for (const p of props) if (!tokenNames.has(p)) fail(`knob ${k.id} moves ${p}, which ui/tokens.css does not define`);
    if (!k.type && !(k.min < k.max && k.step > 0)) fail(`knob ${k.id} needs min < max and a step`);
  }
  for (const [name, p] of Object.entries(UI.PRESETS)) for (const [id, v] of Object.entries(p)){
    const k = UI.KNOBS.find(x => x.id === id);
    if (!k) fail(`preset "${name}" sets ${id}, which is not a knob`);
    else if (k.type === 'choice' ? !k.choices[v] : k.type === 'color' ? !/^#[0-9a-f]{6}$/i.test(v) : !(v >= k.min && v <= k.max)) fail(`preset "${name}": ${id} = ${v} is out of range`);
  }
}

/* raw colours belong in tokens.css */
const RAW = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i;
stripComments(files.components).split('\n').forEach((l, i) => { if (RAW.test(l)) fail(`components.css line ${i + 1} has a raw colour; use a token: ${l.trim().slice(0, 90)}`); });
{
  let raw = false;
  files.game.split('\n').forEach((l, i) => {
    if (l.includes('raw-colours-start')) raw = true;
    if (l.includes('raw-colours-end')) raw = false;
    if (!raw && RAW.test(stripComments(l))) fail(`game.css line ${i + 1} has a raw colour outside the raw-colours markers; use a token: ${l.trim().slice(0, 90)}`);
  });
}

/* the page loads the system */
const order = ['ui/tokens.css', 'ui/components.css', 'ui/game.css', 'ui/ui.js'].map(f => files.page.indexOf(f));
if (order.some(i => i < 0) || order.some((v, i) => i && v < order[i - 1])) fail('index.html must load ui/tokens.css, components.css, game.css, then ui/ui.js');
if (/<style>/.test(files.page)) fail('index.html has a <style> block: interface styles go in ui/');

if (bad) process.exit(1);
console.log(`interface system checks out (${tokenNames.size} tokens, ${UI.KNOBS.filter(k => k.id).length} knobs)`);
