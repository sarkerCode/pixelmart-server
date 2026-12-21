import type { Request, Response as ExpressResponse } from "express";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import multer from "multer";
import { z } from "zod";

import { env } from "../../config";
import { getAuthUserId } from "../../middleware/auth";
import { ApiError } from "../../utils/ApiError";

/** Max product-file upload size (direct-to-Blob bypasses the 4.5MB serverless limit). */
export const MAX_PRODUCT_FILE_BYTES = 100 * 1024 * 1024;

const blobTokenRequestSchema = z.object({
  pathname: z
    .string()
    .trim()
    .min(1, "Pathname is required")
    .max(512, "Pathname is too long"),
});

function assertProductPathname(pathname: string, userId: string): void {
  const prefix = `products/${userId}/`;
  if (
    !pathname.startsWith(prefix) ||
    pathname.includes("\\") ||
    pathname.split("/").some((segment) => segment === ".." || segment === "")
  ) {
    throw new ApiError(
      400,
      `Pathname must start with ${prefix} and contain no empty or parent segments`,
    );
  }
}

/** Server-side image limit (D5): clients compress to <4MB before upload. */
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
});

function parseImageFile(req: Request, res: ExpressResponse): Promise<Express.Multer.File | undefined> {
  return new Promise((resolve, reject) => {
    upload.single("image")(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          reject(new ApiError(413, "Image must be 4MB or smaller"));
        } else {
          reject(new ApiError(400, "Invalid image upload"));
        }
        return;
      }
      if (err) {
        reject(new ApiError(400, "Invalid image upload"));
        return;
      }
      resolve(req.file);
    });
  });
}

/** Detect the real image type from magic bytes; the declared mimetype is never trusted. */
function sniffMimeType(buffer: Buffer): string | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  const head = buffer.subarray(0, 12).toString("ascii");
  if (head.startsWith("GIF87a") || head.startsWith("GIF89a")) return "image/gif";
  if (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP") return "image/webp";
  if (head.startsWith("BM")) return "image/bmp";
  return null;
}

interface ImgbbResponse {
  success?: boolean;
  data?: {
    url?: string;
    url_viewer?: string;
    thumb?: { url?: string };
  };
}

/**
 * ImgBB proxy (D5): the API key stays server-only. Authenticated users
 * upload a single `image` multipart field (≤4MB, sniffed jpeg/png/gif/
 * webp/bmp); the key, upstream body and delete capability never reach
 * clients — only the hosted URLs are returned.
 */
export async function uploadImage(req: Request, res: ExpressResponse): Promise<void> {
  if (!env.imgbbApiKey) {
    throw new ApiError(500, "Image upload is not configured");
  }

  const file = await parseImageFile(req, res);
  if (!file) {
    throw new ApiError(400, "Image file is required");
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new ApiError(413, "Image must be 4MB or smaller");
  }
  const mimeType = sniffMimeType(file.buffer);
  if (!mimeType) {
    throw new ApiError(400, "Unsupported image type");
  }

  const form = new FormData();
  form.append(
    "image",
    new Blob([new Uint8Array(file.buffer)], { type: mimeType }),
    file.originalname || "image",
  );

  let upstream: Response;
  try {
    upstream = await fetch(
      `https://api.imgbb.com/1/upload?key=${encodeURIComponent(env.imgbbApiKey)}`,
      { method: "POST", body: form },
    );
  } catch {
    throw new ApiError(502, "Image upload failed");
  }

  const parsed = (await upstream.json().catch(() => null)) as ImgbbResponse | null;
  if (!upstream.ok || parsed?.success !== true || !parsed.data?.url) {
    console.error(`ImgBB upload failed: upstream status ${upstream.status}`);
    throw new ApiError(502, "Image upload failed");
  }

  res.status(200).json({
    success: true,
    message: "Image uploaded",
    data: {
      url: parsed.data.url,
      displayUrl: parsed.data.url_viewer ?? parsed.data.url,
      thumbUrl: parsed.data.thumb?.url ?? null,
    },
  });
}

/**
 * Issues a short-lived Vercel Blob client token for a seller's direct
 * browser upload (private store; bypasses the 4.5MB serverless body
 * limit). Two request shapes are accepted:
 *  - ours: `{ pathname }` → `{ success, data: { token, pathname } }`
 *    (the C22 client then calls upload() with that token);
 *  - the SDK's own event passthrough (`type: "blob.generate-client-token"`,
 *    e.g. upload() with handleUploadUrl + Authorization header) → the raw
 *    `{ type, clientToken }` result the SDK expects.
 * Pathnames are confined to `products/<userId>/…`; the client then sends
 * the uploaded pathname back as the product's `storageKey` (S10 create).
 */
export async function issueBlobToken(req: Request, res: ExpressResponse): Promise<void> {
  if (!env.blobReadWriteToken) {
    throw new ApiError(500, "File upload is not configured");
  }
  const userId = getAuthUserId(req);
  const rawBody = (req.body ?? {}) as Record<string, unknown>;
  const isSdkPassthrough = rawBody.type === "blob.generate-client-token";

  let pathname = "";
  let body: HandleUploadBody;
  if (isSdkPassthrough) {
    body = req.body as HandleUploadBody;
    pathname =
      body.type === "blob.generate-client-token" ? body.payload.pathname : "";
  } else {
    const parsed = blobTokenRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new ApiError(400, issue?.message ?? "Invalid request body");
    }
    pathname = parsed.data.pathname;
    body = {
      type: "blob.generate-client-token",
      payload: { pathname, multipart: false, clientPayload: null },
    };
  }
  assertProductPathname(pathname, userId);

  let result: Awaited<ReturnType<typeof handleUpload>>;
  try {
    result = await handleUpload({
      token: env.blobReadWriteToken,
      request: req,
      body,
      onBeforeGenerateToken: async (requestedPathname) => {
        assertProductPathname(requestedPathname, userId);
        return {
          tokenPayload: userId,
          addRandomSuffix: false,
          allowOverwrite: true,
          maximumSizeInBytes: MAX_PRODUCT_FILE_BYTES,
        };
      },
      onUploadCompleted: async ({ blob }) => {
        console.log(`Blob upload completed: ${blob.pathname}`);
      },
    });
  } catch (err) {
    if (err instanceof ApiError) throw err;
    console.error(
      `Blob token issuance failed: ${err instanceof Error ? err.name : "UnknownError"}`,
    );
    throw new ApiError(502, "Could not issue file upload token");
  }

  if (result.type !== "blob.generate-client-token") {
    // upload-completed passthrough: acknowledge in the shape the SDK sends.
    res.status(200).json(result);
    return;
  }
  if (isSdkPassthrough) {
    res.status(200).json(result);
    return;
  }
  res.status(200).json({
    success: true,
    message: "Upload token issued",
    data: { token: result.clientToken, pathname },
  });
}
