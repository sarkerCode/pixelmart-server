import mongoose, { Schema, type Model, type Types } from "mongoose";

export type ProductStatus = "pending" | "approved" | "rejected" | "archived";

export interface IProduct {
  _id: Types.ObjectId;
  name: string;
  description: string;
  shortDescription?: string;
  images: string[];
  status: ProductStatus;
  sellerId: Types.ObjectId;
  categoryId: Types.ObjectId;
  price: number;
  discountPrice?: number;
  tags: string[];
  fileType: string;
  fileSize: number;
  storageKey: string;
  totalSales: number;
  avgRating: number;
  ratingCount: number;
  rejectionReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const productSchema = new Schema<IProduct>(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    shortDescription: { type: String, trim: true },
    images: { type: [String], default: [] },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "archived"],
      default: "pending",
      required: true,
    },
    sellerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    categoryId: {
      type: Schema.Types.ObjectId,
      ref: "Category",
      required: true,
    },
    price: { type: Number, required: true, min: 0 },
    // discountPrice < price is enforced in the S10 write path + C22 form;
    // Mongoose 9's schema typing rejects a cross-field validator here.
    discountPrice: { type: Number, min: 0 },
    tags: { type: [String], default: [] },
    fileType: { type: String, required: true, trim: true, lowercase: true },
    fileSize: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: (value: number) => Number.isInteger(value),
        message: "fileSize must be a whole number of bytes",
      },
    },
    // Vercel Blob pathname for the private product file (D3); never a public URL.
    storageKey: { type: String, required: true, trim: true },
    totalSales: { type: Number, default: 0, min: 0 },
    avgRating: { type: Number, default: 0, min: 0, max: 5 },
    ratingCount: { type: Number, default: 0, min: 0 },
    rejectionReason: { type: String, trim: true },
  },
  { timestamps: true },
);

productSchema.index({ status: 1, categoryId: 1 });
productSchema.index({ price: 1 });
productSchema.index({ totalSales: -1 });
productSchema.index({ createdAt: -1 });
productSchema.index({ sellerId: 1 });
productSchema.index({ status: 1, fileType: 1 });
productSchema.index({ status: 1, avgRating: -1 });
productSchema.index({ name: "text", description: "text", tags: "text" });

export const Product: Model<IProduct> =
  (mongoose.models.Product as Model<IProduct> | undefined) ??
  mongoose.model<IProduct>("Product", productSchema);
