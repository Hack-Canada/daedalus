/** Bounded streaming read: chunked requests must obey the same limit. */
export async function readBody(req: Request, limit = 16384) {
  if (Number(req.headers.get("content-length")) > limit)
    throw new Error("Request too large");
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) throw new Error("Request too large");
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString("utf8");
  } finally {
    await reader.cancel();
  }
}
