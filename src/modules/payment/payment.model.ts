import mongoose, { Schema, type Model, type Types } from "mongoose";

export type PaymentRecordStatus = "pending" | "paid" | "failed";

export interface IPayment {
  _id: Types.ObjectId;
  orderId: Types.ObjectId;
  transactionId: string;
  gateway: string;
  amount: number;
  status: PaymentRecordStatus;
  validatedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<IPayment>(
  {
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true },
    // Stripe checkout/payment identifier; unique for webhook idempotency (S14).
    transactionId: { type: String, required: true, trim: true, unique: true },
    gateway: {
      type: String,
      enum: ["stripe"],
      default: "stripe",
      required: true,
    },
    amount: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["pending", "paid", "failed"],
      default: "pending",
      required: true,
    },
    validatedAt: { type: Date },
  },
  { timestamps: true },
);

paymentSchema.index({ status: 1, createdAt: -1 });

export const Payment: Model<IPayment> =
  (mongoose.models.Payment as Model<IPayment> | undefined) ??
  mongoose.model<IPayment>("Payment", paymentSchema);
