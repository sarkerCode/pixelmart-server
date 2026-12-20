import type { Request, Response as ExpressResponse } from "express";
import multer from "multer";

import { env } from "../../config";
import { ApiError } from "../../utils/ApiError";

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
