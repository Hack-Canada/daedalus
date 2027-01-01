import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";

import {
  finalizedResumeKey,
  isStoredResumeKey,
  ownsResumeKey,
  pendingResumeKey,
} from "@/lib/storage/resume-key";
import { s3Client } from "@/lib/storage/s3";

// The SDK request timeout ends at response headers. Abort the whole
// operation too, including retries and a stalled response body.
async function withStorageDeadline<T>(
  run: (signal: AbortSignal) => Promise<T>,
) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  // A response parser may never settle after the socket is aborted.
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error("Resume storage timed out"));
      controller.abort();
    }, 15000);
  });
  try {
    return await Promise.race([run(controller.signal), deadline]);
  } finally {
    clearTimeout(timer!);
  }
}

function bucket() {
  const name = process.env.AWS_S3_BUCKET_NAME;
  if (!name) throw new Error("AWS_S3_BUCKET_NAME is not set");
  return name;
}

export async function putPendingResume(userId: string, body: Buffer) {
  const key = pendingResumeKey(userId);
  await withStorageDeadline((abortSignal) =>
    s3Client.send(
      new PutObjectCommand({
        Bucket: bucket(),
        Key: key,
        Body: body,
        ContentType: "application/pdf",
      }),
      { abortSignal },
    ),
  );
  return key;
}

export async function deletePendingResume(userId: string, key: string) {
  if (!ownsResumeKey(userId, key) || !key.startsWith("pending/")) {
    throw new Error("Cannot delete this resume");
  }
  await withStorageDeadline((abortSignal) =>
    s3Client.send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }), {
      abortSignal,
    }),
  );
}

async function objectExists(key: string) {
  try {
    await withStorageDeadline((abortSignal) =>
      s3Client.send(new HeadObjectCommand({ Bucket: bucket(), Key: key }), {
        abortSignal,
      }),
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Copy a pending upload to resumes/. Does not delete the pending object;
 * call deletePendingResume after the application row is saved.
 * ponytail: abandoned pending/ objects are not deleted here. Add an S3
 * lifecycle rule that expires pending/ after a few days.
 */
export async function finalizeResume(userId: string, key: string) {
  if (key.startsWith(`resumes/${userId}/`) && ownsResumeKey(userId, key)) {
    return key;
  }
  const dest = finalizedResumeKey(userId, key);
  if (!dest) throw new Error("Invalid resume");

  const encoded = key.split("/").map(encodeURIComponent).join("/");
  try {
    await withStorageDeadline((abortSignal) =>
      s3Client.send(
        new CopyObjectCommand({
          Bucket: bucket(),
          CopySource: `${bucket()}/${encoded}`,
          Key: dest,
        }),
        { abortSignal },
      ),
    );
  } catch (error) {
    if (!(await objectExists(dest))) throw error;
  }
  return dest;
}

async function readObject(key: string) {
  return withStorageDeadline(async (abortSignal) => {
    const obj = await s3Client.send(
      new GetObjectCommand({ Bucket: bucket(), Key: key }),
      { abortSignal },
    );
    const bytes = await obj.Body?.transformToByteArray();
    if (!bytes) throw new Error("Empty resume");
    return bytes;
  });
}

export async function readStoredResume(key: string) {
  if (!isStoredResumeKey(key)) throw new Error("Invalid resume");
  return readObject(key);
}
