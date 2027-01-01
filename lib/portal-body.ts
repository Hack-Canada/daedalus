import { NextResponse } from "next/server";

import { boundedRequest } from "@/lib/bounded-request";

export async function portalBody(req: Request, limit = 8192) {
  const body = await boundedRequest(req, limit, false);
  if (body instanceof NextResponse) return body;
  return body
    .json()
    .catch(() =>
      NextResponse.json(
        { success: false, message: "Invalid JSON" },
        { status: 400 },
      ),
    );
}
