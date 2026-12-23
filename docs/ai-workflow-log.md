# AI and JetBrains workflow log

A running record of where AI agents and JetBrains tools sped up or unblocked the build, with
concrete examples. Every agent session below ran in JetBrains Air inside WebStorm. Newest entries at the bottom. Entries state what was actually done and measured.

## 2026-12-23: M0 groundwork, data inspection before any code

Tool: Claude coding agent (Claude Fable 5.2).

- **Licence rules first.** The agent read the data repo's `README.md`, `AGENTS.md` and `LICENSE.md`
  before touching anything, then made the first commit a `.gitignore` change that blocks the data
  folder, `.zst`, `.jsonl`, derived databases and `.data/`, and verified each rule with
  `git check-ignore`.
- **Whole-corpus survey in 43 seconds.** Instead of sampling two files and guessing, the agent wrote
  a throwaway streaming scanner outside the repo that read all 745 LoL feeds (13 GB decompressed)
  while parsing only the lines it needed. Scratch output was deleted afterwards.
- **Findings a manual sample would have missed** (all recorded in `docs/data-notes.md`):
  - In 2026 the first-pick team is on red side in 243 of 452 games. In 2025 it was blue side every
    time. The draft board must treat side and first pick as separate choices.
  - All 569 multi-game series were played under full Fearless: no champion is ever picked twice in a
    series by either team.
  - The feed's `roles` field is always empty. The agent found two usable signals (2026 role quest
    items and early level-up positions), built an inference, and measured it at 99.9% per game and
    100% after a per-player majority vote.
  - Missed bans leave no gap in `sequenceNumber`, so draft slots have to be aligned to the standard
    order rather than read off the sequence number.
  - The last event flagged `includesFullState` has no `seriesState`, which breaks the naive "take the
    last full state" approach.
- **Honest limits surfaced early.** Game 4 and Game 5 samples per opponent are a handful of games, so
  the Fearless shift view will pool Games 3 to 5 and flag low samples.

## 2026-12-23: M1 ingest, from the data notes to a verified database

Tool: Claude coding agent (Claude Fable 5.2).

- **Notes to working ingest in one session.** The agent read `docs/data-notes.md`, scaffolded the
  TypeScript project and wrote the streaming ingest (`npm run ingest`, 745 feeds in 57 s) plus the
  draft order and Fearless rule modules with 21 unit tests on synthetic data.
- **Verified against the survey instead of trusted.** After the first run the agent re-derived the
  figures in the data notes from the database. Two numbers were off by two, which led to two
  recording quirks the survey had counted but not explained: two complete drafts with neighbouring
  actions swapped, and five team-games with a sixth "active" player who has no champion. Both are
  now handled and documented, and every figure matches.
- **A crash diagnosed in minutes.** The first ingest ended in a segmentation fault. The agent
  reproduced it in a five-line script, showed that `better-sqlite3` 13.2.0 crashes on Node 22.12
  when opening any database, and pinned version 12.
- **A wrong flag caught by a spot check.** The first definition of a "decided" series used the score,
  but series `2810218` has a 2-1 score with one game in the feed. The flag became `complete`: the
  games present must account for the score.

## 2026-12-23: M2 draft board, from an empty app to a tested board

Tool: Claude coding agent (Claude Opus 5.6) in a JetBrains Air session in WebStorm.

- **Rules first, screen second.** The agent wrote the plan model, availability rules and undo history
  as pure functions with unit tests before any interface, so the board only displays what the tested
  code decides. The suite grew from 21 to 52 tests.
- **The data shaped the model.** Side and first pick change independently in 2026, so plans store
  champions per team instead of per draft slot. Swapping first pick moves the turns, not the champions.
- **Tested by using it.** The agent drove the app in a real browser: a full Game 1 typed on the
  keyboard, locks in Game 2, a conflict created by editing Game 1 afterwards, two tabs on one plan,
  and a save with the server stopped.
- **Problems found that way and fixed:** a Bo5 printed on two pages (found by printing to PDF and
  counting pages, then checked again with the longest champion names); a reopened plan always started
  at Game 1; tile labels cut off the team name.
- **Protection against lost work.** A tab holding an old version of a plan cannot overwrite a newer
  one, and a failed save keeps the change on screen with a retry button.

## 2026-12-23: M3 opponent scouting beside the board

Tool: Claude coding agent (Claude Opus 5.6) in a JetBrains Air session in WebStorm.

- **Looked at the sample sizes before designing the screen.** Most opponents have 13 to 21 games per
  column this season and some have 4, so each column carries its own game count and low-sample flag,
  and win percentages only appear from 10 games up.
- **Checked against a second calculation.** The panel counts in the browser with tested functions. The
  agent wrote separate SQL for LYON's 2026 season and compared the leading rows of picks, bans, first
  picks, bans aimed at Cloud9 Kia and two player pools: no differences.
- **Useful while drafting.** The panel shares the board's rules, so a champion that is gone is struck
  through there too, and one click drafts a scouted champion. Switching opponent takes about 0.12 s in
  the production build.

## 2026-12-23: M4 pool pressure and late games

Tool: Claude coding agent (Claude Opus 5.6) in a JetBrains Air session in WebStorm.

- **Tested the definition before building on it.** The agent proposed "at least 3 games" for a comfort
  pick and the developer approved it. It was then checked on 35 starters from seven teams: it separates
  deep pools (11 champions) from shallow ones (3 to 6), and two players had too few games for any
  answer.
- **Made the assumption visible.** A plan rarely says what the opponent will pick, so the view assumes
  one comfort pick used per unplanned game and says so on screen.
- **Checked against a second calculation.** Separate SQL gave the same comfort pools and ban ranking
  for LYON's 2026 lineup, and the same leading late-game picks.
- **Fixed after looking at it in the browser.** Players with too few games first showed "0 left", which
  reads as "out of champions". They now show a dash.

## 2026-12-23: M5 recommendations with evidence

Tool: Claude coding agent (Claude Opus 5.6) in a JetBrains Air session in WebStorm.

- **A misleading number caught before it was built in.** The agent first measured how often a champion
  was available at all. LYON picked Rumble in 6 of 20 Game 2s, which looks occasional, but it was open
  in only 7 of them. All rates in the advice are now out of open games.
- **Rules, not generated text.** The app contains no language model. The agent wrote the rules and their
  sentences as pure functions with 14 unit tests, so every suggestion can be traced to its games.
- **Checked against a second calculation.** Separate SQL gave the same rates and win counts for LYON's
  leading bans, the bans to expect against Cloud9 Kia and Cloud9 Kia's own champion pools.
- **Fixed after looking at it in the browser.** Tab names were cut off on a 1366 pixel wide screen, and
  our own players were judged on the opponent's patch range, which ignored recent games when the
  opponent had stopped playing earlier.

## 2026-12-23: Methodology and demo script

Tool: Claude coding agent (Claude Opus 5.6) in a JetBrains Air session in WebStorm.

- **The demo story was tested, not imagined.** The agent ran candidate plans through the app's own rules
  before writing the script. Three picks from the Cloud9 Kia top laner's own pool, one per game, are
  enough to leave the opposing top laner without a comfort pick in Game 4.
- **Rehearsed in the running app.** Clicking through the script showed that hovering previews nothing
  useful while an opponent's slot is selected, so the script now says which slot to click first.
