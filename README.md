# RNA Game (rna.game)

A classroom multiplayer game about the RNA world. Each player is an early RNA strand in a primordial
tide pool: collect nucleotides, fold them into working structures, and finish the round with the most
complex strand. Built for Chromebooks, with no accounts and no tracking.

| Link | What it does |
|---|---|
| `rna.game/` | Play alone against bots. The home page also has a box for joining a room. |
| `rna.game/<room>` | A shared room. Everyone who opens the same name plays together, e.g. `rna.game/period3`. |
| `rna.game/r/<room>` | Older form of a room link. It redirects to `rna.game/<room>`. |
| `rna.game/version` | Which version is live. Open pages check it so they can offer a refresh after a deploy. |

Room names can use letters, numbers and dashes, up to 32 characters. They aren't case sensitive.

## Steering

A mouse steers toward the pointer. Arrow keys or WASD steer too (two at once go diagonally; letting go stops), and whichever was used last is in charge; while you are watching, the arrow keys switch strands instead. On touch screens, wherever a finger lands becomes a joystick: drag away from that spot to steer (a short drag swims slowly, about 70 px is full speed), and lift to stop. A faint ring shows while a finger is down.

A game controller works too (Xbox, PlayStation, Switch Pro or a generic USB pad, through the browser's Gamepad API; nothing to install). The left stick or the d-pad steers, and a small tilt swims slowly. **A** folds, **X** drops, **Y** opens Segments, **LB / RB** watch other strands and switch between them, **B** goes back to your own strand, **Start** pauses (single player) or starts the round (a room's host in the lobby), and **Back / Select** opens Settings. On the start screen, the name picker, the results, Segments and Settings, the stick or d-pad moves between buttons, **A** presses one and **B** goes back (on a name letter, each A changes it). Whichever was used last, controller, mouse, keys or touch, steers. The code is under "gamepad" in index.html. On small screens the lines of science about each place are skipped, since they cover too much of the soup.

## Start screen and Learn

The first screen offers **Play**, **Spectate** and **Learn**. On the home page Play starts a round against bots and Spectate tours the bots; in a room (`rna.game/period3`) Play picks a codon name and joins, and Spectate watches with no strand (for a projector). Until someone finishes the lesson on that device, Learn is marked "New? Start here".

**Learn** is a guided first round in the practice pool, about two minutes, with no bots. Each step finishes when you do it:

1. **Swim**: point, drag or use the arrow keys (the pool has no letters yet, so nothing gets in the way).
2. **Pick a recipe**: open Segments and pick Cleaver. Letters start drifting in.
3. **Collect**: swim through the Cleaver's letters in order. The next letter needed is always kept within reach, and a letter that breaks your progress gets a tip to Drop it.
4. **Fold**: the Cleaver forms. If the recipe comes apart first, the lesson goes back to Collect.
5. **Cut**: a strand labelled Practice appears; hit it twice with the spikes. Its letters land beside you.

A last card covers what the lesson didn't show: scoring, the other segments, bots and places. Learn from a room opens `rna.game/?learn=<room>` and ends (or skips) back in that room. The lesson's sim uses the lobby map with `{lobby:true, cuts:true, nucs:0}`.

## Lobby

A room opens in a lobby: a mini version of the generated world (a small two-impact lagoon with three ring mounds, rosettes and a highland rim, 0.4 of the classic map across), drawn in the world's look, with clumps of letters that keep refilling, and no bots, hazards, fragments, cuts or clock. Players can practise collecting and folding while everyone arrives. The host, whoever arrived first (a Spectate tab counts, so a teacher at the projector can host), sees a single **Start game** button at the top; everyone else sees "Lobby" on the clock. Start moves everyone to a fresh map with fresh strands, and bots fill the empty seats. On the results card the host has **Start new game** (straight to a fresh map), **Return to lobby** and an **Auto-start next rounds** box; if they do nothing, the room goes back to the lobby after the results. With auto-start on, the lobby counts down 10 seconds on the Start button and the clock, then starts by itself (the host can still start sooner). In single player the results card has **Start new game** and **Back to start**. Humans start one per mound. (The minimap is switched off for now: `SHOW_MINIMAP` in `index.html` brings it back.) Host stays with the host's tab: a refresh or a dropped connection keeps it for 30 seconds (others see "the host (reconnecting)"), and only after that does it pass to whoever has been there longest. The room's first host also gets a key, kept in that browser for that room, so coming back later in a new tab (or after a closed lid) takes host back. The key lasts as long as the room does: once everyone has left for 30 seconds, the next class starts fresh. If a student got there first, the teacher opens the room with **`?host=<any word>`** (for example `rna.game/bio3?host=owl-tree`): the first word used in a room becomes its host word, and any tab that brings it takes host. The page removes the word from the address bar straight away, so it never shows on the projector, and keeps it in that browser for that room. A different word is turned down. A bare `?host` does nothing, since any student could type it.

## Speed on slow devices

- **The ☰ menu** (top left) holds the player's settings, each remembered on that device: **Sound** (on/off and volume), **Graphics** (Low: no goo fill, a lighter lens and flat ground; Medium: full map and strands without the lens's grain and bokeh; High: everything), **Text size** (S to XL, scaling every floating panel), **Hand** (which side Drop sits on, on phones), **Colour-blind letters** (Okabe and Ito's colour-blind-safe set for A, U, G and C) and **High contrast** (brighter text and outlines, solid panels, and stronger, brighter map lines). On a device that stays under about 22 frames a second for 5 seconds of play, Graphics drops to Low by itself once, with a note; choosing Medium or High afterwards stops that for good on that device.
- **Phones** (under 640 px wide): the bottom bar holds only **Fold** and **Drop**, stretched across, with Drop on the thumb's side; Watch and Pause are in the ☰ menu.
- **Warnings** for UV flashes and meteorites show their time left as a ring that shrinks around the zone, not a number.
- When frames are slow the game takes fewer, bigger steps (up to 1/30 s, the server's rate, at most three a frame), instead of catching up with many small ones.
- The ground is drawn a few rows at a time within about 6 ms a frame, and around your strand while the start screen shows, so a round starts without gaps and swimming into new ground does not freeze. The cache is capped at about 40 MB.
- The current at a point comes from a 25 px grid filled in as it is asked for; names over the map are drawn once and reused, and only on screen; letter text in strands exists only when letters are shown.
- Strands' goo (the translucent fill and the outline) is drawn on the map canvas, not in SVG: the fill as wide translucent strokes along the covered runs, the outline on one shared layer (slightly soft, at 0.6 resolution). In a 10-strand crowd at full detail this roughly doubled the frame rate. Low detail keeps the outline (at half resolution) and drops the fill. The backbones (with the dashed nicks over damaged letters) and the bases (the 'dot' glyph: a stem and a dot, batched by colour and depth) are drawn on the canvas too. Strands in the game no longer touch SVG except for the head's dot and a Repairer's helpers; other glyph styles fall back to SVG. The start-screen logo and lessons still draw goo and backbone in SVG (`stage.canvasGoo` is off there).

## The map

The map is a world grown from a seed by `public/worldgen.js`, and tuned in the terrain lab (`/lab/terrain.html`). Meteor impacts make a lagoon, with ring mounds inside it and craggy highlands around it. Further out are deep channels, craters, volcanoes (big ones with deep calderas), lava channels, hydrothermal chimneys and streams. Depth sets swim speed: walls stop you, the shallows are slow, and the black depths are a little fast. The world is 0.7 of the classic map across, about half the area.

### Layouts

The big shapes differ from seed to seed. A **layout style** sets how far each trait is pushed, and `auto` (the default) picks a style from the seed:

| Style | What you get |
|---|---|
| ring | Closest to the first generated maps: a roundish lagoon near the middle, a channel most of the way round it |
| crescent | Impacts in a bent row: a long or crescent lagoon, off to one side |
| continent | The lagoon pushed toward an edge; one or two places take most of the rest |
| archipelago | Open sea between the outer places, which become islands |
| strait | A great channel across the whole map, past the lagoon |

Five settings scale the style (`DEFAULTS` in `worldgen.js`):

| Setting | What it does |
|---|---|
| `asymmetry` | The master dial. 0 gives the old even layout whatever the style; 1 the style at full strength. Default 0.85 |
| `offset` | How far the lagoon sits from the middle (1 = as the style says, up to 2) |
| `elongation` | How long or bent the lagoon is |
| `variance` | How much outer places differ in size and shape, how uneven the highland rim is, and whether a place gets a second, outlying patch |
| `sea` | How much open water lies between the outer places |

Each outer place grows from a seed point beyond the rim and owns the land nearest it; the points are spread by always taking the free spot furthest from the others. Mounds are placed the same way inside the lagoon, so starts stay apart whatever its shape. The lobby's mini world uses `layout:'ring'` with `asymmetry:0`.

Every map is checked before it is used, and regrown from the next seed if a check fails (about 1 map in 16; at most 4 tries): sealed water is opened, starts are evenly spaced and none is walled in, every outer place is there with at least 2.5% of the map and touches a channel, the lagoon is mostly middle depths, and there is a lava channel and at least two chimneys.

### Patterns

Each place has its own kind of ground, picked by name (`PLACE_PATTERNS` in `worldgen.js`). A pattern raises and lowers the land a little inside its place, so it changes swim speed lightly. It never adds or removes a wall, never makes new deep water, and stays off channels, streams, lava lanes and chimney rings.

| Pattern | Looks like | Made by | Default for |
|---|---|---|---|
| ripples | soft parallel swells that bend to the contours | stripes | lagoon |
| terraces | steps along the contour lines | stripes read off the land's height | highlands |
| streaks | grooves running downhill, like lava flows | noise smeared along the slope | volcanic island |
| pits | a plateau pocked with round pits | scattered points (Voronoi) | chimneys |
| cracks | plates split by cracks that run along the contours | scattered points | ice |
| ridges | long sharp crests side by side | stretched, folded noise | ocean ridge |
| pebbles | round bumps | scattered points | |
| spots, labyrinth, stripes, coral, holes, worms | the reaction-diffusion looks | Gray-Scott, grown once on a 48-cell square that repeats | |

Each place has three knobs: **size**, **strength** and **follows the land** (how much it bends to the contours; for streaks, how far they run downhill). Two more apply everywhere: `pattern` (all strengths times this; 0 = none) and `contrast` (soft relief to crisp shapes).

Patterns are laid on in one pass, about 20 ms, so they are on for everyone, rooms included. A reaction-diffusion pattern adds about a tenth of a second the first time it is used on a device. (The earlier full-map Gray-Scott growth took 3 s and is gone.)

### The terrain lab

`/lab/terrain.html` is where layouts and patterns are tuned:

- **The strip along the bottom** shows ten seeds; click one, page with ◀ ▶, type a seed, or press `[` and `]`. The thumbnails redraw when a setting changes, so a layout knob shows its effect on ten maps at once.
- **Layout**: the style buttons and the five knobs.
- **Patterns**: click a place to open it, pick a pattern from the pictures, and move its knobs. Pattern changes show at once, without regrowing the map.
- **Landforms** holds the older settings (mounds, craters, channels and so on). **View** has outlines, swim speed, sealed water and streams.
- **Swim** puts a test strand in the first mound.
- **Copy settings** puts everything changed on the clipboard as JSON. To try it in the game, press **Paste settings** in the dev panel. To make it everyone's default, copy the values into `DEFAULTS` (the `settings` part) and `PLACE_PATTERNS` (the `patterns` part) in `public/worldgen.js`. The settings also ride in the page link, so a link reproduces a map.

`node tools/mapsheet.mjs --out sheet.png` draws 12 seeds side by side with no browser (`--places` for a close-up of each place, `--swatches` for the pattern library, `--set '{"layout":"strait"}'` for any setting). `node tools/mapstats.mjs --n 200` reports failed checks, regrown maps and build times over many seeds. The pictures in `docs/mapgen/` were made this way.

The old painted (classic) map was removed on 29 Nov 2026; Graphics: Low in the ☰ menu is the fallback for slow devices.

The world's places use these ground types:

| World place | Plays as |
|---|---|
| Lagoon | tide-pool lagoon; humans start one per ring mound |
| Highlands | tidal flats in the shallows (slow at low tide), ridge walls |
| Volcanic island | UV shallows near the top, clay lower down |
| Chimneys | nursery pockets and pores; each chimney is a tall ring up to the highest swimmable layer (just under a wall) around a hollow vent that goes all the way down, and each vent is a black smoker |
| Ice | slush (cold, slow, shelter) between ice walls; only the higher ice (elevation 0.62 and up, `MEND_E` in `map.js`) is brine that mends damage, so mending means a trip deep in. While a damaged strand is in the mending ice, frost crystals creep over its damaged structures, thicker as the mend nears; when one mends, frost blooms over it |
| Big volcanoes | hot springs in the caldera, with a geyser |
| Bigger streams | currents toward deep water |

The world has two looks, **Filled** and **Lines**, switched with the ◯ button in the bottom bar, the O key, or `?look=lines` / `?look=filled`. Lines is the default: thin coloured band edges over a faint fill, so the strands stand out while depth (and so speed) stays readable. Both looks can be adjusted in the dev panel (`?dev`, **Map look**), and each browser remembers its own:

| Setting | What it does |
|---|---|
| Fill | How strongly each band is filled with its place's colour (0: the deep colour everywhere) |
| Depth steps | How much darker each deeper band gets |
| Outline, Line width | The line where each band starts, and its width |
| Line fade | How much the lines dim with depth |
| Wall tint | The least brightness walls keep, so they read as solid |
| Wall outline | How strongly the wall's edge (where swimming stops) is drawn: wider, full brightness and lifted toward white. Shown in both looks; 0 draws it like the other outlines. Default 1 (2 in the default Lines look) |
| Hue shift | Each place's layers shade from its top colour (highest layer) to a bottom colour (deepest), part way at each step. The bottom is the top turned this many degrees round the colour wheel, unless the place has its own **Bottom colour** set. 0 = no shading |
| Layer gap (parallax) | As a camera above the water sees it: strands swim at the surface and the ground lies below. A layer at depth d is drawn scaled about the middle of the view by 1 / (1 + d × gap), so the walls (which reach the surface, where strands collide) are drawn as they are, and deeper ground looks a little smaller and slides more slowly as the view moves. Off to the sides you look down past each layer's edge at the one below. 0 = flat (and no extra cost). The default Lines look uses 0.12 with 4 raised layers and a height curve of 0.5 |
| Raised layers | How many of the top layers are lifted (1-4; the walls are always the top one) |
| Height curve | Above 1 the top layers are spaced further apart than the deeper ones; below 1, closer together |
| Cliff side slices, darkness | The lifted layers' sides, drawn as darkened copies stacked between one layer and the next like cliff faces. More slices look smoother and cost a little more each frame. Strands bump into the foot of a cliff, where the map really is |
| Brightness, Saturation | Applied to every layer's colour. 1 = as set |
| Colours | The deep colour and each place's colour |

Presets (filled, lines + depth, lines, dim fill) load starting values into the look being edited. **Copy settings** puts the look on the clipboard as JSON, which can be pasted into `freshLooks()` in `public/index.html` to make it everyone's default. Raise `LOOKS_V` at the same time, so looks saved on devices before then are replaced.

The server and every browser build the same map from the seed: the generator uses only basic arithmetic. The room also sends a fingerprint of the map, and a browser that grew a different one says so in its console. `node test/worldgen.mjs` holds the generator to its promises over a spread of seeds, every layout and every pattern (same seed, same map; checks pass; patterns never touch walls or lanes). `node test/world.mjs` plays a round on a world. `node test/room-world.mjs` checks a world room against `wrangler dev`.

## Picking up letters

A strand's head picks up a letter within 19 px (more on clay). People's heads reach 45% further than that, about 28 px, without it showing: they steer with a finger or a mouse, and in a room their head is a few frames behind the server's. Bots keep the plain reach. Letters also push each other apart when they're closer than 34 px, so piles spread into a loose scatter you can swim through and pick from. That costs about 0.15 ms a step for 280 letters. The constants are `HUMAN_REACH`, `REPEL_R` and `REPEL_A` at the top of `public/sim.js`.

## Active volcanoes

About half the shield volcanoes and calderas are active, chosen from the seed so every screen agrees (there is always at least one shield with a lava flow). An active shield's vent pit holds a lava pool and lava runs down its channels, no more than 1400 px; an active caldera's floor is a lava lake and has no geyser. The lava swells and ebbs over 34 to 56 seconds: each flow's front creeps down its channel and back, glowing while it advances. Twice a second every structure touching lava is damaged, loose letters touching it burn off with everything behind them, and free letters and fragments that drift in burn away. Bots steer clear of it. It shows orange on the minimap at its fullest. The code is `lavas`, `lavaNear` and `lavaAt` in `map.js`.

## Membranes side by side

A Membrane takes hits meant for the function on either side of it. Two or more Membranes in a row stack: a Membrane is shielded by a working neighbour Membrane too, so a pair takes three hits to cut instead of two, and when shields stand on both sides of a struck function their strengths add up (two weak ones hold like one exact one). The strongest takes the hit. Their goo overlaps too: where two or three Membranes reach, it is drawn again on top, so it looks denser.

## Cut-off pieces

A Cleaver that has just cut something shrinks to a stub (an eighth of its length) and strikes nothing for 10 seconds: it stays a stub until the last second, then grows back quickly (`CLEAVE_REST` in `segments.js`). Damaging a hit does not set it off, only a cut.

**How a hit is checked.** A Cleaver's two spike tips strike (not the shafts): a tip within its reach (`hitR`, 13 px, times the fold's strength) of any letter of a rival damages it, or cuts it if already damaged. The check is swept: a tip strikes anything it passed within reach of since the last step, so a fast strand cannot skip through a rival. A rival that was just hit (or just respawned) is immune for a moment, and a touch then shows a small cold glance puff. In a room the server checks hits on its own copy of every strand, so the page must lay strands out exactly as the server does: the strand size is set in one place (`SoupSim.GLYPH`), each strand's wave and wobble run from the room's time (`s.setTime`), and spike lengths must come from shared code (`rna-strand.js`), never from settings only the page has (a dev panel **How it looks** change in a room moves the drawn spikes but not the server's). Players see rivals about 0.1 s plus a round trip in the past, so a player's Cleaver is checked against where rivals were on their screen then (lag compensation, capped at 0.25 s; the page reports its delay and round trip with each ping). `node test/hits.mjs` checks the sweep, the lag compensation and the size.

When a Cleaver cuts a strand, everything behind the cut floats free as a piece. For 3.5 seconds anyone's tail end that touches it takes it on, no Joiner needed: the strand that lost it (by turning back), the one that cut it, or anyone passing. It cannot be taken for the first 0.6 seconds, so it does not jump straight back onto the strand it came from. While it can be taken it pulses; then it fades for 0.8 seconds and breaks up into letters. A Joiner can also take it while it lasts. The times are `CUT_FRESH`, `CUT_ARM` and `CUT_FADE` in `segments.js`. Fragments that drift in on their own last until a Joiner takes them or a smoker breaks them up.

## Letters break down

Free letters don't last forever, as real nucleotides break down in water (hydrolysis). Each lasts 80–150 s, and fades out over its last 2.5 s. A letter with more than 12 others in the 300 px around it ages faster (20% faster for each extra letter), so piles in places nobody visits thin out. Cold brine in the ice veins slows breakdown to 40%. Letters in a fresh meteorite crater aren't hurried by crowding until it cools. The map holds about 280 letters (120 in the lobby). Constants are at the top of `public/sim.js`: `LIFE`, `CROWD_FREE`, `CROWD_RATE`, `COLD_RATE`, `NUC_FADE`.

## Microscope look

`public/lens.js` adds optional effects that make the soup look like a view down a microscope. On by default: `motes`, `eyepiece`, `grain` and `bokeh`. The Lo button turns off the two that cost every frame (`grain`, and `edge` if picked). choose others with `?lens=` (comma-separated; the list replaces the default), or toggled in `?dev` under "Microscope look". `?lens=off` turns them all off.

| Effect | What it does | Cost |
| --- | --- | --- |
| `motes` (on) | Floating grains, clay flakes and fatty-acid vesicles in four parallax layers: three below the strands (hidden behind rock and ice) sliding slower than the ground, one above them sliding faster | About 1 ms of drawing a frame on a slowed-down processor; half as many in low detail |
| `vignette` | Light falls off toward the corners | None measurable (a CSS gradient on a layer that never changes) |
| `eyepiece` (on) | A round field of view; corners go dark | None measurable, but it hides strands coming from the corners |
| `rim` | A faint blue and magenta fringe near the edge, like a cheap lens | None measurable |
| `bokeh` (on) | Out-of-focus specks drifting above and below the focal plane, with parallax | None measurable (27 soft discs a frame) |
| `soft` | The ground out of focus, so only strands and letters are sharp | Slightly cheaper than normal: ground tiles are drawn at lower resolution and blurred once |
| `scale` | A scale bar in nanometres above the minimap (letters are about 0.6 nm apart) | None measurable |
| `grain` (on; off in low detail) | Sensor noise | About 25% of frame rate in a slowed-down test |
| `edge` (off; off in low detail too) | Real blur around the edge of the view (CSS backdrop-filter), round with the eyepiece, so only the middle is sharp | Every frame, on the graphics chip |

Recommended set: `?lens=motes,vignette,rim,bokeh,soft,scale`.

## Sound

Sound is **off** until someone turns it on in the ☰ menu (or presses M). A room of 30 laptops without headphones should be silent unless the teacher wants otherwise, and browsers refuse to start audio before a tap or key press anyway. Once on, it starts quiet, and a slider beside the button sets how loud. Both choices are remembered on that device. Pressing ♪ plays one letter sound, so you hear at once that it is on and how loud.

A good classroom setup is one sound source: open the room on the projector with **Spectate**, and switch sound on there only. A watching tab hears the strand it follows.

There are no audio files. Each sound is a few lines of arithmetic in `public/sfx.js`, made once into a small buffer when sound is first switched on. The palette is wet and a little eerie, built from five ingredients: **squelch** (noise and low pulses through a ringing filter that slides down for a squish, up for a slurp), **rasp** (a throaty creak, irregular clicks through two formants, like vocal fry or a hinge), **stick** (tiny tacky pops, like velcro or a wet tongue), **gurgle** (clumps of bubble chirps over a wobbling glug) and **eerie** notes (two sines a hair apart that beat, with a stray overtone and a sag in pitch). Notes stay in one five-note scale (D E F♯ A B).

| Sound | When |
|---|---|
| Letter picked up | Each letter: a wet plip that slurps up. One sound at four pitches: the letters that pair are a fifth apart (A with U, G with C), and the bigger molecules (A and G) are the lower notes |
| Letter dropped or lost | A sticky peel and a squish: drop, or loose letters knocked or burned off |
| Fold | A gooey schlorp, then a three-note chord of eerie notes, different for each segment type; a lucky mistake bubbles up after it. Junk is a raspy croak |
| Damage taken, Burned | A raspy crunch with crackle; a sizzle of pops and hiss when it was lava or a smoker's heat |
| Cut | A wet tear (pops racing apart, a squelch, a low note that sags). Your own Cleaver cutting someone is a quick shlick; a creak that rises says it has grown back |
| Fragment taken on | A long slurp and a sticky gloop as it latches on |
| Repairer sets off, mended, mended by the ice | Chittering and bubbles; a soft glurp and a note; a glassy creak with crystal ticks |
| Strand falls apart, a new core forms | A long gurgling dissolve under a groan; a soft swell and a pop |
| Close to a smoker or lava | Deep bubbling and crackle, at most every 2.5 seconds |
| UV flash coming, UV flash | Two beating pings when the warning ring appears and again just before the flash. Never earlier than the ring on screen (1.8 s, or 4.5 s with a Detector) |
| Meteorite coming, lands | A falling moan when it appears and again in the last second; a thump, crunch and long gurgle |
| Geyser | Gurgling before it bursts, then a whoosh |
| Round starts, 30 seconds left, round over | Short motifs in eerie notes |
| Around you | Every few seconds, a quiet sound of the place your strand is in, in three takes so it never loops: sloshing and gurgles in the lagoon, dry crackle and breath on the highlands and clay, glugs and distant crackle on the island, bubbling vents and a metal creak in the chimneys, creaks and crystal ticks in the ice, distant moans in open water, and running gurgle when you are in a current |

**Yours and theirs.** Sounds are for the strand on screen (yours, or the one you are watching). Other strands' hits, cuts, folds and deaths use the same sounds at half level or less, fading with distance (half again at 420 px, nothing past 1500 px) and panned left or right. Flashes, impacts and geysers are full level at their centre and fade the same way. Warnings are full level when you are inside the danger and fade with distance from its edge.

**What it costs.**

- Download: `sfx.js` only, about 12 KB gzipped (34 KB as written, much of it comments). Memory: 52 buffers, about 62 seconds of sound, about 5.8 MB, and only once sound has been switched on.
- With sound off there is no audio device, no buffers, and one `if` a frame.
- With sound on, the page compares your strand with how it was when the game says it changed (and twice a second besides), and reads the hazard lists five times a second. A frame where nothing happened costs about a microsecond. Nothing is allocated per frame.
- At most 6 sounds play at once. When all are busy, a warning may take over the least important voice (with an 8 ms fade, so no click), and anything less important is dropped. The same sound will not start again within its `gap` (70 ms for letters), so a burst merges into one.
- Everything passes through one soft ceiling, so however many sounds pile up the output bends instead of clipping and never passes 0.8 of full scale.
- After 20 seconds of silence, or when the tab is hidden or sound is switched off, the audio device is let go; it wakes on the next sound.

**How it knows what happened.** `sfx.js` never asks the sim and the sim never hears about sound, so the game plays exactly the same with it on or off (`npm test` checks this, and `npm run fingerprint` is unchanged). It works from what the page can already see: your strand compared with a moment ago (a longer tail is a pickup, new folded segments are a fold, more damaged segments is damage, a resting Cleaver is a cut you made), the map's lists of meteorites, UV flashes and geysers, and the puffs the page draws for hits, cuts and folds nearby. In a room all of that is already mirrored from the server by `net.js`, so rooms needed no new messages and use no extra bandwidth.

**Tuning.** Every sound is one entry in `SOUNDS` in `public/sfx.js`: `gain` (how loud, 0 to 1), `prio` (3 warnings, 2 yours, 1 scenery), `gap`, `len`, `muffle` and `make`, the recipe. Three ways to hear and adjust them:

- **The sound lab**, `/lab/sfx.html`: every sound with a play button, a picture of its shape and pitch, its variants, and a loudness slider.
- **The dev panel** (`?dev`, **Sound**): the same sliders in the game, a master trim, Play all, and Copy settings. Changes are remembered on that device and ride in **Copy all settings**. To make a value everyone's default, put it in `SOUNDS`.
- `node tools/sfxwav.mjs` prints each sound's length, level and where its energy sits (small laptop speakers play little below 250 Hz, so every sound keeps most of its energy between 250 Hz and 4 kHz). `--each out/` writes a WAV of each; `--medley docs/sfx/medley.wav` writes them all in a row. `docs/sfx/sheet.png` is a picture of the lab.

To add a sound: add an entry to `SOUNDS`, then call `sfx.play('name')` where the ear decides (`diff`, `hazards`, `round` or `fx` at the bottom of `sfx.js`). `node test/sfx.mjs` holds every sound to the rules (soft start, ends in silence, not harsh, plays on small speakers) and plays a round to check the ear hears a pickup for each letter and a fold for each fold.

## Watching

Press **Watch** (or V) to follow other strands: ◀ ▶ (or the arrow keys) move between them, and the menu picks who to follow: **Follow** (this strand), **Tour** (the next one every 15 seconds) or **Leader** (whoever is 1st). The corners button (or G) pulls back to show **every strand in play**: the camera eases to frame all the heads, never further out than the whole map, with the map drawn from a finer overview picture when zoomed far out (in a room the server then sends that tab every strand, not just the ones nearby). × (or Esc) goes back to your own strand. Switching strands holds the view until the ground there is drawn, then cuts. A room link with **`?spectate`** (for example `rna.game/bio3?spectate`) opens straight into watching, for a projector; its **Play** button joins the round as a new strand. While you watch, your strand waits where it is and can still be hit. The bar shows each strand's score, its place, and what a bot is thinking.

- **Single-player:** Spectate on the start screen starts a round and tours the bots.
- **Rooms:** Spectate on the start screen connects with no strand. Watchers aren't counted as players and don't take a seat from a bot, so it suits a projector at the front of the class. Up to 6 watchers per room. The server sends each watcher what is around the strand they follow.

## How it works

- **`public/`**: the game page. It's the same code as the prototype, which was called RNA Strand Soup.
  - `segments.js` lists every segment type (Mover, Cleaver and the rest): recipe, shape, what it does, its recipe card, and how bots weigh it.
  - `biomes.js` lists the ground types, the named places, and the regions that build the map.
  - `sim.js` runs the game itself.
  - `rna-strand.js` handles strand physics and SVG drawing.
  - `map.js` builds the map from the regions and runs its moving hazards. `bots.js` runs the bot players, and `net.js` is the multiplayer client.
  - `sfx.js` makes and plays the sound effects (see Sound). The server does not load it.
  - `ui/` is the interface's look: tokens, shared pieces, the game screen's layout, and the Interface knobs (see Interface).
- **`src/worker.js`**: serves the page and sends each room's WebSocket (`/ws/<room>`) to that room's Durable Object.
- **`src/room.js`**: one Durable Object per room name. It runs `sim.js` for everyone in the room at 30 steps a second and sends each player only what is near them. A room starts in the lobby; the host starts each round (10 minutes of play, then 15 seconds of results, then back to the lobby). Bots keep at least 10 strands in a room, and each room holds up to 40 players (a safety ceiling; each page draws only what is near it). If a player drops out, their strand waits 30 seconds so a refreshed tab gets it back. Once a room is empty for 30 seconds it stops and costs nothing.
- **`src/game.js` and `src/dom-shim.js`**: let the browser files run on the server, where nothing is drawn.

You can change the room settings in the constants at the top of `src/room.js`.

## Lucky folds

Folding a chunk that matches no recipe (at least 5 letters of junk) has a 1 in 5 chance of a bonus, at most once every 20 seconds per strand: a burst of speed for 5 seconds, mending one damaged segment (twice as likely when something is damaged), pulling letters within 360 px toward the head, or a 3-second shield from hits. The player is told which. The rules are `luckyFold` in `sim.js` (`LUCKY_CHANCE`, `LUCKY_MIN`, `LUCKY_COOL`).

## Mistakes in recipes

A recipe with one wrong letter still folds, at a different strength:

- **In the stem** (the two pairs at either end), a G·U "wobble" pair holds nearly as well as a real pair (90%). Any other mismatch weakens the stem (70%).
- **In the core**, each wrong letter at each position has its own fixed effect: about half are harmful (50%), a third mild (85%), and about one in six lucky (125% strength, +1 score). The effects are the same in every game, so a class can discover the lucky ones. `?dev` lists them as an answer key, written as letter, position in the recipe, new letter (`U3A` = the U at position 3 changed to A).
- **Strength scales the ability**: Mover speed and turning, Cleaver reach, how reliably a Membrane takes a hit and how well it resists magnesium, Detector warning time, Joiner reach.
- **The recipe card** marks the wrong letter. It predicts a stem mistake (pairing rules decide it) and shows a core mutation as "?" until it is folded.
- **On the strand**, a lucky segment sparkles and a weak one has a faint dotted ring. The panel lists each segment's strength.
- **A Repairer's helpers** correct harmful mistakes as they pass and leave lucky ones alone.
- **Bots fold only exact recipes.** `npm test` checks the mistake rules (`test/mutations.mjs`).

## Adding a segment type

Add one entry to the list in `public/segments.js`. The comment at the top of that file explains every field. In short:

- `fn`, `core`: the name and the recipe's middle letters. Cores must all differ.
- `body`: which shape it folds into. Reuse one of the seven (blades, spikes, chamber, circle, jaws, ring, helpers). A new shape needs drawing code in `rna-strand.js`.
- `does`, `tag`, `sci`: the recipe card.
- What it does in play, if it fits an existing ability: `swim` (speed and turning), `tips` (strikes rivals), `shield`, `saltBreaks`, `warnEarly`, `findsFragments`. A new kind of ability needs code in `sim.js`.
- `likedBy` and `plan(c)`: which bot personalities like it, and how a bot weighs building it.

The page's recipe list, the server, multiplayer and the bots all pick it up from there. `npm test` checks the entry.

## Adding a biome

In `public/biomes.js`:

1. Add any new ground types to the end of `CELLS`: speed, letters, colour, drawing layer, and optional effects (`shelter`, `reach`, `mends`).
2. Add the place to `ZONES`: the name shown on screen, and the line of science the first time a player arrives.
3. Add a region to `REGIONS` that paints it onto the map. Regions run in order, and later ones can place themselves around the lagoon. Give it `cells` and `botHome` if bots should treat it as home.

Moving hazards (the tide, geysers, shifting ice, meteorites, UV flashes, rafts) still live in `map.js`.

## Interface

Everything the player sees that isn't the soup (the HUD, buttons, panels, sheets, bars, the dev panel) is styled from `public/ui/`, and every value in it comes from one file:

| File | What's in it |
|---|---|
| `ui/tokens.css` | Every colour, size and shape, as CSS variables. Six **knobs** at the top that a lot follows (size, roundness, outline weight, panel solidity, outline strength, shadow), then the **theme** (text, panels, outlines, the accent, warning, fonts), then the **scales** (type sizes, corner radii, control heights, shadows, layers). The map's palette is at the bottom. |
| `ui/components.css` | The shared pieces, one class each: `.float` (a panel over the soup), `.btn` (`.sm`, `.go`, `.pulse`, `aria-pressed`), `.x`, `.alt`, `.tag`, `.meta`, `.dot`, `kbd`, `.overlay` and `.sheet`, `.toast`, and `.tool` (the dense knob panel: slider rows, colour pickers, sections). |
| `ui/game.css` | Where pieces sit on the game screen, and the pieces only this game has: HUD, recipe tracker and list, letter slots, segments, start choices, codon names, scores, the coach, and the microscope lens. |
| `ui/ui.js` | The Interface knobs (`window.SoupUI`). Each knob moves one variable from `tokens.css`. |

![The interface lab](docs/ui/lab.png)

**Changing the look.** Open `/lab/ui.html` (or the **Interface** section of `?dev`, which is the same panel over the real game). The lab shows every piece in small copies of the game screen over a busy, bright or dark soup, every state of every piece, and the tokens as they are now. Moving a knob changes the look at once, here and in the game, on that device only (it's remembered in the browser, like the map look). The presets are starting points: **wireframe** (square corners, thinner glass, mono titles), **projector** (30% bigger, solid panels) and **high contrast**. To make a change everyone's, press **Copy as CSS** and paste the lines into `:root` in `tokens.css`, or hand them to Claude. **Copy settings** gives JSON instead, which the dev panel's **Paste settings** takes.

**The size knob** scales every floating piece together (CSS `zoom`), for a projector (about 1.3) or a cramped screen (below 1). Above 1 the action bar no longer fits across a phone. **Roundness** at 0 gives square corners everywhere. Fonts are the device's own; nothing loads from other sites.

**Adding to the interface.**

- Use a token for every colour and every value on a scale. A new value goes into `tokens.css` first. `components.css` may not contain raw colours, and `game.css` only between its `raw-colours` markers (the lens is optics, not interface).
- A piece that more than one screen could use goes in `components.css`; a piece only the game has goes in `game.css`. Add it to `/lab/ui.html` too, in every state.
- To add a knob: put the variable in `tokens.css`, use it, then add a line to `KNOBS` in `ui.js`.
- `test/ui.mjs` (part of `npm test`) checks that every `var(--…)` used is defined, that every knob moves a real token and every preset names real knobs, the raw-colour rule, and that the page loads the files in order.
- There's a light theme in `tokens.css` (`<html data-theme="light">`), unused by the game; the lab can switch to it.

## Dev mode

Add `?dev` to any link (`rna.game/?dev`, `rna.game/period3?dev`). The panel's sections fold open and closed (remembered per browser): **Map look**, **Interface** (see Interface), **Segments**, **Terrain**, **Microscope effects**, **Sound**, **Test tools** and **Reference**. **Copy all settings** at the top puts every look, interface, segment, terrain and sound setting on the clipboard as one JSON, and **Paste settings** applies one. At the top it shows the frame rate and how long each step and frame take, the counts of strands, letters and fragments, the seed and tide, what the sound is doing (voices in use, sounds played, merged and dropped), and the ground type, zone, speed and letter richness under the pointer. **Ground map** (or B) tints every cell by its ground type, with a key.

**Segments** adjusts each segment type, one at a time (pick it from the row of buttons). Values are grouped into **What it does** (reach, rest and recovery times, bonuses, chances) and **How it looks** (spike lengths when active and resting, chamber size, goo). The Cleaver, for example, has strike reach, rest after a cut, regrow time, the cut-off piece's timings and reach, and spike length active and resting. A changed value is shown in bold with ↺ to put it back, and • marks a changed segment. Changes are remembered on that device. Game values only change single-player games, since a room runs the server's copy. **Copy settings** puts the changes on the clipboard as JSON, to be baked in as the new defaults (in each entry of `segments.js`, or `DEFAULTS` in `rna-strand.js` for the `S.` ones). To make a new value adjustable, add it to the entry's `tune` list (see the top of `segments.js`).

**Terrain** (single player only; a room grows the server's map) adjusts the generated world: the layout style and its five knobs, the lagoon and channels, mounds, borders between places, features and letter spread (the settings in `worldgen.js` `DEFAULTS`), and the patterns: strength and soft-to-crisp for all places, and for one place at a time its pattern (picked from small pictures), size, strength and how much it follows the land (`PLACE_PATTERNS`). Changes take effect with **Rebuild map** (same seed, the round restarts) or **New seed**, and are remembered on that device. **Copy settings** gives the same JSON as the terrain lab, which shows changes live and is the better place to tune.

In single-player the panel also has test buttons: add any segment to your strand; make a fragment, meteorite or UV flash where the pointer is; damage your strand; run time 4× faster; skip a minute; end the round; clear the bots. In rooms it only shows information, so nobody can cheat in a shared game.

## Balance

`npm run balance` plays 12 bot-only rounds of 5 minutes (in parallel, one per CPU core) and reports:

- scores: the winner, the median strand, last place, ties
- each personality: how often it wins, its average place and score, cuts made and taken, deaths
- skill: whether better bots score more
- each segment type: how many strands have one at the end, how many copies, how often winners have one, how long it is held
- deaths by cause, where bots spend their time, and how each home region does
- a short "worth a look" list of anything out of line, such as a personality winning far more than its share, or a segment almost nobody builds

Options: `--rounds 40` (more rounds, less noise), `--seconds 120`, `--seed 7` (repeat a run exactly), `--json out.json` (every round's numbers). Run it before and after a balance change and compare.

## Checking a change

- `npm test` runs before every deploy. It checks that the page scripts parse, checks the interface system (`test/ui.mjs`), checks the registries, plays a round, and checks the sounds (`test/sfx.mjs`).
- `npm run fingerprint` plays three rounds with fixed random numbers and compares them with `test/fingerprint.json`. A cleanup that's not meant to change the game must match exactly. A change that is meant to change the game (new rules, new numbers, a new segment or biome) will differ. Play it to check, then record it with `npm run fingerprint -- --save`.

## Deploying

Every push to `main` deploys to Cloudflare once the repo is connected. To connect it, one time:

1. In the Cloudflare dashboard, go to **Workers & Pages → Create application → Import a repository**.
2. Connect GitHub and choose `mosscook/rna-game`.
3. Keep the project name `rna-game`, leave the build command empty, and keep the deploy command `npx wrangler deploy`.
4. Select **Save and Deploy**.

`wrangler.toml` attaches `rna.game` as the Worker's custom domain, so the first deploy also creates its DNS record and certificate.

**The tests run before every deploy.** `wrangler.toml` sets `npm test` as the build step, so if the page doesn't parse or a headless round fails, the deploy stops and the live game stays as it was. The failure shows in the build log under Workers & Pages → rna-game → Deployments.

**Open pages offer a refresh after a deploy.** Cloudflare gives the Worker its version id (`CF_VERSION_METADATA`). A page asks `/version` once it loads, checks again every 5 minutes and whenever the tab comes back into view, and shows a "New version ready. Refresh" button when the id changes. In a room the server also sends its version when a player joins. A deploy restarts every room, so players reconnect and see the button straight away. The game keeps working until they press it.

## Working on it locally

```sh
npm install
npm test                                   # page scripts parse, registries are sound, a full round plays with no page
npm run fingerprint                        # did this change how the game plays? (see above)
npx wrangler dev --var ROUND_SECONDS:20 --var RESULTS_SECONDS:4
npm run test:room                          # with wrangler dev running: fake players join, steer, reconnect, fill the room, finish a round
```

Then open `http://localhost:8787/` for single-player, or `http://localhost:8787/test` for a room.

## Health reports

So a playtest shows what broke or struggled on the classroom machines, pages send short anonymous notes. A note goes when a JavaScript error happens (at most 5 per page load) or when the game averages under 20 frames a second over a minute of play (once per page load). It holds the error and where it happened, frame rate, step and draw times, screen and canvas size, whether it is a Chromebook, low detail on or off, single-player, room or watching, and the version. It has no names, codons, room names or IP addresses. A small Durable Object (`src/reports.js`) keeps the latest 2,000 notes. Cloudflare's own logs stay off.

To read them, set a secret once: Cloudflare dashboard → Workers & Pages → rna-game → Settings → Variables and Secrets → Add, type **Secret**, name `REPORT_KEY`, value a long password of your choosing. Then open `rna.game/reports?key=<that password>`. The page shows the most common errors, slow sessions with their timings, and every error. Without the secret, the page doesn't exist.

## Privacy

The server keeps only what a round needs while the room is running: three-letter codon names, strand state and scores. Nothing about players is written to storage; the only thing stored is the anonymous health reports above. There are no accounts, analytics or ads, and Worker logs are off. A random token in the tab's session storage lets a refreshed tab take its strand back, and it disappears when the tab closes. The page uses the device's own fonts and loads nothing from other sites.
