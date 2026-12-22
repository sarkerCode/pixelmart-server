import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import { get as getBlob } from "@vercel/blob";
import type { RequestHandler } from "express";
import { isValidObjectId } from "mongoose";

import { env } from "../../config";
import { getAuthUserId } from "../../middleware/auth";
import { ApiError } from "../../utils/ApiError";
import { Order } from "../order/order.model";
import { Product } from "../product/product.model";

function paramId(req: Parameters<RequestHandler>[0]): string {
  const raw = req.params.id;
  return Array.isArray(raw) ? (raw[0] ?? "") : (raw ?? "");
}

function downloadFilename(storageKey: string, fallbackName: string, fileType: string): string {
  const base = storageKey.split("/").pop()?.replace(/[\r\n"\\]/g, "").trim();
  if (base) return base;
  const safeName = fallbackName.replace(/[\r\n"\\/]/g, "").trim() || "product";
  return fileType ? `${safeName}.${fileType.toLowerCase()}` : safeName;
}

/**
 * Secure download (S15): only a buyer with a paid order containing the
 * product may read the private Blob, and the bytes are streamed through
 * this server — the Blob token and any direct/private URL are never
 * exposed to the client. Everyone else gets 403.
 */
export const downloadProductFile: RequestHandler = async (req, res) => {
  const productId = paramId(req);
  if (!isValidObjectId(productId)) {
    throw new ApiError(404, "Product not found");
  }
  const product = await Product.findById(productId).select("name fileType storageKey").lean();
  if (!product) {
    throw new ApiError(404, "Product not found");
  }

  const buyerId = getAuthUserId(req);
  const paidOrder = await Order.exists({
    buyerId,
    paymentStatus: "paid",
    "items.productId": product._id,
  });
  if (!paidOrder) {
    throw new ApiError(403, "You have not purchased this product");
  }

  if (!env.blobReadWriteToken) {
    throw new ApiError(500, "Downloads are not configured");
  }

  let result: Awaited<ReturnType<typeof getBlob>>;
  try {
    result = await getBlob(product.storageKey, {
      access: "private",
      token: env.blobReadWriteToken,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "BlobNotFoundError") {
      throw new ApiError(404, "Product file not found");
    }
    throw new ApiError(502, "Could not read the product file");
  }
  if (!result || result.statusCode !== 200 || !result.stream) {
    throw new ApiError(404, "Product file not found");
  }

  const filename = downloadFilename(product.storageKey, product.name, product.fileType);
  res.setHeader("Content-Type", result.blob.contentType || "application/octet-stream");
  res.setHeader("Content-Length", String(result.blob.size));
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
  );

  try {
    await pipeline(Readable.fromWeb(result.stream), res);
  } catch {
    if (!res.headersSent) {
      throw new ApiError(502, "Could not read the product file");
    }
    res.destroy();
  }
};
