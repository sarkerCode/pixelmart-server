import mongoose, { Schema, type Model, type Types } from "mongoose";

export type PaymentStatus = "pending" | "paid" | "failed";
export type OrderStatus = "pending" | "completed" | "cancelled";

/** Snapshot line: seller + price are frozen at order creation (S13 recomputes them from DB). */
export interface IOrderItem {
  productId: Types.ObjectId;
  sellerId: Types.ObjectId;
  price: number;
  quantity: number;
}

export interface IOrder {
  _id: Types.ObjectId;
  buyerId: Types.ObjectId;
  items: IOrderItem[];
  subtotal: number;
  discount: number;
  total: number;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  paidAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const orderItemSchema = new Schema<IOrderItem>(
  {
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    price: { type: Number, required: true, min: 0 },
    quantity: {
      type: Number,
      default: 1,
      min: 1,
      validate: {
        validator: (value: number) => Number.isInteger(value),
        message: "quantity must be a whole number",
      },
    },
  },
  { _id: false },
);

const orderSchema = new Schema<IOrder>(
  {
    buyerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    items: { type: [orderItemSchema], required: true },
    subtotal: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    total: { type: Number, required: true, min: 0 },
    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "failed"],
      default: "pending",
      required: true,
    },
    orderStatus: {
      type: String,
      enum: ["pending", "completed", "cancelled"],
      default: "pending",
      required: true,
    },
    paidAt: { type: Date },
  },
  { timestamps: true },
);

orderSchema.index({ buyerId: 1, createdAt: -1 });
orderSchema.index({ paymentStatus: 1, createdAt: -1 });
// Multikey index so seller-scoped aggregations (sales/earnings) match in DB.
orderSchema.index({ "items.sellerId": 1 });

export const Order: Model<IOrder> =
  (mongoose.models.Order as Model<IOrder> | undefined) ??
  mongoose.model<IOrder>("Order", orderSchema);
