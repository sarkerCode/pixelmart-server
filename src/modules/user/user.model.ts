import mongoose, { Schema, type Model, type Types } from "mongoose";

export type UserRole = "buyer" | "seller" | "admin";
export type UserStatus = "active" | "blocked";

/**
 * Mirror of the Better Auth `user` collection (same `_id`), owned by the
 * client auth at C5. The server reads users and updates only role/status
 * (S7) and whitelisted profile fields; Better Auth owns email/password.
 * No unique indexes are declared here — Better Auth owns this collection's
 * indexes, and duplicating them risks conflicts.
 */
export interface IUser {
  _id: Types.ObjectId;
  name: string;
  email: string;
  image?: string;
  phone?: string;
  bio?: string;
  role: UserRole;
  status: UserStatus;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    image: { type: String, trim: true },
    phone: { type: String, trim: true },
    bio: { type: String, trim: true },
    // input:false in Better Auth (C5): users can never self-assign these.
    role: {
      type: String,
      enum: ["buyer", "seller", "admin"],
      default: "buyer",
      required: true,
    },
    status: {
      type: String,
      enum: ["active", "blocked"],
      default: "active",
      required: true,
    },
  },
  { collection: "user", timestamps: true },
);

export const User: Model<IUser> =
  (mongoose.models.User as Model<IUser> | undefined) ??
  mongoose.model<IUser>("User", userSchema);
