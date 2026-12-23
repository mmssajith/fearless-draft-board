import { resolve } from "node:path";

/** Local clone of the hackathon data repository. It must stay outside this project. */
export const DATA_DIR = resolve(process.env.STL_DATA_DIR ?? "../stl-hackathon-2026-grid-starter");

/** Ingest output. `.data/` is gitignored: nothing built from the data may be committed. */
export const DB_PATH = resolve(".data/draft.sqlite");
