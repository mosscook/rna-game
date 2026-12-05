/* One room of RNA Game: a Cloudflare Durable Object.
   Everyone who opens rna.game/<name> reaches the same object. It runs the one true copy of the game
   (the same sim.js the browser uses for single-player) and sends each player what is near them,
   in the format public/net.js reads.

   Life of a room: the first player wakes it into the lobby, a small practice pool with no clock. Its host picks what is in it (bots, letters, fragments, environmental effects; all off to start). The host (the first
   to arrive, a watch-only tab included, and kept by that tab through a refresh or a dropped connection) presses Start; everyone moves to a fresh map, bots fill the empty seats,
   and the round runs. After the results screen the room goes back to the lobby for the host to start the next one. When the last player leaves, the room waits a
   little in case it was a refresh, then stops its loop and is forgotten. Nothing about players is stored. */
import {DurableObject} from 'cloudflare:workers';
import {makeGame, FN} from './game.js';

/* which deploy this is (Cloudflare's version id), so pages loaded before a deploy can offer a refresh */
export function versionOf(env){ const m = env && env.CF_VERSION_METADATA; return (m && m.id) || 'dev'; }

const HZ = 30, TICK = 1 / HZ;
const MIN_STRANDS = 10;          /* bots keep the room at least this busy */
const WORLD_SIZE = 0.7;         /* the generated world's size: 0.7 of the old classic map across (about half its area) */
const MAX_HUMANS = 40;
const LOBBY_STRANDS = 5;         /* the lobby keeps at least this many strands: practice bots fill in until players arrive */           /* a safety ceiling, not a class size: each page draws only what is near it */
const MAX_WATCHERS = 6;          /* tabs that only watch (a teacher's projector): no strand, not counted as players */
const ROUND = 600;               /* seconds of play (10 minutes) */
const RESULTS = 15;              /* seconds on the results screen before the next map */
const AUTO_WAIT = 10;            /* seconds the lobby counts down before starting the next round, when the host chose auto-start */
const GRACE = 30;                /* seconds a dropped player's strand waits for them to come back */
const SLEEP_AFTER = 30;          /* seconds an empty room waits before it stops */
const VIEW_X = 1500, VIEW_Y = 1100;   /* half the size of the area each player is sent */
const HUMAN_COLS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7', 'h8', 'h9', 'h10', 'h11', 'h12'];
const ST = {play:'p', over:'o', ready:'r', idle:'i'};
const MAX_MSG = 300, MSG_PER_SEC = 60;

const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const randomCodon = () => [0, 0, 0].map(() => 'AUGC'[Math.floor(Math.random() * 4)]).join('');
const TOK = /^[a-z0-9]{6,40}$/i;
const tokOf = v => typeof v === 'string' && TOK.test(v) ? v : null;

export class GameRoom extends DurableObject {
  constructor(ctx, env){
    super(ctx, env);
    this.clients = new Set();
    this.away = new Map();       /* tab token -> {p, until} for players whose connection dropped */
    this.game = null;
    this.timer = null;
    /* shorter rounds for local testing: wrangler dev --var ROUND_SECONDS:20 */
    this.round = Number(env && env.ROUND_SECONDS) || ROUND;
    this.serial = 0;
    this.results = Number(env && env.RESULTS_SECONDS) || RESULTS;
  }

  async fetch(req){
    /* the names in use, for the join screen; asking does not wake a sleeping room */
    if (new URL(req.url).pathname === '/names'){
      const taken = this.sim ? this.sim.players.filter(p => !p.isBot).map(p => p.name) : [];
      return Response.json({taken}, {headers:{'Cache-Control':'no-store'}});
    }
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', {status:426});
    const pair = new WebSocketPair(), [client, server] = Object.values(pair);
    server.accept();
    const c = {n:++this.serial, tok:null, ws:server, p:null, watcher:false, watch:null, known:new Map(), budget:MSG_PER_SEC, budgetAt:Date.now(), cx:0, cy:0};
    this.clients.add(c);
    if (!this.game) this.wake();
    server.addEventListener('message', e => this.onMessage(c, e.data));
    server.addEventListener('close', () => this.onClose(c));
    server.addEventListener('error', () => this.onClose(c));
    return new Response(null, {status:101, webSocket:client});
  }

  /* ---------- the room's life ---------- */
  wake(){
    this.fxQ = [];
    this.qk = new Map();
    this.rosterKey = '';
    this.k = 0;
    this.overT = 0;
    this.emptyT = 0;
    this.game = makeGame({minStrands:MIN_STRANDS, round:this.round, hooks:{
      say:(p, text) => { const c = this.clientOf(p); if (c) this.send(c, {t:'say', text}); },
      fx:e => this.fxQ.push(e),
      end:rows => this.onEnd(rows)
    }});
    this.sim = this.game.sim;
    this.hostKey = null;
    /* host: the client hosting, its tab token (so a refresh keeps it), how long to hold it for a dropped host, and the claim:
       a key given to the room's first host, which takes host back from any tab that later presents it */
    this.hostC = null; this.hostTok = null; this.hostWait = 0; this.claim = null; this.claimTok = null;
    this.word = null;   /* the room's host word (?host=<word>): the first one used sticks until the room empties */
    this.auto = false; this.autoAt = 0;
    /* what the lobby has: the host turns each on or off in the ☰ menu (kept for the room's later lobbies) */
    this.lobbyOpts = {bots:false, env:false, nucs:false, frags:false};
    this.toLobby(false);
    this.last = Date.now(); this.acc = 0;
    this.timer = setInterval(() => this.loop(), 1000 / HZ);
  }
  sleep(){
    clearInterval(this.timer); this.timer = null;
    if (this.game) this.game.stage.dispose();
    this.game = null; this.sim = null; this.away.clear();
  }
  loop(){
    if (!this.sim) return;
    const now = Date.now();
    const el = Math.min(0.5, (now - this.last) / 1000);
    this.last = now; this.acc += el;
    let n = 0;
    while (this.acc >= TICK && n < 4){ this.acc -= TICK; this.tick(); n++; }
    if (n === 4) this.acc = 0;   /* fell behind: skip ahead rather than spiral */
    if (n) this.sendSnapshots();

    /* dropped players who didn't come back */
    for (const [tok, a] of this.away) if (now > a.until){ this.away.delete(tok); this.sim.leave(a.p); }
    /* nobody here: stop after a while */
    if (!this.clients.size){ this.emptyT += el; if (this.emptyT > SLEEP_AFTER) this.sleep(); }
    else this.emptyT = 0;
  }
  tick(){
    this.k++;
    this.sendHost(false);
    if (this.sim.state === 'over'){ this.overT -= TICK; if (this.overT <= 0) return this.toLobby(true, true); }
    if (this.lobby && this.autoAt && Date.now() >= this.autoAt) return this.startGame();
    this.sim.setTime(this.k / HZ);   /* the time its snapshots carry: pages run every strand's wave from it too */
    this.sim.step(TICK);
    this.sendChanges();
  }
  onEnd(rows){
    this.overT = this.results;
    /* players' own tallies ride along for the results screen: letters, folds, cuts made and taken, hits made and taken, joins, deaths */
    const st = s => [s.letters, s.folds, s.cuts, s.cutsTaken, s.hits, s.hitsTaken, s.joins, s.deaths];
    this.broadcast({t:'e', rows:rows.map(r => r.p.isBot ? [r.p.id, r.p.name, r.p.col, r.score, 1] : [r.p.id, r.p.name, r.p.col, r.score, 0, st(r.p.stats)])});
  }
  /* the lobby: practice in a small pool until the host starts the game */
  toLobby(tell = true, afterRound = false){
    this.lobby = true;
    this.autoAt = this.auto && afterRound ? Date.now() + AUTO_WAIT * 1000 : 0;
    if (tell) this.broadcast({t:'ld'});
    const o = this.lobbyOpts;
    this.sim.setMinStrands(o.bots ? LOBBY_STRANDS : 0);   /* a few harmless practice bots (no cuts in the lobby; they never hunt), if the host turned them on */
    this.sim.reset(null, {lobby:true, nucs:o.nucs ? null : 0, frags:o.frags, env:o.env});
    this.sim.start();
    if (tell) this.resync();
  }
  startGame(){
    /* pages show "building the soup" first: the message goes out, and the server builds the new map a moment later
       (building blocks this room, so a message sent just before it would only arrive after) */
    if (this.starting) return; this.starting = true;
    this.broadcast({t:'ld'});
    setTimeout(() => {
      this.starting = false;
      this.lobby = false; this.autoAt = 0;
      this.sim.setMinStrands(MIN_STRANDS);
      this.sim.reset(null, {world:{size:WORLD_SIZE}});
      this.sim.start();
      this.resync();
    }, 80);
  }
  /* after a new map: everyone gets it, every strand as it is, and the roster */
  resync(){
    this.qk.clear();
    for (const c of this.clients) if (c.p || c.watcher) this.welcome(c);
    /* everyone now has every strand as it is, and the roster */
    for (const p of this.sim.players) this.qk.set('p' + p.id, this.qKey(this.strandParts(p.s)));
    for (const f of this.sim.frags) this.qk.set('f' + f.id, this.qKey(this.strandParts(f.s)));
    this.rosterKey = this.sim.players.map(p => `${p.id}:${p.name}:${p.col}:${p.isBot ? 1 : 0}`).join(',');
  }

  /* ---------- players coming and going ---------- */
  onMessage(c, data){
    if (typeof data !== 'string' || data.length > MAX_MSG || !this.sim) return;
    const now = Date.now();
    c.budget = Math.min(MSG_PER_SEC, c.budget + (now - c.budgetAt) / 1000 * MSG_PER_SEC); c.budgetAt = now;
    if (c.budget < 1) return;
    c.budget--;
    let m; try { m = JSON.parse(data); } catch(e){ return; }
    if (!m || typeof m !== 'object') return;
    const p = c.p;
    switch (m.t){
      case 'j': this.join(c, m); break;
      case 'i':
        if (p && p.alive && c.watch == null && Number.isFinite(m.x) && Number.isFinite(m.y)){ p.tx = clamp(m.x, 5, this.sim.W - 5); p.ty = clamp(m.y, 5, this.sim.H - 5); }
        break;
      case 'f': if (p && this.sim.state === 'play') this.sim.fold(p); break;
      case 'd': if (p && this.sim.state === 'play') this.sim.drop(p); break;
      case 'ping':
        if (Number.isFinite(m.at)) this.send(c, {t:'pong', at:m.at});
        /* how far in the past this player sees rivals (the page's drawing delay plus a round trip): their Cleaver's hits
           are checked against where rivals were then (sim.js caps it) */
        if (c.p && Number.isFinite(m.rtt) && Number.isFinite(m.d)) c.p.lag = Math.max(0, Math.min(0.5, m.d + m.rtt));
        break;
      case 'start': if ((this.lobby || this.sim.state === 'over') && c === this.host()) this.startGame(); break;
      case 'auto': if (c === this.host()){ this.auto = !!m.on; if (!this.auto) this.autoAt = 0; this.sendHost(true); } break;
      /* the host turns the lobby's practice bots on or off: they join or leave right away */
      /* the host turns one of the lobby's settings on or off: it takes effect right away */
      case 'lopt': if (c === this.host() && m.k in this.lobbyOpts){
        const on = !!m.on; this.lobbyOpts[m.k] = on;
        if (this.lobby && !this.starting){ if (m.k === 'bots') this.sim.setMinStrands(on ? LOBBY_STRANDS : 0); else this.sim.setLobby({[m.k]:on}); }
        this.sendHost(true);
      } break;
      case 'v':
        /* spectate: follow another strand (its id), or null to go back to your own. Your own strand waits where it is. */
        c.watch = Number.isInteger(m.id) && this.sim.players.some(o => o.id === m.id) ? m.id : null;
        if (p && c.watch != null){ p.tx = p.s.head.x; p.ty = p.s.head.y; }
        /* the whole-map view while spectating: this client is sent everything, not just what is near the strand it follows */
        c.full = !!m.full && (c.watch != null || c.watcher);
        break;
      /* the host, on the results screen: a new game straight away, or back to the lobby now */
      case 'lobby': if (c === this.host() && !this.lobby && this.sim.state === 'over') this.toLobby(true, false); break;
    }
  }
  join(c, m){
    if (c.p || c.watcher) return;
    c.tok = tokOf(m.tok);
    /* the room's first host coming back (its key is kept in that browser): host again, whatever tab it is now */
    if (this.claim && typeof m.hk === 'string' && m.hk === this.claim){ this.hostC = c; this.hostTok = c.tok; this.claimTok = c.tok; this.hostWait = 0; }
    /* the teacher's host word: sets the room's word if it has none, and takes host whenever it matches */
    const hw = typeof m.hw === 'string' && /^[a-z0-9-]{3,40}$/.test(m.hw) ? m.hw : null;
    if (hw){
      if (!this.word) this.word = hw;
      if (hw === this.word){ this.hostC = c; this.hostTok = c.tok; this.hostWait = 0; }
      else this.send(c, {t:'hw', ok:0});
    }
    if (m.watch){
      /* watch only: no strand, no seat taken from bots */
      if ([...this.clients].filter(o => o.watcher).length >= MAX_WATCHERS){ if (this.hostC === c) this.hostC = null; this.send(c, {t:'full', watch:1}); try { c.ws.close(1000, 'Too many watchers'); } catch(e){} this.clients.delete(c); return; }
      c.watcher = true;
      this.welcome(c);
      return;
    }
    const name = typeof m.name === 'string' && /^[AUGC]{3}$/.test(m.name) ? m.name : randomCodon();
    const tok = c.tok;
    let p = null;
    if (tok){
      /* a refreshed tab, or a dropped connection, takes its strand back */
      const a = this.away.get(tok);
      if (a){ p = a.p; this.away.delete(tok); }
      else for (const o of this.clients) if (o !== c && o.p && o.p.tok === tok){ p = o.p; o.p = null; this.clients.delete(o); try { o.ws.close(1000, 'Opened in another tab'); } catch(e){} break; }
    }
    if (!p){
      if (this.humanCount() >= MAX_HUMANS){ if (this.hostC === c) this.hostC = null; this.send(c, {t:'full'}); try { c.ws.close(1000, 'Room full'); } catch(e){} this.clients.delete(c); return; }
      p = this.sim.addHuman(name, this.freeColor());
      p.tok = tok;
    }
    p.name = name;
    c.p = p;
    this.rosterKey = '';
    this.welcome(c);
  }
  onClose(c){
    if (!this.clients.delete(c)) return;
    /* the host dropped: hold host for their tab for the same grace a strand waits, so a refresh or a Wi-Fi blip keeps it */
    if (c === this.hostC){ this.hostC = null; this.hostWait = c.tok ? Date.now() + GRACE * 1000 : 0; }
    const p = c.p; c.p = null;
    if (!p || !this.sim) return;
    p.tx = p.s.head.x; p.ty = p.s.head.y;
    if (p.tok) this.away.set(p.tok, {p, until:Date.now() + GRACE * 1000});
    else this.sim.leave(p);
  }
  /* the host: the first to arrive (a player or a watch-only tab), kept by that tab's token through a refresh or a dropped
     connection. Only when the host has been gone longer than the grace does it pass on, to whoever has been here longest. */
  host(){
    const live = []; for (const c of this.clients) if (c.p || c.watcher) live.push(c);
    if (this.hostC && this.clients.has(this.hostC) && (this.hostC.p || this.hostC.watcher)) return this.hostC;
    if (this.hostTok){
      const back = live.find(c => c.tok === this.hostTok);
      if (back){ this.hostC = back; this.hostWait = 0; return back; }
      if (Date.now() < this.hostWait) return null;
    }
    const h = live[0] || null;
    this.hostC = h; this.hostTok = h ? h.tok : null; this.hostWait = 0;
    /* the room's first host gets the claim key */
    if (h && !this.claim && h.tok){ this.claim = crypto.randomUUID().replace(/-/g, ''); this.claimTok = h.tok; }
    return h;
  }
  /* tell each client who hosts and whether it is them, when that changes */
  sendHost(force){
    const h = this.host(), key = (h ? 'c' + h.n : this.hostWait ? 'wait' : '') + ':' + this.lobby + ':' + this.auto + ':' + this.autoAt + ':' + this.loBits();
    if (!force && key === this.hostKey) return;
    this.hostKey = key;
    for (const c of this.clients) if (c.p || c.watcher) this.send(c, this.hostMsg(c));
  }
  /* who hosts, whether it is you, the lobby, and auto-start (with seconds left in its countdown) */
  hostMsg(c){
    const h = this.host();
    const m = {t:'h', you:c === h ? 1 : 0, name:h ? (h.p ? h.p.name : 'the watcher') : this.hostWait ? 'the host (reconnecting)' : '', lb:this.lobby ? 1 : 0,
      auto:this.auto ? 1 : 0, lo:this.loBits(), in:this.autoAt ? Math.max(0, Math.round((this.autoAt - Date.now()) / 100) / 10) : 0};
    if (c === h && this.claim && c.tok && c.tok === this.claimTok) m.k = this.claim;   /* the claim key, to the first host only */
    return m;
  }
  /* the lobby's settings as 1s and 0s: bots, environmental effects, letters, fragments */
  loBits(){ const o = this.lobbyOpts; return [o.bots, o.env, o.nucs, o.frags].map(v => v ? 1 : 0); }
  humanCount(){ return this.sim.players.filter(p => !p.isBot).length; }
  freeColor(){
    const used = new Set(this.sim.players.filter(p => !p.isBot).map(p => p.col));
    return HUMAN_COLS.find(col => !used.has(col)) || HUMAN_COLS[Math.floor(Math.random() * HUMAN_COLS.length)];
  }
  clientOf(p){ for (const c of this.clients) if (c.p === p) return c; return null; }

  /* ---------- what gets sent ---------- */
  send(c, obj){ try { c.ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj)); } catch(e){} }
  broadcast(obj){ const s = JSON.stringify(obj); for (const c of this.clients) if (c.p || c.watcher) this.send(c, s); }

  /* everything a player needs on arrival, or when a new map starts */
  welcome(c){
    const sim = this.sim;
    c.known = new Map();
    this.send(c, {t:'w', v:versionOf(this.env), lb:this.lobby ? 1 : 0, wd:sim.world ? sim.world.size : 0, wh:this.game.MAP.worldHash, id:c.p ? c.p.id : null, seed:sim.seed, st:ST[sim.state] || 'i', tl:r1(sim.timeLeft)});
    this.send(c, this.rosterMsg());
    for (const p of sim.players) this.send(c, this.strandMsg(p.s, p.id, false));
    for (const f of sim.frags) this.send(c, this.strandMsg(f.s, f.id, true));
    this.send(c, Object.assign({t:'m'}, this.game.MAP.netState()));
    this.send(c, this.scoresMsg());
    this.send(c, this.hostMsg(c));
  }
  rosterMsg(){ return {t:'r', P:this.sim.players.map(p => [p.id, p.name, p.col, p.isBot ? 1 : 0])}; }
  scoresMsg(){ return {t:'b', B:this.sim.players.map(p => [p.id, this.sim.complexity(p)])}; }
  /* a strand's letters, folds and damage (sent only when they change) */
  strandParts(s){
    const sg = s.segments;
    const dm = []; for (const g of sg){ const st = s.structureAt(g.start); if (st && st.damaged) dm.push(g.start); }
    /* a segment's strength rides along only when it isn't exact (a recipe folded with one wrong letter) */
    /* Cleavers growing back after a cut: [start, seconds left], sent once when the rest begins (the page counts down) */
    const p = this.sim.players.find(q => q.s === s), rs = p && p.rest && p.rest.size ? [...p.rest].map(([a, l]) => [a, r1(l)]) : [];
    return {seq:s.seq, sg:sg.map(g => g.q != null && g.q !== 1 ? [g.fn ? FN.indexOf(g.fn) : -1, g.start, g.end, g.q] : [g.fn ? FN.indexOf(g.fn) : -1, g.start, g.end]), dm, rs};
  }
  strandMsg(s, id, frag){ const q = this.strandParts(s); return frag ? {t:'q', id, f:1, ...q} : {t:'q', id, ...q}; }
  qKey(q){ return q.seq + '|' + q.sg.join(';') + '|' + q.dm.join(',') + '|' + q.rs.map(r => r[0]).join(','); }

  /* after each step: roster and strand shapes that changed go to everyone */
  sendChanges(){
    const sim = this.sim;
    const rk = sim.players.map(p => `${p.id}:${p.name}:${p.col}:${p.isBot ? 1 : 0}`).join(',');
    if (rk !== this.rosterKey){ this.rosterKey = rk; this.broadcast(this.rosterMsg()); }
    const live = new Set();
    const check = (s, id, frag) => {
      const key = (frag ? 'f' : 'p') + id; live.add(key);
      const q = this.strandParts(s), k = this.qKey(q);
      if (this.qk.get(key) === k) return;
      this.qk.set(key, k);
      this.broadcast(frag ? {t:'q', id, f:1, ...q} : {t:'q', id, ...q});
    };
    for (const p of sim.players) check(p.s, p.id, false);
    for (const f of sim.frags) check(f.s, f.id, true);
    /* fragments that are gone (taken, burst, broken up): pages forget them now, rather than keeping a hidden copy */
    const goneF = [];
    for (const key of this.qk.keys()) if (!live.has(key)){ this.qk.delete(key); if (key[0] === 'f') goneF.push(+key.slice(1)); }
    if (goneF.length) this.broadcast({t:'g', F:goneF});
  }

  /* each player gets the strands, fragments, letters and effects near them */
  sendSnapshots(){
    const sim = this.sim, st = ST[sim.state] || 'i', tl = r1(sim.timeLeft);
    const P = sim.players.map(p => {
      const s = p.s, h = s.head;
      /* positions to a tenth of a pixel and heading to a thousandth: whole pixels made long arms wobble on other screens */
      return {p, x:h.x, y:h.y, e:[p.id, r1(h.x), r1(h.y), r3(s.heading), Math.round(s.moving * 100), Math.round(s.limp * 100),
        p.alive ? 1 : 0, r1(Math.max(0, p.inv || 0)), (p.ai && p.ai.label) || '']};
    });
    const F = sim.frags.map(f => ({x:f.s.head.x, y:f.s.head.y, e:f.fresh != null ? [f.id, r1(f.s.head.x), r1(f.s.head.y), r3(f.s.heading), r1(Math.max(0, f.fresh)), f.fade == null ? -1 : r1(f.fade)] : [f.id, r1(f.s.head.x), r1(f.s.head.y), r3(f.s.heading)]}));
    const X = this.fxQ.splice(0).map(e => ({x:e.x, y:e.y, e:[Math.round(e.x), Math.round(e.y), e.col, Math.round(e.r || 26), e.dur || 0.5, e.kind === 'frost' ? 2 : e.flash ? 1 : 0]}));   /* last: 0 ring, 1 flash, 2 frost */
    const near = (c, x, y, mx = 0) => c.full || Math.abs(x - c.cx) < VIEW_X + mx && Math.abs(y - c.cy) < VIEW_Y + mx;
    const every = n => this.k % n === 0;
    const mapMsg = every(8) ? JSON.stringify(Object.assign({t:'m'}, this.game.MAP.netState())) : null;
    const scores = every(HZ) ? JSON.stringify(this.scoresMsg()) : null;
    const mini = every(HZ) ? JSON.stringify({t:'a', A:sim.players.filter(p => p.alive).map(p => [p.id, Math.round(p.s.head.x), Math.round(p.s.head.y)])}) : null;

    for (const c of this.clients){
      const me = c.p; if (!me && !c.watcher) continue;
      /* the area sent is around the strand being watched, or your own */
      const focus = (c.watch != null && sim.players.find(o => o.id === c.watch)) || me || sim.players[0];
      if (!focus) continue;
      c.cx = focus.s.head.x; c.cy = focus.s.head.y;
      /* letters: new ones in view, ones that moved or changed, and ones that left or were eaten */
      const add = [], mov = [], del = [];
      const seen = new Set();
      for (const q of sim.nucs){
        if (q.id == null) continue;
        const k = c.known.get(q.id);
        if (near(c, q.x, q.y, k ? 200 : 0)){
          seen.add(q.id);
          /* d: the letter is breaking down and fades out over its last few seconds */
          const d = q.life - q.age < sim.NUC_FADE ? 1 : 0;
          if (!k){ add.push(d ? [q.id, Math.round(q.x), Math.round(q.y), q.b, 1] : [q.id, Math.round(q.x), Math.round(q.y), q.b]); c.known.set(q.id, [q.x, q.y, q.b, d]); }
          else if (Math.abs(k[0] - q.x) + Math.abs(k[1] - q.y) > 3 || k[2] !== q.b || k[3] !== d){ mov.push(d ? [q.id, Math.round(q.x), Math.round(q.y), q.b, 1] : [q.id, Math.round(q.x), Math.round(q.y), q.b]); k[0] = q.x; k[1] = q.y; k[2] = q.b; k[3] = d; }
        }
      }
      for (const id of c.known.keys()) if (!seen.has(id)){ del.push(id); c.known.delete(id); }
      const snap = {t:'s', k:this.k, tl, st,
        P:P.filter(o => o.p === me || o.p === focus || near(c, o.x, o.y)).map(o => o.e),
        F:F.filter(o => near(c, o.x, o.y)).map(o => o.e)};
      if (add.length || mov.length || del.length) snap.N = [add, mov, del];
      const xs = X.filter(o => near(c, o.x, o.y, 400)).map(o => o.e);
      if (xs.length) snap.X = xs;
      this.send(c, snap);
      if (mapMsg) this.send(c, mapMsg);
      if (scores) this.send(c, scores);
      if (mini) this.send(c, mini);
    }
  }
}
