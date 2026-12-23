import { resolve } from "node:path";

/** Ingest output. `.data/` is gitignored: nothing built from the data may be committed. */
export const DB_PATH = resolve(".data/draft.sqlite");

/** Saved draft plans. A separate file, because the ingest replaces the database above. */
export const PLANS_PATH = resolve(".data/plans.sqlite");

/** The team the plans are made for: Cloud9 Kia. */
export const OUR_TEAM_ID = "47351";
