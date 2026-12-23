"use client";

import { useState } from "react";
import { deletePlan } from "./actions.ts";

/** Deleting cannot be undone, so it takes a second click. */
export function DeletePlan({ id, name }: { id: string; name: string }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" className="button" aria-label={`Delete ${name}`} onClick={() => setAsking(true)}>
        Delete
      </button>
    );
  }
  return (
    <form action={deletePlan.bind(null, id)} className="flex gap-2">
      <button className="button border-red-side text-red-side" aria-label={`Delete ${name} for good`}>
        Delete for good
      </button>
      <button type="button" className="button" autoFocus onClick={() => setAsking(false)}>
        Keep
      </button>
    </form>
  );
}
