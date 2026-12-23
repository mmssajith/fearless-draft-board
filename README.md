# fearless-draft-board
Fearless Draft board and opponent draft scouting for League of Legends coaches. Built for the Cloud9 x JetBrains Sky's The Limit Hackathon 2026.

Coaches prepare drafts in spreadsheets, which know neither the Fearless rules nor the opponent. This app
puts both on one screen: a board that plans the whole series, and next to it what the opponent tends to
do, which of their players runs out of champions first, and what to ban and pick because of it.

![The draft board in Game 3 of a best of five against LYON. The Pressure panel shows that LYON's top laner has no comfort pick left in Game 4.](docs/screenshots/board-pressure.png)

*An example plan. LYON's top laner has six comfort picks. Cloud9 takes three of them in Games 1 to 3
(Gnar, K'Sante, Renekton), LYON uses the other three, and none is left in Game 4.*

## Setup

Needs Node 22.12 or newer.

1. Clone the hackathon data repository **next to** this project, not inside it:
   `../stl-hackathon-2026-grid-starter`. Set `STL_DATA_DIR` if it lives somewhere else.
2. `npm install`
3. `npm run ingest` builds `.data/draft.sqlite` from the League of Legends feeds (about one minute).
4. `npm run dev`, then open <http://localhost:3000>. The app only listens on your own machine.

The data is licensed: neither the data nor anything built from it may be committed or uploaded.
`.data/` is gitignored. See [docs/data-notes.md](docs/data-notes.md) for the fields used, the checks
made and the caveats.

## The draft board

- **Plan a whole series.** Pick an opponent and a Bo1, Bo3 or Bo5. All games stay visible in the strip
  at the top, with both teams' picks.
- **Fearless is applied for you.** A champion picked earlier in the series is greyed out with the game
  and team that used it. Full Fearless is the default; per-team and off are one click away.
- **Side and first pick are separate**, as they are in 2026 drafts. Changing either keeps every
  champion with its team.
- **Fast entry.** Type part of a name and press Enter, or click a tile. Filter by role. Click any ban
  or pick to change it. Ctrl+Z and Ctrl+Y undo and redo.
- **Changes ripple forward.** If you edit Game 1 so that a Game 3 pick is no longer possible, Game 3
  shows which pick and why.
- **Scenarios.** Plans save as you work. Name them, duplicate them, export them as JSON or print the
  series on one landscape page.

![The print view: all five games of the series on one page.](docs/screenshots/print-view.png)

Plans are stored in `.data/plans.sqlite`, separate from the match data, so `npm run ingest` never
touches them.

## Opponent scouting

The panel beside the board shows what the opponent tends to do. Click any champion in it to put that
champion in the current draft slot; champions the draft has already used are struck through.

- **Advice:** what to ban, what to pick and which bans to expect in the game you are drafting, as short
  sentences such as "Picked in 10 of 17 games where it was open, won 8 of 10 (80%)". Fixed rules write
  them, so the same plan always gives the same advice. "Add ban" and "Add pick" put the champion in
  the right team's next free slot.
- **Pressure:** how many comfort picks each opposing player has left in every game of your plan, who
  runs out first, and which bans take the most away. Point at any champion to see what drafting it
  would change. A comfort pick is a champion the player has at least 3 games on in the chosen patches.
- **Late** (games): what they pick and ban more in Games 3 to 5 than in Games 1 and 2, and what each
  player falls back to.
- **Picks and Bans:** how many games each champion appears in, with columns for Game 1, Game 2 and
  Games 3 to 5.
- **Bans aimed at one team:** bans the opponent makes more often against Cloud9 Kia, or any other team
  you choose, than against everyone else.
- **First picks** (under Picks): what they open with when they pick first, and their first two picks
  when they pick second.
- **Players:** the champion pool of each player in the latest lineup, with games won and played.

Filter by side, pick order and patch range; the current season is the default. Advice and Pressure
only use the patch range and take the rest from your plan. Every number states its games, dates and
patches. Samples under 10 games are flagged, and win percentages are only shown from
10 games up; below that you see games won out of games played.

**Advice** before the first ban of Game 1:

![The Advice panel suggests banning Rumble, Xin Zhao and Nocturne, each with its games, dates and patches.](docs/screenshots/advice.png)

**Late**, Games 3 to 5 compared with Games 1 and 2:

![The Late panel lists the champions LYON picks more often in Games 3 to 5.](docs/screenshots/late-games.png)

## Methodology

The tool answers two questions for a coach preparing a League of Legends series.

**What does this opponent repeat?** Every pick and ban of the 2025 and 2026 series in the data set is
placed on the standard 20-step draft order, then counted by game number, side, pick order and patch.
Under Fearless a raw count misleads, because a champion used in Game 1 cannot return in Game 2. The
advice therefore counts only the games in which a champion was open: not banned, not taken by the other
team and not used earlier in the series.

**How does their draft change in Games 3, 4 and 5?** The Late tab looks back and compares those games
with Games 1 and 2. The Pressure tab looks forward: it takes each player's comfort picks, removes what
your plan and the Fearless rule use up, and shows who runs out and when.

What keeps the answers honest:

- **Evidence next to every number.** Each shows its games, dates and patches. Fewer than 10 games are
  flagged, and the advice widens to more games instead of relying on a handful.
- **Fixed rules, no language model in the app.** The same plan always gives the same advice, and each
  sentence can be traced to the games behind it.
- **Stated limits.** Comfort is the number of games played, not skill. Matchups, team compositions and
  the chance of winning are not modelled. Games 3 to 5 are counted together because single teams have
  few Games 4 and 5.

The leading results for one opponent were recalculated with separate SQL queries at each step and
matched. Exact definitions are in [docs/data-notes.md](docs/data-notes.md).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Run the app in development mode |
| `npm run build`, `npm start` | Build and run the production version |
| `npm run ingest` | Rebuild the local database and check it against `meta/games.csv` |
| `npm test` | Unit tests (draft order, Fearless rules, plans, undo history, plan storage, scouting statistics, advice, role inference) |
| `npm run typecheck` | TypeScript check |

## Layout

- `src/draft/`: draft order, Fearless rules, draft plans and undo history; pure functions, no I/O
- `src/scouting/`: draft tendencies, champion pools, pool pressure and advice; pure functions, run in the browser
- `src/server/`: queries on the match database and the store for saved plans
- `src/app/`, `src/components/`: the Next.js app
- `src/ingest/`: feed reader, role inference and database writer
- `docs/`: data notes, the AI workflow log and the demo script

## Built with JetBrains tools

- **WebStorm** is the IDE for this project. Its shareable settings are in `.idea/`.
- **Air** runs the AI coding agent sessions inside WebStorm. The data survey, the ingest, the draft
  board, the scouting panel and the advice were each built in an Air session.

[docs/ai-workflow-log.md](docs/ai-workflow-log.md) records what those sessions did, with examples.

## Legal

Fearless Draft Board isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot
Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and
all associated properties are trademarks or registered trademarks of Riot Games, Inc.

The code is under the [MIT License](LICENSE). The match data is not part of this repository and has
its own licence.
