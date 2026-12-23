// Saved draft plans, in their own SQLite file.

import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";
import { PLANS_PATH } from "../config.ts";
import { MAX_NAME_LENGTH, parsePlan, type DraftPlan } from "../draft/plan.ts";

export interface SavedPlan {
  id: string;
  plan: DraftPlan;
  /** Goes up with every save. A save must name the revision it is based on. */
  revision: number;
  updatedAt: Date;
}

interface Row {
  id: string;
  body: string;
  revision: number;
  updated_at: string;
}

const fromRow = (row: Row): SavedPlan => ({
  id: row.id,
  plan: parsePlan(JSON.parse(row.body)),
  revision: row.revision,
  updatedAt: new Date(row.updated_at),
});

export function planStore(path: string = PLANS_PATH) {
  function open<T>(run: (db: Database.Database) => T): T {
    mkdirSync(dirname(path), { recursive: true });
    const db = new Database(path);
    try {
      db.exec(`CREATE TABLE IF NOT EXISTS plans (
        id         TEXT PRIMARY KEY,
        body       TEXT NOT NULL,     -- DraftPlan as JSON
        revision   INTEGER NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT`);
      return run(db);
    } finally {
      db.close();
    }
  }
  const now = (): string => new Date().toISOString();

  const store = {
    list: (): SavedPlan[] =>
      open((db) => db.prepare<[], Row>("SELECT * FROM plans ORDER BY updated_at DESC").all()).map(fromRow),

    load(id: string): SavedPlan | null {
      const row = open((db) => db.prepare<[string], Row>("SELECT * FROM plans WHERE id = ?").get(id));
      return row ? fromRow(row) : null;
    },

    create(plan: DraftPlan): string {
      const id = randomUUID();
      open((db) => db.prepare("INSERT INTO plans VALUES (?, ?, 1, ?)").run(id, JSON.stringify(plan), now()));
      return id;
    },

    /** Returns the new revision, or null if the plan was changed or deleted since `revision`. */
    save(id: string, plan: DraftPlan, revision: number): number | null {
      const { changes } = open((db) =>
        db
          .prepare("UPDATE plans SET body = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND revision = ?")
          .run(JSON.stringify(plan), now(), id, revision),
      );
      return changes === 1 ? revision + 1 : null;
    },

    /** Returns the ID of the copy, or null if the plan no longer exists. */
    duplicate(id: string): string | null {
      const original = store.load(id);
      if (!original) return null;
      const suffix = " (copy)";
      const name = original.plan.name.slice(0, MAX_NAME_LENGTH - suffix.length) + suffix;
      return store.create({ ...original.plan, name });
    },

    remove(id: string): void {
      open((db) => db.prepare("DELETE FROM plans WHERE id = ?").run(id));
    },
  };
  return store;
}

export const plans = planStore();
