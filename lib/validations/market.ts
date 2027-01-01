import { z } from "zod";

/** What a market is made of, whether an organizer opens it or a hacker suggests it. */
export const marketInput = z.object({
  question: z
    .string()
    .trim()
    .min(8, "Make the question at least 8 characters")
    .max(140),
  description: z.string().trim().max(500).optional(),
  closesAt: z.string().datetime().optional(),
});
