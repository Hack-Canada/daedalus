import { NextResponse } from "next/server";

function failure(status: number, message: string) {
  return NextResponse.json({ success: false, message }, { status });
}

// Count streamed bytes too. One bounded buffer avoids retaining thousands
// of tiny chunks. Give a 5 MiB transfer more time than a JSON form.
export async function boundedRequest(
  req: Request,
  limit: number,
  upload: boolean,
) {
  if (!req.body) return req;
  const reader = req.body.getReader();
  let expired = false;
  const expire = () => {
    expired = true;
    void reader.cancel().catch(() => {});
  };
  const timeout = setTimeout(expire, upload ? 90000 : 15000);
  const idle = upload ? setTimeout(expire, 15000) : undefined;
  try {
    const buffer = Buffer.alloc(limit);
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (expired) return failure(408, "Request timed out. Please try again.");
      if (done) break;
      if (total + value.byteLength > limit) {
        void reader.cancel().catch(() => {});
        return failure(413, "Request too large.");
      }
      if (value.byteLength) idle?.refresh();
      buffer.set(value, total);
      total += value.byteLength;
    }
    return new Request(req.url, {
      method: req.method,
      headers: req.headers,
      body: buffer.subarray(0, total),
    });
  } catch {
    return failure(400, "Unable to read request.");
  } finally {
    clearTimeout(timeout);
    clearTimeout(idle);
    reader.releaseLock();
  }
}
