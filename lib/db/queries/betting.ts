import { desc, eq, sql } from "drizzle-orm";

import { db, ensureBettingTables } from "@/lib/db";
import { betMarkets, bets, users } from "@/lib/db/schema";

const pools = {
  yesPool: sql<number>`coalesce(sum(case when ${bets.side} = 'yes' then ${bets.amount} end), 0)::int`,
  noPool: sql<number>`coalesce(sum(case when ${bets.side} = 'no' then ${bets.amount} end), 0)::int`,
  betCount: sql<number>`count(${bets.id})::int`,
};

export type MarketSummary = Awaited<ReturnType<typeof listMarkets>>[number];

export async function listMarkets() {
  await ensureBettingTables();
  return db
    .select({
      id: betMarkets.id,
      question: betMarkets.question,
      description: betMarkets.description,
      status: betMarkets.status,
      outcome: betMarkets.outcome,
      closesAt: betMarkets.closesAt,
      createdAt: betMarkets.createdAt,
      ...pools,
    })
    .from(betMarkets)
    .leftJoin(bets, eq(bets.marketId, betMarkets.id))
    .groupBy(betMarkets.id)
    .orderBy(sql`case ${betMarkets.status} when 'open' then 0 when 'closed' then 1 else 2 end`, desc(betMarkets.createdAt));
}

export async function getMarket(id: string) {
  const [market] = (await listMarkets()).filter((m) => m.id === id);
  if (!market) return null;
  const holders = await db
    .select({
      side: bets.side,
      name: users.name,
      amount: sql<number>`sum(${bets.amount})::int`,
    })
    .from(bets)
    .innerJoin(users, eq(users.id, bets.userId))
    .where(eq(bets.marketId, id))
    .groupBy(bets.side, users.id, users.name)
    .orderBy(desc(sql`sum(${bets.amount})`));
  return {
    market,
    yesHolders: holders.filter((h) => h.side === "yes").slice(0, 5),
    noHolders: holders.filter((h) => h.side === "no").slice(0, 5),
  };
}

const HOUR = 3600;

/**
 * Points bet per hour across every market, and how the YES share moved on one
 * market, both over the last 24 hours.
 */
export async function getMarketActivity(marketId?: string) {
  await ensureBettingTables();
  const hour = sql<number>`extract(epoch from date_trunc('hour', ${bets.createdAt}))::int`;
  const rows = await db
    .select({
      marketId: bets.marketId,
      side: bets.side,
      hour,
      amount: sql<number>`sum(${bets.amount})::int`,
    })
    .from(bets)
    .groupBy(bets.marketId, bets.side, hour);

  const thisHour = Math.floor(Date.now() / 1000 / HOUR) * HOUR;
  const hours = Array.from({ length: 24 }, (_, i) => thisHour - (23 - i) * HOUR);
  const total = (list: typeof rows) => list.reduce((n, r) => n + r.amount, 0);
  const ours = rows.filter((r) => r.marketId === marketId);

  return {
    volume: hours.map((h) => ({ hour: h, value: total(rows.filter((r) => r.hour === h)) })),
    // Null until the first bet lands
    yesShare: hours.map((h) => {
      const sofar = ours.filter((r) => r.hour <= h);
      const pool = total(sofar);
      const yes = total(sofar.filter((r) => r.side === "yes"));
      return { hour: h, value: pool ? Math.round((yes / pool) * 100) : null };
    }),
  };
}

export async function getUserBets(userId: string) {
  await ensureBettingTables();
  return db
    .select({
      id: bets.id,
      marketId: bets.marketId,
      side: bets.side,
      amount: bets.amount,
      payout: bets.payout,
      createdAt: bets.createdAt,
      question: betMarkets.question,
      status: betMarkets.status,
      outcome: betMarkets.outcome,
    })
    .from(bets)
    .innerJoin(betMarkets, eq(betMarkets.id, bets.marketId))
    .where(eq(bets.userId, userId))
    .orderBy(desc(bets.createdAt));
}
