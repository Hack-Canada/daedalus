import { and, eq, inArray } from "drizzle-orm";

import {
  judgingEntries,
  judgingRequests,
  judgingScorecards,
  judgingSponsorDecisions,
  judgingSponsorRatings,
  judgingSponsors,
  judgingTracks,
} from "@/lib/db/schema";

import { releasesOf } from "../commands/results";
import { publicCard } from "../commands/scoring";
import { forbidden } from "../errors";
import { placeName } from "../world";
import { loadLanes, type View } from "./shared";

/**
 * One sponsor's tracks and tables, or the tracks a reviewer was given. Overall
 * scores, finalists and other sponsors' work are never read here.
 */
export async function sponsorView(view: View) {
  const { reader, event, who } = view;
  const reviewing = who.staff.filter((s) => s.kind === "reviewer" && s.trackId);
  const asReviewer = view.params.get("as") === "reviewer";
  if (asReviewer ? !reviewing.length : !who.sponsor)
    throw forbidden("Enter your sponsor code first.");

  const all = await reader
    .select({ track: judgingTracks, sponsor: judgingSponsors.name })
    .from(judgingTracks)
    .innerJoin(judgingSponsors, eq(judgingSponsors.id, judgingTracks.sponsorId))
    .where(and(eq(judgingTracks.eventId, event.id), eq(judgingTracks.active, true)))
    .orderBy(judgingTracks.sortOrder, judgingTracks.name);
  const mine = all.filter(({ track }) =>
    asReviewer
      ? reviewing.some((s) => s.trackId === track.id)
      : track.sponsorId === who.sponsor!.sponsorId && track.judgedBy === "sponsor",
  );
  const ids = mine.map((m) => m.track.id);
  const staffIds = reviewing.map((s) => s.id);
  const lanes = await loadLanes(view);
  const none = Promise.resolve([]);
  const [entries, ratings, requests, decisions, cards, released] = await Promise.all([
    ids.length
      ? reader.select().from(judgingEntries).where(inArray(judgingEntries.trackId, ids))
      : none,
    ids.length
      ? reader
          .select()
          .from(judgingSponsorRatings)
          .where(inArray(judgingSponsorRatings.trackId, ids))
      : none,
    ids.length
      ? reader.select().from(judgingRequests).where(inArray(judgingRequests.trackId, ids))
      : none,
    ids.length
      ? reader
          .select()
          .from(judgingSponsorDecisions)
          .where(inArray(judgingSponsorDecisions.trackId, ids))
      : none,
    asReviewer && staffIds.length
      ? reader
          .select()
          .from(judgingScorecards)
          .where(
            and(
              inArray(judgingScorecards.staffId, staffIds),
              inArray(judgingScorecards.rubric, ids),
            ),
          )
      : none,
    releasesOf(reader, event.id),
  ]);

  const sponsorIds = new Set(mine.map((m) => m.track.sponsorId));
  if (who.sponsor && !asReviewer) sponsorIds.add(who.sponsor.sponsorId);
  const [company] = await reader
    .select({ name: judgingSponsors.name })
    .from(judgingSponsors)
    .where(inArray(judgingSponsors.id, [...sponsorIds, ""]));

  return {
    company: company?.name ?? "",
    person: asReviewer ? reviewing[0].name : who.sponsor!.representative,
    reviewer: asReviewer,
    published: lanes.state.status === "published",
    max: lanes.rules.scoring.value.max,
    tables: [...lanes.loaded.stations.values()]
      .filter((s) => s.kind === "sponsor" && s.active && sponsorIds.has(s.sponsorId!))
      // Another track may use the same table. Its demos aren't theirs to see.
      .map((s) => lanes.lane(s.id, (v) => !!v.trackId && ids.includes(v.trackId))),
    tracks: mine.map(({ track }) => {
      const decision = decisions.find((d) => d.trackId === track.id);
      return {
        id: track.id,
        name: track.name,
        prize: track.prize,
        criteria: track.criteria,
        rubric: track.rubric,
        confirmBy: track.confirmBy,
        released: released.has(track.id),
        decision: decision
          ? {
              ranking: decision.ranking,
              prize: decision.prize,
              delivery: decision.delivery,
              confirmedAt: decision.confirmedAt?.toISOString() ?? null,
              confirmedBy: decision.confirmedBy,
              partnerConfirmed: !!decision.partnerConfirmedAt,
            }
          : null,
        entries: entries
          .filter((e) => e.trackId === track.id && lanes.names.get(e.projectId)?.withdrawn === false)
          .map((e) => {
            const rating = ratings.find(
              (r) => r.trackId === track.id && r.projectId === e.projectId,
            );
            const request = requests.find(
              (r) => r.trackId === track.id && r.projectId === e.projectId,
            );
            const visit = [...lanes.loaded.rows.values()]
              .filter(
                (v) =>
                  v.projectId === e.projectId &&
                  v.trackId === track.id &&
                  v.status !== "cancelled",
              )
              .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
            const card = cards.find(
              (c) => c.rubric === track.id && c.projectId === e.projectId,
            );
            return {
              projectId: e.projectId,
              number: lanes.names.get(e.projectId)!.number,
              name: lanes.names.get(e.projectId)!.name,
              summary: lanes.names.get(e.projectId)!.summary,
              rating: rating?.rating ?? null,
              note: rating?.note ?? "",
              shortlisted: rating?.shortlisted ?? false,
              waiting: request?.status === "waiting" ? request.reason : null,
              visit: visit
                ? {
                    id: visit.id,
                    status: visit.status,
                    startAt: visit.startAt.toISOString(),
                    place: placeName(lanes.loaded, visit.stationId),
                  }
                : null,
              card: card ? publicCard(card) : null,
            };
          })
          .sort((a, b) => a.number - b.number),
      };
    }),
  };
}
export type SponsorView = Awaited<ReturnType<typeof sponsorView>>;
export type SponsorTrack = SponsorView["tracks"][number];
