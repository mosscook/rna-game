/* =====================================================================
   Biomes: the kinds of ground, the named places players see, and the regions that build the map.
   map.js, sim.js, bots.js and the page all read this file. To add a biome:
     1. add its ground types to CELLS (or reuse existing ones),
     2. add the place name and its line of science to ZONES,
     3. make the generated world produce it (map.js generateWorld / worldgen.js).
   Moving hazards (the tide, geysers, shifting ice, meteorites, UV flashes, rafts) still live in map.js.

   CELLS: one entry per ground type. Its position in the list is the number stored in the map grid,
   so add new types at the end.
     key        name in code (MAP.K.LAGOON)
     solid      a wall: nothing swims through it
     speed      how far a strand gets at full effort (1 = open water)
     spawn      how many letters gather per cell, relative to the rest of the map
     mix        which letters: a key of MIX
     lowTideSpawn  multiplies spawn at low tide
     color      ground colour; walls also have an edge colour
     layer      drawing order among water (or among walls): higher draws on top
     texture    optional: draws the small details in one cell
     mini       optional: shown on the minimap as this type instead
     zone       the ZONES entry a player standing here is in ('' = none)
     shelter    keeps out UV flashes and meteorites
     reach      multiplies how far away a strand grabs letters
     mends      damage mends after this many seconds here (one structure at a time)
   ===================================================================== */
window.SoupBiomes = (() => {
'use strict';
const TAU = Math.PI * 2;

/* letter mixes: plenty of A for loops and spacers, G and C for strong stems, fewer U */
const MIX = {
  soup:{A:0.34, U:0.16, G:0.25, C:0.25}, even:{A:0.25, U:0.25, G:0.25, C:0.25},
  purine:{A:0.38, U:0.12, G:0.38, C:0.12}, pyrimidine:{A:0.12, U:0.38, G:0.12, C:0.38}
};

const CELLS = [
  {key:'DEEP',    solid:false, speed:1,    spawn:0,    mix:'soup', color:'#03060a', zone:'ocean'},
  {key:'OCEAN',   solid:false, speed:1,    spawn:0.04, mix:'soup', color:'#07110f', zone:'ocean'},
  {key:'LAGOON',  solid:false, speed:1,    spawn:2.6,  mix:'soup', color:'#0c2420', layer:4, zone:'lagoon'},
  {key:'FLATS',   solid:false, speed:1,    spawn:0.7,  mix:'soup', color:'#2a2a1f', layer:3, zone:'flats', lowTideSpawn:3, mini:'LAGOON'},
  {key:'RIDGE',   solid:true,  speed:0,    spawn:0,    mix:'soup', color:'#262a28', edge:'#3a3f3a', layer:1, zone:''},
  {key:'CHIMNEY', solid:true,  speed:0,    spawn:0,    mix:'soup', color:'#8f8a7c', edge:'#c8c2b0', layer:4, zone:'',
   texture(g, x, y, h1, h2, cx, cy, hash, CELL){ g.fillStyle = '#4c4a43'; for (let k = 0; k < 3; k++){ g.beginPath(); g.arc(x + hash(cx * 3 + k, cy) * CELL, y + hash(cx, cy * 3 + k) * CELL, 2 + h1 * 4, 0, TAU); g.fill(); } }},
  {key:'PORE',    solid:false, speed:0.85, spawn:0.8,  mix:'even', color:'#0e1a1a', layer:6, zone:'pores'},
  {key:'POCKET',  solid:false, speed:0.8,  spawn:6,    mix:'even', color:'#15271f', layer:7, zone:'pocket', shelter:true,
   texture(g, x, y, h1, h2, cx, cy, hash, CELL){ if (h1 < 0.5){ g.fillStyle = 'rgba(160,220,170,.12)'; g.beginPath(); g.arc(x + h2 * CELL, y + h1 * CELL * 2, 6, 0, TAU); g.fill(); } }},
  {key:'ROCK',    solid:true,  speed:0,    spawn:0,    mix:'soup', color:'#121215', edge:'#34343c', layer:2, zone:'',
   texture(g, x, y, h1, h2, cx, cy, hash, CELL){ if (h1 < 0.3){ g.fillStyle = '#22222a'; g.beginPath(); g.arc(x + h2 * CELL, y + h1 * CELL * 3, 3 + h2 * 5, 0, TAU); g.fill(); } }},
  {key:'SPRING',  solid:false, speed:0.9,  spawn:1.6,  mix:'purine', color:'#0f3034', layer:5, zone:'spring'},
  {key:'CLAY',    solid:false, speed:0.45, spawn:1.6,  mix:'soup', color:'#3b2e22', layer:2, zone:'clay', reach:1.8,
   texture(g, x, y, h1, h2, cx, cy, hash, CELL){ g.fillStyle = 'rgba(120,95,70,.5)'; g.fillRect(x + h1 * CELL, y + h2 * CELL, 2, 2); g.fillRect(x + h2 * CELL, y + h1 * CELL, 1.5, 1.5); }},
  {key:'UV',      solid:false, speed:1,    spawn:0.8,  mix:'pyrimidine', color:'#22385a', layer:1, zone:'uv',
   texture(g, x, y, h1, h2, cx, cy, hash, CELL){ if (h1 < 0.25){ g.fillStyle = 'rgba(190,210,255,.18)'; g.fillRect(x + h2 * CELL, y + h1 * CELL * 4 % CELL, 10, 1.5); } }},
  {key:'ICE',     solid:true,  speed:0,    spawn:0,    mix:'soup', color:'#8cbad0', edge:'#cdeaf7', layer:3, zone:'',
   texture(g, x, y, h1, h2, cx, cy, hash, CELL){ if (h1 < 0.35){ g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x + h1 * CELL, y + h2 * CELL); g.lineTo(x + h2 * CELL, y + CELL * (1 - h1)); g.stroke(); } }},
  {key:'BRINE',   solid:false, speed:0.5,  spawn:1.1,  mix:'even', color:'#0c2431', layer:8, zone:'ice', shelter:true, mends:6},
  /* the generated world's ice veins below the higher ground: slow and sheltered, but too thin to mend in (map.js) */
  {key:'SLUSH',   solid:false, speed:0.5,  spawn:1.1,  mix:'even', color:'#0b1f2b', layer:8, zone:'slush', shelter:true, mini:'BRINE'}
];
const K = Object.fromEntries(CELLS.map((c, i) => [c.key, i]));

/* places a player can be in: the name shown on screen, and the line of science the first time they arrive.
   Some depend on the moment rather than the ground (map.js zoneAt): salt (a lagoon pool drying at low tide),
   stranded (the flats at low tide), smoker, raft and crater. */
const ZONES = {
  lagoon:{label:'Tide-pool lagoon',
    intro:'The tide-pool lagoon. Giant tides flood these pools and leave them to dry. Each cycle concentrates nucleotides, and drying helps them link. Watch the tide: drained flats strand you, but their edges fill with letters.'},
  flats:{label:'Tidal flats: flooded'},
  stranded:{label:'Tidal flats: drained, you are stranded',
    intro:'The tide is out and you are stranded on the flats. Drying concentrates nucleotides here, but you can barely move until the water returns.'},
  salt:{label:'Drying salt pool: magnesium. Cleave cuts in one hit, Protect dissolves',
    intro:'This pool is drying out and its salts are concentrating: magnesium. Ribozymes need magnesium to fold, so Cleave cuts in one hit here, but it breaks Protect segments apart.'},
  pores:{label:'White chimney pores: warm and narrow',
    intro:'White chimneys: towers of carbonate riddled with tiny pores. Warm water seeps through and pushes molecules into dead-end pockets where they pile up.'},
  pocket:{label:'Nursery pocket: safe from UV and meteorites, rich in letters',
    intro:'A nursery pocket. Molecules collect in dead ends like this, out of reach of UV and meteorites. A real hypothesis for where RNA could build up.'},
  lava:{label:'Lava: everything it touches is damaged',
    intro:'An active volcano. Lava is over 1,000 °C: any part of your strand that touches it is damaged, and loose letters burn away. Swim around it, and watch the flows creep downhill and back.'},
  smoker:{label:'Black smoker: scalding',
    intro:'Black smokers: acidic jets of black mineral smoke at over 350 °C. They shred RNA. Touching one destroys your core.'},
  spring:{label:'Hot spring terrace: rich in A and G',
    intro:'Volcanic hot springs. Steaming pools step down the slope, and wet–dry cycles on their rims may be the best way to grow long strands. Purines (A and G) are common here. Watch for geysers.'},
  clay:{label:'Clay flats: slow, but you grab letters from further away',
    intro:'Clay flats. Clay surfaces grab nucleotides and help link them, and lab experiments grew chains of about 50 this way. You swim slowly, but you grab letters from further away.'},
  uv:{label:'UV shallows: rich in C and U, and UV flashes damage you',
    intro:'UV shallows. With no ozone layer, UV light plus simple chemicals in shallow water built nucleotides, especially C and U. The same UV damages RNA: watch for flashes.'},
  slush:{label:'Ice vein: slow and safe. Damage mends higher up, deeper in the ice',
    intro:'Ice veins. Freezing squeezes molecules into thin, concentrated brine channels. Slow and sheltered here, but to mend damage you need the colder ice higher up, deeper in.'},
  ice:{label:'Ice vein, high and cold: damage slowly mends',
    intro:'Ice veins. Freezing squeezes molecules into thin, concentrated brine channels, and the cold slows breakdown. RNA enzymes still work in ice. Slow and safe: damage slowly mends here.'},
  raft:{label:'Inside a pumice raft: sheltered',
    intro:'A pumice raft: foamy volcanic rock drifting on the currents. Inside it you are sheltered from UV and meteorites.'},
  crater:{label:'Fresh crater: rich in A and G',
    intro:'A fresh meteorite crater. Meteorites carried nucleobases, ribose and phosphorus, and the crater stays warm. Grab the letters before the others do.'},
  ocean:{label:'Open ocean: almost no letters',
    intro:'The open ocean. Water here is too dilute for chemistry to get going: a desert. Head back toward the lagoon, the chimneys or the island.'}
};

/* where bots look for each letter, best first */
const LETTER_HOMES = {A:['SPRING', 'POCKET', 'LAGOON'], G:['SPRING', 'POCKET', 'LAGOON'], C:['UV', 'POCKET', 'FLATS'], U:['UV', 'POCKET', 'FLATS']};

/* the places a bot can call home (the generated world's own places carry the same ground types): botHome(traits) is how
   much a bot with those traits likes it. (These used to paint the classic map too; it was removed on 29 Nov 2026.) */
const REGIONS = [
  {id:'lagoon', cells:['LAGOON', 'FLATS'], botHome:t => 0.5 + t.greed},
  {id:'island', cells:['SPRING', 'CLAY', 'UV'], botHome:t => 0.3 + t.curiosity + t.greed * 0.3},
  {id:'chimneys', cells:['PORE', 'POCKET'], botHome:t => 0.3 + t.caution + t.patience * 0.5},
  {id:'ice', cells:['BRINE'], botHome:t => 0.2 + t.caution * 0.6 + t.patience * 0.4}
];

return {MIX, CELLS, K, ZONES, LETTER_HOMES, REGIONS};
})();
