import { OUR_TEAM_ID } from "../../../../config.ts";
import { activeGames, slotsOf } from "../../../../draft/plan.ts";
import { getChampions, getTeams } from "../../../../server/corpus.ts";
import { plans } from "../../../../server/plans.ts";

/** Downloads a plan as JSON, with names in place of internal IDs. */
export async function GET(_request: Request, { params }: RouteContext<"/plans/[id]/export">): Promise<Response> {
  const saved = plans.load((await params).id);
  if (!saved) return new Response("Plan not found", { status: 404 });
  const { plan } = saved;

  const championNames = new Map(getChampions().map((c) => [c.id, c.name]));
  const teamNames = new Map(getTeams().map((t) => [t.id, t.name]));
  const team = {
    us: teamNames.get(OUR_TEAM_ID) ?? "Cloud9 Kia",
    them: teamNames.get(plan.opponentId) ?? "Unknown team",
  };
  const body = {
    name: plan.name,
    team: team.us,
    opponent: team.them,
    bestOf: plan.bestOf,
    fearless: plan.fearless,
    savedAt: saved.updatedAt.toISOString(),
    games: activeGames(plan).map((game, i) => ({
      game: i + 1,
      blueSide: team[game.blueSide],
      firstPick: team[game.firstPick],
      draft: slotsOf(game).map(({ slot, type, seat, championId }) => ({
        step: slot,
        type,
        team: team[seat],
        champion: championId && (championNames.get(championId) ?? "Unknown champion"),
      })),
    })),
  };
  const fileName = plan.name.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "draft-plan";
  return new Response(JSON.stringify(body, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="${fileName}.json"`,
    },
  });
}
