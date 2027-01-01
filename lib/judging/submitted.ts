import { sql } from "drizzle-orm";

import { judgingSubmissions } from "@/lib/db/schema";

const field = (key: "name" | "summary" | "devpostUrl" | "demoUrl") =>
  sql<string>`coalesce(${judgingSubmissions.payload}->>${sql.raw(`'${key}'`)}, '')`;

/**
 * Single fields of a submission. The whole payload carries the write-up and
 * every answer, so lists read these instead.
 */
export const submitted = {
  name: field("name"),
  summary: field("summary"),
  devpostUrl: field("devpostUrl"),
  demoUrl: field("demoUrl"),
};
