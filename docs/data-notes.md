# Data notes

What the Fearless Draft Board reads from the hackathon data, the exact fields it uses, and what was
checked before relying on them.

- Source: `cloud9esports/stl-hackathon-2026-grid-starter` at commit `af23558`, cloned next to this
  project and referenced through `STL_DATA_DIR` (default `../stl-hackathon-2026-grid-starter`).
- Scope: League of Legends only (`lol/` and the `lol` rows of `meta/`).
- Method: the data repo's `README.md`, `AGENTS.md` and `LICENSE.md` were read first. One Bo5 feed was
  inspected cheaply (first three envelopes, the draft events, the last envelope, the last full state).
  Then every LoL feed was streamed once (745 files, 13.06 GB decompressed, 43 s) keeping only draft
  actions, the last full state and early level-up positions. Nothing was decompressed to disk and no
  data or extract was written inside this repository.
- This file contains field names and aggregate counts only, no match data.

## Licence rules that shape the build

- Never commit the data or anything built from it. Ingest output goes to `.data/` (gitignored).
- Never upload the data or derived datasets anywhere. The app runs locally and reads a local clone.
- Check `git diff --cached --name-only` before every commit. No `git add -A`.

## Files used

| File | Used for |
|---|---|
| `lol/series.csv` | Series index: `series_id`, `event`, `stage`, `scheduled_start`, `teams`, `file` |
| `meta/teams.csv` | `team_id`, `name`, `other_names` (join on `title = lol`) |
| `meta/players.csv` | `player_id`, `name`, `latest_team_id` |
| `meta/characters.csv` | `character_id`, `name`, `games_played` |
| `meta/games.csv` | Cross-check of feed-derived games (see "Consistency checks") |
| `meta/rosters.csv` | Cross-check of feed-derived rosters |
| `lol/events_{seriesId}_grid.jsonl.zst` | Draft actions, pick order, bans, series format, roles, first objectives |

None of the CSV files contain quoted fields today, but the ingest uses a real CSV parser anyway.
All IDs are strings. Team identity always uses `team_id`, never the name. Cloud9's LoL team is
`team_id = 47351` ("Cloud9 Kia").

Corpus size: 745 series, 1,741 games, 44 teams with valid finished games, 155 champions in
`characters.csv`, patches 15.1 to 15.18 (2025) and 16.1 to 16.17 (2026), dates 2025-01-15 to 2026-10-12.

## Feed structure (verified)

Envelope keys: `id`, `correlationId`, `occurredAt`, `seriesId`, `sequenceNumber`, `events[]`.
Event keys: `id`, `type`, `actor`, `action`, `target`, `seriesState`, `seriesStateDelta`,
`includesFullState`.

- `sequenceNumber` increases within a session but has gaps (one file: 3,907 lines, last number 4,789).
- A session starts with an event of `type = grid-started-feed` and ends with `grid-ended-feed`.
  Both have `includesFullState: true` but **no `seriesState` key**. The last usable full state is
  therefore the last event with `includesFullState === true` **and** a `seriesState`. In all 745
  files that event is `tournament-ended-series`.
- The string `grid-started-feed` also appears inside `target.state.supportedEventTypes` of the
  `grid-ended-feed` event, so sessions must be detected from the parsed event `type`, not from a
  substring match.

### Final full state: fields used

`seriesState`:

| Field | Notes |
|---|---|
| `id` | Series ID |
| `format` | `best-of-1` (173 series), `best-of-3` (440), `best-of-5` (133) |
| `valid`, `finished`, `startedAt` | `valid` is GRID's flag, same as `session_valid` in `meta/games.csv` |
| `teams[].id / name / score / won` | Series score |
| `games[]` | Only games actually played. Rolled-back games are already removed. |
| `draftActions` | Always empty at series level. The draft lives on each game. |

`seriesState.games[]`:

| Field | Notes |
|---|---|
| `id`, `sequenceNumber` | Game ID and game number (1 to 5) |
| `started`, `finished`, `startedAt` | |
| `titleVersion.name` | Patch, for example `16.17` |
| `clock.currentSeconds` | Game length |
| `teams[].id / name / side / won / score` | `side` is `blue` or `red`; `score` is kills |
| `teams[].objectives[].type / completedFirst` | First dragon, herald, void grubs, tower, baron (stretch goal) |
| `teams[].players[].id / name / participationStatus` | 12 player rows are `inactive` (17 team-games list six players). Only `active` players are used. Names can carry trailing spaces and are trimmed. |
| `teams[].players[].character.id / name` | Champion played |
| `teams[].players[].unitKills[]` (`unitName`: `minion`, `neutralMinion`) | Role inference |
| `teams[].players[].inventory.items[].name` | Role inference (2026 role quest items) |
| `teams[].players[].roles` | **Always empty** (0 of 17,427 player rows). Roles must be inferred. |
| `draftActions[]` | See below |

`games[].draftActions[]`:

| Field | Notes |
|---|---|
| `id` | `draft-action-1` to `draft-action-20` |
| `sequenceNumber` | 1-based, always contiguous within a game (0 exceptions in 1,741 games) |
| `type` | `pick` or `ban` |
| `drafter.id`, `drafter.type` | Team ID; type is always `team` |
| `draftable.id`, `draftable.name`, `draftable.type` | Champion; type is always `character` |

The same information arrives live as `team-banned-character` and `team-picked-character` events
(`actor` = team with `state.side`, `target` = character with `state.name`). The ingest reads the final
`draftActions` instead, because dozens of series contain `team-!picked-character` and
`team-!banned-character` reversals (draft restarts). The final state already has them applied: every
checked game with reversals ends with a clean 20-action draft and no duplicate champion.

### Level-up events: fields used (role inference only)

`player-completed-increaseLevel`: `actor.id` (player), `actor.state.game.position.{x,y}`,
`target.state.completionCount`, `seriesState.games[0].id`. Only the first five level-ups per player
per game are read. Map bounds are x 0 to 15000 and y -300 to 14700, so `y - x` separates top lane
(positive), mid (near zero) and bot lane (negative).

## Draft order (confirmed against the data)

With A = the team that makes the first pick and B = the other team, 1,721 of 1,741 games follow
exactly this 20-step order:

```
Ban phase 1:   A B A B A B
Pick phase 1:  A B B A A B
Ban phase 2:   B A B A
Pick phase 2:  B A A B
```

Findings that change the design:

1. **First pick is not tied to blue side in 2026.** In 2025 team A was on blue side in all 1,284
   games. In 2026 team A was on red side in 243 games and on blue side in 209. The board therefore
   takes "side" and "first pick" as two separate inputs, and scouting splits by both.
2. **Missed bans leave no placeholder.** 13 games have 18 or 19 actions (always 10 picks, one or two
   bans missing) and `sequenceNumber` stays contiguous. The slot of each action is found by aligning
   the actions to the 20-step template, with team A identified from the first pick, not the first ban.
3. Five games have no usable draft (four with 0 actions, one with a single action in an invalid
   session). They are stored without draft rows and excluded from draft statistics.
4. **Two complete drafts are recorded with two neighbouring actions swapped** (`2754353` game 2:
   a phase 2 ban before the last phase 1 pick; `2901037` game 3: the first two bans). In a complete
   draft (five bans and five picks per team) a team's k-th ban or pick is therefore placed on that
   team's k-th ban or pick step, whatever the recorded order. Recorded order is only used for the
   13 drafts with a missing ban, where it is the only evidence of which ban was missed.

## Fearless rule actually played

For every series with at least two drafted games (569 series), picks were compared across games:

- a team picking a champion it had already picked in the series: 0 cases
- a team picking a champion the opponent had already picked in the series: 0 cases
- a ban spent on a champion already picked in the series: 0 cases

Every multi-game series in the corpus, in every league and both seasons, was played under **full
Fearless** (a champion picked by either team is gone for the rest of the series; bans do not carry
over). The rules engine still supports per-team Fearless and no Fearless, and the ingest stores the
detected rule per series, but the data never shows the other two.

## Roles

The feed has no role field. Roles are derived in this order:

1. **2026 role quest items.** Final inventories contain `Top Lane Quest Reward` (or `Unleashed
   Teleport (Top Lane Quest Reward)`), `Jungle Quest Reward`, `Mid Lane Quest Reward` and `Support
   Quest Reward`. The fifth player is bot. Available for 2026 games only.
2. **Per-game inference**: jungle = most `neutralMinion` kills; support = lowest farm among the other
   four; top, mid and bot = the remaining three ordered by mean `y - x` of their early level-up
   positions.
3. **Player majority vote**: a player's primary role is the most frequent per-game result.

Check against the quest items (1,236 player-games with ground truth): per-game inference 99.9%
correct, majority vote 100%. In 2025 the per-game result agrees with the player's majority role only
86% of the time, because lane swaps were common early in that season. The stored role for a
player-game is therefore: quest item if present, else the player's majority role when the five
majority roles on the team are distinct (all but 22 of 3,473 team-games), else the per-game result.
A champion's roles (for the board's role filter) are the roles that make up at least 5% of its counted
games, which drops one-off picks (50 of 262 champion and role pairs).

## Caveats and how each is handled

| Caveat | Count | Handling |
|---|---|---|
| Series ending `valid: false` | 18 series, 42 finished games | Stored and flagged; excluded from every statistic. Most look complete, so this is deliberately conservative. None involve Cloud9 Kia. |
| Two feed sessions in one file | 1 LoL file (`2885343`) | Sessions are processed separately. Session 1 holds the 2-0 result; session 2 is an invalid fragment and is dropped. |
| Rolled-back game start | 1 series (`2877305`) | The final state lists only the replayed game. No event replay needed. |
| Unfinished games | 2 | Excluded. |
| Valid series missing a game | 1 (`2810218`, Bo3 with one game) | Games present are used; the series is not used for series-level results. |
| Champion banned but never picked | 1 (`Graves`) | Champion table is built from `characters.csv` plus every champion seen in a draft. |
| Team renames | several | Join on `team_id`; show the most recent name. |
| Sixth "active" player with an empty champion | 5 team-games | A player row needs `participationStatus = active` and a non-empty `character.id`. |
| Broken rosters (4 and 6 players) | 1 game (`2782482` game 2, invalid series) | Stored without roles; not counted anyway. |

## Consistency checks

Feed-derived games compared with `meta/games.csv` for all 1,741 LoL games: 0 missing, 0 winner
differences, 0 patch differences, 0 side differences. The feed is the single source for the database;
the meta tables supply names and act as a check during ingest.

## Sample sizes to expect

Full Fearless plus short series means late games are rare. Valid finished games:

| Team | Series | Games | G1 | G2 | G3 | G4 | G5 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Cloud9 Kia | 53 | 142 | 53 | 45 | 28 | 10 | 6 |
| Team Liquid Alienware | 46 | 113 | 46 | 37 | 23 | 6 | 1 |
| FlyQuest | 44 | 113 | 44 | 36 | 23 | 7 | 3 |
| Shopify Rebellion | 38 | 93 | 38 | 31 | 18 | 4 | 2 |
| LYON | 37 | 94 | 37 | 30 | 19 | 7 | 1 |
| Disguised | 35 | 85 | 35 | 28 | 16 | 4 | 2 |
| Dignitas | 31 | 66 | 31 | 23 | 10 | 2 | 0 |
| Sentinels | 15 | 43 | 15 | 15 | 10 | 2 | 1 |

Across all 44 teams the median is 19 games in Games 3 to 5 and 4 games in Games 4 and 5 combined.
Game 1 and Game 3 tendencies are well supported. Game 4 and Game 5 statistics for a single opponent
rest on a handful of games, so the "Fearless shift" view pools Games 3 to 5, always prints the
sample size, and flags anything below the low-sample threshold. Rosters also change inside a season
(Cloud9 Kia used seven players in 2026), so player pools are keyed by player, not by team and role.

## Ingest design that follows from this

- One streaming pass per file. Lines are scanned as raw bytes and parsed only when they contain a
  level-up event or a full state, so the whole corpus ingests in well under two minutes.
- Decompression: Node's built-in `zlib.createZstdDecompress` when the runtime has it (Node 22.15 or
  newer), otherwise the `zstd-napi` package. The development machine runs Node 22.12, which does
  not have the built-in decoder.
- Output: `.data/draft.sqlite` with series, games, game teams (side, first pick, result), draft
  actions (slot, phase, type, team, champion), rosters with roles, champions, teams and players.

## Ingest as built

`npm run ingest` reads all 745 feeds and writes the database in about 57 s on the development
machine, then compares every game with `meta/games.csv` and fails on any difference (currently 0).

The database holds one session per series, so it has 745 series and 1,740 games. The survey figures
above (746 sessions, 1,741 games, 18 invalid) count the dropped second session of `2885343`
separately. Everything else was re-derived from the database and matches this file: 1,736 drafted
games (1,721 with 20 actions, 13 short), first pick by season and side (1,284 / 209 / 243), 569 full
Fearless series, 1,697 counted games, 156 champions, the Cloud9 Kia row of the sample size table.

Flags for queries: `games.counted` (valid series and finished game) gates every statistic,
`games.has_draft` gates draft statistics, and `series.complete` (the games present account for the
final score) gates series-level results; only `2810218` is valid but not complete.

Role sources stored: quest items for 239 team-games (all four items present), player majority for
3,227, single-game inference for 10.

`better-sqlite3` is pinned to major version 12: version 13.2.0 crashes with a segmentation fault
when opening a database on Node 22.12.

## Definitions used by the scouting panel

- **Games counted:** valid series, finished games with a recorded draft. Player pools also include the
  few finished games without a draft.
- **Default range:** the season of the team's latest patch. LYON shows why: four of the five players in
  its 2026 lineup were not on its 2025 roster.
- **Low sample:** fewer than 10 games (`LOW_SAMPLE` in `src/scouting/stats.ts`). Win percentages are
  hidden below it and the count is shown instead.
- **First picks:** slot 7 when the team picks first, slots 8 and 9 when it picks second.
- **Bans aimed at a team:** made at least twice against it, and in a larger share of those games than
  of the team's other games, sorted by the difference.
- **Player pools** follow the player, so they include games for other teams. The lineup is the one from
  the team's latest counted game.
- **Known limit:** a champion already picked in a series cannot be picked again, so counts for Game 2
  onward are out of all such games, not only those where the champion was still available.

## Definitions used by the pressure and late-games views

- **Comfort pick:** a champion the player has at least 3 games on in the chosen patches
  (`COMFORT_GAMES` in `src/scouting/pressure.ts`). For the 33 starters checked with at least 20
  games this season, comfort picks cover 52 to 87% of their games (median 73%).
- **Comfort picks left in a game:** the player's comfort picks minus those locked by the Fearless rule,
  banned by either team in that game, or picked by us in that game. The opponent's own picks count from
  the next game on, because one of them may be this player's.
- **Assumption for unplanned games:** the plan does not say who plays which champion. If the opponent's
  five picks are not all planned and none is a comfort pick of the player, the player is assumed to use
  up one comfort pick in that game. The view states this.
- **Runs out first:** the earliest game in which a player has none left. If nobody runs out, the player
  with the fewest left in the last game is named instead.
- **Ban ranking:** the champion's share of the games the player has on comfort picks still available,
  added up when two players share the champion. It measures reliance, not the chance of winning.
- **Low sample:** players with fewer than 10 games show a dash, and are never named or used for bans.
- **Late games:** Games 3 to 5 against Games 1 and 2, by share of games, for champions used at least
  twice late. Some of the shift is forced, because Fearless has already removed earlier picks.

## Rules behind the advice

The rules are in `src/scouting/advice.ts`. No text is generated by a model.

- **Open:** a champion was open to a team in a game if the team used it, or if it was not picked earlier
  in the series, not banned in that game and, for a pick, not taken by the other team. Rates are out of
  open games. It matters: LYON picked Rumble in 6 of 20 Game 2s in 2026, but it was open in only 7.
- **Situation:** for bans, the same game number on the same side; then the same game number on either
  side; then all games. The first one in which the champion was open at least 10 times is used, and the
  sentence names it. Games 3 to 5 count as one game number.
- **Ban order:** the rate at which they pick the champion when open, plus its share of the comfort games
  a player still has available.
- **Pick order:** the champion's share of our player's available comfort games, plus the share it takes
  from the opponent's. Under full Fearless the second part is measured in the next game, because the
  pick stays locked.
- **Expected bans:** the rate at which they ban the champion when open, in games against us if there are
  at least 10, otherwise in all games.
- **Small samples:** in the order, a rate from fewer than 10 games is divided by 10, so 2 of 2 counts as
  2 of 10. A habit needs at least 3 occurrences to be mentioned as a reason on its own.
- **Players who already have a pick** are left out. The plan does not record who plays a pick, so it is
  credited to the player with the most games on it. That can be wrong for a champion played in two roles.
- **Our players** are judged on our own season while the patch range is left at its default.
- **Not modelled:** champion matchups, team compositions and the chance of winning. Win records are shown
  next to the advice but do not change its order.
