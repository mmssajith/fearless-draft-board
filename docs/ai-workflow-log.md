# AI and JetBrains workflow log

A running record of where AI agents and JetBrains tools sped up or unblocked the build, with
concrete examples. Newest entries at the bottom. Entries state what was actually done and measured.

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
