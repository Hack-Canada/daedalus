import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { extensionOf } from "@/config/evidence";
import { s3Client } from "@/lib/storage/s3";

// By default the SDK signs a checksum into upload links, but it has no file at
// that point, so it signs the checksum of an empty one and S3 can refuse the upload.
const linkSigner = new S3Client({
  region: s3Client.config.region,
  credentials: s3Client.config.credentials,
  requestChecksumCalculation: "WHEN_REQUIRED",
});

const bucket = () => process.env.AWS_S3_BUCKET_NAME;

/** False on servers without S3 settings, which turns evidence upload off. */
export const evidenceStorageReady = () =>
  Boolean(bucket() && process.env.AWS_REGION);

const folder = (userId: string, challengeId: string) =>
  `challenge-evidence/${userId}/${challengeId}/`;

export const newEvidenceKey = (
  userId: string,
  challengeId: string,
  name: string,
) =>
  `${folder(userId, challengeId)}${crypto.randomUUID()}.${extensionOf(name)}`;

/** Keys come back from the browser, so check they're this hacker's for this challenge. */
export function ownsEvidenceKey(
  userId: string,
  challengeId: string,
  key: string,
) {
  const prefix = folder(userId, challengeId);
  return (
    key.startsWith(prefix) &&
    /^[0-9a-f-]{36}\.[a-z0-9]+$/.test(key.slice(prefix.length))
  );
}

/**
 * A one-file upload link. The browser sends the file straight to S3 because
 * videos are too big for our API routes. Size and type are part of the
 * signature, so a different file is refused.
 */
export function signEvidenceUpload(key: string, type: string, size: number) {
  return getSignedUrl(
    linkSigner,
    new PutObjectCommand({
      Bucket: bucket(),
      Key: key,
      ContentType: type,
      ContentLength: size,
    }),
    {
      expiresIn: 900,
      signableHeaders: new Set(["content-type", "content-length"]),
    },
  );
}

export function signEvidenceView(key: string) {
  return getSignedUrl(
    s3Client,
    new GetObjectCommand({ Bucket: bucket(), Key: key }),
    {
      expiresIn: 300,
    },
  );
}

/** What actually arrived in S3, or null if the upload never finished. */
export async function headEvidence(key: string) {
  try {
    const head = await s3Client.send(
      new HeadObjectCommand({ Bucket: bucket(), Key: key }),
    );
    return { size: head.ContentLength ?? 0, type: head.ContentType ?? "" };
  } catch (error) {
    if ((error as { name?: string }).name === "NotFound") return null;
    throw error;
  }
}

export async function deleteEvidence(keys: string[]) {
  if (!keys.length) return;
  await s3Client.send(
    new DeleteObjectsCommand({
      Bucket: bucket(),
      Delete: { Objects: keys.map((Key) => ({ Key })) },
    }),
  );
}
