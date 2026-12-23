"use client";

import { useId } from "react";

/** A labelled choice between a few options, shown side by side. */
export function Segmented<T extends string | number>(props: {
  label: string;
  /** Keep the label for screen readers only. */
  hideLabel?: boolean;
  /** Less space around the options below the 2xl width, for a long row in a narrow panel. */
  tight?: boolean;
  name?: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  /** Controlled value; leave out inside a plain form and set `defaultValue`. */
  value?: T;
  defaultValue?: T;
  onChange?: (value: T) => void;
}) {
  const id = useId();
  return (
    <fieldset className="flex min-w-0 items-center gap-2">
      <legend className={props.hideLabel ? "sr-only" : "float-left text-xs text-muted"}>{props.label}</legend>
      <div className="flex min-w-0 rounded-md border border-line bg-raised p-0.5">
        {props.options.map((option) => (
          <label
            key={option.value}
            className={`${props.tight ? "px-1 2xl:px-2" : "px-2"} min-w-0 cursor-pointer truncate rounded py-1 text-sm text-muted hover:text-ink has-checked:bg-accent has-checked:font-semibold has-checked:text-ground has-focus-visible:outline-2 has-focus-visible:outline-turn`}
          >
            <input
              type="radio"
              className="sr-only"
              name={props.name ?? id}
              value={option.value}
              checked={props.value === undefined ? undefined : props.value === option.value}
              defaultChecked={props.value === undefined ? props.defaultValue === option.value : undefined}
              onChange={props.onChange && (() => props.onChange!(option.value))}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export const FORMATS = [
  { value: 1, label: "Bo1" },
  { value: 3, label: "Bo3" },
  { value: 5, label: "Bo5" },
] as const;
