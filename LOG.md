# Improvement loop log

Each run of `evolve/PROGRAM.md` appends one entry here. Newest at the bottom. Runs 1–9 are folded into the summary below (run 10, per PROGRAM.md's every-10-runs rule); their full entries are in this branch's history at 7fcdba5.

## Summary of runs 1–9 (27–29 Nov 2026)

Those runs opened PRs; the loop no longer does (PROGRAM.md changed 29 Nov). Baselines from before the 29 Nov bot rework aren't comparable with later ones.

**Improved (PRs, none merged as of run 10):**
- **#1 Cheaper Repairer + bots value what damage puts at risk** (run 1, +3.9 on the old world). Superseded: main's 7-letter Repairer (core ACU) did more (Repairer use 2% → 18%).
- **#2 Honest Joiner worth (+1.2 → +0.3 for a free fragment) + Self-cutter sheds the nearest damaged structure** (run 5, stacked on #1, +3.8). **#3** adds caution changes (bots ignore resting Cleavers; softer threat costs), +5.6 (run 5).
- **#7 The #1–#3 chain on main + a working Membrane steadies cautious bots** (run 7). The chain alone +7.9 (2.3 to 13.6); with the Membrane change +7.0 (1.2 to 12.0). One-use part 0.38 → 0.09.
- **#8 Joiner recipe 7 → 9 letters** (`segments.js` core GGA → GGAGA; run 9, +7.3 (1.0 to 13.0)). Stacked on #7 (branch `evolve/2026-11-29-joiner-9-on-membrane`): +14.6 (8.1 to 19.5), the best index then (91.0).

**Not improved, and the lessons:**
- Fewer fragments, or fragments that decay after 60 s: Joiner share moves only a few points. Richer fragments (core segments instead of Movers) raise the Joiner share (worse on the classic map).
- Cleaver rest 10 → 7 s: no clear change; helps aggression at caution's expense.
- Bots grabbing freshly cut pieces: victims and bystanders take them, not cutters; makes traits worse.
- Bot-taste tweaks to the Joiner (`plan`) move its share by 1–5 points; its recipe length is the real lever. The game's recipe mode reads cores from `segments.js` generically, so a one-line core change is enough.
- Hunters skipping Membrane-shielded damage, and no Joiner-want for Cleaver holders: no clear change alone or together on #7.
- The Self-cutter has no job while the 7-letter Repairer exists (0–2% use). Letters are never scarce, so recycling is worth nothing. That's a design call.
- The trait and home parts swing ±0.15 between 40-round halves and hide 2–3 point gains.

## 2026-11-29 — run 10 (scheduled)

**Baseline (main @ 5a12170, world 0.7, seeds 1000–1079): index 77.0** (traits 0.32, homes 0.25, segments 0.30, one-use 0.22). New baseline: main changed gameplay since run 9 (bot rework, lucky folds, terrain defaults, classic map removed). Neither #7 nor #8 is on main.

- Winner / median 18.5 / 10.9, ties for first 10%.
- Core shares: Joiner 59%, Membrane 52%, Detector 43%, Cleaver 42%. Joiner is still the most common first segment (33%).
- Repairer used by 23% of bots, Self-cutter 0.3%: the one-use part is now all Self-cutter.
- Traits: opportunism (5.1) and curiosity (5.2) lead; aggression and patience trail (5.9).
- Homes: ice-home bots average 8.9 against 9.6–10.1 elsewhere.

### Improved
- **Joiner recipe 7 → 9 letters** (core GGA → GGAGA; a retest of run 9's #8 on the reworked main). The cheapest scoring kind is what makes Joiners the default first build. Index 77.0 → 84.0 (**+7.0, interval 0.7 to 13.8**).
  - Segments 0.30 → 0.15: Joiner 59% → 49%, level with Membrane (48%); Detector 43%, Cleaver 42% unchanged. Joiner as first segment 33% → 24%. Joins per round 4.8 → 3.4.
  - One-use 0.22 → 0.15 (Repairer 23% → 25%), homes 0.25 → 0.15 (ice now best at 9.3).
  - Traits got worse, 0.32 → 0.44: opportunism fell 5.1 → 5.8 (it loses its cheap Joiner), curiosity 5.2 → 5.9, caution 5.5 → 5.9; grudge (4.8) and greed (5.0) lead.
  - Scores: winner 18.5 → 16.7 (−10%), median 10.9 → 9.6 (−12%), inside the 25% / 20% limits. Ties 11%. `npm test` passes.
  <details><summary>diff</summary>

  ```diff
  --- a/public/segments.js
  +++ b/public/segments.js
  @@ -93,7 +93,7 @@ const LIST = [
  -  {fn:'Joiner', core:'GGA', body:'jaws',
  +  {fn:'Joiner', core:'GGAGA', body:'jaws',
  ```
  </details>

### Not improved
- **Detector recipe 13 → 10 letters** (core ACAACAACA → ACAACA, as long as Cleaver, Membrane and Mover), on main. **No clear change**: 77.0 → 73.8, −3.2 (−8.6 to 4.2).
  - It overshoots: Detector 43% → 63%, first segment 24% → 37%. It also pulled the Joiner up (59% → 66%), because a Detector points to fragments and makes a Joiner worth building (the Joiner `plan` allows one without a fragment in sight only with a Detector). Cleaver became the lone low share (45%), so segments got slightly worse (0.30 → 0.32).
  - One-use 0.22 → 0.35 (Repairer 23% → 19%): cheaper builds crowd out mending. Scores rose (winner 19.7, median 11.9). Patience wins 2%, caution ranks 6.2.
- **Joiner 9 letters + Detector 10 letters together.** **No clear change** against main, −1.4 (−5.7 to 5.0), index 75.6, and **worse** against Joiner 9 alone, −8.4 (−13.6 to −1.6).
  - Detector 62%, Joiner 53%, Cleaver 43%: the Detector simply takes over the Joiner's place as the over-built cheap kind. Segments 0.30, one-use 0.30 (Repairer 20%), traits 0.39 (aggression last at 6.2). Winner / median 18.2 / 10.6.

### Notes
- No bot bugs seen. No deaths, no stuck time in any run.
- Each 80-round run took about 8 minutes alone and 9–10 minutes with two side by side.
- #8 (Joiner 9 letters) still holds on the reworked main, at about the same size as in run 9 (+7.0 against +7.3). Its cost is the trait part: opportunism loses most.

### Ideas for later runs
- **Detector at 11–12 letters on top of Joiner 9** (core ACAACAA or ACAACAAC), if the mutations test allows. 10 letters overshot by 20 points; a smaller cut might lift it from 43% to about 50%.
- **Lift the Cleaver** (42–45% on every branch, now the lowest share). Its recipe (10 letters) is no dearer than Membrane's, so the gap is taste or payoff, not price. A segment-side lever: a longer reach (`hitR` 13 → 16) or a shorter rest, paired with something for caution (run 7 found that helping cutters costs caution).
- **Traits on Joiner 9**: opportunism drops to 5.8 once the cheap Joiner is gone. The Detector's `likedBy` includes opportunism but its fragment-finding is only useful with a Joiner; a cheaper Detector didn't help them. Look at what else opportunists build.
- The Self-cutter is still unused (0.3–0.6%). Its job is a design call for Moss (see the summary).

## 2026-11-30 — run 11 (scheduled)

**Baseline (main @ 602b378, world 0.7, seeds 1000–1079): index 77.9** (traits 0.19, homes 0.26, segments 0.29, one-use 0.25). Main changed since run 10 (terrain back to the pre-29 Nov defaults, environment effects), so this is a new baseline. The Joiner 9-letter change is still not on main.

- Winner / median 20.6 / 11.8, ties for first 10%.
- Core shares: Joiner 65%, Membrane 50%, Detector 50%, Cleaver 46%. Joiner is still the most common first segment (34%); 5.3 joins per round.
- Repairer used by 22% of bots, Self-cutter 0.4%: the one-use part is all Self-cutter.
- Traits are the tightest yet (0.19): greed and patience lead (5.3), caution trails (5.8).
- Homes: ice is now the best home (11.8 average, 18% wins) against 10.0–10.3 elsewhere. Run 10 had ice last; the terrain revert flipped it.

### Improved
- None this run.

### Not improved
- **Joiner recipe 7 → 9 letters** (core GGA → GGAGA; retest of run 10's improved change on the new main). **No clear change**: 77.9 → 82.0, +4.1 (−2.4 to 9.6).
  - The segment part does what it did before: 0.29 → 0.15, Joiner 65% → 53%, first-segment Joiner 34% → 23%, joins per round 5.3 → 3.6. Homes improved too (0.26 → 0.18: ice 11.8 → 10.1).
  - But traits nearly doubled, 0.19 → 0.37. Opportunism fell 5.4 → 5.8 (wins 16% → 7%), grudge 5.5 → 5.9, aggression 5.7 → 6.1 (score 9.8 → 8.3). With a tighter baseline on traits, that cost now eats most of the gain.
  - Winner 20.6 → 18.6 (−10%), median 11.8 → 10.4 (−12%), inside the limits. `npm test` passes.
  <details><summary>diff</summary>

  ```diff
  -  {fn:'Joiner', core:'GGA', body:'jaws',
  +  {fn:'Joiner', core:'GGAGA', body:'jaws',
  ```
  </details>
- **Detector recipe 13 → 11 letters** (core ACAACAACA → ACAACAA), on top of Joiner 9 (run 10's idea: a smaller cut than the 10-letter one that overshot). **No clear change**: +1.9 (−4.1 to 7.6) against main, −2.2 (−8.3 to 4.8) against Joiner 9 alone; index 79.8.
  - Still overshoots: Detector 51% → 59%, first segment 29% → 38%, which makes it the new over-built kind (segments 0.15 → 0.22). Joiner unchanged at 53%.
  - Traits 0.37 (no help for opportunism, which recovered a little, 5.8 → 5.4, but caution fell 5.3 → 5.8). Homes 0.14. Winner / median 18.7 / 11.1. `npm test` passes.
- **Cleaver strike reach 13 → 16 px** (`hitR`), on top of Joiner 9 (run 10's idea to lift the Cleaver). **No clear change**: +4.9 (−0.3 to 9.7) against main, +0.9 (−5.0 to 7.2) against Joiner 9 alone; index 82.9, the highest this run.
  - Segments are the most even ever (0.08): Cleaver 45% → 49%, Membrane 53%, Joiner 52%, Detector 50%. But cuts made per aggressive bot didn't rise (1.4 → 1.3), so the extra reach mostly just makes more bots keep a Cleaver, not cut more.
  - Traits 0.40 (caution 5.3 → 6.0 on Joiner 9 alone: run 7's pattern, helping cutters costs caution) and homes 0.30 (ice 9.1 now trails, chimneys 10.6). Ties for first doubled to 21%, a warning sign (idea 7 in IDEAS.md). Winner / median 18.3 / 10.7. `npm test` passes.

### Notes
- No bot bugs seen. No deaths, no stuck time in any run. Each 80-round run took about 7 minutes, two side by side.
- Joiner 9 is no longer a clear win on this main: the segment and home gains hold, the trait cost grows. Every run on Joiner 9 has opportunism, grudge and aggression losing, so the next step is something that gives cutters and opportunists a reason to score without a cheap Joiner.
- The `add_repo` tool wasn't available to this run; the repo was already cloned in the session, and the log push used it.

### Ideas for later runs
- **Cleaver reach 16 on Joiner 9 plus something for caution** (a Membrane change, or Detector warning of nearby active Cleavers), since reach alone evened the segments (0.08) but hurt caution.
- **Joiner 8 letters** (core GGAG, if the cores stay distinct): half the cost step, to keep some of opportunism's cheap build while cutting the Joiner's lead.
- **Ties for first** went 10% → 21% with the longer reach: check whether winners hold every core kind, and whether scoring caps out.
- Self-cutter still unused (0.4–0.7%); still a design call for Moss.
