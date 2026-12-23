import { describe, expect, it } from "vitest";

import type { IProduct } from "./product.model";
import { toPublicProductResponse } from "./publicProduct.controller";

/** Recursively collects every object key in a DTO for leak assertions. */
function collectKeys(value: unknown, keys: Set<string> = new Set()): Set<string> {
  if (value && typeof value === "object") {
    for (const [key, nested] of Object.entries(value)) {
      keys.add(key);
      collectKeys(nested, keys);
    }
  }
  return keys;
}

function fakeProduct(overrides: Record<string, unknown> = {}): IProduct {
  return {
    _id: "507f1f77bcf86cd799439011",
    name: "Aurora UI Kit",
    description: "A full dashboard kit",
    shortDescription: "Dashboard kit",
    images: ["https://i.ibb.co/example.png"],
    status: "approved",
    sellerId: "507f1f77bcf86cd799439012",
    categoryId: "507f1f77bcf86cd799439013",
    price: 49,
    discountPrice: 29,
    tags: ["dashboard"],
    fileType: "zip",
    fileSize: 2048,
    storageKey: "products/seller-1/secret.zip",
    totalSales: 12,
    avgRating: 4.5,
    ratingCount: 2,
    rejectionReason: "internal moderation note",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-02T00:00:00.000Z"),
    ...overrides,
  } as unknown as IProduct;
}

const seller = {
  id: "507f1f77bcf86cd799439012",
  name: "PixelStudio",
  image: "https://i.ibb.co/avatar.png",
};

describe("toPublicProductResponse", () => {
  it("never exposes storageKey or rejectionReason anywhere in the DTO", () => {
    const dto = toPublicProductResponse(fakeProduct(), seller);
    const keys = collectKeys(dto);
    expect(keys.has("storageKey")).toBe(false);
    expect(keys.has("rejectionReason")).toBe(false);
    expect(JSON.stringify(dto)).not.toContain("secret.zip");
    expect(JSON.stringify(dto)).not.toContain("internal moderation note");
  });

  it("maps public fields and stringifies ids", () => {
    const dto = toPublicProductResponse(fakeProduct(), seller);
    expect(dto).toMatchObject({
      id: "507f1f77bcf86cd799439011",
      name: "Aurora UI Kit",
      status: "approved",
      sellerId: "507f1f77bcf86cd799439012",
      categoryId: "507f1f77bcf86cd799439013",
      price: 49,
      discountPrice: 29,
      fileType: "zip",
      seller,
    });
  });

  it("defaults optional fields to null and passes a missing seller through", () => {
    const dto = toPublicProductResponse(
      fakeProduct({ discountPrice: undefined, shortDescription: undefined }),
      null,
    );
    expect(dto.discountPrice).toBeNull();
    expect(dto.shortDescription).toBeNull();
    expect(dto.seller).toBeNull();
  });
});
