// Fearless draft rules: which champions a team can no longer use in a series.

/**
 * - "full": a champion picked by either team is gone for both teams for the rest of the series.
 * - "team": a team cannot pick a champion it has already picked in the series.
 * - "none": every game starts from the full champion pool.
 *
 * Bans never carry over between games under any rule.
 */
export type FearlessRule = "full" | "team" | "none";

/** Champions picked by each team in one game, keyed by team ID. */
export type GamePicks = ReadonlyMap<string, ReadonlyArray<string>>;

/**
 * Champions a team cannot pick in the next game because of earlier games in the series.
 * Under full Fearless these are also pointless to ban, since nobody can pick them.
 */
export function lockedChampions(
  rule: FearlessRule,
  earlierGames: ReadonlyArray<GamePicks>,
  teamId: string,
): Set<string> {
  const locked = new Set<string>();
  if (rule === "none") return locked;
  for (const game of earlierGames) {
    for (const [pickingTeamId, champions] of game) {
      if (rule === "full" || pickingTeamId === teamId) {
        for (const champion of champions) locked.add(champion);
      }
    }
  }
  return locked;
}

/**
 * Works out which rule a played series followed, from its picks in game order.
 * Returns null for fewer than two drafted games, where the rule cannot be seen.
 *
 * A short series with no repeated champion is reported as "full" even though the teams might
 * simply not have repeated a pick; the corpus shows no series under any other rule.
 */
export function detectFearlessRule(games: ReadonlyArray<GamePicks>): FearlessRule | null {
  if (games.length < 2) return null;
  let opponentRepeat = false;
  const pickedBy = new Map<string, Set<string>>();
  for (const game of games) {
    for (const [teamId, champions] of game) {
      for (const champion of champions) {
        for (const [earlierTeamId, earlier] of pickedBy) {
          if (!earlier.has(champion)) continue;
          if (earlierTeamId === teamId) return "none";
          opponentRepeat = true;
        }
      }
    }
    for (const [teamId, champions] of game) {
      let set = pickedBy.get(teamId);
      if (!set) pickedBy.set(teamId, (set = new Set()));
      for (const champion of champions) set.add(champion);
    }
  }
  return opponentRepeat ? "team" : "full";
}
