# The improvement loop

Every run of the loop is a fresh agent session that follows this page. It works on the generated world only (`public/worldgen.js`, played at size 0.7). The classic map is being retired: don't test it or change it.

Each run tries **2–3 experiments** that change how the **segments** or the **map** play, tests each against an unchanged baseline with bot games, and **reports** what it found. It does not open pull requests or push branches for review: Moss reads the report and asks for the experiments he wants. (Changed 29 Nov 2026, at Moss's request.)

## What to experiment on

- **Segments first**: a segment's numbers or mechanic (`public/segments.js`, the segment rules in `public/sim.js`, a recipe's length in `public/rna-strand.js`). For example a Cleaver's rest, a Membrane's strength, a Joiner's reach, a Detector's warning time, a one-use segment's payoff.
- **The map second**: ground types, hazards, currents, letters and where they spawn (`generateWorld` in `public/map.js`, settings and landforms in `public/worldgen.js`, letters in `public/sim.js` and `public/biomes.js`).
- **Bots only to keep up**: change `public/bots.js` only where an experiment needs the bots to use a changed segment or map sensibly (for example, teaching them a new trigger). An experiment that is only a bot change is out of scope; if you find a bot bug, report it instead.

## What "better" means

Better means more balanced, measured by `evolve/score.mjs`. It checks four things:

- No personality wins more often than the others: the spread of average rank between bot traits.
- No home area wins more often than the others: the same spread between home areas.
- The four core segments (Joiner, Cleaver, Membrane, Detector) end up on strands about equally often.
- Bots actually use the one-use segments (Repairer, Self-cutter). The goal is at least 15% of strands each.

The script combines these into a balance index (higher is better). Comparing a change with its baseline gives the change in index and a 95% interval. An experiment counts as **improved** only if the whole interval is above zero, **worse** if it is all below zero, and **no clear change** otherwise.

Keep the game itself in mind as well. Students should still be able to build segments, and rounds should still be winnable. Read the full reports, not just the index. Don't buy balance by making the game dull: if median score drops more than 20% or winner score drops more than 25%, call it worse whatever the index says.

## Rules

- **Never push anything** to the repository except the log (below): no `evolve/` branches, no pull requests, no pushes to `main`, no merges, no force-pushes. Experiments live only in this run's checkout.
- Don't touch:
  - the network code: `src/room.js`, `public/net.js`, `src/worker.js`
  - the page and interface (`public/index.html`, `public/ui/`), privacy, deploy settings, tests' pass conditions, or this folder's scoring
  - `worldgen.js`'s determinism rule (basic arithmetic only)
- `npm test` must pass with each experiment applied (the fingerprint will differ; that's expected and fine, don't re-record it on `main`).

## A run, step by step

1. **Set up.**
   - Attach the repo (read access is enough for the code; the log needs push access to the `evolve-log` branch only), clone it, `npm ci`.
   - Read `evolve/IDEAS.md` and the log: `git fetch origin evolve-log && git show origin/evolve-log:LOG.md` (it may not exist yet). Moss's replies to earlier reports may be in the log's "Moss says" notes: they are guidance for this run.
2. **Baseline.** On `main`, run `evolve/run.sh base` (80 rounds, seeds 1000–1079, about 10–12 minutes). Read `evolve-out/base-world.txt`.
3. **Pick 2–3 experiments.** Prefer untried ones from the log and `IDEAS.md`, plus anything the baseline suggests. Don't repeat one the log shows failing unless you try it a clearly different way. An experiment may build on an earlier **improved** one from the log (apply that diff first, and compare against both `main` and the earlier one alone).
4. **For each experiment** (in the working tree, one at a time, `git stash` or `git checkout .` between them):
   - Make the change and save it: `git diff > evolve-out/<short-name>.diff`.
   - Run `npm test`.
   - Run `evolve/run.sh cand` (screen with `evolve/run.sh cand 40` first if you like; verdicts use 80).
   - Compare: `node evolve/score.mjs evolve-out/base-world.json evolve-out/cand-world.json`. Read the reports for side effects.
5. **Log the run** whatever happened. Append a dated entry to `LOG.md` on the `evolve-log` branch and push it (create the branch from `main` the first time, with only `LOG.md` changed). The entry is organised like this:

   ```
   ## <date> run
   Baseline: index <n>; standout numbers.

   ### Improved
   - **<name>**: what changed and why, in a sentence. Index <a> → <b> (interval <lo> to <hi>). Key numbers that moved. Side effects.
     <details><summary>diff</summary>

     ```diff
     <the diff>
     ```
     </details>

   ### Not improved
   - **<name>** (worse / no clear change): what changed, the index and interval, and what the reports suggest about why.

   ### Notes
   - Bot bugs noticed, ideas for later runs.
   ```

   Keep the log readable. Every 10 runs, fold old entries into a short summary at the top (keep the diffs of improved experiments).
6. **Finish** with the same Improved / Not improved summary as your final message, so Moss's notification shows it.

## Testing tips

- Rounds are 3 minutes with 10 bots. At 80 rounds, changes of about ±4 index points show up. The trait and home parts are the noisiest: they swing by about ±0.15 between 40-round halves.
- Every round uses a seed, and `score.mjs` pairs rounds by seed. Runs with the same seeds compare fairly even if they were played at different times.
- `test/balance.mjs` reports personalities, skill, segments, growth, deaths, places, movement and depth bands. Read them for why an idea worked or didn't.
- Bots are part of the game. A change that only helps because bots play badly, such as tuning around a bot bug, isn't a balance change. Report the bug in the log instead.
- Bots were reworked on 29 Nov 2026 (timid with resting Cleavers, careful when big, give up on stalled recipes, run with a big haul, guard when full, wall whiskers and unsticking), so baselines from before then aren't comparable.
