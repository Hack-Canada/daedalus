import { db } from "@/lib/db";
import { takeSlot } from "@/lib/judging/admission";
import { missing } from "@/lib/judging/errors";
import { errorResponse } from "@/lib/judging/http";
import { serveView } from "@/lib/judging/live/serve";
import { topicsFor } from "@/lib/judging/live/topics";
import { getJudging } from "@/lib/judging/session";
import { findView } from "@/lib/judging/snapshots";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ view: string }> },
) {
  let release: (() => void) | undefined;
  try {
    release = takeSlot("read");
    const name = (await params).view;
    const view = findView(name);
    const judging = await getJudging();
    if (!view || !judging) throw missing("Judging isn't set up yet.");
    const { event, who } = judging;
    const search = new URL(req.url).searchParams;
    return await serveView(req, db, event, {
      name,
      params: search.toString(),
      who,
      topics: await topicsFor(name, { reader: db, who, params: search }),
      build: (now) => view({ reader: db, event, who, now, params: search }),
    });
  } catch (error) {
    return errorResponse(error);
  } finally {
    release?.();
  }
}
