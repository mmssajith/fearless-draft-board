# fearless-draft-board
Fearless Draft board and opponent draft scouting for League of Legends coaches. Built for the Cloud9 x JetBrains Sky's The Limit Hackathon 2026.

## Setup

Needs Node 22.12 or newer.

1. Clone the hackathon data repository **next to** this project, not inside it:
   `../stl-hackathon-2026-grid-starter`. Set `STL_DATA_DIR` if it lives somewhere else.
2. `npm install`
3. `npm run ingest` builds `.data/draft.sqlite` from the League of Legends feeds (about one minute).

The data is licensed: neither the data nor anything built from it may be committed or uploaded.
`.data/` is gitignored. See [docs/data-notes.md](docs/data-notes.md) for the fields used, the checks
made and the caveats.

## Commands

| Command | What it does |
|---|---|
| `npm run ingest` | Rebuild the local database and check it against `meta/games.csv` |
| `npm test` | Unit tests (draft order, Fearless rules, role inference) |
| `npm run typecheck` | TypeScript check |

## Layout

- `src/draft/`: draft order and Fearless rules, shared by the ingest and the board
- `src/ingest/`: feed reader, role inference and database writer
- `docs/`: data notes and the AI workflow log
