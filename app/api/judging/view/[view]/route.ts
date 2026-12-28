import { db } from "@/lib/db";
import { databaseNow } from "@/lib/judging/command";
import { missing } from "@/lib/judging/errors";
import { errorResponse, snapshotResponse } from "@/lib/judging/http";
import { getJudging } from "@/lib/judging/session";
import { findView } from "@/lib/judging/snapshots";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ view: string }> },
) {
  try {
    const name = (await params).view;
    const view = findView(name);
    const judging = await getJudging();
    if (!view || !judging) throw missing("Judging isn't set up yet.");
    const { event, who } = judging;
    const now = await databaseNow(db, event);
    const search = new URL(req.url).searchParams;
    const data = await view({ reader: db, event, who, now, params: search });
    const audience = [
      name,
      search.toString(),
      who.user?.id ?? "",
      who.sponsor?.codeId ?? "",
    ].join("|");
    return snapshotResponse(req, audience, now, data);
  } catch (error) {
    return errorResponse(error);
  }
}
