import crypto from "crypto";
import fs from "fs";
import path from "path";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { JWT_SECRET } from "./jwt.js";

export const LOCAL_UPLOAD_DIR = path.join(process.cwd(), "uploads", "inbox");

const IMAGE_EXTENSIONS: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp",
};

const EXT_MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
};

const UUID_FILENAME_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|gif|webp)$/i;

export function isValidAttachmentFilename(filename: string): boolean {
  return UUID_FILENAME_RE.test(filename);
}

export function isAllowedImageMime(mimeType: string): boolean {
  return mimeType in IMAGE_EXTENSIONS;
}

/** Confirms magic bytes match the claimed image MIME type. */
export function validateImageBuffer(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;
  switch (mimeType) {
    case "image/jpeg":
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case "image/png":
      return (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47
      );
    case "image/gif":
      return buffer.subarray(0, 4).toString("ascii") === "GIF8";
    case "image/webp":
      return (
        buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
        buffer.subarray(8, 12).toString("ascii") === "WEBP"
      );
    default:
      return false;
  }
}

export const isS3Configured = (): boolean => Boolean(process.env.S3_BUCKET?.trim());

let cachedS3: S3Client | null = null;
let cachedS3Key = "";

function getS3Client(): { client: S3Client; bucket: string } {
  const bucket = process.env.S3_BUCKET?.trim();
  if (!bucket) throw new Error("S3_BUCKET is not configured");

  const region = process.env.S3_REGION?.trim() || "auto";
  const endpoint = process.env.S3_ENDPOINT?.trim() || undefined;
  const forcePathStyle = process.env.S3_FORCE_PATH_STYLE === "true";
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim();

  const cacheKey = `${region}|${endpoint ?? ""}|${forcePathStyle}|${accessKeyId ?? ""}`;
  if (!cachedS3 || cachedS3Key !== cacheKey) {
    cachedS3 = new S3Client({
      region,
      ...(endpoint ? { endpoint } : {}),
      forcePathStyle,
      ...(accessKeyId && secretAccessKey
        ? { credentials: { accessKeyId, secretAccessKey } }
        : {}),
    });
    cachedS3Key = cacheKey;
  }

  return { client: cachedS3, bucket };
}

const s3KeyFor = (filename: string) => `inbox/${filename}`;

export async function saveInboxAttachment(
  buffer: Buffer,
  mimeType: string,
): Promise<{ filename: string; contentType: string; appUrl: string }> {
  const ext = IMAGE_EXTENSIONS[mimeType];
  if (!ext) {
    throw new Error("Only JPG, PNG, GIF or WebP images are supported");
  }
  if (!validateImageBuffer(buffer, mimeType)) {
    throw new Error("That image's contents do not match its file type.");
  }

  const filename = `${crypto.randomUUID()}${ext}`;

  if (isS3Configured()) {
    const { client, bucket } = getS3Client();
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: s3KeyFor(filename),
        Body: buffer,
        ContentType: mimeType,
      }),
    );
  } else {
    await fs.promises.mkdir(LOCAL_UPLOAD_DIR, { recursive: true });
    await fs.promises.writeFile(path.join(LOCAL_UPLOAD_DIR, filename), buffer);
  }

  return {
    filename,
    contentType: mimeType,
    appUrl: `/api/inbox/attachments/${filename}`,
  };
}

function attachmentHmac(filename: string, exp: number): string {
  return crypto
    .createHmac("sha256", JWT_SECRET)
    .update(`attachment:${filename}:${exp}`)
    .digest("hex");
}

/** Short-lived signature allowing Meta's Send API to fetch a local attachment once. */
export function signAttachmentToken(filename: string, ttlSeconds = 300): { exp: number; sig: string } {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  return { exp, sig: attachmentHmac(filename, exp) };
}

export function verifyAttachmentSignature(
  filename: string,
  expRaw: string,
  sigRaw: string,
): boolean {
  if (!isValidAttachmentFilename(filename)) return false;
  if (!/^\d+$/.test(expRaw) || !/^[0-9a-f]{64}$/i.test(sigRaw)) return false;

  const exp = Number(expRaw);
  if (exp < Math.floor(Date.now() / 1000)) return false;

  const expected = Buffer.from(attachmentHmac(filename, exp), "hex");
  const actual = Buffer.from(sigRaw, "hex");
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

/** Returns a short-lived publicly fetchable URL for Meta Send API. */
export async function getMetaAttachmentUrl(
  filename: string,
  origin: string,
  ttlSeconds = 300,
): Promise<string> {
  if (isS3Configured()) {
    const { client, bucket } = getS3Client();
    return getSignedUrl(
      client,
      new GetObjectCommand({ Bucket: bucket, Key: s3KeyFor(filename) }),
      { expiresIn: ttlSeconds },
    );
  }
  const { exp, sig } = signAttachmentToken(filename, ttlSeconds);
  return `${origin}/api/inbox/attachments/${filename}?exp=${exp}&sig=${sig}`;
}

export async function readInboxAttachment(
  filename: string,
): Promise<{ stream: NodeJS.ReadableStream; contentType: string } | null> {
  if (!isValidAttachmentFilename(filename)) return null;
  const fallbackType = EXT_MIME[path.extname(filename).toLowerCase()] || "application/octet-stream";

  if (isS3Configured()) {
    try {
      const { client, bucket } = getS3Client();
      const res = await client.send(
        new GetObjectCommand({ Bucket: bucket, Key: s3KeyFor(filename) }),
      );
      if (!res.Body) return null;
      return {
        stream: res.Body as NodeJS.ReadableStream,
        contentType: res.ContentType || fallbackType,
      };
    } catch (err: any) {
      if (err?.name === "NoSuchKey" || err?.$metadata?.httpStatusCode === 404) {
        return null;
      }
      throw err;
    }
  }

  const filePath = path.join(LOCAL_UPLOAD_DIR, filename);
  try {
    await fs.promises.access(filePath, fs.constants.R_OK);
  } catch {
    return null;
  }
  return {
    stream: fs.createReadStream(filePath),
    contentType: fallbackType,
  };
}

export async function deleteInboxAttachment(filename: string): Promise<void> {
  if (!isValidAttachmentFilename(filename)) return;
  if (isS3Configured()) {
    const { client, bucket } = getS3Client();
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: s3KeyFor(filename) }));
    return;
  }
  await fs.promises.unlink(path.join(LOCAL_UPLOAD_DIR, filename)).catch((err: any) => {
    if (err?.code !== "ENOENT") throw err;
  });
}
