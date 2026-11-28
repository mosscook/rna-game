/* ui/ui.js: knobs for the interface's look (window.SoupUI).

   Each knob moves one variable from ui/tokens.css (or, for the typeface, a pair). tokens.css stays the source of truth:
   a knob's shipped value is read from the CSS, and a moved knob is an inline override on <html>, remembered on this
   device (localStorage 'soup2.ui') and put back before the page first paints, since this file loads in <head>.

   The same panel (SoupUI.panel + SoupUI.wire) is the Interface section of the ?dev panel and the knobs of
   /lab/ui.html. To make a change everyone's: "Copy as CSS" and paste the lines into :root in tokens.css (or "Copy
   settings" for JSON that the dev panel's Paste settings takes). To add a knob: add the variable to tokens.css, use
   it in components.css or game.css, then add a line to KNOBS (test/ui.mjs checks the variable exists). */
(function(){
  const KEY = 'soup2.ui', V = 1;
  const SYS = "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";
  const MONO = "ui-monospace,'Cascadia Mono','Roboto Mono',Menlo,Consolas,monospace";

  /* {id, css, label} plus: min/max/step (and a unit) for a slider, type:'color' for a colour, type:'choice' for buttons */
  const KNOBS = [
    {group:'Size and shape'},
    {id:'zoom', css:'--ui-zoom', label:'Size (about 1.3 for a projector)', min:0.7, max:1.6, step:0.05},
    {id:'round', css:'--round', label:'Roundness (0: square corners)', min:0, max:1.5, step:0.05},
    {id:'lineW', css:'--line-w', unit:'px', label:'Outline weight', min:0, max:3, step:0.25},
    {id:'glass', css:'--glass-op', unit:'%', label:'Panel solidity over the soup', min:20, max:100, step:2},
    {id:'edge', css:'--edge-op', unit:'%', label:'Panel outline strength', min:0, max:100, step:5},
    {id:'shadow', css:'--shadow-a', label:'Shadow', min:0, max:0.8, step:0.02},
    {group:'Colours'},
    {id:'ink', css:'--ink', type:'color', label:'Text'},
    {id:'muted', css:'--muted', type:'color', label:'Quiet text'},
    {id:'surface', css:'--surface', type:'color', label:'Panels'},
    {id:'field', css:'--field', type:'color', label:'Wells (fields, start choices)'},
    {id:'line', css:'--line', type:'color', label:'Outlines'},
    {id:'stain', css:'--stain', type:'color', label:'Accent'},
    {id:'stainSoft', css:'--stain-soft', type:'color', label:'Accent, soft (pressed, tags)'},
    {id:'warn', css:'--warn', type:'color', label:'Warning'},
    {group:'Type'},
    {id:'font', type:'choice', label:'Typeface', choices:{
      system:{label:'System', set:{'--font-display':SYS, '--font-body':SYS}},
      'mono titles':{label:'Mono titles', set:{'--font-display':MONO, '--font-body':SYS}},
      mono:{label:'Mono', set:{'--font-display':MONO, '--font-body':MONO}}}},
  ];
  const BY = Object.fromEntries(KNOBS.filter(k => k.id).map(k => [k.id, k]));

  /* starting points; each replaces every knob (anything it leaves out goes back to tokens.css) */
  const PRESETS = {
    'as shipped':{},
    wireframe:{round:0, glass:70, edge:100, shadow:0, line:'#3d4878', font:'mono titles'},
    projector:{zoom:1.3, glass:96, edge:100, shadow:0.3},
    'high contrast':{ink:'#ffffff', muted:'#c9cee0', line:'#4c5688', glass:97, edge:100},
  };

  const doc = typeof document !== 'undefined' ? document : null, root = doc && doc.documentElement;
  let set = {};
  const listeners = [];

  const decimals = k => k.step >= 1 ? 0 : k.step >= 0.1 ? 2 : k.step >= 0.01 ? 2 : 3;
  const fmt = (k, v) => k.type === 'color' ? String(v).toLowerCase() : (+v).toFixed(decimals(k)) + (k.unit || '');
  const cssValue = (k, v) => k.type === 'color' ? v : (+v) + (k.unit || '');
  const propsOf = k => k.type === 'choice' ? Object.keys(Object.values(k.choices)[0].set) : [k.css];

  /* the value tokens.css gives a knob (with this knob's override lifted for a moment) */
  function def(id){
    const k = BY[id]; if (!k || !root) return null;
    const props = propsOf(k), saved = props.map(p => root.style.getPropertyValue(p));
    props.forEach(p => root.style.removeProperty(p));
    const cs = getComputedStyle(root), raw = props.map(p => cs.getPropertyValue(p).trim());
    props.forEach((p, i) => { if (saved[i]) root.style.setProperty(p, saved[i]); });
    if (k.type === 'choice'){ const norm = s => s.replace(/\s+/g, '').replace(/"/g, "'"); return Object.keys(k.choices).find(c => props.every((p, i) => norm(k.choices[c].set[p]) === norm(raw[i]))) || null; }
    if (k.type === 'color') return raw[0].toLowerCase();
    return parseFloat(raw[0]);
  }
  const get = id => id in set ? set[id] : def(id);

  function applyOne(k){
    if (!root) return;
    if (k.type === 'choice'){
      const c = k.choices[set[k.id]];
      for (const p of propsOf(k)) c ? root.style.setProperty(p, c.set[p]) : root.style.removeProperty(p);
    } else if (k.id in set) root.style.setProperty(k.css, cssValue(k, set[k.id]));
    else root.style.removeProperty(k.css);
  }
  const applyAll = () => KNOBS.forEach(k => k.id && applyOne(k));
  function save(){ try { localStorage.setItem(KEY, JSON.stringify({v:V, set})); } catch(e){} }
  function changed(){ listeners.forEach(f => { try { f(); } catch(e){} }); }
  function load(){
    try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && o.v === V && o.set) set = clean(o.set); } catch(e){}
  }
  /* only known knobs, with values of the right kind */
  function clean(o){
    const out = {};
    for (const [id, v] of Object.entries(o || {})){
      const k = BY[id]; if (!k) continue;
      if (k.type === 'color'){ if (/^#[0-9a-f]{6}$/i.test(v)) out[id] = v.toLowerCase(); }
      else if (k.type === 'choice'){ if (k.choices[v]) out[id] = v; }
      else if (Number.isFinite(+v)) out[id] = Math.min(k.max, Math.max(k.min, +v));
    }
    return out;
  }

  function setKnob(id, v){
    const k = BY[id]; if (!k) return;
    const c = clean({[id]:v}); if (!(id in c)) return;
    if (c[id] === def(id)) delete set[id]; else set[id] = c[id];
    applyOne(k); save(); changed();
  }
  function reset(id){ if (id){ delete set[id]; applyOne(BY[id]); } else { set = {}; applyAll(); } save(); changed(); }
  /* known knobs only, leaving out any that equal tokens.css */
  function strip(o){ const c = clean(o); for (const id of Object.keys(c)) if (c[id] === def(id)) delete c[id]; return c; }
  /* replace every knob with these values ({} puts everything back to tokens.css) */
  function apply(o){ set = strip(o); applyAll(); save(); changed(); }
  const current = () => Object.assign({}, set);
  function css(){
    const lines = [];
    for (const k of KNOBS){
      if (!k.id || !(k.id in set)) continue;
      if (k.type === 'choice') for (const [p, v] of Object.entries(k.choices[set[k.id]].set)) lines.push(`  ${p}:${v};`);
      else lines.push(`  ${k.css}:${cssValue(k, set[k.id])};`);
    }
    return lines.length ? `/* paste into :root in public/ui/tokens.css, replacing the same lines */\n${lines.join('\n')}` : '/* nothing changed from tokens.css */';
  }

  /* ---------- the panel: rows in the tool panel's style (components.css .tool) ---------- */
  function row(k){
    const v = get(k.id), d = def(k.id), ch = k.id in set;
    const head = `<label class="lk tk${ch ? ' changed' : ''}" title="${k.css}. Shipped value: ${d == null ? '' : fmt(k, d)}"><span>${k.label}</span>`;
    const input = k.type === 'color'
      ? `<input type="color" data-ui="${k.id}" value="${v}">`
      : `<input type="range" data-ui="${k.id}" min="${k.min}" max="${k.max}" step="${k.step}" value="${v}">`;
    return head + input + `<output data-uio="${k.id}">${fmt(k, v)}</output><button type="button" data-ui-reset="${k.id}" aria-label="Back to the shipped value">↺</button></label>`;
  }
  function choiceRow(k){
    const v = get(k.id);
    return `<div class="row">${Object.entries(k.choices).map(([c, o]) => `<button class="btn" type="button" data-ui-choice="${k.id}" data-v="${c}" aria-pressed="${c === v}">${o.label}</button>`).join('')}</div>`;
  }
  const same = (a, b) => { const ka = Object.keys(a), kb = Object.keys(b); return ka.length === kb.length && ka.every(k => a[k] === b[k]); };
  function panel(){
    const now = current();
    let h = `<div class="row">${Object.keys(PRESETS).map(p => `<button class="btn" type="button" data-ui-preset="${p}" aria-pressed="${same(now, strip(PRESETS[p]))}">${p}</button>`).join('')}</div>`;
    for (const k of KNOBS){
      if (k.group) h += `<div class="tuneHead">${k.group}</div>`;
      else h += k.type === 'choice' ? choiceRow(k) : row(k);
    }
    h += `<div class="row"><button class="btn" type="button" data-ui-act="copy">Copy settings</button><button class="btn" type="button" data-ui-act="css">Copy as CSS</button>`
      + `<button class="btn" type="button" data-ui-act="reset">Reset interface</button></div>`;
    return h;
  }
  /* el holds the panel; opts.say(text) shows a message */
  function wire(el, opts){
    const say = (opts && opts.say) || (() => {});
    const render = () => { el.innerHTML = panel(); };
    const copy = (txt, done) => { if (navigator.clipboard) navigator.clipboard.writeText(txt).then(() => say(done), () => say(txt)); else say(txt); };
    render();
    el.addEventListener('input', e => {
      const t = e.target, id = t.dataset.ui; if (!id) return;
      setKnob(id, BY[id].type === 'color' ? t.value : +t.value);
      const o = el.querySelector(`[data-uio="${id}"]`); if (o) o.textContent = fmt(BY[id], get(id));
      const r = t.closest('.tk'); if (r) r.classList.toggle('changed', id in set);
      const now = current(); for (const b of el.querySelectorAll('[data-ui-preset]')) b.setAttribute('aria-pressed', same(now, strip(PRESETS[b.dataset.uiPreset])));
    });
    el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || !el.contains(b)) return;
      if (b.dataset.uiReset){ reset(b.dataset.uiReset); render(); }
      else if (b.dataset.uiChoice){ setKnob(b.dataset.uiChoice, b.dataset.v); render(); }
      else if (b.dataset.uiPreset){ apply(PRESETS[b.dataset.uiPreset]); render(); }
      else if (b.dataset.uiAct === 'reset'){ reset(); render(); say('Interface back to tokens.css.'); }
      else if (b.dataset.uiAct === 'copy') copy(JSON.stringify({ui:current()}), 'Interface settings copied.');
      else if (b.dataset.uiAct === 'css') copy(css(), 'CSS copied: paste it into tokens.css.');
    });
    return {render};
  }

  if (root){ load(); applyAll(); }
  const api = {KNOBS, PRESETS, get, def, set:setKnob, reset, apply, current, css, panel, wire, onChange:f => listeners.push(f)};
  if (typeof window !== 'undefined') window.SoupUI = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
