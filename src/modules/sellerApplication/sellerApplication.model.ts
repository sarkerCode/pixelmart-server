import mongoose, { Schema, type Model, type Types } from "mongoose";

export type SellerApplicationStatus = "pending" | "approved" | "rejected";

export interface ISellerApplication {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  storeName: string;
  storeDescription: string;
  status: SellerApplicationStatus;
  reason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const sellerApplicationSchema = new Schema<ISellerApplication>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    storeName: { type: String, required: true, trim: true },
    storeDescription: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
      required: true,
    },
    // Rejection reason from admin review (S9); empty while pending/approved.
    reason: { type: String, trim: true },
  },
  { timestamps: true },
);

sellerApplicationSchema.index({ userId: 1, status: 1 });

export const SellerApplication: Model<ISellerApplication> =
  (mongoose.models.SellerApplication as Model<ISellerApplication> | undefined) ??
  mongoose.model<ISellerApplication>(
    "SellerApplication",
    sellerApplicationSchema,
  );
