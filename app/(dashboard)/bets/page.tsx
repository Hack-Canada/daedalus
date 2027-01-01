import type { Metadata } from "next";

import { suggestionsReady } from "@/lib/beaver/ready";
import { isTakingBets } from "@/lib/betting/market";
import { loadBettor } from "@/lib/betting/page-guard";
import {
  getMarketActivity,
  getUserBets,
  listMarkets,
} from "@/lib/db/queries/betting";
import { listSuggestions } from "@/lib/db/queries/suggestions";
import { isOrganizer } from "@/lib/utils";
import { BeaverPage } from "@/components/beaver/BeaverPage";
import { HowItWorks } from "@/components/beaver/HowItWorks";
import { HourlyBars } from "@/components/bets/HourlyBars";
import { OpenMarketButton } from "@/components/bets/MarketAdmin";
import { MarketBoard } from "@/components/bets/MarketBoard";
import { EmptyPage } from "@/components/EmptyPage";

export const metadata: Metadata = { title: "Prediction Market" };

export default async function BetsPage() {
  const { user, userId, points, allowed } = await loadBettor();
  if (!allowed)
    return (
      <EmptyPage
        title="Prediction Market"
        message="Betting is only open to event participants."
      />
    );

  const [markets, mine, suggestions] = await Promise.all([
    listMarkets(),
    getUserBets(userId),
    suggestionsReady().then((ready) =>
      ready ? listSuggestions(userId) : null,
    ),
  ]);
  const pool = (m: (typeof markets)[number]) => m.yesPool + m.noPool;
  const busiest = markets
    .filter((m) => isTakingBets(m))
    .sort((a, b) => pool(b) - pool(a))[0];
  const activity = await getMarketActivity(busiest?.id);

  return (
    <BeaverPage
      crumb="CHAOS MARKET / LIVE"
      title="Prediction market"
      lede="Bet your points on event outcomes. Odds shift as others bet. Win points if you pick right."
      points={points}
      actions={
        <>
          {isOrganizer(user.role) && <OpenMarketButton />}
          <HowItWorks
            title="How does the prediction market work?"
            intro="Predict outcomes, bet points, and earn when you're right."
            steps={[
              ["Browse open markets", "Pick a question you have a take on."],
              [
                "Place your bet",
                "Choose YES or NO and how many points. Odds update live.",
              ],
              [
                "Track it in My positions",
                "See your open bets, what they could pay, and past results.",
              ],
              [
                "Get paid when it settles",
                "An organizer calls the result and the winners split the pool.",
              ],
              ...(suggestions
                ? [
                    [
                      "Suggest the next one",
                      "Post a question under Suggestions and upvote the ones you'd bet on.",
                    ] as [string, string],
                  ]
                : []),
            ]}
            example="“Will the wifi break down?” is at 81% YES. Bet 50 pts on YES and you get about 62 back if it does."
          />
        </>
      }
    >
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <HourlyBars
          title="Volume, 24h"
          caption="Points bet across every market"
          points={activity.volume}
          unit="pts"
          empty="No bets in the last 24 hours."
        />
        <HourlyBars
          title="Odds shift, live"
          caption={busiest?.question ?? "The busiest open market"}
          points={activity.yesShare}
          unit="% YES"
          max={100}
          midline
          empty="Shows up once a market has bets."
        />
      </div>
      <MarketBoard
        markets={markets}
        positions={mine}
        points={points}
        suggestions={suggestions}
        canReview={isOrganizer(user.role)}
      />
    </BeaverPage>
  );
}
