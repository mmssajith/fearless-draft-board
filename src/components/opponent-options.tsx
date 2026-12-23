import type { Team } from "../server/corpus.ts";

/** The options of an opponent select, grouped by league in the order given. */
export function OpponentOptions({ opponents }: { opponents: ReadonlyArray<Team> }) {
  return [...Map.groupBy(opponents, (t) => t.league)].map(([league, teams]) => (
    <optgroup key={league} label={league}>
      {teams.map((team) => (
        <option key={team.id} value={team.id}>
          {team.name}
        </option>
      ))}
    </optgroup>
  ));
}
