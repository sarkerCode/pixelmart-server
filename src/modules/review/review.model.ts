import mongoose, { Schema, type Model, type Types } from "mongoose";

export interface IReview {
  _id: Types.ObjectId;
  buyerId: Types.ObjectId;
  productId: Types.ObjectId;
  rating: number;
  comment: string;
  // Admin moderation (S15): soft-remove fields. Removed reviews are
  // excluded from public lists and rating recomputation; the unique
  // buyer+product index still prevents a replacement review.
  removedAt?: Date;
  removedBy?: Types.ObjectId;
  removalReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const reviewSchema = new Schema<IReview>(
  {
    buyerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
      validate: {
        validator: (value: number) => Number.isInteger(value),
        message: "rating must be a whole number between 1 and 5",
      },
    },
    comment: { type: String, required: true, trim: true },
    removedAt: { type: Date },
    removedBy: { type: Schema.Types.ObjectId, ref: "User" },
    removalReason: { type: String, trim: true },
  },
  { timestamps: true },
);

// One review per buyer per product (also enforced in the S15 service).
reviewSchema.index({ buyerId: 1, productId: 1 }, { unique: true });
reviewSchema.index({ productId: 1 });

export const Review: Model<IReview> =
  (mongoose.models.Review as Model<IReview> | undefined) ??
  mongoose.model<IReview>("Review", reviewSchema);
