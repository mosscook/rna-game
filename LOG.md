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
