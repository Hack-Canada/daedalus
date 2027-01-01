import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";

import type { ApiResponse } from "@/types/api";
import { db } from "@/lib/db";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
class Refusal extends Error {
  response: NextResponse<ApiResponse>;
  constructor(response: NextResponse<ApiResponse>) {
    super("Operation refused");
    this.response = response;
  }
}

// A receipt is committed with the ledger updates. Another transaction with
// the same key waits for the winner, then gets the original response.
export async function withReceipt(
  actor: string,
  id: string,
  input: unknown,
  work: (tx: Tx) => Promise<NextResponse<ApiResponse>>,
  onCommit?: () => void,
) {
  const encoded = JSON.stringify(input);
  let committed = false;
  const answer = await db
    .transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL lock_timeout='2s'`);
      await tx.execute(sql`SET LOCAL statement_timeout='5s'`);
      const claim =
        await tx.execute(sql`INSERT INTO "portalReceipt"(actor,id,input)
 VALUES(${actor},${id},${encoded}::jsonb) ON CONFLICT DO NOTHING RETURNING id`);
      if (!claim.rows.length) {
        const {
          rows: [prior],
        } = await tx.execute<{
          result: ApiResponse;
        }>(sql`SELECT result FROM "portalReceipt"
 WHERE actor=${actor} AND id=${id} AND input=${encoded}::jsonb`);
        if (!prior)
          return NextResponse.json(
            {
              success: false,
              message: "This receipt belongs to a different action.",
            },
            { status: 409 },
          );
        return NextResponse.json(prior.result);
      }
      const response = await work(tx);
      // A refused request must roll back both the claim and any partial debit.
      if (!response.ok) throw new Refusal(response);
      const result = await response.clone().text();
      await tx.execute(
        sql`UPDATE "portalReceipt" SET result=${result}::jsonb WHERE actor=${actor} AND id=${id}`,
      );
      committed = true;
      return response;
    })
    .catch((error: unknown) => {
      if (error instanceof Refusal) return error.response;
      throw error;
    });
  if (committed) onCommit?.();
  return answer;
}
