import type { RequestHandler } from "express";
import { isValidObjectId } from "mongoose";
import { z } from "zod";

import { env } from "../../config";
import { toPublicProductResponses } from "../product/publicProduct.controller";
import { Product } from "../product/product.model";
import { ApiError } from "../../utils/ApiError";

// Lite-latest: verified live 2026-12-21 (the 2.5 flash models now 404 for
// new API keys; this alias is the fast/cheap current flash-lite).
const DEFAULT_GEMINI_MODEL = "gemini-flash-lite-latest";
const GEMINI_TIMEOUT_MS = 15_000;
const MAX_CANDIDATE_PRODUCTS = 50;
const MAX_RECOMMENDATIONS = 6;

const recommendSchema = z.object({
  query: z.string().trim().min(1, "Query is required").max(500, "Query is too long"),
});

interface GeminiCandidateProduct {
  id: string;
  name: string;
  description: string;
  tags: string[];
  fileType: string;
  price: number;
  discountPrice: number | null;
  avgRating: number;
  totalSales: number;
}

function buildPrompt(query: string, products: GeminiCandidateProduct[]): string {
  return [
    "You are a product recommendation engine for PixelMart, a digital-products marketplace.",
    `User request: ${query}`,
    "",
    "Choose the products from the catalog below that best match the request.",
    "Return ONLY a JSON array of product id strings, ordered by relevance, at most 6.",
    "Use only ids that appear verbatim in the catalog. Never invent ids.",
    'Example response: ["64f1a2b3c4d5e6f7a8b9c0d1"]',
    "",
    "Catalog:",
    JSON.stringify(products),
  ].join("\n");
}

interface GeminiResponseBody {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
  }>;
}

function extractJsonArray(text: string): string[] {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const parsed: unknown = JSON.parse(cleaned);
  if (!Array.isArray(parsed)) return [];
  const ids: string[] = [];
  for (const item of parsed) {
    if (typeof item === "string" && item.trim()) {
      ids.push(item.trim());
    } else if (item !== null && typeof item === "object") {
      const record = item as Record<string, unknown>;
      const rawId = record.id ?? record.productId;
      if (typeof rawId === "string" && rawId.trim()) ids.push(rawId.trim());
    }
  }
  return ids;
}

function fallback(res: import("express").Response, message: string): void {
  res.status(200).json({
    success: true,
    message,
    data: { recommended: [] },
  });
}

/**
 * AI recommendations (S17): loads approved products, asks Gemini to rank
 * them for the query, then **re-validates every returned id against the
 * DB** (approved only, model order preserved, duplicates dropped) before
 * responding with public product DTOs. Any upstream failure (missing key,
 * timeout, non-2xx, unparseable reply) degrades gracefully to an empty
 * recommendation list with a message — never a 500 to the widget.
 */
export const recommendProducts: RequestHandler = async (req, res) => {
  const parsed = recommendSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ApiError(400, issue?.message ?? "Invalid query");
  }
  const { query } = parsed.data;

  if (!env.geminiApiKey) {
    console.error("AI recommendation skipped: GEMINI_API_KEY is not configured");
    fallback(res, "AI recommendations are not configured");
    return;
  }

  const candidates = await Product.find({ status: "approved" })
    .sort({ totalSales: -1, avgRating: -1 })
    .limit(MAX_CANDIDATE_PRODUCTS)
    .select("name description tags fileType price discountPrice avgRating totalSales")
    .lean();

  if (candidates.length === 0) {
    fallback(res, "No recommendations available yet");
    return;
  }

  const catalog: GeminiCandidateProduct[] = candidates.map((p) => ({
    id: String(p._id),
    name: p.name,
    description: p.description.slice(0, 200),
    tags: p.tags,
    fileType: p.fileType,
    price: p.price,
    discountPrice: p.discountPrice ?? null,
    avgRating: p.avgRating,
    totalSales: p.totalSales,
  }));

  const model = env.geminiModel || DEFAULT_GEMINI_MODEL;
  let recommendedIds: string[] = [];
  try {
    const upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          // Header auth keeps the key out of URLs/logs.
          "x-goog-api-key": env.geminiApiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text: "You recommend digital products from a fixed catalog. Respond with JSON only.",
              },
            ],
          },
          contents: [{ role: "user", parts: [{ text: buildPrompt(query, catalog) }] }],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 512,
            responseMimeType: "application/json",
          },
        }),
        signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
      },
    );

    if (!upstream.ok) {
      console.error(`Gemini recommendation failed: upstream status ${upstream.status}`);
      fallback(res, "AI recommendations are temporarily unavailable");
      return;
    }

    const body = (await upstream.json().catch(() => null)) as GeminiResponseBody | null;
    const text = (body?.candidates?.[0]?.content?.parts ?? [])
      .map((part) => part.text ?? "")
      .join("");
    recommendedIds = extractJsonArray(text);
  } catch (err) {
    console.error(
      `Gemini recommendation failed: ${err instanceof Error ? err.name : "UnknownError"}`,
    );
    fallback(res, "AI recommendations are temporarily unavailable");
    return;
  }

  const validIds = [...new Set(recommendedIds)].filter((id) => isValidObjectId(id));
  if (validIds.length === 0) {
    fallback(res, "No recommendations found for your request");
    return;
  }

  const products = await Product.find({
    _id: { $in: validIds },
    status: "approved",
  }).lean();
  const byId = new Map(products.map((p) => [String(p._id), p]));
  const ordered = validIds
    .map((id) => byId.get(id))
    .filter((p) => p !== undefined)
    .slice(0, MAX_RECOMMENDATIONS);

  res.status(200).json({
    success: true,
    message:
      ordered.length > 0
        ? "Recommendations fetched"
        : "No recommendations found for your request",
    data: { recommended: await toPublicProductResponses(ordered) },
  });
};
