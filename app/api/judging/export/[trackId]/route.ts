import { db } from "@/lib/db";
import { missing } from "@/lib/judging/errors";
import { exportTrack } from "@/lib/judging/export";
import { errorResponse } from "@/lib/judging/http";
import { getJudging } from "@/lib/judging/session";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ trackId: string }> },
) {
  try {
    const judging = await getJudging();
    if (!judging) throw missing();
    const { file, csv } = await exportTrack(
      db,
      judging.event,
      judging.who,
      (await params).trackId,
    );
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${file}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
