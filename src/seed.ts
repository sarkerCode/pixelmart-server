import { put } from "@vercel/blob";
import type { Types } from "mongoose";

import { env } from "./config";
import { connectDB, disconnectDB } from "./database";
import { Category } from "./modules/category/category.model";
import { Order } from "./modules/order/order.model";
import { Payment } from "./modules/payment/payment.model";
import { Product, type IProduct } from "./modules/product/product.model";
import { Review } from "./modules/review/review.model";
import { SellerApplication } from "./modules/sellerApplication/sellerApplication.model";
import { User, type IUser } from "./modules/user/user.model";

/**
 * Dev seed (S18): categories, 2 demo sellers, 3 demo buyers, 8 approved
 * products and a handful of reviews. Idempotent — re-running reuses rows
 * matched by their natural keys (category name, user email, product
 * name+seller, buyer+product review). Refuses to run with
 * NODE_ENV=production unless `--force` is passed.
 *
 * Seed users are display/demo accounts only (no passwords — they cannot
 * sign in; real accounts go through Better Auth). Product files are tiny
 * placeholder blobs uploaded best-effort when BLOB_READ_WRITE_TOKEN is
 * set, so paid-download flows work against seed products locally.
 */

const CATEGORY_NAMES = ["UI Kits", "Icon Packs", "Templates", "Fonts", "Graphics", "Mockups"];

const SELLERS = [
  {
    email: "seed-seller-1@pixelmart.local",
    name: "PixelCraft Studio",
    bio: "Dashboard and mobile UI kits crafted for product teams.",
  },
  {
    email: "seed-seller-2@pixelmart.local",
    name: "VectorVault",
    bio: "Icon packs and graphics that make interfaces feel finished.",
  },
] as const;

const BUYERS = [
  { email: "seed-buyer-1@pixelmart.local", name: "Seed Buyer One" },
  { email: "seed-buyer-2@pixelmart.local", name: "Seed Buyer Two" },
  { email: "seed-buyer-3@pixelmart.local", name: "Seed Buyer Three" },
] as const;

interface SeedProduct {
  name: string;
  seller: number; // index into SELLERS
  category: string;
  price: number;
  discountPrice?: number;
  tags: string[];
  totalSales: number;
  slug: string;
}

const PRODUCTS: SeedProduct[] = [
  { name: "Aurora Dashboard UI Kit", seller: 0, category: "UI Kits", price: 79, discountPrice: 59, tags: ["dashboard", "admin", "ui kit"], totalSales: 120, slug: "aurora-dashboard-ui-kit" },
  { name: "Nebula Mobile App UI Kit", seller: 0, category: "UI Kits", price: 69, tags: ["mobile", "app", "ui kit"], totalSales: 85, slug: "nebula-mobile-app-ui-kit" },
  { name: "Essential Vector Icon Pack", seller: 1, category: "Icon Packs", price: 39, discountPrice: 29, tags: ["icons", "vector", "svg"], totalSales: 240, slug: "essential-vector-icon-pack" },
  { name: "Gradient Mesh Icon Set", seller: 1, category: "Icon Packs", price: 24, tags: ["icons", "gradient"], totalSales: 64, slug: "gradient-mesh-icon-set" },
  { name: "Portfolio Website Template", seller: 0, category: "Templates", price: 49, discountPrice: 39, tags: ["portfolio", "website", "template"], totalSales: 58, slug: "portfolio-website-template" },
  { name: "Editorial Blog Template", seller: 1, category: "Templates", price: 44, tags: ["blog", "editorial", "template"], totalSales: 41, slug: "editorial-blog-template" },
  { name: "Modern Sans Font Family", seller: 0, category: "Fonts", price: 59, tags: ["font", "sans", "typography"], totalSales: 33, slug: "modern-sans-font-family" },
  { name: "Retro Poster Graphics Bundle", seller: 1, category: "Graphics", price: 34, discountPrice: 24, tags: ["poster", "retro", "graphics"], totalSales: 97, slug: "retro-poster-graphics-bundle" },
];

/** [buyerIndex, productIndex, rating, comment] */
const REVIEWS: [number, number, number, string][] = [
  [0, 0, 5, "Clean components and the tokens are well organised. Saved us weeks."],
  [1, 0, 4, "Great kit, would love a dark-mode variant next release."],
  [2, 2, 5, "Consistent grid and stroke weights across the whole pack."],
  [0, 2, 5, "Exactly the icons our marketing site needed."],
  [1, 4, 4, "Easy to customise, documentation is clear."],
  [2, 7, 4, "Fun bundle and the source files are tidy."],
];

async function ensureCategory(name: string) {
  const existing = await Category.findOne({ name }).lean();
  if (existing) return { doc: existing, created: false };
  const doc = await Category.create({ name, isActive: true });
  return { doc: doc.toObject(), created: true };
}

async function ensureUser(
  email: string,
  fields: { name: string; bio?: string; role: "buyer" | "seller" },
): Promise<{ doc: IUser; created: boolean }> {
  const existing = await User.findOne({ email }).lean<IUser>();
  if (existing) return { doc: existing, created: false };
  const doc = await User.create({ email, ...fields });
  return { doc: doc.toObject() as IUser, created: true };
}

async function main(): Promise<void> {
  const force = process.argv.includes("--force");
  if (env.nodeEnv === "production" && !force) {
    console.error(
      "Refusing to seed with NODE_ENV=production (pass --force to override).",
    );
    process.exit(1);
  }

  await connectDB();
  console.log("Connected to MongoDB");

  const counts = { categories: 0, sellers: 0, buyers: 0, products: 0, reviews: 0, blobs: 0 };

  const categoryByName = new Map<string, { _id: Types.ObjectId }>();
  for (const name of CATEGORY_NAMES) {
    const { doc, created } = await ensureCategory(name);
    categoryByName.set(name, doc);
    if (created) counts.categories++;
  }

  const sellerDocs: IUser[] = [];
  for (const seller of SELLERS) {
    const { doc, created } = await ensureUser(seller.email, { ...seller, role: "seller" });
    sellerDocs.push(doc);
    if (created) counts.sellers++;
  }
  const buyerDocs: IUser[] = [];
  for (const buyer of BUYERS) {
    const { doc, created } = await ensureUser(buyer.email, { ...buyer, role: "buyer" });
    buyerDocs.push(doc);
    if (created) counts.buyers++;
  }

  const productDocs: IProduct[] = [];
  for (const seed of PRODUCTS) {
    const sellerDoc = sellerDocs[seed.seller];
    const categoryDoc = categoryByName.get(seed.category);
    if (!sellerDoc || !categoryDoc) throw new Error("Seed prerequisite missing");
    const existing = await Product.findOne({ name: seed.name, sellerId: sellerDoc._id }).lean<IProduct>();
    if (existing) {
      productDocs.push(existing);
      continue;
    }
    const doc = await Product.create({
      name: seed.name,
      description: `${seed.name} — a production-ready digital product from PixelMart seed catalog. Includes organised source files and a licence for commercial projects.`,
      shortDescription: `Seed catalog product: ${seed.name}.`,
      images: [],
      status: "approved",
      sellerId: sellerDoc._id,
      categoryId: categoryDoc._id,
      price: seed.price,
      ...(seed.discountPrice !== undefined ? { discountPrice: seed.discountPrice } : {}),
      tags: seed.tags,
      fileType: "zip",
      fileSize: 4_194_304,
      storageKey: `products/seed/${seed.slug}.zip`,
      totalSales: seed.totalSales,
      avgRating: 0,
      ratingCount: 0,
    });
    productDocs.push(doc.toObject() as IProduct);
    counts.products++;

    if (env.blobReadWriteToken) {
      try {
        await put(
          `products/seed/${seed.slug}.zip`,
          `PixelMart seed file for ${seed.name} (placeholder content).`,
          {
            access: "private",
            token: env.blobReadWriteToken,
            addRandomSuffix: false,
            contentType: "application/zip",
            allowOverwrite: true,
          },
        );
        counts.blobs++;
      } catch {
        console.warn(`Blob upload skipped for ${seed.slug} (continuing)`);
      }
    }
  }

  for (const [buyerIndex, productIndex, rating, comment] of REVIEWS) {
    const buyerDoc = buyerDocs[buyerIndex];
    const productDoc = productDocs[productIndex];
    if (!buyerDoc || !productDoc) throw new Error("Seed review prerequisite missing");
    const existing = await Review.findOne({ buyerId: buyerDoc._id, productId: productDoc._id }).lean();
    if (existing) continue;
    await Review.create({ buyerId: buyerDoc._id, productId: productDoc._id, rating, comment });
    counts.reviews++;
  }

  // Recompute avgRating/ratingCount from the live reviews.
  for (const productDoc of productDocs) {
    const productId = productDoc._id;
    const [row] = await Review.aggregate([
      { $match: { productId, removedAt: { $exists: false } } },
      { $group: { _id: null, average: { $avg: "$rating" }, count: { $sum: 1 } } },
    ]);
    await Product.updateOne(
      { _id: productId },
      {
        $set: {
          avgRating: row ? Math.round(row.average * 10) / 10 : 0,
          ratingCount: row ? row.count : 0,
        },
      },
    );
  }

  // Index verification (User collection is owned by Better Auth — skipped).
  let indexCount = 0;
  for (const model of [Category, Product, Order, Payment, Review, SellerApplication]) {
    await model.createIndexes();
    indexCount += (await model.listIndexes()).length;
  }

  console.log(
    `Seed complete: ${counts.categories} categories, ${counts.sellers} sellers, ${counts.buyers} buyers, ${counts.products} products, ${counts.reviews} reviews, ${counts.blobs} blobs created; ${indexCount} indexes ensured.`,
  );
  console.log("Totals in DB:",
    `${CATEGORY_NAMES.length} categories, ${SELLERS.length} sellers, ${PRODUCTS.length} products (reused on re-run).`);
}

main()
  .then(async () => {
    await disconnectDB();
    process.exit(0);
  })
  .catch(async (err: unknown) => {
    console.error(`Seed failed: ${err instanceof Error ? err.name : "unknown error"}`);
    await disconnectDB().catch(() => undefined);
    process.exit(1);
  });
