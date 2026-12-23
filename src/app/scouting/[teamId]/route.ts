import { getScouting } from "../../../server/corpus.ts";

/** Games and players of one team, for the scouting panel. */
export async function GET(_request: Request, { params }: RouteContext<"/scouting/[teamId]">): Promise<Response> {
  const scouting = getScouting((await params).teamId);
  return scouting ? Response.json(scouting) : new Response("Team not found", { status: 404 });
}
